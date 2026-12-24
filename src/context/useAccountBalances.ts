import { useEffect, useMemo, useState } from 'react';
import { useAccounts } from './AccountContext';
import { readAccountLedger } from '../utils/accountLedger';
import { accountBalances, type BalanceMap } from '../utils/accountBalances';
import type { Transaction } from '../types/finance';

export function useAccountBalances(enabled: boolean, rows: Transaction[], opening: number) {
  const { accounts, activeAccount, subAccounts } = useAccounts();
  const [others, setOthers] = useState<BalanceMap>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const inactive = accounts.filter(account => account.id !== activeAccount.id);
    // Keep only computed amounts in memory for inactive accounts.
    async function load(id: string): Promise<BalanceMap> {
      try {
        const ledger = await readAccountLedger(id);
        return accountBalances(id, ledger.rows, ledger.opening, subAccounts);
      } catch {
        return { [id]: null };
      }
    }
    Promise.all(inactive.map(account => load(account.id))).then(results => {
      if (!cancelled) setOthers(Object.assign({}, ...results));
    });
    return () => { cancelled = true; };
  }, [accounts, activeAccount.id, subAccounts, enabled, attempt]);

  const live = useMemo(() => enabled ? accountBalances(activeAccount.id, rows, opening, subAccounts) : {},
    [activeAccount.id, rows, opening, subAccounts, enabled]);
  return { balances: { ...others, ...live }, retryBalances: () => { setOthers({}); setAttempt(n => n + 1); } };
}
