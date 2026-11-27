# Full browser QA — 6 November 2026

This run is **incomplete**. The 120 supplied checklist bullets are broad scenarios, not individual clicks. The ledger has 6 completed scenarios, 32 partially exercised scenarios, 3 prerequisite-blocked scenarios, 1 excluded WhatsApp scenario, and 78 pending scenarios. Partial cases must not be reported as passed. WhatsApp and Telegram are excluded from further testing by the user's instruction, including mixed communication scenarios.

The local test environment uses the built frontend on port 5180 and the shared QA backend on port 8010, with separate school databases. Synthetic records were changed or created only for QA. Original services on ports 8000/5174 were left alone.

## Evidence

- `artifacts/full-browser-qa/checklist.json`: all supplied cases, statuses and scoped notes.
- `artifacts/full-browser-qa/workflow-results.json`: actual outcomes, expected behavior and screenshot filenames.
- `artifacts/full-browser-qa/page-checks-latest.json`: the final persisted subset of direct-page loading checks. Earlier page checks remain in the chat tool transcript; this file is not a complete census.
- Screenshots in the same artifact directory: signup phone layout and generated timetable. Visitor, inventory and cashbook captures have limited legibility; their recorded browser DOM observations are the authoritative evidence.

Artifacts are ignored because QA records may contain contact details. No real SMS, WhatsApp, Telegram or payment-provider transactions were sent.

## Fixes and verification

- User lifecycle: removed automatic demo-account creation during user listing; added validated roles/passwords/usernames, active status, disable/enable, self-lockout prevention and session invalidation. Browser verified create, page assignment, disable/re-enable, disabled login rejection, revoked sessions, safe action dialogs and absence of recreated demo accounts. Password-change browser testing is still pending.
- Parent assignments and transport: removed an incompatible main-session dependency from routers whose endpoints already enforce their own staff/parent authentication. Browser verified parent-only assignments and transport loading, correct parent identity, sibling switching and rejection of an unrelated child's direct profile URL. Two regression tests protect audience boundaries.
- Parent/admin identity caching: separated cache keys and verification endpoints and cleared stale cache on parent sign-in. Browser verified correct parent identity after reload.
- Shared maintenance: log and transfer pages now explain company-operator restrictions and disable unavailable shared-server actions. Browser retest produced no corresponding console errors. This preserves backend restrictions.
- Visitor double save: a double click originally created two entries. Added an in-flight save guard and disabled the save button; browser retest created exactly one entry. Check-in, checkout and reload persistence passed. Reset dates now use the local calendar date.
- Home Page 3: bundled the JSON menu inventory so the production build can load it. Browser retest had no menu warning.
- Local dates and login year: corrected shared date helper, parent attendance date and statistics date; public school information now supplies its actual academic year. Final login/statistics visual retest was blocked by browser navigation timeouts.
- Admission duplicate feedback now prioritizes the conflicting Student ID over words in the existing student's name. Duplicate rejection was verified before this label correction; final label retest remains pending.
- Grid warning corrections: declared the classwise risk object as a custom cell type and migrated student performance selection configuration. Final visual retests remain pending. The missing AG Grid Enterprise license remains unresolved; a license or an explicit decision about that feature is needed.

The frontend production build passed. Forty-five focused backend regression tests passed across user lifecycle, parent audiences, authorization/payment audit fixes, onboarding, tenant configuration, tenant login throttling, production-safe mode, fee counter bootstrap and progress-report ranking. This is not a claim that the full backend test suite or browser checklist passed.

## Browser interruption and remaining work

Native browser confirmation/dialog operations repeatedly stalled, followed by focus/navigation/CDP timeouts. Recovery through fresh IAB and Chrome tabs eventually also stalled. A timed-out command is not evidence of an application defect or a passing test. The grievance CSV button was clicked, but download verification timed out, so export integrity is unverified.

Remaining work includes all pending ledger cases: complete HR/payroll, transport/hostel allocation, timetable clash and legacy builder cases, imports/uploads, archive/restore, complete fee/exam edge matrices, accessibility/offline/responsive checks and end-to-end combinations. Company approval needs an authenticated company-operator browser session; gateway success/failure callbacks need a sandbox; SMS sending needs a controlled recipient/provider. Drive needs its OAuth/encryption configuration; face-device integration needs a test device or approved test source. Additional browser engines and Safari/mobile-device coverage have not been established.

Synthetic fixtures include BROWSERQA01, QA-BROWSER-FAC, qa_browser_faculty, parent mobile 9000000101 mapped to C6A01/C6A02, visitor entries, one inventory item with purchase/sale, two cashbook entries, a calendar event, a grievance and a saved Builder2 timetable. They remain available for follow-up testing. Phone numbers are synthetic and must not be used for live sends.
