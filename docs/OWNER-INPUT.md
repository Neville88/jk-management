# Still needed from the owner

## Access (decided)
Admins pick their name with no password; the family page is open to anyone with its link. Keep the admin link among the admins.

## Before going live
1. **Admin names** go in the `ADMIN_NAMES` secret (not in the code).
2. **Finer permission rules**: confirm the Secretary's rights (see OPERATIONS.md). For example, should the Secretary see creditor names to prepare agenda items about payments? Currently no.
3. **Repository visibility**: private GitHub repo (needs GitHub Pro for Pages) or public repo (code only, no records).

## Before relying on the imported data
Work through **Import & review → Review queue** in the app. It lists every open question from the workbook with its sheet and cell, by type:
- **forecast**: "upcoming" costs to confirm (scope and amount) before they count as owed;
- **discrepancy**: amounts that disagree (description vs amount column, cost vs cleared, description vs outstanding);
- **ambiguity**: month-only due dates, dates shown without a year, an account balance whose account is not named, "n/a" costs (no cost, or not yet costed?), unusually small amounts, headings that carry a value;
- **unknown**: amounts written as "?" or left blank, missing due dates, rows without a project;
- **link**: rows that may be the same item across Budget, Creditors, Priority list, Inventory and Contacts;
- **alias**: spelling variants and repeated labels (e.g. the same "Block" number used for different things).

Most priorities also need an owner, a due date and an urgency; the workbook records few of these.
(Real names and amounts are deliberately kept out of this repository.)

## Integrations not switched on
- **Handwriting OCR provider**: choose one and approve how it handles photos before setting `OCR_PROVIDER=http`.
- **Email reminders**: currently in-app only (your choice). Adding email needs a sending service and address.
- **WhatsApp messaging**: needs a separate approval and setup. WhatsApp can already be entered as a meeting location.

## Registers
- The year is not printed on the goat form. The app asks for it so weeks from different years are not confused. Consider adding "Year" to the paper form.
- Which farm workers' sheets go to which admin for review.
