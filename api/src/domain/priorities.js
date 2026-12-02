import { daysBetween, todayKampala } from '../util.js';

export const PRIORITY_STATUSES = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  done: 'Completed',
  later: 'Planned for later',
};

export const URGENCY = {
  critical: { label: 'Critical', rank: 0 },
  high: { label: 'High', rank: 1 },
  medium: { label: 'Medium', rank: 2 },
  low: { label: 'Low', rank: 3 },
  unset: { label: 'Not set', rank: 4 },
};

/** Derived facts: what the item is waiting for, overdue, due soon. */
export function priorityFacts(p, today = todayKampala()) {
  const awaiting = [];
  if (!p.owner) awaiting.push('owner');
  if (!p.dueDate) awaiting.push('date');
  if (p.cost?.kind === 'unknown') awaiting.push('estimate');
  const active = p.status !== 'done' && p.status !== 'later' && !p.archived;
  const days = p.dueDate ? daysBetween(today, p.dueDate) : null;
  return {
    awaiting,
    overdue: active && days !== null && days < 0,
    dueSoon: active && days !== null && days >= 0 && days <= 14,
    daysToDue: days,
    active,
    urgent: active && (p.urgency === 'critical' || p.urgency === 'high'),
  };
}

export function costText(cost, fmt) {
  if (!cost) return 'Cost unknown';
  if (cost.kind === 'none') return 'No cost';
  if (cost.kind === 'amount' && cost.amount !== null) return fmt(cost.amount);
  return cost.text && cost.text !== '?' ? `Cost unknown (source: "${cost.text}")` : 'Cost unknown';
}

export function validatePriority(p) {
  const errors = [];
  if (!p.title || !String(p.title).trim()) errors.push('Title is required.');
  if (!PRIORITY_STATUSES[p.status]) errors.push('Choose a status.');
  if (!URGENCY[p.urgency]) errors.push('Choose an urgency.');
  if (p.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(p.dueDate)) errors.push('Due date must be a date.');
  if (p.cost?.kind === 'amount' && !(Number.isInteger(p.cost.amount) && p.cost.amount >= 0)) errors.push('Enter the cost as a whole number of shillings, or choose "Cost unknown".');
  if (p.status === 'blocked' && !p.blockedReason) errors.push('Say what the item is blocked by.');
  return errors;
}
