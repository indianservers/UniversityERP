# Client pages

Five main pages, isolated from ERP:

- `index.html`: Home
- `Features.html`: product workflows
- `Pricing.html`: pricing and calculator
- `BookDemo.html`: demo request
- `CollegeSignup.html`: institution signup

Signup and demo show confirmation inline only after a successful API response. Both use `CollegeSignup.js` and the existing same-origin `/api/public/college-signups` service. Demo requests use `plan=demo`; appointment times are arranged by the team. No new backend endpoint is needed.

`SignupTerms.html` and `SignupStatus.html` remain supporting legal/private-link pages. Existing root ERP pages and backend-issued private links remain unchanged.

Use the existing frontend dev server and open `/client-pages/`. Vite discovers the HTML entries automatically. Shared client navigation and presentation styles live in `client.css`. Pricing continues to use the existing public catalogue through `pricing-model.mjs`.
