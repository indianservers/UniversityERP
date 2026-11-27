# Messaging review screens (Android v1.5)

The second set of ten user-supplied designs is preserved verbatim under `app/src/main/assets/review-reference/01.png` through `10.png`. `ComposerUi.art` decodes only decorative regions. Buttons, inputs, search, counts, selection and messages are native controls backed by the existing APIs. Screens adapt to Android font size, keyboard, system bars and available space; example names/counts in the designs are not substituted for school data. Actual student avatars use initials when no verified photograph is supplied.

Design-to-screen mapping:

1. Review messages: `RecipientComposer.preview`.
2. Templates and favorites: `TemplateGallery`.
3. Selected recipients: `RecipientSheets.selection`.
4. Missing contacts: `RecipientSheets.missing`.
5. Personalize message: `RecipientSheets.personalize`.
6. Edit template with live example preview: `TemplateEditor`.
7. Ready to send confirmation: `SendConfirmation`.
8. Choose recipients: `RecipientComposer.recipients`.
9. Filter recipients: `RecipientSheets.filters`.
10. Correct contact: `RecipientSheets.contact`.

Selection and filter sheets use local drafts: Cancel discards local changes, Apply saves them. Filters do not remove selections. Contact correction uses the existing authenticated PATCH endpoint with the expected old mobile value and preserves selection/edit identity after success. Save failures allow retry. Personal message edits affect only their recipient; restoring the shared text is applied only on Save changes.

`TemplateTokens` supports `{Student}`, `{Amount}`, `{FeeHead}`, `{School}`, `{Class}`, `{AcademicYear}`, `{Date}`, `{DueDate}`, `{Exam}`, `{Total}` and `{Grade}`, alongside existing percent and double-brace variables. A due date must come from row data or explicit message-date selection. Missing fee data and unknown variables stay unresolved and block sending. The editor uses clearly labeled example data; delivery ticks are not fabricated.

`ComposerAudit` derives selected, excluded, duplicate, personalized and segment totals from actual prepared messages. Exact duplicate messages to a shared number can be combined; different personalized messages remain separate. The last confirmation uses a frozen copy and a one-tap guard. Opening or cancelling the sheet never sends. Phone WhatsApp still requires a final Send inside each WhatsApp chat.

Validation: `assembleDebug`, `testDebugUnitTest` (31 tests) and `lintDebug` pass. Lint has pre-existing localization/deprecation/accessibility warnings; no errors. Physical USB checks use the existing mock SMS class only, stop before Send, and save full-resolution screenshots in `C:/Temp/BestSchool-v15-*.png`. APK package remains `app.bestschool.sms`; v1.5/code 6 is a debug test artifact, not a signed Play release.
