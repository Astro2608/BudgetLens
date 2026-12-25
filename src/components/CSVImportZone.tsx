import { createPortal } from 'react-dom';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Transaction, CategoryKey, CategoryConfig } from '../types/finance';
import { parseBankCSV, CSVParseResult } from '../utils/csvParser';
import { parseBankPDF } from '../utils/pdfParser';
import { parseMarkdownTable } from '../utils/mdParser';
import { parseFreeformText, parseFreeformSync } from '../utils/freeformParser';
import { reviewBatch, isStatementTable } from '../utils/importReview.ts';
import { useCurrency } from '../context/CurrencyContext';
import { useAccounts } from '../context/AccountContext';
import { detectRecurringTransactions } from '../utils/recurringDetector';
import { ColumnMapperModal } from './ColumnMapperModal';
import { parseCleanFinancialAmount, normalizeDateUniversal } from '../utils/bankTemplates';
import { suggestVaultIcon } from '../utils/bankVaultUtils';
import { UploadCloud, X, AlertCircle, ShieldCheck } from 'lucide-react';
import './import.css';

interface CSVImportZoneProps {
  onImportTransactions: (newTxs: Transaction[]) => void;
  existingTransactions?: Transaction[];
  categoryConfigs?: Record<CategoryKey, CategoryConfig>;
  onUpdateCategoryConfigs?: (configs: Record<CategoryKey, CategoryConfig>) => void;
  onClose?: () => void;
}

export const CSVImportZone: React.FC<CSVImportZoneProps> = ({
  onImportTransactions,
  existingTransactions = [],
  categoryConfigs = {},
  onUpdateCategoryConfigs,
  onClose
}) => {
  const { activeAccount, subAccounts, createSubAccount, updateSubAccount } = useAccounts();
  const { formatCurrency } = useCurrency();
  const [vaultPlan, setVaultPlan] = useState<
    Record<string, { action: 'create' | 'map' | 'tag-only' | 'skip'; targetVaultId?: string }>
  >({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<CSVParseResult | null>(null);
  const [modalTransactions, updateRows] = useState<Transaction[]>([]);
  const [filterType, setFilterType] = useState<'savings' | 'all' | 'income' | 'expense' | 'recurring' | 'duplicate' | 'review'>('all');
  const [confirmRisk, setConfirmRisk] = useState(false);
  const [source, setSource] = useState<'file' | 'paste'>('file');
  const [corrections, setCorrections] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState(false);
  const [freeformText, setFreeformText] = useState('');
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState<string>('');
  const [editingAmountId, setEditingAmountId] = useState<string | null>(null);
  const [editingAmountValue, setEditingAmountValue] = useState<string>('');
  const [editingDateId, setEditingDateId] = useState<string | null>(null);
  const [editingDateValue, setEditingDateValue] = useState<string>('');
  const [isColumnMapperOpen, setIsColumnMapperOpen] = useState(false);
  const [localCatConfigs, setLocalCatConfigs] = useState<Record<CategoryKey, CategoryConfig>>(categoryConfigs);

  useEffect(() => {
    if (categoryConfigs && Object.keys(categoryConfigs).length > 0) {
      setLocalCatConfigs(categoryConfigs);
    }
  }, [categoryConfigs]);

  const activeConfigs = Object.keys(localCatConfigs).length > 0 ? localCatConfigs : categoryConfigs;

  const table = isStatementTable(freeformText);
  const noteCount = useMemo(() => table ? 0 : parseFreeformSync(freeformText).length, [freeformText, table]);

  // Lock background body scroll when review modal is open
  useEffect(() => {
    if (parseResult) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [parseResult]);

  const handleProcessFile = async (file: File) => {
    if (isParsing) return;
    const isPDF = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
    const isCSV = file.name.toLowerCase().endsWith('.csv') || file.type.includes('csv');
    const isMD = file.name.toLowerCase().endsWith('.md') || file.name.toLowerCase().endsWith('.markdown') || file.type.includes('markdown');

    if (!isPDF && !isCSV && !isMD) {
      setErrorMsg('Please upload a valid .PDF, .CSV, or .MD (Markdown table) bank/expenditure file.');
      return;
    }

    setIsParsing(true);
    setErrorMsg(null);

    try {
      let result: CSVParseResult;
      if (isPDF) {
        result = await parseBankPDF(file);
      } else if (isMD) {
        result = await parseMarkdownTable(file);
      } else {
        result = await parseBankCSV(file);
      }

      if (!result.transactions.length && !result.rawRows?.length) {
        setErrorMsg('No readable entries found. Try a CSV export or paste rows instead.');
        return;
      }
      // Auto-detect recurring transactions across cadence and subscriptions
      const detected = detectRecurringTransactions(result.transactions, existingTransactions);

      setParseResult(result);
      setModalTransactions(detected);
      // Auto-initialize mapping plan for any detected secondary bank vaults (e.g. "Emergency Funds")
      const accountVaults = subAccounts.filter((sv) => sv.parentAccountId === activeAccount.id);
      const nextPlan: Record<string, { action: 'create' | 'map' | 'tag-only' | 'skip'; targetVaultId?: string }> = {};
      (result.detectedSections || [])
        .filter((sec) => sec.role === 'vault')
        .forEach((sec) => {
          const matched = accountVaults.find(
            (sv) =>
              sv.name.trim().toLowerCase() === sec.name.trim().toLowerCase() ||
              (sv.linkRule.linkedTags || []).includes(sec.slug)
          );
          nextPlan[sec.name] = matched
            ? { action: 'map', targetVaultId: matched.id }
            : { action: 'create' };
        });
      setVaultPlan(nextPlan);
      setBeforeChange(null);
      const { flagged } = reviewBatch(detected, existingTransactions, activeConfigs);
      setFilterType(flagged.size && flagged.size < detected.length ? 'review' : 'all');
      setConfirmRisk(false);
      setDetails(false);

    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to parse file. Please verify it is a valid PDF, CSV, or Markdown table.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleProcessFile(file);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files.length > 1) {
      setErrorMsg('Choose one statement at a time.');
      return;
    }
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleProcessFile(file);
    }
  };

  const handleParseFreeform = async () => {
    if (!freeformText.trim() || isParsing) return;
    if (table) {
      await handleProcessFile(new File([freeformText.trim()], 'Pasted statement.csv', {type: 'text/csv'}));
      return;
    }
    setIsParsing(true);
    setErrorMsg(null);
    try {
      const result = await parseFreeformText(freeformText);
      if (result.transactions.length === 0) {
        setErrorMsg('Could not find any readable transactions in the text.');
        setIsParsing(false);
        return;
      }
      const detected = detectRecurringTransactions(result.transactions, existingTransactions);
      setParseResult(result);
      setModalTransactions(detected);
      // Auto-initialize mapping plan for any detected secondary bank vaults (e.g. "Emergency Funds")
      const accountVaults = subAccounts.filter((sv) => sv.parentAccountId === activeAccount.id);
      const nextPlan: Record<string, { action: 'create' | 'map' | 'tag-only' | 'skip'; targetVaultId?: string }> = {};
      (result.detectedSections || [])
        .filter((sec) => sec.role === 'vault')
        .forEach((sec) => {
          const matched = accountVaults.find(
            (sv) =>
              sv.name.trim().toLowerCase() === sec.name.trim().toLowerCase() ||
              (sv.linkRule.linkedTags || []).includes(sec.slug)
          );
          nextPlan[sec.name] = matched
            ? { action: 'map', targetVaultId: matched.id }
            : { action: 'create' };
        });
      setVaultPlan(nextPlan);
      setBeforeChange(null);
      const { flagged } = reviewBatch(detected, existingTransactions, activeConfigs);
      setFilterType(flagged.size && flagged.size < detected.length ? 'review' : 'all');
      setConfirmRisk(false);
      setDetails(false);

    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to parse text notes.');
    } finally {
      setIsParsing(false);
    }
  };

  // Toggle single transaction type
  const handleToggleType = (id: string) => {
    setModalTransactions((prev) =>
      prev.map((tx) => {
        if (tx.id !== id) return tx;
        const newType = tx.type === 'income' ? 'expense' : 'income';
        const newCat: CategoryKey = newType === 'income' ? 'Salary' : tx.category === 'Salary' ? 'General' : tx.category;
        return {
          ...tx,
          type: newType,
          category: newCat
        };
      })
    );
  };

  // Inline title editing
  const handleStartEditTitle = (tx: Transaction) => {
    setEditingTitleId(tx.id);
    setEditingTitleValue(tx.title);
  };

  const handleSaveTitle = (id: string) => {
    const trimmed = editingTitleValue.trim();
    if (trimmed) {
      setModalTransactions((prev) =>
        prev.map((t) => (t.id === id ? { ...t, title: trimmed } : t))
      );
    }
    setEditingTitleId(null);
  };

  // Inline amount editing
  const handleStartEditAmount = (tx: Transaction) => {
    setEditingAmountId(tx.id);
    setEditingAmountValue(String(tx.amount));
  };

  const handleSaveAmount = (id: string) => {
    const parsed = parseCleanFinancialAmount(editingAmountValue);
    if (parsed.amount > 0) {
      setModalTransactions((prev) =>
        prev.map((t) =>
          t.id === id
            ? { ...t, amount: parsed.amount, balanceMismatch: false }
            : t
        )
      );
    }
    setEditingAmountId(null);
  };

  // Inline date editing
  const handleStartEditDate = (tx: Transaction) => {
    setEditingDateId(tx.id);
    setEditingDateValue(tx.date);
  };

  const handleSaveDate = (id: string) => {
    const trimmed = editingDateValue.trim();
    if (trimmed) {
      const normalized = normalizeDateUniversal(trimmed);
      setModalTransactions((prev) =>
        prev.map((t) => (t.id === id ? { ...t, date: normalized } : t))
      );
    }
    setEditingDateId(null);
  };

  // Toggle or remove a tag on a specific row
  const handleToggleRowTag = (id: string, tag: string) => {
    const cleanTag = tag.trim().toLowerCase().replace(/^#/, '');
    setModalTransactions((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const current = t.tags || [];
        const next = current.includes(cleanTag)
          ? current.filter((x) => x !== cleanTag)
          : [...current, cleanTag];
        return { ...t, tags: next.length > 0 ? next : undefined };
      })
    );
  };

  const handleAddCustomTag = (id: string, customTag: string) => {
    const clean = customTag.trim().toLowerCase().replace(/^#/, '');
    if (!clean) return;

    // Retrieve target transaction synchronously before state update
    const targetTx = modalTransactions.find((t) => t.id === id);
    const targetCategory = targetTx?.category;

    setModalTransactions((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const current = t.tags || [];
        if (current.includes(clean)) return t;
        return { ...t, tags: [...current, clean] };
      })
    );

    // Auto-register and persist new tag into category presets forever
    if (targetCategory && activeConfigs[targetCategory]) {
      const existingTags = activeConfigs[targetCategory].tags || [];
      if (!existingTags.includes(clean)) {
        const updatedCategoryConfigs = {
          ...activeConfigs,
          [targetCategory]: {
            ...activeConfigs[targetCategory],
            tags: [...existingTags, clean]
          }
        };
        // Update local state immediately so all other rows re-render right now
        setLocalCatConfigs(updatedCategoryConfigs);
      }
    }
  };

  // Toggle recurring status
  const handleToggleRecurring = (id: string) => {
    setModalTransactions((prev) =>
      prev.map((t) => (t.id === id ? { ...t, isRecurring: !t.isRecurring } : t))
    );
  };

  // Change category of a row
  const handleChangeCategory = (id: string, newCat: CategoryKey) => {
    setCorrections(prev => new Set(prev).add(id));
    setModalTransactions((prev) =>
      prev.map((tx) => (tx.id === id ? { ...tx, category: newCat, type: activeConfigs[newCat]?.type ?? tx.type } : tx))
    );
  };

  // Remove a row
  const handleDeleteRow = (id: string) => {
    replaceBatch(modalTransactions.filter(tx => tx.id !== id));
  };

  // Invert all transaction types
  const handleFlipAllTypes = () => {
    replaceBatch(modalTransactions.map((tx) => {
        if (tx.type === 'savings' || tx.category === 'Savings') return tx;
        const newType = tx.type === 'income' ? 'expense' : 'income';
        const newCat: CategoryKey = newType === 'income' ? 'Salary' : tx.category === 'Salary' ? 'General' : tx.category;
        return {
          ...tx,
          type: newType,
          category: newCat
        };
      })
    );
  };

  const { duplicates: duplicateIds, suggestions, flagged } = useMemo(
    () => reviewBatch(modalTransactions, existingTransactions, activeConfigs, corrections),
    [modalTransactions, existingTransactions, activeConfigs, corrections]
  );
  const [beforeChange, setBeforeChange] = useState<Transaction[] | null>(null);
  const setModalTransactions: typeof updateRows = next => {
    setBeforeChange(null);
    setConfirmRisk(false);
    updateRows(next);
  };
  const replaceBatch = (rows: Transaction[]) => {
    setBeforeChange(modalTransactions);
    updateRows(rows);
    setConfirmRisk(false);
    setFilterType('all');
  };

  const duplicateCount = duplicateIds.size;

  // 1-Click Exclude all duplicates
  const handleExcludeAllDuplicates = () => {
    replaceBatch(modalTransactions.filter(tx => !duplicateIds.has(tx.id)));
    setConfirmRisk(false);
  };

  const skippedVaultNames = useMemo(() => {
    return new Set(
      Object.entries(vaultPlan)
        .filter(([, cfg]) => cfg.action === 'skip')
        .map(([name]) => name)
    );
  }, [vaultPlan]);

  const activeModalTransactions = useMemo(
    () =>
      skippedVaultNames.size > 0
        ? modalTransactions.filter((t) => !(t.bankSection && skippedVaultNames.has(t.bankSection)))
        : modalTransactions,
    [modalTransactions, skippedVaultNames]
  );

  const computedTotalIncome = activeModalTransactions
    .filter((t) => t.type === 'income' && !t.isInternalTransfer)
    .reduce((sum, t) => sum + t.amount, 0);

  const computedTotalExpense = activeModalTransactions
    .filter((t) => t.type === 'expense' && t.category !== 'Savings' && !t.isInternalTransfer)
    .reduce((sum, t) => sum + t.amount, 0);

  const netCashflow = computedTotalIncome - computedTotalExpense;

  const incomeCount = activeModalTransactions.filter((t) => t.type === 'income' && !t.isInternalTransfer).length;
  const expenseCount = activeModalTransactions.filter((t) => t.type === 'expense' && t.category !== 'Savings' && !t.isInternalTransfer).length;
  const savingCount = activeModalTransactions.length - incomeCount - expenseCount;
  const recurringCount = activeModalTransactions.filter((t) => t.isRecurring).length;
  const discrepancyCount = activeModalTransactions.filter((t) => t.balanceMismatch).length;

  const reviewCount = flagged.size;
  useEffect(() => {
    if (filterType === 'recurring') setDetails(true);
    if ((filterType === 'savings' && !savingCount) || (filterType === 'income' && !incomeCount) || (filterType === 'expense' && !expenseCount) ||
        (filterType === 'recurring' && !recurringCount)) setFilterType('all');
  }, [filterType, incomeCount, expenseCount, recurringCount, savingCount]);

  useEffect(() => {
    if ((filterType === 'review' && !reviewCount) || (filterType === 'duplicate' && !duplicateCount)) {
      setFilterType('all');
    }
  }, [filterType, reviewCount, duplicateCount]);

  const filteredModalTransactions = activeModalTransactions.filter((t) => {
    if (filterType === 'review') return flagged.has(t.id);
    if (filterType === 'income') return t.type === 'income' && !t.isInternalTransfer;
    if (filterType === 'expense') return t.type === 'expense' && t.category !== 'Savings' && !t.isInternalTransfer;
    if (filterType === 'savings') return t.type === 'savings' || (t.type === 'expense' && t.category === 'Savings') || Boolean(t.isInternalTransfer);
    if (filterType === 'recurring') return Boolean(t.isRecurring);
    if (filterType === 'duplicate') return duplicateIds.has(t.id);
    return true;
  });

  // Direct Finalization into ledger (auto-creates/maps BudgetLens Savings Vaults per vaultPlan)
  const executeFinalImport = async () => {
    if (parseResult && modalTransactions.length > 0) {
      const vaultSections = (parseResult.detectedSections || []).filter((s) => s.role === 'vault');
      for (const sec of vaultSections) {
        const plan = vaultPlan[sec.name];
        if (!plan || plan.action === 'skip' || plan.action === 'tag-only') continue;
        if (plan.action === 'create') {
          await createSubAccount(activeAccount.id, {
            name: sec.name,
            description: `Auto-created from ${parseResult.fileName} (#${sec.slug})`,
            icon: suggestVaultIcon(sec.name),
            color: '#0d9488',
            linkRule: {
              linkedTags: [sec.slug],
              matchType: 'any',
            },
          });
        } else if (plan.action === 'map' && plan.targetVaultId) {
          const target = subAccounts.find((sv) => sv.id === plan.targetVaultId);
          if (target) {
            const existingTags = target.linkRule.linkedTags || [];
            if (!existingTags.includes(sec.slug)) {
              await updateSubAccount(target.id, {
                linkRule: {
                  ...target.linkRule,
                  linkedTags: [...existingTags, sec.slug],
                },
              });
            }
          }
        }
      }

      const finalRows =
        skippedVaultNames.size > 0
          ? modalTransactions.filter((t) => !(t.bankSection && skippedVaultNames.has(t.bankSection)))
          : modalTransactions;

      if (activeConfigs !== categoryConfigs) onUpdateCategoryConfigs?.(activeConfigs);
      if (finalRows.length > 0) {
        onImportTransactions(finalRows);
      }
      setParseResult(null);
      setModalTransactions([]);
      setVaultPlan({});
      setConfirmRisk(false);
      setDetails(false);
    }
  };

  const handleConfirmImport = () => {
    if ((duplicateCount || discrepancyCount) && !confirmRisk) {
      setConfirmRisk(true);
      return;
    }
    executeFinalImport();
  };

  const backToSource = () => {
    setParseResult(null);
    setModalTransactions([]);
    setVaultPlan({});
    setLocalCatConfigs(categoryConfigs);
    setCorrections(new Set());
    setIsColumnMapperOpen(false);
  };

  const filters = [
    ['all', 'All', activeModalTransactions.length],
    ['review', 'Check', reviewCount],
    ['income', 'Money in', incomeCount],
    ['expense', 'Money out', expenseCount],
    ['savings', 'Savings', savingCount],
    ['recurring', 'Recurring', recurringCount],
    ['duplicate', 'Duplicates', duplicateCount],
  ] as const;

  return (
    <div className="BudgetLens-card" id="import-section" style={{ gap: '1rem' }}>
      {/* Hidden File Input for PDF, CSV, and MD */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".pdf,.csv,.md,.markdown,application/pdf,text/csv,text/markdown,text/plain"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <section className="import-start" role="dialog" aria-label="Import statement" hidden={!!parseResult}>
        <header>
          <div><h2>Import statement</h2><p>{activeAccount.name} · {activeAccount.currency}</p></div>
          <button aria-label="Close import" onClick={onClose}><X size={18}/></button>
        </header>
        <div className="choice-row" role="group" aria-label="Import source">
          <button disabled={isParsing} aria-pressed={source === 'file'} onClick={() => {setSource('file');setErrorMsg(null);}}>Upload file</button>
          <button disabled={isParsing} aria-pressed={source === 'paste'} onClick={() => {setSource('paste');setErrorMsg(null);}}>Paste rows or notes</button>
        </div>
        {source === 'file' ?
          <button className="import-drop" data-dragging={isDragging} disabled={isParsing}
            onClick={() => fileInputRef.current?.click()} onDragOver={handleDragOver}
            onDragLeave={handleDragLeave} onDrop={handleDrop}>
            <UploadCloud size={34}/>
            <strong>{isParsing ? 'Reading statement…' : 'Choose a file or drop it here'}</strong>
            <span>PDF, CSV or Markdown table</span>
          </button> :
          <>
            <textarea autoFocus aria-label="Statement rows or notes" disabled={isParsing}
              placeholder={'Paste spreadsheet rows with column headers, or one expense per line.\n\nJune 12 2025 - 300, transport'}
              value={freeformText} onChange={event => {setFreeformText(event.target.value);setErrorMsg(null);}}/>
            <div className="choice-row">
              {!freeformText ? <button onClick={() => setFreeformText('Date,Description,Amount\n2025-06-12,Transport,-300\n2025-07-01,Salary,2000\n2025-07-02,Coffee,-5')}>Try example</button> :
              <button disabled={isParsing} onClick={() => {setFreeformText('');setErrorMsg(null);}}>Clear</button>}
              <span aria-live="polite">{table ? 'Table detected' : noteCount ? noteCount+' entries detected' : ''}</span>
              <button className="import-primary" disabled={!freeformText.trim() || isParsing} onClick={handleParseFreeform}>
                {isParsing ? 'Reading…' : 'Review entries →'}
              </button>
            </div>
          </>}
        {errorMsg && <p role="alert">{errorMsg}</p>}
        <p><ShieldCheck size={16}/> Processed on this device. Review before adding to your ledger.</p>
      </section>

      {parseResult && createPortal(
        <div className="import-dialogs">
      {/* Batch Review Modal */}
      {parseResult && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
            overflow: 'hidden'
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="Review statement" className="statement-review">
            <header>
              <div><h2>Review statement</h2><p>{parseResult.fileName} · {activeAccount.name} ({activeAccount.currency})</p></div>
              <div className="choice-row">
                <button aria-pressed={details} onClick={() => setDetails(!details)}>Tags & recurring</button>
                {parseResult.rawRows?.length ? <button onClick={() => setIsColumnMapperOpen(true)}>Map columns</button> : null}
                <button onClick={handleFlipAllTypes}>Swap in / out</button>
              </div>
            </header>
            <div className="import-totals" aria-live="polite">
              <div>Money in<strong>{formatCurrency(computedTotalIncome)}</strong></div>
              <div>Money out<strong>{formatCurrency(computedTotalExpense)}</strong></div>
              <div>Net change<strong>{formatCurrency(netCashflow, true)}</strong></div>
            </div>
            {(parseResult.detectedSections || []).some((s) => s.role === 'vault') && (
              <div
                style={{
                  margin: '0 1.5rem 0.5rem',
                  padding: '0.75rem 1rem',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(13, 148, 136, 0.08)',
                  border: '1px solid rgba(13, 148, 136, 0.28)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11.5px', fontWeight: 800, color: 'var(--color-primary)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>savings</span>
                    Secondary bank vault detected — internal transfers excluded from Income/Expense totals
                  </span>
                  <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                    Tags (#main-account, #vault) stay attached for split/merge anytime
                  </span>
                </div>
                {(parseResult.detectedSections || [])
                  .filter((sec) => sec.role === 'vault')
                  .map((sec) => {
                    const plan = vaultPlan[sec.name] || { action: 'create' };
                    const accountVaults = subAccounts.filter((sv) => sv.parentAccountId === activeAccount.id);
                    const selectVal =
                      plan.action === 'map' && plan.targetVaultId ? `map:${plan.targetVaultId}` : plan.action;

                    return (
                      <div
                        key={sec.name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          flexWrap: 'wrap',
                          padding: '0.5rem 0.75rem',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-card)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '12.5px', color: 'var(--text-main)' }}>{sec.name}</strong>
                            <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-primary)', backgroundColor: 'var(--color-primary-light)', border: '1px solid var(--color-primary-border)', padding: '1px 6px', borderRadius: '99px' }}>
                              #{sec.slug}
                            </span>
                          </div>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {sec.transactionCount} row{sec.transactionCount === 1 ? '' : 's'}
                            {sec.internalTransferCount > 0 ? ` (${sec.internalTransferCount} internal transfer${sec.internalTransferCount === 1 ? '' : 's'})` : ''}
                            {sec.closingBalance !== undefined ? ` · Closing ${formatCurrency(sec.closingBalance)}` : ''}
                          </span>
                        </div>
                        <select
                          aria-label={`Action for bank vault ${sec.name}`}
                          value={selectVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val.startsWith('map:')) {
                              setVaultPlan((prev) => ({
                                ...prev,
                                [sec.name]: { action: 'map', targetVaultId: val.slice(4) },
                              }));
                            } else {
                              setVaultPlan((prev) => ({
                                ...prev,
                                [sec.name]: { action: val as 'create' | 'tag-only' | 'skip' },
                              }));
                            }
                          }}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '7px',
                            border: '1px solid var(--border-subtle)',
                            backgroundColor: 'var(--bg-input)',
                            color: 'var(--text-main)',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            fontFamily: 'inherit',
                            cursor: 'pointer',
                          }}
                        >
                          <option value="create">Auto-create Vault &ldquo;{sec.name}&rdquo;</option>
                          {accountVaults.map((sv) => (
                            <option key={sv.id} value={`map:${sv.id}`}>
                              Map to Vault: {sv.name}
                            </option>
                          ))}
                          <option value="tag-only">Keep tagged rows only (#vault)</option>
                          <option value="skip">Skip vault rows on import</option>
                        </select>
                      </div>
                    );
                  })}
              </div>
            )}
            <div className="choice-row import-filters">
              {filters.map(([key, label, count]) => (count > 0 || key === 'all') &&
                <button key={key} aria-pressed={filterType === key} onClick={() => setFilterType(key)}>
                  {label} ({count})
                </button>)}
              {beforeChange && <button onClick={() => {setModalTransactions(beforeChange);setFilterType('all');}}>Undo last change</button>}
            </div>
            {(duplicateCount > 0 || discrepancyCount > 0 || suggestions.size > 0) &&
              <div className="choice-row import-flags">
                {duplicateCount > 0 && <button onClick={handleExcludeAllDuplicates}>Exclude {duplicateCount} possible {duplicateCount === 1 ? 'duplicate' : 'duplicates'}</button>}
                {discrepancyCount > 0 && <span>{discrepancyCount} running balance mismatches</span>}
                {suggestions.size > 0 && <button onClick={() => replaceBatch(modalTransactions.map(row =>
                  suggestions.has(row.id) ? {...row, category: suggestions.get(row.id)!} : row
                ))}>Use {suggestions.size} suggested categories</button>}
              </div>}
            {parseResult.rawRows && parseResult.fileName.toLowerCase().endsWith('.csv') &&
              parseResult.rawRows.length > parseResult.transactions.length &&
              <p role="alert">{parseResult.rawRows.length - parseResult.transactions.length} source rows skipped. Check column mapping.</p>}
            {filterType === 'review' && <p>Showing possible duplicates, balance mismatches and general or unknown categories.</p>}
            {/* Scrollable Preview Table */}
            <div
              style={{
                padding: '0.75rem 1.5rem',
                flex: 1,
                minHeight: '150px',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: 'auto',
                  overflowX: 'auto',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  overscrollBehavior: 'contain',
                  backgroundColor: 'var(--bg-card)'
                }}
              >
                <table style={{ width: '100%', minWidth: details ? '1050px' : '790px', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left', tableLayout: 'fixed' }}>
                  <thead><tr>
                    <th style={{width:112}}>Date</th><th>Description</th>
                    {details && <th style={{width:'18%'}}>Tags</th>}
                    <th style={{width:112}}>Type</th><th style={{width:154}}>Category</th>
                    <th style={{width:156,textAlign:'right'}}>Amount</th>
                    {details && <th style={{width:90}}>Recurring</th>}
                    <th style={{width:40}} aria-label="Exclude"/>
                  </tr></thead>
                  <tbody>
                    {filteredModalTransactions.map((tx, idx) => {
                      const isIncome = tx.type === 'income';
                      const isSavings = !isIncome && (tx.type === 'savings' || tx.category === 'Savings');
                      const isDuplicate = duplicateIds.has(tx.id);
                      const isEditingThisTitle = editingTitleId === tx.id;
                      const activeCat = activeConfigs[tx.category] || categoryConfigs[tx.category];
                      const catPresetTags = activeCat?.tags || [];

                      return (
                        <tr
                          key={tx.id || idx}
                          style={{
                            backgroundColor: isDuplicate ? 'var(--sunset)' : idx % 2 === 0 ? 'var(--bg-card)' : 'var(--bg-input)',
                            borderBottom: '1px solid var(--border-subtle)'
                          }}
                        >
                          {/* Date with Double-Click Inline Edit */}
                          <td style={{ padding: '8px 10px', color: 'var(--text-muted)', fontSize: '11px', whiteSpace: 'nowrap' }}>
                            {editingDateId === tx.id ? (
                              <input
                                type="text"
                                value={editingDateValue}
                                onChange={(e) => setEditingDateValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveDate(tx.id);
                                  if (e.key === 'Escape') setEditingDateId(null);
                                }}
                                onBlur={() => handleSaveDate(tx.id)}
                                autoFocus
                                style={{
                                  width: '88px',
                                  padding: '2px 5px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  borderRadius: '4px',
                                  border: '1.5px solid var(--color-primary)',
                                  outline: 'none',
                                  backgroundColor: 'var(--bg-card)'
                                }}
                              />
                            ) : (
                              <span
                                onClick={() => handleStartEditDate(tx)}
                                style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                title="Click to edit date"
                              >
                                {tx.date}
                              </span>
                            )}
                          </td>

                          {/* Description with Double-Click Inline Rename */}
                          <td style={{ padding: '8px 6px 8px 10px', fontWeight: 600, color: 'var(--text-main)', overflow: 'hidden' }}>
                            {isEditingThisTitle ? (
                              <input
                                type="text"
                                value={editingTitleValue}
                                onChange={(e) => setEditingTitleValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveTitle(tx.id);
                                  if (e.key === 'Escape') setEditingTitleId(null);
                                }}
                                onBlur={() => handleSaveTitle(tx.id)}
                                autoFocus
                                style={{
                                  width: '100%',
                                  padding: '4px 8px',
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  borderRadius: '5px',
                                  border: '1.5px solid var(--color-primary)',
                                  backgroundColor: 'var(--bg-card)',
                                  outline: 'none',
                                  boxSizing: 'border-box',
                                  boxShadow: '0 0 0 2px var(--color-primary-light)'
                                }}
                                title="Press Enter to save, Esc to cancel"
                              />
                            ) : (
                              <div
                                onClick={() => handleStartEditTitle(tx)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  cursor: 'pointer',
                                  userSelect: 'none',
                                  padding: '2px 6px',
                                  borderRadius: '6px',
                                  border: '1px solid transparent',
                                  transition: 'all 0.15s ease'
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.backgroundColor = 'var(--bg-canvas-subtle)';
                                  e.currentTarget.style.borderColor = 'var(--border-subtle)';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.backgroundColor = 'transparent';
                                  e.currentTarget.style.borderColor = 'transparent';
                                }}
                                title="Click to edit this transaction title"
                              >
                                <span
                                  style={{
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    maxWidth: '180px',
                                    display: 'block',
                                    flexShrink: 1,
                                    minWidth: 0
                                  }}
                                  title={tx.title}
                                >
                                  {tx.title}
                                </span>
                                {tx.bankSection && (parseResult.detectedSections?.length || 0) > 1 && (
                                  <span
                                    style={{
                                      fontSize: '9.5px',
                                      fontWeight: 700,
                                      padding: '1px 5px',
                                      borderRadius: '4px',
                                      whiteSpace: 'nowrap',
                                      flexShrink: 0,
                                      backgroundColor:
                                        tx.bankSectionRole === 'vault'
                                          ? 'rgba(13, 148, 136, 0.14)'
                                          : 'var(--bg-canvas-subtle)',
                                      color:
                                        tx.bankSectionRole === 'vault'
                                          ? 'var(--color-primary)'
                                          : 'var(--text-subtle)',
                                      border: `1px solid ${tx.bankSectionRole === 'vault' ? 'rgba(13, 148, 136, 0.3)' : 'var(--border-subtle)'}`,
                                    }}
                                    title={tx.isInternalTransfer ? 'Internal transfer between bank sections (excluded from Income/Expense totals)' : `Origin: ${tx.bankSection}`}
                                  >
                                    {tx.bankSectionRole === 'vault' ? `Vault: ${tx.bankSection}` : tx.bankSection}
                                  </span>
                                )}
                                <span
                                  className="material-symbols-outlined"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartEditTitle(tx);
                                  }}
                                  style={{
                                    fontSize: '13px',
                                    color: 'var(--color-primary)',
                                    opacity: 0.85,
                                    cursor: 'pointer',
                                    flexShrink: 0
                                  }}
                                  title="Click pencil or double-click to rename title"
                                >
                                  edit
                                </span>
                                {isDuplicate && (
                                  <span
                                    style={{
                                      fontSize: '9px',
                                      fontWeight: 800,
                                      padding: '1px 5px',
                                      borderRadius: '4px',
                                      backgroundColor: '#fef3c7',
                                      color: '#b45309',
                                      border: '1px solid #fde68a',
                                      whiteSpace: 'nowrap',
                                      flexShrink: 0,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px'
                                    }}
                                    title="Matches date and amount with an existing transaction in ledger"
                                  >
                                    <AlertCircle size={10} style={{ color: '#b45309' }} />
                                    <span>Duplicate</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Tags Column: Preset chips + Custom input */}
                          {details && <td style={{ padding: '6px 8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '3px', flexWrap: 'wrap', minWidth: '150px' }}>
                              {(tx.tags || []).map((tag) => (
                                <span
                                  key={tag}
                                  style={{
                                    fontSize: '9.5px',
                                    fontWeight: 700,
                                    padding: '1px 5px',
                                    borderRadius: '4px',
                                    backgroundColor: 'var(--color-primary-light)',
                                    color: 'var(--color-primary)',
                                    border: '1px solid var(--color-primary-border)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '2px',
                                    whiteSpace: 'nowrap'
                                  }}
                                >
                                  #{tag}
                                  <button
                                    type="button"
                                    onClick={() => handleToggleRowTag(tx.id, tag)}
                                    style={{
                                      border: 'none',
                                      background: 'transparent',
                                      padding: 0,
                                      cursor: 'pointer',
                                      fontSize: '10px',
                                      color: 'var(--color-primary)',
                                      lineHeight: 1
                                    }}
                                    title={`Remove tag #${tag}`}
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}

                              {/* Quick click to add preset tag - show ALL category preset tags */}
                              {(() => {
                                const allKnownTags = new Set([
                                  ...(tx.tags || []).map((t) => t.toLowerCase()),
                                  ...catPresetTags.map((t) => t.toLowerCase())
                                ]);

                                const availablePresetTags = catPresetTags.filter((t) => !(tx.tags || []).includes(t));
                                const titleAndNote = `${tx.title} ${tx.note || ''}`.toLowerCase();
                                const matchingExistingTag = availablePresetTags.find((t) => titleAndNote.includes(t.toLowerCase()));

                                // Find a genuinely NEW candidate from the title/narration that does NOT exist in presets
                                const titleWords = tx.title
                                  .toLowerCase()
                                  .replace(/[^a-z0-9\s-]/g, ' ')
                                  .split(/\s+/)
                                  .map((w) => w.trim())
                                  .filter(
                                    (w) =>
                                      w.length >= 3 &&
                                      !['the', 'and', 'for', 'bank', 'payment', 'transfer', 'txn', 'card', 'upi', 'pos', 'dr', 'cr', 'inc', 'ltd', 'pvt'].includes(w)
                                  );

                                const newCandidate = titleWords.find((w) => !allKnownTags.has(w));
                                const primarySuggestedTag = newCandidate || null;

                                return (
                                  <>
                                    {availablePresetTags.map((pTag) => {
                                      const isMatched = matchingExistingTag === pTag;
                                      return (
                                        <button
                                          key={pTag}
                                          type="button"
                                          onClick={() => handleToggleRowTag(tx.id, pTag)}
                                          style={{
                                            fontSize: '9px',
                                            fontWeight: isMatched ? 700 : 600,
                                            padding: '1px 5px',
                                            borderRadius: '3px',
                                            backgroundColor: isMatched ? 'var(--color-primary-light)' : 'var(--bg-canvas-subtle)',
                                            color: isMatched ? 'var(--color-primary)' : '#64748b',
                                            border: isMatched ? '1px solid var(--color-primary)' : '1px dashed #cbd5e1',
                                            cursor: 'pointer',
                                            whiteSpace: 'nowrap'
                                          }}
                                          title={`Click to add #${pTag}${isMatched ? ' (Matches transaction title)' : ''}`}
                                        >
                                          +{isMatched ? '⭐' : ''}#{pTag}
                                        </button>
                                      );
                                    })}

                                    {/* Custom tag input with ghost auto-suggestion for NEW non-existing tags */}
                                    <input
                                      type="text"
                                      placeholder={primarySuggestedTag ? `+${primarySuggestedTag} ↵` : '+tag'}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          const val = e.currentTarget.value.trim();
                                          if (val) {
                                            handleAddCustomTag(tx.id, val);
                                          } else if (primarySuggestedTag) {
                                            handleAddCustomTag(tx.id, primarySuggestedTag);
                                          }
                                          e.currentTarget.value = '';
                                        }
                                      }}
                                      style={{
                                        minWidth: primarySuggestedTag ? '58px' : '42px',
                                        maxWidth: '90px',
                                        fontSize: '9.5px',
                                        padding: '1px 5px',
                                        borderRadius: '3px',
                                        border: '1px solid var(--border-subtle)',
                                        backgroundColor: 'var(--bg-card)',
                                        outline: 'none',
                                        color: 'var(--text-main)'
                                      }}
                                      title={primarySuggestedTag ? `Hit Enter to add new tag #${primarySuggestedTag}, or type custom tag` : 'Type custom tag name and hit Enter'}
                                    />
                                  </>
                                );
                              })()}
                            </div>
                          </td>}

                          {/* Type Toggle */}
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleToggleType(tx.id)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                padding: '2px 7px',
                                borderRadius: '9999px',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                border: '1px solid',
                                cursor: 'pointer',
                                backgroundColor: isIncome ? '#dcfce7' : '#ffe4e6',
                                color: isIncome ? '#15803d' : '#be123c',
                                borderColor: isIncome ? '#86efac' : '#fda4af',
                                transition: 'all 120ms ease',
                                whiteSpace: 'nowrap'
                              }}
                              title="Click to toggle between Income and Expense"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: '12px' }}>
                                {isIncome ? 'arrow_downward' : 'arrow_upward'}
                              </span>
                              <span>{isIncome ? 'Income (+)' : isSavings ? 'Savings' : 'Expense (-)'}</span>
                            </button>
                          </td>

                          {/* Category Selector */}
                          <td style={{ padding: '8px 10px' }}>
                            <select
                              value={tx.category}
                              onChange={(e) => handleChangeCategory(tx.id, e.target.value as CategoryKey)}
                              style={{
                                padding: '2px 6px',
                                borderRadius: '4px',
                                border: '1px solid var(--border-subtle)',
                                fontSize: '11px',
                                color: 'var(--text-main)',
                                backgroundColor: 'var(--bg-card)',
                                outline: 'none',
                                maxWidth: '120px'
                              }}
                            >
                              {Object.values(activeConfigs).map((c) => (
                                <option key={c.key} value={c.key}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            {suggestions.has(tx.id) && <button className="suggestion"
                              title="Suggested from matching expenses or corrections in this review"
                              onClick={() => handleChangeCategory(tx.id, suggestions.get(tx.id)!)}>
                              Use {activeConfigs[suggestions.get(tx.id)!].label}
                            </button>}
                          </td>

                          {/* Amount with Double-Click Inline Edit */}
                          <td
                            style={{
                              padding: '8px 10px',
                              textAlign: 'right',
                              fontWeight: 800,
                              color: isIncome || isSavings ? 'var(--accent)' : 'var(--apricot)',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {editingAmountId === tx.id ? (
                              <input
                                type="number"
                                step="0.01"
                                value={editingAmountValue}
                                onChange={(e) => setEditingAmountValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveAmount(tx.id);
                                  if (e.key === 'Escape') setEditingAmountId(null);
                                }}
                                onBlur={() => handleSaveAmount(tx.id)}
                                autoFocus
                                style={{
                                  width: '95px',
                                  padding: '3px 6px',
                                  fontSize: '11.5px',
                                  fontWeight: 800,
                                  borderRadius: '4px',
                                  border: '1.5px solid var(--color-primary)',
                                  textAlign: 'right',
                                  outline: 'none',
                                  backgroundColor: 'var(--bg-card)',
                                  boxShadow: '0 0 0 2px var(--color-primary-light)'
                                }}
                              />
                            ) : (
                              <div
                                onClick={() => handleStartEditAmount(tx)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'flex-end',
                                  gap: '4px',
                                  cursor: 'pointer',
                                  padding: '2px 4px',
                                  borderRadius: '4px',
                                  border: '1px solid transparent',
                                  transition: 'all 0.15s ease'
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.backgroundColor = 'var(--bg-canvas-subtle)';
                                  e.currentTarget.style.borderColor = 'var(--border-subtle)';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.backgroundColor = 'transparent';
                                  e.currentTarget.style.borderColor = 'transparent';
                                }}
                                title="Click or click pencil to edit amount"
                              >
                                {tx.balanceMismatch && (
                                  <span
                                    className="material-symbols-outlined"
                                    style={{ fontSize: '15px', color: '#f59e0b', cursor: 'help' }}
                                    title={`Running Balance Tally Mismatch! Expected: ${formatCurrency(tx.expectedBalance || 0)}`}
                                  >
                                    warning
                                  </span>
                                )}
                                <span>
                                  {isIncome ? '+' : isSavings ? '' : '-'}{formatCurrency(tx.amount)}
                                </span>
                                <span
                                  className="material-symbols-outlined"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartEditAmount(tx);
                                  }}
                                  style={{ fontSize: '12px', color: 'var(--color-primary)', opacity: 0.7 }}
                                  title="Edit amount"
                                >
                                  edit
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Recurring Toggle */}
                          {details && <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleToggleRecurring(tx.id)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                padding: '2px 7px',
                                borderRadius: '6px',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                border: '1px solid',
                                cursor: 'pointer',
                                backgroundColor: tx.isRecurring ? '#eff6ff' : 'var(--bg-canvas-subtle)',
                                color: tx.isRecurring ? '#2563eb' : 'var(--text-muted)',
                                borderColor: tx.isRecurring ? '#bfdbfe' : '#e2e8f0',
                                transition: 'all 120ms ease',
                                whiteSpace: 'nowrap'
                              }}
                              title="Click to toggle recurring subscription/charge"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: '13px' }}>
                                {tx.isRecurring ? 'sync' : 'sync_disabled'}
                              </span>
                              <span className="recurring-btn-text">{tx.isRecurring ? 'Recurring' : 'One-off'}</span>
                            </button>
                          </td>}

                          {/* Delete Row */}
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(tx.id)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: '2px',
                                display: 'inline-flex',
                                alignItems: 'center'
                              }}
                              title="Exclude this line from import"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>delete</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <footer>
              <button onClick={backToSource}>Back</button>
              <p role="status">{confirmRisk ?
                'Possible duplicates or balance mismatches remain. Import these entries anyway?' :
                'Showing ' + filteredModalTransactions.length + ' of ' + modalTransactions.length + '. Filters only change this view.'}</p>
              <button className="import-primary" disabled={!modalTransactions.length} onClick={handleConfirmImport}>
                {confirmRisk ? 'Import anyway' : 'Import all ' + activeModalTransactions.length + (activeModalTransactions.length === 1 ? ' entry' : ' entries')}
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Interactive Column Mapper Modal */}
      {isColumnMapperOpen && parseResult && (
        <div className="mapper-surface"><ColumnMapperModal
          isOpen={isColumnMapperOpen}
          onClose={() => setIsColumnMapperOpen(false)}
          rawColumns={parseResult.rawColumns || ['Date', 'Ref No', 'Description', 'Debit', 'Credit', 'Balance']}
          rawRows={parseResult.rawRows || []}
          fileName={parseResult.fileName}
          onApplyMapping={(mappedTxs) => {
            const detected = detectRecurringTransactions(mappedTxs, existingTransactions);
            setBeforeChange(null);
            setCorrections(new Set());
            setFilterType('all');
            setModalTransactions(detected);
          }}
        /></div>
      )}
        </div>, document.body)}
    </div>
  );
};

