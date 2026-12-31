// Report charts as plain SVG strings. Built to survive a black-and-white laser print:
// every category has its own PATTERN + SHAPE + printed NUMBER, so colour is only a bonus.
// Correct = solid fill, wrong = diagonal hatch, not answered = dots. Strokes >= 1.5px, text >= 12px (9pt).
(function (g) {
  const INK = '#101d42', GOOD = '#12603e', BAD = '#a22035', MUTE = '#3b4863', LINE = '#707c94';
  const F = 'font-family="DM Sans,system-ui,sans-serif"', H = 'font-family="Manrope,DM Sans,sans-serif" font-weight="700"';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
  let uid = 0;
  const defs = (id) => `<defs>
    <pattern id="${id}h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff"/><rect width="3.2" height="7" fill="${BAD}"/></pattern>
    <pattern id="${id}d" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#fff"/><circle cx="3.5" cy="3.5" r="1.5" fill="${MUTE}"/></pattern></defs>`;
  const fills = (id) => ({ right: GOOD, wrong: `url(#${id}h)`, skip: `url(#${id}d)` });
  const svg = (w, h, inner, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(title)}">${inner}</svg>`;
  const names = { right: 'Correct', wrong: 'Wrong', skip: 'Not answered' };

  function arc(cx, cy, R, r, a0, a1) {
    const p = (a, rad) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
    const big = a1 - a0 > Math.PI ? 1 : 0, [x0, y0] = p(a0, R), [x1, y1] = p(a1, R), [x2, y2] = p(a1, r), [x3, y3] = p(a0, r);
    return `M${x0},${y0} A${R},${R} 0 ${big} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${big} 0 ${x3},${y3} Z`;
  }
  /** Ring with a legend. counts = {right, wrong, skip}. */
  function donut(counts, centre, sub) {
    const id = 'dn' + uid++, f = fills(id), total = counts.right + counts.wrong + counts.skip || 1;
    let a = -Math.PI / 2, out = defs(id);
    for (const k of ['right', 'wrong', 'skip']) {
      const n = counts[k]; if (!n) continue;
      const span = (n / total) * Math.PI * 2 - (n === total ? 0.0001 : 0);
      out += `<path d="${arc(100, 100, 92, 58, a, a + span)}" fill="${f[k]}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
      a += span;
    }
    out += `<text x="100" y="104" text-anchor="middle" ${H} font-size="32" fill="${INK}">${esc(centre)}</text><text x="100" y="124" text-anchor="middle" ${F} font-size="13" fill="${MUTE}">${esc(sub)}</text>`;
    ['right', 'wrong', 'skip'].forEach((k, i) => {
      const y = 46 + i * 48;
      out += `<rect x="222" y="${y}" width="28" height="28" rx="5" fill="${f[k]}" stroke="${INK}" stroke-width="2"/>
        <text x="262" y="${y + 13}" ${H} font-size="15" fill="${INK}">${counts[k]} ${names[k]}</text>
        <text x="262" y="${y + 30}" ${F} font-size="13" fill="${MUTE}">${pct(counts[k], total)}% of questions</text>`;
    });
    return svg(440, 200, out, `Result split: ${counts.right} correct, ${counts.wrong} wrong, ${counts.skip} not answered`);
  }
  /** One tile per question, numbered underneath. results = ['right'|'wrong'|'skip', ...] */
  function questionMap(results) {
    const id = 'qm' + uid++, f = fills(id), n = results.length, cols = Math.min(10, n), cell = 50, gap = 14, rows = Math.ceil(n / cols);
    const W = cols * (cell + gap) - gap + 4, Hh = rows * (cell + 30) + 4;
    let out = defs(id);
    results.forEach((r, i) => {
      const x = 2 + (i % cols) * (cell + gap), y = 2 + Math.floor(i / cols) * (cell + 30), cx = x + cell / 2, cy = y + cell / 2;
      out += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="9" fill="${f[r]}" stroke="${INK}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="14" fill="#fff" stroke="${INK}" stroke-width="2"/>`;
      out += r === 'right' ? `<path d="M${cx - 6},${cy} l4.5,5 l8,-10" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`
        : r === 'wrong' ? `<path d="M${cx - 6},${cy - 6} l12,12 M${cx + 6},${cy - 6} l-12,12" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`
        : `<path d="M${cx - 6},${cy} h12" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`;
      out += `<text x="${cx}" y="${y + cell + 18}" text-anchor="middle" ${H} font-size="14" fill="${INK}">${i + 1}</text>`;
    });
    return svg(W, Hh, out, 'Question by question: ' + results.map((r, i) => `${i + 1} ${names[r]}`).join(', '));
  }
  /** One bar of marks split into gained / lost on wrong / not answered. */
  function marksBar(m) {
    const id = 'mb' + uid++, f = fills(id), total = m.gained + m.wrong + m.skip || 1, W = 640, X0 = 2;
    let out = defs(id), x = X0;
    for (const [k, v] of [['right', m.gained], ['wrong', m.wrong], ['skip', m.skip]]) {
      if (!v) continue; const w = (v / total) * (W - 4);
      out += `<rect x="${x}" y="4" width="${w}" height="34" fill="${f[k]}" stroke="${INK}" stroke-width="2"/>`; x += w;
    }
    [['right', 'Marks gained', m.gained], ['wrong', 'Marks lost on wrong answers', m.wrong], ['skip', 'Marks not attempted', m.skip]].forEach(([k, t, v], i) => {
      const lx = 2 + i * 214;
      out += `<rect x="${lx}" y="56" width="20" height="20" rx="4" fill="${f[k]}" stroke="${INK}" stroke-width="2"/><text x="${lx + 28}" y="66" ${H} font-size="14" fill="${INK}">${v} of ${total}</text><text x="${lx + 28}" y="82" ${F} font-size="12.5" fill="${MUTE}">${esc(t)}</text>`;
    });
    return svg(W + 4, 92, out, `Marks: ${m.gained} gained, ${m.wrong} lost, ${m.skip} not attempted, of ${total}`);
  }
  /** Accuracy in equal slices of the paper (start / middle / end). W = native width. */
  function positionBars(results, parts, W) {
    parts = parts || 3; W = W || 380; const n = results.length, size = Math.ceil(n / parts), LX = 66, TW = W - LX - 112, overall = pct(results.filter((r) => r === 'right').length, n);
    let out = '';
    for (let p = 0; p < parts && p * size < n; p++) {
      const s = p * size, e = Math.min(n, s + size), slice = results.slice(s, e), ok = slice.filter((r) => r === 'right').length, y = 6 + p * 40;
      out += `<text x="0" y="${y + 18}" ${H} font-size="14" fill="${INK}">Q${s + 1}\u2013${e}</text>
        <rect x="${LX}" y="${y}" width="${TW}" height="26" rx="5" fill="#fff" stroke="${INK}" stroke-width="2"/>
        <rect x="${LX}" y="${y}" width="${(ok / slice.length) * TW}" height="26" rx="5" fill="${GOOD}" stroke="${INK}" stroke-width="2"/>
        <text x="${LX + TW + 10}" y="${y + 18}" ${H} font-size="14" fill="${INK}">${ok} of ${slice.length} \u00b7 ${pct(ok, slice.length)}%</text>`;
    }
    const ox = LX + (overall / 100) * TW, hh = parts * 40 + 4;
    out += `<line x1="${ox}" y1="0" x2="${ox}" y2="${hh - 6}" stroke="${INK}" stroke-width="2" stroke-dasharray="5 4"/><text x="${ox}" y="${hh + 10}" text-anchor="middle" ${F} font-size="12.5" fill="${INK}">overall ${overall}%</text>`;
    return svg(W, hh + 16, out, 'Accuracy by part of the paper');
  }
  /** Which option letters the student chose vs. which the answer key uses. */
  function optionBias(picked, key) {
    const L = ['A', 'B', 'C', 'D'], max = Math.max(1, ...L.map((l) => Math.max(picked[l] || 0, key[l] || 0))), H0 = 78, bw = 30, BASE = 118;
    let out = '';
    L.forEach((l, i) => {
      const x = 14 + i * 76, ph = ((picked[l] || 0) / max) * H0, kh = ((key[l] || 0) / max) * H0;
      out += `<rect x="${x}" y="${BASE - ph}" width="${bw}" height="${ph}" fill="${INK}" stroke="${INK}" stroke-width="2"/><text x="${x + bw / 2}" y="${BASE - 6 - ph}" text-anchor="middle" ${H} font-size="14" fill="${INK}">${picked[l] || 0}</text>
        <rect x="${x + bw + 4}" y="${BASE - kh}" width="${bw}" height="${kh}" fill="#fff" stroke="${INK}" stroke-width="2"/><text x="${x + bw + 4 + bw / 2}" y="${BASE - 6 - kh}" text-anchor="middle" ${H} font-size="14" fill="${MUTE}">${key[l] || 0}</text>
        <text x="${x + bw + 2}" y="${BASE + 21}" text-anchor="middle" ${H} font-size="15" fill="${INK}">${l}</text>`;
    });
    out += `<line x1="6" y1="${BASE}" x2="318" y2="${BASE}" stroke="${INK}" stroke-width="2"/><rect x="14" y="${BASE + 33}" width="16" height="14" fill="${INK}" stroke="${INK}" stroke-width="2"/><text x="36" y="${BASE + 45}" ${F} font-size="12.5" fill="${INK}">You chose</text><rect x="130" y="${BASE + 33}" width="16" height="14" fill="#fff" stroke="${INK}" stroke-width="2"/><text x="152" y="${BASE + 45}" ${F} font-size="12.5" fill="${INK}">Answer key</text>`;
    return svg(324, BASE + 54, out, 'Option letters chosen versus answer key');
  }
  /** Percentage over the last tests. points = [{label, pct}] (last one is this test). */
  function trend(points) {
    const W = 324, Hh = 172, L = 34, R = 14, T = 22, B = 44, iw = W - L - R, ih = Hh - T - B;
    const X = (i) => L + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw), Y = (p) => T + ih - (p / 100) * ih;
    let out = '';
    [0, 50, 100].forEach((t) => { out += `<line x1="${L}" y1="${Y(t)}" x2="${W - R}" y2="${Y(t)}" stroke="${LINE}" stroke-width="1.5" stroke-dasharray="${t ? '4 4' : '0'}"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end" ${F} font-size="12" fill="${MUTE}">${t}</text>`; });
    out += `<polyline points="${points.map((p, i) => X(i) + ',' + Y(p.pct)).join(' ')}" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
    points.forEach((p, i) => {
      const last = i === points.length - 1, x = X(i), y = Y(p.pct);
      out += last ? `<circle cx="${x}" cy="${y}" r="9" fill="#fff" stroke="${INK}" stroke-width="2.5"/><rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="${INK}"/>` : `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="${INK}"/>`;
      out += `<text x="${x}" y="${y - 14}" text-anchor="middle" ${H} font-size="14" fill="${INK}">${p.pct}%</text><text x="${last ? x + 10 : x}" y="${Hh - 24}" text-anchor="${last ? 'end' : 'middle'}" ${F} font-size="12" fill="${last ? INK : MUTE}" font-weight="${last ? 700 : 400}">${esc(p.label)}</text>`;
    });
    return svg(W, Hh, out, 'Percentage in recent tests: ' + points.map((p) => `${p.label} ${p.pct}%`).join(', '));
  }
  g.RMCharts = { donut, questionMap, marksBar, positionBars, optionBias, trend };
})(typeof window !== 'undefined' ? window : globalThis);
