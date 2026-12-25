import type { AccountVault } from '../types/account';
import type { CategoryConfig } from '../types/finance';
import { DEFAULT_VAULT_ID } from '../types/account';
import { DEFAULT_CATEGORY_CONFIGS } from '../config/categoryConfig';
import { getScopedKey, readAccountLedger } from '../utils/accountLedger';
import { getAppData } from '../utils/fileSystem';
import type { Ledger } from './engine';

export function categoryLabels(categories: Record<string,CategoryConfig>) {
  return Object.fromEntries(Object.entries(categories).map(([key,c]) => [key,c.label]));
}

export async function loadLedger(account: AccountVault): Promise<Ledger> {
  const {id,name,currency} = account;
  const [ledger, storedCategories, storedLoans] = await Promise.all([
    readAccountLedger(id), getAppData(getScopedKey('conf',id)), getAppData(getScopedKey('loans',id))
  ]);
  let categories = storedCategories;
  let loans = storedLoans;
  if (id === DEFAULT_VAULT_ID) {
    categories ??= await getAppData('budgetlens_category_configs') ?? await getAppData('BudgetLens_category_configs');
    loans ??= await getAppData('budgetlens_loans');
  }
  if (loans != null && !Array.isArray(loans)) throw Error('Could not read loans.');
  return {id,name,currency,...ledger,labels:categoryLabels({...DEFAULT_CATEGORY_CONFIGS,...categories}),loans:loans ?? []};
}
