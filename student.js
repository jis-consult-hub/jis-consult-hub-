import { mountExam, subjectSlugs } from './student-exam.js';

export function mountStudent(supabase, page, publishableKey) {
  const isRegistration = page === 'register';
  const initialSubject = new URLSearchParams(location.search).get('subject');
  const callbackError = new URLSearchParams(location.hash.slice(1)).has('error_code');
  const subjectQuery = [...subjectSlugs.values()].includes(initialSubject) ? '?subject=' + initialSubject : '';
  const byId = id => document.getElementById(id);
  const gate = byId('student-gate');
  const practice = byId('student-practice');
  const form = byId('auth-form');
  const fields = byId('registration-fields');
  const status = byId('student-status');
  const practiceStatus = byId('practice-status');
  const accountSwitch = byId('account-switch');
  const restricted = byId('account-restricted');
  const exam = mountExam(supabase, publishableKey, initialSubject);
  let currentStudent = null;
  let authVersion = 0;
  let registrationSent = false;

  byId('account-title').textContent = isRegistration ? 'Student Registration' : 'Student Login';
  byId('account-intro').textContent = isRegistration
    ? 'Create a student account to access JAMB CBT practice.'
    : 'Sign in to access your JAMB CBT practice.';
  fields.hidden = !isRegistration;
  for (const field of fields.querySelectorAll('input, select')) field.required = isRegistration;
  form.elements.password.autocomplete = isRegistration ? 'new-password' : 'current-password';
  if (isRegistration) form.elements.password.minLength = 6;
  form.querySelector('button').textContent = isRegistration ? 'Create account' : 'Student Login';
  accountSwitch.querySelector('span').textContent = isRegistration ? 'Already registered?' : 'New student?';
  const alternate = accountSwitch.querySelector('a');
  alternate.href = (isRegistration ? '/login/' : '/register/') + subjectQuery;
  alternate.textContent = isRegistration ? 'Student Login' : 'Student Registration';

  function showGate(message = '', session = false, admin = false) {
    currentStudent = null;
    exam.reset();
    practice.hidden = true;
    gate.hidden = false;
    form.hidden = session || registrationSent;
    accountSwitch.hidden = session;
    restricted.hidden = !session;
    restricted.querySelector('a').hidden = !admin;
    status.textContent = message;
  }

  async function verifySession(session) {
    const version = ++authVersion;
    if (!session) {
      showGate(registrationSent ? 'Check your email for a confirmation link, then sign in.'
        : callbackError ? 'This confirmation link could not be used. Try signing in.' : '');
      return;
    }
    if (session.user.id !== currentStudent) {
      showGate('Checking your student access…', true);
      restricted.hidden = true;
    }
    try {
      const { data: profile, error } = await supabase.from('profiles')
        .select('role,full_name').eq('id', session.user.id).maybeSingle();
      if (version !== authVersion) return;
      if (error) throw error;
      if (profile?.role !== 'student') {
        showGate('A student account is required to access this portal.', true, profile?.role === 'admin');
        return;
      }
      if (page !== 'student') {
        location.replace('/student/' + subjectQuery);
        return;
      }
      if (session.user.id === currentStudent) return;
      currentStudent = session.user.id;
      byId('student-welcome').textContent = profile.full_name ? 'Welcome, ' + profile.full_name + '.' : '';
      practice.hidden = false;
      gate.hidden = true;
      exam.open(currentStudent);
    } catch {
      if (version === authVersion) showGate('Could not verify student access. Sign in again to retry.', true);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    status.textContent = isRegistration ? 'Creating your account…' : 'Signing in…';
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    try {
      if (isRegistration) {
        const full_name = form.elements.fullName.value.trim();
        const phone = form.elements.phone.value.trim();
        const education_level = form.elements.level.value;
        if (!full_name || !phone || !education_level) {
          status.textContent = 'Please complete your name, phone number and education level.';
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: {
            emailRedirectTo: location.origin,
            data: { full_name, phone, education_level }
          }
        });
        if (error) throw error;
        if (!data.session) {
          registrationSent = true;
          form.reset();
          showGate('Check your email for a confirmation link, then sign in.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        form.reset();
      }
    } catch (error) {
      status.textContent = error.message || 'Something went wrong. Please try again.';
    } finally {
      button.disabled = false;
    }
  });

  for (const button of document.querySelectorAll('#student-site [data-sign-out]')) {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) throw error;
      } catch {
        const message = practice.hidden ? status : practiceStatus;
        message.textContent = 'Could not sign out. Please try again.';
      } finally {
        button.disabled = false;
      }
    });
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => verifySession(session), 0);
  });
}
