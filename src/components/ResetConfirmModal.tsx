import { useEffect, useRef, useState } from 'react';
import { useCurrency } from '../context/CurrencyContext';
import { useAccounts } from '../context/AccountContext';

export type ExportFormatChoice = 'csv' | 'md' | 'json';

interface Props {
  onClose: () => void;
  onExport: (format: ExportFormatChoice) => void;
  onConfirmReset: () => void;
  transactionsCount: number;
  totalBalance: number;
  saved: boolean;
}

export function ResetConfirmModal({ onClose, onExport, onConfirmReset, transactionsCount, totalBalance, saved }: Props) {
  const { formatCurrency } = useCurrency();
  const { activeAccount } = useAccounts();
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className="guide" ref={dialog} aria-labelledby="reset-title" onCancel={onClose}>
    <div className="guide-content">
      <h2 id="reset-title">Reset {activeAccount.name}?</h2>
      <output>{transactionsCount} transactions · Balance {formatCurrency(totalBalance)}</output>
      <p>This clears the ledger, opening balance, loans and account history, and resets category settings. Saved health reports that include this account are removed. Other ledgers stay intact.</p>
      <p>Save a copy first. Only JSON can restore the transactions and opening balance. These downloads exclude loans, history and category settings.</p>
      <div className="choice-row">
        {(['json','csv','md'] as const).map(format =>
          <button key={format} onClick={() => { onExport(format); setRequested(true); }}>
            {format === 'json' ? 'Ledger backup' : format.toUpperCase()}
          </button>)}
      </div>
      {requested && <p role="status">Download requested. Check the file before resetting.</p>}
      <label className="reset-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>
        I understand this reset cannot be undone.</label>
      {!saved && <p role="alert">Resolve pending saves before resetting.</p>}
      <footer><button onClick={onClose}>Cancel</button>
        <button className="action" disabled={!confirmed || !saved} onClick={onConfirmReset}>Reset account</button>
      </footer>
    </div>
  </dialog>;
}
