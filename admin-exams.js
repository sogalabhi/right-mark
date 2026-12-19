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
