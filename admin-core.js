'use strict';

// Shared by admin.html and analytics.html. Hiding the page is only a convenience:
// Supabase permissions decide what an account can read or change.
let adminMode = false;
function allowPage() { return adminMode; }
function loadPage(id, options) { loadAdminReport(id, options); }
function onStart(connected) {
  if (!connected) $('adminGate').textContent = 'Study services are offline. Administration is unavailable.';
}
function lockAdmin(message) {
  clearSession();
  $('main').hidden = true;
  $('adminGate').hidden = false;
  $('adminGate').textContent = message;
}
async function onSession(u, request) {
  if (!u) {
    lockAdmin('Please log in as an administrator.');
    location.replace('index.html#account');
    return;
  }
  try {
    const {data, error} = await sb.from('profiles').select('role').eq('id', u.id).maybeSingle();
    if (request !== sessionRequest) return;
    if (error) throw error;
    if (data?.role !== 'admin') {
      lockAdmin('Administrator access only.');
      location.replace('index.html');
      return;
    }
  } catch (e) {
    if (request !== sessionRequest) return;
    // A brief network failure must not discard unsaved work. Supabase still checks every read and write.
    if (adminMode) return;
    lockAdmin('Administrator access could not be checked: ' + (e.message || 'database access error') + ' ');
    appendAction($('adminGate'), 'Try again', updateSession);
    return;
  }
  if (adminMode) return;
  adminMode = true;
  $('adminGate').hidden = true;
  $('main').hidden = false;
  if (typeof startExamAdmin === 'function') startExamAdmin();
  showPage(document.querySelector('.page.active').id, {}, false);
}
// Recheck access if the browser restores this page from its back/forward cache.
window.addEventListener('pageshow', (e) => { if (e.persisted) updateSession(); });
function clearSession() {
  adminMode = false;
  reportVersion++;
  clearReports();
  if (typeof clearExamAdmin === 'function') clearExamAdmin();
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
  const controls = Array.from(panel.querySelectorAll('button,select,input,textarea')).filter(el => !el.disabled);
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
// Blocked updates and deletes return no rows instead of an error, so check what changed.
function adminRequireChanged(data, action) {
  if (!data?.length) throw new Error(`The database did not ${action}. This account may not have permission.`);
}

// Each navigation invalidates pending reads, including responses from a previous account.
let reportVersion = 0;
async function loadAdminReport(page, options = {}) {
  reportVersion++;
  clearReports();
  if (!adminMode || !Object.hasOwn(reportLoaders, page)) return;
  const version = reportVersion;
  const current = () => adminMode && version === reportVersion;
  const status = $(page + 'Status');
  status.textContent = 'Loading records…';
  try {
    const user = await adminRequire();
    if (!current() || user.id !== currentUserId) return;
    await reportLoaders[page](current, options);
  } catch (error) {
    if (current()) status.textContent = error.message || 'Unable to load records. Try refreshing.';
  }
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

