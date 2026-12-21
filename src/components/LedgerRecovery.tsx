import { useState } from 'react';
import { useAccounts } from '../context/AccountContext';
import { downloadLedgerBackup, parseLedgerBackup, type LedgerBackup } from '../utils/accountBackup';
import type { Transaction } from '../types/finance';

interface Props {
  transactions: Transaction[];
  openingBalance: number;
  saveState: 'saving' | 'saved' | 'failed';
}

export function LedgerRecovery({ transactions, openingBalance, saveState }: Props) {
  const { activeAccount, createAccount } = useAccounts();
  const [preview, setPreview] = useState<LedgerBackup>();
  const [paste, setPaste] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const snapshot = (): LedgerBackup => ({
    format: 'budgetlens-ledger', version: 1, createdAt: new Date().toISOString(),
    accountName: activeAccount.name, currency: activeAccount.currency,
    openingBalance, transactions,
  });
  async function readBackup(source: File | string) {
    setBusy(true);
    setPreview(undefined);
    setMessage('');
    try {
      const content = typeof source === 'string' ? new Blob([source]) : source;
      if (content.size > 25 * 1024 * 1024) throw new Error('Choose a backup smaller than 25 MB.');
      setPreview(parseLedgerBackup(await content.text()));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not read backup.');
    } finally {
      setBusy(false);
    }
  }

  async function recover(backup: LedgerBackup) {
    setBusy(true);
    try {
      await createAccount({
        name: backup.accountName + ' (restored)',
        currency: backup.currency,
        initialBalance: backup.openingBalance,
      }, backup.transactions.map(({loanAllocations: _links, ...row}) => row));
    } catch {
      setMessage('Could not save the copy. Check available space and try again.');
      setBusy(false);
    }
  }

  return <section className="goal-plan">
    <h2>Ledger backup & recovery</h2>
    <p>Download the transactions and opening balance for {activeAccount.name} ({activeAccount.currency}).
      Category settings, loans, savings goals and account history are excluded.
      This JSON file contains readable financial data. Store it somewhere private.</p>
    <p role="status">{saveState === 'saved' ? 'Ledger saved on this device' :
      saveState === 'saving' ? 'Saving ledger…' : 'Save failed. Download a copy before leaving.'}</p>
    <div className="choice-row">
      <button type="button" onClick={() => {downloadLedgerBackup(snapshot());setMessage('Backup download requested.');}}>Download ledger backup</button>
      <label className="backup-file">Choose backup
        <input type="file" accept=".json,application/json" disabled={busy} onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) await readBackup(file);
        }}/>
      </label>
    </div>
    <details className="backup-paste">
      <summary>Paste backup JSON</summary>
      <textarea aria-label="Backup JSON" value={paste} disabled={busy} onChange={event => {
        setPaste(event.target.value);
        setPreview(undefined);
        setMessage('');
      }} />
      <button type="button" disabled={busy || !paste.trim()} onClick={() => readBackup(paste)}>Preview backup</button>
    </details>
    {preview && <div>
      <h3>{preview.accountName} · {preview.transactions.length} transactions</h3>
      <p>Opening balance {preview.currency} {preview.openingBalance.toLocaleString()} · Created {new Date(preview.createdAt).toLocaleString()}</p>
      <p>Your original account stays intact. The copy uses default categories and excludes loan links.</p>
      <div className="choice-row">
        <button type="button" disabled={busy || saveState !== 'saved'} onClick={() => recover(preview)}>Restore as new account</button>
        <button type="button" disabled={busy} onClick={() => setPreview(undefined)}>Cancel</button>
      </div>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
