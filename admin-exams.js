'use strict';

let examCatalog = [];
let examPage = 0;
const examPageSize = 10;

function resetCatalog() {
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
