import type { AccountVault, SubAccountVault } from '../types/account';
import type { Transaction } from '../types/finance';
import { ledgerTotals } from './financeCalculator.ts';
import { vaultSummary } from './savingsGoal.ts';

export interface DashboardPreferences {
  combined: boolean;
  excluded: string[];
}

const key = 'budgetlens_dashboard';
export function readPreferences(): DashboardPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (typeof saved?.combined === 'boolean' && Array.isArray(saved.excluded)) return saved;
  } catch { /* Use the single account view if the preference is missing or unreadable. */ }
  return { combined: false, excluded: [] };
}

export function savePreferences(value: DashboardPreferences) {
  localStorage.setItem(key, JSON.stringify(value));
}

export type BalanceMap = Record<string, number | null | undefined>;

export function accountBalances(id: string, rows: Transaction[], opening: number, vaults: SubAccountVault[]) {
  const balances: BalanceMap = { [id]: ledgerTotals(rows, opening).totalBalance };
  for (const vault of vaults) {
    if (vault.parentAccountId === id) balances[vault.id] = vaultSummary(vault, rows).currentBalance;
  }
  return balances;
}

export function groupBalances(accounts: AccountVault[], balances: BalanceMap, excluded: string[]) {
  const groups = new Map<string, AccountVault[]>();
  for (const account of accounts) {
    if (excluded.includes(account.id)) continue;
    const group = groups.get(account.currency) ?? [];
    group.push(account);
    groups.set(account.currency, group);
  }
  return Array.from(groups, ([currency, members]) => {
    const scale = currency === 'JPY' ? 1 : 100;
    const entries = members.map(account => ({ account, amount: balances[account.id] }));
    // Never present a partial sum as a complete balance.
    const failed = entries.some(({ amount }) => amount !== undefined && !Number.isFinite(amount));
    const pending = entries.some(({ amount }) => amount === undefined);
    const units = entries.map(({ amount }) => Math.round((amount ?? 0) * scale));
    const sum = units.reduce((a, b) => a + b, 0);
    const total = failed ? null : pending ? undefined : sum / scale;
    // A proportional bar would misrepresent debt or a zero balance.
    const showShares = total != null && sum > 0 && units.every(value => value >= 0);
    return { currency, total, entries: entries.map((entry, i) => ({
      ...entry, share: showShares ? units[i] / sum : null
    })) };
  });
}
