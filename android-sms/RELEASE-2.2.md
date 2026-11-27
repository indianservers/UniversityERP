# BestSchool SMS 2.2 (version code 13)

The previous client could submit SMS while its foreground phone bridge was stopped.
Production had five messages waiting for the device. Sending now verifies the
current school's pairing, requests SMS/notification permissions, checks a default
SMS SIM, starts the foreground bridge and waits for its authenticated server
handshake before creating a batch. An unavailable bridge offers connection retry
without submitting a new batch. Existing queue request IDs still protect recovery
from duplicate submission after a network timeout.

History refreshes SMS status every five seconds while visible without resetting
search or filters. Queued, accepted, modem sent and delivered remain distinct.
Message details offer Connect SMS phone for waiting messages, Review retry for
failures and Review send again for other SMS. Each intentional resend requires
review and final confirmation, records a new message linked by metadata.resend_of,
and preserves the original result. Previously sent or uncertain attempts can cause
duplicates; the confirmation explains this. There is no automatic resend of an
accepted/sent/delivered modem attempt.

The foreground bridge restarts after eligible system process termination, deduplicates
scheduled requests and sends durable modem acknowledgements immediately. Multipart
callbacks are idempotent and terminal delivery/failure results cannot regress.
SIM, carrier, radio, permission and rate-limit failures have actionable descriptions.
Explicit mutable callback intents let Android supply carrier status reports;
temporary reports do not count as delivered and permanent carrier failures fail.

## Validation on 14 November 2026

- Debug APK, release AAB, JVM tests and Android lint run for this version.
- 70 JVM tests, including multipart completion, duplicate/out-of-order callbacks,
  partial failure, invalid callbacks and truthful history states.
- Connected OnePlus CPH2717: signed in, granted SMS/notification permissions,
  recovered five waiting test messages. Production changed from four to nine
  delivered messages, with zero waiting or failed SMS.
- Explicit resend of a delivered test message restarted the stopped service
  after installation, preserved the original record and reached delivered status. A final-build resend with carrier status-report parsing
  also delivered: production now has 11 delivered, zero waiting and zero failed SMS.
  The historical no_mobile_number record remains excluded and is labelled failed.
- No fatal crash was found for the final installed app process.
- Emulator: denied SMS permission, used Retry permission, granted SMS permission
  and notification permission, signed in and opened History without a new crash.
- Physical SIM permission revocation through ADB is blocked by this phone; the
  denied-permission branch was exercised on the emulator instead.
- Real carrier outages, exhausted balance and every manufacturer power-management
  policy are not reproduced by these checks. A stopped/force-stopped app cannot
  promise unattended delivery; the next reviewed send reconnects the bridge.

## Play upload requirements

Package: `app.bestschool.sms`; minimum SDK 26; target SDK 36.
The debug APK is for USB testing, not Play upload. The generated release AAB is
unsigned until the existing Play upload key is supplied. No upload key was found
or generated, and no production signing identity was changed.

Release signing reads these environment variables outside Git:
`BESTSCHOOL_UPLOAD_KEYSTORE`, `BESTSCHOOL_UPLOAD_STORE_PASSWORD`,
`BESTSCHOOL_UPLOAD_KEY_ALIAS`, `BESTSCHOOL_UPLOAD_KEY_PASSWORD`.
Run `gradlew.bat -p android-sms :app:bundleRelease` after setting them.

Google Play restricts SEND_SMS. Complete the Permissions Declaration and obtain
approval for the actual core use case; this school gateway must not claim to be
a default SMS handler. Runtime permission alone does not provide Play approval.
The specialUse foreground service also requires the applicable Play declaration.
Complete listing, privacy policy, Data safety and reviewer access using the
actual deployed application's behavior before submitting.

Official guidance:
- https://support.google.com/googleplay/android-developer/answer/10208820
- https://developer.android.com/develop/background-work/services/fgs/service-types#special-use
