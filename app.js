'use strict';

let recoveryMode = false;
let practiceLoadRequest = 0;
let practiceCheckRequest = 0;
let pendingPracticeSubject = '';
function clearPendingPracticeSubject() {
  pendingPracticeSubject = '';
  sessionStorage.removeItem('rightMarkPracticeSubject');
}
// Students without an email sign up with a username. It maps to a fixed placeholder address,
// so no lookup is needed and no real email is exposed. The mailbox does not exist.
const USERNAME_DOMAIN = 'students.rightmarkexam.in';
let signupMethod = 'username';
let studentTrack = '';
let passwordChangeMode = false;
const loginNameOf = email => String(email || '').replace(/@students\.rightmarkexam\.in$/i, '');
const trackLabels = {school: 'School (Classes 6–12)', competitive: 'Competitive exams'};
const usernameEmail = name => name.toLowerCase() + '@' + USERNAME_DOMAIN;
const loginEmail = text => { const v = text.trim(); return v.includes('@') ? v : usernameEmail(v); };
const validTrack = v => v === 'school' || v === 'competitive' ? v : '';
// A missing level or class means the item is shared, so it stays visible to everyone.
const matchesTrack = level => !studentTrack || !level || level === studentTrack;
const materialTrack = item => { const c = String(item.class_name || ''); return !c ? '' : /competitive/i.test(c) ? 'competitive' : 'school'; };
function showLoginIdentity(email) {
  const suffix = '@' + USERNAME_DOMAIN;
  const isUsername = !!email && email.toLowerCase().endsWith(suffix);
  $('profileLoginLabel').textContent = isUsername ? 'Username' : 'Email';
  $('profileEmail').textContent = isUsername ? email.slice(0, -suffix.length) : email || '—';
}
function applyTrackUI() {
  const sw = document.querySelector('.subjects .switch');
  const note = $('trackNote');
  const buttons = sw.querySelectorAll('button');
  if (studentTrack) {
    for (const b of buttons) {
      const target = b.getAttribute('aria-controls');
      const on = target === studentTrack;
      b.setAttribute('aria-pressed', String(on));
      $(target).hidden = !on;
    }
    sw.hidden = true;
    note.hidden = false;
    note.replaceChildren(document.createTextNode('Showing ' + trackLabels[studentTrack] + '. '));
    appendAction(note, 'Change', () => showPage('dashboard'), 'linkButton');
  } else {
    sw.hidden = false;
    note.hidden = true;
    for (const b of buttons) $(b.getAttribute('aria-controls')).hidden = b.getAttribute('aria-pressed') !== 'true';
  }
  for (const b of document.querySelectorAll('#trackCard [data-track]')) b.setAttribute('aria-pressed', String(b.dataset.track === studentTrack));
  $('trackStatus').textContent = studentTrack
    ? 'You are seeing ' + trackLabels[studentTrack] + ' content. You can change this any time.'
    : 'Choose one to see only content that matches your preparation. Until then you see everything.';
}
async function saveTrack(value) {
  if (!sb || !currentUserId || adminMode || value === studentTrack) return;
  const buttons = document.querySelectorAll('#trackCard [data-track]');
  buttons.forEach(b => b.disabled = true);
  try {
    const {error} = await sb.auth.updateUser({data: {education_track: value}});
    if (error) throw error;
    studentTrack = value;
    applyTrackUI();
    loadStudyMaterials();
    $('trackStatus').textContent = 'Saved. You are now seeing ' + trackLabels[value] + ' content.';
  } catch (e) {
    $('trackStatus').textContent = 'Could not save your choice: ' + (e.message || 'please try again.');
  } finally {
    buttons.forEach(b => b.disabled = false);
  }
}
function toggleMode() {
  const signup = $('mode').value === 'signup';
  const byUsername = signup && signupMethod === 'username';
  $('authForm').classList.toggle('recovering', recoveryMode);
  $('accountTitle').textContent = recoveryMode ? 'Set a new password' : signup ? 'Create your account' : 'Log in';
  $('accountIntro').textContent = recoveryMode ? 'Choose a new password.' : signup
    ? 'It takes a minute. No email? Sign up with a username.' : 'Use your username or email and password.';
  ['confirmWrap', 'nameWrap', 'mobileWrap', 'addressWrap', 'courseWrap', 'trackWrap'].forEach(id => {
    $(id).classList.toggle('hidden', !signup);
  });
  $('usernameWrap').classList.toggle('hidden', !byUsername);
  $('emailWrap').classList.toggle('hidden', byUsername);
  $('emailLabel').textContent = signup ? 'Email address' : 'Username or email';
  $('email').placeholder = signup ? 'Enter your email' : 'Username or email';
  $('email').type = signup ? 'email' : 'text';
  $('email').autocomplete = signup ? 'email' : 'username';
  $('password').autocomplete = signup ? 'new-password' : 'current-password';
  $('authButton').textContent = signup ? 'Create account' : 'Log in';
  $('resetPasswordButton').hidden = signup || recoveryMode;
  $('authSwitchText').textContent = signup ? 'Already have an account?' : 'New here?';
  $('authSwitchButton').textContent = signup ? 'Log in' : 'Create an account';
  $('signupMethodRow').classList.toggle('hidden', !signup || recoveryMode);
  $('signupMethodButton').textContent = byUsername ? 'Have an email? Sign up with email instead' : 'No email? Sign up with a username instead';
  const need = {fullName: signup, mobileNumber: signup, schoolAddress: signup, classCourse: signup, confirm: signup, username: byUsername, email: !byUsername};
  for (const [id, required] of Object.entries(need)) {
    const field = $(id); field.required = required; field.setAttribute('aria-required', String(required));
  }
}
function say(t, bad = false) {
  $('accountMessage').textContent = t;
  $('accountMessage').classList.toggle('isError', bad);
  $('accountMessage').classList.toggle('isSuccess', !bad);
}
async function authenticate() {
  if (recoveryMode) return saveRecoveredPassword();
  if (!sb) {
    say('Supabase is not connected.', true);
    return;
  }
  const signup = $('mode').value === 'signup';
  const byUsername = signup && signupMethod === 'username';
  const password = $('password').value;
  let email = '';
  let username = '';
  if (byUsername) {
    username = $('username').value.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      say('Username must be 3–20 letters, numbers or _ with no spaces.', true);
      return;
    }
    email = usernameEmail(username);
  } else {
    const entered = $('email').value.trim();
    if (!entered) {
      say(signup ? 'Enter your email address.' : 'Enter your username or email.', true);
      return;
    }
    if (signup && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(entered)) {
      say('Enter a valid email address.', true);
      return;
    }
    email = signup ? entered : loginEmail(entered);
  }
  if (!password) {
    say('Enter your password.', true);
    return;
  }
  if (password.length < 6) {
    say('Password must contain at least 6 characters.', true);
    return;
  }
  const fullName = $('fullName').value.trim();
  const mobile = $('mobileNumber').value.trim();
  const address = $('schoolAddress').value.trim();
  const course = $('classCourse').value.trim();
  const track = validTrack(document.querySelector('input[name="educationTrack"]:checked')?.value);
  if (signup) {
    if (!fullName || !mobile || !address || !course) {
      say('Complete all registration fields.', true);
      return;
    }
    if (!track) {
      say('Choose School or Competitive exams.', true);
      return;
    }
    if (!/^[6-9][0-9]{9}$/.test(mobile)) {
      say('Enter a valid 10-digit Indian mobile number.', true);
      return;
    }
    if (password !== $('confirm').value) {
      say('Passwords do not match.', true);
      return;
    }
  }
  $('authButton').disabled = true;
  $('authButton').textContent = signup ? 'Creating account…' : 'Signing in…';
  try {
    if (signup) {
      const r = await sb.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            mobile_number: mobile,
            school_college_address: address,
            class_course: course,
            education_track: track,
            ...(byUsername ? {username} : {})
          }
        }
      });
      if (r.error) throw r.error;
      if (r.data.session) {
        const u = r.data.user;
        const {
          error
        } = await sb.from('profiles').upsert({
          id: u.id,
          full_name: fullName,
          email,
          mobile_number: mobile,
          school_college_address: address,
          class_course: course
        }, {
          onConflict: 'id'
        });
        if (error) throw error;
        say('Registration successful. Your profile details are saved.');
        await updateSession();
        if (pendingPracticeSubject) { showPage('practice',{subject:pendingPracticeSubject}); sessionStorage.removeItem('rightMarkPracticeSubject'); }
        else showPage('dashboard');
      } else {
        say(byUsername
          ? 'Your account was created but cannot sign in yet. Please contact RIGHT MARK at rightmarkexam@gmail.com.'
          : 'Registration received. Please confirm your email, then log in.');
      }
    } else {
      const r = await sb.auth.signInWithPassword({
        email,
        password
      });
      if (r.error) throw r.error;
      say('Login successful.');
      await updateSession();
      if (pendingPracticeSubject) { showPage('practice',{subject:pendingPracticeSubject}); sessionStorage.removeItem('rightMarkPracticeSubject'); }
      else showPage('dashboard');
    }
  } catch (e) {
    say(byUsername && /already registered/i.test(e.message || '') ? 'That username is taken. Please try another.' : e.message || 'Authentication failed.', true);
  } finally {
    $('authButton').disabled = false;
    toggleMode();
  }
}
async function resetPassword() {
  if (!sb) {
    say('Supabase is not connected.', true);
    return;
  }
  let email = $('email').value.trim();
  if (!email) {
    say('Enter your email address first.', true);
    return;
  }
  if (!email.includes('@')) {
    say('Accounts made with a username cannot be reset by email. Ask your teacher, or write to rightmarkexam@gmail.com with your username.', true);
    return;
  }
  const button = $('resetPasswordButton');
  button.disabled = true;
  button.textContent = 'Sending link…';
  try {
    let r = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin
    });
    if (r.error) throw r.error;
    say('If the email is registered, a password reset link will be sent.');
  } catch (e) {
    say(e.message || 'Could not request reset.', true);
  } finally {
    button.disabled = false;
    button.textContent = 'Forgot password?';
  }
}
function cancelPasswordChange() {
  passwordChangeMode = false;
  recoveryMode = false;
  $('newPasswordWrap').classList.add('hidden');
  $('authButton').classList.remove('hidden');
  $('newPassword').value = '';
  $('newPasswordConfirm').value = '';
  toggleMode();
}
function beginPasswordRecovery() {
  recoveryMode = true;
  $('mode').value = 'signin';
  toggleMode();
  $('newPasswordWrap').classList.remove('hidden');
  $('authButton').classList.add('hidden');
  $('accountMessage').textContent = 'Choose a new password for your account.';
  showPage('account', {mode:'signin'});
  $('newPassword').focus();
}
async function saveRecoveredPassword() {
  const password = $('newPassword').value;
  if (password.length < 6) return say('Password must contain at least 6 characters.', true);
  if (password !== $('newPasswordConfirm').value) return say('Passwords do not match.', true);
  const button = $('saveNewPassword');
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const {error} = await sb.auth.updateUser({password});
    if (error) throw error;
    recoveryMode = false;
    passwordChangeMode = false;
    toggleMode();
    $('newPasswordWrap').classList.add('hidden');
    $('authButton').classList.remove('hidden');
    $('newPassword').value = '';
    $('newPasswordConfirm').value = '';
    say('Password updated. You can now use your new password.');
    await updateSession();
    showPage('dashboard');
  } catch (e) {
    say(e.message || 'Could not update your password. Reopen the recovery link and try again.', true);
  } finally {
    button.disabled = false;
    button.textContent = 'Save new password';
  }
}
document.addEventListener('DOMContentLoaded', () => {
  // A native GET would reload /? if a script is stale or delayed.
  $('authForm').addEventListener('submit', e => { e.preventDefault(); authenticate(); });
  $('authButton').disabled = !sb;
  $('saveNewPassword').addEventListener('click', saveRecoveredPassword);
  document.querySelectorAll('[data-password]').forEach(button => button.addEventListener('click', () => {
    const input = $(button.dataset.password);
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    button.textContent = reveal ? 'Hide' : 'Show';
    button.setAttribute('aria-pressed', String(reveal));
    button.setAttribute('aria-label', `${reveal ? 'Hide' : 'Show'} ${input.id === 'confirm' ? 'confirmation password' : input.id === 'newPassword' ? 'new password' : 'password'}`);
  }));
});
// Counts one visit per student per Indian calendar day. Failures stay silent so tracking never interrupts study.
let openedKey = '';
async function recordActivity(activity) {
  if (!sb || !currentUserId || adminMode) return false;
  try {
    const {error} = await sb.rpc('record_activity', {p_activity: activity});
    return !error;
  } catch {
    return false;
  }
}
async function recordOpened() {
  if (!currentUserId || adminMode) return;
  const key = currentUserId + new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Kolkata'});
  if (key === openedKey) return;
  openedKey = key;
  if (!await recordActivity('opened') && openedKey === key) openedKey = '';
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) recordOpened(); });
const studentPages = new Set(['home', 'practice', 'tests', 'materials', 'results', 'dashboard', 'account']);
let adminMode = false;
function allowPage(id) {
  if (!adminMode || !studentPages.has(id) || (id === 'account' && recoveryMode)) return true;
  location.replace('admin.html');
  return false;
}
function loadPage(id, options) {
  if (passwordChangeMode && id !== 'account') cancelPasswordChange();
  if (id === 'practice') loadPracticeExams(options.subject);
  if (id === 'tests') loadOnlineTests();
  if (id === 'results') loadOnlineResults();
  if (id === 'materials') loadStudyMaterials();
}
// Called by core.js whenever the signed-in user may have changed.
async function onSession(u, request) {
  $('signedOut').classList.toggle('hidden', !!u);
  $('signedIn').classList.toggle('hidden', !u);
  syncAccountLinks();
  $('profileDetails').classList.toggle('hidden', !u);
  if (!u) {
    adminMode = false;
    studentTrack = '';
    applyTrackUI();
    $('materialsMessage').textContent = 'Log in to view published study materials.';
    $('materialsList').innerHTML = '';
    $('dashMessage').textContent = 'Please log in to view your dashboard.';
    $('resultsSummary').hidden = true;
    $('resultsSummary').replaceChildren();
    $('resultsContent').replaceChildren();
    ['attemptCount','bestPercentage','latestAttempt'].forEach(id => $(id).textContent = '—');
    return;
  }
  $('dashMessage').textContent = 'Loading your account information…';
  markyStatus('dashMessage', 'loading');
  showLoginIdentity(u.email);
  studentTrack = validTrack(u.user_metadata?.education_track);
  applyTrackUI();
  $('profileName').textContent = u.user_metadata?.full_name || 'Not added yet';
  $('profileRole').textContent = 'Student';
  try {
    const p = await sb.from('profiles').select('full_name,email,role').eq('id', u.id).maybeSingle();
    if (request !== sessionRequest) return;
    if (p.error) throw p.error;
    if (p.data) {
      $('profileName').textContent = p.data.full_name || u.user_metadata?.full_name || 'Not added yet';
      showLoginIdentity(p.data.email || u.email);
      $('profileRole').textContent = p.data.role || 'student';
      adminMode = p.data.role === 'admin';
      if (adminMode) { studentTrack = ''; applyTrackUI(); }
      if (adminMode) {
        // Administrators work in admin.html. Institute information stays readable here.
        if (studentPages.has(document.querySelector('.page.active').id) && !recoveryMode) location.replace('admin.html');
        return;
      }
      recordOpened();
      loadStudyMaterials();
      const firstName = (p.data.full_name || u.user_metadata?.full_name || '').trim().split(/\s+/)[0];
      $('dashMessage').textContent = firstName ? 'Welcome, ' + firstName + '! Ready to practise?' : 'Welcome! Ready to practise?';
      markyStatus('dashMessage', 'welcome');
      loadDashboardSummary(u.id, request);
    } else {
      adminMode = false;
      recordOpened();
      $('dashMessage').textContent = 'You are logged in, but your profile record has not been created yet.';
    }
  } catch (e) {
    if (request !== sessionRequest) return;
    adminMode = false;
    $('dashMessage').textContent = 'You are logged in. Profile details could not be loaded: ' + (e.message || 'database access error');
  }
}
function clearSession() {
  practiceCheckRequest++;
  practiceLoadRequest++;
  examLoadRequest++;
  document.querySelector('.submitDialog')?.close();
  $('testCatalog').hidden=false;
  $('availableExams').replaceChildren();
  resetPracticeCatalog();
  $('practiceMessage').hidden=false;
  clearPendingPracticeSubject();
  materialsLoadRequest++;
  if (onlineTimer) clearInterval(onlineTimer);
  onlineTimer = null;
  activeOnlineExam = null;
  onlineQuestions = [];
  onlineSelections = {};
  onlineSecondsLeft = 0;
  onlineDeadline = 0;
  onlineDeadlineHandled = false;
  onlineSubmitting = false;
  practiceQuestions = [];
  practiceIndex = 0;
  practiceResponses.clear();
  $('practiceProgress').hidden = true;
  if ($('examRunner')) { $('examRunner').replaceChildren(); $('examRunner').classList.add('hidden'); }
  if ($('practiceQuestionHost')) $('practiceQuestionHost').replaceChildren();
  if ($('resultsContent')) $('resultsContent').replaceChildren();
  if ($('resultsSummary')) { $('resultsSummary').replaceChildren(); $('resultsSummary').hidden = true; }
  if ($('attemptCount')) ['attemptCount','bestPercentage','latestAttempt'].forEach(id => $(id).textContent='—');
  if ($('dashboardNoAttempts')) $('dashboardNoAttempts').hidden=true;
}
async function loadDashboardSummary(userId, request) {
  try {
    const {data, error} = await sb.from('attempts').select('score,total_marks,percentage,created_at').eq('student_id', userId).order('created_at', {ascending:false});
    if (request !== sessionRequest || currentUserId !== userId) return;
    if (error) throw error;
    const attempts = data || [];
    $('dashboardNoAttempts').hidden = attempts.length > 0;
    $('attemptCount').textContent = String(attempts.length);
    $('bestPercentage').textContent = attempts.length ? `${Math.max(...attempts.map(a => Number(a.percentage) || 0))}%` : '—';
    $('latestAttempt').textContent = attempts.length ? `${Number(attempts[0].percentage) || 0}%` : '—';
    $('latestAttempt').title = attempts.length ? new Date(attempts[0].created_at).toLocaleDateString() : 'No exam attempts yet';
  } catch {
    if (request === sessionRequest) { ['attemptCount','bestPercentage','latestAttempt'].forEach(id => $(id).textContent = '—'); $('dashboardNoAttempts').hidden = true; }
  }
}
let materialsLoadRequest = 0;
async function loadStudyMaterials() {
  if (!sb) return;
  const request=++materialsLoadRequest;
  const {
    data: {
      user
    }
  } = await sb.auth.getUser();
  if(request!==materialsLoadRequest)return;
  if (!user) {
    $('materialsMessage').textContent = 'Please log in to view study materials.';
    $('materialsList').innerHTML = '';
    return;
  }
  $('materialsMessage').textContent = 'Loading study materials…';
  markyStatus('materialsMessage', 'loading');
  $('materialsList').innerHTML = '';
  try {
    const {
      data,
      error
    } = await sb.from('study_materials').select('id,title,description,class_name,subject,chapter,file_name,storage_path,is_published,created_at').order('created_at', {
      ascending: false
    });
    if(request!==materialsLoadRequest || currentUserId && user.id!==currentUserId)return;
    if (error) throw error;
    const rows = (data || []).filter(item => item.is_published && matchesTrack(materialTrack(item)));
    $('materialsMessage').textContent = rows.length ? `${rows.length} study material(s) available.` : 'No published study materials are available yet.';
    if (!rows.length) markyStatus('materialsMessage', 'empty');
    for (const item of rows) {
      const card = document.createElement('article');
      card.className = 'materialCard';
      card.appendChild(safeText('strong', '', item.title));
      const meta = [/^\d/.test(item.class_name || '') ? 'Class ' + item.class_name : item.class_name, item.subject || '', item.chapter || ''].filter(Boolean).join(' • ');
      card.appendChild(safeText('div', 'small', meta));
      if (item.description) card.appendChild(safeText('p', 'small', item.description));
      const dl = document.createElement('button');
      dl.className = 'primary';
      dl.textContent = 'Download';
      dl.addEventListener('click', async () => {
        dl.disabled = true;
        try {
          const {
            data: link,
            error: e
          } = await sb.storage.from('study-materials').createSignedUrl(item.storage_path, 120);
          if (e) throw e;
          if (!link?.signedUrl) throw new Error('Download link could not be created.');
          window.open(link.signedUrl, '_blank', 'noopener');
          recordActivity('material');
        } catch (e) {
          $('materialsMessage').textContent = 'Download failed: ' + (e.message || 'Storage access error');
        } finally {
          dl.disabled = false;
        }
      });
      card.appendChild(dl);
      $('materialsList').appendChild(card);
    }
  } catch (e) {
    if(request!==materialsLoadRequest)return;
    $('materialsMessage').textContent = 'Could not load materials: ' + (e.message || 'Check study_materials table and Storage policies.');
    appendAction($('materialsList'),'Retry loading materials',()=>loadStudyMaterials());
  }
}
 // Practice MCQs: question text is public to signed-in students; answer checking stays server-side.
let practiceQuestions = [],
  practiceIndex = 0;
function practiceMessage(message, bad = false) {
  const el = $('practiceMessage');
  el.hidden=false;
  el.textContent = message;
  el.classList.toggle('isError', bad); el.classList.toggle('isSuccess', !bad);
}
async function loadPracticeExams(subject = '', refresh = false) {
  if (!sb) return;
  subject = subject || pendingPracticeSubject || sessionStorage.getItem('rightMarkPracticeSubject') || '';
  if (!refresh && !subject && activeBank && practiceQuestions.length) {
    openPracticeBank(activeBank);
    return;
  }
  pendingPracticeSubject = subject;
  if (subject) sessionStorage.setItem('rightMarkPracticeSubject', subject);
  const request = ++practiceLoadRequest;
  practiceCheckRequest++;
  practiceQuestions = [];
  practiceResponses.clear();
  resetPracticeCatalog();
  $('practiceProgress').hidden = true;
  const host = $('practiceQuestionHost');
  host.replaceChildren();
  if (subject) catalogHeading(subject);
  practiceMessage('Loading question banks…');
  markyStatus('practiceMessage', 'loading');
  try {
    const {data: {user}, error: authError} = await sb.auth.getUser();
    if (request !== practiceLoadRequest) return;
    if (!user) {
      practiceMessage('Log in to practise' + (subject ? ' ' + subject : '') + '.');
      appendAction(host, 'Log in to continue', () => showPage('account', {mode:'signin'}), 'primary');
      return;
    }
    if (authError) throw authError;
    clearPendingPracticeSubject();
    const {data,error} = await sb.from('exams')
      .select('id,title,subject,chapter,class_level,education_level')
      .eq('published', true).order('title');
    if (request !== practiceLoadRequest) return;
    if (error) throw error;
    practiceCatalog = (data || []).filter(bank => matchesTrack(bank.education_level)).map(bank => ({...bank,group:practiceSubject(bank)}));
    if (studentTrack && !practiceCatalog.length && data?.length) {
      practiceMessage('No ' + trackLabels[studentTrack] + ' question banks are published yet.');
      appendAction(host, 'Change learning track', () => showPage('dashboard'));
      return;
    }
    showBankList(subject);
  } catch (e) {
    if (request !== practiceLoadRequest) return;
    practiceMessage('Could not load question banks. Please try again.', true);
    appendAction(host, 'Retry loading banks', () => loadPracticeExams(subject,true));
  }
}
async function startPracticeBank(examId) {
  const request = ++practiceLoadRequest;
  practiceCheckRequest++;
  const host = $('practiceQuestionHost');
  host.innerHTML = '';
  practiceQuestions = [];
  practiceIndex = 0;
  practiceResponses.clear();
  $('practiceProgress').hidden = true;
  if (!examId) {
    $('practiceProgress').hidden = true;
    practiceMessage('Choose a chapter to begin.');
    return;
  }
  try {
    practiceMessage('Loading questions…');
    markyStatus('practiceMessage', 'loading');
    const {
      data,
      error
    } = await sb.from('questions').select('id,question_text,option_a,option_b,option_c,option_d,marks,display_order').eq('exam_id', examId).order('display_order', {
      ascending: true
    });
    if (request !== practiceLoadRequest) return;
    if (error) throw error;
    if (!data?.length) throw new Error('No questions are available in this question bank.');
    practiceQuestions = data;
    $('practiceProgress').hidden = false;
    practiceMessage(`${data.length} questions loaded. Select an answer and check it.`);
    renderPracticeQuestion(0,true);
  } catch (e) {
    if (request !== practiceLoadRequest) return;
    practiceMessage(e.message || 'Could not load questions.', true);
    appendAction(host,'Retry this question bank',()=>startPracticeBank(examId));
  }
}
let examLoadRequest = 0;
let activeOnlineExam = null,
  onlineQuestions = [],
  onlineSelections = {},
  onlineTimer = null,
  onlineSecondsLeft = 0,
  onlineSubmitting = false,
  onlineDeadline = 0,
  onlineDeadlineHandled = false; // The deadline submits once. Later attempts need a student action.
function testMessage(message, bad = false) {
  const el = $('testsMessage');
  el.textContent = message;
  el.classList.toggle('isError', bad); el.classList.toggle('isSuccess', !bad);
}
function resultMessage(message, bad = false) {
  const el = $('resultsMessage');
  el.textContent = message;
  el.classList.toggle('isError', bad); el.classList.toggle('isSuccess', !bad);
}
function liveExamMessage() {
  if (!activeOnlineExam) return '';
  if (onlineSubmitting) return `Submitting ${activeOnlineExam.title}…`;
  if (onlineDeadlineHandled) return `Time ended for ${activeOnlineExam.title}, but submission was not confirmed. Check My results before attempting again.`;
  return `${activeOnlineExam.title} is still in progress. Your answers and timer are preserved.`;
}
async function loadOnlineTests() {
  const host = $('availableExams'),
    runner = $('examRunner');
  if (!sb || activeOnlineExam || (runner.classList.contains('evaluated') && !runner.classList.contains('hidden'))) return;
  const request=++examLoadRequest;
  $('testCatalog').hidden=false;
  runner.classList.add('hidden');
  const {data:{user}} = await sb.auth.getUser();
  if (request!==examLoadRequest) return;
  if (!user) {
    testMessage('Please log in to view and attempt examinations.', true);
    host.innerHTML = '';
    appendAction(host,'Log in to continue',()=>showPage('account',{mode:'signin'}),'primary');
    return;
  }
  testMessage('Loading published examinations…');
  markyStatus('testsMessage', 'loading');
  host.innerHTML = '';
  try {
    const {
      data,
      error
    } = await sb.from('exams').select('id,title,description,duration_minutes,created_at,education_level').eq('published', true).order('created_at', {
      ascending: false
    });
    if(request!==examLoadRequest)return;
    if (error) throw error;
    const exams = (data || []).filter(ex => matchesTrack(ex.education_level));
    if (!exams.length) {
      testMessage(data?.length ? 'No ' + trackLabels[studentTrack] + ' tests are published yet.' : liveExamMessage() || 'No examinations have been published yet. Please check again later.');
      markyStatus('testsMessage', 'empty');
      appendAction(host,'Check again',()=>loadOnlineTests());
      return;
    }
    testMessage('The timer starts when you open a test. Review your answers after submission.');
    exams.forEach(ex => {
      const card = document.createElement('div');
      card.className = 'examCard';
      card.appendChild(safeText('strong', '', ex.title));
      if (ex.description) card.appendChild(safeText('p', 'small', ex.description));
      card.appendChild(safeText('p', 'small', `Duration: ${ex.duration_minutes} minutes`));
      const btn = document.createElement('button');
      btn.className = 'primary';
      btn.textContent = 'Start examination';
      btn.addEventListener('click', () => startOnlineExam(ex.id));
      card.appendChild(btn);
      host.appendChild(card);
    });
  } catch (e) {
    if(request!==examLoadRequest)return;
    testMessage('Could not load examinations: ' + (e.message || 'Check exams table and access policies.'), true);
    appendAction(host,'Retry loading examinations',()=>loadOnlineTests());
  }
}
async function startOnlineExam(examId) {
  const request=++examLoadRequest;
  if (activeOnlineExam) {
    if (activeOnlineExam.id === examId) {
      $('examRunner').classList.remove('hidden');
      $('examRunner').scrollIntoView({behavior:motionOff.matches?'auto':'smooth',block:'start'});
      return;
    }
    if (!confirm('A test is already in progress. Submit it now and start another?')) return;
    await submitOnlineExam(true);
    if (activeOnlineExam) return;
  }
  try {
    const {
      data: {
        user
      }
    } = await sb.auth.getUser();
    if (!user) throw new Error('Please log in first.');
    const {
      data: ex,
      error: ee
    } = await sb.from('exams').select('id,title,description,duration_minutes').eq('id', examId).eq('published', true).single();
    if (ee) throw ee;
    const {
      data: qs,
      error: qe
    } = await sb.from('questions').select('id,question_text,option_a,option_b,option_c,option_d,marks,display_order').eq('exam_id', examId).order('display_order', {
      ascending: true
    });
    if (qe) throw qe;
    if (!qs?.length) throw new Error('This examination has no questions yet.');
    if(request!==examLoadRequest)return;
    $('testCatalog').hidden=true;
    activeOnlineExam = ex;
    onlineQuestions = qs;
    onlineSelections = {};
    onlineSubmitting = false;
    onlineSecondsLeft = Math.max(1, Number(ex.duration_minutes) || 30) * 60;
    onlineDeadline = Date.now() + onlineSecondsLeft * 1000;
    onlineDeadlineHandled = false;
    $('examRunner').classList.remove('hidden');
    renderOnlineExam();
    startOnlineTimer();
    $('examRunner').scrollIntoView({block:'start'});
  } catch (e) {
    if(request!==examLoadRequest)return;
    testMessage(e.message || 'Could not start examination.', true);
    appendAction($('availableExams'),'Retry starting this examination',()=>startOnlineExam(examId));
  }
}
function formatOnlineTime(seconds) {
  const m = Math.floor(seconds / 60),
    s = seconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
function startOnlineTimer() {
  if (onlineTimer) clearInterval(onlineTimer);
  onlineTimer = setInterval(refreshOnlineTimer, 1000);
}
function updateOnlineTimeLeft() {
  onlineSecondsLeft = Math.max(0, Math.ceil((onlineDeadline - Date.now()) / 1000));
  const el = $('onlineExamTimer');
  if (el) {
    el.textContent = formatOnlineTime(onlineSecondsLeft);
    el.classList.toggle('urgent',onlineSecondsLeft<=60);
  }
}
function refreshOnlineTimer() {
  if (!activeOnlineExam || !onlineDeadline) return;
  updateOnlineTimeLeft();
  if (onlineSecondsLeft > 0 || onlineSubmitting || onlineDeadlineHandled) return;
  onlineDeadlineHandled = true;
  submitOnlineExam(true);
}
document.addEventListener('visibilitychange', refreshOnlineTimer);
window.addEventListener('pageshow', refreshOnlineTimer);
function openSubmitConfirmation() {
  if(onlineDeadlineHandled)return submitOnlineExam(true);
  if(!activeOnlineExam || onlineSubmitting)return;
  const dialog = document.createElement('dialog');
  dialog.className = 'submitDialog';
  dialog.setAttribute('aria-labelledby','submitDialogTitle');
  const title = safeText('h2','','Submit this examination?');
  title.id = 'submitDialogTitle';
  const count = Object.keys(onlineSelections).length;
  dialog.append(title, safeText('p','small',`${count} of ${onlineQuestions.length} questions answered. You cannot change answers after submitting.`));
  const actions = document.createElement('div');
  actions.className = 'practiceActions';
  const cancel = document.createElement('button');
  cancel.className = 'outline'; cancel.textContent = 'Keep working'; cancel.addEventListener('click',()=>dialog.close());
  const submit = document.createElement('button');
  submit.className = 'gold'; submit.textContent = 'Submit now'; submit.addEventListener('click',async()=>{dialog.close();dialog.remove();await submitOnlineExam(true);});
  const missing=onlineQuestions.findIndex(q=>onlineSelections[q.id]===undefined);
  const review=(label,index)=>appendAction(actions,label,()=>{dialog.close();showExamQuestion(index);});
  if(missing!==-1)review('Go to unanswered ('+(onlineQuestions.length-count)+')',missing);
  if(flaggedQuestions.size)review('Go to flagged ('+flaggedQuestions.size+')',Math.min(...flaggedQuestions));
  actions.append(cancel,submit); dialog.append(actions); document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.showModal(); cancel.focus();
}
async function submitOnlineExam(autoSubmit) {
  if (!activeOnlineExam || onlineSubmitting) return;
  if (!autoSubmit && !confirm('Submit your answers now? You cannot change them after submission.')) return;
  onlineSubmitting = true;
  if (onlineTimer) clearInterval(onlineTimer);
  onlineTimer = null;
  document.querySelector('.submitDialog')?.close();
  lockExamInputs(true);
  $('examAlert').classList.remove('isError');
  $('examAlert').textContent='Submitting your answers…';
  markyStatus('examAlert', 'loading');
  const submitButton = $('submitPaper');
  if (submitButton) submitButton.disabled = true;
  const exam = activeOnlineExam;
  const questions = onlineQuestions.slice();
  const selections = {...onlineSelections};
  const payload = questions.map(q => ({question_id:q.id,selected_option:selections[q.id] === undefined ? null : selections[q.id]}));
  let result;
  try {
    const {data,error} = await sb.rpc('submit_exam',{p_exam_id:exam.id,p_answers:payload});
    if (error) throw error;
    result = data;
  } catch (e) {
    if (activeOnlineExam !== exam) return;
    onlineSubmitting = false;
    if (submitButton) submitButton.disabled = false;
    updateOnlineTimeLeft();
    // Resume the countdown if time is left. After the deadline, never resend automatically.
    if (onlineSecondsLeft > 0) {lockExamInputs(false); startOnlineTimer();}
    else onlineDeadlineHandled = true;
    $('examAlert').classList.add('isError');
    $('examAlert').textContent='Submission unconfirmed. Check My results before retrying. '+(e.message || '');
    if(onlineDeadlineHandled)submitButton.textContent='Retry submission';
    if($('tests').classList.contains('active'))$('examRunner').scrollIntoView({block:'start'});
    const reason = e.message || 'The server did not confirm the submission.';
    testMessage(`Submission was not confirmed: ${reason}. Check My results before attempting again.`, true);
    if (onlineSecondsLeft <= 0) testMessage(`Time ended, but submission was not confirmed: ${reason}. Check My results before attempting again.`, true);
    return;
  }

  if(activeOnlineExam!==exam)return;
  // The RPC confirmed the save. Clear the live exam before running optional review work.
  activeOnlineExam = null;
  onlineQuestions = [];
  onlineSelections = {};
  onlineDeadline = 0;
  onlineDeadlineHandled = false;
  onlineSubmitting = false;
  const host = $('examRunner');
  host.replaceChildren();
  host.classList.remove('hidden');
  host.classList.add('evaluated');
  host.appendChild(safeText('h3','',exam.title));
  if($('tests').classList.contains('active'))host.scrollIntoView({block:'start'});
  if (result && result.score != null && result.total_marks != null && result.percentage != null && Number.isFinite(Number(result.percentage))) {
    const score = safeText('h2','',`${result.score} / ${result.total_marks}`);
    score.classList.add('resultScore');
    score.append(safeText('span','',`${result.percentage}%`));
    host.append(scoreReaction(Number(result.percentage), score));
  } else {
    host.appendChild(safeText('p','notice','Your submission is saved. The result details are unavailable here; check My Results.'));
  }
  host.append(safeText('p','small','Your result is saved to your account.'),safeText('h3','','Answer review'));
  const reviewVersion = examLoadRequest;
  const reviewById = new Map((Array.isArray(result?.review) ? result.review : []).map(x=>[x.question_id,x]));
  const reportCtx = {};
  try {
    const {data:{user}} = await sb.auth.getUser();
    if (user) {
      let studentName = user.user_metadata?.full_name || loginNameOf(user.email) || 'Student';
      let mobile = user.user_metadata?.mobile_number || 'Not provided';
      let school = user.user_metadata?.school_college_address || 'Not provided';
      let course = user.user_metadata?.class_course || 'Not provided';
      const {data:profile} = await sb.from('profiles').select('full_name,mobile_number,school_college_address,class_course').eq('id',user.id).maybeSingle();
      if (profile) { studentName=profile.full_name||studentName; mobile=profile.mobile_number||mobile; school=profile.school_college_address||school; course=profile.class_course||course; }
      const {data:attempts,error} = await sb.from('attempts').select('id,created_at,percentage').eq('student_id',user.id).eq('exam_id',exam.id).order('created_at',{ascending:true});
      if (reviewVersion !== examLoadRequest) return;
      if (!error) celebrateProgress(host.querySelector('.scoreReaction'), Number(result?.percentage), attempts);
      const attempt = error ? 'Not available' : String((attempts||[]).length);
      const identity = safeText('p','small',`Student: ${studentName} • Mobile: ${mobile} • School: ${school} • Class / Course: ${course} • Attempt: ${attempt} • Date: ${new Date().toLocaleDateString()}`);
      if(reviewVersion!==examLoadRequest)return;
      identity.classList.add('print-meta'); host.append(identity);
      // Real details only. A username account shows the username, never the placeholder address.
      const isPlaceholder = /@students\.rightmarkexam\.in$/i.test(user.email || '');
      Object.assign(reportCtx, {
        profile: {name: studentName, loginLabel: isPlaceholder ? 'Username' : 'Login', login: loginNameOf(user.email), mobile: mobile === 'Not provided' ? '' : mobile,
          course: course === 'Not provided' ? '' : course, address: school === 'Not provided' ? '' : school, track: trackLabels[studentTrack] || ''},
        history: error ? [] : null
      });
      if (!error) {
        const {data:allRows} = await sb.from('attempts').select('percentage,created_at').eq('student_id',user.id).order('created_at',{ascending:true});
        reportCtx.history = (allRows||[]).slice(0,-1).slice(-4).filter(r => Number.isFinite(Number(r.percentage)))
          .map(r => ({label:new Date(r.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'}), pct:Math.round(Number(r.percentage))}));
      }
    }
  } catch { host.appendChild(safeText('p','small','Profile details were unavailable for the printable copy.')); }
  if(reviewVersion!==examLoadRequest)return;
  if(!reviewById.size)host.append(safeText('p','small','No question review was returned.'));
  questions.forEach((q,i)=>{
    const review=reviewById.get(q.id); if(!review)return;
    const block=document.createElement('section'); block.className='examQuestion';
    block.dataset.outcome=selections[q.id]===undefined?'skipped':review.is_correct?'correct':'incorrect';
    block.appendChild(safeText('strong','',`${i+1}. ${q.question_text} (${q.marks} mark${Number(q.marks)===1?'':'s'})`));
    [q.option_a,q.option_b,q.option_c,q.option_d].forEach((option,j)=>{
      const chosen=selections[q.id]===j,correct=Number(review.correct_option)===j;
      const line=safeText('p',`reviewOption${correct?' isCorrect':''}${chosen?' isChosen':''}`,`${'ABCD'[j]}. ${option}${chosen?' — Your answer':''}${correct?' — Correct answer':''}`);
      block.appendChild(line);
    });
    block.appendChild(safeText('div',`notice reviewFeedback ${review.is_correct?'isCorrect':'isIncorrect'}`,`${review.is_correct?'Correct':'Incorrect'} • Correct answer: ${'ABCD'[Number(review.correct_option)]}`));
    if(review.explanation)block.appendChild(safeText('p','small','Explanation: '+review.explanation));
    host.appendChild(block);
  });
  const evaluated=Array.from(host.querySelectorAll('[data-outcome]'));
  if(evaluated.length){
    const filters=safeText('div','practiceActions reviewFilters no-print','');
    filters.setAttribute('role','group');
    filters.setAttribute('aria-label','Filter answer review');
    for(const [key,label] of Object.entries({all:'All',incorrect:'Incorrect',skipped:'Skipped',correct:'Correct'})){
      const count=evaluated.filter(item=>key==='all'||item.dataset.outcome===key).length;
      if(!count)continue;
      const button=appendAction(filters,label+' ('+count+')',()=>{
        for(const item of evaluated)item.classList.toggle('filteredReview',key!=='all'&&item.dataset.outcome!==key);
        for(const other of filters.children)other.setAttribute('aria-pressed',String(other===button));
      });
      button.setAttribute('aria-pressed',String(key==='all'));
    }
    evaluated[0].before(filters);
  }
  if (reviewById.size && reportCtx.profile) {
    const reportBtn=document.createElement('button'); reportBtn.className='primary no-print'; reportBtn.textContent='Download performance report (PDF)';
    reportBtn.addEventListener('click',()=>{
      const data = {test: exam.title, profile: reportCtx.profile, date: new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}), history: reportCtx.history || [],
        questions: questions.filter(q=>reviewById.has(q.id)).map((q,i)=>{const r=reviewById.get(q.id), sel=selections[q.id];
          return {n:i+1, q:q.question_text, opts:{A:q.option_a,B:q.option_b,C:q.option_c,D:q.option_d}, key:'ABCD'[Number(r.correct_option)], mine:sel===undefined||sel===null?'':'ABCD'[sel], expl:r.explanation||'', marks:Number(q.marks)||1};})};
      try { localStorage.setItem('rm_exam_report', JSON.stringify(data)); } catch { reportBtn.textContent='Could not open the report. Please allow site storage.'; return; }
      openReportViewer(exam.title, reportBtn);
    });
    host.appendChild(reportBtn);
  }
  const printBtn=document.createElement('button'); printBtn.className='gold no-print'; printBtn.textContent='Print / Save evaluated paper as PDF';
  printBtn.addEventListener('click',()=>{document.body.classList.add('print-evaluated');window.print();}); host.appendChild(printBtn);
  const back=document.createElement('button'); back.className='primary no-print'; back.textContent='Back to examinations';
  back.addEventListener('click',()=>{host.classList.add('hidden');loadOnlineTests();}); host.appendChild(back);
  loadOnlineResults();
  loadDashboardSummary(currentUserId,sessionRequest);
}
// Shows the performance report inside the site. The student reads it first, then downloads it as a PDF.
function openReportViewer(title, opener) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Performance report: ' + title);
  dialog.style.cssText = 'width:min(880px,100vw);height:100dvh;max-width:100vw;max-height:100dvh;margin:0 auto;padding:0;border:0;display:flex;flex-direction:column;background:#fff';
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:8px;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:2px solid #101d42;background:#fff';
  const heading = safeText('strong', '', 'Performance report');
  const actions = document.createElement('div'); actions.style.cssText = 'display:flex;gap:8px';
  const frame = document.createElement('iframe');
  frame.title = 'Performance report'; frame.src = 'exam-report.html'; frame.style.cssText = 'flex:1;width:100%;border:0;background:#fff';
  const make = (label, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.style.minHeight = '44px'; b.addEventListener('click', fn); return b; };
  const download = make('Download PDF', 'gold', () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { window.print(); } });
  const close = make('Close', 'primary', () => dialog.close());
  actions.append(download, close); bar.append(heading, actions); dialog.append(bar, frame);
  dialog.addEventListener('close', () => { dialog.remove(); opener?.focus(); });
  document.body.append(dialog); dialog.showModal();
}
let resultsLoadRequest = 0;
async function loadOnlineResults() {
  if (!sb) return;
  const request=++resultsLoadRequest;
  const {data:{user}}=await sb.auth.getUser();
  if(request!==resultsLoadRequest)return;
  const host=$('resultsContent'),summary=$('resultsSummary');
  host.replaceChildren(); summary.replaceChildren(); summary.hidden=true;
  if(!user){resultMessage('Please log in to view your examination results.',true);return;}
  resultMessage('Loading your results…');
  markyStatus('resultsMessage', 'loading');
  try {
    const {data,error}=await sb.from('attempts').select('id,exam_id,score,total_marks,percentage,created_at,exams(title)').eq('student_id',user.id).order('created_at',{ascending:true});
    if(request!==resultsLoadRequest || currentUserId && currentUserId!==user.id)return;
    if(error)throw error;
    if(!data?.length){resultMessage('No online examinations attempted yet. Your saved results will appear here.');markyStatus('resultsMessage', 'empty');return;}
    const counts=new Map();
    const rows=data.map(attempt=>{const number=(counts.get(attempt.exam_id)||0)+1;counts.set(attempt.exam_id,number);return {...attempt,attemptNumber:number};}).reverse();
    const percentages=data.map(a=>Number(a.percentage)||0);
    summary.hidden=false;
    [`${data.length} attempts`,`Best ${Math.max(...percentages)}%`,`Average ${Math.round(percentages.reduce((n,x)=>n+x,0)/percentages.length)}%`].forEach(label=>summary.appendChild(safeText('span','resultPill',label)));
    resultMessage(`${data.length} examination attempt(s) found. Average is the mean percentage across all attempts.`);
    const list=document.createElement('div');list.className='resultList';
    rows.forEach(attempt=>{
      const card=document.createElement('article');card.className='resultCard';
      card.appendChild(safeText('h3','',attempt.exams?.title||'Examination'));
      const details=document.createElement('div');details.className='resultDetails';
      [["Attempt",`Attempt ${attempt.attemptNumber}`],["Score",`${attempt.score}/${attempt.total_marks}`],["Percentage",`${attempt.percentage}%`],["Date",new Date(attempt.created_at).toLocaleString()]].forEach(([label,value])=>{
        const item=document.createElement('div');const strong=safeText('strong','',`${label}: `);item.append(strong,document.createTextNode(value));details.appendChild(item);
      });
      card.appendChild(details);list.appendChild(card);
    });
    host.appendChild(list);
  } catch(e) {
    if(request===resultsLoadRequest){resultMessage('Could not load results: '+(e.message||'Check attempts table and access policies.'),true);appendAction(host,'Retry loading results',()=>loadOnlineResults());}
  }
}
window.addEventListener('afterprint', () => document.body.classList.remove('print-evaluated'));
async function loadVisitorCount() {
  const counter = $('visitorCount');
  if (!sb) {
    counter.textContent = 'Unavailable';
    return;
  }
  try {
    const {
      data,
      error
    } = await sb.rpc('record_site_visit');
    if (error) throw error;
    counter.textContent = Number(data).toLocaleString('en-IN');
  } catch (error) {
    console.error('Visitor counter error:', error);
    counter.textContent = 'Unavailable';
  }
}
// Called by core.js once the Supabase client exists, or with false when study services are offline.
function onStart(connected) {
  if (connected) {
    $('visitorWrap').hidden = false;
    loadVisitorCount();
    sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setTimeout(beginPasswordRecovery, 0);
    });
    const active = document.querySelector('.page.active');
    if (active.id !== 'home') showPage(active.id, history.state || {}, false);
    return;
  }
  const message = 'Account and study services are unavailable in this preview.';
  for (const id of ['accountMessage','testsMessage','materialsMessage','resultsMessage','practiceMessage','dashMessage']) {
    $(id).textContent = message;
  }

}

document.addEventListener('DOMContentLoaded', () => {
  $('authSwitchButton').addEventListener('click', () => {
    $('mode').value = $('mode').value === 'signup' ? 'signin' : 'signup';
    toggleMode();
    $('accountMessage').textContent = 'Enter your account details.';
    $('accountMessage').classList.remove('isError', 'isSuccess');
  });
  $('signupMethodButton').addEventListener('click', () => {
    signupMethod = signupMethod === 'username' ? 'email' : 'username';
    toggleMode();
  });
  for (const b of document.querySelectorAll('#trackCard [data-track]')) b.addEventListener('click', () => saveTrack(b.dataset.track));
  $('changePasswordButton').addEventListener('click', () => { passwordChangeMode = true; beginPasswordRecovery(); });
  toggleMode();
  applyTrackUI();
});
