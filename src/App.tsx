/**
 * @summary Root BudgetLens cockpit orchestrating dashboard state, financial summaries, and data syncing.
 * Manages reactive ledger state, dynamic categories, offline vault persistence, and sub-views.
 *
 * @ai-directive Strictly avoid God-class sprawl; delegate state logic and complex rendering to modular components.
 * Adhere to SOLID and DRY principles; keep root handlers clean and lean without inline business math.
 */

import React, { useState, useEffect } from 'react';
import { calculateFinanceSummary, formatSGD } from './utils/financeCalculator';
import { Transaction, CategoryKey, CategoryConfig, Loan, AccountHistoryEntry } from './types/finance';
import { DEFAULT_CATEGORY_CONFIGS, ensureUniqueCategoryColors, detectCategoryFromTitle } from './config/categoryConfig';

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
import { QuickAddOutflows } from './components/QuickAddOutflows';
import { PredictiveRunwayWidget } from './components/PredictiveRunwayWidget';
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
import { getFileHandle, verifyPermission, writeToFile, saveAppData, getAppData } from './utils/fileSystem';
import { exportToMarkdown, exportToCSV } from './utils/exportUtils';
import { CurrencyProvider, useCurrency } from './context/CurrencyContext';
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
  const { formatCurrency, autoDetectCurrency, setCurrencyCode } = useCurrency();
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [accountHistory, setAccountHistory] = useState<AccountHistoryEntry[]>([]);
  const [historyLoadedForAccount, setHistoryLoadedForAccount] = useState<string | null>(null);
  const [initialBalance, setInitialBalance] = useState<number>(0);
  const [categoryConfigs, setCategoryConfigs] = useState<Record<CategoryKey, CategoryConfig>>(DEFAULT_CATEGORY_CONFIGS);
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


  // File System state (optional background sync)
  const [rawFileHandle, setRawFileHandle] = useState<FileSystemFileHandle | null>(null);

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

        if (savedTxs && savedTxs.length > 0) {
          // Auto-heal any transactions if they were corrupted to all General expenses
          const healedTxs = savedTxs.map((t: Transaction) => {
            let category = t.category;
            let type = t.type;
            if (t.title.toLowerCase().includes('salary') || t.title.toLowerCase().includes('freelance') || t.title.toLowerCase().includes('payout')) {
              type = 'income';
              if (category === 'General') category = 'Salary';
            } else if (category === 'General') {
              const detected = detectCategoryFromTitle(t.title);
              if (detected !== 'General') {
                category = detected;
              }
            }
            return { ...t, category, type };
          });

          // Retroactively detect and flag recurring transactions across existing records
          const upgradedTxs = upgradeExistingTransactionsWithRecurring(healedTxs);
          if (isMounted) setTransactions(upgradedTxs);
        } else {
          if (isMounted) setTransactions([]);
        }

        let savedLoans = await getAppData(loansKey);
        if (!savedLoans && activeAccount.id === DEFAULT_VAULT_ID) {
          savedLoans = await getAppData(STORAGE_KEY_LOANS);
        }
        if (isMounted) {
          setLoans(savedLoans && Array.isArray(savedLoans) ? savedLoans : []);
        }

        const savedHistory = await getAppData(historyKey);
        if (isMounted) {
          setAccountHistory(savedHistory && Array.isArray(savedHistory) ? savedHistory : []);
          setHistoryLoadedForAccount(activeAccount.id);
        }

        let savedBal = await getAppData(balKey);
        if ((savedBal === undefined || savedBal === null) && activeAccount.id === DEFAULT_VAULT_ID) {
          savedBal = await getAppData(STORAGE_KEY_BALANCE) ?? await getAppData(LEGACY_STORAGE_KEY_BALANCE);
        }
        if (isMounted) {
          setInitialBalance(savedBal !== undefined && savedBal !== null ? Number(savedBal) : 0);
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

        // Align global currency display to active account's currency
        if (activeAccount.currency) {
          setCurrencyCode(activeAccount.currency, false);
        }

        // Check if user previously connected a raw file handle for background sync
        const handle = await getFileHandle();
        if (handle && isMounted) {
          const hasPerm = await verifyPermission(handle, false);
          if (hasPerm) {
            setRawFileHandle(handle);
          }
        }
      } catch (e) {
        console.error('Failed to load scoped account data from IndexedDB', e);
        if (isMounted) setTransactions([]);
      } finally {
        if (isMounted) setIsDataLoaded(true);
      }
    };
    loadData();

    return () => {
      isMounted = false;
    };
  }, [activeAccount.id, isAccountDataLoaded]);

  // Clear transient loan dialogs & cross-account sub-account selection on account switch
  useEffect(() => {
    setEditingLoan(null);
    setClearingLoan(null);
    setCelebrationEntry(null);
    setHighlightedHistoryId(null);
    setActiveSubAccountId(null);
    setActivePage((prev) => (prev === 'subaccount' ? 'dashboard' : prev));
  }, [activeAccount.id]);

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

  // Sync active account data to IndexedDB & raw file automatically
  useEffect(() => {
    if (!isDataLoaded || !activeAccount.id) return;

    const txsKey = getScopedKey('txs', activeAccount.id);
    const loansKey = getScopedKey('loans', activeAccount.id);
    saveAppData(txsKey, transactions).catch(e => console.error(e));
    saveAppData(loansKey, loans).catch(e => console.error(e));

    // Auto save to raw MD file if user connected one
    const saveToRaw = async () => {
      if (rawFileHandle) {
        try {
          const headers = ['| Date | Title | Amount | Type | Category | Source | Note | Recurring |', '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |'];
          const rows = transactions.map(t =>
            `| ${t.date} | ${t.title.replace(/\|/g, '-')} | ${formatSGD(t.amount, false, activeAccount.currency)} | ${t.type} | ${t.category} | ${(t.source || '').replace(/\|/g, '-')} | ${(t.note || '').replace(/\|/g, '-')} | ${t.isRecurring ? 'Yes' : 'No'} |`
          );
          const mdContent = `# BudgetLens Export (${activeAccount.name})\n\nGenerated on: ${new Date().toLocaleString()}\n\n${headers.join('\n')}\n${rows.join('\n')}\n`;
          await writeToFile(rawFileHandle, mdContent);
        } catch (e) {
          console.warn("Auto-save to raw file skipped:", e);
        }
      }
    };
    saveToRaw();
  }, [transactions, loans, rawFileHandle, isDataLoaded, activeAccount.id, activeAccount.currency, activeAccount.name]);

  useEffect(() => {
    if (!isDataLoaded || !activeAccount.id) return;
    const balKey = getScopedKey('bal', activeAccount.id);
    saveAppData(balKey, initialBalance).catch(e => console.error(e));
  }, [initialBalance, isDataLoaded, activeAccount.id]);

  useEffect(() => {
    if (!isDataLoaded || !activeAccount.id) return;
    const confKey = getScopedKey('conf', activeAccount.id);
    saveAppData(confKey, categoryConfigs).catch(e => console.error(e));
  }, [categoryConfigs, isDataLoaded, activeAccount.id]);

  useEffect(() => {
    if (!isDataLoaded || !activeAccount.id || historyLoadedForAccount !== activeAccount.id) return;
    const historyKey = getScopedKey('history', activeAccount.id);
    saveAppData(historyKey, accountHistory).catch(e => console.error(e));
  }, [accountHistory, isDataLoaded, activeAccount.id, historyLoadedForAccount]);

  // Compute live financial summary using dynamic baseline & category configs
  const summary = calculateFinanceSummary(transactions, initialBalance, categoryConfigs);

  const handleAddTransaction = (newTx: Omit<Transaction, 'id'>) => {
    const tx: Transaction = {
      ...newTx,
      id: `tx-${Date.now()}`
    };
    autoDetectCurrency(`${tx.title} ${tx.note || ''}`);
    setTransactions((prev) => [tx, ...prev]);
    showToast(tx.title, tx.amount, tx.type, String(tx.category));
  };

  const handleImportTransactions = (importedTxs: Transaction[]) => {
    if (importedTxs.length > 0) {
      const sampleText = importedTxs.map((t) => `${t.title} ${t.source || ''} ${t.note || ''}`).join(' ');
      autoDetectCurrency(sampleText);
    }
    setTransactions((prev) => upgradeExistingTransactionsWithRecurring([...importedTxs, ...prev]));
    const totalAmt = importedTxs.reduce((s, t) => s + t.amount, 0);
    showToast(`Imported ${importedTxs.length} Transactions`, totalAmt, 'income', 'e-Statement Batch');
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

  const handleQuickAdd = (title: string, amount: number, category: CategoryKey, tags?: string[]) => {
    autoDetectCurrency(title);
    const config = categoryConfigs[category];
    const type = config?.type || 'expense';
    const tx: Transaction = {
      id: `tx-${Date.now()}`,
      title,
      amount,
      type,
      category,
      date: new Date().toISOString().split('T')[0],
      isRecurring: false,
      note: '1-Click Quick Add',
      source: type === 'income' ? 'Quick Income' : 'Quick Outflow',
      tags: tags && tags.length > 0 ? tags : undefined
    };
    setTransactions((prev) => [tx, ...prev]);
    showToast(title, amount, type, String(category));
  };

  const handleDeleteTransaction = (id: string) => {
    setTransactions((prev) => prev.filter(t => t.id !== id));
  };

  const handleUpdateTransaction = (updatedTx: Transaction) => {
    const updatedList = transactions.map((t) => (t.id === updatedTx.id ? updatedTx : t));
    setTransactions(updatedList);
    saveAppData(STORAGE_KEY_TXS, updatedList).catch((e) => console.error(e));
    showToast(updatedTx.title, updatedTx.amount, updatedTx.type, `Updated #${updatedTx.category}`);
  };

  const handleAddLoan = (loan: Omit<Loan, 'id'>) => {
    const newLoan: Loan = { ...loan, id: Date.now().toString() };
    setLoans((prev) => {
      const updated = [...prev, newLoan];
      saveAppData(getScopedKey('loans', activeAccount.id), updated).catch(e => console.error(e));
      return updated;
    });
    showToast(newLoan.name, newLoan.initialPrincipal, 'expense', 'Loan Added');
  };

  const handleUpdateLoan = (updatedLoan: Loan) => {
    setLoans((prev) => {
      const updated = prev.map(l => (l.id === updatedLoan.id ? updatedLoan : l));
      saveAppData(getScopedKey('loans', activeAccount.id), updated).catch(e => console.error(e));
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
      saveAppData(getScopedKey('loans', activeAccount.id), updated).catch(e => console.error(e));
      return updated;
    });

    setAccountHistory((prev) => {
      const updated = [entry, ...prev];
      saveAppData(getScopedKey('history', activeAccount.id), updated).catch(e => console.error(e));
      return updated;
    });

    setClearingLoan(null);
    setCelebrationEntry(entry);
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setAccountHistory((prev) => {
      const updated = prev.filter(e => e.id !== id);
      saveAppData(getScopedKey('history', activeAccount.id), updated).catch(e => console.error(e));
      return updated;
    });
  };

  const handleDeleteLoan = (id: string) => {
    setLoans((prev) => {
      const updated = prev.filter(l => l.id !== id);
      saveAppData(getScopedKey('loans', activeAccount.id), updated).catch(e => console.error(e));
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
    saveAppData(getScopedKey('txs', activeAccount.id), updatedList).catch(e => console.error(e));
    showToast(
      `Linked ${transactionIds.length} payment${transactionIds.length > 1 ? 's' : ''} to ${loan.name}`,
      0,
      'expense',
      `#${loan.linkedTag}`
    );
  };

  const handleResetDefaults = () => {
    setCategoryConfigs(DEFAULT_CATEGORY_CONFIGS);
    setInitialBalance(0);
    setTransactions([]);
    setLoans([]);
    setAccountHistory([]);
    try {
      const txsKey = getScopedKey('txs', activeAccount.id);
      const loansKey = getScopedKey('loans', activeAccount.id);
      const historyKey = getScopedKey('history', activeAccount.id);
      const balKey = getScopedKey('bal', activeAccount.id);
      const confKey = getScopedKey('conf', activeAccount.id);
      saveAppData(txsKey, []);
      saveAppData(loansKey, []);
      saveAppData(historyKey, []);
      saveAppData(balKey, 0);
      saveAppData(confKey, DEFAULT_CATEGORY_CONFIGS);
    } catch (e) { }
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

    // Persist clean 0 state into storage
    const txsKey = getScopedKey('txs', activeAccount.id);
    const loansKey = getScopedKey('loans', activeAccount.id);
    const historyKey = getScopedKey('history', activeAccount.id);
    const balKey = getScopedKey('bal', activeAccount.id);
    const confKey = getScopedKey('conf', activeAccount.id);
    saveAppData(txsKey, []).catch(e => console.error(e));
    saveAppData(loansKey, []).catch(e => console.error(e));
    saveAppData(historyKey, []).catch(e => console.error(e));
    saveAppData(balKey, 0).catch(e => console.error(e));
    saveAppData(confKey, DEFAULT_CATEGORY_CONFIGS).catch(e => console.error(e));

    setIsResetModalOpen(false);

    // Display saved location directory alert modal
    setPostResetNotice({
      format: exportFormat,
      fileName: exportedFileName
    });
    showToast(`${activeAccount.name} Initialized`, 0, 'income', 'Reset to fresh balance');
  };

  // Show a themed loading splash while IndexedDB hydrates — prevents blank flash in all browsers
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
    <div className="app-layout">
      {/* First-run welcome screen — shown once on fresh install */}
      {showWelcome && (
        <WelcomeScreen
          onDismiss={handleWelcomeDismiss}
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
      <div className="main-wrapper">
        {/* Top Header with Reset & Tour Buttons */}
        <Header
          onResetWorkspace={() => setIsResetModalOpen(true)}
          onStartTour={() => setManualTour(true)}
        />

        {/* Workspace Content */}
        <main className="workspace-content">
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
          {/* 1. Hero Section: Total Bank Balance & KPIs */}
          <div className="tour-hero">
            <HeroSection
              totalBalance={summary.totalBalance}
              totalIncome={summary.totalIncome}
              totalExpenses={summary.totalExpenses}
              onScrollToImport={() => setIsImportModalOpen(true)}
            />
          </div>

          {/* Quick 1-Liner Direct Entry Bar */}
          <div className="tour-quick-entry">
            <QuickEntryBar
              onAddTransaction={handleAddTransaction}
              categoryConfigs={categoryConfigs}
            />
          </div>

          {/* 2. Inline Category Color Key */}
          <CategoryLegend
            categoryConfigs={categoryConfigs}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />

          {/* 3. Cash In / Out Flow Analysis Chart */}
          <div className="tour-chart">
            <CashflowChart
              transactions={transactions}
              categoryConfigs={categoryConfigs}
            />
          </div>

          {/* 4. 2-Column Responsive Layout for Ledger, Analytics, and Widgets */}
          <div className="dashboard-grid">
            {/* Left 8-Column Area: Expenditure Composition Donut, Transaction Ledger & Runway Breakdown */}
            <div className="col-span-8">
              {/* Outflow Composition Analysis & Donut Breakdown */}
              <div className="tour-donut">
                <CategoryExpenditureDonut
                  transactions={transactions}
                  categoryConfigs={categoryConfigs}
                />
              </div>

              {/* Transaction Activity Ledger */}
              <div className="tour-ledger">
                <TransactionLedger
                  transactions={transactions}
                  categoryConfigs={categoryConfigs}
                  onEditTransaction={(tx) => setEditingTransaction(tx)}
                  onDeleteTransaction={handleDeleteTransaction}
                />
              </div>

              {/* Category Runway & Longevity Projection Matrix */}
              <RunwaySection
                totalBalance={summary.totalBalance}
                overallMonthlyBurn={summary.overallMonthlyBurn}
                overallRunwayMonths={summary.overallRunwayMonths}
                categoryRunways={summary.categoryRunways}
                hasMinimumData={summary.hasMinimumDataForRunway}
                daysRecorded={summary.daysRecorded}
              />
            </div>

            {/* Right 4-Column Area: Quick Log, Debt & Liabilities, Predictive Runway */}
            <div className="col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Quick Log */}
              <QuickAddOutflows
                onQuickAdd={handleQuickAdd}
                categoryConfigs={categoryConfigs}
              />

              {/* Debt & Liabilities Section */}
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

              {/* Predictive Runway Simulation Widget */}
              <PredictiveRunwayWidget
                overallMonthlyBurn={summary.overallMonthlyBurn}
                totalBalance={summary.totalBalance}
                overallRunwayMonths={summary.overallRunwayMonths}
                categoryRunways={summary.categoryRunways}
                hasMinimumData={summary.hasMinimumDataForRunway}
                daysRecorded={summary.daysRecorded}
              />
            </div>
          </div>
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
        onResetDefaults={handleResetDefaults}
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
            <CSVImportZone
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

export const App: React.FC = () => (
  <ThemeProvider>
    <CurrencyProvider>
      <AccountProvider>
        <AppContent />
      </AccountProvider>
    </CurrencyProvider>
  </ThemeProvider>
);

export default App;
