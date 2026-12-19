'use strict';

let examCatalog = [];
let examPage = 0;
const examPageSize = 10;

function resetCatalog() {
  if ($('adminHistory')) {
    $('adminHistory').open = false;
    clearAdminHistory();
  }
  closeExamPreview();
  resetImport();
  examCatalog = [];
  examPage = 0;
  $('examQuery').value = $('examState').value = '';
  $('examPager').replaceChildren();
}

function renderExamPage(page, selected = $('adminExamSelect').value) {
  const query = $('examQuery').value.trim().toLowerCase();
  const state = $('examState').value;
  const matches = examCatalog.filter(
    (exam) =>
      (!state || state === (exam.published ? 'published' : 'draft')) &&
      [exam.title, exam.subject, exam.chapter, exam.class_level].some((value) =>
        (value || '').toLowerCase().includes(query),
      ),
  );
  examPage = Math.max(0, Math.min(page, Math.ceil(matches.length / examPageSize) - 1));
  const start = examPage * examPageSize;
  const visible = matches.slice(start, start + examPageSize);
  const select = $('adminExamSelect');
  select.replaceChildren(new Option('Choose an examination', ''));
  // Keep the active editor intact while the administrator searches for the next exam.
  const active = examCatalog.find((exam) => String(exam.id) === selected);
  if (active && !visible.includes(active)) select.add(new Option('Current · ' + active.title, selected));
  for (const exam of visible)
    select.add(new Option((exam.published ? 'Published' : 'Draft') + ' · ' + exam.title, exam.id));
  select.value = active ? selected : '';
  const pager = $('examPager');
  pager.replaceChildren(
    safeText(
      'span',
      'small',
      matches.length
        ? `${start + 1}–${start + visible.length} of ${matches.length} examinations`
        : 'No matching examinations',
    ),
  );
  if (matches.length > examPageSize) {
    appendAction(pager, 'Previous', () => renderExamPage(examPage - 1)).disabled = !examPage;
    appendAction(pager, 'Next', () => renderExamPage(examPage + 1)).disabled =
      start + examPageSize >= matches.length;
  }
}
$('examQuery').oninput = $('examState').onchange = () => renderExamPage(0);

const draftFields = {
  Title: 'title',
  Description: 'description',
  Duration: 'duration_minutes',
  EducationLevel: 'education_level',
  ClassLevel: 'class_level',
  Subject: 'subject',
  Chapter: 'chapter',
};
const editFields = $('draftFields').cloneNode(true);
editFields.removeAttribute('id');
for (const el of editFields.querySelectorAll('[id]')) el.id = el.id.replace('newExam', 'editExam');
for (const el of editFields.querySelectorAll('label'))
  el.htmlFor = el.htmlFor.replace('newExam', 'editExam');
$('editFields').append(editFields);

function draftValues(prefix) {
  const values = {};
  for (const [suffix, key] of Object.entries(draftFields))
    values[key] = $(prefix + 'Exam' + suffix).value.trim();
  values.duration_minutes = Number(values.duration_minutes);
  if (!values.title) throw new Error('Enter an examination title.');
  if (
    !Number.isInteger(values.duration_minutes) ||
    values.duration_minutes < 1 ||
    values.duration_minutes > 300
  )
    throw new Error('Duration must be 1–300 minutes.');
  return values;
}

function displayDraft(exam) {
  $('bulkDraft').hidden = exam.published;
  if (exam.published) resetImport();
  $('editDraft').hidden = exam.published;
  $('editDraft').open = false;
  $('draftMessage').replaceChildren();
  for (const [suffix, key] of Object.entries(draftFields)) {
    const field = $('editExam' + suffix);
    field.value = exam[key] ?? (key === 'education_level' ? 'school' : '');
  }
}

async function changeDraft(remove) {
  const id = $('adminExamSelect').value;
  const owner = currentUserId;
  const current = () => adminMode && currentUserId === owner && $('adminExamSelect').value === id;
  try {
    const user = await adminRequire();
    if (!id || user.id !== owner || !current()) return;
    await adminRequireDraft(id);
    if (remove) {
      const { count, error } = await sb
        .from('attempts')
        .select('id', { count: 'exact', head: true })
        .eq('exam_id', id);
      if (error) throw error;
      if (count !== 0)
        throw new Error('Deletion blocked. The exam has saved attempts or the count is unavailable.');
      const title = examCatalog.find((ex) => String(ex.id) === id)?.title;
      if (
        !current() ||
        !confirm(
          `Permanently delete “${title}” and its questions and answer keys? This cannot be undone.`,
        )
      )
        return;
    }
    if (!current()) return;
    const table = sb.from('exams');
    const operation = remove ? table.delete() : table.update(draftValues('edit'));
    const { data, error } = await operation.eq('id', id).eq('published', false).select('id');
    if (error) throw error;
    if (!current()) return;
    adminRequireChanged(data, remove ? 'delete the draft' : 'update the draft');
    if (remove) {
      examCatalog = examCatalog.filter((ex) => String(ex.id) !== id);
      renderExamPage(examPage, '');
      await adminSelectExam();
    }
    const refreshed = await adminRefreshExams();
    if (refreshed)
      adminMsg('adminExamMessage', remove ? 'Draft deleted.' : 'Examination details saved.');
  } catch (error) {
    if (current()) adminMsg('draftMessage', error.message || 'Draft change failed.', true);
  }
}
$('saveDraft').onclick = () => runLocked('adminPanel', () => changeDraft(false));
$('deleteDraft').onclick = () => runLocked('adminPanel', () => changeDraft(true));

// Read all question pages and bound the size of each answer key URL.
async function readExamContent(id, current, includeKeys = true) {
  const { data: exam, error } = await sb
    .from('exams')
    .select('title,published,duration_minutes,description,education_level,class_level,subject,chapter')
    .eq('id', id)
    .single();
  if (error) throw error;
  const questions = await readRows(
    () =>
      sb
        .from('questions')
        .select('id,question_text,option_a,option_b,option_c,option_d,marks,display_order', {
          count: 'exact',
        })
        .eq('exam_id', id)
        .order('display_order')
        .order('id'),
    current,
  );
  const keys = [];
  for (let i = 0; includeKeys && current() && i < questions.length; i += 80) {
    const ids = questions.slice(i, i + 80).map((q) => q.id);
    const { data, error } = await sb
      .from('answer_keys')
      .select('question_id,correct_option,explanation')
      .in('question_id', ids);
    if (error) throw error;
    keys.push(...data);
  }
  if (!current()) throw new Error('Examination changed. Reload the draft.');
  return { exam, questions, keys };
}

const csvHeader = 'question,option_a,option_b,option_c,option_d,answer,marks,explanation';
$('csvTemplate').href =
  'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csvHeader + '\r\n');
function parseQuestions(text) {
  const rows = [];
  let row = [],
    value = '',
    quoted = false,
    closed = false;
  const csv = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n';
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (csv[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === ',' || c === '\n') {
      row.push(value.trim());
      value = '';
      closed = false;
      if (c === '\n') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (c === '"' || closed) throw new Error('Invalid quotes near record ' + (rows.length + 1));
    else value += c;
  }
  if (quoted) throw new Error('Unclosed quoted field.');
  if (rows.shift()?.join(',').toLowerCase() !== csvHeader)
    throw new Error('Use the column headings from the CSV template.');
  if (!rows.length) throw new Error('Add at least one question below the headings.');
  const seen = new Set();
  return rows.map((fields, i) => {
    const [question_text, option_a, option_b, option_c, option_d, answer, points, explanation] = fields;
    const marks = Number(points);
    const correct_option = 'ABCD'.indexOf(answer?.toUpperCase());
    if (
      fields.length !== 8 ||
      fields.slice(0, 7).some((v) => !v) ||
      answer.length !== 1 ||
      correct_option < 0 ||
      !Number.isSafeInteger(marks) ||
      marks < 1
    )
      throw new Error(
        `Record ${i + 2} needs eight fields, four options, an answer A–D and positive whole marks.`,
      );
    const question = { question_text, option_a, option_b, option_c, option_d, marks };
    const signature = questionSignature(question);
    if (seen.has(signature)) throw new Error('Duplicate question at record ' + (i + 2));
    seen.add(signature);
    return { question, key: { correct_option, explanation } };
  });
}
function questionSignature(question) {
  return JSON.stringify(
    ['question_text', 'option_a', 'option_b', 'option_c', 'option_d'].map((k) =>
      (question[k] || '').trim().toLowerCase(),
    ),
  );
}
let pendingImport = null;
function resetImport() {
  pendingImport = null;
  $('bulkDraft').open = false;
  $('csvImport').hidden = true;
  $('csvFile').value = '';
  $('csvReview').replaceChildren();
  $('csvMessage').replaceChildren();
}
$('csvFile').onchange = async () => {
  const file = $('csvFile').files[0];
  pendingImport = null;
  $('csvImport').hidden = true;
  $('csvReview').replaceChildren();
  $('csvMessage').replaceChildren();
  if (!file) return;
  try {
    const rows = parseQuestions(await file.text());
    if (file !== $('csvFile').files[0]) return;
    rows.forEach(({ question: q, key }, i) => {
      const options = ['a', 'b', 'c', 'd'].map(
        (x, n) => (n === key.correct_option ? '✓ ' : '') + x.toUpperCase() + '. ' + q['option_' + x],
      );
      $('csvReview').append(
        reportRow(
          `${i + 1}. ${q.question_text} · ${q.marks} marks`,
          [...options, key.explanation].filter(Boolean).join(' · '),
        ),
      );
    });
    pendingImport = { rows, id: $('adminExamSelect').value };
    $('csvImport').textContent = 'Import ' + rows.length + ' questions';
    $('csvImport').hidden = false;
  } catch (e) {
    if (file === $('csvFile').files[0]) adminMsg('csvMessage', e.message, true);
  }
};

$('csvImport').onclick = () =>
  runLocked('adminPanel', async () => {
    const batch = pendingImport;
    if (!batch) return;
    const { rows, id } = batch;
    const current = () => adminMode && pendingImport === batch && $('adminExamSelect').value === id;
    let inserted = 0,
      complete = 0;
    try {
      await adminRequire();
      const { exam, questions } = await readExamContent(id, current, false);
      if (exam.published || adminEditing)
        throw new Error('Finish editing and select an unpublished draft first.');
      const existing = new Set(questions.map(questionSignature));
      const duplicate = rows.findIndex((r) => existing.has(questionSignature(r.question)));
      if (duplicate >= 0)
        throw new Error(
          `Record ${duplicate + 2} already exists in this exam. Remove duplicates and select the file again.`,
        );
      if (!current()) return;
      const saved = await writeQuestionTransaction(
        id,
        'insert',
        rows.map(({ question, key }) => ({ ...question, ...key })),
      );
      if (!current()) return;
      if (saved) {
        inserted = complete = rows.length;
      }
      const last = questions.reduce((n, q) => Math.max(n, Number(q.display_order) || 0), 0);
      while (complete < rows.length && current()) {
        await adminRequireDraft(id);
        if (!current()) return;
        const start = last + complete + 1;
        const chunk = rows.slice(complete, complete + 100);
        const { data, error } = await sb
          .from('questions')
          .insert(
            chunk.map(({ question }, i) => ({ ...question, exam_id: id, display_order: start + i })),
          )
          .select('id,display_order');
        if (error) throw error;
        inserted += chunk.length;
        if (!current()) return;
        const ids = new Map(data.map((q) => [Number(q.display_order), q.id]));
        const keys = chunk.map(({ key }, i) => ({ ...key, question_id: ids.get(start + i) }));
        if (keys.some((k) => !k.question_id))
          throw new Error('Could not match inserted questions to keys.');
        const result = await sb.from('answer_keys').insert(keys);
        if (result.error) throw result.error;
        complete += chunk.length;
        if (current()) adminMsg('csvMessage', `Saved ${complete} of ${rows.length} questions and keys.`);
      }
      if (current()) {
        resetImport();
        adminMsg('adminPublishMessage', `Imported ${complete} questions with answer keys.`);
      }
    } catch (e) {
      if (current())
        adminMsg(
          'csvMessage',
          `${e.message} ${complete} complete. ` +
            (inserted > complete
              ? 'Questions were inserted. Repair missing keys in the editor before publishing.'
              : ''),
          true,
        );
    } finally {
      if (inserted && adminMode && $('adminExamSelect').value === id) await adminLoadSelectedExam();
    }
  });

// Preview has its own inputs and no timer, submission or attempt state.
function closeExamPreview() {
  $('examPreview').close();
  $('previewPaper').replaceChildren();
  $('previewProgress').textContent = '';
}
$('closePreview').onclick = closeExamPreview;
$('examPreview').oncancel = (e) => {
  e.preventDefault();
  closeExamPreview();
};

function renderExamPreview(exam, questions) {
  const paper = $('previewPaper');
  const marks = questions.reduce((total, q) => total + Number(q.marks || 1), 0);
  const title = safeText('h3', '', exam.title);
  title.id = 'previewTitle';
  paper.replaceChildren(
    title,
    safeText('p', 'small', 'Preview of saved questions. Answers stay here until you close this window.'),
    safeText(
      'div',
      'notice',
      `${exam.duration_minutes} minutes · ${questions.length} questions · ${marks} marks`,
    ),
  );
  if (exam.description) paper.append(safeText('p', '', exam.description));
  if (!questions.length)
    paper.append(safeText('p', 'small', 'Add a question to see it in the preview.'));
  const nav = document.createElement('nav');
  nav.className = 'examNav';
  nav.setAttribute('aria-label', 'Jump to preview question');
  paper.append(nav);
  const answered = new Set();
  const progress = () =>
    ($('previewProgress').textContent = `Preview · ${answered.size} of ${questions.length} answered`);
  progress();
  questions.forEach((q, i) => {
    const block = document.createElement('div');
    block.className = 'examQuestion';
    block.id = 'preview-q-' + i;
    block.tabIndex = -1;
    block.setAttribute('role', 'group');
    const heading = safeText(
      'div',
      'examQuestionTitle',
      `${i + 1}. ${q.question_text} (${q.marks} mark${Number(q.marks) === 1 ? '' : 's'})`,
    );
    heading.id = block.id + '-label';
    block.setAttribute('aria-labelledby', heading.id);
    block.append(heading);
    const link = safeText('a', '', String(i + 1));
    link.href = '#' + block.id;
    link.setAttribute('aria-label', 'Question ' + (i + 1));
    link.onclick = (e) => {
      e.preventDefault();
      block.focus({ preventScroll: true });
      block.scrollIntoView({ block: 'start' });
    };
    nav.append(link);
    [q.option_a, q.option_b, q.option_c, q.option_d].forEach((option, j) => {
      const label = document.createElement('label');
      label.className = 'answerOption';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = block.id;
      input.onchange = () => {
        answered.add(i);
        progress();
        link.dataset.answered = 'true';
        link.setAttribute('aria-label', `Question ${i + 1}, answered`);
      };
      label.append(input, safeText('span', '', 'ABCD'[j] + '. ' + option));
      block.append(label);
    });
    paper.append(block);
  });
  $('examPreview').showModal();
  $('examPreview').scrollTop = 0;
}

$('previewExam').onclick = () =>
  runLocked('adminPanel', async () => {
    const id = $('adminExamSelect').value;
    const version = adminLoadRequest;
    const current = () => adminMode && version === adminLoadRequest && $('adminExamSelect').value === id;
    try {
      await adminRequire();
      if (!id || !current()) return;
      const { exam, questions } = await readExamContent(id, current, false);
      if (current() && $('admin').classList.contains('active')) renderExamPreview(exam, questions);
    } catch (error) {
      if (current()) adminMsg('adminPublishMessage', error.message || 'Unable to open preview.', true);
    }
  });

// The overview is shared by the combined and standalone admin pages.
let auditRequest = 0;
function clearAdminHistory() {
  auditRequest++;
  $('auditRows').replaceChildren();
  $('auditStatus').textContent = '';
  $('auditMore').hidden = true;
  $('auditMore').onclick = null;
}
document.addEventListener('DOMContentLoaded', () => {
  const history = document.createElement('details');
  history.id = 'adminHistory';
  history.innerHTML = `
    <summary>Administrator activity</summary>
    <div class="adminBar">
      <label class="label">Record type
        <select id="auditResource" class="field">
          <option value="">All changes</option><option value="exams">Examinations</option>
          <option value="questions">Questions</option><option value="answer_keys">Answer keys</option>
          <option value="study_materials">Materials</option><option value="profiles">Profiles</option>
        </select>
      </label>
      <button class="outline" id="auditRefresh">Refresh</button>
    </div>
    <p role="status" class="small" id="auditStatus"></p>
    <div class="manageList" id="auditRows"></div>
    <button class="outline" id="auditMore" hidden>Load older changes</button>`;
  $('overviewLinks').after(history);
  history.ontoggle = () => (history.open ? loadAdminHistory() : clearAdminHistory());
  $('auditResource').onchange = $('auditRefresh').onclick = () => loadAdminHistory();
});
async function loadAdminHistory(before = null) {
  if (!before) clearAdminHistory();
  const request = ++auditRequest;
  const current = () => request === auditRequest && adminMode && $('adminHistory').open;
  if (!current()) return;
  const status = $('auditStatus'),
    more = $('auditMore');
  status.textContent = 'Loading changes…';
  more.hidden = true;
  try {
    const user = await adminRequire();
    if (!current() || user.id !== currentUserId) return;
    const { data, error } = await sb.rpc('admin_history_page', {
      p_before: before,
      p_resource: $('auditResource').value || null,
    });
    if (!current()) return;
    if (error) throw error;
    const resources = {
      exams: 'Exam',
      questions: 'Question',
      answer_keys: 'Answer key',
      study_materials: 'Material',
      profiles: 'Profile',
    };
    const actions = {
      insert: 'created',
      update: 'updated',
      delete: 'deleted',
      publish: 'published',
      unpublish: 'unpublished',
    };
    for (const event of data.slice(0, 25)) {
      const title = [resources[event.resource], actions[event.operation], event.label]
        .filter(Boolean)
        .join(' · ');
      const date = new Date(event.occurred_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
      const detail = [
        event.actor,
        date + ' IST',
        event.record_id,
        event.exam_id && 'Exam ' + event.exam_id,
      ]
        .filter(Boolean)
        .join(' · ');
      $('auditRows').append(reportRow(title, detail));
    }
    status.textContent = $('auditRows').childElementCount
      ? 'Latest changes first. Times are in India Standard Time.'
      : 'No recorded changes for this filter.';
    more.hidden = data.length <= 25;
    if (!more.hidden) more.onclick = () => loadAdminHistory(data[24].event_id);
  } catch (error) {
    if (current()) {
      status.textContent =
        error.code === 'PGRST202'
          ? 'History is awaiting database setup (admin-audit.sql).'
          : 'Unable to load administrator history. Try refreshing.';
      more.hidden = !before;
    }
  }
}

// A missing endpoint is the only case where the original writer may be used.
// A timeout or failed transaction is never retried as a sequence of separate writes.
async function writeQuestionTransaction(examId, action, items) {
  const owner = currentUserId;
  const current = () => adminMode && currentUserId === owner && $('adminExamSelect').value === examId;
  if (!current()) throw new Error('The selected examination changed.');
  const { data, error } = await sb.rpc('admin_write_questions', {
    p_exam_id: String(examId),
    p_action: action,
    p_items: items,
  });
  if (!current()) throw new Error('Session or exam changed. Refresh before continuing.');
  if (error?.code === 'PGRST202') {
    if (
      confirm(
        'The database has not enabled atomic question saves yet. The original method writes questions and answer keys separately and may save only part of this change. Continue for this operation?',
      )
    )
      return false;
    throw new Error('Cancelled. Apply admin-question-transactions.sql to enable atomic saves.');
  }
  if (error) throw error;
  if (data !== items.length)
    throw new Error('Save could not be confirmed. Refresh the exam before retrying.');
  return true;
}
