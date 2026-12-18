# RIGHT MARK • Homepage review

Open this directory in local Codex. Start with HANDOFF.md for the audit, pending work and design constraints. This is an approval checkpoint for the homepage and shared UI. The other screens still follow the production layout.

## Run locally

From the extracted right-mark directory, run

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ in a browser. No package install or build step is needed. Use HTTP so SVG references and fonts load reliably. Site files live in the repository root; QA and reference files remain in their folders.

Both original uploads omit app-config.js. Without it the site opens in a disconnected state. You can explore pages, the subject categories and account modes. Expect a missing config request and, offline, an unavailable Supabase CDN script. No sample scores, demo accounts or replacement keys ship here.

To use the real integration, add the existing app-config.js beside index.html. The page expects window.RIGHT_MARK_CONFIG.url and .anonKey and the Supabase v2 browser library. Never put a service-role key in the browser. The configured app records visits on load and real submissions and administrator actions write to the connected project. Use an authorised test session. No deployment has been made.

## Structure

- index.html contains the shell and page markup.
- system.css defines the palette, typography, controls, focus and motion tokens.
- home.css covers the navigation, homepage, breakpoints and transitions.
- pages.css defines shared secondary-page components and evaluated paper print styles.
- navigation.js handles routing, responsive menus and the subject switcher.
- app.js contains the application logic and Supabase workflows.
- assets contains the brand, line icons and pencil mascot as editable SVGs.
- fonts includes local DM Sans and Manrope files and OFL licences.
- qa contains screenshots, contrast checks and test notes.
- reference contains the unmodified production paste, its recovered JavaScript baseline and the earlier ZIP. These are reference files only.

Run the static checks with Node and Python 3.

```sh
node --check app.js
node --check navigation.js
python3 qa/contrast.py
```
