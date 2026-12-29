export const subjectSlugs = new Map([
  ['Use of English', 'english'],
  ['English', 'english'],
  ['Mathematics', 'mathematics'],
  ['Physics', 'physics'],
  ['Chemistry', 'chemistry'],
  ['Biology', 'biology']
]);

const answerLetters = ['A', 'B', 'C', 'D'];
const historyPageSize = 10;
const resultColumns = 'id,score,total_questions,submitted_at,subjects(name)';
const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const formatPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 2 });

function element(tag, content) {
  const node = document.createElement(tag);
  if (content != null) node.textContent = content;
  return node;
}

function formatScore(attempt) {
  return attempt.score == null ? 'Unavailable' : attempt.score + ' / ' + attempt.total_questions;
}

function percentage(attempt) {
  return attempt.score == null || !attempt.total_questions
    ? 'Unavailable'
    : formatPercent.format(attempt.score / attempt.total_questions);
}

export function mountExam(supabase, publishableKey, initialSubject) {
  const byId = id => document.getElementById(id);
  const exam = byId('practice-exam');
  const select = byId('practice-subject');
  const status = byId('practice-status');
  const panel = byId('practice-question');
  const questionText = byId('question-text');
  const options = byId('question-options');
  const previous = byId('question-back');
  const next = byId('question-next');
  const submit = byId('exam-submit');
  const submitStatus = byId('exam-submit-status');
  const confirmation = byId('exam-confirmation');
  const results = byId('exam-results');
  const review = byId('result-review');
  const historyStatus = byId('history-status');
  const historyList = byId('history-list');
  const historyMore = byId('history-more');
  const historyRetry = byId('history-retry');
  const timerBox = byId('exam-timer');
  const timerText = byId('exam-time-left');
  const SUBJECT_DURATION_MS = 30 * 60 * 1000;

  let studentId;
  let accountVersion = 0;
  let examVersion = 0;
  let historyVersion = 0;
  let resultVersion = 0;
  let paper;
  let questionIndex;
  let answers;
  let savedAttemptId;
  const drafts = new Map();
  let submitting = false;
  let historyCursor;
  let timerHandle = null;
  let expiresAt = null;

  function stopTimer() {
    if (timerHandle !== null) window.clearInterval(timerHandle);
    timerHandle = null;
    expiresAt = null;
    timerBox.hidden = true;
  }

  function startTimer(paperId) {
    stopTimer();
    const storageKey = 'jis_exam_expiry_' + studentId + '_' + paperId;
    const stored = Number(localStorage.getItem(storageKey));
    expiresAt = Number.isFinite(stored) && stored > 0 ? stored : Date.now() + SUBJECT_DURATION_MS;
    if (!stored || stored <= 0) localStorage.setItem(storageKey, String(expiresAt));
    timerBox.hidden = false;
    const tick = () => {
      const remaining = Math.max(0, expiresAt - Date.now());
      const seconds = Math.ceil(remaining / 1000);
      timerText.textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
      timerBox.classList.toggle('is-low', remaining <= 5 * 60 * 1000);
      if (remaining <= 0) {
        stopTimer();
        submitStatus.textContent = 'Time is up. Submitting your answers…';
        submitExam(true);
      }
    };
    tick();
    timerHandle = window.setInterval(tick, 1000);
  }

  function clearExam() {
    stopTimer();
    examVersion++;
    paper = null;
    questionIndex = 0;
    answers = new Map();
    savedAttemptId = null;
    submitting = false;
    panel.hidden = true;
    panel.querySelector('fieldset').disabled = false;
    questionText.textContent = '';
    options.replaceChildren();
    submit.textContent = 'Submit Exam';
    submit.disabled = false;
    submitStatus.textContent = '';
    if (confirmation.open) confirmation.close();
  }

  function reset() {
    studentId = null;
    accountVersion++;
    resultVersion++;
    historyVersion++;
    clearExam();
    drafts.clear();
    historyCursor = null;
    historyList.replaceChildren();
    historyStatus.textContent = '';
    historyMore.hidden = true;
    historyRetry.hidden = true;
    select.disabled = true;
    select.replaceChildren(new Option('Select a subject', ''));
    results.hidden = true;
    byId('result-subject').textContent = '';
    byId('result-stats').replaceChildren();
    byId('review-questions').replaceChildren();
    exam.hidden = false;
  }

  async function open(id) {
    studentId = id;
    const version = accountVersion;
    loadHistory();
    status.textContent = 'Loading subjects…';
    try {
      const { data, error } = await supabase.from('subjects').select('id,name').order('id');
      if (version !== accountVersion) return;
      if (error) throw error;
      const subjects = data.map(subject => {
        const option = new Option(subject.name, subject.id);
        option.dataset.slug = subjectSlugs.get(subject.name) || '';
        return option;
      });
      select.replaceChildren(new Option('Select a subject', ''), ...subjects);
      select.disabled = subjects.length === 0;
      status.textContent = subjects.length ? 'Choose a subject to begin.' : 'No subjects are available yet.';
      const requested = initialSubject && subjects.find(option => option.dataset.slug === initialSubject);
      if (requested && !exam.hidden) {
        select.value = requested.value;
        loadQuestions();
      }
    } catch {
      if (version === accountVersion) status.textContent = 'Subjects could not be loaded. Reload the page to try again.';
    }
  }

  async function examRequest(payload) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session || data.session.user.id !== studentId) {
      throw new Error('Sign in again to continue.');
    }
    const response = await fetch('/api/student-exam', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + data.session.access_token,
        apikey: publishableKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) throw new Error(body?.message || 'The exam service is temporarily unavailable. Please try again.');
    return body;
  }

  async function loadQuestions() {
    clearExam();
    resultVersion++;
    const version = examVersion;
    if (!select.value) {
      status.textContent = 'Choose a subject to begin.';
      return;
    }
    status.textContent = 'Loading exam questions…';
    try {
      const loaded = await examRequest({ action: 'start', subjectId: select.value });
      if (version !== examVersion) return;
      if (!loaded.questions.length) {
        status.textContent = 'No published practice questions are available for this subject yet.';
        return;
      }
      paper = loaded;
      startTimer(paper.paper_id);
      answers = drafts.get(paper.paper_id) || new Map();
      drafts.set(paper.paper_id, answers);
      renderQuestion();
    } catch (error) {
      if (version !== examVersion) return;
      select.value = '';
      updateSubjectUrl();
      status.textContent = (error.message || 'The exam could not be opened.') + ' Choose the subject to try again.';
    }
  }

  function renderQuestion(moveFocus = false) {
    const question = paper.questions[questionIndex];
    const atEnd = questionIndex === paper.questions.length - 1;
    status.textContent = 'Question ' + (questionIndex + 1) + ' of ' + paper.questions.length;
    questionText.textContent = question.question_text;
    options.replaceChildren(...answerLetters.map(letter => {
      const input = element('input');
      input.type = 'radio';
      input.name = 'practice-answer';
      input.value = letter;
      input.checked = answers.get(question.id) === letter;
      const label = element('label');
      label.append(input, element('span', letter + '. ' + question['option_' + letter.toLowerCase()]));
      return label;
    }));
    previous.disabled = questionIndex === 0;
    next.hidden = atEnd;
    submit.hidden = !atEnd;
    panel.hidden = false;
    if (moveFocus) questionText.focus();
  }

  function updateSubjectUrl() {
    const slug = select.selectedOptions[0]?.dataset.slug;
    history.replaceState(null, '', '/student/' + (slug ? '?subject=' + slug : ''));
  }

  function setSubmitting(busy) {
    submitting = busy;
    select.disabled = busy;
    panel.querySelector('fieldset').disabled = busy || Boolean(savedAttemptId);
    previous.disabled = busy || Boolean(savedAttemptId) || questionIndex === 0;
    submit.disabled = busy;
  }

  async function submitExam(auto = false) {
    if (submitting || !paper) return;
    const version = examVersion;
    if (confirmation.open) confirmation.close();
    stopTimer();
    setSubmitting(true);
    submitStatus.textContent = savedAttemptId ? 'Opening exam results…' : (auto ? 'Time is up. Submitting your exam…' : 'Submitting your exam…');
    try {
      if (!savedAttemptId) {
        const { attempt_id } = await examRequest({
          action: 'submit',
          paperId: paper.paper_id,
          answers: Object.fromEntries(answers)
        });
        if (version !== examVersion) return;
        savedAttemptId = attempt_id;
        localStorage.removeItem('jis_exam_expiry_' + studentId + '_' + paper.paper_id);
        drafts.delete(paper.paper_id);
        loadHistory();
      }
      const result = await fetchResult(savedAttemptId);
      if (version !== examVersion) return;
      setSubmitting(false);
      showResults(result);
    } catch (error) {
      if (version !== examVersion) return;
      if (paper) startTimer(paper.paper_id);
      setSubmitting(false);
      if (savedAttemptId) {
        submit.textContent = 'Open exam results';
        submitStatus.textContent = 'Your exam was saved. Open exam results to try loading them again.';
      } else {
        submitStatus.textContent = error.message || 'The exam could not be submitted. Try again.';
      }
    }
  }

  async function fetchResult(attemptId) {
    const { data, error } = await supabase.from('exam_attempts').select(resultColumns + ',submission_review')
      .eq('id', attemptId).eq('student_id', studentId).not('submitted_at', 'is', null).single();
    if (error) throw new Error('Your exam results could not be loaded. Please try again.');
    return data;
  }

  function showResults(attempt) {
    clearExam();
    select.value = '';
    updateSubjectUrl();
    exam.hidden = true;
    results.hidden = false;
    byId('result-subject').textContent = [attempt.subjects?.name, formatDate.format(new Date(attempt.submitted_at))]
      .filter(Boolean).join(' · ');

    const items = attempt.submission_review;
    const unanswered = items?.filter(question => !question.selected_option).length;
    const incorrect = items ? attempt.total_questions - attempt.score - unanswered : 'Unavailable';
    const stats = [
      ['Total questions', attempt.total_questions],
      ['Correct answers', attempt.score ?? 'Unavailable'],
      ['Incorrect answers', incorrect],
      ['Unanswered', unanswered ?? 'Unavailable'],
      ['Final score', formatScore(attempt)],
      ['Percentage', percentage(attempt)]
    ];
    byId('result-stats').replaceChildren(...stats.map(([label, value]) => {
      const metric = element('div');
      metric.append(element('dt', label), element('dd', value));
      return metric;
    }));

    review.hidden = !items;
    review.open = false;
    byId('result-review-note').hidden = Boolean(items);
    byId('review-questions').replaceChildren(...(items || []).map(question => {
      const row = element('li');
      const selected = question.selected_option;
      const correct = question.correct_option;
      const answer = letter => letter + '. ' + question['option_' + letter.toLowerCase()];
      row.append(
        element('h3', question.question_text),
        element('p', 'Your answer: ' + (selected ? answer(selected) : 'Unanswered')),
        element('p', 'Correct answer: ' + answer(correct))
      );
      if (question.explanation?.trim()) row.append(element('p', question.explanation));
      return row;
    }));
    byId('results-title').focus();
  }

  async function loadHistory(append = false) {
    const version = ++historyVersion;
    if (!append) {
      historyCursor = null;
      historyList.replaceChildren();
    }
    historyStatus.textContent = 'Loading previous results…';
    historyMore.hidden = true;
    historyRetry.hidden = true;
    try {
      let query = supabase.from('exam_attempts').select(resultColumns).eq('student_id', studentId)
        .not('submitted_at', 'is', null).order('id', { ascending: false }).limit(historyPageSize + 1);
      if (append && historyCursor != null) query = query.lt('id', historyCursor);
      const { data, error } = await query;
      if (version !== historyVersion) return;
      if (error) throw error;

      const page = data.slice(0, historyPageSize);
      for (const attempt of page) appendHistoryRow(attempt);
      if (page.length) historyCursor = page.at(-1).id;
      historyMore.hidden = data.length <= historyPageSize;
      historyStatus.textContent = historyList.children.length ? '' : 'Your submitted exams appear here.';
    } catch {
      if (version !== historyVersion) return;
      historyStatus.textContent = 'Previous results could not be loaded.';
      historyRetry.hidden = false;
    }
  }

  function appendHistoryRow(attempt) {
    const row = element('li');
    const label = element('div');
    const name = attempt.subjects?.name || 'Practice exam';
    const date = formatDate.format(new Date(attempt.submitted_at));
    label.append(element('strong', name), element('span', date + ' · ' + formatScore(attempt) + ' · ' + percentage(attempt)));
    const button = element('button', 'View result');
    button.type = 'button';
    button.className = 'button button-outline';
    button.setAttribute('aria-label', 'View result for ' + name + ', ' + date);
    button.addEventListener('click', async () => {
      if (submitting) return;
      const version = ++resultVersion;
      button.disabled = true;
      historyStatus.textContent = 'Opening exam results…';
      try {
        const result = await fetchResult(attempt.id);
        if (version !== resultVersion) return;
        showResults(result);
        historyStatus.textContent = '';
      } catch (error) {
        if (version === resultVersion) historyStatus.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
    row.append(label, button);
    historyList.append(row);
  }

  select.addEventListener('change', () => {
    updateSubjectUrl();
    loadQuestions();
  });
  options.addEventListener('change', event => answers.set(paper.questions[questionIndex].id, event.target.value));
  previous.addEventListener('click', () => {
    questionIndex--;
    renderQuestion(true);
  });
  next.addEventListener('click', () => {
    questionIndex++;
    renderQuestion(true);
  });
  submit.addEventListener('click', () => {
    if (savedAttemptId) {
      resultVersion++;
      submitExam();
      return;
    }
    const unanswered = paper.questions.length - answers.size;
    byId('confirmation-message').textContent = 'You answered ' + answers.size + ' of ' + paper.questions.length + ' questions. ' +
      (unanswered ? 'Unanswered questions receive zero points. ' : '') + 'Your answers are final after submission.';
    confirmation.showModal();
  });
  byId('confirmation-cancel').addEventListener('click', () => confirmation.close());
  byId('confirmation-submit').addEventListener('click', () => {
    resultVersion++;
    submitExam();
  });
  byId('exam-new').addEventListener('click', () => {
    resultVersion++;
    results.hidden = true;
    review.open = false;
    byId('review-questions').replaceChildren();
    exam.hidden = false;
    status.textContent = 'Choose a subject to begin.';
    select.focus();
  });
  historyMore.addEventListener('click', () => loadHistory(true));
  historyRetry.addEventListener('click', () => loadHistory(historyCursor != null));

  return { open, reset };
}
