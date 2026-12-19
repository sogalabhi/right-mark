'use strict';

function startExamAdmin() {
  runLocked('adminPanel', adminRefreshExams);
  loadMaterialsAdmin();
}
// Answer keys must not stay in the page after the administrator leaves.
function clearExamAdmin() {
  adminLoadRequest++;
  adminResetQuestionForm();
  $('adminQuestionList').replaceChildren();
  materialsLoadRequest++;
  $('materialsManageList').replaceChildren();
  resetCatalog();
  $('adminExamSelect').replaceChildren();
  for (const field of document.querySelectorAll('.workspace input, .workspace textarea')) field.value = field.defaultValue;
  for (const details of document.querySelectorAll('.workspace details')) details.open = false;
  for (const status of document.querySelectorAll('.workspace .status')) status.replaceChildren();
  $('publishControls').hidden = $('questionEditor').hidden = true;
  $('adminSelectedExamInfo').textContent = 'Select an examination to manage questions.';
}
async function adminRefreshExams() {
  const owner = currentUserId;
  try {
    await adminRequire();
    const current = () => adminMode && owner === currentUserId;
    const data = await readRows(() => sb.from('exams')
      .select('id,title,subject,class_level,chapter,published,created_at', {count:'exact'})
      .order('created_at',{ascending:false}).order('id'), current);
    if (!current()) return;
    const s = $('adminExamSelect'), old = s.value;
    examCatalog = data;
    renderExamPage(examPage);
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
    const {data,error} = await sb.from('exams').insert({
      ...draftValues('new'), published:false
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
    $('examQuery').value = $('examState').value = '';
    renderExamPage(0, String(data.id));
    await adminSelectExam();
    adminMsg('adminExamMessage', 'Draft examination created.');
  } catch (e) {
    adminMsg('adminExamMessage', e.message || 'Create failed.', true);
  }
}
let adminLoadRequest = 0;
let adminEditing = null; // The saved question being edited: {id, examId, fields}.
function adminSelectExam() {
  resetImport();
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
    const {exam: ex, questions, keys} = await readExamContent(id, () => request === adminLoadRequest);
    if (request !== adminLoadRequest) return;
    displayDraft(ex);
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
    const saved = await writeQuestionTransaction(examId, wasEditing ? 'update' : 'insert',
      [{...fields, ...key, id: adminEditing?.id}]);
    if (!saved) {
      await saveLegacyQuestion(examId, fields, key);
    }
    adminResetQuestionForm();
    await adminLoadSelectedExam();
    adminMsg('adminQuestionMessage', wasEditing ? 'Changes saved.' : 'Question and private answer key saved successfully.');
  } catch (e) {
    adminMsg('adminQuestionMessage', e.message || 'Question save failed.', true);
  }
}
// Only reached after explicit consent when the project has not installed the RPC.
async function saveLegacyQuestion(examId, fields, key) {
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
}
async function adminDeleteQuestion(examId, q) {
  if (!confirm(`Delete this question and its answer key?\n\n${q.question_text}`)) return;
  try {
    await adminRequire();
    await adminRequireDraft(examId);
    if (!await writeQuestionTransaction(examId, 'delete', [{id:q.id}])) {
      await deleteLegacyQuestion(examId,q);
    }
    if (adminEditing?.id === q.id) adminResetQuestionForm();
    await adminLoadSelectedExam();
    adminMsg('adminQuestionMessage', 'Question deleted.');
  } catch (e) {
    await adminLoadSelectedExam();
    adminMsg('adminQuestionMessage', e.message || 'Question delete failed.', true);
  }
}
async function deleteLegacyQuestion(examId,q) {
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
}
async function adminSetPublished(published) {
  try {
    await adminRequire();
    const id = $('adminExamSelect').value;
    if (!id) throw new Error('Select an examination first.');
    if (published) {
      if (adminEditing) throw new Error('Save or cancel the question edit before publishing.');
      const {questions, keys} = await readExamContent(id, () => adminMode && $('adminExamSelect').value === id);
      if (!questions.length) throw new Error('Add at least one question first.');
      const keyed = new Set(keys.filter(k => k.correct_option != null && [0,1,2,3].includes(Number(k.correct_option))).map(k => k.question_id));
      if (questions.some(q => !keyed.has(q.id))) throw new Error('Some questions are missing answer keys. Edit the marked questions before publishing.');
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
let materialsLoadRequest = 0;
async function loadMaterialsAdmin() {
  const request = ++materialsLoadRequest;
  const host = $('materialsManageList');
  host.textContent = 'Loading study materials…';
  try {
    const {data, error} = await sb.from('study_materials').select('id,title,subject,file_name,storage_path,is_published,created_at').order('created_at', {ascending: false});
    if (request !== materialsLoadRequest || !adminMode) return;
    if (error) throw error;
    renderMaterialsAdmin(data || []);
  } catch (e) {
    if (request === materialsLoadRequest) host.textContent = e.message || 'Could not load materials.';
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
    info.appendChild(safeText('strong', '', item.title));
    info.appendChild(safeText('div', 'small', (item.is_published ? 'Published' : 'Draft') + ' • ' + (item.subject || '') + ' • ' + (item.file_name || '')));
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
    await loadMaterialsAdmin();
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
    await loadMaterialsAdmin();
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
    await loadMaterialsAdmin();
  } catch (e) {
    materialAdminMessage(e.message || 'Delete failed.', true);
  }
}
