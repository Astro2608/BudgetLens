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
import { DEFAULT_VAULT_ID } from './types/account';
import { upgradeExistingTransactionsWithRecurring } from './utils/recurringDetector';

const WELCOME_KEY = 'budgetlens_welcome_done';

const STORAGE_KEY_CONFIGS = 'budgetlens_category_configs';
const STORAGE_KEY_BALANCE = 'budgetlens_initial_balance';
const STORAGE_KEY_TXS = 'budgetlens_transactions';
const STORAGE_KEY_LOANS = 'budgetlens_loans';

// Legacy keys for automatic migration
const LEGACY_STORAGE_KEY_CONFIGS = 'BudgetLens_category_configs';
const LEGACY_STORAGE_KEY_BALANCE = 'BudgetLens_initial_balance';
const LEGACY_STORAGE_KEY_TXS = 'BudgetLens_transactions';

const AppContent: React.FC = () => {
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [manualTour, setManualTour] = useState<boolean>(false);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAddLoanModalOpen, setIsAddLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [clearingLoan, setClearingLoan] = useState<Loan | null>(null);
  const [celebrationEntry, setCelebrationEntry] = useState<AccountHistoryEntry | null>(null);
  const [highlightedHistoryId, setHighlightedHistoryId] = useState<string | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Page & Sub-account view routing
  const [activePage, setActivePage] = useState<'dashboard' | 'history' | 'subaccount'>('dashboard');
  const [activeSubAccountId, setActiveSubAccountId] = useState<string | null>(null);
  const [isSubAccountModalOpen, setIsSubAccountModalOpen] = useState(false);
  const [subAccountModalMode, setSubAccountModalMode] = useState<'create' | 'edit'>('create');
  const [editingSubAccount, setEditingSubAccount] = useState<import('./types/account').SubAccountVault | null>(null);

  const activeSubAccount = activeSubAccountId
    ? subAccounts.find(sv => sv.id === activeSubAccountId) || null
    : null;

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
        const txsKey = getScopedKey('txs', activeAccount.id);
        const loansKey = getScopedKey('loans', activeAccount.id);
        const historyKey = getScopedKey('history', activeAccount.id);
        const balKey = getScopedKey('bal', activeAccount.id);
        const confKey = getScopedKey('conf', activeAccount.id);

        let savedTxs = await getAppData(txsKey);
        if (!savedTxs && activeAccount.id === DEFAULT_VAULT_ID) {
          savedTxs = await getAppData(STORAGE_KEY_TXS) || await getAppData(LEGACY_STORAGE_KEY_TXS);
        }

        if (savedTxs != null && !Array.isArray(savedTxs)) throw new Error('Invalid ledger');
        if (savedTxs && savedTxs.length > 0) {
          const upgradedTxs = upgradeExistingTransactionsWithRecurring(savedTxs);
          if (isMounted) setTransactions(upgradedTxs);
        } else {
          if (isMounted) setTransactions([]);
        }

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

        let savedBal = await getAppData(balKey);
        if ((savedBal === undefined || savedBal === null) && activeAccount.id === DEFAULT_VAULT_ID) {
          savedBal = await getAppData(STORAGE_KEY_BALANCE) ?? await getAppData(LEGACY_STORAGE_KEY_BALANCE);
        }
        if (isMounted) {
          const balance = Number(savedBal ?? 0);
          if (!Number.isFinite(balance)) throw new Error('Invalid opening balance');
          setInitialBalance(balance);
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

  const handleAddTransaction = (newTx: Omit<Transaction, 'id'>) => {
    const tx: Transaction = {
      ...newTx,
      id: `tx-${Date.now()}`
    };
    setTransactions((prev) => [tx, ...prev]);
    showToast(tx.title, tx.amount, tx.type, String(tx.category));
  };

  const [lastImport, setLastImport] = useState<{ before: Transaction[]; after: Transaction[] } | null>(null);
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
    setTransactions((prev) => prev.filter(t => t.id !== id));
  };

  const handleUpdateTransaction = (updatedTx: Transaction) => {
    const updatedList = transactions.map((t) => (t.id === updatedTx.id ? updatedTx : t));
    setTransactions(updatedList);
    showToast(updatedTx.title, updatedTx.amount, updatedTx.type, `Updated #${updatedTx.category}`);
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

  const [postResetNotice, setPostResetNotice] = useState<{
    format: ExportFormatChoice;
    fileName?: string;
  } | null>(null);

  // Safe Archival & Reset Workspace to $0.00
  const handleArchiveAndReset = (exportFormat: ExportFormatChoice) => {
    let exportedFileName = '';
    const dateStr = new Date().toISOString().split('T')[0];
    const safeName = activeAccount.name.replace(/[^a-zA-Z0-9_-]/g, '_');

    if (exportFormat === 'csv' && transactions.length > 0) {
      exportedFileName = `budgetlens_${safeName}_export_${dateStr}.csv`;
      exportToCSV(transactions, exportedFileName);
    } else if (exportFormat === 'md' && transactions.length > 0) {
      exportedFileName = `budgetlens_${safeName}_export_${dateStr}.md`;
      exportToMarkdown(transactions, activeAccount.currency, exportedFileName);
    }

    // Reset state to clean 0
    setTransactions([]);
    setLoans([]);
    setAccountHistory([]);
    setInitialBalance(0);
    setCategoryConfigs(DEFAULT_CATEGORY_CONFIGS);

    setIsResetModalOpen(false);

    // Display saved location directory alert modal
    setPostResetNotice({
      format: exportFormat,
      fileName: exportedFileName
    });
    showToast(`${activeAccount.name} Initialized`, 0, 'income', 'Reset to fresh balance');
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
          onDismiss={handleWelcomeDismiss}
          onImport={() => { handleWelcomeDismiss(); setIsImportModalOpen(true); }}
          onStartTour={handleWelcomeStartTour}
        />
      )}
      
      {/* Interactive Tour (Spotlight & Mask) */}
      <DashboardTour
        manualRun={manualTour}
        onTourEnd={() => setManualTour(false)}
      />
      
      {/* Sidebar */}
      <Sidebar
        inactive={showWelcome}
        section={section}
        navigate={navigate}
        closeMenu={() => setMenuOpen(false)}
        totalBalance={summary.totalBalance}
        overallRunwayMonths={summary.overallRunwayMonths}
        onOpenSettings={() => setIsSettingsOpen(true)}
        subAccounts={subAccounts}
        transactions={transactions}
        categoryConfigs={categoryConfigs}
        activePage={activePage}
        historyCount={accountHistory.length}
        activeSubAccountId={activeSubAccountId}
        onNavigateDashboard={() => {
          setSection('');
          setActiveSubAccountId(null);
          setActivePage('dashboard');
        }}
        onNavigateHistory={() => {
          setActiveSubAccountId(null);
          setActivePage('history');
        }}
        onSelectSubAccount={(id) => {
          setActiveSubAccountId(id);
          setActivePage('subaccount');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onNewSubAccount={() => { setSubAccountModalMode('create'); setEditingSubAccount(null); setIsSubAccountModalOpen(true); }}
      />

      {/* Main Wrapper */}
      <div className="main-wrapper" inert={showWelcome}>
        {/* Workspace controls */}
        <Header
          onMenu={() => setMenuOpen(true)}
          onStartTour={() => { navigate(''); setManualTour(true); }}
        />

        {/* Workspace Content */}
        <main className="workspace-content">
          {lastImport?.after === transactions && <div className="undo-import" role="status">
            Imported {lastImport.after.length - lastImport.before.length} entries
            <button onClick={() => { setTransactions(lastImport.before); setLastImport(null); }}>Undo import</button>
            <button aria-label="Dismiss import notice" onClick={() => setLastImport(null)}>×</button>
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
            <SubAccountView
              subAccount={activeSubAccount}
              transactions={transactions}
              categoryConfigs={categoryConfigs}
              onBack={() => { setActiveSubAccountId(null); setActivePage('dashboard'); }}
              onEdit={() => { setSubAccountModalMode('edit'); setEditingSubAccount(activeSubAccount); setIsSubAccountModalOpen(true); }}
              onDelete={async () => { await deleteSubAccount(activeSubAccount.id); setActiveSubAccountId(null); setActivePage('dashboard'); }}
              onAddTransaction={handleAddTransaction}
            />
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
                  onAdd={() => setIsAddModalOpen(true)}
                  onScrollToImport={() => setIsImportModalOpen(true)}
                />
              </div>

              {summary.lastRecordedDate && <SpendingInsights key={activeAccount.id} rows={transactions}
                asOf={summary.lastRecordedDate} categories={categoryConfigs} edit={setEditingTransaction}/>}
              <Highlights navigate={navigate} rows={transactions} categories={categoryConfigs} edit={setEditingTransaction}
                add={() => setIsAddModalOpen(true)} upload={() => setIsImportModalOpen(true)}/>
            </>}
            {!section && <WeeklyReview rows={transactions} summary={summary} open={() => navigate('ledger')}/>}
            {(!section || section === 'ledger') &&
              <QuickEntryBar onAddTransaction={handleAddTransaction} categoryConfigs={categoryConfigs}/>}
            {section === 'ledger' && <div id="ledger" className="tour-ledger">
              <TransactionLedger
                transactions={transactions}
                categoryConfigs={categoryConfigs}
                onEditTransaction={(tx) => setEditingTransaction(tx)}
                onDeleteTransaction={handleDeleteTransaction}
              />
            </div>}
            {(section === 'cashflow' || manualTour) && <div id="cashflow" className="tour-chart">
              <CashflowChart
                transactions={transactions}
                categoryConfigs={categoryConfigs}
              />
            </div>}
            {(section === 'breakdown' || manualTour) && <>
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
      <SubAccountModal
        isOpen={isSubAccountModalOpen}
        mode={subAccountModalMode}
        subAccount={editingSubAccount}
        categoryConfigs={categoryConfigs}
        onClose={() => setIsSubAccountModalOpen(false)}
        onCreate={async (input) => {
          await createSubAccount(activeAccount.id, input);
        }}
        onUpdate={async (id, input) => {
          await updateSubAccount(id, input);
        }}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        categoryConfigs={categoryConfigs}
        onSaveCategoryConfigs={setCategoryConfigs}
        initialBalance={initialBalance}
        onSaveInitialBalance={setInitialBalance}
        recovery={<LedgerRecovery key={activeAccount.id} transactions={transactions} openingBalance={initialBalance}
          saveState={saveState} />}

        onResetWorkspace={() => { setIsSettingsOpen(false); setIsResetModalOpen(true); }}
      />

      {/* Reset Confirmation Modal with Automated Safety Archival */}
      <ResetConfirmModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirmReset={handleArchiveAndReset}
        transactionsCount={transactions.length}
        totalBalance={summary.totalBalance}
      />

      {/* Post-Reset Saved Location File Directory Alert */}
      {postResetNotice && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(5px)',
            zIndex: 220,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem'
          }}
          onClick={() => setPostResetNotice(null)}
        >
          <div
            style={{
              backgroundColor: 'var(--bg-card)',
              borderRadius: 'var(--radius-xl)',
              maxWidth: '500px',
              width: '100%',
              padding: '1.75rem',
              boxShadow: 'var(--shadow-xl)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
              border: '1px solid var(--border-card)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  backgroundColor: 'rgba(16, 185, 129, 0.15)',
                  color: 'var(--color-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '24px' }}>folder_zip</span>
              </div>
              <div>
                <h3 style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
                  Dashboard Reset Completed
                </h3>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Active session initialized with fresh balance
                </span>
              </div>
            </div>

            {postResetNotice.format !== 'none' && postResetNotice.fileName ? (
              <div
                style={{
                  padding: '1rem',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-canvas-subtle)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '18px', color: '#10b981' }}>download_done</span>
                  Backup Export Downloaded:
                </span>
                <code
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: 'var(--text-main)',
                    backgroundColor: 'var(--bg-card)',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: '1px solid var(--border-subtle)',
                    wordBreak: 'break-all',
                    fontFamily: 'monospace'
                  }}
                >
                  {postResetNotice.fileName}
                </code>
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  📂 <strong>Saved Directory Location:</strong> Check your browser's default <strong>Downloads folder</strong> (e.g. <code>Downloads/</code>). You can copy or move this file anywhere for safekeeping.
                </span>
              </div>
            ) : (
              <div style={{ padding: '0.875rem 1rem', borderRadius: '10px', backgroundColor: 'var(--bg-canvas-subtle)', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                Your financial dashboard has been reset directly to 0.00 balance without creating a file export.
              </div>
            )}

            <button
              type="button"
              className="btn-primary"
              onClick={() => setPostResetNotice(null)}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              Got it, continue to Fresh Dashboard
            </button>
          </div>
        </div>
      )}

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
              color: toast.type === 'income' ? '#10b981' : '#ef4444',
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
  const { activeAccount } = useAccounts();
  return <AppContent key={activeAccount.id} />;
}

export const App: React.FC = () => (
  <ThemeProvider>
      <AccountProvider>
        <Workspace />
      </AccountProvider>
  </ThemeProvider>
);

export default App;
