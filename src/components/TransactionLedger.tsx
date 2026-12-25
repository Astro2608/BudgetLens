import React, { useState, useMemo } from 'react';
import { dateRows } from '../utils/transactionFilters';
import { Transaction, CategoryKey, CategoryConfig } from '../types/finance';
import { exportToCSV, exportToMarkdown } from '../utils/exportUtils';
import { DEFAULT_CATEGORY_CONFIGS, getCategoryConfig } from '../config/categoryConfig';
import { useCurrency } from '../context/CurrencyContext';
import { SectionInfoButton } from './SectionInfoButton';
import { getSmartTags } from '../utils/tagUtils';

interface TransactionLedgerProps {
  onDeleteMonth?: (month:string)=>void;
  transactions: Transaction[];
  categoryConfigs?: Record<CategoryKey, CategoryConfig>;
  onEditTransaction?: (tx: Transaction) => void;
  onDeleteTransaction?: (id: string) => void;
  onExport?: () => void;
}

export const TransactionLedger: React.FC<TransactionLedgerProps> = ({
  transactions,
  categoryConfigs = DEFAULT_CATEGORY_CONFIGS,
  onEditTransaction,
  onDeleteTransaction,
  onDeleteMonth,
  onExport
}) => {
  const { formatCurrency, currencyCode } = useCurrency();
  const [activeFilter, setActiveFilter] = useState<'all' | 'income' | 'expense' | 'recurring' | 'vaults'>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [month,setMonth] = useState('');
  const [from,setFrom] = useState('');
  const [to,setTo] = useState('');
  const [oldest,setOldest] = useState(false);
  const months = useMemo(()=>Array.from(new Set(transactions.map(t=>t.date.slice(0,7)))).sort().reverse(),[transactions]);
  const expand = ()=>{setCurrentPage(1);setIsArchiveOpen(true);};
  const [selectedReceiptTx, setSelectedReceiptTx] = useState<Transaction | null>(null);
  const [expandedRecurringGroups, setExpandedRecurringGroups] = useState<Set<string>>(new Set());
  const [itemsPerPage, setItemsPerPage] = useState<number>(100);
  const [itemsPerPageInput, setItemsPerPageInput] = useState<string>('100');

  const handleItemsPerPageChange = (valStr: string) => {
    setItemsPerPageInput(valStr);
    const parsed = parseInt(valStr, 10);
    if (!isNaN(parsed) && parsed > 0) {
      setItemsPerPage(Math.min(parsed, 1000));
      setCurrentPage(1);
    }
  };

  const handleItemsPerPageBlur = () => {
    const parsed = parseInt(itemsPerPageInput, 10);
    if (isNaN(parsed) || parsed < 1) {
      setItemsPerPage(100);
      setItemsPerPageInput('100');
      setCurrentPage(1);
    } else {
      const clamped = Math.min(Math.max(1, parsed), 1000);
      setItemsPerPage(clamped);
      setItemsPerPageInput(String(clamped));
    }
  };

  const handleSelectPreset = (preset: number) => {
    setItemsPerPage(preset);
    setItemsPerPageInput(String(preset));
    setCurrentPage(1);
  };

  // Extract all unique tags present across transactions in the ledger
  const allAvailableTags = useMemo(() => {
    const tagSet = new Set<string>();
    transactions.forEach((t) => {
      (t.tags || []).forEach((tg) => {
        const clean = tg.trim().toLowerCase().replace(/^#/, '');
        if (clean) tagSet.add(clean);
      });
    });
    return Array.from(tagSet).sort();
  }, [transactions]);

  // Toggle cycling through all available tags: All -> Tag1 -> Tag2 -> ... -> All
  const handleToggleTagFilter = () => {
    if (allAvailableTags.length === 0) return;
    setCurrentPage(1);
    if (!selectedTagFilter) {
      setSelectedTagFilter(allAvailableTags[0]);
    } else {
      const currIdx = allAvailableTags.indexOf(selectedTagFilter);
      if (currIdx === -1 || currIdx === allAvailableTags.length - 1) {
        setSelectedTagFilter(null);
      } else {
        setSelectedTagFilter(allAvailableTags[currIdx + 1]);
      }
    }
  };

  const isVaultRelated = (t: Transaction): boolean =>
    t.bankSectionRole === 'vault' ||
    Boolean(t.isInternalTransfer) ||
    t.type === 'savings' ||
    t.category === 'Savings' ||
    (t.tags || []).some((tg) => {
      const clean = tg.trim().toLowerCase().replace(/^#/, '');
      return clean === 'vault' || clean.startsWith('vault-');
    });

  // Detect available account/vault sources from durable tags & bankSection metadata
  const availableSources = useMemo(() => {
    const map = new Map<string, { key: string; label: string; role: 'main' | 'vault' }>();
    transactions.forEach((t) => {
      if (t.bankSectionRole === 'vault' && t.bankSection) {
        map.set(`section:${t.bankSection}`, { key: `section:${t.bankSection}`, label: t.bankSection, role: 'vault' });
      } else if (t.bankSectionRole === 'main' && t.bankSection) {
        map.set(`section:${t.bankSection}`, { key: `section:${t.bankSection}`, label: t.bankSection, role: 'main' });
      } else {
        (t.tags || []).forEach((tg) => {
          const clean = tg.trim().toLowerCase().replace(/^#/, '');
          if (clean === 'main-account' && !map.has('tag:main-account')) {
            map.set('tag:main-account', { key: 'tag:main-account', label: 'Main Account', role: 'main' });
          } else if (clean.startsWith('vault-') && !map.has(`tag:${clean}`)) {
            const nice = clean
              .slice(6)
              .split('-')
              .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
              .join(' ');
            map.set(`tag:${clean}`, { key: `tag:${clean}`, label: nice || clean, role: 'vault' });
          }
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.role !== b.role) return a.role === 'main' ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
  }, [transactions]);

  const hasMultiSource = availableSources.length > 1;
  const vaultCount = useMemo(() => transactions.filter(isVaultRelated).length, [transactions]);

  const dated = useMemo(()=>dateRows(transactions,month,from,to,oldest),[transactions,month,from,to,oldest]);
  const grouped = activeFilter==='recurring' && !month && !from && !to && !searchTerm && !selectedTagFilter && sourceFilter==='all';
  const filtered = useMemo(() => {
    let list = dated;

    if (activeFilter === 'income') {
      list = list.filter((t) => t.type === 'income' && !t.isInternalTransfer);
    } else if (activeFilter === 'expense') {
      list = list.filter((t) => t.type === 'expense' && t.category !== 'Savings' && !t.isInternalTransfer);
    } else if (activeFilter === 'recurring') {
      list = list.filter((t) => t.isRecurring);
    } else if (activeFilter === 'vaults') {
      list = list.filter(isVaultRelated);
    }

    if (sourceFilter !== 'all') {
      if (sourceFilter.startsWith('section:')) {
        const name = sourceFilter.slice(8);
        list = list.filter((t) => t.bankSection === name);
      } else if (sourceFilter.startsWith('tag:')) {
        const tag = sourceFilter.slice(4).toLowerCase();
        list = list.filter((t) =>
          (t.tags || []).some((tg) => tg.trim().toLowerCase().replace(/^#/, '') === tag)
        );
      }
    }

    if (selectedTagFilter) {
      list = list.filter((t) =>
        (t.tags || []).some((tg) => tg.trim().toLowerCase().replace(/^#/, '') === selectedTagFilter.toLowerCase())
      );
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim().replace(/^#/, '');
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          t.category.toLowerCase().includes(q) ||
          (t.source && t.source.toLowerCase().includes(q)) ||
          (t.bankSection && t.bankSection.toLowerCase().includes(q)) ||
          (t.note && t.note.toLowerCase().includes(q)) ||
          (t.tags && t.tags.some((tag) => tag.toLowerCase().includes(q))) ||
          t.date.includes(q)
      );
    }

    return list;
  }, [dated, activeFilter, sourceFilter, selectedTagFilter, searchTerm]);

  // Quick inline tally for Vaults view (or when filtering to a specific vault source)
  const vaultStripSummary = useMemo(() => {
    const selectedMeta = availableSources.find((s) => s.key === sourceFilter);
    const showStrip = activeFilter === 'vaults' || selectedMeta?.role === 'vault';
    if (!showStrip) return null;

    // Count vault-side legs so mirrored Main+Vault transfers never double-count
    const vaultLegs = filtered.filter(
      (t) =>
        t.bankSectionRole === 'vault' ||
        (t.tags || []).some((tg) => {
          const clean = tg.trim().toLowerCase().replace(/^#/, '');
          return clean === 'vault' || clean.startsWith('vault-');
        })
    );
    const rows = vaultLegs.length > 0 ? vaultLegs : filtered;
    let deposited = 0;
    let withdrawn = 0;
    for (const t of rows) {
      const amt = Math.abs(t.amount);
      if (t.vaultDirection === 'in') deposited += amt;
      else if (t.vaultDirection === 'out') withdrawn += amt;
      else if (t.type === 'income' || t.type === 'savings' || t.category === 'Savings') deposited += amt;
      else withdrawn += amt;
    }
    return {
      label: selectedMeta?.label || 'Vaults & Transfers',
      deposited,
      withdrawn,
      net: deposited - withdrawn,
      count: rows.length,
    };
  }, [activeFilter, sourceFilter, availableSources, filtered]);

  // Reset page when filter or search changes
  const handleFilterChange = (filter: 'all' | 'income' | 'expense' | 'recurring' | 'vaults') => {
    setActiveFilter(filter);
    setCurrentPage(1);
  };

  const handleSearchChange = (val: string) => {
    setSearchTerm(val);
    setCurrentPage(1);
  };

  // Build recurring merchant groups for the smart recurring view
  const recurringGroups = useMemo(() => {
    if (activeFilter !== 'recurring') return [];
    const allRecurring = filtered;
    const groupMap = new Map<string, {
      key: string;
      displayName: string;
      transactions: Transaction[];
      category: CategoryKey;
      avgAmount: number;
      lastDate: string;
      type: string;
    }>();

    allRecurring.forEach((tx) => {
      // Normalize merchant name for grouping
      const rawKey = tx.title
        .toLowerCase()
        .replace(/(\d{4,})/g, '') // strip long ref numbers
        .replace(/[^a-z0-9\s]/g, ' ')
        .trim()
        .replace(/\s+/g, ' ')
        .split(' ')
        .slice(0, 4) // take first 4 meaningful words
        .join(' ');
      const key = rawKey || tx.title.toLowerCase().substring(0, 12);
      const existing = groupMap.get(key);
      if (existing) {
        existing.transactions.push(tx);
        if (tx.date > existing.lastDate) {
          existing.lastDate = tx.date;
          existing.category = tx.category;
        }
      } else {
        groupMap.set(key, {
          key,
          displayName: tx.title,
          transactions: [tx],
          category: tx.category,
          avgAmount: tx.amount,
          lastDate: tx.date,
          type: tx.type
        });
      }
    });

    // Compute avg amount per group and sort by highest monthly spend descending
    const groups = Array.from(groupMap.values()).map((g) => ({
      ...g,
      avgAmount: g.transactions.reduce((sum, t) => sum + t.amount, 0) / g.transactions.length
    }));

    // Only include merchants that have appeared at least 3 times (3 months)
    const confirmedGroups = groups.filter((g) => g.transactions.length >= 3);
    confirmedGroups.sort((a, b) => b.avgAmount - a.avgAmount);
    return confirmedGroups;
  }, [filtered, activeFilter]);

  const totalMonthlyRecurring = useMemo(() => {
    // Unique recurring merchants, sum one avg charge each = estimated monthly
    return recurringGroups
      .filter((g) => g.type === 'expense')
      .reduce((sum, g) => sum + g.avgAmount, 0);
  }, [recurringGroups]);

  const totalRecurringIncome = useMemo(() => {
    return recurringGroups
      .filter((g) => g.type === 'income')
      .reduce((sum, g) => sum + g.avgAmount, 0);
  }, [recurringGroups]);

  // Determine which transactions to display
  const displayedList = useMemo(() => {
    if (!isArchiveOpen) {
      return filtered.slice(0, 6);
    }
    const startIdx = (currentPage - 1) * itemsPerPage;
    return filtered.slice(startIdx, startIdx + itemsPerPage);
  }, [filtered, isArchiveOpen, currentPage, itemsPerPage]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  React.useEffect(()=>setCurrentPage(p=>Math.min(p,totalPages)),[totalPages]);

  const toggleRecurringGroup = (key: string) => {
    setExpandedRecurringGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="BudgetLens-card" id="transactions-section" style={{ gap: '1.25rem' }}>
      {/* 1. Header with Title & Badge */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          paddingBottom: '0.5rem',
          borderBottom: '1px solid var(--border-subtle)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-primary-light)',
              color: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid var(--color-primary-border)'
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>account_balance</span>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
                Transaction history
              </h3>
              <SectionInfoButton
                title="Transaction Ledger"
                description="Searchable, filterable audit ledger of all recorded inflows, expenses, and savings transfers."
                howItWorks="Filter by category, search by merchant keywords, delete entries, and export a local copy as CSV or Markdown."
                example="Search for 'Grab' to see all transit rides, or filter by 'Income (+)' to audit paycheck deposits."
              />
              {isArchiveOpen && (
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    backgroundColor: 'var(--color-primary-light)',
                    color: 'var(--color-primary)',
                    border: '1px solid var(--color-primary-border)'
                  }}
                >
                  Archive View Active
                </span>
              )}
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
              Entries saved in this browser · Newest first
            </p>
          </div>
        </div>

        {/* Total Ledger Stats */}
        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
          {transactions.length} Recorded Transactions
        </span>
      </div>

      <div className="ledger-dates">
        <label>Month<select value={month} onChange={e=>{setMonth(e.target.value);setFrom('');setTo('');expand();}}>
          <option value="">All months</option>
          {month && !months.includes(month) && <option value={month}>{month} (empty)</option>}
          {months.map(m=><option key={m} value={m}>{new Date(m+'-01T00:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</option>)}
        </select></label>
        <label>From<input type="date" value={from} onChange={e=>{setMonth('');setFrom(e.target.value);expand();}}/></label>
        <label>To<input type="date" value={to} onChange={e=>{setMonth('');setTo(e.target.value);expand();}}/></label>
        <label>Date order<select value={oldest?'asc':'desc'} onChange={e=>{setOldest(e.target.value==='asc');expand();}}>
          <option value="desc">Newest first</option><option value="asc">Oldest first</option>
        </select></label>
        {(month || from || to) && <button onClick={()=>{setMonth('');setFrom('');setTo('');expand();}}>Clear dates</button>}
        {month && months.includes(month) && onDeleteMonth && (activeFilter==='all' && !selectedTagFilter && !searchTerm
          ? <button className="ledger-remove" onClick={()=>onDeleteMonth(month)}>Delete month ({filtered.length})</button>
          : <span>Clear search, tags and type filters to delete the whole month.</span>)}
        {from && to && from>to && <span role="alert">Choose an end date on or after the start date.</span>}
      </div>
      {/* 2. Embedded Search Bar & Filter Controls */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {/* Full-width Search Input */}
        <div style={{ position: 'relative' }}>
          <span
            className="material-symbols-outlined"
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              fontSize: '18px'
            }}
          >
            search
          </span>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search by merchant, title, category, or date..."
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem 0.5rem 2.25rem',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas-subtle)',
              fontSize: '13px',
              color: 'var(--text-main)',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => handleSearchChange('')}
              style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>cancel</span>
            </button>
          )}
        </div>

        {/* Filter Pills & Export Action Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          {/* Left: Type Filter Chips */}
          <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
            {(['all', 'income', 'expense', 'recurring', ...(vaultCount > 0 ? ['vaults'] : [])] as ('all' | 'income' | 'expense' | 'recurring' | 'vaults')[]).map((filter) => {
              const isActive = activeFilter === filter;
              const labels: Record<'all' | 'income' | 'expense' | 'recurring' | 'vaults', string> = {
                all: 'All Activity',
                income: 'Income (+)',
                expense: 'Outflows (-)',
                recurring: 'Recurring',
                vaults: `Vaults (${vaultCount})`,
              };
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => handleFilterChange(filter)}
                  style={{
                    padding: '0.35rem 0.75rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid',
                    borderColor: isActive ? 'var(--color-primary-border)' : 'var(--border-subtle)',
                    backgroundColor: isActive ? 'var(--color-primary-light)' : 'var(--bg-card)',
                    color: isActive ? 'var(--color-primary)' : 'var(--text-muted)',
                    fontSize: '12px',
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer',
                    transition: 'all 150ms ease'
                  }}
                >
                  {labels[filter]}
                </button>
              );
            })}

            {/* Direct Source / Vault Selector (visible when Main + Vault sources exist) */}
            {hasMultiSource && (
              <select
                aria-label="Filter by account or vault source"
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value);
                  setCurrentPage(1);
                }}
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid',
                  borderColor: sourceFilter !== 'all' ? 'var(--color-primary)' : 'var(--border-subtle)',
                  backgroundColor: sourceFilter !== 'all' ? 'var(--color-primary-light)' : 'var(--bg-card)',
                  color: sourceFilter !== 'all' ? 'var(--color-primary)' : 'var(--text-muted)',
                  fontSize: '12px',
                  fontWeight: sourceFilter !== 'all' ? 700 : 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  outline: 'none',
                }}
              >
                <option value="all">Source: All</option>
                {availableSources.map((src) => (
                  <option key={src.key} value={src.key}>
                    {src.role === 'vault' ? `Vault: ${src.label}` : src.label}
                  </option>
                ))}
              </select>
            )}

            {/* Tag Toggle Filter Button */}
            <button
              type="button"
              onClick={handleToggleTagFilter}
              title="Filter transactions by tag. Click to cycle through all available tags in your ledger."
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '0.35rem 0.75rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid',
                borderColor: selectedTagFilter ? 'var(--color-primary)' : 'var(--border-subtle)',
                backgroundColor: selectedTagFilter ? 'var(--color-primary-light)' : 'var(--bg-card)',
                color: selectedTagFilter ? 'var(--color-primary)' : 'var(--text-muted)',
                fontSize: '12px',
                fontWeight: selectedTagFilter ? 700 : 500,
                cursor: allAvailableTags.length > 0 ? 'pointer' : 'default',
                opacity: allAvailableTags.length > 0 ? 1 : 0.65,
                transition: 'all 150ms ease'
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>
                label
              </span>
              <span>
                {selectedTagFilter ? `Tag: #${selectedTagFilter}` : 'Tag: All'}
              </span>
              {selectedTagFilter ? (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedTagFilter(null);
                    setCurrentPage(1);
                  }}
                  style={{
                    marginLeft: '2px',
                    padding: '0 3px',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(0, 0, 0, 0.08)',
                    fontSize: '11px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    lineHeight: '1.2'
                  }}
                  title="Clear tag filter"
                >
                  ✕
                </span>
              ) : allAvailableTags.length > 0 ? (
                <span style={{ fontSize: '10px', opacity: 0.75, fontWeight: 700 }}>
                  ({allAvailableTags.length})
                </span>
              ) : null}
            </button>
          </div>

          {/* Right: Export & View Options */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {/* Quick Export Dropdown/Buttons */}
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                onClick={() => {
                  exportToCSV(transactions);
                  onExport?.();
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '0.35rem 0.6rem',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-canvas-subtle)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
                title="Export as CSV"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '15px', color: 'var(--accent)' }}>download</span>
                CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  exportToMarkdown(transactions, currencyCode);
                  onExport?.();
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '0.35rem 0.6rem',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-canvas-subtle)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
                title="Export as Markdown"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '15px', color: '#9333ea' }}>description</span>
                MD
              </button>
            </div>

            {/* Archive Toggle Button */}
            <button
              type="button"
              onClick={() => setIsArchiveOpen((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '0.35rem 0.75rem',
                borderRadius: '8px',
                backgroundColor: isArchiveOpen ? '#0f172a' : 'var(--bg-canvas-subtle)',
                color: isArchiveOpen ? 'white' : 'var(--text-main)',
                border: '1px solid var(--border-subtle)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '16px', color: isArchiveOpen ? '#38bdf8' : 'var(--color-primary)' }}>
                {isArchiveOpen ? 'unfold_less' : 'inventory_2'}
              </span>
              <span>{isArchiveOpen ? 'Compact Mode (Top 6)' : 'View Statement Archive'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. Transaction Items Container */}
      {grouped ? (
        /* === SMART RECURRING GROUPED VIEW === */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>

          {/* Summary Ribbon */}
          {recurringGroups.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.75rem',
                padding: '0.875rem 1rem',
                borderRadius: 'var(--radius-lg)',
                background: 'linear-gradient(135deg, #8873d914 0%, #8b5cf608 100%)',
                border: '1px solid #e0e7ff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: '140px' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '20px', color: 'var(--accent)' }}>autorenew</span>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>Est. Monthly Recurring Cost</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--apricot)', letterSpacing: '-0.5px' }}>
                    {formatCurrency(totalMonthlyRecurring)}
                  </div>
                </div>
              </div>
              {totalRecurringIncome > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: '140px' }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '20px', color: 'var(--accent)' }}>payments</span>
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>Recurring Income</div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--accent)', letterSpacing: '-0.5px' }}>
                      {formatCurrency(totalRecurringIncome)}
                    </div>
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: '110px' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '20px', color: '#8b5cf6' }}>grid_view</span>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>Unique Charges</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.5px' }}>
                    {recurringGroups.length}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: '110px' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '20px', color: 'var(--apricot)' }}>calendar_month</span>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>Est. Annual</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.5px' }}>
                    {formatCurrency(totalMonthlyRecurring * 12)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Merchant Group Cards */}
          {recurringGroups.length === 0 ? (
            <div
              style={{
                padding: '3rem 1rem',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '13px',
                backgroundColor: 'var(--bg-canvas-subtle)',
                borderRadius: 'var(--radius-lg)',
                border: '1px dashed var(--border-subtle)'
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '32px', color: '#cbd5e1', display: 'block', marginBottom: '8px' }}>autorenew</span>
              <strong style={{ display: 'block', marginBottom: '6px', color: 'var(--text-main)', fontSize: '14px' }}>No Confirmed Recurring Charges Yet</strong>
              BudgetLens requires a charge to appear <strong>at least 3 times</strong> (3 months) before listing it here. Import more months of data and recurring charges will be automatically identified.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {recurringGroups.map((group) => {
                const config = getCategoryConfig(group.category, categoryConfigs);
                const isExpanded = expandedRecurringGroups.has(group.key);
                const isIncome = group.type === 'income';
                const sortedOccurrences = group.transactions;
                const cadenceLabel = group.transactions.length >= 6 ? 'Bi-Monthly' :
                  group.transactions.length >= 3 ? 'Monthly' : 'Confirmed';

                return (
                  <div
                    key={group.key}
                    style={{
                      borderRadius: 'var(--radius-lg)',
                      border: '1px solid var(--border-subtle)',
                      backgroundColor: 'var(--bg-card)',
                      overflow: 'hidden',
                      transition: 'box-shadow 0.2s ease'
                    }}
                  >
                    {/* Group Header Row - click to expand */}
                    <button
                      type="button"
                      onClick={() => toggleRecurringGroup(group.key)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.75rem 0.875rem',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      {/* Category icon */}
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: 'var(--radius-md)',
                          backgroundColor: `${config.color}18`,
                          color: config.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>{config.icon}</span>
                      </div>

                      {/* Merchant name + badges */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: '13px',
                              fontWeight: 700,
                              color: 'var(--text-main)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: '200px'
                            }}
                            title={group.displayName}
                          >
                            {group.displayName}
                          </span>
                          <span
                            style={{
                              fontSize: '9.5px',
                              fontWeight: 700,
                              padding: '1px 7px',
                              borderRadius: '5px',
                              backgroundColor: '#e0e7ff',
                              color: '#4338ca',
                              border: '1px solid #c7d2fe',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            🔁 {cadenceLabel}
                          </span>
                          <span
                            style={{
                              fontSize: '9.5px',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '5px',
                              backgroundColor: `${config.color}15`,
                              color: 'var(--text-main)',
                              border: `1px solid ${config.color}40`,
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {config.label}
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                          {group.transactions.length} occurrence{group.transactions.length !== 1 ? 's' : ''} · Last: {group.lastDate}
                        </div>
                      </div>

                      {/* Avg amount */}
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div
                          style={{
                            fontSize: '14px',
                            fontWeight: 800,
                            color: isIncome ? 'var(--accent)' : 'var(--apricot)'
                          }}
                        >
                          {isIncome ? '+' : '-'}{formatCurrency(group.avgAmount)}
                        </div>
                        <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-subtle)' }}>avg / charge</div>
                      </div>

                      {/* Chevron */}
                      <span
                        className="material-symbols-outlined"
                        style={{
                          fontSize: '18px',
                          color: 'var(--text-muted)',
                          transition: 'transform 0.2s ease',
                          transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                          flexShrink: 0
                        }}
                      >
                        expand_more
                      </span>
                    </button>

                    {/* Expanded occurrences list */}
                    {isExpanded && (
                      <div
                        style={{
                          borderTop: '1px solid var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas-subtle)',
                          padding: '0.375rem 0.5rem'
                        }}
                      >
                        {sortedOccurrences.map((tx) => (
                          <div
                            key={tx.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.5rem 0.625rem',
                              borderRadius: '8px',
                              gap: '0.5rem'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
                              <span className="material-symbols-outlined" style={{ fontSize: '14px', color: 'var(--text-muted)', flexShrink: 0 }}>calendar_today</span>
                              <span style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{tx.date}</span>
                              {(tx.tags || []).length > 0 && (
                                <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap' }}>
                                  {(tx.tags || []).map((tag) => (
                                    <span
                                      key={tag}
                                      style={{
                                        fontSize: '9px',
                                        fontWeight: 700,
                                        padding: '1px 5px',
                                        borderRadius: '4px',
                                        backgroundColor: 'var(--color-primary-light)',
                                        color: 'var(--color-primary)',
                                        border: '1px solid var(--color-primary-border)'
                                      }}
                                    >
                                      #{tag.replace(/^#/, '')}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                              <span
                                style={{
                                  fontSize: '12.5px',
                                  fontWeight: 700,
                                  color: isIncome ? 'var(--accent)' : 'var(--apricot)'
                                }}
                              >
                                {isIncome ? '+' : '-'}{formatCurrency(tx.amount)}
                              </span>
                              {onEditTransaction && (
                                <button
                                  type="button"
                                  onClick={() => onEditTransaction(tx)}
                                  style={{
                                    width: '26px', height: '26px', borderRadius: '7px',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    color: '#a78bfa', backgroundColor: 'rgba(139, 92, 246, 0.12)',
                                    border: '1px solid rgba(139, 92, 246, 0.25)', cursor: 'pointer'
                                  }}
                                  title="Edit this occurrence"
                                >
                                  <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>edit</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* === NORMAL FLAT LIST VIEW === */
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.375rem',
            maxHeight: isArchiveOpen ? '520px' : 'none',
            overflowY: isArchiveOpen ? 'auto' : 'visible',
            paddingRight: isArchiveOpen ? '4px' : '0'
          }}
        >
          {displayedList.length === 0 ? (
            <div
              style={{
                padding: '3rem 1rem',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '13px',
                backgroundColor: 'var(--bg-canvas-subtle)',
                borderRadius: 'var(--radius-lg)',
                border: '1px dashed var(--border-subtle)'
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '32px', color: '#cbd5e1', display: 'block', marginBottom: '8px' }}>
                receipt_long
              </span>
              No transactions match {selectedTagFilter ? `tag "#${selectedTagFilter}"` : searchTerm ? `"${searchTerm}"` : `filter "${activeFilter}"`}. Try adjusting your filters.
            </div>
          ) : (
            <>
              {vaultStripSummary && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    padding: '0.625rem 0.875rem',
                    marginBottom: '0.5rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(13, 148, 136, 0.07)',
                    border: '1px solid rgba(13, 148, 136, 0.24)',
                    fontSize: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-primary)', fontWeight: 700 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>savings</span>
                    <span>{vaultStripSummary.label}</span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: '11px' }}>
                      · {vaultStripSummary.count} vault entr{vaultStripSummary.count === 1 ? 'y' : 'ies'} (excluded from main cashflow)
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', fontVariantNumeric: 'tabular-nums' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>
                      In <strong style={{ color: '#10b981' }}>+{formatCurrency(vaultStripSummary.deposited)}</strong>
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>
                      Out <strong style={{ color: 'var(--text-main)' }}>-{formatCurrency(vaultStripSummary.withdrawn)}</strong>
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>
                      Net <strong style={{ color: 'var(--color-primary)' }}>{vaultStripSummary.net >= 0 ? '+' : ''}{formatCurrency(vaultStripSummary.net)}</strong>
                    </span>
                  </div>
                </div>
              )}
            {displayedList.map((tx) => {
            const config = getCategoryConfig(tx.category, categoryConfigs);
            const isIncome = tx.type === 'income';
            const isSaving = !isIncome && (tx.type === 'savings' || tx.category === 'Savings');
            const isInternal = Boolean(tx.isInternalTransfer);
            const isVaultRow = tx.bankSectionRole === 'vault' || (tx.tags || []).some((tg) => {
              const clean = tg.trim().toLowerCase().replace(/^#/, '');
              return clean === 'vault' || clean.startsWith('vault-');
            });
            const smartTags = getSmartTags(tx);
            const displayDesc = tx.description || tx.note || '';

            const amountColor = isInternal || isSaving
              ? isVaultRow
                ? 'var(--color-primary)'
                : 'var(--text-muted)'
              : isIncome
                ? 'var(--accent)'
                : 'var(--apricot)';

            const amountText = isVaultRow && tx.vaultDirection === 'in'
              ? `→ +${formatCurrency(tx.amount)}`
              : isVaultRow && tx.vaultDirection === 'out'
                ? `← -${formatCurrency(tx.amount)}`
                : isInternal
                  ? `⇄ ${formatCurrency(tx.amount)}`
                  : isSaving
                    ? formatCurrency(tx.amount)
                    : isIncome
                      ? `+${formatCurrency(tx.amount)}`
                      : `-${formatCurrency(tx.amount)}`;

            const amountSubLabel = isVaultRow && tx.vaultDirection === 'in'
              ? `Into ${tx.bankSection || 'Vault'}`
              : isVaultRow && tx.vaultDirection === 'out'
                ? `From ${tx.bankSection || 'Vault'}`
                : isInternal
                  ? 'Internal transfer'
                  : isSaving
                    ? 'Savings transfer'
                    : isIncome
                      ? 'Income'
                      : 'Expense';

            return (
              <div
                key={tx.id}
                style={{
                  padding: '0.75rem 0.625rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  borderRadius: 'var(--radius-lg)',
                  backgroundColor: isVaultRow
                    ? 'rgba(13, 148, 136, 0.04)'
                    : isInternal
                      ? 'var(--bg-canvas-subtle)'
                      : 'var(--bg-card)',
                  borderLeft: isVaultRow
                    ? '3px solid var(--color-primary)'
                    : isInternal
                      ? '3px solid var(--border-subtle)'
                      : '3px solid transparent',
                  transition: 'all 150ms ease',
                  borderBottom: '1px solid var(--border-subtle)'
                }}
              >
                {/* Left: Icon & Details */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: `${config.color}18`,
                      color: config.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: '19px' }}>{config.icon}</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, gap: '2px', flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '13px',
                          fontWeight: 700,
                          color: 'var(--text-main)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '220px'
                        }}
                      >
                        {tx.title}
                      </span>
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '1px 7px',
                          borderRadius: '6px',
                          backgroundColor: `${config.color}15`,
                          color: 'var(--text-main)',
                          border: `1px solid ${config.color}40`,
                          transition: 'all 0.2s ease'
                        }}
                      >
                        {categoryConfigs[tx.category]?.label ?? tx.category}
                      </span>
                      {(isVaultRow || isInternal || (hasMultiSource && tx.bankSection)) && (
                        <span
                          style={{
                            fontSize: '9.5px',
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: '5px',
                            backgroundColor: isVaultRow
                              ? 'rgba(13, 148, 136, 0.14)'
                              : 'var(--bg-canvas-subtle)',
                            color: isVaultRow ? 'var(--color-primary)' : 'var(--text-muted)',
                            border: `1px solid ${isVaultRow ? 'rgba(13, 148, 136, 0.3)' : 'var(--border-subtle)'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            whiteSpace: 'nowrap',
                          }}
                          title={isInternal ? 'Internal transfer between bank sections (excluded from Income/Expense totals)' : `Origin: ${tx.bankSection || 'Account'}`}
                        >
                          {isInternal ? '⇄ ' : ''}{isVaultRow ? `Vault: ${tx.bankSection || 'Vault'}` : tx.bankSection || 'Main Account'}
                        </span>
                      )}
                      {tx.isRecurring && (
                        <span
                          style={{
                            fontSize: '9.5px',
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: '5px',
                            backgroundColor: '#e0e7ff',
                            color: '#4338ca',
                            border: '1px solid #c7d2fe',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                          title="Recurring predictable charge / monthly subscription"
                        >
                          🔁 Recurring
                        </span>
                      )}
                      {smartTags.map((tag) => {
                        const cleanTag = tag.replace(/^#/, '');
                        const isMatch = (selectedTagFilter && selectedTagFilter.toLowerCase() === cleanTag.toLowerCase()) || (searchTerm.toLowerCase().replace(/^#/, '').trim() === cleanTag.toLowerCase());
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (selectedTagFilter === cleanTag) {
                                setSelectedTagFilter(null);
                              } else {
                                setSelectedTagFilter(cleanTag);
                              }
                              setCurrentPage(1);
                            }}
                            style={{
                              fontSize: '9.5px',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              backgroundColor: isMatch ? 'var(--color-primary-light)' : 'var(--bg-canvas-subtle)',
                              color: isMatch ? 'var(--color-primary)' : 'var(--text-muted)',
                              border: isMatch ? '1px solid var(--color-primary-border)' : '1px solid var(--border-subtle)',
                              whiteSpace: 'nowrap',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                            title={`Filter transactions by tag #${cleanTag}`}
                          >
                            #{cleanTag}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-subtle)' }}>
                      <span>{tx.date}</span>
                      {displayDesc && (
                        <>
                          <span>•</span>
                          <span
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: '300px',
                              color: 'var(--text-muted)'
                            }}
                            title={displayDesc}
                          >
                            {displayDesc}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Amount & Receipt/Delete Buttons */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', flexShrink: 0 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    <span
                      style={{
                        fontSize: '13.5px',
                        fontWeight: 800,
                        color: amountColor,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                      title={isInternal ? 'Excluded from main Income & Expense totals' : undefined}
                    >
                      {amountText}
                    </span>
                    <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-subtle)' }}>
                      {amountSubLabel}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '0.375rem' }}>
                    <button
                      type="button"
                      onClick={() => setSelectedReceiptTx(tx)}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-muted)',
                        backgroundColor: 'var(--bg-canvas-subtle)',
                        border: '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      title="View Transaction Receipt Details"
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: '17px' }}>receipt_long</span>
                    </button>
                    {onEditTransaction && (
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#a78bfa',
                          backgroundColor: 'rgba(139, 92, 246, 0.12)',
                          border: '1px solid rgba(139, 92, 246, 0.25)',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                        title="Edit Transaction Details"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '17px' }}>edit</span>
                      </button>
                    )}
                    {onDeleteTransaction && (
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#f87171',
                          backgroundColor: 'rgba(239, 68, 68, 0.12)',
                          border: '1px solid rgba(239, 68, 68, 0.25)',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                        title="Delete Transaction"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '17px' }}>delete</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
            </>
        )}
        </div>
      )}

      {/* 4. Footer & Pagination Controls */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          paddingTop: '0.75rem',
          borderTop: '1px solid var(--border-subtle)',
          fontSize: '12px'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
            {grouped
              ? `${recurringGroups.length} recurring merchant${recurringGroups.length !== 1 ? 's' : ''} detected — click any row to expand`
              : isArchiveOpen
                ? filtered.length === 0
                  ? '0 transactions found'
                  : `Showing ${Math.min((currentPage - 1) * itemsPerPage + 1, filtered.length)}–${Math.min(currentPage * itemsPerPage, filtered.length)} of ${filtered.length} filtered items (Page ${currentPage} of ${totalPages})`
                : `Showing recent ${Math.min(6, filtered.length)} of ${filtered.length} filtered transactions`}
          </span>

          {/* User page size input when Archive is open */}
          {!grouped && isArchiveOpen && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <label
                htmlFor="tx-per-page-input"
                style={{
                  color: 'var(--text-muted)',
                  fontSize: '11px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '14px', color: 'var(--color-primary)' }}>density_medium</span>
                <span>Load per page:</span>
              </label>
              <input
                id="tx-per-page-input"
                type="number"
                min={1}
                max={1000}
                value={itemsPerPageInput}
                onChange={(e) => handleItemsPerPageChange(e.target.value)}
                onBlur={handleItemsPerPageBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                style={{
                  width: '54px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '11px',
                  fontWeight: 700,
                  textAlign: 'center',
                  outline: 'none'
                }}
                title="Input how many transactions to load per page (e.g. 100)"
              />
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                {[25, 50, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    style={{
                      padding: '2px 6px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: itemsPerPage === preset ? 700 : 500,
                      border: itemsPerPage === preset ? '1px solid var(--color-primary)' : '1px solid var(--border-subtle)',
                      backgroundColor: itemsPerPage === preset ? 'var(--color-primary-light)' : 'var(--bg-canvas-subtle)',
                      color: itemsPerPage === preset ? 'var(--color-primary)' : 'var(--text-muted)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                    title={`Load ${preset} transactions per page`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Pagination & Archive Toggle Controls */}
        {!grouped && isArchiveOpen ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {totalPages > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '2px',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--bg-canvas-subtle)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: currentPage === 1 ? '#cbd5e1' : 'var(--text-main)',
                    cursor: currentPage === 1 ? 'not-allowed' : 'pointer'
                  }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>chevron_left</span>
                  <span>Prev</span>
                </button>

                {(() => {
                  const pages: (number | string)[] = [];
                  if (totalPages <= 7) {
                    for (let i = 1; i <= totalPages; i++) pages.push(i);
                  } else {
                    if (currentPage <= 4) {
                      pages.push(1, 2, 3, 4, 5, '...', totalPages);
                    } else if (currentPage >= totalPages - 3) {
                      pages.push(1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
                    } else {
                      pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
                    }
                  }

                  return pages.map((item, idx) => {
                    if (typeof item === 'string') {
                      return (
                        <span
                          key={`ellipsis-${idx}`}
                          style={{
                            padding: '0 4px',
                            color: 'var(--text-muted)',
                            fontSize: '12px',
                            fontWeight: 700,
                            userSelect: 'none'
                          }}
                        >
                          ...
                        </span>
                      );
                    }

                    const p = item as number;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCurrentPage(p)}
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '6px',
                          border: currentPage === p ? '1px solid var(--color-primary)' : '1px solid var(--border-subtle)',
                          backgroundColor: currentPage === p ? 'var(--color-primary)' : 'var(--bg-canvas-subtle)',
                          color: currentPage === p ? 'white' : 'var(--text-muted)',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {p}
                      </button>
                    );
                  });
                })()}

                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '2px',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--bg-canvas-subtle)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: currentPage === totalPages ? '#cbd5e1' : 'var(--text-main)',
                    cursor: currentPage === totalPages ? 'not-allowed' : 'pointer'
                  }}
                >
                  <span>Next</span>
                  <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>chevron_right</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setIsArchiveOpen(false);
                setCurrentPage(1);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '4px 8px',
                borderRadius: '6px',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-subtle)',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--text-muted)',
                cursor: 'pointer'
              }}
              title="Collapse archive back to compact mode (Top 6)"
            >
              <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>unfold_less</span>
              <span>Compact View</span>
            </button>
          </div>
        ) : (
          !grouped && !isArchiveOpen && (
            <button
              type="button"
              onClick={() => {
                setIsArchiveOpen(true);
                setCurrentPage(1);
              }}
              style={{
                fontWeight: 700,
                color: 'var(--color-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                fontSize: '12px'
              }}
            >
              <span>View Statement Archive ({filtered.length})</span>
              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>arrow_forward</span>
            </button>
          )
        )}
      </div>

      {/* 5. Receipt Details Modal */}
      {selectedReceiptTx && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            zIndex: 130,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedReceiptTx(null);
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--bg-card)',
              borderRadius: 'var(--radius-xl)',
              padding: '1.5rem',
              width: '100%',
              maxWidth: '420px',
              boxShadow: 'var(--shadow-xl)',
              border: '1px solid var(--border-card)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="material-symbols-outlined" style={{ color: 'var(--color-primary)', fontSize: '22px' }}>receipt_long</span>
                <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}>Transaction Receipt</h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceiptTx(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Merchant / Title</span>
                <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{selectedReceiptTx.title}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Amount</span>
                <span style={{ fontWeight: 800, color: selectedReceiptTx.type === 'income' ? 'var(--accent)' : 'var(--apricot)' }}>
                  {selectedReceiptTx.type === 'income' ? '+' : '-'}{formatCurrency(selectedReceiptTx.amount)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Category</span>
                <span
                  style={{
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '6px',
                    backgroundColor: `${getCategoryConfig(selectedReceiptTx.category, categoryConfigs).color}15`,
                    color: getCategoryConfig(selectedReceiptTx.category, categoryConfigs).color
                  }}
                >
                  {getCategoryConfig(selectedReceiptTx.category, categoryConfigs).label}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Date</span>
                <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{selectedReceiptTx.date}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Source Account</span>
                <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{selectedReceiptTx.source || 'Checking Account'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Smart Tags</span>
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {getSmartTags(selectedReceiptTx).map((tag) => (
                    <span
                      key={tag}
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        backgroundColor: 'var(--bg-canvas-subtle)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)'
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Status</span>
                <span style={{ fontWeight: 700, color: 'var(--accent)' }}>Verified & Cleared</span>
              </div>
              {(selectedReceiptTx.description || selectedReceiptTx.note) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '13px', paddingTop: '4px', borderTop: '1px dashed var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>Description / Remarks:</span>
                  <span style={{ fontStyle: 'italic', color: 'var(--text-main)', wordBreak: 'break-word', backgroundColor: 'var(--bg-canvas-subtle)', padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                    {selectedReceiptTx.description || selectedReceiptTx.note}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={() => setSelectedReceiptTx(null)}
              style={{ marginTop: '0.5rem', width: '100%', justifyContent: 'center' }}
            >
              Close Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
