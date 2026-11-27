# Priority UI re-review · 11 November 2026

The four requested pages were redesigned in the existing application. Scores
below are a visual self-review using the original five-category rubric, not an
automatically measured quality percentage or independent usability certification.
Each category is worth 20 points: layout/hierarchy, visual consistency, task
clarity, mobile adaptation, and readability/basic accessibility.

- **AdvancedHome: 50 → 92/100** (19 + 18 + 19 + 18 + 18).
  One recognized school header replaces the duplicate branding. Daily tools and
  key metrics precede diagnostics. Module groups collapse, open for search or
  category navigation, and preserve pin behavior. Labels, focus indicators and
  theme surfaces are consistent.
- **MegaCommunication: 51 → 92/100** (19 + 18 + 19 + 18 + 18).
  Light and dark surfaces have explicit paired text colors. The campaign builder
  appears sooner; readiness is expandable and placeholders use a compact,
  scrollable tool bank. Tabs support arrow keys, Home and End, with labelled
  panels. Unavailable metadata has an inline status and retry, while errors
  remain logged and rejected requests still reject.
- **SignupStatus: 72 → 94/100** (19 + 19 + 19 + 19 + 18).
  A clear application workspace replaces the bare error card. Missing links do
  not submit an API request. Expired links and network failures have distinct
  recovery guidance. Retry keeps the private token in memory after it is removed
  from the address bar. Existing correction, withdrawal and activation flows
  are retained; server-provided text is inserted as text.
- **parent/ParentLogin: 72 → 93/100** (19 + 19 + 19 + 18 + 18).
  A focused sign-in card has explicitly associated labels, readable text,
  show/hide password, proper recovery buttons, visible focus and responsive
  mobile controls. Announcements are expandable rather than continuously
  scrolling. Authentication, school selection, remembered devices, reset token
  handling and install-app behavior retain their existing transport and rules.

## Verification

- `npm run build --prefix frontend`: passed, including the UTF-8 source check.
  Existing classic-vendor-script and large-chunk warnings remain.
- `node scripts/test-priority-ui.cjs`: browser checks against the existing-data,
  read-only review server. Uses the cached Playwright runtime or
  `PLAYWRIGHT_MODULE`; set `UI_REVIEW_ORIGIN` for another review server.
- All four pages fit 1440, 768, 390 and 320px viewports with one main heading.
- Module search, empty search, category navigation, pin persistence and theme
  menu Escape behavior are checked. Both workspace headings exceed 4.5:1
  against their surfaces in all eight selectable themes.
- Communication keyboard tabs, composer editing and an intentionally failed
  metadata request are checked. No queue or send action is submitted.
- Signup missing/expired/network/retry/status/activation states use mocked API
  responses. Applicant HTML stays escaped and tokens leave the visible URL.
- Parent password visibility, recovery, failed sign-in payload, remembered-device
  selection and a fresh phone load with the install control are checked.
- Mutating responses are mocked or blocked. No real sign-in, account activation,
  password change, queue submission or message delivery is performed.

Screenshots, viewport measurements and full check results are in the ignored
`artifacts/ui-priority/` directory. This is a local source/build review;
production has not been redeployed as part of these UI changes. The earlier
127-entry ranking remains the historical baseline from 10 November.
