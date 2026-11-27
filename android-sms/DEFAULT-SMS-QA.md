# Default SMS release verification — 14 November 2026

Build: native Kotlin, package `app.bestschool.sms`, version 3.0 (15).

## Executed and passed

- Debug APK, instrumentation APK, release AAB, JVM tests and Android lint build successfully.
- 86 JVM tests, zero failures.
- Six instrumentation tests on Android 37 emulator: durable operation identity,
  uncertain handoff recovery, approval replay prevention after deletion, Telugu
  MMS PDU roundtrip, incoming MMS provider attachment storage, and outgoing SMS
  provider row reuse/status updates.
- Emulator: default SMS candidate eligibility, cancelled selection recovery,
  logged-out incoming SMS/inbox, SENDTO address deduplication, truthful emulator
  send refusal, failed operation persistence across process restart.
- Latest emulator build: conversation list loads; changing default handler to
  another app shows the role setup screen; restoring role restores local inbox.
- Physical OnePlus CPH2717 / Android 16: user selected BestSchool as default SMS
  app. Installed latest debug APK. External SENDTO opened the local composer.
  Reviewed one recipient, one SMS segment and SIM 1 before confirming.
- Physical carrier test to the user's authorized number: message marker
  `BestSchool v3 local SMS test 1411` reached **Delivered** in the durable queue.
  Screenshot saved outside Git at `C:/Temp/BestSchool-v3-SMS-delivered.png`.
  No unrelated private inbox messages were exported for this test.

### Follow-up physical app walkthrough

- Confirmed default SMS role remains assigned and inbox search finds the earlier
  test message. Saved a new draft, verified persistence, reopened it through the
  app's draft chooser, and confirmed the original text was restored.
- Reviewed and sent `BestSchool device verification 1411 B` to the same authorized
  test number. Android returned generic SMS failure code 1. The app displayed
  Failed with SIM/balance/signal guidance. Explicit retry showed a duplicate
  warning and review confirmation; that new attempt also returned code 1.
  Current carrier sending is therefore **not passing**, despite the earlier
  Delivered result. Do not treat the earlier success as continuous readiness.
- Pause and resume controls responded; cancel opened its confirmation and was
  dismissed using Keep queue. These checks did not exercise a loaded bulk queue.
- ERP login screen opened. Full ERP walkthrough was interrupted by Android
  System UI taking foreground after sign-in; no claim of successful login here.
- No new BestSchool crash entries appeared after 13:15 IST in this walkthrough.
  The crash buffer contains failures from older builds earlier that day.

## Required before claiming full carrier coverage

- Real carrier MMS send, incoming notification download and attachment opening.
  Codec/provider tests are not a substitute for an operator/APN transfer test.
- Dual SIM selection/removal and no-service/carrier balance failures.
- OEM permission denial/restoration, battery restrictions and reboot with queued
  work. The queue must await review rather than automatically restart a campaign.
- End-to-end institutional web request → authenticated local review → carrier
  callback → server status on the final release build. Local real SMS was tested;
  the new approval workflow has not yet had this full production walkthrough.
- Large institution queue, pause/resume/cancel under load and concurrent role loss.
- Accessibility/font scaling and the complete device UI walkthrough in the
  release document.

## Submission gates

- Release bundle is **unsigned** here: no upload signing key was configured.
  Sign with the existing Play upload identity in Android Studio or CI.
- Review and publish the SMS privacy disclosures; complete truthful Data safety,
  SMS permission and foreground service declarations. ERP transmission means a
  blanket “no data collected” declaration would be inaccurate.
- Complete the remaining device/carrier checks above and provide reviewer access.
  Becoming a default SMS handler does not guarantee Google Play approval.
- No Play submission or publication was performed.
