'use strict';

// Each navigation invalidates pending reads, including responses from a previous account.
let reportVersion = 0;
function clearAdminReports() {
  reportVersion++;
  $('overviewStats').replaceChildren();
  $('overviewStatus').textContent = '';
}

async function loadAdminReport(page) {
  clearAdminReports();
  if (!adminMode || page !== 'overview') return;
  const version = reportVersion;
  const current = () => adminMode && version === reportVersion;
  const status = $(page + 'Status');
  status.textContent = 'Loading records…';
  try {
    const user = await adminRequire();
    if (!current() || user.id !== currentUserId) return;
    await loadOverview(current);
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
  ['Published materials', 'study_materials', 'is_published', true]
];

async function loadOverview(current) {
  const counts = await Promise.allSettled(metrics.map(async ([, table, field, value]) => {
    let query = sb.from(table).select('id', {count: 'exact', head: true});
    if (field) query = query.eq(field, value);
    const {count, error} = await query;
    if (error || count == null) throw error || new Error('Count unavailable');
    return count;
  }));
  if (!current()) return;
  counts.forEach(({status, value}, index) => {
    const stat = document.createElement('div');
    stat.className = 'stat';
    stat.append(safeText('span', 'statValue', status === 'fulfilled' ? value.toLocaleString('en-IN') : '—'),
      safeText('span', 'statLabel', metrics[index][0]));
    $('overviewStats').append(stat);
  });
  $('overviewStatus').textContent = 'Counts include only records visible to your account.' +
    (counts.some(c => c.status === 'rejected') ? ' A dash means the count is unavailable.' : '');
}

$('refreshOverview').onclick = () => loadAdminReport('overview');
