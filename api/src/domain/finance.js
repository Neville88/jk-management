// Finance rules.
//
// Balances and payment status are always derived from recorded transactions.
// Reconciling the workbook's cumulative "Cleared" figures:
//   * importedPaidToDate.amount is kept as one undated, unitemised payment.
//   * A later transaction marked `itemizesImported: true` is a detailed record
//     of money already counted in that figure. It reduces the unitemised part
//     instead of the balance, so it is never counted twice.
//   * Any other transaction is a new payment and reduces the balance.
//   paidToDate = max(0, imported - itemised) + sum(all non-void transactions)

import { daysBetween, todayKampala } from '../util.js';

export const SOON_DAYS = 14;

function monthEnd(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function effectiveDue(ob) {
  if (ob.dueDate) return { date: ob.dueDate, precision: 'day' };
  if (ob.dueMonth) return { date: monthEnd(ob.dueMonth), precision: 'month' };
  return null;
}

export function obligationStatus(ob, transactions, today = todayKampala()) {
  const txns = transactions.filter((t) => t.obligationId === ob.id && !t.voided);
  const imported = ob.importedPaidToDate?.amount || 0;
  const itemised = txns.filter((t) => t.itemizesImported).reduce((s, t) => s + t.amount, 0);
  const unitemisedImported = Math.max(0, imported - itemised);
  const recorded = txns.reduce((s, t) => s + t.amount, 0);
  const paid = unitemisedImported + recorded;
  const owed = ob.amountOwed ?? null;
  const balance = owed === null ? null : owed - paid;
  const due = effectiveDue(ob);
  let status;
  if (ob.kind === 'forecast' && !ob.confirmed) status = 'Forecast (not yet payable)';
  else if (ob.closed) status = 'Closed';
  else if (owed === null) status = ob.kind === 'recurring' ? 'Recurring cost' : 'Amount unknown';
  else if (balance <= 0) status = balance < 0 ? 'Overpaid (check)' : 'Paid';
  else if (paid > 0) status = 'Part-paid';
  else status = 'Unpaid';
  const open = !ob.closed && !ob.archived && !(ob.kind === 'forecast' && !ob.confirmed) && (balance === null ? owed === null && ob.kind !== 'recurring' : balance > 0);
  const daysToDue = due ? daysBetween(today, due.date) : null;
  return {
    paid, unitemisedImported, recorded, itemised, balance, status, due,
    overdue: open && balance !== null && balance > 0 && daysToDue !== null && daysToDue < 0,
    dueSoon: open && balance !== null && balance > 0 && daysToDue !== null && daysToDue >= 0 && daysToDue <= SOON_DAYS,
    daysToDue, open, txnCount: txns.length,
  };
}

export function budgetAmount(line) {
  const last = (line.revisions || []).filter((r) => r.approved !== false).at(-1);
  return last ? last.amount : line.estimate;
}

/** Budget versus actual per project. Duplicate-marked lines are excluded. */
export function budgetSummary({ budgetLines, obligations, transactions, projects }) {
  const rows = new Map();
  const row = (pid) => {
    if (!rows.has(pid)) rows.set(pid, { projectId: pid, name: projects.find((p) => p.id === pid)?.name || 'Unassigned', budget: 0, unknownLines: 0, actual: 0, outstanding: 0, forecast: 0 });
    return rows.get(pid);
  };
  for (const l of budgetLines) {
    if (l.archived || l.duplicateOf || l.status === 'cancelled') continue;
    const amt = budgetAmount(l);
    const r = row(l.projectId || null);
    if (amt === null || amt === undefined) r.unknownLines++;
    else r.budget += amt;
  }
  for (const o of obligations) {
    if (o.archived) continue;
    const s = obligationStatus(o, transactions);
    const r = row(o.projectId || null);
    r.actual += s.paid;
    if (o.kind === 'forecast' && !o.confirmed) r.forecast += o.amountOwed || 0;
    else if (s.balance > 0) r.outstanding += s.balance;
  }
  // Payments not linked to any obligation still count as actual spend.
  for (const t of transactions) {
    if (t.voided || t.obligationId) continue;
    row(t.projectId || null).actual += t.amount;
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function planTotals(plan) {
  const planned = (plan.items || []).filter((i) => i.include !== false).reduce((s, i) => s + (Number(i.plannedAmount) || 0), 0);
  const cash = Number(plan.availableCash) || 0;
  return { planned, remaining: cash - planned, overCommitted: planned > cash };
}

export function validateTransaction(t) {
  const errors = [];
  if (!Number.isInteger(t.amount) || t.amount <= 0) errors.push('Amount must be a whole number of shillings above zero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date || '')) errors.push('Payment date is required.');
  return errors;
}
