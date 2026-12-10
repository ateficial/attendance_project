# Smart Attendance frontend redesign

## Direction for November 2026

Give Smart Attendance the feel of a well-designed campus timetable and attendance ledger. The timetable, roster, status and timestamp should explain where the user is and what they can do next. A student should find their latest attendance on a phone, teaching staff should be able to review a roster while running a class, and an administrator should be able to see exactly what will change before publishing a timetable.

The November 2026 benchmark is task-oriented product design. IBM Carbon's November 18 release is a dated reference for page headers, search and focused editing surfaces. Its data table guidance informs the roster toolbar and row actions. Fluent 2 informs the labeled navigation and contextual side panels. USWDS informs the choice between a stacked list and a scrollable comparison table on small screens. The campus visual identity will be original. [Carbon November release](https://github.com/carbon-design-system/carbon/releases/tag/v11.121.0) · [Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) · [Fluent 2 navigation](https://fluent2.microsoft.design/components/web/react/core/nav/usage) · [USWDS tables](https://designsystem.digital.gov/components/table/)

## Current baseline

| Finding | Redesign decision |
| --- | --- |
| The portal has a shared role shell, existing CSS tokens, four accent palettes, a translucent top bar and gradient surfaces. | Rework the shell and existing tokens into one campus identity. Use the role label and role-specific destinations to orient users. |
| The Professor and TA attendance pages repeat session selection, roster rendering, corrections and export logic. | Share the attendance layout and components, with explicit role and session capabilities supplied by the existing workflows. Use this screen to prove the design before migrating the remaining pages. |
| In the desktop Professor demo, the course and session selectors clip identifying text. Four large metric cards also compete with the roster for space. | Keep the full course and session in view with wrapping or a dedicated context line. Use a compact totals strip above the roster and clarify the labels for check-in times and other recorded timestamps. |
| The app sets document language and direction globally. Some sort labels, shell labels, errors and toasts still use literal English, and the shared tabs use physical left offsets. | Treat English and Arabic as paired layouts. Translate shared and route-level copy together and replace physical offsets with logical layout. |
| At 390 px after switching to Arabic, the Student History sidebar remained partly over the page while closed, and the history heading and filters still appeared in English. | Fix drawer placement, off-canvas behavior and focus on both edges. Test language switching inside a signed-in route and verify every visible control and label after the switch. |
| The public entry point loads external fonts and an icon font, and the route tree imports pages eagerly. | Establish a production bundle baseline. Localize font and icon assets with licenses, and split chart, export and route code where the measurement shows a benefit. |
| Attendance uses timed refresh and can detect an unavailable connection. | Show last successful refresh, reconnecting and stale states. Keep focus, selected rows and any correction reason stable on refresh. |
| Timetable already handles CSV, drafting, conflict checks and publishing. | Expose those stages clearly with a conflict summary, explicit save feedback and a publication review. |

### Visual system

| Element | Direction |
| --- | --- |
| Color | Ink `#152823`, warm paper `#F6F4ED`, white surfaces and deep green `#116149` for primary actions. Use softer tints for selection and strong text for meaning. Validate exact combinations before adopting them. |
| Type | Prototype Bricolage Grotesque for English display, DM Sans for Latin UI, and IBM Plex Sans Arabic for Arabic UI. Compare Arabic and English weight, line height and scan speed at equal perceived size. Use tabular figures for dates, counts and times, with the existing PDF fonts reviewed separately. |
| Composition | Use larger page titles, one clear primary action and compact metadata. Frame schedules with a period column and thin rules. Put explanatory text where decisions happen. Use cards for genuinely distinct summaries and borders to organize large work surfaces. |
| Status | Present, Late, Absent, Excused and Unmarked get distinct labels, icons and tested semantic colors. Keep lifecycle badges such as Draft, Open and Closed visually distinct from attendance outcomes. |
| Scale | Build on the existing 4 px spacing scale. Aim for 44 px touch controls where practical, comfortable body text and a compact desktop table density that can still be read and operated by keyboard. |
| Motion | Use short transitions for opening menus and confirming interactions. Honor reduced motion and avoid moving a roster row solely because fresh data arrived. |
| Appearance | Design Light, Dark and System as semantic theme variants. Finish the light desktop, mobile and Arabic layout in the pilot, then apply both themes across role pages before release. |

### Layout and interaction rules

- Wide screens use a persistent, labeled sidebar with a visible current destination and role. Compact screens use a labeled menu trigger and focus-managed overlay, with a full-width work area. Keep high-value navigation available within one opening of the menu.
- Use a shared page header for title, course or term context, and the primary action. Use quiet, labeled help, profile and language controls. Put page search, filters and actions alongside the data they affect. Surface notifications only where there is real content to show.
- Use tables for side-by-side comparison and mobile lists for browsing personal records. On narrow screens, the roster emphasizes name, status and time, with secondary details available from the row. Timetables offer a day agenda. Wide data that requires two-dimensional comparison scrolls within a labeled region whose controls stay reachable.
- Use a side panel for contextual detail or short edits. Use a confirmation dialog for publishing, destructive changes and bulk attendance actions that already exist. Announce changes and errors inline, return focus to the trigger and preserve input on recoverable failure. [Fluent 2 drawers](https://fluent2.microsoft.design/components/web/react/core/drawer/usage)
- Use logical CSS properties, set document `lang` and `dir`, and isolate mixed-direction course codes, email addresses, room labels and timestamps where needed. Verify date ranges and CSV/PDF/Excel output in English and Arabic. Display class times using the existing Cairo schedule rules. [W3C right-to-left guidance](https://www.w3.org/International/questions/qa-html-dir.en.html)

## Full screen inventory

The public sign-in and two password-reset routes share one visual language. The four signed-in portals have 22 route views, including their home pages. Every route gets a layout review, a state review and a regression check.

| Area | Existing routes and planned changes |
| --- | --- |
| Public | **Sign in** gets a single focused form and a clear role selector while keeping password-manager compatibility. **Forgot password** and **reset password** use the same form layout and cover submitted, invalid and expired-link states. Protected-route loading, connection recovery and fallback redirects receive consistent presentation. |
| Professor | **Overview** prioritizes today's session and any roster needing review. **Courses** shows assigned courses with their next class. **Attendance** uses the shared roster workspace with correction and export. **Analytics** leads with a readable summary and provides a data equivalent for each chart. **Schedule** offers a weekly grid and phone agenda. **Settings** uses grouped account and preference sections. |
| Teaching assistant | **Overview** leads with upcoming assigned sections. **Subjects** shows the assigned sections and quick links. **Attendance** reuses the roster workspace with the TA's current permissions. **Reports** uses standard filters, results and exports. **Profile** uses the same account and preference patterns. |
| Student | **Overview** brings the latest attendance and warnings to the top. **Courses** explains each course's summary and links to its records. **History** uses a phone-first list and a comparison table on wider screens, with course, date and status filters. **Warnings** explains the triggering rule and current status. **Profile** keeps account and preference controls together. |
| Administrator | **Overview** surfaces published timetable and operational exceptions the backend already exposes. **Rooms** uses a searchable list with clear device state and actions. **Users** uses role filters, accessible forms and explicit confirmations. **Schedule** brings version, filters, import, conflict review, save and publish into one workflow, with keyboard-operable editing. **Reports** uses consistent filters, row counts and exports. **Settings** groups administrative preferences and gives sensitive actions their own explicit confirmation. |

## Implementation in four phases

### Phase 1 — Baseline and design decisions · 3–5 working days

1. Walk through sign-in and reset, today's class, roster correction, report export, student history and draft-to-publish using the synthetic dataset. Record what is currently available to each role and what the server returns on failure. Capture desktop, tablet and phone baselines in both languages, with representative empty and offline cases.
2. Record the existing Vite production asset sizes. Define route states, component variants, bilingual terminology and the content hierarchy. Measure completion time and mistakes on a few representative tasks using the same demo data.
3. Produce low-fidelity flows and high-fidelity designs for sign-in, staff attendance, student history and the administrator timetable. Review mobile and Arabic variants together. Include first-use, loading, empty, stale, validation and permission states.

**Phase complete when** every existing route maps to a design pattern, the key flows are documented, and the roster and timetable prototypes can be walked through in English and Arabic.

### Phase 2 — Design system and attendance pilot · 4–6 working days

1. Update tokens and shared styles under `frontend/src/styles`. Rebuild `components/ui` where visual or interaction behavior requires it. Prioritize buttons, input labels and errors, selects, tabs, dialogs, status labels, banners, tables and lists. Document keyboard behavior and state examples alongside the primitives.
2. Evolve `RoleLayoutShell.jsx` and the existing role layouts. Establish page headers, navigation, account and language controls, sizing and responsive content. Apply the authentication styles to sign-in and reset.
3. Migrate Professor and TA attendance to the shared workspace. Keep the selected course and session in predictable locations. Make draft or scheduled, open, stale and closed states clear where returned by the current API. Test search, manual correction with required reason, existing bulk actions, refresh, and PDF/Excel exports using synthetic data.

**Phase complete when** both staff roles can use the same visual workflow with their own authorized actions, the closed-session totals and exported rows match the baseline fixture, and the pilot works with a keyboard and at phone width in both directions. A closed navigation drawer must leave the page and its tab order clear.

### Phase 3 — Migrate the remaining routes · 5–7 working days

1. Build the student pages using the phone-first history pattern. Link warning and course summaries to the appropriate history view, with the current role's data scope and attendance calculations.
2. Rebuild admin timetable editing and publication, then migrate Rooms, Users, Reports, Overview and Settings. Keep server-validated conflict handling, CSV preview, draft versions and explicit publish feedback. Provide a form-based editing path for any drag interaction added to the planner.
3. Finish Professor and TA course, report, timetable, profile and settings pages. Give charts legible legends and text summaries. Consolidate translated errors and locale formatting. Move expensive route- or task-specific code out of the initial bundle where feasible.

**Phase complete when** every route in the inventory uses the new shell and components, every current workflow still passes on the demo data, and both themes and directions have route-level coverage.

### Phase 4 — Validate, release and refresh the demo · 3–4 working days

1. Add browser regression coverage around the four roles and reuse the existing release and backend checks. Cover deep links, session expiry, draft conflicts, Arabic and English exports, errors during mutations and stale data. Verify the same fixture shows identical totals and published timetable versions before and after the redesign.
2. Run accessibility automation and manual keyboard and screen-reader checks. Inspect phones, tablets and desktops, including Arabic, Dark and reduced motion. Test Chromium, Firefox and WebKit and do a phone spot check where devices are available. Use representative class roster size and a throttled connection for performance checks.
3. Rehearse the four-role synthetic demo. Update the existing college presentation guide with new screenshots and navigation. Prepare the frontend build for the existing release procedure. Record the previous frontend build and rehearse restoring it in the preview or staging environment.

**Phase complete when** the release gates below pass, the faculty demo can be repeated from its fixture, and the updated guide follows the shipped flow.

The estimate is 15–22 working days for one implementer using the current data contracts. Refine the estimate after Phase 1 confirms the size of translation work and the browser baseline.

## Release gates

| Area | Acceptance criteria |
| --- | --- |
| Role boundaries and data | Each role signs in and opens its pages. Direct URLs preserve route protection and existing deep links. Student records, staff assignments, allowed edits, report totals and exports agree with the current API and fixture. |
| Classroom work | An authorized user finds a roster, handles a stale refresh, records a reasoned correction and downloads the expected report. A timetable draft with a conflict has an actionable error and a clean draft can be published. Server failures preserve the user's inputs where retry is possible. |
| Accessibility | Target WCAG 2.2 AA. Verify visible and unobscured focus, keyboard-only flows, form labels, contrast, announcements, zoom/reflow and screen-reader interactions. Address serious automated findings and manual blockers before a release candidate. [WCAG 2.2](https://www.w3.org/TR/2024/REC-WCAG22-20241212/) |
| Responsive and localized | Verify at 320, 390, 768 and 1440 CSS pixels and at 200% and 400% zoom as applicable. Confirm that controls stay reachable, long Arabic names and translated strings wrap, and scrolling is contained to appropriate data regions. Check Cairo dates, user-supplied names and mixed-script exports. |
| Performance | Compare production assets and lab traces with Phase 1 on the same fixture and throttling. Aim for LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1. Use lab interaction traces before release and judge field targets at the 75th percentile once traffic is sufficient. [Core Web Vitals](https://web.dev/articles/vitals) |
| Usability | Observe representatives of the four roles on a small formative test. A student can find their latest mark, staff can find the right roster and export it, and an admin can identify a conflict and find the publish action. Resolve any repeat blocker and retest the affected task. |
| Handover | A fresh demo run can follow the updated guide in about five minutes. The browser test run, production build and rollback rehearsal have recorded outcomes. |

## Implementation boundaries

Use the existing React, Vite, Tailwind, React Router and PocketBase client layers. Migrate route by route with each role's contract in the test fixture. Use representative fake records in screenshots and demos. Keep API and hardware work outside these frontend phases unless a separately scoped requirement identifies a backend change.

## Phase 1 and 2 implementation notes

### Task flows and prototypes

| Task | Flow | States to reproduce in the demo |
| --- | --- | --- |
| Sign in and recover access | Select the account role → sign in → return to the authorized deep link. For recovery, submit an email → open the reset link → choose a new password. | Invalid credentials, submission in progress, generic reset-request confirmation, invalid or expired link, disconnected session. |
| Review and correct attendance | Select course and dated session → check the full-session totals → filter the roster → choose a student's mark and enter a reason → save. Export from a closed session. | Loading, no assigned sessions, open session with unmarked students, closed session, empty search, stale data, validation failure and failed save. |
| Check a student record | Navigate to History → find the course or month → review the status and date. | English and Arabic, matched row, filtered empty state. |
| Check a timetable version | Select the term → review the grid or day agenda → inspect a conflict → review the draft for publication. | Ready-to-review draft, room conflict, phone agenda, desktop week grid. |

The [student history and timetable prototypes](frontend-redesign-prototypes.html) run from a local HTML file with example records. They support Arabic, filtering, empty results and conflict preview. The redesigned sign-in and staff attendance screens are available in the running local portal.

### UI behavior

- The shared navigation uses a native dialog at compact widths. Enter opens it, Escape closes it, and closing returns focus to the trigger. A closed drawer stays out of the tab order. The desktop sidebar uses labeled links and marks the current page.
- The attendance workspace uses the same components for both staff roles. The route supplies the existing role-specific assignment and session functions. Open and closed sessions keep the existing correction rules, and exports require a closed report.
- The compact totals describe the complete session. The roster heading shows the filtered and total row counts. Bulk actions disclose their full-roster scope before the user confirms. The correction dialog requires a reason, preserves it on a failed save, and returns focus after dismissal. Refresh can keep the previous roster available while the connection recovers.
- The PDF uses right-aligned Arabic headings and right-to-left column order. Arabic PDF timestamps use Cairo time and a numeric year-month-day format to preserve the reading order of mixed Arabic and numeric text. The English UI and Arabic Excel file use their locale-specific date formats.
- Fonts, icons and the app favicon are bundled with the frontend. The font licenses are stored alongside their assets. The four role route layouts share the visual shell while the remaining page-level redesigns follow in Phase 3.

### Production bundle baseline

| Vite output | Original | Pilot |
| --- | ---: | ---: |
| Initial JavaScript, minified | 1,492.53 kB | 712.32 kB |
| Initial JavaScript, gzip | 457.78 kB | 207.65 kB |
| Stylesheet, gzip | 12.26 kB | 14.66 kB |

The gzip JavaScript entry is about 55% smaller. Chart and route-level splitting remain available in Phase 3. Vite reports a large shared entry and an on-demand Excel chunk. These bundle figures are local build measurements.

One local Chromium timing run measured from clicking Sign In until the target content appeared. The desktop Professor roster took 1,018 ms on the archived build and 387 ms on the pilot build. Mobile Student History took 273 ms and 146 ms respectively. Both builds used the same local synthetic backend, and external font requests were blocked for the comparison. Treat these as lab observations. The participant usability test remains a release check.

### Pilot verification

- Chromium exercised all four roles at 320, 390, 768 and 1440 CSS pixels across the pilot tasks. An Arabic Student History check verified drawer placement, keyboard dismissal, returned focus and translated labels.
- The synthetic Professor and TA sessions both returned two present and one absent. Browser checks covered roster search, correction reason validation, a single-student correction, a bulk action with filters applied, and a refresh failure and recovery. Record statuses were restored after mutation checks.
- English and Arabic Excel downloads each contained three expected rows. The English PDF contained the three students and their marks. The Arabic PDF was rendered and inspected for right-to-left columns and readable timestamps.
- The local reset request, missing link, invalid token and mismatched passwords were exercised. A successful emailed reset requires an SMTP-backed test. Open-session and empty-state browser checks used controlled local responses.
