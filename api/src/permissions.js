// Access levels. Every private API route checks one of these capabilities on
// the server. The owner still has to confirm the final account list and any
// finer rules (see docs/OWNER-INPUT.md); change them here in one place.

export const ROLES = {
  family: {
    label: 'Family',
    caps: ['family:read'],
  },
  secretary: {
    // An administrator-level helper focused on follow-up and meetings.
    label: 'Secretary',
    caps: [
      'family:read',
      'priorities:read', 'priorities:flag', 'projects:read',
      'meetings:read', 'meetings:write',
      'updates:read', 'updates:write',
      'reminders:read', 'reminders:write',
      'audit:read', 'preview:family',
    ],
  },
  admin: {
    label: 'Administrator',
    caps: ['*'],
  },
};

// Which capability each collection needs for read / write via the generic API.
export const COLLECTIONS = {
  projects: { read: 'projects:read', write: 'projects:write' },
  priorities: { read: 'priorities:read', write: 'priorities:write' },
  budgetLines: { read: 'finance:read', write: 'finance:write' },
  obligations: { read: 'finance:read', write: 'finance:write' },
  transactions: { read: 'finance:read', write: 'finance:write' },
  paymentPlans: { read: 'finance:read', write: 'finance:write' },
  cashSnapshots: { read: 'finance:read', write: 'finance:write' },
  sharedSummaries: { read: 'finance:read', write: 'finance:write' },
  inventory: { read: 'inventory:read', write: 'inventory:write' },
  contacts: { read: 'contacts:read', write: 'contacts:write' },
  meetings: { read: 'meetings:read', write: 'meetings:write' },
  updates: { read: 'updates:read', write: 'updates:write' },
  reminders: { read: 'reminders:read', write: 'reminders:write' },
  reviewItems: { read: 'import:read', write: 'import:write' },
  goatWeeks: { read: 'registers:read', write: 'registers:write' },
  coffeeMonths: { read: 'registers:read', write: 'registers:write' },
  registerDrafts: { read: 'registers:read', write: 'registers:write' },
  incidents: { read: 'registers:read', write: 'registers:write' },
  files: { read: 'files:read', write: 'files:write' },
};

// Fields a secretary may change on a priority (follow-up only, not cost/owner).
export const SECRETARY_PRIORITY_FIELDS = ['missedFlag', 'followUp'];

export function capsFor(user) {
  if (!user || user.status === 'disabled') return [];
  const caps = [...(ROLES[user.role]?.caps || [])];
  if (user.role === 'admin' && user.manageUsers) caps.push('users:manage');
  return caps;
}

export function can(user, cap) {
  const caps = capsFor(user);
  if (cap === 'users:manage') return caps.includes('users:manage');
  return caps.includes('*') || caps.includes(cap);
}
