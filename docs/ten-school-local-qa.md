# Ten-school local acceptance test

Completed locally on 6 November 2026, using ten isolated synthetic databases on
the local MySQL server and one shared QA backend. Existing school databases and
the ordinary local backend on port 8000 were not used for test writes.

## Verified dataset and operations

Each school has an institution profile/address/contact, academic year 2026-27,
three classes (6, 7, 8), two sections per class, and eleven students per section:
66 students per school, 660 total. Each class has Term 1 and Term 2 fees, a
three-subject Midterm exam, grading rules, saved scores, and attendance.

At least 264 authenticated business operations per school are independently
identified in the ledger: 66 student creates, 66 fee payments, 66 exact student
searches checked against the correct school's names, and 66 transaction searches.
Attendance, marks and report operations are additional. Metadata and login/setup
requests are excluded from this count.

The in-app browser was used school by school to verify:

- Student search and the correct institution/student names.
- Cashier fee collection: a synthetic 6,000 Term 2 payment, resulting receipt,
  cashier identity, local date, and 8,000 remaining total balance. Notification
  channels were unchecked for these browser payments.
- Receipt-number searches returning the correct school's student and payment.
- Faculty attendance: an additional partial-period absence, saved and reloaded.
- Exam manager marks: edit English from 78 to 79, save/reload and verify, then
  restore 78 and save.
- Rendered progress reports, including 254/300 marks, grade A, tied rank 1/11,
  and 66.67% attendance (three working days and two present days).

Non-admin faculty, cashier and exam-manager accounts were created in every
school. Authenticated API checks exercised allowed actions and rejected attempts
to manage users or operate outside the tested role's permissions.

## Stress and independent reconciliation

Final successful mixed-load run: 1,000 requests, 32 concurrent clients, 12.69
seconds total, median 427.68 ms and p95 552.96 ms. No failed mixed requests.
Each school also received twelve concurrent attempts to pay an 8,000 remaining
balance in 1,000 increments. Eight succeeded and four were rejected. No
overpayment, duplicate receipts, or server errors remained in the fixed run.

Sixty cross-institute-cookie probes covered searches, fees, transactions,
attendance, marks, and progress reports. All were rejected with HTTP 403.

After browser writes, independent direct reads verified all ten databases:
66 students, six sections of eleven students, 66 complete marks rows, 75 unique
receipts, and 80,000 total synthetic collections per school. No negative fee
balances remained. Reports and partial attendance were rechecked against stored
data. Total: 750 receipts and 800,000 synthetic collections.

## Issues found and fixed

- Payment balance validation could use a stale repeatable-read snapshot after
  waiting on a student lock. Payments now use a fresh READ COMMITTED transaction.
- Counter bootstrap used INSERT SELECT against live transactions, producing
  deadlocks. Existing counters now skip reseeding; missing counters use separate
  nonlocking reads and value inserts.
- Successful logins consumed a shared IP throttle and blocked other institutes.
  Multi-tenant login limits now distinguish institute/account/IP and clear the
  successful attempt count.
- Equal exam totals received different ranks. Ties now share competition rank.
- New databases missed Drive-document tables. Additive migration is now included
  in database provisioning/repair.
- Exam-manager report filters depended on a finance-only endpoint. They now use
  the exam endpoint without granting finance access.
- Dashboard requested modules outside the current user's role. Those requests
  are now gated by role.
- Cached prior-user identity leaked into the cashier form. Login clears session
  caches and the fee form refreshes the signed-in identity.
- Fee/attendance dates used UTC, selecting yesterday after midnight in India.
  Defaults now use local calendar dates.
- Full build failed on a TransferCertificate cache-busting path and three mixed
  legacy-encoding bytes. The asset path/encoding were repaired without removing
  existing TC changes. Full production build passes.

The development server stopped during repeated navigation. Remaining browser
checks ran against the successfully built frontend through a Python local proxy.

## Reproduce and inspect

Run from the repository root with the existing virtual environment:

```text
.venv/Scripts/python.exe scripts/qa-ten-schools.py provision
.venv/Scripts/python.exe scripts/qa-ten-schools.py serve
.venv/Scripts/python.exe scripts/qa-ten-schools.py web
.venv/Scripts/python.exe scripts/qa-school-workflows.py --all
.venv/Scripts/python.exe scripts/qa-school-stress.py
.venv/Scripts/python.exe scripts/qa-school-audit.py
```

Run `serve` and `web` in separate processes. The web proxy serves the existing
production build from `frontend/dist` on port 5180 and preserves Host when
forwarding APIs to the shared backend on 8010.

Test schools: `http://school01.localhost:5180/Login.html` through
`http://school10.localhost:5180/Login.html`. Usernames are `qa_admin`,
`qa_cashier`, `qa_faculty`, and `qa_examsmanager`. Their test-only password is in
the ignored `artifacts/ten-school-qa/manifest.json`.

Evidence is in the ignored `artifacts/ten-school-qa` directory:
`final-audit.json`, `stress-result.json`, `operations.jsonl`, saved report
responses, and preserved pre-fix race rows. Failed attempts are retained in the
historical ledger; they are not represented as passing final-run requests.
`reset-race` restores only this runner's explicitly tagged synthetic race rows
before rerunning the destructive race scenario. Do not run it against other data.
The stress script's reconciliation expects the pre-browser dataset; the final
audit expects the completed browser payments and attendance edits.

Forty-one selected backend regression tests and the full frontend build passed.
This verifies the requested workflows and tested boundaries; it does not certify
every unrelated application feature or external SMS/WhatsApp/Drive integration.

These tests use hostname routing. Supporting one exact login URL for all schools
requires the institute-code-at-login and signed-session routing change discussed
in the chat; that routing change was not made as part of this test run.
