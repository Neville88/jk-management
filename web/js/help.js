// "i" help buttons. Adds a small info button beside page titles and section
// headings; tapping it shows what that section is for. All wording lives here,
// so it can be edited in one place.
//   PAGE_HELP: by address (used for the page title)
//   SECTION_HELP: by heading text (h2 / card titles / form sections)

const ADMIN_PAGE = [
  [/^#\/?$/, 'Your starting point. It shows creditor payments that are overdue or due soon, urgent and overdue work, the next meeting, recent updates and anything waiting for an admin. Tap any item to open it.'],
  [/^#\/priorities$/, 'The main to-do list for the estate and projects. Search, filter or tap a column title to sort. Tap an item to edit it, share it with family, or add a reminder. "Waiting for" shows what is missing: an owner, a date or a cost estimate.'],
  [/^#\/priorities\/new$/, 'Add a new task. Only the title is required. Leave owner, date or cost blank if they are not agreed yet; the item will show what it is waiting for.'],
  [/^#\/priorities\/./, 'Edit this task. Status (is the work done?) is separate from payment (is it paid?). Tick "Share this item with family" to show it on the family page; the box underneath shows exactly what they will see.'],
  [/^#\/timeline$/, 'Everything with a date (tasks, meetings, follow-up actions) in date order, so you can see what is coming. Items without a confirmed date are listed at the bottom with their written timing.'],
  [/^#\/finance(\/creditors)?$/, 'Who is owed money. "Open payables" are confirmed debts not yet fully paid. Forecasts are expected costs that are not debts yet. Unknown amounts are never counted as zero. Tap a name to see details or record a payment.'],
  [/^#\/finance\/payments$/, 'Every payment recorded, newest first. Balances are worked out from these. To correct a mistake, open the creditor and void the payment with a reason, then record it again.'],
  [/^#\/finance\/budget$/, 'Planned costs (estimates) compared with money actually paid, by project. Tap a budget line to add an approved revision; the original estimate is always kept.'],
  [/^#\/finance\/plan$/, 'Planning sessions: decide what to pay from the cash you have today. A plan never records a payment by itself.'],
  [/^#\/finance\/plan\/./, 'Enter the cash available today, tick who to pay or part-pay, set amounts and order. "Remaining cash" updates as you go. Use "Record" on a line to make that payment real. Tick "Contact" for creditors you need to ask for more time.'],
  [/^#\/finance\/cash$/, 'Cash figures recorded on a specific date, for example the workbook\'s "available cash as of 15 Nov 2026". They are history, not today\'s cash.'],
  [/^#\/finance\/family$/, 'Share money totals with the family. Choose columns and projects, press "Preview" to see exactly what they will see, then publish. Family never see names, phone numbers or individual payments.'],
  [/^#\/finance\/obligation\/new$/, 'Add someone who is owed money. Leave the amount blank if it is not known yet; it shows as unknown, not zero.'],
  [/^#\/finance\/obligation\/./, 'One creditor: what is owed, what has been paid and the balance. Record each payment here, including part payments. Linked work shows the task status separately: a finished job can still be unpaid.'],
  [/^#\/finance\/budget\/./, 'One budget line. The original estimate is kept; add an approved revision if the figure changes.'],
  [/^#\/finance\/snapshot\/./, 'A cash figure that was true on one date. Always shown with its date.'],
  [/^#\/admin\/meetings$/, 'Schedule meetings and write updates. Drafts are only visible to admins. Press Publish when ready for the family to see.'],
  [/^#\/admin\/meetings\/./, 'Set the date, time and place (or e.g. "WhatsApp group call"), add agenda items, then save. After the meeting, record decisions and follow-up actions with an owner and due date. Publish to show it on the family page.'],
  [/^#\/admin\/updates\/./, 'Write news for the family. Save it as a draft, check "Family will see", then Publish.'],
  [/^#\/admin\/registers$/, 'Lukoola goat and coffee registers. Photograph a filled paper sheet or type it in, check it against the sheet, then publish. Photos and drafts stay private to admins.'],
  [/^#\/admin\/registers\/new\/.*photo$/, 'Take a photo of the filled sheet or choose one from the gallery. Rotate it if needed and drag a box around the sheet to crop. If the photo looks blurry, retake it. Then press "Use this photo".'],
  [/^#\/admin\/registers\/draft\/./, 'Copy each value exactly as written on the sheet. Blank, NIL/TEWALI, low-confidence and problem fields are labelled. "Show on photo" zooms to that part of the sheet. Tick each section as checked, then "Preview and publish".'],
  [/^#\/admin\/registers\/(goatWeeks|coffeeMonths)\/./, 'A published register. Flags show values that did not add up and were kept as written. To fix something, use "Correct this record": the published version stays until the correction is checked and published.'],
  [/^#\/admin\/registers\/incident$/, 'Report a missing, stolen or dead goat straight away, before the weekly sheet. Admins are notified in the app immediately. Add photos of dead goats with their tags visible.'],
  [/^#\/registers\/incidents\/./, 'One goat incident. Add follow-up notes and close it when it is dealt with.'],
  [/^#\/print\//, 'A blank paper form in Luganda and English. Press Print (A4, landscape) and give copies to the farm workers.'],
  [/^#\/inventory$/, 'Land, crop blocks, vehicles and other assets, with stage and keep-or-sell decisions as written in the workbook. Tap an item to edit it.'],
  [/^#\/inventory\/./, 'Edit one item. Keep wording such as ages or "harvest due in January" as written until an exact date is known.'],
  [/^#\/contacts$/, 'Private phone list grouped by place or organisation. Only admins can see it. Numbers marked "Check number" may be missing a digit.'],
  [/^#\/contacts\/./, 'Edit one contact. Tick "Number verified" once you have confirmed the phone number.'],
  [/^#\/users$/, 'The people who can use the admin side. Add a name to add an admin; disable someone to remove them from the "Who are you?" list. Family do not need accounts: they use the family link.'],
  [/^#\/activity$/, 'A record of everything admins do: who, what, which record, and when (East Africa Time). Use the boxes to search or filter. Entries cannot be edited or deleted.'],
  [/^#\/import$/, 'Load the budget workbook (.xlsx). You see everything that would be added before anything is saved. The file itself is never changed, and importing the same file again adds nothing new.'],
  [/^#\/review$/, 'Questions found in the workbook: possible duplicates, amounts that disagree, unknown amounts and dates. Decide each one; "Same item" links rows without adding the amounts together.'],
  [/^#\/reminders$/, 'Reminders appear as in-app notifications (the bell). Add a reminder for a task, payment, meeting or update, choose how many days before and who gets it. "Run reminders now" sends any that are due.'],
  [/^#\/reminders\/./, 'Choose the item, how many days before to remind (0 = on the day), the time, and who receives it. Family only get reminders about things shared with them.'],
  [/^#\/projects-admin$/, 'The projects and sites. Rename them, set which site belongs to which project, and keep other spellings as aliases so imported rows still match.'],
  [/^#\/history\//, 'Every saved version of this record, newest first, and what changed each time.'],
  [/^#\/notifications$/, 'Your reminders and alerts. Tap one to open what it is about; it is then marked as read.'],
];

const FAMILY_PAGE = [
  [/^#\/?$/, 'The family home page: the next meeting, anything that needs a family decision, what is due soon, and the latest news. Tap anything to see more.'],
  [/^#\/projects$/, 'Each family project or site, with how many shared items are done. Tap a project to see its items and news.'],
  [/^#\/projects\/./, 'The items and news the admins have shared for this project.'],
  [/^#\/meetings$/, 'Upcoming and past family meetings. Tap a meeting to see the time, how to join and the agenda.'],
  [/^#\/meetings\/./, 'When and how to join, the agenda, decisions made and who is following up on what.'],
  [/^#\/registers$/, 'Weekly summaries of the Lukoola goats and monthly summaries of the coffee, after an admin has checked them.'],
  [/^#\/updates\/./, 'A news update from the admins.'],
  [/^#\/fpriority\/./, 'One shared item: its status and due date.'],
];

const SECTION_HELP = {
  // Admin home
  'creditor payments': 'Debts that are past their due date or due in the next 14 days. Tap a name to record a payment.',
  'urgent priorities': 'Open tasks marked Critical or High urgency.',
  'overdue work': 'Tasks whose due date has passed and are not finished. "Flagged as missed" are items the secretary has marked.',
  'next meeting': 'The next scheduled family meeting. Tap it to see the agenda.',
  'open follow-up actions': 'Actions agreed at meetings that are not done yet.',
  'recent published updates': 'News already shared with the family.',
  'needs admin attention': 'Workbook questions to answer, register sheets waiting to be checked, and open goat incidents.',
  'recorded cash figures': 'Cash amounts written down on past dates. They are not today\'s cash.',
  'waiting for a date': 'Items with no confirmed date yet. The written timing is shown until a date is agreed.',
  // Finance
  'confirmed outstanding': 'Total still owed on confirmed debts. Forecasts and unknown amounts are not included.',
  'forecasts (not yet payable)': 'Expected costs (for example "upcoming weeding") that are not debts until an admin confirms them.',
  'unknown amounts': 'Debts where the amount is not known yet (written as "?" or blank). They are never counted as zero.',
  'budget versus actual': 'For each project: the planned budget (light bar) and the money actually paid (dark bar).',
  'budget lines and estimates': 'Each planned cost with its original estimate and any approved revision.',
  'shared summaries': 'Money summaries already shown to the family. "Withdraw" removes one from the family page.',
  'amount owed': 'The confirmed amount owed to this creditor.',
  'paid to date': 'Everything paid so far, including any "Cleared" amount imported from the workbook (which has no date).',
  'balance': 'Amount owed minus paid to date.',
  'linked work': 'Tasks connected to this debt. Task status and payment status are separate.',
  'record a payment': 'Enter each payment once, including part payments. Pressing the button twice does not record it twice.',
  'payments': 'Payments made to this creditor. Void a wrong payment (with a reason) instead of deleting it.',
  'edit details': 'Who is owed, what for, the amount and due date. Leave the amount blank if unknown.',
  'details': 'Basic information about this item.',
  'this is a forecast': 'An expected cost, not a debt yet. Confirm it once the work and amount are agreed.',
  'approved revisions': 'Changes to the estimate that were agreed. The original estimate is kept.',
  'planned total': 'The total of the amounts ticked to pay in this session.',
  'remaining cash': 'Cash entered for the session minus the planned total.',
  // Meetings
  'agenda': 'The topics for the meeting, in order. "Decision needed" items show on the family home page.',
  'decisions': 'What the meeting agreed.',
  'follow-up actions': 'Who will do what after the meeting, and by when.',
  'publish': 'Publishing shows the meeting and agenda on the family page. Save your changes first.',
  'family will see': 'A preview of exactly what appears on the family page.',
  'reminders': 'In-app reminders set for this item.',
  'upcoming': 'Meetings that have not happened yet.',
  'past': 'Meetings that have already taken place.',
  // Registers
  'goat register': 'The weekly goat count sheet (Embuzi). Photograph a filled sheet or type it in.',
  'coffee register': 'The weekly coffee check sheet with two monthly sections (Emmwanyi).',
  'missing or dead goat': 'Report straight away. Admins are notified immediately.',
  'blank paper forms': 'Print empty forms for the farm workers.',
  'drafts awaiting review': 'Sheets photographed or typed but not yet checked and published. Only admins can see them.',
  'published goat weeks': 'Checked goat sheets, one per herd per week.',
  'published coffee months': 'Checked coffee checks, one per plot per month.',
  'incidents': 'Missing, stolen or dead goats reported between weekly sheets.',
  'before publishing': '"Required" items must be fixed. "Check" items are allowed but will be published with a note. Save any time; publishing needs every section ticked as checked.',
  'daily counts': 'One block per day: morning and evening counts, births, missing, deaths and sales/movements, with goat IDs.',
  'weekly summary': 'The totals written at the bottom of the sheet. The app also shows its own calculation for comparison; it never changes what was written.',
  'verification': 'Who checked the sheet, as written on the paper. Mark whether a signature is on the sheet.',
  'section 1': 'The first month on the coffee sheet. Choose its month and year.',
  'section 2': 'The second month on the coffee sheet. Leave it empty if unused.',
  'corrections': 'Changes made after publishing, with the reason.',
  'source photo (private)': 'The original photo of the sheet. Only admins can see it.',
  'lukoola farm': 'The top of the goat sheet: whose herd it is (by colour), the caretaker, the goats at the start of the week, and the week number.',
  'weekly coffee register': 'The top of the coffee sheet: farm, plot or block, and who did the check.',
  // Import
  'preview': 'What the workbook would add. Nothing is saved until you press Import.',
  'totals check': 'Compares the workbook\'s own totals with what the app imported. "Matches" means nothing was lost or doubled.',
  'needs review after import': 'Questions the app could not decide on its own. Answer them in the Review queue.',
  'proposed records': 'Each record that will be added, with the sheet and cell it came from.',
  'skipped rows': 'Headings, titles and total rows that were not imported as records.',
  'previous imports': 'Past imports, who did them and when.',
  // Users / reminders / misc
  'invite someone': 'Add a new admin or helper by name.',
  'delivery modes': 'How reminders reach people. Right now: inside the app only.',
  'scheduled reminders': 'All reminders that are set up.',
  'recent runs': 'When reminders were last checked and how many were delivered.',
  // Family
  'needs a decision': 'Agenda items where the family is asked to decide at the next meeting.',
  'what is due': 'Shared items that are overdue or due in the next two weeks.',
  'what has changed': 'The latest news and agenda changes.',
  'shared priorities': 'Items for this project that the admins have shared.',
  'updates': 'News about this project.',
  'goats: weekly summary': 'For each herd and week: goats at the start, births, deaths, sales, missing, and goats at the end.',
  'coffee: monthly summary': 'For each plot and month: number of checks and the latest plant counts.',
  'finance summary': 'Money totals shared by the admins, as of the date shown. Not live figures.',
};

const KEYS = Object.keys(SECTION_HELP).sort((a, b) => b.length - a.length);

function headingText(el) {
  let t = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) t += n.textContent;
    else if (n.nodeType === 1 && !n.matches('.chip, .info-btn, .lg, small, input, button')) t += n.textContent;
  }
  return t.replace(/\s+/g, ' ').trim().toLowerCase();
}

function addButton(el, text) {
  el.dataset.help = '1';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'info-btn';
  btn.textContent = 'i';
  btn.setAttribute('aria-label', 'What is this section for?');
  btn.setAttribute('aria-expanded', 'false');
  const box = document.createElement('p');
  box.className = 'info-text';
  box.hidden = true;
  box.textContent = text;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    box.hidden = !box.hidden;
    btn.setAttribute('aria-expanded', String(!box.hidden));
  });
  el.appendChild(btn);
  el.insertAdjacentElement('afterend', box);
}

/** Watches the page and adds info buttons as content appears. */
export function installHelp(main, isFamilyView) {
  const scan = () => {
    const hash = (location.hash || '#/').split('?')[0];
    for (const el of main.querySelectorAll('h1, h2, legend')) {
      if (el.dataset.help || el.closest('dialog, .paper')) continue;
      if (el.tagName === 'H1' && !el.closest('.card')) {
        const list = isFamilyView() ? FAMILY_PAGE : ADMIN_PAGE;
        const hit = list.find(([re]) => re.test(hash));
        if (hit) { addButton(el, hit[1]); continue; }
      }
      const t = el.dataset.helpKey || headingText(el);
      const key = KEYS.find((k) => t.startsWith(k));
      if (key) addButton(el, SECTION_HELP[key]);
    }
  };
  new MutationObserver(scan).observe(main, { childList: true, subtree: true });
}
