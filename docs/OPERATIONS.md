# Operating JK Management

## Signing in and the family link

- **Admins** open the admin link and choose their name from "Who are you?". Everything they do is recorded in the Activity log under that name. There is no password (owner's choice), so the log records the name chosen, not proof of identity. Use **Switch person** in the menu to change name on a shared device.
- **Family** use the separate family link (`.../family/`). No account or sign-in. It shows only published meetings and updates, priorities marked "Share with family", shared register summaries and shared finance summaries.
- Add or remove admins in **Users** (a name is enough; email is optional in this mode). Disabled people disappear from the list.

## Accounts and invitations (if email sign-in is switched on)

- **Users** (administrators marked "can manage accounts"): enter name, email and access level, then **Send invitation**. The app does not send email. Tell the person (for example on WhatsApp) the app address and the email to sign in with.
- If the Access policy lists emails, add the new address there too (DEPLOY.md §3).
- Access levels (in `api/src/permissions.js`):
  - **Family**: published updates, shared priorities, published meetings and agendas, shared finance and farm summaries, own notifications.
  - **Secretary**: priorities (read), flag missed items and add follow-up notes, prepare and publish meetings, agendas and updates, reminders, activity log, family preview. No finance, contacts or registers.
  - **Administrator**: everything. Only administrators with "can manage accounts" can invite people or change roles. The last such administrator cannot be removed.
- Role changes, invitations, sign-ins and disabling are all in the **Activity log**.

## Publishing to family (deliberate)

Nothing is visible to family until an admin shares it:
- a priority: tick "Share this item with family" (a preview shows what they will see);
- a meeting or update: **Publish**;
- a register week or month: the "Share this summary" choice in the final check;
- finance: **Finance → Family summary**, preview, then publish (totals only, dated).

Use **Family preview** in the menu to see exactly what family members see.

## Workbook import

1. **Import & review** → choose the `.xlsx`. It is read in the browser and stored privately as the original. It is never modified.
2. The preview shows tabs found (tab names are matched ignoring extra spaces; the original names are kept), the totals check, proposed records with sheet/cell references and colour cues, review items and skipped rows (headers, section labels, formula totals).
3. **Import**. Re-importing the same file writes nothing. If a source row changes after someone edited that record in the app, the app version is kept and a review item is raised.
4. **Review queue**: confirm or reject proposed links (for example a landlord on both Budget and Creditors), and check discrepancies. Linking connects records; it never adds amounts together.

How the workbook is interpreted:
- Budget rows become **budget lines** (estimates). Rows with a "Cleared" amount also become paid obligations with an **imported paid-to-date** amount and no invented date. A blank Cleared cell is never read as paid.
- Creditors rows become **obligations**. `?` stays "unknown", `N/a` stays as written, "Upcoming ..." rows are **forecasts** that are not counted as owed until confirmed.
- A date formatted month-year (e.g. "Jan-27") is stored as **that month**, not a day.
- "Available cash as of ..." and the "Account balance ... as of ..." note are stored as **dated cash snapshots**, separate from the task beside them.
- Later detailed payments: tick "This is a dated record of money already counted in the imported Cleared amount" to itemise without reducing the balance twice. Any other payment reduces the balance.

## Registers (goat and coffee)

- **Registers → Photograph a sheet** (camera or gallery) → rotate/crop → the app checks sharpness → **Use this photo**. Original and cropped copies are stored privately. A private draft opens with the photo beside the form (on a phone, switch between Photo and Form). "Show on photo" zooms to the matching row or cell.
- Fields show **Blank**, **NIL/TEWALI** (written), **Low confidence** (from extraction) and **Check/Required** messages. Calculated totals are shown separately and never overwrite what was written.
- Mark each section "I checked ... against the sheet", then **Preview and publish**: see the family summary, acknowledge flags and confirm. Publishing is logged with reviewer and time.
- A second sheet for the same herd/week or farm/plot/month must be published deliberately **as a correction** with a reason. The previous version stays in history.
- **Enter by hand** works without any photo or extraction.
- **Report an incident now** (missing or dead goat, with photos) notifies administrators immediately.
- **Print goat form / Print coffee form** produce reusable blank A4 forms with the Luganda and English labels.
- Unsaved edits are kept on the device if the connection drops; a banner offers to restore them.

### OCR / extraction

`OCR_PROVIDER` in `wrangler.toml`:
- `none` (default): no automatic reading; type values beside the photo.
- `demo`: fictional values for testing the review screen (used by the local dev server). Never use it in production.
- `http`: posts the cropped photo to a handwriting service at `OCR_ENDPOINT` with `OCR_API_KEY`. It is ignored unless `OCR_PROVIDER_APPROVED=yes`, which should be set only after the owner approves the provider and how it handles images. The service must return `{ values, confidence, regions }` in the draft's shape (see `api/src/ocr.js`).

## Reminders

- **Reminders → Add reminder**: choose the item (task, creditor payment, meeting, update), days before (e.g. `7, 1, 0`), send time (EAT), overdue follow-up interval and who receives it.
- Configured mode: **in-app notifications only** (owner decision). Nothing reaches people while the app is closed. Email or WhatsApp delivery would be a separate integration that needs approval.
- Each occurrence has a fixed delivery key, so retries never send twice. Family members only receive reminders about items shared with them.
- **Run reminders now** tests delivery; **Recent runs** shows what was sent.

## Backups and restore

- Automatic: daily copy of every collection to R2 `backups/<YYYY-MM-DD>/data/...`. Version history is kept separately for every record.
- Off-site: `JK_API_BASE=<worker url> JK_SESSION=<token> npm run backup` saves a full JSON export to `backups/` (git-ignored). Get the token after signing in, from the browser console: `localStorage.getItem('jk.session')`.
- Photos: copy the R2 `files/` prefix with `npx wrangler r2 object get` or rclone if an off-site copy is wanted.

**Restore** (administrator, with Cloudflare access):
1. Pick the backup date. Download the collections from `backups/<date>/data/` (or use an export file's `data` entries).
2. Upload each one back over `data/<collection>.json`:
   `npx wrangler r2 object put jk-management-data/data/obligations.json --file obligations.json --content-type application/json`
3. Single-record undo: open the record's **Change history**, copy the wanted version, and re-enter it in the app (logged as a normal edit).
4. Record in the meeting notes or the activity log what was restored and why.
