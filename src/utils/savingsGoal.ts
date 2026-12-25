import type { Transaction } from '../types/finance';
import type { SubAccountVault } from '../types/account';

export function vaultCredit(row: Transaction) {
  if (row.vaultDirection === 'in') return true;
  if (row.vaultDirection === 'out') return false;
  return row.type === 'income' || row.type === 'savings' || row.category === 'Savings';
}

export function vaultSummary(vault: SubAccountVault, transactions: Transaction[]) {
  const { linkedCategory, linkedTags = [], matchType } = vault.linkRule;
  const rows = transactions.filter(row => {
    const category = linkedCategory && row.category === linkedCategory;
    const matches = (tag: string) => row.tags?.includes(tag);
    if (!linkedTags.length) return category;
    if (matchType === 'all') return (!linkedCategory || category) && linkedTags.every(matches);
    return category || linkedTags.some(matches);
  });
  let totalInflow = 0;
  let totalOutflow = 0;
  for (const row of rows) {
    if (vaultCredit(row)) totalInflow += Math.abs(row.amount);
    else totalOutflow += Math.abs(row.amount);
  }
  const currentBalance = (vault.initialBalance || 0) + totalInflow - totalOutflow;
  return { rows, totalInflow, totalOutflow, currentBalance };
}

// Deposits happen at month end, starting this month. Compare local calendar dates.
export function savingsGoal(balance: number, target: number, deadline: string | undefined,
  scale: number, today = new Date()) {
  const saved = Math.round(balance * scale);
  const goal = Math.round(target * scale);
  const gap = Math.max(0, goal - saved);
  const percent = goal > 0 ? Math.min(100, Math.max(0, Math.floor(saved * 100 / goal))) : 0;
  const monthEnd = (count: number) => new Date(today.getFullYear(), today.getMonth() + count, 0);
  const due = deadline ? new Date(deadline + 'T00:00:00') : null;
  let deposits = 0;
  if (due && Number.isFinite(due.getTime())) {
    const months = (due.getFullYear() - today.getFullYear()) * 12 + due.getMonth() - today.getMonth();
    deposits = Math.max(0, months + Number(monthEnd(months + 1) <= due));
  }
  const monthly = (count: number) => Math.ceil(gap / count) / scale;
  return { percent, remaining: gap / scale, deposits, monthly, monthEnd };
}
