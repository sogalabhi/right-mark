# Homepage checkpoint • 18 December 2026

## Frontend refactor checkpoint • 18 December 2026

Implemented the approved redesign across authentication, student dashboard, practice, online tests, results, materials, admin, and institute information pages. Existing table, bucket, RPC, auth, and role contracts were preserved in the source review.

Executed after the refactor:

- `node --check app.js` and `node --check navigation.js` passed.
- `python3 qa/contrast.py` passed all 34 configured contrast checks.
- Static HTML parsing found no duplicate IDs or label targets without matching IDs.
- Local HTTP returned 200 for `/` and the ignored `/app-config.js`.
- Source review confirms `app-config.js` remains excluded by `.gitignore`.

The environment has no local Chromium or Playwright installation, so the updated secondary-page layouts and interactions have not been visually exercised in a browser. The six-width measurements below cover the earlier signed-out homepage only. Do not treat them as full-page regression results. Live authentication was observed by the owner in the supplied dashboard screenshot; no automated writes, exam submissions, storage mutations, or admin actions were performed.

## Chrome layout results

The measurements used same-origin frames at the indicated CSS widths after the local fonts loaded. The final captures show the top of the page. They are genuine Chrome screenshots. All measurements are for the signed-out homepage.

| Width | Document scroll width | Hero button heights | Buttons under 44 × 44 | Horizontal overflow in checked elements |
| ---: | ---: | ---: | ---: | ---: |
| 360 | 360 | 48 / 48 | 0 | 0 |
| 390 | 390 | 48 / 48 | 0 | 0 |
| 430 | 430 | 48 / 48 | 0 | 0 |
| 768 | 768 | 48 / 48 | 0 | 0 |
| 1024 | 1024 | 54 / 54 | 0 | 0 |
| 1440 | 1440 | 54 / 54 | 0 | 0 |

Checked visible buttons, hero text wrapper, subject lists and section headings for horizontal overflow. For the development-only frame check, serve the extracted project root on loopback and open /qa/layout.html?390,2300 with the desired width. Run disconnected, as the configured application records a visit each time it loads. Use only dist for normal local use.

## Completed checks

- Inspected mobile, tablet and desktop renders. Fixed outlined button wrapping, illustration placement, word spacing, the logo's skew overhang and the login hit area. Switched the final shortcut art to monochrome SVGs.
- Opened the desktop More menu, switched to competitive exams and selected Indian Polity. Confirmed the practice page reached the disconnected state. Navigated back Home. Opened the phone drawer, checked initial focus and selected Study materials. The drawer closed and its destination appeared.
- Both JavaScript files passed node --check. No duplicate HTML IDs. All 30 static labels have explicit for attributes. The three dynamic ID lookups belong to generated practice feedback, next-question and exam timer elements.
- Compared the sequence of table, bucket and RPC names with the production script. No names changed. This is a source check.
- All 34 colour checks passed the tested WCAG AA thresholds. See contrast.py and contrast.txt. Normal text uses 4.5, large text and control boundaries use 3. The yellow-on-grid combination is intended for large text only. This is not a full accessibility audit.

## Unverified

Neither upload includes app-config.js. No live authentication, recovery links, profile reads, visitor count, submission, scoring, PDF, storage or administrator actions were exercised. No fabricated data was used. Full keyboard, screen reader, reduced-motion emulation, browser history, physical phones, Safari, Firefox, signed-in views and all secondary-page layout regressions remain to be tested. See HANDOFF.md for the timer, recovery, post-save error and results-table issues.
