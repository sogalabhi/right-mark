# RIGHT MARK • Local Codex handoff

## Start here

Work in the extracted right-mark directory. Read README.md and qa/TESTING.md. Run the local server from README.md and compare the homepage with the two screenshots in qa. The working source is in the repository root and has no build step. Keep the original uploads in reference unchanged.

The user requested a visual approval checkpoint. The homepage, navigation and design system are ready for review. The user has requested simple single-colour icons and modern, smooth motion. Both are incorporated. They have not yet approved carrying the design to other screens. If their next message approves the direction, continue with authentication first, then the practice and exam flows. Otherwise focus on their homepage feedback.

## Hard constraints

- Frontend only. Keep vanilla HTML, CSS and JavaScript and all student, institute and admin features.
- The owner has no Supabase admin access. Keep the authentication contract, credentials, app-config.js, database schema, tables, RLS, storage, RPCs and backend workflows unchanged. No new endpoints. Do not ask for privileged credentials.
- No deployment without explicit approval. Never use a production account for automated writes. Keep tests isolated, with any fixtures clearly labelled and outside dist.
- Never invent scores, activity, streaks, rankings or achievements. Only use real, verified fields. Defer unsupported metrics. Security redesign, retake restrictions and changes to answer visibility are out of scope.

## Source and audit

reference/production-paste.md is the original pasted single-line HTML and matches the snapshot in the previous ZIP. Markdown escaped markup, backticks and punctuation. Two // comments lost their terminating line breaks before the practice and online exam declarations, swallowing code through startup. The recovered JS baseline restores both breaks and formats the script. Compare app.js and navigation.js against reference/production-recovered.js when changing a workflow. The older ZIP is visual reference only. Its claimed all-phase completion and colour changes are not verified.

| Destination | Existing production contract | Current state |
| --- | --- | --- |
| Home and navigation | record_site_visit on configured startup, ten page IDs | New shell, real links, account entry, subject chooser, desktop More menu and modal mobile drawer. Static resource topics come from production and are not a live feed. |
| Account | signUp with full_name, mobile_number, school_college_address and class_course metadata, profiles upsert when session exists, signInWithPassword, resetPasswordForEmail, signOut | Retained forms. Labels and password autocomplete repaired. Session refresh scheduled outside auth callback and late profile responses guarded. |
| Dashboard | profiles by user ID, role-based panels, adminRequire rechecks the role | Original profile layout. Real results remain available through My results. |
| Practice | published exams, ordered questions, check_practice_answer(p_question_id,p_selected_option) | Same bank and answer flow. Subject links prioritise title matches and keep all other banks available. No schema assumptions about subject filtering. |
| Online tests | published exams and questions, submit_exam(p_exam_id,p_answers), review, identity, attempts and print | Original timer, native confirmation, scoring and print flow remain. |
| Results | attempts filtered by student_id with exams(title), score, total_marks, percentage, created_at | Original scrollable table and per-exam numbering. |
| Materials | study_materials and study-materials bucket, signed URLs, PDF upload, publish toggle and delete | Single routing function now loads materials from both nav and shortcuts. |
| Admin | dashboard creates drafts, saves questions and answer_keys and checks completeness before publishing | Keep all original fields and actions, including drafts, disallowing question edits on published exams, and material management. |
| About, vision and acknowledgement | original institute text and names | Retained inside main. Footer email repaired. |

## Visual direction

Teenage school and competitive-exam students primarily use phones. The homepage uses a cobalt exercise-book grid, yellow pencil, custom star mascot and a slanted checkmark logo. Keep the character in the main illustration. Use single-ink outline SVGs for controls. No emoji icons, glass panels, blobs, purple gradients, stock dashboard cards, decorative counters or busy motion. Keep question and exam screens calm and readable.

Use system.css tokens for colours and states, including dynamically created markup. Core colours are navy #101D42, cobalt #204AE3, yellow #FFDC46 and warm paper #FCFBF7. Four soft tints distinguish quick actions. Local Manrope bold headings and DM Sans text, 4px spacing steps, 44px minimum targets and visible keyboard focus. Preserve contrast results in qa/contrast.txt. Recheck new combinations.

Use short transform and opacity transitions. Press at 0.97 for 100ms, fast hover and arrow movement, 250ms category glide, quicker drawer exit, compact page entry. Use CSS or Web Animations, avoid autoplay loops and respect prefers-reduced-motion. Do not import a library just to add motion. The user's long animation list is inspiration where relevant. Do not add unrelated search, sliders or widgets.

## Next work after approval

1. **Authentication.** Convert to semantic forms, keyboard submission, accessible validation, password visibility, loading and actionable offline states. Reset currently only sends email. Handle PASSWORD_RECOVERY and new-password confirmation using the existing client and redirect contract. Verify on the configured origin. Test sign-out, account switching, stale loads, admin visibility, and clearing in-memory student results and active timers. Keep session callbacks non-blocking.
2. **Practice.** Keep subject context through sign-in where possible. Add progress, clear answer selection, readable explanations and a next-question action. Allow users to recover from offline or empty bank lists. Prevent stale responses when quickly changing banks.
3. **Tests.** Replace the callback countdown in startOnlineTimer with a deadline and recompute remaining time on ticks and visibility changes. Ensure returning to a live test keeps its selections and does not restart the timer. Add sticky tabular time, question index, answered count, accessible confirmation and review. Separate successful submit_exam from fallible profile, history, rendering and print work. A successful save followed by a review failure must never ask the user to resubmit. Avoid automatic retries on ambiguous network failures.
4. **Results and dashboard.** Replace the 560px minimum-width table with a readable phone layout while retaining all fields. Verified attempts can support attempt count, best percentage and history. Define any average clearly. Show an honest empty state for no attempts. Skip streaks and achievements.
5. **Materials, admin and information.** Redesign remaining forms and dense lists, preserve file rules and print behaviour, then remove remaining inline layout styles in favour of shared components. Verify narrow screens, file selection, hidden role panels and long labels.
6. **Regression.** Test at 360, 390, 430, 768, 1024 and 1440 CSS pixels in a real browser. Check both category states, keyboard focus, reduced motion, slow loading, failure and empty states. Check Kannada and Hindi rendering, long names and option text. Test with isolated fixtures before authorised live verification. Update the test report and include screenshots.

## Suggested first message to local Codex

> Read HANDOFF.md, README.md and qa/TESTING.md. Run the current homepage locally and inspect the mobile and desktop screenshots. Preserve the production workflows and frontend-only constraints. Keep the simple navy SVG icons and restrained motion. Follow my latest feedback on the homepage before extending the redesign to the remaining screens. Do not deploy.
