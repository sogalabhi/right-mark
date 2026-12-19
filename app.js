'use strict';

let sb = null;
let recoveryMode = false;
let currentUserId = null;
let practiceLoadRequest = 0;
let practiceCheckRequest = 0;
let pendingPracticeSubject = '';
function clearPendingPracticeSubject() {
  pendingPracticeSubject = '';
  sessionStorage.removeItem('rightMarkPracticeSubject');
}
function toggleMode() {
  let s = $('mode').value === 'signup';
  ['confirmWrap', 'nameWrap', 'mobileWrap', 'addressWrap', 'courseWrap'].forEach(id => {
    $(id).classList.toggle('hidden', !s);
  });
  $('password').autocomplete = s ? 'new-password' : 'current-password';
  $('authButton').textContent = s ? 'Create student account' : 'Login';
  $('resetPasswordButton').hidden = s || recoveryMode;
  for (const id of ['fullName','mobileNumber','schoolAddress','classCourse','confirm']) {
    const field=$(id); field.required=s; field.setAttribute('aria-required',String(s));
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
  let email = $('email').value.trim();
  let password = $('password').value;
  let signup = $('mode').value === 'signup';
  if (!email || !password) {
    say('Enter your email and password.', true);
    return;
  }
  if (password.length < 6) {
    say('Password must contain at least 6 characters.', true);
    return;
  }
  let fullName = $('fullName').value.trim();
  let mobile = $('mobileNumber').value.trim();
  let address = $('schoolAddress').value.trim();
  let course = $('classCourse').value.trim();
  if (signup) {
    if (!fullName || !mobile || !address || !course) {
      say('Complete all registration fields.', true);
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
            class_course: course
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
        say('Registration received. Confirm your email, then log in. Your details are stored in your registration metadata.');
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
    say(e.message || 'Authentication failed.', true);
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
  $('authForm').addEventListener('submit', e => { e.preventDefault(); authenticate(); });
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
let sessionRequest = 0;
async function updateSession() {
  const request = ++sessionRequest;
  if (!sb) return;
  const r = await sb.auth.getSession();
  if (request !== sessionRequest) return;
  const u = r.data.session?.user;
  if (currentUserId && currentUserId !== (u?.id || null)) {
    clearSessionRuntime();
    setAdminMode(false);
  }
  currentUserId = u?.id || null;
  $('signedOut').classList.toggle('hidden', !!u);
  $('signedIn').classList.toggle('hidden', !u);
  syncAccountLinks();
  $('profileDetails').classList.toggle('hidden', !u);
  if (!u) {
    $('materialsMessage').textContent = 'Log in to view published study materials.';
    $('materialsList').innerHTML = '';
    $('materialsManageList').innerHTML = '';
    $('dashMessage').textContent = 'Please log in to view your dashboard.';
    $('resultsSummary').hidden = true;
    $('resultsSummary').replaceChildren();
    $('resultsContent').replaceChildren();
    ['attemptCount','bestPercentage','latestAttempt'].forEach(id => $(id).textContent = '—');
    return;
  }
  $('dashMessage').textContent = 'Loading your account information…';
  $('profileEmail').textContent = u.email || '—';
  $('profileName').textContent = u.user_metadata?.full_name || 'Not added yet';
  $('profileRole').textContent = 'Student';
  try {
    const p = await sb.from('profiles').select('full_name,email,role').eq('id', u.id).maybeSingle();
    if (request !== sessionRequest) return;
    if (p.error) throw p.error;
    if (p.data) {
      $('profileName').textContent = p.data.full_name || u.user_metadata?.full_name || 'Not added yet';
      $('profileEmail').textContent = p.data.email || u.email || '—';
      $('profileRole').textContent = p.data.role || 'student';
      const isAdmin = p.data.role === 'admin';
      const roleChanged = adminMode !== isAdmin;
      if (roleChanged) clearSessionRuntime();
      setAdminMode(isAdmin);
      if (adminMode) {
        if (roleChanged) {
          runLocked('adminPanel', adminRefreshExams);
          loadStudyMaterials();
        }
        return;
      }
      loadStudyMaterials();
      $('dashMessage').textContent = 'Your account is connected successfully.';
      loadDashboardSummary(u.id, request);
    } else {
      if (adminMode) clearSessionRuntime();
      setAdminMode(false);
      $('dashMessage').textContent = 'You are logged in, but your profile record has not been created yet.';
    }
  } catch (e) {
    if (request !== sessionRequest) return;
    if (adminMode) clearSessionRuntime();
    setAdminMode(false);
    $('dashMessage').textContent = 'You are logged in. Profile details could not be loaded: ' + (e.message || 'database access error');
  }
}
function clearSessionRuntime() {
  clearAdminReports();
  clearPendingPracticeSubject();
  // Answer keys must not stay in the page after the administrator leaves.
  adminLoadRequest++;
  adminResetQuestionForm();
  $('adminQuestionList').replaceChildren();
  materialsLoadRequest++;
  $('materialsManageList').replaceChildren();
  $('adminExamSelect').replaceChildren();
  for (const field of document.querySelectorAll('.workspace input, .workspace textarea')) field.value = field.defaultValue;
  for (const details of document.querySelectorAll('.workspace details')) details.open = false;
  for (const status of document.querySelectorAll('.workspace .status')) status.replaceChildren();
  $('publishControls').hidden = $('questionEditor').hidden = true;
  $('adminSelectedExamInfo').textContent = 'Select an examination to manage questions.';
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
  practiceLocked = false;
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
async function signOut() {
  if (!sb) return;
  let r = await sb.auth.signOut();
  if (r.error) {
    $('connectStatus').textContent = r.error.message;
    return;
  }
  if (drawer.open) drawer.close();
  await updateSession();
  $('connectStatus').textContent = 'You have signed out.';
}
async function adminRequire() {
  const {
    data: {
      user
    },
    error: userError
  } = await sb.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error('Please log in.');
  const {
    data: profile,
    error
  } = await sb.from('profiles').select('role').eq('id', user.id).single();
  if (error) throw error;
  if (profile.role !== 'admin') throw new Error('Administrator access only.');
  return user;
}
// Run one administrator action at a time in a panel, so repeated clicks cannot repeat a write.
async function runLocked(panelId, task) {
  const panel = $(panelId);
  if (panel.dataset.busy) return;
  panel.dataset.busy = 'true';
  const focused = document.activeElement;
  const controls = Array.from(panel.querySelectorAll('button,select')).filter(el => !el.disabled);
  controls.forEach(el => el.disabled = true);
  try {
    await task();
  } finally {
    controls.forEach(el => el.disabled = false);
    delete panel.dataset.busy;
    if (document.activeElement === document.body && focused?.isConnected) focused.focus({preventScroll: true});
  }
}
function adminMsg(id, msg, bad = false) {
  const el = $(id);
  el.textContent = msg;
  el.classList.toggle('isError', bad); el.classList.toggle('isSuccess', !bad);
}
async function adminRefreshExams() {
  const owner = currentUserId;
  try {
    await adminRequire();
    const {
      data,
      error
    } = await sb.from('exams').select('id,title,duration_minutes,published,created_at').order('created_at', {
      ascending: false
    });
    if (error) throw error;
    if (!adminMode || owner !== currentUserId) return;
    const s = $('adminExamSelect'),
      old = s.value;
    s.innerHTML = '<option value="">Choose an examination</option>';
    (data || []).forEach(x => {
      const o = document.createElement('option');
      o.value = x.id;
      o.textContent = (x.published ? '[PUBLISHED] ' : '[DRAFT] ') + x.title;
      s.appendChild(o);
    });
    if (old) s.value = old;
    if (old && !s.value) adminResetQuestionForm();
    adminMsg('adminExamMessage', `Loaded ${(data || []).length} examination(s).`);
    await adminLoadSelectedExam();
    return true;
  } catch (e) {
    adminMsg('adminExamMessage', e.message || 'Could not load exams.', true);
    appendAction($('adminExamMessage'),'Retry',()=>adminRefreshExams());
  }
}
async function adminCreateExam() {
  try {
    await adminRequire();
    const title = $('newExamTitle').value.trim(),
      description = $('newExamDescription').value.trim(),
      duration = Number($('newExamDuration').value);
    if (!title) throw new Error('Enter an examination title.');
    if (!Number.isInteger(duration) || duration < 1 || duration > 300) throw new Error('Duration must be 1–300 minutes.');
    const {
      data,
      error
    } = await sb.from('exams').insert({
      title,
      description,
      duration_minutes: duration,
      education_level: $('newExamEducationLevel').value,
      class_level: $('newExamClassLevel').value.trim(),
      subject: $('newExamSubject').value.trim(),
      chapter: $('newExamChapter').value.trim(),
      published: false
    }).select('id').single();
    if (error) throw error;
    $('newExamTitle').value = '';
    $('newExamDescription').value = '';
    if (!await adminRefreshExams()) {
      $('adminExamMessage').prepend('Draft created. ');
      return;
    }
    $('newExamEducationLevel').value = 'school';
    $('newExamClassLevel').value = '';
    $('newExamSubject').value = '';
    $('newExamChapter').value = '';
    $('adminExamSelect').value = data.id;
    await adminSelectExam();
    adminMsg('adminExamMessage', 'Draft examination created.');
  } catch (e) {
    adminMsg('adminExamMessage', e.message || 'Create failed.', true);
  }
}
let adminLoadRequest = 0;
let adminEditing = null; // The saved question being edited: {id, examId, fields}.
function adminSelectExam() {
  adminResetQuestionForm();
  $('adminQuestionMessage').replaceChildren();
  $('adminPublishMessage').replaceChildren();
  return adminLoadSelectedExam();
}
async function adminLoadSelectedExam() {
  const request = ++adminLoadRequest;
  const id = $('adminExamSelect').value;
  const info = $('adminSelectedExamInfo'), host = $('adminQuestionList');
  host.replaceChildren();
  $('publishControls').hidden = $('questionEditor').hidden = true;
  if (!id) {
    info.textContent = 'Select an examination to manage questions.';
    return;
  }
  info.textContent = 'Loading examination…';
  try {
    await adminRequire();
    const [{data: ex, error: ee}, {data: questions, error: qe}] = await Promise.all([
      sb.from('exams').select('title,published,duration_minutes').eq('id', id).single(),
      sb.from('questions').select('id,question_text,option_a,option_b,option_c,option_d,marks,display_order').eq('exam_id', id).order('display_order', {ascending: true})
    ]);
    if (ee) throw ee;
    if (qe) throw qe;
    let keys = [];
    if (questions.length) {
      const {data, error} = await sb.from('answer_keys').select('question_id,correct_option,explanation').in('question_id', questions.map(q => q.id));
      if (error) throw error;
      keys = data || [];
    }
    if (request !== adminLoadRequest) return;
    $('publishControls').hidden = false;
    $('questionEditor').hidden = $('publishExam').hidden = ex.published;
    $('unpublishExam').hidden = !ex.published;
    info.textContent = `${ex.title} | ${ex.published ? 'PUBLISHED' : 'DRAFT'} | ${questions.length} question(s) | ${ex.duration_minutes} minutes`;
    adminRenderQuestions(id, questions, new Map(keys.map(k => [k.question_id, k])), ex.published);
  } catch (e) {
    if (request !== adminLoadRequest) return;
    info.textContent = e.message || 'Could not load examination.';
  }
}
function adminRenderQuestions(examId, questions, keys, published) {
  const host = $('adminQuestionList');
  host.replaceChildren();
  if (published && questions.length) host.appendChild(safeText('p', 'small', 'Unpublish this examination to edit or delete its questions.'));
  questions.forEach((q, i) => {
    const key = keys.get(q.id);
    const row = document.createElement('div');
    row.className = 'manageRow';
    const info = document.createElement('div');
    info.className = 'manageInfo';
    info.appendChild(safeText('strong', '', `${i + 1}. ${q.question_text}`));
    [q.option_a, q.option_b, q.option_c, q.option_d].forEach((option, j) => {
      const correct = key && Number(key.correct_option) === j;
      info.appendChild(safeText('div', correct ? 'small correctOption' : 'small', `${'ABCD'[j]}. ${option}${correct ? ' — Correct answer' : ''}`));
    });
    info.appendChild(safeText('div', 'small', `${q.marks} mark(s)`));
    if (key?.explanation) info.appendChild(safeText('div', 'small', 'Explanation: ' + key.explanation));
    if (!key) info.appendChild(safeText('p', 'notice isError', 'Answer key missing. Edit this question to add it.'));
    row.appendChild(info);
    if (!published) {
      const edit = appendAction(row, 'Edit', () => adminEditQuestion(examId, q, key));
      edit.setAttribute('aria-label', `Edit question ${i + 1}`);
      const remove = appendAction(row, 'Delete', () => runLocked('adminPanel', () => adminDeleteQuestion(examId, q)));
      remove.setAttribute('aria-label', `Delete question ${i + 1}`);
    }
    host.appendChild(row);
  });
}
function adminQuestionFields(q) {
  return {question_text: q.question_text, option_a: q.option_a, option_b: q.option_b, option_c: q.option_c, option_d: q.option_d, marks: Number(q.marks)};
}
function adminSetEditing(editing) {
  adminEditing = editing;
  $('adminQuestionHeading').textContent = editing ? 'Edit question and answer key' : 'Add a question';
  $('adminSaveQuestion').textContent = editing ? 'Save changes' : 'Save question and answer key';
  $('adminCancelEdit').hidden = !editing;
}
function adminResetQuestionForm() {
  ['adminQuestionText', 'adminOptionA', 'adminOptionB', 'adminOptionC', 'adminOptionD', 'adminExplanation'].forEach(id => $(id).value = '');
  $('adminMarks').value = '1';
  $('adminCorrectOption').value = '0';
  adminSetEditing(null);
}
function adminCancelEdit() {
  adminResetQuestionForm();
  adminMsg('adminQuestionMessage', 'Editing cancelled. Unsaved changes were discarded.');
}
function adminEditQuestion(examId, q, key) {
  adminSetEditing({id: q.id, examId, fields: adminQuestionFields(q)});
  $('adminQuestionText').value = q.question_text;
  ['A', 'B', 'C', 'D'].forEach(x => $('adminOption' + x).value = q['option_' + x.toLowerCase()]);
  $('adminMarks').value = q.marks;
  $('adminCorrectOption').value = key ? String(key.correct_option) : '';
  $('adminExplanation').value = key?.explanation || '';
  adminMsg('adminQuestionMessage', key ? 'Editing a saved question.' : 'This question has no answer key. Choose the correct answer and save.', !key);
  $('adminQuestionHeading').scrollIntoView({behavior: motionOff.matches ? 'auto' : 'smooth', block: 'start'});
  $('adminQuestionText').focus({preventScroll: true});
}
async function adminRequireDraft(examId) {
  const {data, error} = await sb.from('exams').select('published').eq('id', examId).single();
  if (error) throw error;
  if (data.published) throw new Error('Unpublish the examination before editing questions.');
}
// Blocked updates and deletes return no rows instead of an error, so check what changed.
function adminRequireChanged(data, action) {
  if (!data?.length) throw new Error(`The database did not ${action}. This account may not have permission.`);
}
async function adminSaveAnswerKey(questionId, values) {
  const {data: existing, error: readError} = await sb.from('answer_keys').select('question_id').eq('question_id', questionId);
  if (readError) throw readError;
  if (existing.length) {
    const {data, error} = await sb.from('answer_keys').update(values).eq('question_id', questionId).select('question_id');
    if (error) throw error;
    adminRequireChanged(data, 'update the answer key');
  } else {
    const {error} = await sb.from('answer_keys').insert({question_id: questionId, ...values});
    if (error) throw error;
  }
}
async function adminAddQuestion() {
  const examId = $('adminExamSelect').value;
  try {
    await adminRequire();
    if (!examId) throw new Error('Select an examination first.');
    if (adminEditing && adminEditing.examId !== examId) throw new Error('This question belongs to another examination. Cancel editing and try again.');
    await adminRequireDraft(examId);
    const question_text = $('adminQuestionText').value.trim(),
      opts = ['A', 'B', 'C', 'D'].map(x => $('adminOption' + x).value.trim()),
      marks = Number($('adminMarks').value),
      correct = $('adminCorrectOption').value;
    if (!question_text || opts.some(x => !x)) throw new Error('Enter the question and all four options.');
    if (!Number.isInteger(marks) || marks < 1) throw new Error('Marks must be a positive whole number.');
    if (correct === '') throw new Error('Choose the correct answer.');
    const fields = {question_text, option_a: opts[0], option_b: opts[1], option_c: opts[2], option_d: opts[3], marks};
    const key = {correct_option: Number(correct), explanation: $('adminExplanation').value.trim()};
    const wasEditing = !!adminEditing;
    if (!adminEditing) {
      const {data: last, error: lastError} = await sb.from('questions').select('display_order').eq('exam_id', examId).order('display_order', {ascending: false}).limit(1);
      if (lastError) throw lastError;
      const {data: q, error} = await sb.from('questions').insert({exam_id: examId, ...fields, display_order: (Number(last?.[0]?.display_order) || 0) + 1}).select('id').single();
      if (error) throw error;
      // Stay on this saved question until its key is stored, so a retry never adds a second copy.
      adminSetEditing({id: q.id, examId, fields});
    } else if (Object.keys(fields).some(name => fields[name] !== adminEditing.fields[name])) {
      const {data, error} = await sb.from('questions').update(fields).eq('id', adminEditing.id).eq('exam_id', examId).select('id');
      if (error) throw error;
      adminRequireChanged(data, 'update the question');
      adminEditing.fields = fields;
    }
    try {
      await adminSaveAnswerKey(adminEditing.id, key);
    } catch (e) {
      await adminLoadSelectedExam();
      throw new Error(`Question saved but its answer key was not: ${e.message || 'unknown error'}. Save again to retry. No second copy will be added.`);
    }
    adminResetQuestionForm();
    await adminLoadSelectedExam();
    adminMsg('adminQuestionMessage', wasEditing ? 'Changes saved.' : 'Question and private answer key saved successfully.');
  } catch (e) {
    adminMsg('adminQuestionMessage', e.message || 'Question save failed.', true);
  }
}
async function adminDeleteQuestion(examId, q) {
  if (!confirm(`Delete this question and its answer key?\n\n${q.question_text}`)) return;
  try {
    await adminRequire();
    await adminRequireDraft(examId);
    const removeQuestion = () => sb.from('questions').delete().eq('id', q.id).eq('exam_id', examId).select('id');
    let {data, error} = await removeQuestion();
    // Some schemas require the answer key to go first. Put it back if the question still cannot be deleted.
    if (error?.code === '23503' && /answer_keys/.test(`${error.message} ${error.details}`)) {
      const {data: keys, error: keyError} = await sb.from('answer_keys').delete().eq('question_id', q.id).select('question_id,correct_option,explanation');
      if (keyError) throw keyError;
      ({data, error} = await removeQuestion());
      if ((error || !data?.length) && keys?.length) {
        const {error: restoreError} = await sb.from('answer_keys').insert(keys);
        if (restoreError) throw new Error('The question could not be deleted and its answer key was lost. Edit the question to add the key again.');
      }
    }
    if (error) throw error;
    adminRequireChanged(data, 'delete the question');
    if (adminEditing?.id === q.id) adminResetQuestionForm();
    await adminLoadSelectedExam();
    adminMsg('adminQuestionMessage', 'Question deleted.');
  } catch (e) {
    await adminLoadSelectedExam();
    adminMsg('adminQuestionMessage', e.message || 'Question delete failed.', true);
  }
}
async function adminSetPublished(published) {
  try {
    await adminRequire();
    const id = $('adminExamSelect').value;
    if (!id) throw new Error('Select an examination first.');
    if (published) {
      if (adminEditing) throw new Error('Save or cancel the question edit before publishing.');
      const {
        data: qs,
        error: qe
      } = await sb.from('questions').select('id').eq('exam_id', id);
      if (qe) throw qe;
      if (!qs.length) throw new Error('Add at least one question first.');
      const ids = qs.map(q => q.id);
      const {
        data: keys,
        error: ke
      } = await sb.from('answer_keys').select('question_id').in('question_id', ids);
      if (ke) throw ke;
      if ((keys || []).length !== ids.length) throw new Error('Some questions are missing answer keys. Edit the marked questions before publishing.');
    }
    const {data, error} = await sb.from('exams').update({published}).eq('id', id).select('id');
    if (error) throw error;
    adminRequireChanged(data, 'update the examination');
    await adminRefreshExams();
    adminMsg('adminPublishMessage', published ? 'Examination published for students.' : 'Examination unpublished.');
  } catch (e) {
    adminMsg('adminPublishMessage', e.message || 'Publish update failed.', true);
  }
}
function materialAdminMessage(message, bad = false) {
  const el = $('materialAdminMessage');
  el.textContent = message;
  el.classList.toggle('isError', bad); el.classList.toggle('isSuccess', !bad);
}
function materialSafeText(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = value ?? '';
  return el;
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
    if (adminMode) return renderMaterialsAdmin(data || []);
    const rows = (data || []).filter(item => item.is_published);
    $('materialsMessage').textContent = rows.length ? `${rows.length} study material(s) available.` : 'No published study materials are available yet.';
    for (const item of rows) {
      const card = document.createElement('article');
      card.className = 'materialCard';
      card.appendChild(materialSafeText('strong', '', item.title));
      const meta = [/^\d/.test(item.class_name || '') ? 'Class ' + item.class_name : item.class_name, item.subject || '', item.chapter || ''].filter(Boolean).join(' • ');
      card.appendChild(materialSafeText('div', 'small', meta));
      if (item.description) card.appendChild(materialSafeText('p', 'small', item.description));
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
    if (adminMode) {
      $('materialsManageList').textContent = e.message || 'Could not load materials.';
      return;
    }
    $('materialsMessage').textContent = 'Could not load materials: ' + (e.message || 'Check study_materials table and Storage policies.');
    appendAction($('materialsList'),'Retry loading materials',()=>loadStudyMaterials());
  }
}
function renderMaterialsAdmin(rows) {
  const host = $('materialsManageList');
  host.innerHTML = '';
  if (!rows.length) {
    host.textContent = 'No materials uploaded yet.';
    return;
  }
  for (const item of rows) {
    const line = document.createElement('div');
    line.className = 'manageRow';
    const info = document.createElement('div');
    info.className = 'manageInfo';
    info.appendChild(materialSafeText('strong', '', item.title));
    info.appendChild(materialSafeText('div', 'small', (item.is_published ? 'Published' : 'Draft') + ' • ' + (item.subject || '') + ' • ' + (item.file_name || '')));
    const publish = document.createElement('button');
    publish.className = item.is_published ? 'outline' : 'gold';
    publish.textContent = item.is_published ? 'Unpublish' : 'Publish';
    publish.addEventListener('click', () => runLocked('materialsAdmin', () => setStudyMaterialPublished(item.id, !item.is_published)));
    const del = document.createElement('button');
    del.className = 'outline';
    del.textContent = 'Delete';
    del.addEventListener('click', () => runLocked('materialsAdmin', () => deleteStudyMaterial(item.id, item.storage_path)));
    line.append(info, publish, del);
    host.appendChild(line);
  }
}
async function uploadStudyMaterial() {
  try {
    await adminRequire();
    const file = $('materialFile').files[0];
    const title = $('materialTitle').value.trim();
    if (!title) throw new Error('Enter a title.');
    if (!file) throw new Error('Choose a PDF file.');
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) throw new Error('Only PDF files are accepted.');
    if (file.size > 20 * 1024 * 1024) throw new Error('File size must not exceed 20 MB.');
    materialAdminMessage('Uploading PDF…');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${crypto.randomUUID()}-${safeName}`;
    const {
      error: uploadError
    } = await sb.storage.from('study-materials').upload(path, file, {
      contentType: 'application/pdf',
      upsert: false
    });
    if (uploadError) throw uploadError;
    const {
      data: {
        user
      }
    } = await sb.auth.getUser();
    const record = {
      title,
      description: $('materialDescription').value.trim(),
      category: $('materialSubject').value,
      class_name: $('materialClass').value,
      subject: $('materialSubject').value,
      chapter: $('materialChapter').value.trim(),
      file_name: file.name,
      storage_path: path,
      file_type: 'application/pdf',
      file_size: file.size,
      is_published: false,
      uploaded_by: user.id
    };
    const {
      error: insertError
    } = await sb.from('study_materials').insert(record);
    if (insertError) {
      await sb.storage.from('study-materials').remove([path]);
      throw insertError;
    }
    $('materialTitle').value = '';
    $('materialDescription').value = '';
    $('materialChapter').value = '';
    $('materialFile').value = '';
    materialAdminMessage('PDF uploaded as a draft. Publish it from the list below.');
    await loadStudyMaterials();
  } catch (e) {
    materialAdminMessage(e.message || 'Upload failed. Confirm the Study Materials SQL setup has been applied.', true);
  }
}
async function setStudyMaterialPublished(id, published) {
  try {
    await adminRequire();
    const {data, error} = await sb.from('study_materials').update({
      is_published: published,
      updated_at: new Date().toISOString()
    }).eq('id', id).select('id');
    if (error) throw error;
    adminRequireChanged(data, 'update the material');
    materialAdminMessage(published ? 'Material published.' : 'Material unpublished.');
    await loadStudyMaterials();
  } catch (e) {
    materialAdminMessage(e.message || 'Could not update material.', true);
  }
}
async function deleteStudyMaterial(id, path) {
  if (!confirm('Delete this study material and its stored file?')) return;
  try {
    await adminRequire();
    const {
      error: storageError
    } = await sb.storage.from('study-materials').remove([path]);
    if (storageError) throw storageError;
    const {
      error
    } = await sb.from('study_materials').delete().eq('id', id);
    if (error) throw error;
    materialAdminMessage('Study material deleted.');
    await loadStudyMaterials();
  } catch (e) {
    materialAdminMessage(e.message || 'Delete failed.', true);
  }
} // Practice MCQs: question text is public to signed-in students; answer checking stays server-side.
let practiceQuestions = [],
  practiceIndex = 0,
  practiceLocked = false;
function practiceMessage(message, bad = false) {
  const el = $('practiceMessage');
  el.textContent = message;
  el.classList.toggle('isError', bad); el.classList.toggle('isSuccess', !bad);
}
function appendAction(host, label, action, cls = 'outline') {
  const button=document.createElement('button');button.type='button';button.className=cls;button.textContent=label;button.addEventListener('click',action);host.appendChild(button);return button;
}
async function loadPracticeExams(subject = '') {
  if (!sb) return;
  pendingPracticeSubject = subject || pendingPracticeSubject;
  if (subject) sessionStorage.setItem('rightMarkPracticeSubject', subject);
  else subject = pendingPracticeSubject || sessionStorage.getItem('rightMarkPracticeSubject') || '';
  const request = ++practiceLoadRequest;
  const host = $('practiceQuestionHost');
  host.innerHTML = '';
  const {
    data: {
      user
    }
  } = await sb.auth.getUser();
  if (request !== practiceLoadRequest) return;
  if (!user) {
    $('practiceExamSelect').innerHTML = '<option value="">Login to view question banks</option>';
    practiceMessage('Please log in to practise MCQs.', true);
    appendAction(host,'Log in to continue',()=>showPage('account',{mode:'signin'}),'primary');
    return;
  }
  // The subject only needs to survive sign-in, so drop it once a student is signed in.
  clearPendingPracticeSubject();
  practiceMessage('Loading published question banks…');
  try {
    const {
      data,
      error
    } = await sb.from('exams').select('id,title,description').eq('published', true).order('title');
    if (request !== practiceLoadRequest) return;
    if (error) throw error;
    const sel = $('practiceExamSelect');
    sel.innerHTML = '<option value="">Choose a subject / chapter</option>';
    // Prefer matching bank titles. All other published banks remain available.
    const matches = subject ? (data || []).filter(bank => new RegExp('(?:^|[^a-z])' + subject + '(?:$|[^a-z])', 'i').test(bank.title) && !(subject === 'Science' && /social science/i.test(bank.title))) : [];
    const group = document.createElement('optgroup');
    group.label = subject;
    if (matches.length) sel.append(group);
    (data || []).forEach(ex => {
      const o = document.createElement('option');
      o.value = ex.id;
      o.textContent = ex.title;
      (matches.includes(ex) ? group : sel).appendChild(o);
    });

    if (subject && data?.length) {
      practiceMessage(matches.length ? 'Showing ' + subject + ' matches first, followed by other banks.' : 'No title matches for ' + subject + '. Browse all available question banks.');
      return;
    }
    practiceMessage(data?.length ? `${data.length} published question bank(s) available.` : 'No published question banks yet. The administrator must publish the chapter banks first.');
    if(!data?.length)appendAction(host,'Check again',()=>loadPracticeExams(subject));
  } catch (e) {
    if (request !== practiceLoadRequest) return;
    practiceMessage('Could not load question banks: ' + (e.message || 'Check exam access policies.'), true);
    appendAction(host,'Retry loading banks',()=>loadPracticeExams(subject));
  }
}
$('practiceExamSelect').addEventListener('change', () => startPracticeBank($('practiceExamSelect').value));
async function startPracticeBank(examId) {
  const request = ++practiceLoadRequest;
  practiceCheckRequest++;
  const host = $('practiceQuestionHost');
  host.innerHTML = '';
  practiceQuestions = [];
  practiceIndex = 0;
  practiceLocked = false;
  if (!examId) {
    $('practiceProgress').hidden = true;
    practiceMessage('Choose a chapter to begin.');
    return;
  }
  try {
    practiceMessage('Loading questions…');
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
    renderPracticeQuestion();
  } catch (e) {
    if (request !== practiceLoadRequest) return;
    practiceMessage(e.message || 'Could not load questions.', true);
    appendAction(host,'Retry this question bank',()=>startPracticeBank(examId));
  }
}
function renderPracticeQuestion() {
  const host = $('practiceQuestionHost');
  host.innerHTML = '';
  if (practiceIndex >= practiceQuestions.length) {
    $('practiceProgress').querySelector('span').style.width = '100%';
    practiceMessage('You have completed this question bank.');
    host.appendChild(safeText('p', 'notice', `Completed ${practiceQuestions.length} questions.`));
    const restart = document.createElement('button');
    restart.className = 'primary';
    restart.textContent = 'Practise again';
    restart.onclick = () => {
      practiceIndex = 0;
      renderPracticeQuestion();
    };
    host.appendChild(restart);
    return;
  }
  practiceLocked = false;
  $('practiceProgress').hidden = false;
  $('practiceProgress').querySelector('span').style.width = `${practiceIndex / practiceQuestions.length * 100}%`;
  const q = practiceQuestions[practiceIndex];
  const card = document.createElement('div');
  card.className = 'practiceCard';
  card.appendChild(safeText('div', 'small', `Question ${practiceIndex + 1} of ${practiceQuestions.length} • ${q.marks} mark(s)`));
  const question = safeText('h3', '', q.question_text);
  question.className = 'practiceQuestionTitle';
  card.appendChild(question);
  const group = document.createElement('div');
  group.id = 'practiceOptions';
  ['A', 'B', 'C', 'D'].forEach((letter, i) => {
    const label = document.createElement('label');
    label.className = 'answerOption';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'practiceChoice';
    radio.value = String(i);
    const text = safeText('span', '', `${letter}. ${[q.option_a, q.option_b, q.option_c, q.option_d][i]}`);
    label.append(radio, text);
    group.appendChild(label);
  });
  card.appendChild(group);
  const feedback = safeText('div', 'status', 'Choose one option and tap Check Answer.');
  feedback.id = 'practiceFeedback';
  card.appendChild(feedback);
  const actions = document.createElement('div');
  actions.className = 'practiceActions';
  const check = document.createElement('button');
  check.className = 'primary';
  check.textContent = 'Check Answer';
  check.onclick = () => checkPracticeAnswer(q.id, check);
  const next = document.createElement('button');
  next.className = 'gold';
  next.textContent = practiceIndex === practiceQuestions.length - 1 ? 'Finish' : 'Next Question';
  next.disabled = true;
  next.id = 'practiceNext';
  next.onclick = () => {
    practiceIndex++;
    renderPracticeQuestion();
  };
  actions.append(check, next);
  card.appendChild(actions);
  host.appendChild(card);
}
async function checkPracticeAnswer(questionId, button) {
  if (practiceLocked) return;
  const choice = document.querySelector('input[name="practiceChoice"]:checked');
  if (!choice) {
    practiceMessage('Please select an option first.', true);
    return;
  }
  button.disabled = true;
  const request = ++practiceCheckRequest;
  const feedback = $('practiceFeedback');
  feedback.textContent = 'Checking answer…';
  try {
    const {
      data,
      error
    } = await sb.rpc('check_practice_answer', {
      p_question_id: questionId,
      p_selected_option: Number(choice.value)
    });
    if (request !== practiceCheckRequest) return;
    if (error) throw error;
    if (!data) throw new Error('No answer feedback was returned.');
    practiceLocked = true;
    const correct = !!data.is_correct;
    feedback.textContent = `${correct ? 'Correct!' : 'Not correct.'} Correct answer: ${'ABCD'[Number(data.correct_option)]}. ${data.explanation || ''}`;
    feedback.classList.toggle('isSuccess',correct); feedback.classList.toggle('isError',!correct);
    document.querySelectorAll('input[name="practiceChoice"]').forEach(x => x.disabled = true);
    $('practiceNext').disabled = false;
  } catch (e) {
    if (request !== practiceCheckRequest) return;
    feedback.textContent = 'Could not check answer: ' + (e.message || 'Please try again.');
    feedback.classList.add('isError'); feedback.classList.remove('isSuccess');
    button.disabled = false;
  }
} // Student-facing online examinations. Correct answers are never fetched by the browser.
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
function safeText(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = value ?? '';
  return el;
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
  if (!sb) return;
  const {
    data: {
      user
    }
  } = await sb.auth.getUser();
  if (!user) {
    testMessage('Please log in to view and attempt examinations.', true);
    host.innerHTML = '';
    runner.classList.add('hidden');
    return;
  }
  if (activeOnlineExam) runner.classList.remove('hidden');
  testMessage('Loading published examinations…');
  host.innerHTML = '';
  try {
    const {
      data,
      error
    } = await sb.from('exams').select('id,title,description,duration_minutes,created_at').eq('published', true).order('created_at', {
      ascending: false
    });
    if (error) throw error;
    if (!data?.length) {
      testMessage(liveExamMessage() || 'No examinations have been published yet. Please check again later.');
      appendAction(host,'Check again',()=>loadOnlineTests());
      return;
    }
    testMessage(liveExamMessage() || `${data.length} published examination(s) available.`, onlineDeadlineHandled);
    data.forEach(ex => {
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
    testMessage('Could not load examinations: ' + (e.message || 'Check exams table and access policies.'), true);
    appendAction(host,'Retry loading examinations',()=>loadOnlineTests());
  }
}
async function startOnlineExam(examId) {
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
    $('examRunner').scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  } catch (e) {
    testMessage(e.message || 'Could not start examination.', true);
    appendAction($('availableExams'),'Retry starting this examination',()=>startOnlineExam(examId));
  }
}
function renderOnlineExam() {
  const host = $('examRunner');
  host.innerHTML = '';
  const title = safeText('h3', '', activeOnlineExam.title);
  host.appendChild(title);
  const info = safeText('div', 'notice', `Duration: ${activeOnlineExam.duration_minutes} minutes • Questions: ${onlineQuestions.length} • Total marks: ${onlineQuestions.reduce((n, q) => n + Number(q.marks || 1), 0)}`);
  host.appendChild(info);
  const sticky = document.createElement('div');
  sticky.className = 'examSticky no-print';
  const timer = safeText('div', 'examTimer', 'Time remaining: ' + formatOnlineTime(onlineSecondsLeft));
  timer.id = 'onlineExamTimer';
  timer.setAttribute('role','timer');
  timer.setAttribute('aria-live','off');
  const answered = safeText('div', 'small', '0 of ' + onlineQuestions.length + ' answered');
  answered.id = 'onlineAnsweredCount';
  sticky.append(timer, answered);
  host.appendChild(sticky);
  const nav = document.createElement('nav');
  nav.className = 'examNav no-print';
  nav.setAttribute('aria-label','Jump to question');
  onlineQuestions.forEach((q, i) => {
    const link = document.createElement('a');
    link.href = `#online-question-${i+1}`;
    link.textContent = String(i+1);
    link.setAttribute('aria-label',`Question ${i+1}${onlineSelections[q.id] === undefined ? ', unanswered' : ', answered'}`);
    link.setAttribute('aria-current', i === 0 ? 'true' : 'false');
    nav.appendChild(link);
  });
  host.appendChild(nav);
  onlineQuestions.forEach((q, i) => {
    const block = document.createElement('div');
    block.className = 'examQuestion';
    block.id = `online-question-${i+1}`;
    const question = safeText('div', '', `${i + 1}. ${q.question_text} (${q.marks} mark${Number(q.marks) === 1 ? '' : 's'})`);
    question.className = 'examQuestionTitle';
    block.appendChild(question);
    [q.option_a, q.option_b, q.option_c, q.option_d].forEach((option, j) => {
      const label = document.createElement('label');
      label.className = 'answerOption';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'online_q_' + q.id;
      radio.value = String(j);
      radio.checked = onlineSelections[q.id] === j;
      radio.addEventListener('change', () => {
        onlineSelections[q.id] = j;
        answered.textContent = `${Object.keys(onlineSelections).length} of ${onlineQuestions.length} answered`;
        nav.children[i].setAttribute('aria-label',`Question ${i+1}, answered`);
      });
      label.append(radio, safeText('span','','' + 'ABCD'[j] + '. ' + option));
      block.appendChild(label);
    });
    host.appendChild(block);
  });
  if('IntersectionObserver' in window){
    if(window.examQuestionObserver)window.examQuestionObserver.disconnect();
    window.examQuestionObserver=new IntersectionObserver(entries=>{
      const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top)[0];
      if(!visible)return;
      const index=onlineQuestions.findIndex((_,i)=>`online-question-${i+1}`===visible.target.id);
      Array.from(nav.children).forEach((link,i)=>link.setAttribute('aria-current',String(i===index)));
    },{rootMargin:'-20% 0px -65% 0px',threshold:0});
    host.querySelectorAll('.examQuestion').forEach(question=>window.examQuestionObserver.observe(question));
  }
  const submit = document.createElement('button');
  submit.className = 'gold';
  submit.textContent = 'Submit examination';
  submit.setAttribute('aria-haspopup','dialog');
  submit.addEventListener('click', () => openSubmitConfirmation());
  host.appendChild(submit);
  const reviewLink = document.createElement('a');
  reviewLink.href = '#online-question-1';
  reviewLink.className = 'outline no-print';
  reviewLink.textContent = 'Review answered questions';
  host.appendChild(reviewLink);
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
  if (el) el.textContent = 'Time remaining: ' + formatOnlineTime(onlineSecondsLeft);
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
  const submitButton = $('examRunner').querySelector('button');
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
    if (onlineSecondsLeft > 0) startOnlineTimer();
    else onlineDeadlineHandled = true;
    const reason = e.message || 'The server did not confirm the submission.';
    testMessage(`Submission was not confirmed: ${reason}. Check My results before attempting again.`, true);
    if (onlineSecondsLeft <= 0) testMessage(`Time ended, but submission was not confirmed: ${reason}. Check My results before attempting again.`, true);
    return;
  }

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
  host.appendChild(safeText('div','notice',`Submitted: ${exam.title}. Your result has been saved.`));
  if (result && result.score !== undefined && result.total_marks !== undefined && result.percentage !== undefined) {
    const score = safeText('h2','',`${result.score} / ${result.total_marks}`);
    score.classList.add('resultScore');
    host.append(score,safeText('h3','',`${result.percentage}%`));
  } else {
    host.appendChild(safeText('p','notice','Your submission is saved. The result details are unavailable here; check My Results.'));
  }
  host.append(safeText('p','small','Your result is saved to your account.'),safeText('h3','','Answer review'));
  const reviewById = new Map((Array.isArray(result?.review) ? result.review : []).map(x=>[x.question_id,x]));
  try {
    const {data:{user}} = await sb.auth.getUser();
    if (user) {
      let studentName = user.user_metadata?.full_name || user.email || 'Student';
      let mobile = user.user_metadata?.mobile_number || 'Not provided';
      let school = user.user_metadata?.school_college_address || 'Not provided';
      let course = user.user_metadata?.class_course || 'Not provided';
      const {data:profile} = await sb.from('profiles').select('full_name,mobile_number,school_college_address,class_course').eq('id',user.id).maybeSingle();
      if (profile) { studentName=profile.full_name||studentName; mobile=profile.mobile_number||mobile; school=profile.school_college_address||school; course=profile.class_course||course; }
      const {data:attempts,error} = await sb.from('attempts').select('id,created_at').eq('student_id',user.id).eq('exam_id',exam.id).order('created_at',{ascending:true});
      const attempt = error ? 'Not available' : String((attempts||[]).length);
      const identity = safeText('p','small',`Student: ${studentName} • Mobile: ${mobile} • School: ${school} • Class / Course: ${course} • Attempt: ${attempt} • Date: ${new Date().toLocaleDateString()}`);
      identity.classList.add('print-meta'); host.append(identity);
    }
  } catch { host.appendChild(safeText('p','small','Profile details were unavailable for the printable copy.')); }
  questions.forEach((q,i)=>{
    const review=reviewById.get(q.id); if(!review)return;
    const block=document.createElement('section'); block.className='examQuestion';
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
  const printBtn=document.createElement('button'); printBtn.className='gold no-print'; printBtn.textContent='Print / Save evaluated paper as PDF';
  printBtn.addEventListener('click',()=>{document.body.classList.add('print-evaluated');window.print();}); host.appendChild(printBtn);
  const back=document.createElement('button'); back.className='primary no-print'; back.textContent='Back to examinations';
  back.addEventListener('click',()=>{host.classList.add('hidden');loadOnlineTests();}); host.appendChild(back);
  loadOnlineResults();
  loadDashboardSummary(currentUserId,sessionRequest);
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
  try {
    const {data,error}=await sb.from('attempts').select('id,exam_id,score,total_marks,percentage,created_at,exams(title)').eq('student_id',user.id).order('created_at',{ascending:true});
    if(request!==resultsLoadRequest || currentUserId && currentUserId!==user.id)return;
    if(error)throw error;
    if(!data?.length){resultMessage('No online examinations attempted yet. Your saved results will appear here.');return;}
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
function init() {
  $('year').textContent = new Date().getFullYear();
  let c = window.RIGHT_MARK_CONFIG;
  if (!window.supabase?.createClient) {
    $('connectStatus').textContent = 'Study services offline';
    return;
  }
  if (!c?.url || !c?.anonKey) {
    $('connectStatus').textContent = 'Study services offline';
    return;
  }
  try {
    sb = window.supabase.createClient(c.url.trim(), c.anonKey.trim());
    $('connectStatus').textContent = '';
    $('visitorWrap').hidden = false;
    loadVisitorCount();
    updateSession();
    sb.auth.onAuthStateChange((event) => setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') beginPasswordRecovery();
      updateSession();
    }, 0));
  } catch (e) {
    $('connectStatus').textContent = 'Supabase setup error: ' + e.message;
  }
}
// Keep local navigation available while the deferred production dependencies load.
document.addEventListener('DOMContentLoaded', () => {
  init();
  if (!sb) {
    const message = 'Account and study services are unavailable in this preview.';
    for (const id of ['accountMessage','testsMessage','materialsMessage','resultsMessage','practiceMessage','dashMessage']) {
      $(id).textContent = message;
    }
    $('practiceExamSelect').disabled = true;
  } else {
    const active = document.querySelector('.page.active');
    if (active.id !== 'home') showPage(active.id, history.state || {}, false);
  }
});
