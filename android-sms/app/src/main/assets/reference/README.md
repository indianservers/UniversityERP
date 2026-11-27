# Supplied reference artwork

All ten images supplied by the user were opened and inspected individually.
The original PNG files are preserved without modification in this directory.
`ReferenceUi.art` decodes small rectangular artwork regions at runtime; text,
forms, lists, filters, selection, channels, counts and actions are native views.
No screenshot is displayed as a substitute for an interactive screen.

01: absence alerts — mint banner, attendance artwork, filters and message preview.
02: communication hub — illustrated audience/campaign cards, templates and draft.
03: class chooser — bottom sheet, school/college tabs, search and section choices.
04: fees — navy balance banner, fee heads, audience, channel and preview.
05: exams — violet banner, exam filters, readiness and optional report link.
06: student selection — search, class/section/year, live counts and selected rows.
07: greetings — lilac gift banner, occasion/date, recipients and greeting preview.
08: single message — recipient, template variables, draft and explicit review.
09: batch import — CSV/XLSX picker, template download, validation and preview.
10: recent activity — delivered-today count, honest batch progress and history.

The screenshot's sample names, portraits, counts, dates, delivery rates and setup
claims are not school data. Native screens use real API records, the selected
calendar date, recipient initials, and honest SMS/provider/handoff statuses.
Live data can change wrapping and height; content scrolls and primary review
buttons stay above the bottom navigation. School/college classification uses
course names because the current API does not expose a course-type field.

CSV supports quoted commas, newlines, escaped quotes and UTF-8 BOM. XLSX reads
values from the first worksheet. Legacy XLS and formula cells require conversion
to CSV/XLSX values. Files are limited to 5 MB, expanded XML to 20 MB and imports
to 10,000 rows. Invalid rows and exact normalized phone/message duplicates are
excluded and shown before review. Different personalized messages sharing a
phone stay separate. Importing never sends a message.

Report-card links require a school-provided public HTTPS URL configured in the
exam screen. The optional `{student_id}` placeholder is encoded per recipient.
This does not create or publish a report and may still require parent sign-in.
