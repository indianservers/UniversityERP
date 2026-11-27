# Workflow design references — Android v1.6

All ten supplied workflow images are preserved unchanged in `app/src/main/assets/workflow-reference/01.png` through `10.png`. Native controls provide selection, editing, search and navigation; the supplied illustrations are decoded into decorative image regions. Native layouts support Android font sizing and scrolling. Names, balances, counts, timestamps and device status remain live. Initials identify students when a verified profile photograph is unavailable.

Reference mapping:

1. Pending-fee filter: `PendingFeeSheet`, including exact amounts, synchronized range control, quick ranges, Clear/Reset and a live matching count. Paid records are excluded in this mode; selected identities remain saved.
2. Smart fields: `SmartFields`, including search, illustrated rows and insertion at the current cursor.
3. Fee-head selection: `FeeHeadPicker`, used in campaigns and pending-fee filters. Search, Select all, individual selection and Cancel/Apply work on a local draft. An empty head selection includes all heads.
4. Save as template: `SaveTemplateSheet`, including category, SMS/WhatsApp channel selection, message preview and favorites. Network errors allow retry. Explicit category metadata takes priority over name-based categorization.
5. WhatsApp batch: `WhatsAppOutbox`, including editable messages, restored progress, app chooser, overflow menu, skip and explicit manual confirmation. The hub exposes Resume WhatsApp phone batch when one is saved. Opening a chat does not send or verify delivery.
6. Customize message: `RecipientComposer.compose`, including channel menu, message template, smart fields, template saving, segment count, per-recipient preview/edit, navigation and shared-number deduplication.
7. Student quick view: `StudentQuickView`, including parent/contact details, active year, live outstanding amount and per-head breakdown. Contact correction uses the existing protected endpoint. Call Parent opens the dialer using the configured country code.
8. History filters: `HistoryFilterSheet` and `HistoryFilter`, including inclusive presets, custom dates, channel, status, class and section, matching count, Reset, Cancel and Apply.
9. Submitted batch receipt: `BatchReceipt`, fed by the actual saved batch and loaded delivery records. Legacy missing timestamps remain unrecorded. New jobs retain a submission timestamp. Queuing, acceptance and delivery remain distinct.
10. History dashboard: `MessageHistory`, including loaded-record metrics, search, channel/status filters, date grouping, details, guarded retry and recovery entry points.

Readable fields include `{Student}`, `{StudentID}`, `{Class}`, `{Amount}`, `{FeeHeads}`, `{Year}`, `{Date}`, `{Exam}`, `{Marks}`, `{School}` and an explicit `{DueDate}`. Existing percent and double-brace syntax remains supported. Missing exam data stays unresolved; an explicitly recorded zero is valid. Unresolved fields block message submission.

Validation: 40 unit tests pass; debug assembly and lint pass with no lint errors. Physical USB checks cover all ten screen flows using the existing mock SMS class, saved phone WhatsApp batch and recorded SMS batch. History Cancel preserves the prior filter; Apply changes the results; Reset restores the default range. A temporary template was saved, favorited and deleted after verification. No new SMS/WhatsApp messages or phone calls were sent during this audit.

Package: `app.bestschool.sms`; version 1.6 / code 7. The exported APK is a debug test build. Screenshots and verification artifacts are saved under `C:/Temp/BestSchool-v16-*`.


## v1.8 functional corrections

Student selection now has 48 dp checkbox targets, row-tap selection and a separate student-details action. Each individual change immediately synchronizes Select all. Clearing a selection stays cleared when the roster reloads; search-scoped Select all affects matching valid contacts only. Missing numbers remain excluded from sending.

The recipient composer now supports Select all and Clear all with synchronized counts. Its row selection and details controls are separate too. Navigation highlights one destination, Settings belongs to More, and Contacts/More/Settings header Back actions return to the appropriate destination. Single-message channel guidance redraws when SMS/WhatsApp changes. Template validation errors remain visible beside Save. Empty faculty directories use staff-specific wording.

Validation: 54 unit tests passed, including six selection regressions; Android assembly and lint passed. Physical USB checks covered student toggles/master selection/search/reload, separate Quick View, composer selection and zero-recipient validation, recipient filters/selection sheet, customization/smart fields/review/final-confirmation cancellation, history status/filter cancellation, campaign filters and calendar, fee-head selection/cancellation, template access/required fields, single-message channel switching/validation, import-picker cancellation, saved WhatsApp-batch recovery, settings and navigation. No new SMS, WhatsApp messages or calls were sent during these checks. Empty directories and missing configuration are not represented as successful delivery. Sending, provider delivery, biometric authentication and every possible data/network condition are not exhaustively exercised by this UI audit.


## v1.9 popup design

All app-owned alerts, option menus, class selection, workflow forms, review sheets, batch receipts and queue progress share a centered rounded white card over a dimmed background. Cards wrap short content, limit width on large displays, and scroll long content while keeping actions reachable. A consistent vector close icon has a 48 dp touch target. Secure-window protection is inherited from the activity. System permission, file picker and biometric prompts remain Android-owned.

The batch receipt reuses the approved 3D envelope/check illustration, a concise headline, a truthful delivery panel, one prominent **View history** action and a quiet Close action. Optional reference/channel/time details are available from Details. The receipt only claims delivery when loaded history confirms it; a queued batch alone does not imply delivery.

Option cards show the current choice and offer search for longer lists, preserving original callback indexes when filtered. Dates use a compact native spinner inside the same card. Existing cancellation, draft, validation, explicit sending confirmation and pause-after-group behavior are retained.

Verification: assembly, lint and all 54 unit tests passed. Physical-phone checks covered batch receipt/Details/View history/Close, class and section choices, date Apply, fee-head cancellation, resume-draft actions, searchable smart fields, template form cancellation, channel options, final-send cancellation, history filters, message options and message details. No new sends or calls were performed. Queue progress was checked by build/call-site inspection rather than starting a paid message batch.


## v2.0 reference login

The login screen reuses the supplied Education Communication artwork and campus footer with native school selection, username/password inputs, visibility toggle, gradient Sign In, Server Settings and SMS permission controls. The BESTERP selector opens the school-code form; the existing school code and username remain unchanged. Passwords are never saved to settings. Short forms validate inline, pending sign-in disables repeated submissions, and failure restores the controls. The form scrolls for the keyboard and adapts artwork proportions when its width changes.

Physical-device verification covered cold launch, blank-password validation, password reveal/hide with dummy input, school-code Apply, Settings/Back, the existing SMS permission check, and successful BESTSCHOOL administrator sign-in through the production APIs. The initial status-bar initialization timing issue was fixed before final verification. Assembly, lint and all 54 existing unit tests passed. No messages were sent for this login test.


## v2.1 native Quick access

Every Home Quick access tile and View all destination now opens a native app screen. The same approved 3D icon atlas is reused for students, attendance, fees, exams/books, calendar, transport/bus, reports/chart and certificates. More also routes Transport, Reports and Certificates to these native workspaces.

Native additions include searchable transport routes, vehicles, stops and assigned students; institute fee totals and message-report shortcuts; searchable latest-500 issued certificate records and details; a school calendar with recorded day/month entries and date handoff into absence/birthday campaigns; and a reader for saved class timetables. Draft timetable data is not shown as saved lessons. Empty server records and unavailable data have distinct states. Unknown fee values are not converted to zero; monthly calendar data cannot leak into the same month of a different year. Transport students without routes are not represented as assigned.

Advanced transport editing, full fee reporting, certificate design/issuing and timetable editing remain explicit secondary online actions. No Quick access tile automatically launches a browser or displays a raw webpage URL. New native views fetch existing authenticated APIs; they do not claim to be offline copies or full native administration editors. No backend deployment was needed.

Verification: all eight primary destinations were exercised on the connected phone, including Transport/vehicle/student empty states, live Reports totals, Certificates empty state, saved Timetable empty state, View all, Calendar November 30 and the selected-date absence-alert handoff. Android Back from a native Quick access workspace returns Home. The calendar has room for six-week months; transport tabs fit side by side. Build, lint and 60 unit tests passed, including six new data/routing regressions. No new messages were sent and no demonstration transport or certificate records were inserted.
