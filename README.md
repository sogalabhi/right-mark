# RIGHT MARK • Frontend refactor

Open this directory in local Codex. Start with HANDOFF.md for the audit and design constraints. The approved visual direction now applies across the student, admin, account and institute pages.

## Run locally

From the extracted right-mark directory, run

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ in a browser. No package install or build step is needed. Use HTTP so SVG references and fonts load reliably. Site files live in the repository root; QA and reference files remain in their folders.

The original uploads omit app-config.js. The private local config is ignored by Git; without it the site opens in a disconnected state. No sample scores, demo accounts or replacement keys ship here.

To use the real integration, add the existing app-config.js beside index.html. The page expects window.RIGHT_MARK_CONFIG.url and .anonKey and the Supabase v2 browser library. Never put a service-role key in the browser. The configured app records visits on load and real submissions and administrator actions write to the connected project. Use an authorised test session. No deployment has been made.

## Structure

- index.html is the student and public site. Administrators who log in here are sent to admin.html.
- admin.html holds the administration sections. Each has its own address, such as admin.html#students.
- analytics.html shows active students, retention, feature use and examination totals to administrators.
- system.css defines the palette, typography, controls, focus and motion tokens.
- home.css covers the navigation, homepage, breakpoints and transitions.
- pages.css defines shared secondary-page components and evaluated paper print styles.
- navigation.js handles routing and responsive menus on all three pages, and the subject switcher.
- core.js creates the Supabase client and tracks the session on all three pages.
- app.js contains the student workflows and records student activity.
- student-quiz.js handles the question workspace and practice streaks. marky.js selects reactions from assets/orbit.svg. The marky-*.gif files are standalone previews and are never loaded by the site.
- admin-core.js checks the administrator role and holds helpers shared by admin.html and analytics.html.
- admin.js, admin-exams.js and admin-reports.js run admin.html. admin-analytics.js runs analytics.html.
- database/analytics.sql adds the student_activity table and the two functions that analytics needs. Run it once in the Supabase SQL Editor.
- assets contains the brand, line icons and pencil mascot as editable SVGs.
- fonts includes local DM Sans and Manrope files and OFL licences.
- qa contains screenshots, contrast checks and test notes.
- reference contains the unmodified production paste, its recovered JavaScript baseline and the earlier ZIP. These are reference files only.

Run the static checks with Node and Python 3.

```sh
for file in *.js; do node --check "$file"; done
python3 qa/contrast.py
```
