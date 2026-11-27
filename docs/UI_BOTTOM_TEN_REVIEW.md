# Next ten UI improvements · 11 November 2026

Selection uses the 10 November 127-entry UI ranking, excluding the four pages
already improved in `UI_PRIORITY_REVIEW.md`. Equal-score ties are ordered by
filename. These are local visual self-review scores using the same five-category
rubric, not automatic quality percentages or independent usability certification.

## Re-review scores

Each category contributes up to 20 points: layout/hierarchy, visual consistency,
task clarity, mobile adaptation, and readability/basic accessibility.

- GowthamaBranches: **58 → 93** (19 + 19 + 19 + 18 + 18).
- MadinaBranches: **58 → 93** (19 + 19 + 19 + 18 + 18).
- MessageQueue: **60 → 92** (19 + 18 + 19 + 18 + 18).
- TeacherMeetings: **63 → 92** (19 + 18 + 19 + 18 + 18).
- ApplicationLogs: **64 → 93** (19 + 19 + 19 + 18 + 18).
- ProjectGuide: **69 → 94** (19 + 19 + 19 + 19 + 18).
- TimetableBuilder2: **69 → 91** (18 + 18 + 19 + 18 + 18).
- TimetableBuilder: **70 → 92** (19 + 18 + 19 + 18 + 18).
- ProjectGovernance: **72 → 92** (19 + 18 + 19 + 18 + 18).
- client-pages/SignupStatus: **72 → 94** (19 + 19 + 19 + 19 + 18).

## Resulting behavior

Branch portals have readable destination cards and retain all six original
external destinations, safe new-tab attributes and institutional branding. The
unsupported always-available access claim was replaced with the actual link
count. MessageQueue uses paired foreground/background surfaces, compact channel
filters, keyboard-accessible status tabs, and expandable statistics/help. Sending,
retrying, resending and deleting still use the existing operations and permissions.

TeacherMeetings keeps a visible school header and collapses the existing role
menu rather than occupying most of a phone screen. Assigned-meeting filters,
record visibility and feedback rules are unchanged. ApplicationLogs separates
routine filters from destructive maintenance controls. Server-wide shared-backend
restrictions remain in place; no operator access was added to institute accounts.

ProjectGuide has direct module links and searchable disclosure sections with
useful no-results feedback. Both timetable builders retain their existing seven
steps and scheduling engines; step controls now support keyboard interaction and
mobile horizontal navigation. Reset/demo tools are separated from routine work.
The database-backed builder presents load failure inline, with retry guidance and
the original guard against saving before successful hydration.

ProjectGovernance distinguishes unavailable information from a real zero count,
provides retry, keeps previously loaded data on refresh failure, associates form
labels with their controls, and groups advanced tools into disclosures. The
public-site SignupStatus reuses the root page's previously reviewed private-token,
activation, correction and recovery implementation instead of a duplicate copy.

## Checks and limits

- `npm run build --prefix frontend`: passed, including UTF-8 validation. Existing
  vendor-script and large-chunk warnings remain.
- `node scripts/test-bottom-ten-ui.cjs`: passed 11 behavior groups, including
  40 viewport observations across all ten pages at 1440, 768, 390 and 320px.
  No document-level horizontal overflow or uncaught page JavaScript errors.
- The browser checks cover branch destinations, queue status/search filtering,
  teacher navigation/search, escaped log entries, restricted log maintenance,
  guide search, both wizard step controls, failed timetable hydration,
  governance failure/recovery and public private-link states.
- Twenty-one settled heading/surface contrast samples pass 4.5:1 across light,
  default-dark and ocean states on the seven authenticated workspaces. This is
  a sampled contrast check, not a complete WCAG audit.
- Tests use the existing-data read-only review server and mocked diagnostic,
  queue, governance, timetable and private-link responses. Mutations are mocked
  or blocked; no customer communications, deletions, database resets or account
  changes are performed. Run with `UI_REVIEW_ORIGIN` and `PLAYWRIGHT_MODULE` when
  using a different local review server/runtime.

Screenshots and raw check results are in the ignored `artifacts/ui-bottom-ten/`
directory. Scores cover the visible UI and sampled interactions, rather than
complete business-workflow acceptance. Some real local APIs cannot initialize
under read-only review; that is separate from production functionality. This
batch has not been deployed to production or committed automatically.
