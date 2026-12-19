'use strict';

// Each navigation invalidates pending reads, including responses from a previous account.
let reportVersion = 0;
function clearAdminReports() {
  reportVersion++;
  $('reportOrder').oninput = null;
  $('performanceSummary').replaceChildren();
  $('studentEditor').close();
  $('studentForm').reset();
  $('studentForm').onsubmit = null;
  $('studentFeedback').textContent = '';
  for (const button of document.querySelectorAll('[data-refresh]')) {
    const page = button.dataset.refresh;
    for (const suffix of ['Status', 'List', 'Pager']) $(page + suffix).replaceChildren();
    for (const field of $(page).querySelectorAll('[data-filter]')) {
      field.oninput = null;
      if (field.tagName === 'SELECT') field.options.length = 1;
      field.value = '';
    }
  }
  $('overviewStats').replaceChildren();
  $('overviewStatus').textContent = '';
}

async function loadAdminReport(page, options = {}) {
  clearAdminReports();
  const loaders = { performance: loadPerformance, students: loadStudents, overview: loadOverview };
  if (!adminMode || !Object.hasOwn(loaders, page)) return;
  const version = reportVersion;
  const current = () => adminMode && version === reportVersion;
  const status = $(page + 'Status');
  status.textContent = 'Loading records…';
  try {
    const user = await adminRequire();
    if (!current() || user.id !== currentUserId) return;
    await loaders[page](current, options);
  } catch (error) {
    if (current()) status.textContent = error.message || 'Unable to load records. Try refreshing.';
  }
}

const metrics = [
  ['All examinations', 'exams'],
  ['Published exams', 'exams', 'published', true],
  ['Draft exams', 'exams', 'published', false],
  ['Students', 'profiles', 'role', 'student'],
  ['Exam attempts', 'attempts'],
  ['Published materials', 'study_materials', 'is_published', true],
];

async function loadOverview(current) {
  const counts = await Promise.allSettled(
    metrics.map(async ([, table, field, value]) => {
      let query = sb.from(table).select('id', { count: 'exact', head: true });
      if (field) query = query.eq(field, value);
      const { count, error } = await query;
      if (error || count == null) throw error || new Error('Count unavailable');
      return count;
    }),
  );
  if (!current()) return;
  counts.forEach(({ status, value }, index) => {
    const stat = document.createElement('div');
    stat.className = 'stat';
    stat.append(
      safeText('span', 'statValue', status === 'fulfilled' ? value.toLocaleString('en-IN') : '—'),
      safeText('span', 'statLabel', metrics[index][0]),
    );
    $('overviewStats').append(stat);
  });
  $('overviewStatus').textContent =
    'Counts include only records visible to your account.' +
    (counts.some((c) => c.status === 'rejected') ? ' A dash means the count is unavailable.' : '');
}

$('refreshOverview').onclick = () => loadAdminReport('overview');

for (const button of document.querySelectorAll('[data-refresh]')) {
  button.onclick = () =>
    loadAdminReport(button.dataset.refresh, {
      studentId: $('reportStudent').value,
      examId: $('reportExam').value,
    });
}

// Read in stable batches, even when the server caps each response below the requested size.
async function readRows(query, current) {
  const rows = [];
  while (current()) {
    const { data, count, error } = await query().range(rows.length, rows.length + 499);
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...data);
    if (count != null && rows.length >= count) break;
  }
  return rows;
}

function readStudents(current) {
  return readRows(
    () =>
      sb
        .from('profiles')
        .select('id,full_name,email,class_course', { count: 'exact' })
        .eq('role', 'student')
        .order('full_name')
        .order('id'),
    current,
  );
}

function renderPages(page, rows, renderRow) {
  const host = $(page + 'List');
  const pager = $(page + 'Pager');
  const size = 20;
  function show(start) {
    const end = Math.min(rows.length, start + size);
    host.replaceChildren(...rows.slice(start, end).map(renderRow));
    pager.replaceChildren();
    if (rows.length <= size) return;
    const move = (offset) => {
      show(start + offset);
      $(page + 'Status').scrollIntoView({ block: 'center' });
    };
    appendAction(pager, 'Previous', () => move(-size)).disabled = start === 0;
    pager.append(safeText('span', 'small', `${start + 1}–${end} of ${rows.length}`));
    appendAction(pager, 'Next', () => move(size)).disabled = end === rows.length;
  }
  show(0);
}

function reportRow(title, detail) {
  const row = document.createElement('div');
  row.className = 'manageRow';
  const info = document.createElement('div');
  info.className = 'manageInfo';
  info.append(safeText('strong', '', title), safeText('div', 'small', detail));
  row.append(info);
  return row;
}

async function loadStudents(current) {
  const profiles = await readStudents(current);
  if (!current()) return;
  const search = $('studentQuery'),
    course = $('studentCourse');
  function courses() {
    const selected = course.value;
    course.options.length = 1;
    const values = new Set(profiles.map((p) => p.class_course).filter(Boolean));
    for (const value of [...values].sort()) course.add(new Option(value, value));
    if (values.has(selected)) course.value = selected;
  }
  function render() {
    const query = search.value.trim().toLowerCase();
    const rows = profiles.filter(
      (p) =>
        (!course.value || p.class_course === course.value) &&
        [p.full_name, p.email].some((v) => (v || '').toLowerCase().includes(query)),
    );
    $('studentsStatus').textContent = rows.length
      ? `${rows.length} students`
      : 'No matching students visible.';
    renderPages('students', rows, (p) => {
      const row = reportRow(
        p.full_name || 'Unnamed student',
        [p.email, p.class_course].filter(Boolean).join(' · '),
      );
      appendAction(row, 'View performance', () => showPage('performance', { studentId: p.id }));
      appendAction(row, 'Edit profile', () =>
        editStudent(p, current, () => {
          courses();
          render();
          $('studentsStatus').textContent = 'Profile saved. ' + $('studentsStatus').textContent;
        }),
      );
      return row;
    });
  }
  search.oninput = course.oninput = render;
  courses();
  render();
}

function editStudent(profile, current, saved) {
  const dialog = $('studentEditor');
  const save = $('studentSave');
  $('studentName').value = profile.full_name || '';
  $('studentClass').value = profile.class_course || '';
  $('studentFeedback').textContent = '';
  const cancel = dialog.querySelector('[type=button]');
  dialog.oncancel = (e) => {
    if (save.disabled) e.preventDefault();
  };
  cancel.disabled = save.disabled = false;
  $('studentForm').onsubmit = async (event) => {
    event.preventDefault();
    if (!current() || save.disabled) return;
    const fields = {
      full_name: $('studentName').value.trim(),
      class_course: $('studentClass').value.trim(),
    };
    cancel.disabled = save.disabled = true;
    try {
      if (!fields.full_name || !fields.class_course)
        throw new Error('Enter a name and class or course.');
      const user = await adminRequire();
      if (!current() || user.id !== currentUserId) return;
      const { data, error } = await sb
        .from('profiles')
        .update(fields)
        .eq('id', profile.id)
        .eq('role', 'student')
        .select('id,full_name,class_course');
      if (!current()) return;
      if (error) throw error;
      adminRequireChanged(data, 'update this student profile');
      Object.assign(profile, data[0]);
      dialog.close();
      saved();
    } catch (error) {
      if (current()) $('studentFeedback').textContent = error.message || 'Profile could not be saved.';
    } finally {
      if (current()) cancel.disabled = save.disabled = false;
    }
  };
  dialog.showModal();
}

function attemptPercentage(row) {
  const value = row.percentage;
  return value == null || String(value).trim() === '' || !Number.isFinite(Number(value))
    ? null
    : Number(value);
}

function fillReportFilter(select, labels, selected) {
  for (const [id, label] of [...labels].sort((a, b) => a[1].localeCompare(b[1]))) {
    select.add(new Option(label, id));
  }
  if (selected) select.value = String(selected);
}

async function loadPerformance(current, options) {
  const [profiles, attempts] = await Promise.all([
    readStudents(current).catch(() => null),
    readRows(
      () =>
        sb
          .from('attempts')
          .select('id,student_id,exam_id,score,total_marks,percentage,created_at,exams(title)', {
            count: 'exact',
          })
          .order('created_at', { ascending: false })
          .order('id'),
      current,
    ),
  ]);
  if (!current()) return;
  const student = $('reportStudent'),
    exam = $('reportExam'),
    order = $('reportOrder');
  const names = new Map(
    (profiles || []).map((p) => [
      String(p.id),
      [p.full_name, p.email].filter(Boolean).join(' · ') || String(p.id),
    ]),
  );
  const titles = new Map();
  for (const row of attempts) {
    const id = String(row.student_id);
    if (!names.has(id)) names.set(id, 'Student ' + id);
    titles.set(String(row.exam_id), row.exams?.title || 'Exam ' + row.exam_id);
  }
  if (options.studentId && !names.has(String(options.studentId)))
    names.set(String(options.studentId), 'Student ' + options.studentId);
  if (options.examId && !titles.has(String(options.examId)))
    titles.set(String(options.examId), 'Exam ' + options.examId);
  fillReportFilter(student, names, options.studentId);
  fillReportFilter(exam, titles, options.examId);

  function render() {
    const rows = attempts.filter(
      (r) =>
        (!student.value || String(r.student_id) === student.value) &&
        (!exam.value || String(r.exam_id) === exam.value),
    );
    if (order.value === 'oldest') rows.reverse();
    if (order.value === 'high' || order.value === 'low') {
      rows.sort((a, b) => {
        const x = attemptPercentage(a),
          y = attemptPercentage(b);
        if (x === null || y === null) return Number(x === null) - Number(y === null);
        return order.value === 'high' ? y - x : x - y;
      });
    }
    const scores = rows.map(attemptPercentage).filter((n) => n !== null);
    const average = scores.length
      ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) + '%'
      : '—';
    const best = scores.length ? scores.reduce((a, b) => Math.max(a, b)) + '%' : '—';
    const summary = [
      `Attempts ${rows.length}`,
      `Students ${new Set(rows.map((r) => r.student_id)).size}`,
      `Average ${average}`,
      `Best ${best}`,
    ];
    $('performanceSummary').replaceChildren(
      ...summary.map((label) => safeText('span', 'resultPill', label)),
    );
    $('performanceStatus').textContent =
      (profiles ? '' : 'Student names unavailable. ') +
      (rows.length
        ? `Average and best use the ${scores.length} recorded percentages across matching attempts.`
        : 'No matching attempts visible.');
    renderPages('performance', rows, (row) => {
      const date = row.created_at
        ? new Date(row.created_at).toLocaleString('en-IN')
        : 'Date unavailable';
      const item = reportRow(
        names.get(String(row.student_id)),
        titles.get(String(row.exam_id)) + ' · ' + date,
      );
      const pct = attemptPercentage(row);
      item.append(
        safeText('strong', '', `${row.score ?? '—'} / ${row.total_marks ?? '—'}`),
        safeText('span', 'resultPill', pct === null ? '—' : pct + '%'),
      );
      return item;
    });
  }
  student.oninput = exam.oninput = order.oninput = render;
  render();
}
