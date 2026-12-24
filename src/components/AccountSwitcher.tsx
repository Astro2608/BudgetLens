import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronRight, Pencil, Plus, Settings2, X } from 'lucide-react';
import { useAccounts } from '../context/AccountContext';
import type { AccountVault, SubAccountVault } from '../types/account';
import type { BalanceMap } from '../utils/accountBalances';
import { formatCurrency } from '../config/currencyConfig';
import { AccountModal } from './AccountModal';
import './accounts.css';

export type Destination = { accountId: string } & (
  { action: 'account' | 'create' } | { action: 'vault' | 'edit'; vault: SubAccountVault }
);

export interface SwitcherProps {
  open: boolean;
  activeVault?: SubAccountVault;
  balances: BalanceMap;
  retryBalances: () => void;
  onSelect: (destination: Destination) => void;
  onOpenChange: (open: boolean) => void;
}

function Badge({ item }: { item: AccountVault | SubAccountVault }) {
  return <span className="material-symbols-outlined picker-badge" aria-hidden="true"
    style={{ color: item.color, backgroundColor: item.color + '1c' }}>{item.icon}</span>;
}

function countLabel(count: number) {
  return count + (count === 1 ? ' vault' : ' vaults');
}

export function AccountSwitcher({ open, activeVault, balances, retryBalances, onSelect, onOpenChange }: SwitcherProps) {
  const { accounts, subAccounts, activeAccount, createAccount, updateAccount, deleteAccount } = useAccounts();
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  const [editor, setEditor] = useState<AccountVault | 'new' | null>(null);
  const current = activeVault ?? activeAccount;
  const children = (id: string) => subAccounts.filter(v => v.parentAccountId === id);
  const money = (id: string, currency: string) => {
    const amount = balances[id];
    if (amount === undefined) return '…';
    return amount != null && Number.isFinite(amount) ? formatCurrency(amount, currency) : 'Unavailable';
  };

  useLayoutEffect(() => {
    if (!open) return;
    const selected = dialog.current?.querySelector<HTMLElement>('[aria-current="page"]')
      ?? dialog.current?.querySelector<HTMLElement>('[data-selected="true"] .picker-account');
    selected?.focus();
  }, [open, manage]);

  function show(trigger: HTMLButtonElement) {
    const sheet = dialog.current!;
    sheet.style.setProperty('--anchor', trigger.getBoundingClientRect().left + 'px');
    sheet.style.setProperty('--below', trigger.getBoundingClientRect().bottom + 8 + 'px');
    setExpanded(activeAccount.id);
    setManage(false);
    onOpenChange(true);
    sheet.showModal();
  }

  function close() {
    dialog.current?.close();
    onOpenChange(false);
  }

  function select(destination: Destination) {
    close();
    onSelect(destination);
  }

  function edit(account: AccountVault | 'new') {
    close();
    setEditor(account);
  }

  return <>
    <button type="button" className="account-switcher-trigger" aria-haspopup="dialog" aria-expanded={open}
      onClick={e => show(e.currentTarget)} title="Accounts & vaults">
      <Badge item={current}/>
      <span className="picker-label">
        <b>{current.name}</b>
        <small>{activeVault ? activeAccount.name : activeAccount.currency + ' · ' + countLabel(children(activeAccount.id).length)}</small>
      </span>
      <ChevronDown size={16}/>
    </button>
    <dialog ref={dialog} className="account-sheet" aria-label="Accounts & vaults"
      onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <header>
        {manage && <button aria-label="Back to accounts" onClick={() => setManage(false)}><ArrowLeft size={18}/></button>}
        <strong>{manage ? 'Manage accounts & vaults' : 'Accounts & vaults'}</strong>
        <button aria-label="Close accounts" onClick={close}><X size={18}/></button>
      </header>
      {open && <div className="picker-list" key={String(manage)}>
        {accounts.map(account => {
          const vaults = children(account.id);
          const expandedHere = expanded === account.id;
          const selected = activeAccount.id === account.id;
          return <div key={account.id} className="picker-group">
            <div className="picker-row" data-selected={selected}>
              <button className="picker-account" aria-current={!manage && selected && !activeVault ? 'page' : undefined}
                onClick={() => manage ? edit(account) : select({ action: 'account', accountId: account.id })}>
                <Badge item={account}/>
                <span className="picker-label">
                  <b>{account.name}</b>
                  <small>{money(account.id, account.currency)} · {countLabel(vaults.length)}</small>
                </span>
                {manage ? <Pencil size={15} aria-label="Edit account"/> : selected && <Check size={16}/>}
              </button>
              <button className="picker-expand" aria-label={'Vaults in ' + account.name} aria-expanded={expandedHere}
                onClick={() => setExpanded(expandedHere ? null : account.id)}>
                {expandedHere ? <ChevronDown size={18}/> : <ChevronRight size={18}/>}
              </button>
            </div>
            {expandedHere && <div className="picker-children">
              {vaults.map(vault => <button key={vault.id} aria-current={!manage && activeVault?.id === vault.id ? 'page' : undefined}
                onClick={() => select({ action: manage ? 'edit' : 'vault', accountId: account.id, vault })}>
                <Badge item={vault}/><span>{vault.name}</span>
                {manage ? <Pencil size={15} aria-label="Edit vault"/> : <small>{money(vault.id, account.currency)}</small>}
              </button>)}
              <button className="picker-add" onClick={() => select({ action: 'create', accountId: account.id })}>
                <Plus size={16}/> Add vault
              </button>
            </div>}
          </div>;
        })}
        {accounts.some(a => balances[a.id] === null) && <button onClick={retryBalances}>Retry unavailable balances</button>}
      </div>}
      <footer>
        <button className="picker-add" onClick={() => edit('new')}><Plus size={17}/> Add account</button>
        {!manage && <button onClick={() => setManage(true)}><Settings2 size={17}/> Manage accounts &amp; vaults</button>}
      </footer>
    </dialog>
    {editor && <AccountModal isOpen mode={editor === 'new' ? 'create' : 'edit'}
      accountToEdit={editor === 'new' ? null : editor} onClose={() => setEditor(null)}
      onCreate={async data => { await createAccount(data); }} onUpdate={updateAccount}
      onDelete={async id => { await deleteAccount(id); }} canDelete={accounts.length > 1}/>}
  </>;
}
