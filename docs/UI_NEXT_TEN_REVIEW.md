# UI batch three · 11 November 2026

These are the next ten lowest-scoring pages in the 10 November audit, excluding
the fourteen pages already covered by UI_PRIORITY_REVIEW.md and
UI_BOTTOM_TEN_REVIEW.md. Equal scores use filename order.

Scores below are visual self-review judgments using the original rubric, not
measured usability percentages or independent accessibility certification. Each
category contributes 20 points, in this order: layout/hierarchy, visual
consistency, task clarity, mobile adaptation, readability/basic accessibility.

## Re-review scores

- HallTickets.html: **75 → 91** (18 + 18 + 19 + 18 + 18).
- SmsBridgeConsole.html: **75 → 91** (18 + 18 + 19 + 18 + 18).
- WhatsAppApiSetup.html: **75 → 93** (19 + 19 + 19 + 18 + 18).
- Administration.html: **76 → 92** (19 + 18 + 19 + 18 + 18).
- editStudent.html: **76 → 92** (19 + 18 + 19 + 18 + 18).
- BrowserStudents.html: **77 → 92** (19 + 18 + 19 + 18 + 18).
- FacultyProfile360.html: **77 → 92** (19 + 18 + 19 + 18 + 18).
- StudentDetailedView.html: **77 → 92** (19 + 18 + 19 + 18 + 18).
- UserManagement.html: **77 → 92** (19 + 18 + 19 + 18 + 18).
- FacultyDocumentVault.html: **78 → 91** (18 + 18 + 19 + 18 + 18).

## Changes

Hall tickets now have one canonical set of four tabs, expandable totals, readable
disabled actions, and responsive control groups. The new CSS is screen-only;
existing printed-ticket templates and print rules were retained.

The SMS console has stacked phone cards, clearer status chips, readable paired
surfaces, contained tables, and expandable school navigation. WhatsApp setup
prioritizes the connection flow, with approval guidance and advanced settings
in separate disclosures. Disabled connection buttons retain readable contrast;
configuration and authorization checks remain in the existing modules.

Administration has a responsive settings rail that collapses on phones, a single
page introduction, and a visible active section. Keyboard arrows, Home/End and
Escape support section navigation. The student editor and detailed view retain
global search while placing alternate lookup controls behind disclosures and
removing duplicated global action links.

The student browser has compact panes, accessible search names, and an actionable
empty state. Faculty Profile 360 fixes intrinsic fieldset/select widths, contains
section navigation, fits the school name within the phone header, and uses
read-only wording. Existing profile fields remain disabled in view mode.

User management has one school header, a clear page title, readable form controls,
compact phone navigation and contained account tables. The document vault has
consistent surfaces, a readable title, expandable HR navigation, and keyboard
workspace tabs. Account, upload, delete, policy and messaging operations still
use the existing handlers and permission checks.

## Verification

- `npm run build --prefix frontend` passes; existing classic vendor-script and
  large-chunk warnings remain.
- `node scripts/test-next-ten-ui.cjs` exercises all ten pages at 1440, 768, 390 and
  320px, tab/disclosure keyboard navigation, student-browser filtering/selection,
  alternate student lookups, WhatsApp configuration gates, print control hiding,
  and selection of an existing faculty profile with read-only fields.
- Nine theme-aware pages receive a sampled dark-theme primary-title contrast
  check (at least 4.5:1). Faculty Profile 360 retains its existing light design.
  This is a focused contrast check, not a complete accessibility audit.
- Screenshots and machine observations are in ignored `artifacts/ui-next-ten/`.
  Desktop/phone screenshots were visually inspected, including the selected
  faculty profile at 320px. `git diff --check` passes.

The browser checks use a local read-only server and existing school reads.
Endpoints requiring schema initialization under that server use explicit browser
fixtures for hall-ticket students/batches, WhatsApp settings, medium settings,
user sessions, document policy and the document library. Empty fixture data is
not evidence of production counts. Mutation requests are blocked; no messages,
account changes, ticket generation, uploads, deletions, OAuth connections or
production deployment are performed. Backend integration and full end-to-end
workflows are outside these UI scores. The source audit remains historical.
