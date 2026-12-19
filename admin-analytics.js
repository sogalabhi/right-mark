'use strict';

// Totals come from admin_analytics() in database/analytics.sql, which rejects anyone who is not an administrator.
const reportLoaders = { analytics: loadAnalytics };
function clearReports() {
  $('analyticsRange').onchange = null;
  $('analyticsStatus').textContent = '';
  for (const id of ['analyticsNow', 'analyticsPeriod', 'analyticsInactive']) $(id).replaceChildren();
}

async function loadAnalytics(current) {
  const range = $('analyticsRange'), status = $('analyticsStatus'), period = $('analyticsPeriod');
  let request = 0;
  async function refresh() {
    const id = ++request;
    status.textContent = 'Loading analytics…';
    period.classList.add('isLoading');
    const { data, error } = await sb.rpc('admin_analytics', { p_days: Number(range.value) });
    if (!current() || id !== request) return;
    period.classList.remove('isLoading');
    if (error || !data) {
      for (const host of ['analyticsNow', 'analyticsPeriod', 'analyticsInactive']) $(host).replaceChildren();
      throw error?.code === 'PGRST202'
        ? new Error('Analytics is not set up yet. Run database/analytics.sql in Supabase first.')
        : new Error(error?.message || 'Analytics could not be loaded. Try refreshing.');
    }
    status.textContent = data.tracking_since
      ? `Student activity has been recorded since ${analyticsDate(data.tracking_since, true)}. Days use Indian time, and administrators are not counted.`
      : 'No activity recorded yet. Active student numbers begin when a student next opens the site.';
    renderAnalyticsNow(data);
    renderAnalyticsPeriod(data);
    renderAnalyticsInactive(data);
  }
  range.onchange = () => refresh().catch((e) => { if (current()) status.textContent = e.message; });
  await refresh();
}
$('refreshAnalytics').onclick = () => loadAdminReport('analytics');

function analyticsDate(day, year = false) {
  return new Date(day + 'T00:00:00Z').toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', timeZone: 'UTC', ...(year && { year: 'numeric' }),
  });
}
function analyticsNumber(value, suffix = '') {
  return value == null ? '—' : Number(value).toLocaleString('en-IN') + suffix;
}
function analyticsStats(items) {
  const grid = document.createElement('div');
  grid.className = 'dashboardStats';
  for (const [value, label] of items) {
    const stat = document.createElement('div');
    stat.className = 'stat';
    stat.append(safeText('span', 'statValue', value), safeText('span', 'statLabel', label));
    grid.append(stat);
  }
  return grid;
}

function renderAnalyticsNow(data) {
  const tracked = (value, suffix) => analyticsNumber(data.tracking_since ? value : null, suffix);
  $('analyticsNow').replaceChildren(
    analyticsStats([
      [tracked(data.dau), 'Active today (DAU)'],
      [tracked(data.wau), 'Active in 7 days (WAU)'],
      [tracked(data.mau), 'Active in 30 days (MAU)'],
      [tracked(data.stickiness, '%'), 'Stickiness'],
      [analyticsNumber(data.total_students), 'Registered students'],
      [analyticsNumber(data.inactive_count), 'Inactive for over 14 days'],
    ]),
    safeText('p', 'small', 'Each student counts once, however often they visit. Stickiness is the share of monthly active students who visit on an average day.'),
    safeText('h3', '', 'New students who came back'),
    analyticsStats((data.retention || []).map(({ day, eligible, returned }) => [
      eligible ? Math.round((returned / eligible) * 100) + '%' : '—',
      `After ${day} day${day === 1 ? '' : 's'} or more · ` + (eligible ? `${returned} of ${eligible}` : 'not enough data yet'),
    ])),
  );
}

function renderAnalyticsPeriod(data) {
  const days = data.daily || [];
  const host = $('analyticsPeriod');
  const charts = document.createElement('div');
  charts.className = 'analyticsCharts';
  const series = [['active', 'Active students per day'], ['tests', 'Tests taken per day'], ['new_students', 'New students per day']];
  const drawn = series.map(([key, title]) => analyticsChart(title, days.map((d) => ({ day: d.day, value: d[key] })), data.today));
  charts.append(...drawn.map((chart) => chart.element));

  const numbers = document.createElement('details');
  numbers.append(
    safeText('summary', '', 'View daily numbers'),
    analyticsTable(['Date', 'Active', 'Tests', 'New'], [...days].reverse().map((d) => [
      analyticsDate(d.day, true), analyticsNumber(d.active), analyticsNumber(d.tests), analyticsNumber(d.new_students),
    ]), 'Daily numbers'),
  );

  const used = data.features || {};
  const features = [['Opened the site', data.tracking_since ? used.active : null], ['Practice', data.tracking_since ? used.practice : null],
    ['Study materials', data.tracking_since ? used.material : null], ['Online tests', used.tests]];
  const most = Math.max(1, ...features.map(([, value]) => value || 0));
  const bars = document.createElement('div');
  bars.className = 'featureBars';
  for (const [label, value] of features) {
    const row = document.createElement('div'), track = document.createElement('div'), bar = document.createElement('span');
    row.className = 'featureBar';
    track.className = 'featureTrack';
    bar.style.width = `${((value || 0) / most) * 100}%`;
    track.append(bar);
    row.append(safeText('span', '', label), track, safeText('strong', '', analyticsNumber(value)));
    bars.append(row);
  }

  // Unused drafts are not waiting for students, so leave them out.
  const exams = (data.exams || []).filter((e) => e.published || e.attempts);
  host.replaceChildren(
    charts, numbers,
    safeText('h3', '', 'Students using each feature'), bars,
    safeText('p', 'small', 'Online tests use saved attempts, so they can include days before activity recording began.'),
    safeText('h3', '', 'Examinations'),
    exams.length
      ? analyticsTable(['Examination', 'Attempts', 'Students', 'Average'], exams.map((e) => [
          e.title + (e.published ? '' : ' (draft)'), analyticsNumber(e.attempts), analyticsNumber(e.students), analyticsNumber(e.average_percentage, '%'),
        ]), 'Examinations')
      : safeText('p', 'small', 'No published examinations yet.'),
  );
  drawn.forEach((chart) => chart.start());
}

function renderAnalyticsInactive(data) {
  const rows = data.inactive_students || [];
  const part = (id, cls) => {
    const el = document.createElement('div');
    el.id = id;
    el.className = cls;
    return el;
  };
  $('analyticsInactive').replaceChildren(part('inactiveStatus', 'small'), part('inactiveList', 'manageList'), part('inactivePager', 'practiceActions'));
  $('inactiveStatus').textContent = !rows.length ? 'Every student has been active in the last 14 days.'
    : data.inactive_count > rows.length ? `Showing the ${rows.length} most recently active of ${analyticsNumber(data.inactive_count)}.`
    : 'Most recently active first.';
  renderPages('inactive', rows, (s) => reportRow(s.name || 'Unnamed student', s.last_active ? 'Last active ' + analyticsDate(s.last_active, true) : 'No activity recorded'));
}

function analyticsTable(headings, rows, label) {
  const scroll = document.createElement('div'), table = document.createElement('table');
  scroll.className = 'tableScroll';
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', label);
  const head = table.createTHead().insertRow();
  for (const text of headings) {
    const cell = safeText('th', '', text);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach((value, i) => {
      const cell = safeText(i ? 'td' : 'th', '', value);
      if (!i) cell.scope = 'row';
      row.append(cell);
    });
  }
  scroll.append(table);
  return scroll;
}

// A single-series daily line. Missing values are gaps, not zeroes.
function analyticsChart(title, points, today) {
  const element = document.createElement('div'), plot = document.createElement('div'), tip = document.createElement('div');
  element.className = 'analyticsChart';
  plot.className = 'chartPlot';
  plot.tabIndex = 0;
  plot.setAttribute('role', 'group');
  tip.className = 'chartTip';
  tip.setAttribute('role', 'status');
  tip.hidden = true;
  const known = points.filter((p) => p.value != null);
  const total = known.reduce((n, p) => n + p.value, 0);
  const peak = known.reduce((a, b) => (b.value > (a?.value ?? -1) ? b : a), null);
  plot.setAttribute('aria-label', `${title}. ` + (total ? `Highest ${peak.value} on ${analyticsDate(peak.day)}. ` : 'Nothing recorded in this period. ') + 'Use the left and right arrow keys to read each day.');
  element.append(safeText('h3', '', title), plot);

  const height = 190, left = 38, right = 14, top = 14, bottom = 28;
  const highest = Math.max(1, ...known.map((p) => p.value));
  const power = 10 ** Math.floor(Math.log10(highest));
  const step = Math.max(1, [0.2, 0.5, 1, 2, 5].map((n) => n * power).find((n) => Number.isInteger(n) && highest / n <= 4) || 1);
  const limit = Math.ceil(highest / step) * step;
  let width = 0, selected = -1, crosshair, marker;
  const x = (i) => left + (points.length > 1 ? (i / (points.length - 1)) * (width - left - right) : 0);
  const y = (value) => top + (1 - value / limit) * (height - top - bottom);
  function svgEl(name, attributes, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    if (text != null) el.textContent = text;
    return el;
  }
  function draw() {
    const svg = svgEl('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    for (let value = 0; value <= limit; value += step) {
      svg.append(svgEl('line', { class: 'chartGrid', x1: left, x2: width - right, y1: y(value), y2: y(value) }),
        svgEl('text', { x: left - 8, y: y(value) + 4, 'text-anchor': 'end' }, value.toLocaleString('en-IN')));
    }
    const last = points.length - 1;
    [[0, 'start'], [Math.round(last / 2), 'middle'], [last, 'end']].forEach(([i, anchor]) => {
      if (points[i]) svg.append(svgEl('text', { x: x(i), y: height - 8, 'text-anchor': anchor }, analyticsDate(points[i].day)));
    });
    const runs = [];
    points.forEach((p, i) => {
      if (p.value == null) return;
      if (!i || points[i - 1].value == null) runs.push([]);
      runs.at(-1).push(i);
    });
    for (const run of runs) {
      const line = run.map((i) => `${x(i)},${y(points[i].value)}`).join(' L');
      svg.append(svgEl('path', { class: 'chartArea', d: `M${line} L${x(run.at(-1))},${y(0)} L${x(run[0])},${y(0)} Z` }), svgEl('path', { class: 'chartLine', d: 'M' + line }));
    }
    crosshair = svgEl('line', { class: 'chartCross', y1: top, y2: height - bottom, visibility: 'hidden' });
    marker = svgEl('circle', { class: 'chartDot', r: 5 });
    svg.append(crosshair, marker);
    plot.replaceChildren(svg, tip);
    select(selected);
  }
  // Without a selection the dot rests on the latest known day.
  function select(index) {
    selected = index;
    const rest = points.findLastIndex((p) => p.value != null);
    const at = index < 0 ? rest : index, point = points[at];
    tip.hidden = index < 0;
    crosshair.setAttribute('visibility', index < 0 ? 'hidden' : 'visible');
    marker.setAttribute('visibility', point?.value == null ? 'hidden' : 'visible');
    if (!point) return;
    crosshair.setAttribute('x1', x(at));
    crosshair.setAttribute('x2', x(at));
    if (point.value != null) {
      marker.setAttribute('cx', x(at));
      marker.setAttribute('cy', y(point.value));
    }
    if (index < 0) return;
    tip.replaceChildren(safeText('strong', '', point.value == null ? 'Not recorded' : analyticsNumber(point.value)),
      safeText('span', '', analyticsDate(point.day) + (point.day === today ? ' · so far' : '')));
    tip.style.left = `${Math.max(0, Math.min(x(at) - tip.offsetWidth / 2, width - tip.offsetWidth))}px`;
  }
  const follow = (e) => {
    const at = (e.clientX - plot.getBoundingClientRect().left - left) / (width - left - right);
    select(Math.max(0, Math.min(points.length - 1, Math.round(at * (points.length - 1)))));
  };
  plot.onpointermove = plot.onpointerdown = (e) => { if (points.length) follow(e); };
  plot.onpointerleave = (e) => { if (e.pointerType === 'mouse') select(-1); };
  plot.onblur = () => select(-1);
  plot.onkeydown = (e) => {
    const last = points.length - 1, at = selected < 0 ? last : selected;
    const next = { ArrowLeft: selected < 0 ? last : at - 1, ArrowRight: selected < 0 ? last : at + 1, Home: 0, End: last, Escape: -1 }[e.key];
    if (next === undefined || last < 0) return;
    e.preventDefault();
    select(e.key === 'Escape' ? -1 : Math.max(0, Math.min(last, next)));
  };
  function start() {
    new ResizeObserver(() => {
      const next = Math.floor(plot.clientWidth);
      if (!next || next === width) return;
      width = next;
      draw();
    }).observe(plot);
  }
  return { element, start };
}
