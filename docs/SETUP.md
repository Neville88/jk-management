# Local setup

1. Install Node.js 20 or newer. There are no npm dependencies.
2. `npm test` runs the acceptance tests. The real-workbook test runs only if `Post -funeral budget reconcilliation.xlsx` is in the project folder. It is git-ignored and never committed.
3. `npm run dev` starts http://localhost:8787 with **fictional** data stored in `.data/demo/`. Choose a test account (Admin, Farm admin, Secretary, Family) to see each access level.
4. `npm run dev -- --live` uses a separate store, `.data/live/`, for real records on this computer only. Sign in as `owner@example.test` and import the workbook from **Import & review**.
   - Delete `.data/live/` to start again. Both folders are git-ignored.
   - The development sign-in (pick an account, no password) only exists on the local dev server. The deployed Worker forces it off.

## Project layout

```
api/src/            Private API (Cloudflare Worker). Also imported by the browser for shared rules.
  app.js            Routes, permission checks, audit log, publishing, reminders
  auth.js           Cloudflare Access verification, sessions
  permissions.js    Access levels (Family, Secretary, Administrator) in one place
  storage.js        Versioned JSON records on R2 with conditional writes and history
  domain/           Finance, priorities, register rules and form labels, paper-form geometry
  import/           .xlsx reader, workbook mapping, idempotent importer
  ocr.js            Replaceable extraction adapter (none / demo / http)
api/dev-server.js   Local server (file store under .data/)
api/wrangler.toml   Worker configuration (no secrets)
web/                Static app for GitHub Pages
fixtures/           FICTIONAL demo data
tests/              Acceptance tests (node --test)
tools/              Pages build, public-build scan, backup download
```

## Data model (no conventional database)

- Each collection (priorities, obligations, transactions, ...) is one JSON document in R2: `data/<collection>.json`.
- Every record has a stable id and a `rev`. An edit must send the `rev` it started from. If someone else saved first, the edit gets a 409 response and the person reloads their version. Writes use R2 conditional puts (etag), so two edits to different records merge safely.
- Every saved version is also written to `history/<collection>/<id>/<rev>.json` and appears in the app under "Change history".
- Creates that a phone might retry use ids made on the client (payments, incidents, register drafts), so a retry never creates a second copy.
- The audit log is `audit/YYYY-MM.json`, append-only. There is no edit or delete route.
- Private files (photos, the original workbook, payment evidence) live in `files/<id>`. Each request is permission-checked and duplicates are detected by SHA-256.
