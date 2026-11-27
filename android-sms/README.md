# BestSchool SMS — native Android (Kotlin)

Version 3.0 is a genuine local default SMS/MMS client with an optional authenticated
institution ERP workspace. Start with [Default SMS release/migration notes](DEFAULT-SMS-RELEASE.md)
and [Executed tests and physical-device checklist](DEFAULT-SMS-QA.md).
The package remains `app.bestschool.sms`. This repository has no Flutter or iOS target.

The 2.x gateway instructions below are historical: version 3.0 requires the Android
SMS role before restricted permissions/access and does not silently execute server
requests. Staff must review/authorize campaigns on the phone. Basic device messages
work without ERP login. Carrier MMS support and Google Play approval are not guaranteed.

---

# BestSchool SMS — native Android (Kotlin)

Version 1.2 adds the complete navigation/composer UX described in
[the 40-point acceptance checklist](UX-ACCEPTANCE.md). It includes a live dashboard,
sticky selection/review controls, complete drafts, student/fee cards, contact
correction, searchable/favorite templates, history filters, safe SMS recovery and
optional biometric/device-lock privacy protection.

Open this folder in Android Studio. The app defaults to **https://bestschool.app**;
The login page’s Server selector accepts an HTTP or HTTPS ERP origin. A domain or IP without a scheme uses HTTPS. For local HTTP, enter the full address (for example, `http://192.168.1.10:8001`). Use HTTPS for real credentials. Use the school’s mapped hostname
for multi-tenant installations; a school code does not override server host routing.

## Run

Use JDK 17 or 21 and Android SDK 36, then:

```powershell
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest :app:lintDebug
```

The debug APK is `app/build/outputs/apk/debug/app-debug.apk`.
Install on an Android 8+ phone with an active SMS SIM. Sign in as an administrator,
open **Devices / pair this phone**, provision the phone (or enter an existing key
and pairing code), then **Start phone SMS bridge** and grant SMS permission.
Choose the default SMS SIM in Android settings, or set a subscription ID in the app.
The notification has a Stop action; the Home screen also stops the bridge.
The sign-in screen also has **Check SMS permissions** so the Android SMS and
notification prompts can be tested before login. Granting SMS permission continues
the requested bridge startup automatically. Denial leaves sending stopped and
explains where to enable permission in Android settings. Screen rotation preserves
the current screen and session.

Deploy the updated Python backend before connecting the app. No new database
tables are required: the existing bridge provisions its own tables as before.
No production deployment or real SMS is performed by building this project.

## Included workflows

- Administrator login with the existing school session cookie; credentials and
  session cookies are not persisted. Reopen/recreate the Activity to sign in again.
- Complete school/class/section cohorts, student search and pagination in the
  composer. Select-all and class/section selection include every loaded page;
  missing/invalid phone numbers are counted and excluded from selection.
- Fee reminders by academic year, course, section and fee heads; all fee heads are
  used when blank. Balance calculations reuse the web backend unchanged.
- Absentee alerts by date; exam result alerts by course, exam and academic year;
  birthday and general greetings; student or parent audience.
- Individual parent contact selection, select/clear all, faculty contacts,
  personalized message review, and explicit send confirmation.
- Existing web template tokens and saved template selection, creation, editing
  and deletion; SMS/WhatsApp/multichannel template types; local draft recovery,
  token insertion, live personalization preview and independent edits per recipient.
- Single and bulk messages through SMS, WhatsApp on the phone, or the school's
  configured WhatsApp Business API. Identical copies are deduplicated while
  preserving separate personalized reminders for siblings sharing a number.
- Device provisioning, pairing and deletion; status-filtered history, refresh and
  confirmed retries of failed/rejected messages.
- SIM SMS via `SmsManager`, multipart messages, per-part sent/delivery callbacks,
  a user-started foreground bridge, heartbeat, reconnect and persisted inbox/journal.
- HTTP and HTTPS server settings; changing server clears pairing and login.

The server domain appears in Settings only and defaults to `bestschool.app`.
Email, portal delivery, attachments and scheduled campaigns remain web workflows.
It does not embed the website in a WebView.

## WhatsApp delivery

**WhatsApp on this phone** prepares an editable, resumable recipient batch. It opens
WhatsApp or WhatsApp Business using the official click-to-chat URL. Tap Send in
WhatsApp, return, then mark the recipient sent or skip them. Manual confirmations
are never represented as delivery receipts. Saved progress remains scoped to the
server and school. Replacing or clearing a batch requires confirmation.

**WhatsApp Business API** uses the school's existing server-side integration and
communication queue. Configure the provider in the web integration settings;
provider credentials never enter the Android app. The app validates readiness,
queues reviewed personalized messages in groups of ten and stops after a provider
failure. Custom free-text follows the provider's customer-service window rules;
approved business templates may be required outside that window. The existing
web workflow handles approved fee-event templates. Provider acceptance is shown
separately from actual delivery. API history is separate from phone handoff progress.

SMS is queued in groups of 100, with progress shown for the complete reviewed
cohort. On a timeout, check the batch label in history before retrying: the server
may already have accepted part of the request. No automatic retry resends a batch.

## API contract

The existing authenticated APIs are used directly, so the app shares school
permissions and campaign calculations with the website:

- `POST /api/auth/login`, `POST /api/auth/logout` — standard cookie sessions.
- `GET /api/mobile/sms/bootstrap` — admin-only campaign metadata/API version.
- `POST /api/mobile/sms/students?offset=0&limit=100` — search filters in a JSON
  object; response includes total count and only student identity/class/phone
  fields needed for SMS (no Aadhaar, health data or address).
- `POST /api/mobile/sms/recipients` — complete filtered cohort, with the same safe
  projection. Cohorts over 10,000 are rejected with a request to narrow selection;
  results are never silently truncated.
- `GET /api/mobile/sms/groups` — class/section choices.
- `GET /api/mobile/sms/channels` — provider readiness booleans; no credentials.
- `GET /api/mega-communication/preview/{fee-reminders,absentees,exam-results,greetings}`
  — same query parameters as the web; parent rows include selectable contacts.
- `GET /api/mega-communication/{exams,fee-heads,contacts/faculty}`.
- `GET/POST /api/admin/templates/messages`, `PUT/DELETE .../{id}`.
- `GET /api/sms-bridge/{overview,history}`, `POST .../devices/provision`,
  `DELETE .../devices/{key}`, `POST .../messages/queue`, `POST .../messages/{uuid}/retry`.
- `WSS /api/sms-bridge/ws/mobile?device_key=...` with the pairing secret in the
  `x-sms-pairing-code` header. Secrets are never placed in socket URLs.
- `POST /api/mega-communication/queue`, `POST .../queue/process` and `GET .../queue`
  — existing authenticated WhatsApp Business API queue and history.

## Extension points

- `MainActivity.kt`: navigation, authentication, API orchestration and confirmed sending.
- `RecipientComposer.kt`: cohort selection, drafts, templates and recipient edits.
- `ComposerState.kt`: stable identities, complete draft recovery, fee filters and SMS segment estimates.
- `MobileUi.kt`: shared accessible cards, chips, empty states and touch targets.
- `TemplateGallery.kt` / `MessageHistory.kt`: searchable categorized templates and filtered delivery history.
- `PrivacyGate.kt`: system biometric/device-credential authentication and background protection.
- `MessageTools.kt`: tested normalization, personalization, validation and chunking.
- `WhatsAppOutbox.kt`: resumable phone WhatsApp handoff and honest progress states.
- `SmsBridgeService.kt`: native SIM delivery, callback journal and reconnect handling.
- `AppSettings.kt`: default server/country; `Api.kt`: shared authenticated transport.
- `backend/MobileSmsRouter.py`: protected native-app metadata and cohort APIs.

Do not add credentials, local QA artifacts, signing keys, app data, or generated
build outputs to Git. The Gradle wrapper and all native/API source belong in Git.

Each `send_sms` socket event includes `message_uuid` and `retry_count`. Android
acknowledgements include the same attempt number. The backend scopes updates to
the paired device and ignores callbacks from a previous attempt. Existing bridge
clients without an attempt number retain their previous protocol compatibility.

## Delivery behavior and release checks

The bridge sends only after explicitly started, including web-console messages
queued for this paired phone. SIM/carrier charges and limits apply. Messages are
spaced 1.5 seconds apart; Android/carriers may require additional confirmation.
Native SMS batch requests include a stable `client_request_id`; repeated requests
return their original messages and changed payloads with the same ID are rejected.
Paused/interrupted SMS batches retain their original IDs and resume only remaining
groups. Uncertain Business API acceptance requires history inspection.
Legacy `message_templates` and `sms_bridge_messages` tables must be backed up and
converted to `utf8mb4` with `backend/message_text_unicode.py` before multilingual
use. The helper only permits these two tables; production safe mode requires an
explicit migration. See [UX acceptance](UX-ACCEPTANCE.md) for the upgrade and
physical-device verification record.
`sent` means the modem accepted all message parts; `delivered` requires successful
delivery callbacks for every part and depends on carrier support.

An inbox persists received work before scheduling. A journal records an attempt
before handing it to the modem. Reconnection does not automatically resend a
journaled attempt. If the process dies during modem handoff, a message can remain
`accepted`: inspect the phone before manually retrying from the web console.
There is no atomic transaction between Android storage and the modem, so exactly
once delivery cannot be promised. Keep app data to preserve duplicate protection.

For release, sign with your own keystore and verify on a physical SIM phone:
permission denial, SIM choice, single and Unicode multipart SMS, carrier failure,
delivery callbacks, network loss/reconnect, restart during a batch, stopping the
bridge, device deletion, tenant isolation and changing server. Distribution
through Google Play requires review of SMS permission and the declared special-use
foreground service. No Play approval is implied.

Android references: [SmsManager](https://developer.android.com/reference/android/telephony/SmsManager),
[foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types).

## Home dashboard — version 1.3

The reference-inspired native Home uses an illustrated school hero, generated 3D
quick-access icons, live fee reminders and delivery totals, a communication card,
and icon navigation. The account avatar shows the signed-in user's initial.
Transport, fee reports and certificate shortcuts open existing portal pages;
those browser pages may need a separate sign-in. Other messaging shortcuts stay
native. Artwork and generation notes live in `app/src/main/assets/`.

## Ten-screen reference implementation — version 1.4

All ten supplied reference images were opened and inspected individually. Their
original artwork is retained in `app/src/main/assets/reference/`; native views
reuse cropped artwork regions while preserving editable inputs and live data.
`ReferenceUi`, `ClassAudience`, `CampaignScreen` and `DirectMessageScreen` provide
the shared design and the corresponding student, class, campaign, single-message
and import screens. History uses real delivery dates and saved batch progress.

CSV and XLSX import support file selection, a downloadable CSV template, invalid
row details, exact duplicate counts and a recipient preview before confirmation.
See the reference asset README for format and size limits. Report-card links
require a configured school HTTPS URL and do not publish reports automatically.

Validation: debug build, Android lint and 25 Kotlin tests passed. Physical-phone
checks covered the ten screen routes, student list, searchable class/section
sheet, live campaign counts, exam selection and the system CSV picker. A mock
four-row import produced two valid messages, one invalid row and one exact
phone/message duplicate. No messages were sent during this UI walkthrough.

## School identity, local downloads and Home

The authenticated server school profile remains the source of truth for the
school name, tagline (`sub_line`) and logo. Home retains the illustrated cream
and blue dashboard, eight illustrated shortcuts and green communication banner.
Its figures are real school communication/fee data rather than sample figures
from the visual reference. Compose remains available from the dashboard and
bottom navigation; drafts and batch recovery appear below the attention card.

The private SQLite `school-cache.db` stores class metadata, sections, the minimal
student communication roster and the profile/logo. Each cache is isolated by
server origin, authenticated school ID and account. Cached data remains on the
phone across restarts; sign-in must still be verified online before it can be
opened. Cookies and passwords are never persisted. Switching school detaches the
previous cache and opens only the newly authenticated school's cache.

After the first download, these screens read locally. Automatic background sync
checks for updates every five minutes while signed in and the app process is
alive, including while minimized. Android may stop background execution; the
next sign-in/navigation resumes checks. There is no persistent login or
logged-out background worker. Turning automatic refresh off preserves downloads;
missing datasets still need an initial download. Home and Settings both provide
Refresh Now and an automatic-refresh control, plus last-check/offline status.

`GET /api/mobile/sms/sync/{bootstrap|groups|profile|students}` uses per-resource
ETags. Unchanged data returns 304 with no payload. The backend shares bounded,
tenant-scoped snapshots for 60 seconds so concurrent phones do not rebuild the
same roster on every check. Manual refresh bypasses that snapshot delay and
checks the source immediately, while retaining conditional downloads. Changed
rosters replace the SQLite roster in a transaction, including removals. Failed
or incomplete downloads retain the last good copy. Large profile images are
chunked below Android CursorWindow limits and decoded logos/artwork are reused
in memory. The app currently shows initials for students; it does not bulk
fetch student photographs.

Fee balances, attendance/campaign previews, delivery history and sending are not
part of reference downloads. Home statistics have a separate one-minute read
cache; Refresh Now invalidates it. General student selection uses the local
roster. Load current fee balances explicitly in the composer, or open Fee
reminders, before using fee tokens. Unknown amounts remain unresolved and
cannot be sent as zero. Contact edits go to the server and trigger roster sync.

Deploy the updated backend (including `mobile_sync_cache.py`) before distributing
the updated APK. This change does not deploy the server, install an APK or send
messages. JVM/backend checks do not substitute for device SQLite, lifecycle and
visual checks; those remain part of release QA.
