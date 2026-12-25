import { withoutMonth } from './utils/transactionFilters';
import { QuickAddOutflows } from './components/QuickAddOutflows';
import { downloadLedgerBackup } from './utils/accountBackup';
import { LedgerRecovery } from './components/LedgerRecovery';
import { WeeklyReview } from './components/WeeklyReview';
import { RunwayPlan } from './components/RunwayPlan';
import { Highlights } from './components/Highlights';
import { SpendingInsights } from './components/SpendingInsights';
/**
 * @summary Root BudgetLens cockpit orchestrating dashboard state, financial summaries, and data syncing.
 * Manages reactive ledger state, dynamic categories, offline vault persistence, and sub-views.
 *
 * @ai-directive Strictly avoid God-class sprawl; delegate state logic and complex rendering to modular components.
 * Adhere to SOLID and DRY principles; keep root handlers clean and lean without inline business math.
 */

import React, { useState, useEffect } from 'react';
import { calculateFinanceSummary } from './utils/financeCalculator';
import { Transaction, CategoryKey, CategoryConfig, Loan, AccountHistoryEntry } from './types/finance';
import { DEFAULT_CATEGORY_CONFIGS, ensureUniqueCategoryColors } from './config/categoryConfig';

import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { QuickEntryBar } from './components/QuickEntryBar';
import { RunwaySection } from './components/RunwaySection';
import { CategoryLegend } from './components/CategoryLegend';
import { CashflowChart } from './components/CashflowChart';
import { CategoryExpenditureDonut } from './components/CategoryExpenditureDonut';
import { CSVImportZone } from './components/CSVImportZone';
import { TransactionLedger } from './components/TransactionLedger';
import { AddTransactionModal } from './components/AddTransactionModal';
import { SettingsModal } from './components/SettingsModal';
import { ResetConfirmModal, ExportFormatChoice } from './components/ResetConfirmModal';
import { WelcomeScreen } from './components/WelcomeScreen';
import { DashboardTour } from './components/DashboardTour';
import { DebtHubSection } from './components/DebtHubSection';
import { AddLoanModal } from './components/AddLoanModal';
import { ClearLoanModal } from './components/ClearLoanModal';
import { LoanClearedOverlay } from './components/LoanClearedOverlay';
import { AccountHistoryView } from './components/AccountHistoryView';
import { EditTransactionModal } from './components/EditTransactionModal';
import { SubAccountModal } from './components/SubAccountModal';
import { SubAccountView } from './components/SubAccountView';
import {
  calculateLoanAmortization,
  calculateMonthlyTargetPayment,
  buildClearedLoanHistoryEntry,
} from './utils/loanAmortization';
import { saveBatch, getAppData } from './utils/fileSystem';
import { exportToMarkdown, exportToCSV } from './utils/exportUtils';
import { useCurrency } from './context/CurrencyContext';
import { ThemeProvider } from './context/ThemeContext';
import { AccountProvider, useAccounts, getScopedKey } from './context/AccountContext';
import { readAccountLedger } from './utils/accountLedger';
import { readPreferences, savePreferences } from './utils/accountBalances';
import { useAccountBalances } from './context/useAccountBalances';
import type { Destination } from './components/AccountSwitcher';
import { DEFAULT_VAULT_ID } from './types/account';
import { upgradeExistingTransactionsWithRecurring } from './utils/recurringDetector';

import { clearAccountReports } from './health/history';
import { categoryLabels } from './health/ledger';

const FinancialHealth = React.lazy(() => import('./health/FinancialHealth').then(module => ({default:module.FinancialHealth})));

const WELCOME_KEY = 'budgetlens_welcome_done';

const STORAGE_KEY_CONFIGS = 'budgetlens_category_configs';
const STORAGE_KEY_LOANS = 'budgetlens_loans';

// Legacy keys for automatic migration
const LEGACY_STORAGE_KEY_CONFIGS = 'BudgetLens_category_configs';

interface WorkspaceProps {
  initial?: Destination;
  switchTo: (destination: Destination) => void;
}

function AppContent({ initial, switchTo }: WorkspaceProps) {
  const { activeAccount, isAccountDataLoaded, subAccounts, createSubAccount, updateSubAccount, deleteSubAccount } = useAccounts();
  const { formatCurrency } = useCurrency();
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [accountHistory, setAccountHistory] = useState<AccountHistoryEntry[]>([]);
  const [initialBalance, setInitialBalance] = useState<number>(0);
  const [categoryConfigs, setCategoryConfigs] = useState<Record<CategoryKey, CategoryConfig>>(DEFAULT_CATEGORY_CONFIGS);
  const [pace, setPace] = useState(1);
  const [section, setSection] = useState('');
  const navigate = (destination: string) => {
    setSection(destination);
    setActivePage('dashboard');
    setActiveSubAccountId(null);
    window.scrollTo(0, 0);
  };
  const [entryRequested, requestEntry] = useState(false);
  const startEntry = () => {
    navigate('ledger');
    requestEntry(true);
  };
  useEffect(() => {
    if (!entryRequested) return;
    document.getElementById('quick-amount')?.focus();
    requestEntry(false);
  }, [entryRequested]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [manualTour, setManualTour] = useState<boolean>(false);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAddLoanModalOpen, setIsAddLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [clearingLoan, setClearingLoan] = useState<Loan | null>(null);
  const [celebrationEntry, setCelebrationEntry] = useState<AccountHistoryEntry | null>(null);
  const [highlightedHistoryId, setHighlightedHistoryId] = useState<string | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [openBackup, setOpenBackup] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Page & Sub-account view routing
  const [activePage, setActivePage] = useState<'dashboard' | 'history' | 'subaccount'>(
    initial?.action === 'vault' ? 'subaccount' : 'dashboard'
  );
  const [activeSubAccountId, setActiveSubAccountId] = useState<string | null>(
    initial?.action === 'vault' ? initial.vault.id : null
  );
  const [vaultEditor, setVaultEditor] = useState<Destination | null>(
    initial?.action === 'create' || initial?.action === 'edit' ? initial : null
  );
  const activeSubAccount = subAccounts.find(sv => sv.id === activeSubAccountId && sv.parentAccountId === activeAccount.id);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [preferences, setPreferences] = useState(readPreferences);
  const { balances, retryBalances } = useAccountBalances(
    isDataLoaded && (switcherOpen || preferences.combined), transactions, initialBalance
  );

  const selectDestination = (destination: Destination) => {
    if (destination.accountId !== activeAccount.id) {
      switchTo(destination);
    } else if (destination.action === 'edit' || destination.action === 'create') {
      setVaultEditor(destination);
    } else if (destination.action === 'vault') {
      setSection('');
      setActiveSubAccountId(destination.vault.id);
      setActivePage('subaccount');
    } else {
      navigate('');
    }
    window.scrollTo(0, 0);
  };

  // First-run welcome modal — persisted in localStorage so it only shows once
  const [showWelcome, setShowWelcome] = useState<boolean>(
    () => localStorage.getItem(WELCOME_KEY) !== 'true'
  );

  const handleWelcomeDismiss = () => {
    localStorage.setItem(WELCOME_KEY, 'true');
    setShowWelcome(false);
  };

  const handleWelcomeStartTour = () => {
    localStorage.setItem(WELCOME_KEY, 'true');
    setShowWelcome(false);
    setManualTour(true);
  };


  const [loadFailed, setLoadFailed] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [retry, setRetry] = useState(0);

  // 1. Load from IndexedDB whenever activeAccount changes with automatic healing & migration
  useEffect(() => {
    if (!isAccountDataLoaded) return;

    let isMounted = true;
    const loadData = async () => {
      try {
        const loansKey = getScopedKey('loans', activeAccount.id);
        const historyKey = getScopedKey('history', activeAccount.id);
        const confKey = getScopedKey('conf', activeAccount.id);
        const { rows, opening } = await readAccountLedger(activeAccount.id);
        if (!isMounted) return;
        setTransactions(rows.length ? upgradeExistingTransactionsWithRecurring(rows) : []);
        setInitialBalance(opening);

        let savedLoans = await getAppData(loansKey);
        if (!savedLoans && activeAccount.id === DEFAULT_VAULT_ID) {
          savedLoans = await getAppData(STORAGE_KEY_LOANS);
        }
        if (isMounted) {
          if (savedLoans != null && !Array.isArray(savedLoans)) throw new Error('Invalid loans');
          setLoans(savedLoans ?? []);
        }

        const savedHistory = await getAppData(historyKey);
        if (isMounted) {
          if (savedHistory != null && !Array.isArray(savedHistory)) throw new Error('Invalid history');
          setAccountHistory(savedHistory ?? []);
        }

        let savedConf = await getAppData(confKey);
        if (!savedConf && activeAccount.id === DEFAULT_VAULT_ID) {
          savedConf = await getAppData(STORAGE_KEY_CONFIGS) || await getAppData(LEGACY_STORAGE_KEY_CONFIGS);
        }
        if (savedConf) {
          // Merge with DEFAULT_CATEGORY_CONFIGS to ensure General Expenses exists
          const mergedConf = { ...DEFAULT_CATEGORY_CONFIGS, ...savedConf };
          // Migrate old default colors if they were untouched defaults
          if (mergedConf.Salary && (mergedConf.Salary.color === '#3b82f6' || !mergedConf.Salary.color)) {
            mergedConf.Salary.color = '#10b981';
          }
          if (mergedConf.Transport && mergedConf.Transport.color === '#10b981') {
            mergedConf.Transport.color = '#0284c7';
          }
          if (mergedConf.Bills && !mergedConf.Bills.color) {
            mergedConf.Bills.color = '#ef4444';
          }
          if (isMounted) setCategoryConfigs(ensureUniqueCategoryColors(mergedConf));
        } else {
          if (isMounted) setCategoryConfigs(DEFAULT_CATEGORY_CONFIGS);
        }

        if (!isMounted) return;
        setIsDataLoaded(true);
      } catch (error) {
        console.error('Could not open account', error);
        if (isMounted) setLoadFailed(true);
      }
    };
    loadData();

    return () => {
      isMounted = false;
    };
  }, [activeAccount.id, isAccountDataLoaded]);

  // Subtle visual feedback toast notification state
  const [toast, setToast] = useState<{
    id: string;
    title: string;
    amount: number;
    type: 'income' | 'expense' | 'savings';
    category: string;
  } | null>(null);

  const showToast = (title: string, amount: number, type: 'income' | 'expense' | 'savings', category: string) => {
    setToast({ id: `${Date.now()}`, title, amount, type, category });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast(null);
    }, 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (saveState === 'saved') return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveState]);

  // The keyed workspace starts fresh for every account. Opening one never writes it.
  const hydrated = React.useRef(false);
  useEffect(() => {
    if (!isDataLoaded) return;
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    let current = true;
    const key = (part: string) => getScopedKey(part, activeAccount.id);
    setSaveState('saving');
    saveBatch({
      [key('txs')]: transactions,
      [key('loans')]: loans,
      [key('history')]: accountHistory,
      [key('bal')]: initialBalance,
      [key('conf')]: categoryConfigs,
    }).then(() => {
      if (current) setSaveState('saved');
    }).catch(error => {
      console.error('Local save failed', error);
      if (current) setSaveState('failed');
    });
    return () => { current = false; };
  }, [isDataLoaded, activeAccount.id, transactions, loans, accountHistory, initialBalance, categoryConfigs, retry]);

  // Compute live financial summary using dynamic baseline & category configs
  const summary = calculateFinanceSummary(transactions, initialBalance, categoryConfigs);

  const [undoEntry, setUndoEntry] = useState<{
    before: Transaction[]; after: Transaction[]; verb: string; tx: Transaction;
  }>();
  const changeEntry = (after: Transaction[], verb: string, tx: Transaction) => {
    setUndoEntry({before: transactions, after, verb, tx});
    setTransactions(after);
    setToast(null);
  };

  const handleAddTransaction = (newTx: Omit<Transaction, 'id'>) => {
    const tx: Transaction = {
      ...newTx,
      id: `tx-${Date.now()}`
    };
    changeEntry([tx, ...transactions], 'Added', tx);
  };

  const [lastImport, setLastImport] = useState<{ before: Transaction[]; after: Transaction[]; removedMonth?:string } | null>(null);
  const deleteMonth = (month:string) => {
    const after = withoutMonth(transactions,month);
    const count = transactions.length-after.length;
    if (!count || !window.confirm(`Delete all ${count} entries for ${month} in ${activeAccount.name}? This includes income, expenses, savings and manual entries on every page. You can undo before the next ledger change or refresh.`)) return;
    setLastImport({before:transactions,after,removedMonth:month});
    setTransactions(after);
  };
  const handleImportTransactions = (importedTxs: Transaction[]) => {
    const after = upgradeExistingTransactionsWithRecurring([...importedTxs, ...transactions]);
    setLastImport({ before: transactions, after });
    setTransactions(after);
    const net = calculateFinanceSummary(importedTxs).totalBalance;
    showToast(`Imported ${importedTxs.length} Transactions`, net, net < 0 ? 'expense' : 'income', 'Net change');
  };

  const handleAddBatchTransactions = (newTxs: Omit<Transaction, 'id'>[]) => {
    if (newTxs.length === 0) return;
    const timestamp = Date.now();
    const created: Transaction[] = newTxs.map((t, idx) => ({
      ...t,
      id: `tx-backtrack-${timestamp}-${idx}`
    }));
    setTransactions((prev) => [...created, ...prev]);
    const totalAmt = created.reduce((sum, t) => sum + t.amount, 0);
    showToast(`Logged ${created.length} Historical Payments`, totalAmt, 'expense', 'Loan Catch-Up');
  };

  const handleDeleteTransaction = (id: string) => {
    const row = transactions.find(t => t.id === id);
    if (row) changeEntry(transactions.filter(t => t.id !== id), 'Deleted', row);
  };

  const handleUpdateTransaction = (updatedTx: Transaction) => {
    const updatedList = transactions.map((t) => (t.id === updatedTx.id ? updatedTx : t));
    changeEntry(updatedList, 'Updated', updatedTx);
  };

  const handleAddLoan = (loan: Omit<Loan, 'id'>) => {
    const newLoan: Loan = { ...loan, id: Date.now().toString() };
    setLoans((prev) => {
      const updated = [...prev, newLoan];
      return updated;
    });
    showToast(newLoan.name, newLoan.initialPrincipal, 'expense', 'Loan Added');
  };

  const handleUpdateLoan = (updatedLoan: Loan) => {
    setLoans((prev) => {
      const updated = prev.map(l => (l.id === updatedLoan.id ? updatedLoan : l));
      return updated;
    });
    showToast(updatedLoan.name, updatedLoan.initialPrincipal, 'income', 'Loan Updated');
  };

  const handleConfirmClearLoan = (loan: Loan, clearedDate: string, note?: string) => {
    const monthlyTarget = calculateMonthlyTargetPayment(loan);
    const amortization = calculateLoanAmortization(loan, transactions, loans, monthlyTarget);
    const entry = buildClearedLoanHistoryEntry(loan, activeAccount.id, amortization, clearedDate, note);

    setLoans((prev) => {
      const updated = prev.filter(l => l.id !== loan.id);
      return updated;
    });

    setAccountHistory((prev) => {
      const updated = [entry, ...prev];
      return updated;
    });

    setClearingLoan(null);
    setCelebrationEntry(entry);
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setAccountHistory((prev) => {
      const updated = prev.filter(e => e.id !== id);
      return updated;
    });
  };

  const handleDeleteLoan = (id: string) => {
    setLoans((prev) => {
      const updated = prev.filter(l => l.id !== id);
      return updated;
    });
  };

  const handleLinkTransactionsToLoan = (transactionIds: string[], loan: Loan) => {
    const updatedList = transactions.map(tx => {
      if (!transactionIds.includes(tx.id)) return tx;
      const existingTags = tx.tags || [];
      const newTags = existingTags.includes(loan.linkedTag)
        ? existingTags
        : [...existingTags, loan.linkedTag];
      const newAllocations = {
        ...(tx.loanAllocations || {}),
        [loan.id]: tx.amount
      };
      return {
        ...tx,
        tags: newTags,
        loanAllocations: newAllocations
      };
    });
    setTransactions(updatedList);
    showToast(
      `Linked ${transactionIds.length} payment${transactionIds.length > 1 ? 's' : ''} to ${loan.name}`,
      0,
      'expense',
      `#${loan.linkedTag}`
    );
  };

  const exportBeforeReset = (format: ExportFormatChoice) => {
    if (format === 'json') {
      downloadLedgerBackup({
        format: 'budgetlens-ledger', version: 1, createdAt: new Date().toISOString(),
        accountName: activeAccount.name, currency: activeAccount.currency,
        openingBalance: initialBalance, transactions,
      });
      return;
    }
    const dateStr = new Date().toISOString().split('T')[0];
    const safeName = activeAccount.name.replace(/[^a-zA-Z0-9_-]/g, '_');

    const file = 'budgetlens_' + safeName + '_export_' + dateStr + '.' + format;
    if (format === 'csv') exportToCSV(transactions, file);
    else exportToMarkdown(transactions, activeAccount.currency, file);
  };

  const [presetVersion, resetPresets] = useState(0);
  const resetLedger = () => {
    try { clearAccountReports(activeAccount.id); }
    catch { alert('Could not clear saved reports. Check browser storage before resetting.'); return; }
    resetPresets(n => n + 1);
    setUndoEntry(undefined);
    setLastImport(null);
    try { localStorage.removeItem(getScopedKey('quicklog_amounts', activeAccount.id)); } catch { /* optional cache */ }
    navigate('');
    setTransactions([]);
    setLoans([]);
    setAccountHistory([]);
    setInitialBalance(0);
    setCategoryConfigs(DEFAULT_CATEGORY_CONFIGS);

    setIsResetModalOpen(false);

    setToast(null);
  };

  // Show a themed loading splash while IndexedDB hydrates — prevents blank flash in all browsers
  if (loadFailed) return <main role="alert">Could not read this account. <button onClick={() => location.reload()}>Retry</button></main>;
  if (!isDataLoaded) {
    return (
      <div style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: '#0f172a',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '1.25rem',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        zIndex: 99999,
      }}>
        <div style={{
          width: '52px',
          height: '52px',
          borderRadius: '14px',
          background: 'linear-gradient(135deg, #10b981 0%, #0284c7 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 0 28px rgba(16,185,129,0.35)',
        }}>
          <span className="material-symbols-outlined" style={{ fontSize: '28px', color: '#fff' }}>monitoring</span>
        </div>
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: '#f1f5f9', fontSize: '15px', fontWeight: 700, margin: '0 0 4px' }}>BudgetLens</p>
          <p style={{ color: '#64748b', fontSize: '12px', margin: 0 }}>Loading your data…</p>
        </div>
        <div style={{
          width: '120px',
          height: '3px',
          borderRadius: '99px',
          backgroundColor: '#1e293b',
          overflow: 'hidden',
        }}>
          <div style={{
            height: '100%',
            borderRadius: '99px',
            background: 'linear-gradient(90deg, #10b981, #0284c7)',
            animation: 'budgetlensLoad 1.4s ease-in-out infinite',
          }} />
        </div>
        <style>{`
          @keyframes budgetlensLoad {
            0% { width: 0%; margin-left: 0; }
            50% { width: 70%; margin-left: 15%; }
            100% { width: 0%; margin-left: 100%; }
          }
        `}</style>
      </div>
    );
  }

  return (
    <div className={menuOpen ? 'app-layout menu-open' : 'app-layout'} onKeyDown={e => { if (e.key === 'Escape') setMenuOpen(false); }}>
      {menuOpen && <button className="nav-shade" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
      {saveState === 'failed' && <div role="alert" className="save-error">
        Changes are only in memory. Retry before leaving this account.
        <button onClick={() => setRetry(n => n + 1)}>Retry save</button>
        <button onClick={() => exportToCSV(transactions)}>Export transactions</button>
      </div>}
      {/* First-run welcome screen — shown once on fresh install */}
      {showWelcome && (
        <WelcomeScreen
          onEntry={() => { handleWelcomeDismiss(); startEntry(); }}
          onDismiss={handleWelcomeDismiss}
          onImport={() => { handleWelcomeDismiss(); setIsImportModalOpen(true); }}
          onStartTour={handleWelcomeStartTour}
        />
      )}
      
      {manualTour && <DashboardTour finish={page => {
        setManualTour(false);
        if (page === 'backup') {
          setOpenBackup(true);
          setIsSettingsOpen(true);
        } else if (page === 'ledger') startEntry();
        else if (page) navigate(page);
      }}/>}

      {/* Sidebar */}
      <Sidebar
        inactive={showWelcome}
        section={section}
        navigate={navigate}
        closeMenu={() => setMenuOpen(false)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        activePage={activePage}
        historyCount={accountHistory.length}
        onNavigateDashboard={() => {
          setSection('');
          setActiveSubAccountId(null);
          setActivePage('dashboard');
        }}
        onNavigateHistory={() => {
          setActiveSubAccountId(null);
          setActivePage('history');
        }}
      />

      {/* Main Wrapper */}
      <div className="main-wrapper" inert={showWelcome}>
        {/* Workspace controls */}
        <Header saving={saveState !== "saved"}
          switcher={{ open: switcherOpen, activeVault: activeSubAccount, balances, retryBalances, onSelect: selectDestination, onOpenChange: setSwitcherOpen }}
          onMenu={() => setMenuOpen(true)}
          onStartTour={() => setManualTour(true)}
        />

        {/* Workspace Content */}
        <main className="workspace-content">
          {lastImport?.after === transactions && <div className="undo-import" role="status">
            {lastImport.removedMonth ? `Deleted ${lastImport.before.length-lastImport.after.length} entries for ${lastImport.removedMonth}` : `Imported ${lastImport.after.length-lastImport.before.length} entries`}
            <button onClick={() => { setTransactions(lastImport.before); setLastImport(null); }}>{lastImport.removedMonth?'Undo deletion':'Undo import'}</button>
            <button aria-label="Dismiss notice" onClick={() => setLastImport(null)}>×</button>
          </div>}
          {/* ── Account History View ── */}
          {activePage === 'history' ? (
            <AccountHistoryView
              entries={accountHistory}
              highlightedEntryId={highlightedHistoryId}
              onClearHighlight={() => setHighlightedHistoryId(null)}
              onBack={() => setActivePage('dashboard')}
              onDeleteEntry={handleDeleteHistoryEntry}
            />
          ) : activePage === 'subaccount' && activeSubAccount ? (
            <SubAccountView key={activeSubAccount.id}
              subAccount={activeSubAccount}
              transactions={transactions}
              categoryConfigs={categoryConfigs}
              onBack={() => { setActiveSubAccountId(null); setActivePage('dashboard'); }}
              onEdit={() => setVaultEditor({ accountId: activeAccount.id, action: 'edit', vault: activeSubAccount })}
              onAddTransaction={handleAddTransaction}
            />
          ) : section === 'health' ? (
            <React.Suspense fallback={<p role="status">Opening financial health…</p>}>
              <FinancialHealth saved={saveState === 'saved'} active={{
                id:activeAccount.id, currency:activeAccount.currency, name:activeAccount.name,
                rows:transactions, opening:initialBalance, loans, labels:categoryLabels(categoryConfigs)
              }}/>
            </React.Suspense>
          ) : (
            <>

            {section && <div className="section-tools">
              <button onClick={() => navigate('')}>← Overview</button>
              <div className="cash-actions">
                <button onClick={() => setIsImportModalOpen(true)}>Import statement</button>
                <button onClick={() => setIsAddModalOpen(true)}>+ Add transaction</button>
              </div>
            </div>}
            {!section && <>
              <div className="tour-hero">
                <HeroSection
                  choice={pace} select={setPace}
                  onPlan={() => navigate('runway-section')}
                  saveState={saveState}
                  summary={summary}
                  preferences={preferences} balances={balances} retryBalances={retryBalances}
                  onAdd={() => setIsAddModalOpen(true)}
                  onScrollToImport={() => setIsImportModalOpen(true)}
                />
              </div>

              <QuickAddOutflows key={presetVersion} categoryConfigs={categoryConfigs} onQuickAdd={handleAddTransaction}/>
              {summary.lastRecordedDate && <SpendingInsights key={activeAccount.id} rows={transactions}
                asOf={summary.lastRecordedDate} categories={categoryConfigs} edit={setEditingTransaction}/>}
              <Highlights navigate={navigate} rows={transactions} categories={categoryConfigs} edit={setEditingTransaction}
                add={() => setIsAddModalOpen(true)} upload={() => setIsImportModalOpen(true)}/>
            </>}
            {!section && <WeeklyReview rows={transactions} summary={summary} open={() => navigate('ledger')}/>}
            {section === 'ledger' &&
              <QuickEntryBar transactions={transactions} summary={summary} onAddTransaction={handleAddTransaction} categoryConfigs={categoryConfigs}/>}
            {section === 'ledger' && <div id="ledger" className="tour-ledger">
              <TransactionLedger
                onDeleteMonth={deleteMonth}
                transactions={transactions}
                categoryConfigs={categoryConfigs}
                onEditTransaction={(tx) => setEditingTransaction(tx)}
                onDeleteTransaction={handleDeleteTransaction}
              />
            </div>}
            {(section === 'cashflow') && <div id="cashflow" className="tour-chart">
              <CashflowChart
                onEdit={setEditingTransaction}
                onDelete={handleDeleteTransaction}
                transactions={transactions}
                categoryConfigs={categoryConfigs}
              />
            </div>}
            {(section === 'breakdown') && <>
              <div id="breakdown" className="tour-donut">
                <CategoryExpenditureDonut
                  transactions={transactions}
                  categoryConfigs={categoryConfigs}
                />
              </div>
                <CategoryLegend
                  categoryConfigs={categoryConfigs}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                />
            </>}
            {section === 'runway-section' && <>
              <RunwayPlan key={activeAccount.id} pace={pace} setPace={setPace} rows={transactions} summary={summary}/>
              <RunwaySection
              totalBalance={summary.totalBalance}
              overallMonthlyBurn={summary.overallMonthlyBurn}
              overallRunwayMonths={summary.overallRunwayMonths}
              categoryRunways={summary.categoryRunways}
              hasMinimumData={summary.hasMinimumDataForRunway}
              daysRecorded={summary.daysRecorded}
            />
            </>}
            {section === 'debt' && <div id="debt">
              <DebtHubSection
                loans={loans}
                transactions={transactions}
                categoryConfigs={categoryConfigs}
                historyCount={accountHistory.length}
                onAddLoanClick={() => { setEditingLoan(null); setIsAddLoanModalOpen(true); }}
                onEditLoan={(loan) => { setEditingLoan(loan); setIsAddLoanModalOpen(true); }}
                onClearLoan={(loan) => setClearingLoan(loan)}
                onDeleteLoan={handleDeleteLoan}
                onOpenHistory={() => {
                  setActiveSubAccountId(null);
                  setActivePage('history');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onLinkTransactions={handleLinkTransactionsToLoan}
                onAddBatchTransactions={handleAddBatchTransactions}
              />
            </div>}
          </>
          )}
        </main>
      </div>

      {/* Record Transaction Modal */}
      <AddTransactionModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddTransaction={handleAddTransaction}
        categoryConfigs={categoryConfigs}
        loans={loans}
      />

      {/* Edit Transaction Modal */}
      {editingTransaction && (
        <EditTransactionModal
          isOpen={Boolean(editingTransaction)}
          transaction={editingTransaction}
          onClose={() => setEditingTransaction(null)}
          onSave={handleUpdateTransaction}
          categoryConfigs={categoryConfigs}
          loans={loans}
        />
      )}

      {/* Add / Edit Loan Modal */}
      <AddLoanModal
        isOpen={isAddLoanModalOpen}
        mode={editingLoan ? 'edit' : 'create'}
        initialLoan={editingLoan}
        onClose={() => {
          setIsAddLoanModalOpen(false);
          setEditingLoan(null);
        }}
        onAddLoan={handleAddLoan}
        onUpdateLoan={handleUpdateLoan}
      />

      {/* Mark Loan Cleared Confirmation Modal */}
      <ClearLoanModal
        isOpen={Boolean(clearingLoan)}
        loan={clearingLoan}
        transactions={transactions}
        allLoans={loans}
        onClose={() => setClearingLoan(null)}
        onConfirmClear={handleConfirmClearLoan}
      />

      {/* Executive Achievement Overlay on Loan Clearance */}
      <LoanClearedOverlay
        entry={celebrationEntry}
        onDismiss={() => setCelebrationEntry(null)}
        onViewHistory={(entryId) => {
          setCelebrationEntry(null);
          setHighlightedHistoryId(entryId);
          setActiveSubAccountId(null);
          setActivePage('history');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Sub-Account Vault Create / Edit Modal */}
      {vaultEditor && <SubAccountModal
        isOpen
        mode={vaultEditor.action === 'edit' ? 'edit' : 'create'}
        subAccount={vaultEditor.action === 'edit' ? vaultEditor.vault : null}
        categoryConfigs={categoryConfigs}
        onClose={() => setVaultEditor(null)}
        onCreate={async input => {
          const vault = await createSubAccount(activeAccount.id, input);
          selectDestination({ accountId: activeAccount.id, action: 'vault', vault });
        }}
        onUpdate={updateSubAccount}
        onDelete={async id => {
          await deleteSubAccount(id);
          if (activeSubAccountId === id) navigate('');
        }}
      />}

      {/* Settings Modal */}
      <SettingsModal
        openBackup={openBackup}
        preferences={preferences}
        onSavePreferences={next => { savePreferences(next); setPreferences(next); }}
        isOpen={isSettingsOpen}
        onClose={() => { setIsSettingsOpen(false); setOpenBackup(false); }}
        categoryConfigs={categoryConfigs}
        onSaveCategoryConfigs={setCategoryConfigs}
        initialBalance={initialBalance}
        onSaveInitialBalance={setInitialBalance}
        recovery={<LedgerRecovery key={activeAccount.id} transactions={transactions} openingBalance={initialBalance}
          saveState={saveState} />}

        onResetWorkspace={() => { setOpenBackup(false); setIsSettingsOpen(false); setIsResetModalOpen(true); }}
      />

      {isResetModalOpen && <ResetConfirmModal
        saved={saveState === 'saved'}
        onClose={() => setIsResetModalOpen(false)}
        onExport={exportBeforeReset}
        onConfirmReset={resetLedger}
        transactionsCount={transactions.length}
        totalBalance={summary.totalBalance}
      />}

      {/* On-Demand Statement & File Import Modal */}
      {isImportModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem'
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsImportModalOpen(false);
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '860px',
              maxHeight: '92vh',
              overflowY: 'auto',
              borderRadius: 'var(--radius-xl)',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
            }}
          >
            <CSVImportZone key={activeAccount.id}
              onImportTransactions={(txs) => {
                handleImportTransactions(txs);
                setIsImportModalOpen(false);
              }}
              existingTransactions={transactions}
              categoryConfigs={categoryConfigs}
              onUpdateCategoryConfigs={setCategoryConfigs}
              onClose={() => setIsImportModalOpen(false)}
            />
          </div>
        </div>
      )}

      {undoEntry?.after === transactions && !toast && <div className="entry-notice" role="status" key={undoEntry.tx.id + undoEntry.verb}>
        <span className={'entry-symbol ' + undoEntry.tx.type} aria-hidden="true">
          {undoEntry.tx.type === 'expense' ? '↗' : undoEntry.tx.type === 'income' ? '↙' : '='}
        </span>
        <div><strong>{undoEntry.verb} {undoEntry.tx.type} · {formatCurrency(undoEntry.tx.amount)}</strong>
          <small>{undoEntry.tx.title}</small></div>
        <button onClick={() => { setTransactions(undoEntry.before); setUndoEntry(undefined); }}>Undo</button>
        <button aria-label="Dismiss change" onClick={() => setUndoEntry(undefined)}>×</button>
      </div>}
      {/* Subtle Visual Feedback Toast Notification */}
      {toast && (
        <div
          key={toast.id}
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 999,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '10px 16px',
            backgroundColor: 'var(--bg-card)',
            borderRadius: 'var(--radius-xl)',
            boxShadow: 'var(--shadow-xl)',
            border: '1px solid var(--border-card)',
            animation: 'toastSlideUp 260ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
            pointerEvents: 'none'
          }}
        >
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              backgroundColor: toast.type === 'income' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
              color: toast.type === 'income' ? 'var(--color-primary)' : '#ef4444',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
              {toast.type === 'income' ? 'arrow_downward' : 'check'}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
              {toast.title}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {toast.category}
            </span>
          </div>
          <span
            style={{
              fontSize: '13px',
              fontWeight: 800,
              color: toast.type === 'income' ? 'var(--accent)' : 'var(--apricot)',
              marginLeft: '8px'
            }}
          >
            {formatCurrency(toast.amount)}
          </span>
        </div>
      )}
    </div>
  );
};

function Workspace() {
  const { activeAccount, switchAccount } = useAccounts();
  // Carry the destination across a keyed remount only for this switch.
  const [initial, setInitial] = useState<Destination>();
  useEffect(() => { setInitial(undefined); }, [activeAccount.id]);
  return <AppContent key={activeAccount.id} initial={initial} switchTo={destination => {
    setInitial(destination);
    switchAccount(destination.accountId);
  }} />;
}

export const App: React.FC = () => (
  <ThemeProvider>
      <AccountProvider>
        <Workspace />
      </AccountProvider>
  </ThemeProvider>
);

export default App;
