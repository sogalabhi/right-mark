# RIGHT MARK • Local Codex handoff

## Start here

Work in the extracted right-mark directory. Read README.md and qa/TESTING.md. Run the local server from README.md and compare the homepage with the two screenshots in qa. The working source is in the repository root and has no build step. Keep the original uploads in reference unchanged.

The user approved applying the visual direction across all frontend pages. The root-level site includes the homepage, navigation, shared visual system, account flows, student dashboard, practice, online tests, results, materials, admin and information pages. The user requested simple single-colour icons and modern, smooth motion.

## Hard constraints

- Approved exception, 19 December 2026: the owner approved database/analytics.sql, which adds the student_activity table with the record_activity and admin_analytics functions for analytics. It changes no existing table or policy. The database rules below still apply to everything else.
- Frontend only. Keep vanilla HTML, CSS and JavaScript and all student, institute and admin features.
- The owner has no Supabase admin access. Keep the authentication contract, credentials, app-config.js, database schema, tables, RLS, storage, RPCs and backend workflows unchanged. No new endpoints. Do not ask for privileged credentials.
- No deployment without explicit approval. Never use a production account for automated writes. Keep tests isolated, with fixtures clearly labelled and outside the site root.
- Never invent scores, activity, streaks, rankings or achievements. Only use real, verified fields. Defer unsupported metrics. Security redesign, retake restrictions and changes to answer visibility are out of scope.

## Source and audit

reference/production-paste.md is the original pasted single-line HTML and matches the snapshot in the previous ZIP. Markdown escaped markup, backticks and punctuation. Two // comments lost their terminating line breaks before the practice and online exam declarations, swallowing code through startup. The recovered JS baseline restores both breaks and formats the script. Compare app.js and navigation.js against reference/production-recovered.js when changing a workflow. The older ZIP is visual reference only. Its claimed all-phase completion and colour changes are not verified.

| Destination | Existing production contract | Current state |
| --- | --- | --- |
| Home and navigation | record_site_visit on configured startup, ten page IDs | New shell, real links, account entry, subject chooser, desktop More menu and modal mobile drawer. Static resource topics come from production and are not a live feed. |
| Account | signUp with full_name, mobile_number, school_college_address and class_course metadata, profiles upsert when session exists, signInWithPassword, resetPasswordForEmail, signOut | Semantic form submission, validation, password visibility and PASSWORD_RECOVERY update flow; session callbacks stay non-blocking. |
| Dashboard | profiles by user ID, role-based panels, adminRequire rechecks the role | Redesigned account view and verified attempt summaries; admin panels remain role-gated. |
| Practice | published exams, ordered questions, check_practice_answer(p_question_id,p_selected_option) | Same bank and answer flow, with progress, retry states, explanation and next action. Subject links prioritize title matches and preserve the chosen subject through sign-in. |
| Online tests | published exams and questions, submit_exam(p_exam_id,p_answers), review, identity, attempts and print | Deadline timer, retained selections during in-app navigation, question index, answered count, accessible submit confirmation, and safe post-save review. |
| Results | attempts filtered by student_id with exams(title), score, total_marks, percentage, created_at | Responsive result cards retain every field, per-exam attempt numbers, and explicitly defined average. |
| Materials | study_materials and study-materials bucket, signed URLs, PDF upload, publish toggle and delete | Responsive material cards and management rows; existing file rules and storage actions preserved. |
| Admin | dashboard creates drafts, saves questions and answer_keys and checks completeness before publishing | Responsive shared form styles retain fields, draft rules, published-question lock, publish validation, and material management. |
| About, vision and acknowledgement | original institute text and names | Retained with shared responsive information-page styling. Footer email repaired. |

## Visual direction

Teenage school and competitive-exam students primarily use phones. The homepage uses a cobalt exercise-book grid, yellow pencil, custom star mascot and a slanted checkmark logo. Keep the character in the main illustration. Use single-ink outline SVGs for controls. No emoji icons, glass panels, blobs, purple gradients, stock dashboard cards, decorative counters or busy motion. Keep question and exam screens calm and readable.

Use system.css tokens for colours and states, including dynamically created markup. Core colours are navy #101D42, cobalt #204AE3, yellow #FFDC46 and warm paper #FCFBF7. Four soft tints distinguish quick actions. Local Manrope bold headings and DM Sans text, 4px spacing steps, 44px minimum targets and visible keyboard focus. Preserve contrast results in qa/contrast.txt. Recheck new combinations.

Use short transform and opacity transitions. Press at 0.97 for 100ms, fast hover and arrow movement, 250ms category glide, quicker drawer exit, compact page entry. Use CSS or Web Animations, avoid autoplay loops and respect prefers-reduced-motion. Do not import a library just to add motion. The user's long animation list is inspiration where relevant. Do not add unrelated search, sliders or widgets.

## Implemented frontend work

Authentication now supports semantic submission, password visibility and recovery updates. Practice has progress, retry states, subject context through sign-in and stale-load guards. Online tests use a wall-clock deadline, preserve answers during in-app navigation, show question navigation and answered count, and separate a confirmed save from optional review work. Results and dashboard summaries use verified attempt fields only. Materials, admin and institute pages use shared responsive components.

See qa/TESTING.md for executed checks and remaining manual verification. Live production writes and deployment remain unauthorised.
