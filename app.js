'use strict';

let sb = null;
let recoveryMode = false;
let currentUserId = null;
let practiceLoadRequest = 0;
let practiceCheckRequest = 0;
let pendingPracticeSubject = '';
function toggleMode() {
  let s = $('mode').value === 'signup';
  ['confirmWrap', 'nameWrap', 'mobileWrap', 'addressWrap', 'courseWrap'].forEach(id => {
    $(id).classList.toggle('hidden', !s);
  });
  $('password').autocomplete = s ? 'new-password' : 'current-password';
  $('authButton').textContent = s ? 'Create student account' : 'Login';
  $('resetPasswordButton').hidden = s || recoveryMode;
}
function say(t, bad = false) {
  $('accountMessage').textContent = t;
  $('accountMessage').style.background = bad ? 'var(--error-bg)' : 'var(--info-bg)';
  $('accountMessage').style.color = bad ? 'var(--error)' : 'var(--info)';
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
    showPage('dashboard');
    if (pendingPracticeSubject) loadPracticeExams(pendingPracticeSubject);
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
      showPage('dashboard');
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
  $('resetPasswordButton').classList.add('hidden');
  $('accountMessage').textContent = 'Choose a new password for your account.';
  $('newPassword').focus();
  showPage('account', {mode:'signin'});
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
  if (currentUserId && currentUserId !== (u?.id || null)) clearStudentRuntime();
  currentUserId = u?.id || null;
  $('signedOut').classList.toggle('hidden', !!u);
  $('signedIn').classList.toggle('hidden', !u);
  syncAccountLinks();
  $('profileDetails').classList.toggle('hidden', !u);
  if (!u) {
    $('adminPanel').classList.add('hidden');
    $('materialsAdmin').classList.add('hidden');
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
      $('adminPanel').classList.toggle('hidden', !isAdmin);
      $('materialsAdmin').classList.toggle('hidden', !isAdmin);
      if (isAdmin) adminRefreshExams();
      loadStudyMaterials();
      $('dashMessage').textContent = 'Your account is connected successfully.';
      loadDashboardSummary(u.id, request);
    } else {
      $('dashMessage').textContent = 'You are logged in, but your profile record has not been created yet.';
    }
  } catch (e) {
    if (request !== sessionRequest) return;
    $('dashMessage').textContent = 'You are logged in. Profile details could not be loaded: ' + (e.message || 'database access error');
  }
}
function clearStudentRuntime() {
  if (onlineTimer) clearInterval(onlineTimer);
  onlineTimer = null;
  activeOnlineExam = null;
  onlineQuestions = [];
  onlineSelections = {};
  onlineSecondsLeft = 0;
  onlineSubmitting = false;
  practiceQuestions = [];
  practiceIndex = 0;
  practiceLocked = false;
  if ($('examRunner')) { $('examRunner').replaceChildren(); $('examRunner').classList.add('hidden'); }
  if ($('practiceQuestionHost')) $('practiceQuestionHost').replaceChildren();
}
async function loadDashboardSummary(userId, request) {
  try {
    const {data, error} = await sb.from('attempts').select('score,total_marks,percentage,created_at').eq('student_id', userId).order('created_at', {ascending:false});
    if (request !== sessionRequest || currentUserId !== userId) return;
    if (error) throw error;
    const attempts = data || [];
    $('attemptCount').textContent = String(attempts.length);
    $('bestPercentage').textContent = attempts.length ? `${Math.max(...attempts.map(a => Number(a.percentage) || 0))}%` : '—';
    $('latestAttempt').textContent = attempts.length ? `${Number(attempts[0].percentage) || 0}%` : '—';
    $('latestAttempt').title = attempts.length ? new Date(attempts[0].created_at).toLocaleDateString() : 'No exam attempts yet';
  } catch {
    if (request === sessionRequest) ['attemptCount','bestPercentage','latestAttempt'].forEach(id => $(id).textContent = '—');
  }
}
async function signOut() {
  if (!sb) return;
  let r = await sb.auth.signOut();
  if (r.error) {
    $('connectStatus').textContent = r.error.message;
    return;
  }
  clearStudentRuntime();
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
function adminMsg(id, msg, bad = false) {
  const el = $(id);
  el.textContent = msg;
  el.style.background = bad ? 'var(--error-bg)' : 'var(--info-bg)';
  el.style.color = bad ? 'var(--error)' : 'var(--info)';
}
async function adminRefreshExams() {
  try {
    await adminRequire();
    const {
      data,
      error
    } = await sb.from('exams').select('id,title,duration_minutes,published,created_at').order('created_at', {
      ascending: false
    });
    if (error) throw error;
    const s = $('adminExamSelect'),
      old = s.value;
    s.innerHTML = '<option value="">Choose an examination</option>';
    (data || []).forEach(x => {
      const o = document.createElement('option');
      o.value = x.id;
      o.textContent = (x.published ? '[PUBLISHED] ' : '[DRAFT] ') + x.title;
      s.appendChild(o);
    });
    if (old && (data || []).some(x => x.id === old)) s.value = old;
    adminMsg('adminExamMessage', `Loaded ${(data || []).length} examination(s).`);
    await adminLoadSelectedExam();
  } catch (e) {
    adminMsg('adminExamMessage', e.message || 'Could not load exams.', true);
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
    await adminRefreshExams();
    $('newExamEducationLevel').value = 'school';
    $('newExamClassLevel').value = '';
    $('newExamSubject').value = '';
    $('newExamChapter').value = '';
    $('adminExamSelect').value = data.id;
    await adminLoadSelectedExam();
    adminMsg('adminExamMessage', 'Draft examination created.');
  } catch (e) {
    adminMsg('adminExamMessage', e.message || 'Create failed.', true);
  }
}
async function adminLoadSelectedExam() {
  const id = $('adminExamSelect').value;
  if (!id) {
    $('adminSelectedExamInfo').textContent = 'Select an examination to manage questions.';
    return;
  }
  try {
    await adminRequire();
    const [{
      data: ex,
      error: ee
    }, {
      count,
      error: qe
    }] = await Promise.all([sb.from('exams').select('title,published,duration_minutes').eq('id', id).single(), sb.from('questions').select('id', {
      count: 'exact',
      head: true
    }).eq('exam_id', id)]);
    if (ee) throw ee;
    if (qe) throw qe;
    $('adminSelectedExamInfo').textContent = `${ex.title} | ${ex.published ? 'PUBLISHED' : 'DRAFT'} | ${count || 0} question(s) | ${ex.duration_minutes} minutes`;
  } catch (e) {
    $('adminSelectedExamInfo').textContent = e.message || 'Could not load examination.';
  }
}
async function adminAddQuestion() {
  try {
    await adminRequire();
    const examId = $('adminExamSelect').value;
    if (!examId) throw new Error('Select an examination first.');
    const {
      data: ex,
      error: ee
    } = await sb.from('exams').select('published').eq('id', examId).single();
    if (ee) throw ee;
    if (ex.published) throw new Error('Unpublish the examination before editing questions.');
    const question_text = $('adminQuestionText').value.trim(),
      opts = ['A', 'B', 'C', 'D'].map(x => $('adminOption' + x).value.trim()),
      marks = Number($('adminMarks').value);
    if (!question_text || opts.some(x => !x)) throw new Error('Enter the question and all four options.');
    if (!Number.isInteger(marks) || marks < 1) throw new Error('Marks must be a positive whole number.');
    const {
      count: existingCount,
      error: countError
    } = await sb.from('questions').select('id', {
      count: 'exact',
      head: true
    }).eq('exam_id', examId);
    if (countError) throw countError;
    const {
      data: q,
      error
    } = await sb.from('questions').insert({
      exam_id: examId,
      question_text,
      option_a: opts[0],
      option_b: opts[1],
      option_c: opts[2],
      option_d: opts[3],
      marks,
      display_order: (existingCount || 0) + 1
    }).select('id').single();
    if (error) throw error;
    const {
      error: keyError
    } = await sb.from('answer_keys').insert({
      question_id: q.id,
      correct_option: Number($('adminCorrectOption').value),
      explanation: $('adminExplanation').value.trim()
    });
    if (keyError) {
      adminMsg('adminQuestionMessage', 'Question saved but answer key failed: ' + keyError.message + '. Do not publish; repair this question.', true);
      return;
    }
    ['adminQuestionText', 'adminOptionA', 'adminOptionB', 'adminOptionC', 'adminOptionD', 'adminExplanation'].forEach(id => $(id).value = '');
    $('adminMarks').value = '1';
    $('adminCorrectOption').value = '0';
    await adminLoadSelectedExam();
    adminMsg('adminQuestionMessage', 'Question and private answer key saved successfully.');
  } catch (e) {
    adminMsg('adminQuestionMessage', e.message || 'Question save failed.', true);
  }
}
async function adminSetPublished(published) {
  try {
    await adminRequire();
    const id = $('adminExamSelect').value;
    if (!id) throw new Error('Select an examination first.');
    if (published) {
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
      if ((keys || []).length !== ids.length) throw new Error('Some questions are missing answer keys. Complete them before publishing.');
    }
    const {
      error
    } = await sb.from('exams').update({
      published
    }).eq('id', id);
    if (error) throw error;
    await adminRefreshExams();
    adminMsg('adminPublishMessage', published ? 'Examination published for students.' : 'Examination unpublished.');
    await loadOnlineTests();
  } catch (e) {
    adminMsg('adminPublishMessage', e.message || 'Publish update failed.', true);
  }
}
function materialAdminMessage(message, bad = false) {
  const el = $('materialAdminMessage');
  el.textContent = message;
  el.style.background = bad ? 'var(--error-bg)' : 'var(--info-bg)';
  el.style.color = bad ? 'var(--error)' : 'var(--info)';
}
function materialSafeText(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = value ?? '';
  return el;
}
async function loadStudyMaterials() {
  if (!sb) return;
  const {
    data: {
      user
    }
  } = await sb.auth.getUser();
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
    if (error) throw error;
    const rows = data || [];
    $('materialsMessage').textContent = rows.length ? `${rows.length} study material(s) available.` : 'No published study materials are available yet.';
    if (!rows.length) {
      const {
        data: {
          user: emptyUser
        }
      } = await sb.auth.getUser();
      if (emptyUser) {
        const {
          data: emptyProfile
        } = await sb.from('profiles').select('role').eq('id', emptyUser.id).maybeSingle();
        if (emptyProfile?.role === 'admin') renderMaterialsAdmin([]);
      }
      return;
    }
    for (const item of rows) {
      const card = document.createElement('div');
      card.style.cssText = 'border:1px solid var(--line);border-radius:10px;padding:13px;margin:10px 0;background:var(--surface)';
      card.appendChild(materialSafeText('strong', '', item.title));
      const meta = [item.class_name ? 'Class ' + item.class_name : '', item.subject || '', item.chapter || ''].filter(Boolean).join(' • ');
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
    const {
      data: {
        user: current
      }
    } = await sb.auth.getUser();
    if (current) {
      const {
        data: profile
      } = await sb.from('profiles').select('role').eq('id', current.id).maybeSingle();
      if (profile?.role === 'admin') renderMaterialsAdmin(rows);
    }
  } catch (e) {
    $('materialsMessage').textContent = 'Could not load materials: ' + (e.message || 'Check study_materials table and Storage policies.');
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
    line.style.cssText = 'border-bottom:1px solid var(--line);padding:10px 0;display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap';
    const info = document.createElement('div');
    info.style.flex = '1';
    info.appendChild(materialSafeText('strong', '', item.title));
    info.appendChild(materialSafeText('div', 'small', (item.is_published ? 'Published' : 'Draft') + ' • ' + (item.subject || '') + ' • ' + (item.file_name || '')));
    const publish = document.createElement('button');
    publish.className = item.is_published ? 'outline' : 'gold';
    publish.textContent = item.is_published ? 'Unpublish' : 'Publish';
    publish.addEventListener('click', () => setStudyMaterialPublished(item.id, !item.is_published));
    const del = document.createElement('button');
    del.className = 'outline';
    del.textContent = 'Delete';
    del.addEventListener('click', () => deleteStudyMaterial(item.id, item.storage_path));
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
    $('materialUploadButton').disabled = true;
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
    materialAdminMessage('PDF uploaded as a draft. Publish it from Manage uploaded materials.');
    await loadStudyMaterials();
  } catch (e) {
    materialAdminMessage(e.message || 'Upload failed. Confirm the Study Materials SQL setup has been applied.', true);
  } finally {
    $('materialUploadButton').disabled = false;
  }
}
async function setStudyMaterialPublished(id, published) {
  try {
    await adminRequire();
    const {
      error
    } = await sb.from('study_materials').update({
      is_published: published,
      updated_at: new Date().toISOString()
    }).eq('id', id);
    if (error) throw error;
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
  el.style.background = bad ? 'var(--error-bg)' : 'var(--info-bg)';
  el.style.color = bad ? 'var(--error)' : 'var(--info)';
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
    return;
  }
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
  } catch (e) {
    practiceMessage('Could not load question banks: ' + (e.message || 'Check exam access policies.'), true);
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
  question.style.lineHeight = '1.45';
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
    feedback.style.background = correct ? 'var(--success-bg)' : 'var(--error-bg)';
    feedback.style.color = correct ? 'var(--success)' : 'var(--error)';
    document.querySelectorAll('input[name="practiceChoice"]').forEach(x => x.disabled = true);
    $('practiceNext').disabled = false;
  } catch (e) {
    if (request !== practiceCheckRequest) return;
    feedback.textContent = 'Could not check answer: ' + (e.message || 'Please try again.');
    feedback.style.background = 'var(--error-bg)';
    feedback.style.color = 'var(--error)';
    button.disabled = false;
  }
} // Student-facing online examinations. Correct answers are never fetched by the browser.
let activeOnlineExam = null,
  onlineQuestions = [],
  onlineSelections = {},
  onlineTimer = null,
  onlineSecondsLeft = 0,
  onlineSubmitting = false;
function testMessage(message, bad = false) {
  const el = $('testsMessage');
  el.textContent = message;
  el.style.background = bad ? 'var(--error-bg)' : 'var(--info-bg)';
  el.style.color = bad ? 'var(--error)' : 'var(--info)';
}
function resultMessage(message, bad = false) {
  const el = $('resultsMessage');
  el.textContent = message;
  el.style.background = bad ? 'var(--error-bg)' : 'var(--info-bg)';
  el.style.color = bad ? 'var(--error)' : 'var(--info)';
}
function safeText(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = value ?? '';
  return el;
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
      testMessage('No examinations have been published yet. Please check again later.');
      return;
    }
    testMessage(`${data.length} published examination(s) available.`);
    data.forEach(ex => {
      const card = document.createElement('div');
      card.style.cssText = 'border:1px solid var(--line);border-radius:10px;padding:14px;margin:10px 0;background:var(--surface)';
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
  }
}
async function startOnlineExam(examId) {
  if (activeOnlineExam) {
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
    $('examRunner').classList.remove('hidden');
    renderOnlineExam();
    startOnlineTimer();
    $('examRunner').scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  } catch (e) {
    testMessage(e.message || 'Could not start examination.', true);
  }
}
function renderOnlineExam() {
  const host = $('examRunner');
  host.innerHTML = '';
  const title = safeText('h3', '', activeOnlineExam.title);
  host.appendChild(title);
  const info = safeText('div', 'notice', `Duration: ${activeOnlineExam.duration_minutes} minutes • Questions: ${onlineQuestions.length} • Total marks: ${onlineQuestions.reduce((n, q) => n + Number(q.marks || 1), 0)}`);
  host.appendChild(info);
  const timer = safeText('div', 'head', 'Time remaining: ' + formatOnlineTime(onlineSecondsLeft));
  timer.id = 'onlineExamTimer';
  timer.style.marginTop = '12px';
  host.appendChild(timer);
  onlineQuestions.forEach((q, i) => {
    const block = document.createElement('div');
    block.style.cssText = 'border:1px solid var(--line);border-radius:10px;padding:13px;margin:12px 0;background:var(--surface)';
    const question = safeText('div', '', `${i + 1}. ${q.question_text} (${q.marks} mark${Number(q.marks) === 1 ? '' : 's'})`);
    question.style.fontWeight = '750';
    block.appendChild(question);
    [q.option_a, q.option_b, q.option_c, q.option_d].forEach((option, j) => {
      const label = document.createElement('label');
      label.style.cssText = 'display:block;padding:8px 4px;cursor:pointer';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'online_q_' + q.id;
      radio.value = String(j);
      radio.checked = onlineSelections[q.id] === j;
      radio.addEventListener('change', () => {
        onlineSelections[q.id] = j;
      });
      label.append(radio, document.createTextNode(' ' + 'ABCD'[j] + '. ' + option));
      block.appendChild(label);
    });
    host.appendChild(block);
  });
  const submit = document.createElement('button');
  submit.className = 'gold';
  submit.textContent = 'Submit examination';
  submit.addEventListener('click', () => submitOnlineExam(false));
  host.appendChild(submit);
}
function formatOnlineTime(seconds) {
  const m = Math.floor(seconds / 60),
    s = seconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
function startOnlineTimer() {
  if (onlineTimer) clearInterval(onlineTimer);
  onlineTimer = setInterval(() => {
    if (!activeOnlineExam) return;
    onlineSecondsLeft = Math.max(0, onlineSecondsLeft - 1);
    const el = $('onlineExamTimer');
    if (el) el.textContent = 'Time remaining: ' + formatOnlineTime(onlineSecondsLeft);
    if (onlineSecondsLeft <= 0) {
      clearInterval(onlineTimer);
      onlineTimer = null;
      submitOnlineExam(true);
    }
  }, 1000);
}
async function submitOnlineExam(autoSubmit) {
  if (!activeOnlineExam || onlineSubmitting) return;
  if (!autoSubmit && !confirm('Submit your answers now? You cannot change them after submission.')) return;
  onlineSubmitting = true;
  if (onlineTimer) {
    clearInterval(onlineTimer);
    onlineTimer = null;
  }
  const submitButton = $('examRunner').querySelector('button');
  if (submitButton) submitButton.disabled = true;
  const payload = onlineQuestions.map(q => ({
    question_id: q.id,
    selected_option: onlineSelections[q.id] === undefined ? null : onlineSelections[q.id]
  }));
  try {
    const {
      data,
      error
    } = await sb.rpc('submit_exam', {
      p_exam_id: activeOnlineExam.id,
      p_answers: payload
    });
    if (error) throw error;
    const examTitle = activeOnlineExam.title,
      submittedExamId = activeOnlineExam.id,
      questions = onlineQuestions.slice();
    activeOnlineExam = null;
    onlineSubmitting = false;
    const host = $('examRunner');
    host.innerHTML = '';
    const summary = safeText('div', 'notice', `Submitted: ${examTitle}`);
    host.appendChild(summary);
    const score = safeText('h2', '', `${data.score} / ${data.total_marks}`);
    score.style.cssText = 'font-size:34px;text-align:center;color:var(--ink)';
    host.appendChild(score);
    const pct = safeText('h3', '', `${data.percentage}%`);
    pct.style.textAlign = 'center';
    host.appendChild(pct);
    host.appendChild(safeText('p', 'small', 'Your result has been saved to your account.'));
    host.appendChild(safeText('h3', '', 'Answer review'));
    const reviewById = new Map((data.review || []).map(x => [x.question_id, x]));
    const {
      data: {
        user: resultUser
      }
    } = await sb.auth.getUser();
    const studentName = resultUser?.user_metadata?.full_name || resultUser?.email || 'Student';
    const {
      data: studentProfile
    } = await sb.from('profiles').select('mobile_number,school_college_address,class_course').eq('id', resultUser.id).maybeSingle();
    const mobileNumber = studentProfile?.mobile_number || resultUser?.user_metadata?.mobile_number || 'Not provided';
    const schoolAddress = studentProfile?.school_college_address || resultUser?.user_metadata?.school_college_address || 'Not provided';
    const classCourse = studentProfile?.class_course || resultUser?.user_metadata?.class_course || 'Not provided';
    const {
      data: studentAttempts,
      error: attemptError
    } = await sb.from('attempts').select('id,created_at').eq('student_id', resultUser.id).eq('exam_id', submittedExamId).order('created_at', {
      ascending: true
    });
    const attemptNumber = attemptError ? 'Not available' : (studentAttempts || []).length;
    const identity = safeText('p', 'small', `Student: ${studentName} Mobile Number: ${mobileNumber} School / College Address: ${schoolAddress} Class / Course: ${classCourse} Attempt: ${attemptNumber} Date: ${new Date().toLocaleDateString()}`);
    identity.classList.add('print-meta');
    host.appendChild(identity);
    questions.forEach((q, i) => {
      const r = reviewById.get(q.id);
      if (!r) return;
      const block = document.createElement('div');
      block.style.cssText = 'border-top:1px solid var(--line);padding:12px 0;break-inside:avoid';
      block.appendChild(safeText('strong', '', `${i + 1}. ${q.question_text} (${q.marks} mark${Number(q.marks) === 1 ? '' : 's'})`));
      const options = [q.option_a, q.option_b, q.option_c, q.option_d];
      options.forEach((option, j) => {
        const chosen = onlineSelections[q.id] === j;
        const correct = Number(r.correct_option) === j;
        let marker = '';
        if (chosen) marker += ' Student answer';
        if (correct) marker += (marker ? ' • ' : '') + 'Correct answer';
        const line = safeText('p', 'small', `${'ABCD'[j]}. ${option}${marker ? ' — ' + marker : ''}`);
        if (correct) {
          line.style.color = 'var(--success)';
          line.style.fontWeight = '800';
        } else if (chosen) {
          line.style.color = 'var(--error)';
          line.style.fontWeight = '800';
        }
        block.appendChild(line);
      });
      const good = !!r.is_correct;
      const feedback = safeText('div', 'notice', `${good ? 'Correct' : 'Incorrect'} • Correct answer: ${'ABCD'[Number(r.correct_option)]}`);
      feedback.style.marginTop = '8px';
      feedback.style.background = good ? 'var(--success-bg)' : 'var(--error-bg)';
      feedback.style.color = good ? 'var(--success)' : 'var(--error)';
      block.appendChild(feedback);
      if (r.explanation) block.appendChild(safeText('p', 'small', 'Explanation: ' + r.explanation));
      host.appendChild(block);
    });
    const printBtn = document.createElement('button');
    printBtn.className = 'gold no-print';
    printBtn.textContent = 'Print / Save Evaluated Paper as PDF';
    printBtn.addEventListener('click', () => {
      document.body.classList.add('print-evaluated');
      window.print();
    });
    host.appendChild(printBtn);
    const btn = document.createElement('button');
    btn.className = 'primary no-print';
    btn.textContent = 'Back to examinations';
    btn.addEventListener('click', () => {
      host.classList.add('hidden');
      loadOnlineTests();
    });
    host.appendChild(btn);
    loadOnlineResults();
  } catch (e) {
    onlineSubmitting = false;
    if (submitButton) submitButton.disabled = false;
    testMessage('Submission failed: ' + (e.message || 'Secure grading function may not be installed.'), true);
    if (autoSubmit) testMessage('Time ended, but automatic submission failed. Please contact the administrator: ' + (e.message || 'unknown error'), true);
  }
}
async function loadOnlineResults() {
  if (!sb) return;
  const {
    data: {
      user
    }
  } = await sb.auth.getUser();
  const host = $('resultsContent');
  host.innerHTML = '';
  if (!user) {
    resultMessage('Please log in to view your examination results.', true);
    return;
  }
  resultMessage('Loading your results…');
  try {
    const {
      data,
      error
    } = await sb.from('attempts').select('id,exam_id,score,total_marks,percentage,created_at,exams(title)').eq('student_id', user.id).order('created_at', {
      ascending: true
    });
    if (error) throw error;
    if (!data?.length) {
      resultMessage('No online examinations attempted yet.');
      return;
    }
    const attemptCounts = new Map();
    const rows = data.map(a => {
      const n = (attemptCounts.get(a.exam_id) || 0) + 1;
      attemptCounts.set(a.exam_id, n);
      return {
        ...a,
        attemptNumber: n
      };
    }).reverse();
    resultMessage(`${data.length} examination attempt(s) found.`);
    const table = document.createElement('table');
    table.style.cssText = 'width:100%;border-collapse:collapse;min-width:560px';
    const thead = document.createElement('thead'),
      hr = document.createElement('tr');
    ['Examination', 'Attempt', 'Score', 'Percentage', 'Date'].forEach(t => {
      const th = safeText('th', '', t);
      th.style.cssText = 'text-align:left;padding:10px;border-bottom:2px solid var(--line)';
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    const body = document.createElement('tbody');
    rows.forEach(a => {
      const tr = document.createElement('tr');
      [a.exams?.title || 'Examination', `Attempt ${a.attemptNumber}`, `${a.score}/${a.total_marks}`, `${a.percentage}%`, new Date(a.created_at).toLocaleString()].forEach(v => {
        const td = safeText('td', '', v);
        td.style.cssText = 'padding:10px;border-bottom:1px solid var(--line)';
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    table.appendChild(body);
    host.appendChild(table);
  } catch (e) {
    resultMessage('Could not load results: ' + (e.message || 'Check attempts table and access policies.'), true);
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
    sb.auth.onAuthStateChange(() => setTimeout(updateSession, 0));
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
