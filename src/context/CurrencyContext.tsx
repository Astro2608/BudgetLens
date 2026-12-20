import { useAccounts } from './AccountContext';
import { formatCurrency as format, getCurrencyInfo } from '../config/currencyConfig';

// One ledger has one denomination. Merchant text must never relabel a balance.
export function useCurrency() {
  const { activeAccount } = useAccounts();
  const currencyInfo = getCurrencyInfo(activeAccount.currency);
  return {
    currencyCode: currencyInfo.code,
    currencyInfo,
    formatCurrency: (amount: number, forceSign = false) => format(amount, currencyInfo.code, forceSign),
  };
}
