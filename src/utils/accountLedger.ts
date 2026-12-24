import { DEFAULT_VAULT_ID } from '../types/account.ts';
import type { Transaction } from '../types/finance';
import { getAppData } from './fileSystem.ts';

export const getScopedKey = (prefix: string, id: string) => `budgetlens_${prefix}_${id}`;

// Both live and read-only views must honor the original, unscoped primary ledger.
export async function readAccountLedger(id: string, read = getAppData) {
  let [rows, opening] = await Promise.all([read(getScopedKey('txs', id)), read(getScopedKey('bal', id))]);
  if (id === DEFAULT_VAULT_ID) {
    rows ??= await read('budgetlens_transactions') ?? await read('BudgetLens_transactions');
    opening ??= await read('budgetlens_initial_balance') ?? await read('BudgetLens_initial_balance');
  }
  if (rows != null && !Array.isArray(rows)) throw new Error('Invalid ledger');
  const balance = Number(opening ?? 0);
  if (!Number.isFinite(balance)) throw new Error('Invalid opening balance');
  return { rows: (rows ?? []) as Transaction[], opening: balance };
}
