# Mobile UX acceptance checklist — version 1.2

Use a mock class and the operator's approved test number. Do not send tests to
real parents. The school server remains configurable in Settings only.

1. Bottom navigation: Home, Students, Compose, History and Settings remain visible outside login.
2. Dashboard: pending amount/student count, connection readiness and recent results load from the server.
3. Guided flow: Recipients → Message → Review; advancing requires a valid selection.
4. Channels: SIM SMS, phone WhatsApp and Business WhatsApp each explain their delivery behavior.
5. Class/section discovery: searchable class chooser plus class/section chips in the recipient workspace.
6. Sticky selection: selected/valid/excluded counts and the next/review action stay outside the scrolling list.
7. Inline search: names, identifiers, parent names and phones filter locally without leaving the workspace.
8. Personalized preview: resolved names, classes, amounts, dates and school details appear before confirmation.
9. Readiness: SMS permission, SIM state, bridge connection and Business API configuration are visible.
10. Student cards: name, identifier, class, section, parent contact and formatted outstanding balance.
11. Bulk scope: all loaded contacts, a complete class, a section or individual matches are explicit.
12. Persistent selection: filtering, paging, step changes and restored drafts retain stable recipient identities.
13. Selection drawer: inspect, remove or clear selected recipients without changing the source roster.
14. Missing-contact correction: excluded contacts open a validated update with an optimistic concurrency check.
15. Shared-number explanation: shared-parent counts and duplicate-copy behavior are explained.
16. Fee range: optional minimum and maximum due filters, with invalid ranges rejected.
17. Fee heads: selectable heads use per-head outstanding balances and update the displayed/template amount.
18. Amount formatting: currency/grouping on cards and dashboard; SMS templates retain the carrier-friendly Rs prefix.
19. Quick view: contact and fee details open without discarding the current selection or template.
20. Remembered filters: class, section and academic year persist; draft search/range/head filters also recover.
21. Template gallery: Fees, Attendance, Exams, Greetings and Custom categories.
22. Token picker: readable field names insert the corresponding personalization token at the cursor.
23. Recipient previews: previous/next controls and horizontal swipes inspect different personalized messages.
24. Edit indicators: preview and review cards explicitly identify individually edited messages.
25. Individual reset: restore the shared template for one recipient without resetting other edits.
26. SMS estimate: GSM-7/extension/UCS-2 accounting estimates segments for each resolved message and the batch.
27. Language support: multiline native editing, Unicode rendering and segmentation support Telugu/Hindi/English.
28. Complete drafts: roster, selection, channel, filters, shared body and edits persist by server/school/campaign.
29. Template-save feedback: saved templates have a confirmation and a direct route to the gallery.
30. Favorites/search: search template names/bodies and favorite templates per school.
31. Final review: channel, selected/ready counts, exclusions, deduplication, edits and segment estimate precede sending.
32. Honest states: prepared/chat-opened/manual-confirmation differ from provider acceptance and carrier delivery.
33. Progress: confirmed queued/accepted and remaining counts update for each group, with safe pause controls.
34. Recovery: SMS retries use deterministic request identifiers; uncertain Business API groups require history review.
35. WhatsApp handoff: current recipient, current action, remaining count and explicit return instructions.
36. History filters: student/phone/body/batch search, channel, class, section, date range and status filters.
37. Actionable errors: sign-in, connectivity, setup and permissions guidance; retries are always deliberate.
38. Accessibility: dp-based 48+ touch targets, scalable sp text, strong contrast, labels and text-based statuses.
39. Privacy: optional biometric/device-credential gate, background cover, screenshot protection and discreet cards.
40. Empty states: actionable explanations for empty search, templates, history, drafts, recovery and first use.

## Verification layers

- Kotlin unit tests exercise selection/filter persistence, complete draft serialization,
  refreshed contact identities, fee-head calculations, Unicode/GSM segmentation,
  personalization, phone normalization, deduplication and chunk boundaries.
- Backend tests exercise role/anonymous rejection, safe projections, contact conflicts,
  complete cohorts, fee enrichment, idempotent repeats and conflicting request bodies.
- On a physical Android phone verify navigation/insets, sticky controls, filtered
  selection, gallery/favorites, previews/edits, contact correction, draft restoration,
  delivery/history, WhatsApp handoff and the Business API readiness guard.
- Hardware biometric success requires the device owner's fingerprint/face/PIN.
  Never fake authentication or label an opened WhatsApp chat as delivered.
- To fault-test SMS recovery, retain the original job ID/payload, simulate a missing
  response locally, and resume. The server must return the existing message UUIDs
  without inserting or sending another copy.

The backend uses a database-scoped named lock and a deterministic batch identifier
for `client_request_id`, with a payload fingerprint. Idempotent queuing needs no schema migration.
This prevents duplicate **queuing** after a network timeout; it does not promise an
atomic exactly-once transaction between Android storage and the phone modem.

Legacy messaging tables require UTF-8 before multilingual templates or SMS can be
saved. Back up `message_templates` and `sms_bridge_messages`, then run
`ensure_message_text_unicode(connection, table, allow_schema_change=True)` for
each table using the application's database connection. Production safe mode
rejects implicit conversion. New tables use `utf8mb4`.

## Physical verification — 13 November 2026

Version 1.2 was installed on an OPPO CPH2717 running Android 16. Verified fixed
navigation, mock-class/section selection, search without selection loss, selection
drawer removal, Telugu template rendering, favorites, swipe previews, individual
edits and independent reset, final review, and complete draft restoration across
APK replacement with refreshed server balances. A two-part Telugu mock SMS to the
operator-approved number progressed from accepted to delivered in History.
Unmatched history search displayed its actionable empty state. Concurrent API
replays returned the same message identifiers; changed payloads were rejected.
The received Telugu text was also read in the phone's default SMS app and matched
the preview. Discreet mode hid the dashboard recipient and was restored off.
WhatsApp opened the approved recipient's chat; no WhatsApp message was sent or
marked delivered during this check.
Automated coverage includes 16 Kotlin tests and 26 focused backend tests.

The checklist describes implemented behavior; it does not claim every carrier,
biometric enrollment, font scale, or failure mode was physically certified.
