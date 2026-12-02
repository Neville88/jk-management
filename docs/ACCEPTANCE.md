# Acceptance checks and how they are verified

`npm test` runs the automated checks (`tests/*.test.js`). Browser checks were run in headless Chrome at desktop (1280px) and phone (390px) widths.

| Check | Verified by |
|---|---|
| Family sees a published update, priority and agenda; cannot reach admin records, drafts or private files by URL/API | `access.test.js`: family endpoints, 403 on every admin collection, file, audit, export and write route; draft meeting and update hidden; creditor link stripped from agenda |
| Admin sees overdue tasks, creates an agenda, records a partial payment with the correct balance; unpaid obligation stays visible after its task is completed | `admin-finance.test.js` (dashboard, meeting publish, 1,200,000 − 450,000 = 750,000, task "done" while payment "Part-paid") |
| Duplicate workbook rows reconciled without double counting; re-import repeatable; blanks, unknowns, source dates, conflicts traceable | `import.test.js`: fictional workbook plus the real workbook locally: all 3 source totals match exactly, re-import writes nothing, link confirmation leaves totals unchanged, conflicting in-app edits kept with a review item, month-only "Jan-27" stored as a month |
| Goat sheet and two-month coffee sheet photographed, reviewed, corrected, published; nothing in the family portal before confirmation; blurry image, unused rows, NIL, duplicate, offline/failed submission, concurrent edits | `registers.test.js` and the browser run: blurry photo gives all fields low confidence, unused rows stay blank, NIL vs blank, same photo reopens the same draft, second sheet requires an explicit correction, publish retry is idempotent, 409 on concurrent draft edits. Offline: client-generated ids and on-device draft copies (manual check) |
| Name-picker sign-in and open family link (owner's choice) | `open-mode.test.js`: admins created from `ADMIN_NAMES`, picked name recorded in the log, family pages readable without sign-in, every admin route 401 without a session, family accounts cannot pick |
| Admin actions carry actor and server timestamp | Audit assertions in finance and register tests (actor email, clock time) |
| Scheduled reminders tested in the configured mode | `admin-finance.test.js`: in-app delivery once, retry sends 0, creditor reminders never reach family |
| No secrets or private records in the public build | `npm run check:public` in CI: blocks spreadsheets, PDFs, photos, keys, phone numbers, real totals and names |
| Usable on phone and desktop | Headless Chrome at 390px and 1280px: no horizontal page scroll on any screen |
