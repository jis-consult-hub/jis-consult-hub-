import { csvTemplate, maxBatchSize, parseQuestionsCsv } from './admin-csv.js';

const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  book: '<path d="M12 6a7 7 0 0 0-9-3v15a7 7 0 0 1 9 3 7 7 0 0 1 9-3V3a7 7 0 0 0-9 3v15"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M17 4a3 3 0 0 1 0 6m4 10v-2a4 4 0 0 0-3-4"/>',
  chart: '<path d="M3 3v17a1 1 0 0 0 1 1h17M8 16v-3m5 3V9m5 7V5"/>',
  file: '<path d="M13 3H5v18h14V9zM13 3v6h6M8 13h8m-8 4h6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  left: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V3M7 8l5-5 5 5M4 16v5h16v-5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  exit: '<path d="M11 4H4v16h7m4-4 4-4-4-4m-6 4h10"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  edit: '<path d="m14 6 4 4M4 20l4-.8L20 7l-4-4L4 15z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const letters = ['A', 'B', 'C', 'D'];
const pages = {
  overview: { label: 'Overview', icon: 'grid' },
  questions: { label: 'Question Bank', icon: 'book' },
  students: { label: 'Students', icon: 'people' },
  results: { label: 'Exam Results', icon: 'chart' },
};
const subjectLabels = new Map([
  ['Use of English', 'English'], ['English', 'English'], ['Mathematics', 'Mathematics'],
  ['Physics', 'Physics'], ['Chemistry', 'Chemistry'], ['Biology', 'Biology'],
]);
const questionColumns = 'id,subject_id,question_text,option_a,option_b,option_c,option_d,is_published,created_at,question_keys(correct_option,explanation)';
const pageSize = 15;
const number = new Intl.NumberFormat('en-NG');
const date = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' });
const formatNumber = value => number.format(value);
const formatDate = value => value ? date.format(new Date(value)) : '—';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const brand = `<a href="/" class="admin-brand"><span class="brand-mark">JIS</span><span>JIS CONSULT HUB</span></a>`;
const decoration = '<div class="geometry" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';

function check(response) {
  if (response.error) throw response.error;
  return response;
}

function action(label, name, glyph, style = 'primary', value = '') {
  return `<button class="ui-button ${style}" type="button" data-action="${name}" value="${escapeHtml(value)}">${icon(glyph)}${label}</button>`;
}

function emptyState(glyph, title, detail, buttons = '') {
  return `<div class="empty-state"><span class="feature-icon">${icon(glyph)}</span><h3>${title}</h3><p>${detail}</p>${buttons}</div>`;
}

function subjectOptions(subjects, selected, placeholder) {
  return `<option value="">${placeholder}</option>` + subjects.map(subject =>
    `<option value="${escapeHtml(subject.id)}" ${String(subject.id) === String(selected) ? 'selected' : ''}>${escapeHtml(subject.label)}</option>`
  ).join('');
}

function table(headers, body, label) {
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="${label}"><table aria-label="${label}">
    <thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead>
    <tbody>${body}</tbody>
  </table></div>`;
}

export function mountAdmin(supabase, root) {
  let currentUser = null;
  let subjects = [];
  let questionRows = [];
  let viewName = 'overview';
  let pageIndex = 0;
  let subjectFilter = '';
  let searchFilter = '';
  let viewVersion = 0;
  let authVersion = 0;
  let toastTimeout;

  function showGate(message = '', hasSession = false, checking = false) {
    currentUser = null;
    viewVersion++;
    subjects = [];
    questionRows = [];
    root.innerHTML = `
      <div class="auth-layout">
        <aside class="auth-cover">
          ${brand}
          <div class="cover-copy"><p class="eyebrow"><span></span> JAMB CBT</p><h2>Admin<br>workspace.</h2></div>
          ${decoration}
          <a class="cover-back" href="/">${icon('left')} Back to JIS Consult Hub</a>
        </aside>
        <main class="auth-main">
          <a class="mobile-back" href="/">${icon('left')} Back to JIS Consult Hub</a>
          <div class="auth-card">
            <span class="feature-icon">${icon('lock')}</span>
            <h1>Admin sign in</h1>
            <p class="subtitle">Sign in with your JIS Consult Hub administrator account.</p>
            ${hasSession ? action('Use another account', 'signout', 'exit') : `
              <form id="admin-login">
                <label for="admin-email">Email address</label>
                <input id="admin-email" name="email" type="email" autocomplete="username" placeholder="Enter your email" required>
                <label for="admin-password">Password</label>
                <input id="admin-password" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required>
                <button class="ui-button primary" type="submit" ${checking ? 'disabled' : ''}>${checking ? 'Checking session…' : 'Sign in'} ${icon('arrow')}</button>
              </form>`}
            <p id="auth-message" class="message ${hasSession ? 'is-error' : ''}" role="status">${escapeHtml(message)}</p>
          </div>
        </main>
      </div>`;
  }

  async function verifySession(session) {
    const version = ++authVersion;
    if (!session) {
      showGate();
      return;
    }
    if (currentUser && currentUser.id !== session.user.id) showGate('', false, true);
    try {
      const { data: profile } = check(await supabase.from('profiles')
        .select('id,role,full_name').eq('id', session.user.id).maybeSingle());
      if (version !== authVersion) return;
      if (profile?.role !== 'admin') {
        showGate('This account does not have administrator access.', true);
      } else if (currentUser?.id !== session.user.id) {
        currentUser = { ...profile, email: session.user.email };
        showWorkspace();
        navigate('overview');
      }
    } catch {
      if (version === authVersion) showGate('Could not verify administrator access. Sign in again to retry.', true);
    }
  }

  function showWorkspace() {
    const name = currentUser.full_name?.trim() || currentUser.email || 'Administrator';
    const initials = name.split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toUpperCase();
    root.innerHTML = `
      <a class="skip-link" href="#admin-content">Skip to content</a>
      <div class="workspace">
        <aside class="sidebar">
          ${brand}
          <div class="sidebar-body">
            <p class="eyebrow">Workspace</p>
            <nav aria-label="Admin navigation">${Object.entries(pages).map(([key, page]) =>
              `<button class="nav-item" type="button" data-action="nav" value="${key}">${icon(page.icon)}<span>${page.label}</span></button>`
            ).join('')}</nav>
          </div>
          <a href="/" class="sidebar-back">${icon('left')}<span>Back to main site</span></a>
        </aside>
        <div class="main-column">
          <div class="topbar">
            <span class="breadcrumb">Workspace ${icon('chevron')} <b id="breadcrumb"></b></span>
            <div class="account"><span class="avatar">${escapeHtml(initials)}</span><span class="account-name"><b>${escapeHtml(name)}</b><small>Administrator</small></span>
              <button class="signout-button" type="button" data-action="signout" title="Sign out" aria-label="Sign out">${icon('exit')}</button>
            </div>
          </div>
          <main id="admin-content" tabindex="-1"></main>
        </div>
      </div>
      <dialog id="admin-dialog" aria-labelledby="dialog-title"></dialog>
      <div class="toast" role="status" hidden></div>`;
  }

  function navigate(next, selectedSubject = '') {
    viewName = next;
    subjectFilter = selectedSubject;
    searchFilter = '';
    pageIndex = 0;
    root.querySelector('#breadcrumb').textContent = pages[next].label;
    for (const button of root.querySelectorAll('.nav-item')) {
      if (button.value === next) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    const content = root.querySelector('#admin-content');
    content.innerHTML = next === 'overview' ? `
      <section class="overview-hero" aria-labelledby="overview-title">
        <div class="hero-copy"><p class="eyebrow"><span></span> JAMB CBT ADMIN</p><h1 id="overview-title">Dashboard overview</h1><p>Manage your question bank and follow student activity.</p>
        <div class="button-row">${action('New question', 'add', 'plus')}${action('Bulk upload', 'import', 'upload', 'hero-outline')}</div></div>
        ${decoration}
      </section>
      <div id="view-body"></div>` : `
      <section class="page-heading">
        <div><h1>${pages[next].label}</h1><p>${{
          questions: 'Manage JAMB questions, options and answer explanations.',
          students: 'Browse registered student profiles.',
          results: 'View scores and submission status for student attempts.',
        }[next]}</p></div>
        ${next === 'questions' ? `<div class="button-row">${action('Bulk upload', 'import', 'upload', 'secondary')}${action('New question', 'add', 'plus')}</div>` : ''}
      </section>
      <section class="panel list-panel">
        <form class="toolbar" id="list-filters">
          ${next !== 'results' ? `<label class="search-field">${icon('search')}<span class="sr-only">Search ${next}</span><input name="search" type="search" placeholder="Search ${next}…"></label><button class="ui-button secondary" type="submit">Search</button>` : ''}
          ${next !== 'students' ? `<label class="select-filter"><span class="sr-only">Filter by subject</span><select id="subject-filter" name="subject"></select></label>` : ''}
        </form>
        <div id="view-body"></div>
      </section>`;
    setSubjectChoices();
    loadView();
  }

  async function getSubjects() {
    const { data } = check(await supabase.from('subjects').select('id,name').order('id'));
    return data.map(row => ({ ...row, label: subjectLabels.get(row.name) || row.name }));
  }

  function setSubjectChoices() {
    const select = root.querySelector('#subject-filter');
    if (select) select.innerHTML = subjectOptions(subjects, subjectFilter, 'All subjects');
  }

  function subjectName(id) {
    return subjects.find(subject => String(subject.id) === String(id))?.label || 'Unassigned';
  }

  async function loadView() {
    const version = ++viewVersion;
    const body = root.querySelector('#view-body');
    const next = viewName;
    questionRows = [];
    body.innerHTML = '<div class="loading" role="status"><span></span><span></span><span></span><span class="sr-only">Loading data</span></div>';
    try {
      const { data: authorized } = check(await supabase.rpc('is_jis_admin'));
      if (version !== viewVersion) return;
      if (authorized !== true) {
        showGate('This account does not have administrator access.', true);
        return;
      }
      if (!subjects.length) {
        const fetched = await getSubjects();
        if (version !== viewVersion) return;
        subjects = fetched;
        setSubjectChoices();
      }
      const data = next === 'overview' ? await loadOverview() : await loadPage(next);
      if (version !== viewVersion) return;
      if (next === 'overview') {
        body.innerHTML = renderOverview(data);
      } else {
        if (pageIndex > 0 && pageIndex * pageSize >= data.count) {
          pageIndex = Math.max(0, Math.ceil(data.count / pageSize) - 1);
          loadView();
          return;
        }
        if (next === 'questions') questionRows = data.rows;
        body.innerHTML = renderList(next, data);
      }
    } catch (error) {
      if (version !== viewVersion) return;
      if (error.code === 'PGRST103' && pageIndex > 0) {
        pageIndex--;
        loadView();
        return;
      }
      body.innerHTML = emptyState('file', 'Could not load data', 'Check your connection and try again.', action('Retry', 'reload', 'arrow', 'secondary'));
    }
  }

  async function loadOverview() {
    const [students, questions, latest, ...subjectCounts] = (await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
      supabase.from('questions').select('id', { count: 'exact', head: true }),
      supabase.from('questions').select('id,subject_id,question_text,is_published').order('id', { ascending: false }).limit(5),
      ...subjects.map(subject => supabase.from('questions').select('id', { count: 'exact', head: true }).eq('subject_id', subject.id)),
    ])).map(check);
    return { studentCount: students.count, questionCount: questions.count, questions: latest.data, subjectCounts };
  }

  function renderOverview({ studentCount, questionCount, questions, subjectCounts }) {
    const metrics = [
      ['Total students', studentCount, 'people', 'orchid', 'students'],
      ['Total subjects', subjects.length, 'book', 'amber', 'subjects'],
      ['Total questions', questionCount, 'file', 'green', 'questions'],
    ];
    return `
      <div class="metrics">${metrics.map(([label, value, glyph, color, target]) => `
        <button class="metric-card" type="button" data-action="${target === 'subjects' ? 'coverage' : 'nav'}" value="${target}">
          <span class="feature-icon ${color}">${icon(glyph)}</span>
          <span class="metric-label">${label}</span><strong>${formatNumber(value)}</strong><span class="metric-arrow">${icon('arrow')}</span>
        </button>`).join('')}</div>
      <div class="overview-grid">
        <section class="panel">
          <div class="panel-heading"><h2>Recent questions</h2>${action('View bank', 'nav', 'arrow', 'text-button', 'questions')}</div>
          ${questions.length ? renderQuestions(questions, true) :
            emptyState('book', 'No questions yet', 'Add a question to start building your JAMB question bank.', action('Add first question', 'add', 'plus', 'secondary'))}
        </section>
        <section class="panel subject-panel" id="subject-coverage" tabindex="-1">
          <div class="panel-heading"><h2>Subjects</h2></div>
          <div class="subject-list">${subjects.length ? subjects.map((subject, index) => {
            const count = subjectCounts[index].count;
            return `<button type="button" data-action="view-subject" value="${escapeHtml(subject.id)}">
              <span class="subject-marker" aria-hidden="true"></span><b>${escapeHtml(subject.label)}</b>
              <span>${formatNumber(count)} ${count === 1 ? 'question' : 'questions'}</span>${icon('chevron')}
            </button>`;
          }).join('') : '<p>No subjects available.</p>'}</div>
        </section>
      </div>`;
  }

  async function loadPage(next) {
    let query;
    if (next === 'questions') {
      query = supabase.from('questions').select(questionColumns, { count: 'exact' }).order('id', { ascending: false });
    } else if (next === 'students') {
      query = supabase.from('profiles').select('id,full_name,phone,education_level,created_at', { count: 'exact' })
        .eq('role', 'student').order('created_at', { ascending: false, nullsFirst: false }).order('id');
    } else {
      query = supabase.from('exam_attempts').select('id,student_id,subject_id,score,total_questions,started_at,submitted_at', { count: 'exact' })
        .order('id', { ascending: false });
    }
    if (subjectFilter && next !== 'students') query = query.eq('subject_id', subjectFilter);
    if (searchFilter && next !== 'results') {
      const term = searchFilter.replace(/[\\%_*]/g, '\\$&');
      query = query.ilike(next === 'questions' ? 'question_text' : 'full_name', `%${term}%`);
    }
    const { data, count } = check(await query.range(pageIndex * pageSize, (pageIndex + 1) * pageSize - 1));

    const studentNames = new Map();
    if (next === 'results') {
      const ids = [...new Set(data.map(row => row.student_id).filter(Boolean))];
      if (ids.length) {
        const { data: profiles } = check(await supabase.from('profiles').select('id,full_name').in('id', ids));
        for (const profile of profiles) studentNames.set(profile.id, profile.full_name);
      }
    }
    return { rows: data, count, studentNames };
  }

  function renderQuestions(questions, compact = false) {
    const headers = ['Question', 'Subject', 'Status', ...(compact ? [] : ['Answer', 'Actions'])];
    const rows = questions.map(question => `<tr>
      <td class="question-cell">${escapeHtml(question.question_text)}</td>
      <td><span class="subject-pill">${escapeHtml(subjectName(question.subject_id))}</span></td>
      <td><span class="status-pill ${question.is_published ? 'positive' : ''}">${question.is_published ? 'Published' : 'Draft'}</span></td>
      ${compact ? '' : `<td>${escapeHtml(question.question_keys?.correct_option || '—')}</td><td>
        <div class="row-actions">
          <button type="button" data-action="edit" value="${escapeHtml(question.id)}" aria-label="Edit question" title="Edit question">${icon('edit')}</button>
          <button type="button" class="danger-icon" data-action="delete" value="${escapeHtml(question.id)}" aria-label="Delete question" title="Delete question">${icon('trash')}</button>
        </div></td>`}
    </tr>`).join('');
    return table(headers, rows, compact ? 'Recent questions' : 'Question bank');
  }

  function renderList(next, { rows, count, studentNames }) {
    if (!rows.length) {
      if (searchFilter || subjectFilter) {
        return emptyState('search', 'No matching records', 'Try different search terms or clear the filter.', action('Clear filters', 'nav', 'close', 'secondary', next));
      }
      if (next === 'questions') {
        return emptyState('book', 'No questions yet', 'Add an individual question or import a batch from CSV.', action('New question', 'add', 'plus', 'secondary'));
      }
      return next === 'students' ?
        emptyState('people', 'No registered students yet', 'Students appear here after creating a student account.') :
        emptyState('chart', 'No exam attempts yet', 'Student exam activity appears here as attempts are recorded.');
    }
    let markup;
    if (next === 'questions') {
      markup = renderQuestions(rows);
    } else if (next === 'students') {
      markup = table(['Student name', 'Phone number', 'Education level', 'Registered'],
        rows.map(row => `<tr><td class="question-cell">${escapeHtml(row.full_name || 'Unnamed student')}</td>
          <td>${escapeHtml(row.phone || '—')}</td><td>${escapeHtml(row.education_level || '—')}</td><td>${formatDate(row.created_at)}</td></tr>`).join(''),
        'Registered students');
    } else {
      markup = table(['Student name', 'Subject', 'Score', 'Status', 'Date'],
        rows.map(row => `<tr><td class="question-cell">${escapeHtml(studentNames.get(row.student_id) || 'Unknown student')}</td>
          <td>${escapeHtml(subjectName(row.subject_id))}</td>
          <td>${row.submitted_at && row.score != null && row.total_questions > 0 ? `${formatNumber(row.score)} / ${formatNumber(row.total_questions)}` : '—'}</td>
          <td><span class="status-pill ${row.submitted_at ? 'positive' : ''}">${row.submitted_at ? 'Submitted' : 'In progress'}</span></td>
          <td>${formatDate(row.submitted_at || row.started_at)}</td></tr>`).join(''), 'Examination results');
    }
    return markup + `<div class="pagination"><span>${formatNumber(pageIndex * pageSize + 1)}–${formatNumber(Math.min((pageIndex + 1) * pageSize, count))} of ${formatNumber(count)}</span>
      <div><button type="button" class="ui-button secondary" data-action="previous" ${pageIndex === 0 ? 'disabled' : ''}>Previous</button>
      <button type="button" class="ui-button secondary" data-action="next" ${(pageIndex + 1) * pageSize >= count ? 'disabled' : ''}>Next</button></div></div>`;
  }

  function openDialog(title, description, body) {
    const dialog = root.querySelector('#admin-dialog');
    dialog.innerHTML = `<div class="dialog-heading"><div><h2 id="dialog-title">${title}</h2><p>${description}</p></div>
      <button class="close-button" type="button" data-action="close" aria-label="Close dialog">${icon('close')}</button></div>${body}`;
    dialog.oncancel = event => {
      if (dialog.dataset.busy) event.preventDefault();
    };
    dialog.showModal();
    return dialog;
  }

  function dialogFooter(label, variant = 'primary', disabled = false) {
    return `<p class="message is-error" data-form-message role="status"></p>
      <div class="dialog-footer"><button type="button" class="ui-button secondary" data-action="close">Cancel</button>
      <button class="ui-button ${variant}" type="submit" ${disabled ? 'disabled' : ''}>${label}</button></div>`;
  }

  function showQuestionForm(question = null) {
    if (!subjects.length) {
      toast('Subjects are unavailable. Refresh the page and retry.', true);
      return;
    }
    const choices = subjects.filter(subject => subjectLabels.has(subject.name) || subject.id === question?.subject_id);
    const dialog = openDialog(question ? 'Edit question' : 'New question', 'Enter the question, four options and the correct answer.', `
      <form class="dialog-form">
        <label for="question-subject">Subject</label>
        <select name="subject_id" id="question-subject" required autofocus>${subjectOptions(choices, question?.subject_id || subjectFilter, 'Select subject')}</select>
        <label for="question-text">Question text</label>
        <textarea name="question_text" id="question-text" rows="3" required>${escapeHtml(question?.question_text)}</textarea>
        <div class="option-grid">${letters.map(letter => {
          const field = 'option_' + letter.toLowerCase();
          return `<div><label for="${field}">Option ${letter}</label><input id="${field}" name="${field}" value="${escapeHtml(question?.[field])}" required></div>`;
        }).join('')}</div>
        <label for="question-answer">Correct answer</label>
        <select id="question-answer" name="correct_option" required><option value="">Select the correct option</option>${letters.map(letter =>
          `<option ${letter === question?.question_keys?.correct_option ? 'selected' : ''}>${letter}</option>`).join('')}</select>
        <label for="question-explanation">Answer explanation <small>Optional</small></label>
        <textarea id="question-explanation" name="explanation" rows="2">${escapeHtml(question?.question_keys?.explanation)}</textarea>
        <label class="check-field"><input name="is_published" type="checkbox" ${question?.is_published ? 'checked' : ''}> Publish for student practice</label>
        ${dialogFooter(question ? 'Save changes' : 'Save question')}
      </form>`);
    dialog.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget;
      const payload = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
      payload.is_published = form.elements.is_published.checked;
      runMutation(dialog, async () => {
        check(await supabase.rpc('jis_admin_save_questions', { batch: [payload], edit_id: question?.id ?? null }));
      }, question ? 'Question updated.' : 'Question added.');
    };
  }

  function showDelete(question) {
    const dialog = openDialog('Delete question?', 'Deleting this question also removes its answer key and explanation.', `
      <form class="dialog-form"><blockquote>${escapeHtml(question.question_text)}</blockquote>${dialogFooter('Delete question', 'danger')}</form>`);
    dialog.querySelector('form').onsubmit = event => {
      event.preventDefault();
      runMutation(dialog, async () => {
        check(await supabase.from('questions').delete().eq('id', question.id).select('id').single());
      }, 'Question deleted.');
    };
  }

  function showImport() {
    const dialog = openDialog('Bulk upload', `Import up to ${maxBatchSize} questions at a time. Imported questions are saved as drafts.`, `
      <form class="dialog-form">
        ${action('Download CSV template', 'template', 'file', 'secondary')}
        <label for="csv-file">Questions CSV</label><input id="csv-file" name="csv" type="file" accept=".csv,text/csv" required>
        <p class="csv-preview" role="status"></p>
        ${dialogFooter('Import questions', 'primary', true)}
      </form>`);
    const form = dialog.querySelector('form');
    const fileInput = form.elements.csv;
    const submit = form.querySelector('[type="submit"]');
    const message = form.querySelector('[data-form-message]');
    const preview = form.querySelector('.csv-preview');
    let batch = null;
    let readVersion = 0;
    fileInput.onchange = async () => {
      const version = ++readVersion;
      const file = fileInput.files[0];
      batch = null;
      submit.disabled = true;
      preview.textContent = '';
      message.textContent = '';
      if (!file) return;
      try {
        if (file.size > 2 * 1024 * 1024) throw new Error('Choose a CSV file under 2 MB.');
        const parsed = parseQuestionsCsv(await file.text(), subjects.filter(subject => subjectLabels.has(subject.name)));
        if (version !== readVersion || !form.isConnected) return;
        batch = parsed;
        submit.disabled = false;
        preview.textContent = `${batch.length} ${batch.length === 1 ? 'question' : 'questions'} ready to import.`;
      } catch (error) {
        if (version === readVersion) message.textContent = error.message;
      }
    };
    form.onsubmit = event => {
      event.preventDefault();
      if (!batch) return;
      runMutation(dialog, async () => {
        check(await supabase.rpc('jis_admin_save_questions', { batch }));
      }, `${batch.length} ${batch.length === 1 ? 'question' : 'questions'} imported.`);
    };
  }

  async function runMutation(dialog, mutate, success) {
    if (dialog.dataset.busy) return;
    const message = dialog.querySelector('[data-form-message]');
    const controls = [...dialog.querySelectorAll('button,input,textarea,select')].filter(element => !element.disabled);
    message.textContent = '';
    dialog.dataset.busy = 'true';
    controls.forEach(element => { element.disabled = true; });
    try {
      await mutate();
      if (!dialog.isConnected) return;
      dialog.close();
      toast(success);
      loadView();
    } catch (error) {
      if (error.code === '42501') {
        showGate('This account does not have administrator access.', true);
      } else if (error.code === 'P0002' || error.code === 'PGRST116') {
        message.textContent = 'This question is no longer available.';
      } else if (error.code === '22023') {
        message.textContent = error.message;
      } else {
        message.textContent = 'The change could not be confirmed. Check the question bank before trying again.';
      }
    } finally {
      delete dialog.dataset.busy;
      controls.forEach(element => { element.disabled = false; });
    }
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([csvTemplate], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'jis-jamb-questions.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function toast(message, error = false) {
    const notice = root.querySelector('.toast');
    if (!notice) return;
    clearTimeout(toastTimeout);
    notice.innerHTML = `${icon(error ? 'close' : 'check')}<span>${escapeHtml(message)}</span>`;
    notice.hidden = false;
    toastTimeout = setTimeout(() => { notice.hidden = true; }, 6000);
  }

  async function signOut(button) {
    button.disabled = true;
    try {
      check(await supabase.auth.signOut({ scope: 'local' }));
    } catch {
      if (currentUser) toast('Sign-out failed. Please try again.', true);
      else root.querySelector('#auth-message').textContent = 'Sign-out failed. Please try again.';
      button.disabled = false;
    }
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const name = button.dataset.action;
    if (name === 'signout') {
      signOut(button);
      return;
    }
    if (!currentUser) return;
    switch (name) {
      case 'nav': navigate(button.value); break;
      case 'coverage': {
        const panel = root.querySelector('#subject-coverage');
        panel?.focus();
        panel?.scrollIntoView({ block: 'nearest' });
        break;
      }
      case 'view-subject': navigate('questions', button.value); break;
      case 'reload': loadView(); break;
      case 'add': showQuestionForm(); break;
      case 'edit':
      case 'delete': {
        const question = questionRows.find(row => String(row.id) === button.value);
        if (question && name === 'edit') showQuestionForm(question);
        if (question && name === 'delete') showDelete(question);
        break;
      }
      case 'import': showImport(); break;
      case 'template': downloadTemplate(); break;
      case 'close': root.querySelector('#admin-dialog').close(); break;
      case 'previous':
      case 'next':
        pageIndex += name === 'next' ? 1 : -1;
        loadView();
        break;
    }
  });

  root.addEventListener('change', event => {
    if (event.target.id === 'subject-filter') {
      subjectFilter = event.target.value;
      pageIndex = 0;
      loadView();
    }
  });

  root.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id === 'list-filters') {
      event.preventDefault();
      searchFilter = form.elements.search?.value.trim() || '';
      pageIndex = 0;
      loadView();
    }
    if (form.id === 'admin-login') {
      event.preventDefault();
      const button = form.querySelector('button');
      const message = root.querySelector('#auth-message');
      button.disabled = true;
      message.classList.remove('is-error');
      message.textContent = 'Signing in…';
      try {
        check(await supabase.auth.signInWithPassword({
          email: form.elements.email.value.trim(),
          password: form.elements.password.value,
        }));
      } catch {
        message.classList.add('is-error');
        message.textContent = 'Sign-in failed. Check your email and password and try again.';
        button.disabled = false;
      }
    }
  });

  showGate('', false, true);
  supabase.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => verifySession(session), 0);
  });
}
