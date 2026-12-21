import type { Transaction } from '../types/finance';

export interface LedgerBackup {
  format: 'budgetlens-ledger';
  version: 1;
  accountName: string;
  currency: string;
  createdAt: string;
  openingBalance: number;
  transactions: Transaction[];
}

const dateValid = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function parseLedgerBackup(text: string): LedgerBackup {
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { throw new Error('This is not valid JSON. Choose a BudgetLens ledger backup.'); }
  if (!record(value) || value.format !== 'budgetlens-ledger' || value.version !== 1 ||
      typeof value.accountName !== 'string' || typeof value.currency !== 'string' || !/^[A-Z]{3}$/.test(value.currency) || !value.accountName.trim() ||
      typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
      !finite(value.openingBalance) || !Array.isArray(value.transactions)) {
    throw new Error('Choose a BudgetLens ledger backup, version 1.');
  }
  const ids = new Set<string>();
  for (const row of value.transactions) {
    if (!record(row) || typeof row.id !== 'string' || !row.id || ids.has(row.id) ||
        !dateValid(row.date) || typeof row.title !== 'string' ||
        !finite(row.amount) || row.amount < 0 || typeof row.category !== 'string' ||
        typeof row.type !== 'string' || !['income', 'expense', 'savings'].includes(row.type) ||
        row.category in Object.prototype ||
        (row.tags !== undefined && (!Array.isArray(row.tags) || !row.tags.every(tag => typeof tag === 'string'))) ||
        (row.loanAllocations !== undefined && (!record(row.loanAllocations) ||
          !Object.values(row.loanAllocations).every(amount => finite(amount) && amount >= 0)))) {
      throw new Error('The backup contains an invalid transaction. Your ledger has been kept.');
    }
    for (const key of ['note', 'description', 'source']) {
      if (row[key] !== undefined && typeof row[key] !== 'string') throw new Error('Invalid transaction details.');
    }
    for (const key of ['isRecurring', 'balanceMismatch']) {
      if (row[key] !== undefined && typeof row[key] !== 'boolean') throw new Error('Invalid transaction flags.');
    }
    for (const key of ['runningBalance', 'expectedBalance']) {
      if (row[key] !== undefined && !finite(row[key])) throw new Error('Invalid running balance.');
    }
    ids.add(row.id);
  }
  return value as unknown as LedgerBackup;
}

export function downloadLedgerBackup(backup: LedgerBackup) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'budgetlens-ledger-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
