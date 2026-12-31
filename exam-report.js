// Builds the whole report DOM from {test, profile:{name,login,mobile,course,track,address}, date, questions:[{n,q,opts:{A..D},key,expl,mine,marks}], history:[{label,pct}]}
(function (g) {
  const L = ['A', 'B', 'C', 'D'], esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const status = (q) => (!q.mine ? 'skip' : q.mine === q.key ? 'right' : 'wrong');
  const STAT = { right: '\u2713 Correct', wrong: '\u2715 Wrong', skip: '\u2013 Not answered' };
  function analyse(d) {
    const res = d.questions.map(status), n = res.length, c = (k) => res.filter((r) => r === k).length;
    const marks = (k) => d.questions.reduce((s, q, i) => s + (res[i] === k ? q.marks || 1 : 0), 0);
    const picked = {}, key = {}; L.forEach((l) => { picked[l] = 0; key[l] = 0; });
    d.questions.forEach((q) => { if (q.mine) picked[q.mine]++; key[q.key]++; });
    const size = Math.ceil(n / 3), acc = [0, 1, 2].map((p) => { const s = res.slice(p * size, (p + 1) * size); return { from: p * size + 1, to: p * size + s.length, ok: s.filter((r) => r === 'right').length, n: s.length }; }).filter((a) => a.n);
    return { res, n, right: c('right'), wrong: c('wrong'), skip: c('skip'), gained: marks('right'), lostWrong: marks('wrong'), lostSkip: marks('skip'), picked, key, acc };
  }
  function takeaways(d, a) {
    const t = [], weak = a.acc.slice().sort((x, y) => x.ok / x.n - y.ok / y.n)[0];
    if (a.wrong + a.skip === 0) t.push('You answered every question correctly.');
    else if (weak && weak.ok / weak.n < a.right / a.n) t.push(`Most marks were lost in Q${weak.from}\u2013${weak.to} (${weak.ok} of ${weak.n} correct).`);
    const top = L.slice().sort((x, y) => a.picked[y] - a.picked[x])[0];
    if (a.picked[top] / Math.max(1, a.n - a.skip) >= 0.4 && a.picked[top] - a.key[top] >= 3) t.push(`You chose option ${top} ${a.picked[top]} times; the answer key uses it ${a.key[top]} times. Check each option before settling on one.`);
    if (a.skip) t.push(`Not answered: Q${d.questions.filter((q) => !q.mine).map((q) => q.n).join(', Q')}.`);
    const wrongs = d.questions.filter((q) => status(q) === 'wrong').map((q) => q.n);
    if (wrongs.length) t.push(`Revise first: Q${wrongs.join(', Q')} (explained below).`);
    return t;
  }
  const clean = (t) => String(t || '').replace(/(?:\s*RIGHT MARK EXAM(?:\.in|\s+in)?)+\s*(?:in\s+)?rightmarkexam@gmail\.com(?:\s*\|\s*Page\s*\d+)?/gi, ' ').replace(/(?:\s*RIGHT MARK EXAM(?:\.in)?)+\s*$/i, '').replace(/\s*\|\s*Page\s*\d+\s*$/i, '').replace(/\s+/g, ' ').trim();
  function card(q, hide) {
    const s = status(q), long = L.some((l) => (q.opts[l] || '').length > 22), cls = long ? 'c2' : 'c4';
    const opts = L.map((l) => { const mine = q.mine === l, key = q.key === l; const tag = key && mine ? 'Your answer \u2713' : key ? '\u2713 Answer' : mine ? 'Your answer' : '';
      return `<li class="opt${key ? ' key' : ''}${mine ? ' mine' : ''}"><i>${l}</i><span class="t">${esc(q.opts[l])}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</li>`; }).join('');
    const ex = clean(q.expl), showEx = ex && !(hide && s === 'right');
    return `<article class="rq"><div class="qh"><p class="qt"><span class="qn">${q.n}.</span> ${esc(q.q)}</p><span class="st ${s}">${STAT[s]}</span></div><ol class="opts ${cls}">${opts}</ol>${showEx ? `<p class="ex"><b>Why:</b> ${esc(ex)}</p>` : ''}</article>`;
  }
  // Student details come straight from the profile. A username account shows the username, never the placeholder address.
  function who(d) {
    const p = d.profile || {}, cell = (k, v) => `<div><span>${k}</span><b>${esc(v || 'Not provided')}</b></div>`;
    return `<section class="who" aria-label="Student details">${cell('Name', p.name)}${cell(p.loginLabel || 'Username', p.login)}${cell('Mobile number', p.mobile)}${cell('Date taken', d.date)}
      ${cell('Class / course', p.course)}${cell('Preparing for', p.track)}
      <div class="wide"><span>School / college address</span><b>${esc(p.address || 'Not provided')}</b></div></section>`;
  }
  // Same moods and thresholds as the Marky reactions shown after an online test in the app (marky.js).
  const MARKY = [[0, 'sad', 'Tough round. Let\u2019s review one question at a time.'], [21, 'thinking', 'Let\u2019s look at the tricky ones together.'], [41, 'hopeful', 'You\u2019re getting there!'], [61, 'happy', 'Nice work! Keep going.'], [76, 'excited', 'Great work! High five!'], [90, 'amazed', 'Wow, so close to perfect!'], [100, 'perfect', 'Perfect! Every mark counts.']];
  function marky(pct) {
    const m = MARKY.filter((r) => pct >= r[0]).pop();
    return `<figure class="marky"><img src="assets/orbit.svg#${m[1]}" alt="Marky, the RIGHT MARK star" width="124" height="124"><figcaption>${m[2]}</figcaption></figure>`;
  }
  const PAGE_H = 985, GAP = 5; // usable A4 height is 1028 CSS px (272 mm); 4% held back so the estimate never under-counts
  function build(d, hidden) {
    const a = analyse(d), C = g.RMCharts, total = a.gained + a.lostWrong + a.lostSkip, pct = Math.round((a.gained / (total || 1)) * 100);
    const hist = (d.history || []).concat([{ label: 'This test', pct }]), next = takeaways(d, a);
    return `<div class="wm"></div>
    <div class="top"><img src="assets/brand.svg" alt="RIGHT MARK"><span>Online Test Report \u00b7 rightmarkexam.in</span></div>
    <h1>${esc(d.test)}</h1>${who(d)}
    <div class="rowA"><div>${C.donut({ right: a.right, wrong: a.wrong, skip: a.skip }, pct + '%', a.gained + ' of ' + total + ' marks')}</div>
      ${marky(pct)}<div class="tiles"><div class="tile"><b>${a.gained}/${total}</b><span>Score</span></div><div class="tile"><b>${pct}%</b><span>Percentage</span></div><div class="tile"><b>${a.n - a.skip}/${a.n}</b><span>Answered</span></div></div></div>
    <h2>Question by question</h2>${C.questionMap(a.res)}
    <div class="row2"><div><h2>Start, middle and end</h2>${C.positionBars(a.res, 3, 372)}</div><div><h2>Options you chose</h2>${C.optionBias(a.picked, a.key)}</div></div>
    <div class="row2"><div><h2>Your last tests</h2>${hist.length > 1 ? C.trend(hist) : '<p class="meta">Take more tests to see your trend.</p>'}</div><div><h2>What to do next</h2><ul class="take">${next.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div></div>
    <h2 class="rvh">Every question, with the answer and why</h2>${d.questions.map((q) => card(q, hidden.has(q.n))).join('')}`;
  }
  // Estimate the printed page count by laying the report out at A4 width and packing the cards.
  function pagesFor(d, hidden, probe) {
    probe.innerHTML = build(d, hidden);
    const rvh = probe.querySelector('.rvh'), head = Math.ceil(rvh.offsetTop / PAGE_H), cards = [...probe.querySelectorAll('.rq')];
    let pages = 1, y = rvh.offsetHeight + 4;
    for (const c of cards) { const h = c.offsetHeight + GAP; if (y + h > PAGE_H) { pages++; y = h; } else y += h; }
    return head + pages;
  }
  /** Renders the report. Keeps every explanation if it fits maxPages; otherwise hides the longest explanations
   *  of CORRECT answers first (wrong and unanswered questions always keep theirs). */
  g.renderReport = async function (d, o) {
    o = o || {}; const max = o.maxPages || 4;
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const probe = document.createElement('div'); probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:188mm'; document.body.append(probe);
    const order = d.questions.filter((q) => status(q) === 'right' && clean(q.expl)).sort((x, y) => clean(y.expl).length - clean(x.expl).length).map((q) => q.n);
    let k = 0, pages = pagesFor(d, new Set(), probe);
    if (pages > max) { let lo = 0, hi = order.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (pagesFor(d, new Set(order.slice(0, mid)), probe) <= max) hi = mid; else lo = mid + 1; } k = lo; pages = pagesFor(d, new Set(order.slice(0, k)), probe); }
    probe.remove(); const hidden = new Set(order.slice(0, k));
    document.body.innerHTML = build(d, hidden);
    return { estimatedPages: pages, hiddenExplanations: k, correct: order.length, fits: pages <= max };
  };
})(window);
