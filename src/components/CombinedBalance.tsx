import { useState } from 'react';
import { ChevronDown, ChevronUp, Wallet } from 'lucide-react';
import { useAccounts } from '../context/AccountContext';
import { formatCurrency } from '../config/currencyConfig';
import { groupBalances, type BalanceMap, type DashboardPreferences } from '../utils/accountBalances';

export interface BalanceProps {
  balances: BalanceMap;
  preferences: DashboardPreferences;
  retryBalances: () => void;
}

export function CombinedBalance({ balances, preferences, retryBalances }: BalanceProps) {
  const { accounts } = useAccounts();
  const [expanded, setExpanded] = useState(false);
  const groups = groupBalances(accounts, balances, preferences.excluded);
  const count = groups.reduce((n, group) => n + group.entries.length, 0);
  return <div className="combined-balance">
    <h2><Wallet size={19}/> Total balance <small>{count} {count === 1 ? 'account' : 'accounts'}</small></h2>
    {!count && <p>Choose accounts in Settings → Dashboard to see a total.</p>}
    {groups.map(({ currency, total, entries }) => <div className="currency-group" key={currency}>
      {total == null
        ? <p role="status">{currency} · {total === null ? 'Balance unavailable' : 'Loading balance…'}</p>
        : <strong className="balance-number">{formatCurrency(total, currency)}</strong>}
      {entries.length > 1 && entries[0].share !== null && <div className="balance-strip" aria-hidden="true">
        {entries.map(({ account, share }) => !!share && <i key={account.id}
          style={{ background: account.color, flex: share }} />)}
      </div>}
      {expanded && <ul>
        {entries.map(({ account, amount, share }) => <li key={account.id}>
          <i style={{ background: account.color }}/><span>{account.name}</span>
          <b>{amount == null || !Number.isFinite(amount) ? '—' : formatCurrency(amount, currency)}</b>
          {share !== null && <small>{Math.round(share * 100)}%</small>}
        </li>)}
      </ul>}
    </div>)}
    {groups.some(group => group.total === null) && <button onClick={retryBalances}>Retry balances</button>}
    {count > 0 && <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? <>Hide breakdown <ChevronUp size={15}/></> : <>View breakdown <ChevronDown size={15}/></>}
    </button>}
  </div>;
}
