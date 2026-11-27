# Native Kotlin default SMS/MMS release (3.1, version code 16)

This is the existing Android Kotlin app, package `app.bestschool.sms`, minimum
Android 8 / SDK 26 and target SDK 36. There is no Flutter or iOS target in this
project. ERP authentication, APIs, school data and package identity are retained.
No app was submitted or published by this change.

## Messaging and ERP separation

The launcher opens ERP sign-in without asking for the SMS role. Device messages
is available from the sign-in screen and communication hub, where users can
choose to set up device messaging. Inbox, conversation search, unread indicators,
thread replies, external SMS/MMS SENDTO intents, local drafts, attachments and
message deletion work without ERP login. Default messaging access is checked
before every provider operation; role changes and permission revocation pause
sending. The existing optional device/app privacy lock also protects this area.
Android RoleManager requests ROLE_SMS on API 29+; API 26–28 use the documented
ACTION_CHANGE_DEFAULT flow. Restricted permission requests occur only after the
role is selected. Changing the role back is explained in setup and settings.

The required SMS_DELIVER and WAP_PUSH_DELIVER receivers store incoming messages;
SENDTO opens the composer; the protected RESPOND_VIA_MESSAGE service queues a
user-chosen quick reply. These are functional handlers, not eligibility stubs.
SMS uses the Android telephony provider. Multipart callbacks aggregate by part,
ignore repeats, and preserve terminal results. MMS uses a pinned 5.2.6 SMS/MMS
library only for AOSP-derived PDU codecs, with Android SmsManager for carrier
send/download. The library's file provider is removed from the merged manifest;
our private FileProvider grants individual transfer files. Legacy library
transports, APN discovery, logging listeners and auto-sending APIs are not used.
The codec dependency is archived upstream and needs ongoing security review.

MMS notifications are stored and offered for manual carrier-data download.
Decoded attachments are persisted to the Android MMS provider and opened with
single-URI read grants. Transfer errors retain an actionable failure; unsupported
carrier packets remain in private storage with retry/delete controls. File-size
checks apply before sending; carrier/APN/SIM support is still necessary. Carrier
acceptance is not delivery, and delivery is never labelled read.

## Durable queue and local consent

`device-messages.db` stores operation IDs, states, source scope, selected SIM,
provider URI and multipart receipts in credential-encrypted app-private storage.
States include queued, paused, sending, sent, delivered, failed, cancelled and
unknown. Reopening after a different process epoch turns interrupted modem
handoffs into unknown, never an automatic resend. Interrupted downloads can be
retried against their existing provider record. Pause/resume/cancel are visible;
messages already handed to the modem cannot be recalled. Manual retries and
send-again require a duplicate-risk warning and a new confirmation/operation ID.
Named SIM selection requires optional phone-state permission. Removed or changed
SIMs pause/fail with recovery guidance rather than silently selecting another SIM.
Pace is configurable from 3–30 seconds, default four. Android/carrier prompts and
limits are not bypassed. Emulators cannot report successful outbound SIM sends.

Ordinary phone campaign mode requires local review of incoming requests. A staff-confirmed local
campaign registers a random approval token bound to school/account/phone scope
and a phone/body fingerprint before queue submission. Server metadata carries
that token; the private registry is authoritative. A token is durably bound to
one server attempt, including after message deletion, preventing token replay
under a different UUID. Unknown/unapproved server requests are quarantined for
local, authenticated staff review. Legacy pre-3.0 queued requests need this review.
ERP logout/expiry or another institution's session pauses institutional work;
personal device messaging stays usable. Existing attendance, fees, editable
personalization, CSV import and reviewed bulk workflows remain. Emergency notice
is a separate option; fees and absence reminders are not labelled emergencies.

In Live SMS Bridge mode, the phone administrator signs in to ERP and explicitly
enables web sending for that session. The connection uses the existing ERP
session over HTTPS/WSS. Live setup requires no pairing code or message approval
token. Authorized school staff can send fee receipts, attendance alerts and
Communication Center SMS through the phone while connected. The foreground
notification offers a Stop action. Disconnecting pauses unsent live operations;
messages already handed to the modem may still complete. SMS Bridge Console shows
the phone connection and message status. Carrier acceptance and delivery remain
separate statuses.

To serve multiple institutes on one hostname, register each institute as an
active tenant with a unique Institute Code and its own school database. Enable
multi-tenant mode and put the shared hostname in `ERP_SHARED_TENANT_HOSTS` on
the ERP backend. Both the web and Android login use the Institute Code to select
the school. Subsequent authenticated requests and live bridge sockets use the
school identity in the signed session. Existing dedicated school hostnames
continue to route by hostname.

## Exact permission purposes

- READ_SMS: local device conversation and SMS/MMS provider access after role selection.
- RECEIVE_SMS: receive and store incoming SMS as the default handler.
- SEND_SMS: reviewed personal replies, protected system quick replies and locally
  authorized institution campaigns through the selected SIM.
- RECEIVE_MMS and RECEIVE_WAP_PUSH: MMS notifications/delivery reports and carrier downloads.
- READ_PHONE_STATE: optional active SIM names and selected-subscription validation;
  requested after the SMS role. No call logs or device phone-number harvesting.
- POST_NOTIFICATIONS: incoming-message alerts, actionable errors and queue progress.
- FOREGROUND_SERVICE and FOREGROUND_SERVICE_SPECIAL_USE: user-visible SIM queue
  and user-enabled institution connection. The SIM queue can remain active while
  Live SMS Bridge is connected. The connection can be stopped from its notification
  or app screen. Explain both
  specialUse services truthfully in the Play foreground-service declaration.
- RECEIVE_BOOT_COMPLETED: recover private queue states and notify for review;
  it does not silently start a fresh campaign after reboot.
- INTERNET: HTTPS ERP authentication/data and its WebSocket channel. Carrier MMS
  transfer is performed through Android's MMS API.
- USE_BIOMETRIC: existing optional app/device privacy lock.

No call-log, contacts, broad media-library, location or CALL_PHONE permission is
added. Attachments are chosen with Android's document picker. Android grants the
SMS-provider write app-op to the selected default handler; there is no attempt
to bypass it. Backups are disabled; data is not claimed to be end-to-end encrypted.

## Data flow and declaration draft

Device inbox messages, OTPs, unrelated conversations, personal replies and local
MMS attachments are not uploaded to the ERP server. They stay in Android's SMS/MMS
provider and private device storage; the mobile carrier necessarily transports
messages the user chooses to send. This app does not implement a remote inbox
backup, OTP extraction, advertising analytics or a crash-upload SDK.

Institution campaign operations use existing authenticated HTTPS APIs. They send
recipient phone/name, student/faculty references and course/section metadata,
reviewed message text (which may contain attendance or fee balances), batch/job
and approval IDs, and selected phone pairing key. The bridge communicates device
model/name, app version, heartbeat and campaign operation UUID/attempt/status/error
receipts. It does not read the device inbox for these requests. Login submits
school code, username and password over HTTPS; session cookies stay in memory.
ERP downloads and server-side access/security logging remain existing behavior.

Suggested SMS-declaration factual explanation:
"BestSchool SMS is the default SMS/MMS client on an institution-owned Android
phone. Android controls role selection. The app receives and stores device
messages, displays conversations, supports replies, MMS attachments, notifications
and protected call-screen quick replies without ERP login. Authenticated staff can
also review personalized school campaigns locally before sending over the phone's
SIM. Restricted SMS operations stop when the default role/permissions are lost."

Do not select a 'no data collected' blanket answer: authorized institutional
recipient/message content and ERP account/record information are transmitted to
the configured ERP service. Review the Messages, Personal information, identifiers
and applicable school/fee data categories against the whole app and enabled server
integrations. Personal on-device inbox processing is distinct from collection.
User-initiated carrier/WhatsApp transfers and service-provider processing must be
classified using Google's definitions. HTTPS server transport does not make SMS
end-to-end encrypted. Do not claim an implemented account-deletion mechanism or
server retention guarantee without verifying the existing service's actual policy.

Android/system SMS-provider backups and other messaging apps are controlled by the
user/OS and are separate from this app's disabled private-data backup. Carrier SMS/MMS
transport is also separate from app-to-ERP collection.

The existing public privacy document in `deploy/bestschool-public/privacy-policy.html`
primarily covers school records/Drive and needs the Android messaging disclosures
in this document reviewed and published before Play submission. This change does not publish
that legal page. In-app messaging disclosure is implemented. The publisher remains
responsible for the full Data safety form and actual server/third-party behavior.

## Reviewer walkthrough

**Play Console App access** — enter a reusable reviewer username and password
from an isolated demo institute. The server entered in Android is
`https://bestschool.app`. Put the reviewer’s **Institute Code** in the
additional instructions. Use a demo workspace with synthetic school data. The
ordinary device inbox and messaging tools open without credentials. The ERP
workspace is opened from **ERP** on the app’s top bar.

### Android disclosure and consent

Open **BestSchool SMS → Review SMS access**. The dialog explains which SMS and
MMS data the app accesses, what is stored on the device, what the mobile carrier
handles, and what is exchanged with the optional school bridge. It states that
BestSchool does not read or collect call logs. Tap **Not now** to verify that the
inbox remains unavailable and ERP remains optional. Reopen the dialog, tap
**I agree, continue**, select BestSchool as Android’s default SMS app, and grant
any SMS permissions Android prompts for. Android can grant SMS permissions as
part of selecting the default app.

In an upgrade where BestSchool already holds the Android SMS role, the app
requires the new affirmative consent before opening the inbox or sending.
Incoming carrier messages can still be saved to Android’s inbox under the
already assigned role so an upgrade does not drop messages.

1. Open **BestSchool SMS**. Device Messages is the launcher. ERP remains optional.
2. Open **Review SMS access**, accept the disclosure, and choose BestSchool in
   Android’s default SMS app selector.
3. Grant requested SMS permissions if Android has not granted them with the role.
4. Receive a test SMS while ERP is logged out; open its notification and conversation.
5. Reply, review the destination/segments/SIM/carrier notice, confirm and inspect
   sent/delivered evidence. Save/resume a draft. Demonstrate external SENDTO.
6. Pick a small MMS image/audio/video, review and send on an MMS-capable carrier;
   receive/download an MMS and open its attachment. Show clear transfer failure
   rather than success if MMS is unsupported by the SIM/operator.
7. Tap **ERP**. Open **Server Settings** and use `https://bestschool.app` if
   needed. Tap the institute selector, enter the reviewer Institute Code, and
   sign in using the supplied demo username and password. To inspect SMS Bridge
   setup, open **More → Settings → Live SMS Bridge** and read the disclosure
   covering the school's campaign data and background connection. Tap
   **Connect and allow web sending** to connect, or **Disconnect** to stop it.
   Use only test data and authorized recipients for any outbound SMS.
8. Show pause/resume/cancel, manual retry warning, SIM choice and conservative pace.
9. Change the default SMS app back in Android settings. Confirm provider access
   stops, unsent queue pauses, and ERP remains available.

Do not advertise unlimited SMS, guaranteed delivery, read receipts, RCS, iOS SIM
sending, automatic web-triggered sending or carrier-independent MMS. Listing claims
for inbox/replies/notifications/drafts/queue now have implementations; carrier MMS
claims still need a real carrier walkthrough. No iOS code exists to change here.

## Builds and remaining device checks

See `DEFAULT-SMS-QA.md` for executed tests versus required physical/carrier checks.
Release AAB is unsigned unless the existing upload signing environment is set:
BESTSCHOOL_UPLOAD_KEYSTORE, BESTSCHOOL_UPLOAD_STORE_PASSWORD,
BESTSCHOOL_UPLOAD_KEY_ALIAS, BESTSCHOOL_UPLOAD_KEY_PASSWORD.
No signing identity was generated or replaced, and no app is submitted/published.
A genuine default handler still requires Play's review, privacy policy, permission
and foreground-service declarations; approval is not guaranteed.

Official sources checked 14 November 2026:
- https://developer.android.com/reference/android/provider/Telephony
- https://developer.android.com/reference/android/app/role/RoleManager
- https://developer.android.com/guide/topics/permissions/default-handlers
- https://developer.android.com/reference/android/telephony/SmsManager
- https://support.google.com/googleplay/android-developer/answer/10208820
- https://support.google.com/googleplay/android-developer/answer/10787469
- https://support.google.com/googleplay/android-developer/answer/13392821
