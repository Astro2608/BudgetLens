/**
 * @summary Account History page surfacing archived account milestones, starting with cleared loans.
 * Built around extensible AccountHistoryEntry records so future milestone types slot in cleanly.
 *
 * @ai-directive Keep rendering modular and theme-safe using CSS variables for light and dark modes.
 */

import React, { useMemo, useState, useEffect } from 'react';
import { AccountHistoryEntry, AccountHistoryEventType } from '../types/finance';
import { useCurrency } from '../context/CurrencyContext';
import { useAccounts } from '../context/AccountContext';

interface AccountHistoryViewProps {
  entries: AccountHistoryEntry[];
  highlightedEntryId?: string | null;
  onClearHighlight?: () => void;
  onBack: () => void;
  onDeleteEntry: (id: string) => void;
}

function formatReadableDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export const AccountHistoryView: React.FC<AccountHistoryViewProps> = ({
  entries,
  highlightedEntryId = null,
  onClearHighlight,
  onBack,
  onDeleteEntry,
}) => {
  const { formatCurrency } = useCurrency();
  const { activeAccount } = useAccounts();

  const [activeFilter, setActiveFilter] = useState<'all' | AccountHistoryEventType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<string[]>(() => {
    if (highlightedEntryId) return [highlightedEntryId];
    return entries.length > 0 ? [entries[0].id] : [];
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Auto-expand and gently clear highlight ring after a few seconds
  useEffect(() => {
    if (!highlightedEntryId) return;
    setExpandedIds((prev) =>
      prev.includes(highlightedEntryId) ? prev : [highlightedEntryId, ...prev]
    );
    const timer = window.setTimeout(() => {
      onClearHighlight?.();
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [highlightedEntryId, onClearHighlight]);

  const sortedEntries = useMemo(() => {
    return [...entries].sort((a, b) => {
      const dateCmp = (b.effectiveDate || '').localeCompare(a.effectiveDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.occurredAt || '').localeCompare(a.occurredAt || '');
    });
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedEntries.filter((entry) => {
      if (activeFilter !== 'all' && entry.type !== activeFilter) return false;
      if (!q) return true;
      const snap = entry.loanSnapshot;
      return (
        entry.title.toLowerCase().includes(q) ||
        (entry.subtitle || '').toLowerCase().includes(q) ||
        (snap?.linkedTag || '').toLowerCase().includes(q) ||
        (snap?.note || '').toLowerCase().includes(q)
      );
    });
  }, [sortedEntries, activeFilter, searchQuery]);

  // Portfolio-level summary KPIs
  const metrics = useMemo(() => {
    const clearedLoans = sortedEntries.filter((e) => e.type === 'loan_cleared');
    const totalDebtCleared = clearedLoans.reduce((sum, e) => sum + (e.amount || 0), 0);
    const totalMonthsSaved = clearedLoans.reduce(
      (sum, e) => sum + (e.loanSnapshot?.monthsSaved || 0),
      0
    );
    return {
      clearedCount: clearedLoans.length,
      totalDebtCleared,
      totalMonthsSaved,
    };
  }, [sortedEntries]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '1040px', width: '100%' }}>
      {/* Page Header */}
      <div
        className="BudgetLens-card"
        style={{
          padding: '1.25rem 1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', minWidth: 0 }}>
          <button
            type="button"
            onClick={onBack}
            title="Back to Dashboard"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas-subtle)',
              color: 'var(--text-main)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '19px' }}>arrow_back</span>
          </button>

          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '11px',
              backgroundColor: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              color: '#10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '21px' }}>history</span>
          </div>

          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
              Account History
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              Completed milestones &amp; settled liabilities for <strong style={{ color: 'var(--text-main)' }}>{activeAccount.name}</strong>
            </p>
          </div>
        </div>

        <span
          style={{
            fontSize: '11px',
            fontWeight: 700,
            color: 'var(--text-muted)',
            backgroundColor: 'var(--bg-canvas-subtle)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '99px',
            padding: '5px 12px',
          }}
        >
          {entries.length} archived record{entries.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* KPI Summary Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
        }}
      >
        <div className="BudgetLens-card" style={{ padding: '1.1rem 1.25rem' }}>
          <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Loans Cleared
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-main)', fontVariantNumeric: 'tabular-nums', marginTop: '4px' }}>
            {metrics.clearedCount}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Completed obligations
          </div>
        </div>

        <div className="BudgetLens-card" style={{ padding: '1.1rem 1.25rem' }}>
          <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Total Debt Cleared
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#10b981', fontVariantNumeric: 'tabular-nums', marginTop: '4px' }}>
            {formatCurrency(metrics.totalDebtCleared)}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Cumulative original principal
          </div>
        </div>

        <div className="BudgetLens-card" style={{ padding: '1.1rem 1.25rem' }}>
          <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Months Saved Early
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-main)', fontVariantNumeric: 'tabular-nums', marginTop: '4px' }}>
            {metrics.totalMonthsSaved} <span style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-muted)' }}>mo</span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Ahead of original loan schedules
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      {entries.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            {(
              [
                { id: 'all', label: 'All History' },
                { id: 'loan_cleared', label: 'Loans Cleared' },
              ] as const
            ).map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: `1px solid ${active ? 'var(--color-primary-border)' : 'var(--border-subtle)'}`,
                    backgroundColor: active ? 'var(--color-primary-light)' : 'var(--bg-card)',
                    color: active ? 'var(--color-primary)' : 'var(--text-muted)',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div style={{ position: 'relative', minWidth: '220px', flex: '0 1 280px' }}>
            <span
              className="material-symbols-outlined"
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                fontSize: '16px',
                color: 'var(--text-subtle)',
                pointerEvents: 'none',
              }}
            >
              search
            </span>
            <input
              type="text"
              placeholder="Search loan, tag, or note..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 12px 7px 32px',
                borderRadius: '8px',
                border: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontSize: '12.5px',
                fontFamily: 'inherit',
                outline: 'none',
              }}
            />
          </div>
        </div>
      )}

      {/* Timeline / Records List */}
      {filteredEntries.length === 0 ? (
        <div
          className="BudgetLens-card"
          style={{
            padding: '3rem 1.5rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              backgroundColor: 'var(--bg-canvas-subtle)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '24px' }}>
              {entries.length === 0 ? 'verified' : 'search_off'}
            </span>
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}>
              {entries.length === 0 ? 'No cleared records yet' : 'No matching history records'}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'var(--text-muted)', maxWidth: '400px', lineHeight: 1.5 }}>
              {entries.length === 0
                ? 'When you mark an active loan as cleared from the Debt & Liabilities section, its permanent settlement snapshot will appear here.'
                : 'Try adjusting your search or filter to view archived entries.'}
            </p>
          </div>
          {entries.length === 0 && (
            <button
              type="button"
              onClick={onBack}
              style={{
                marginTop: '4px',
                padding: '8px 16px',
                borderRadius: '8px',
                border: '1px solid var(--color-primary-border)',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              Return to Dashboard
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
          {filteredEntries.map((entry) => {
            const snap = entry.loanSnapshot;
            const isExpanded = expandedIds.includes(entry.id);
            const isHighlighted = highlightedEntryId === entry.id;
            const isEarly = snap?.clearanceType === 'early' && (snap?.monthsSaved || 0) > 0;
            const isConfirmingDel = confirmDeleteId === entry.id;

            return (
              <article
                key={entry.id}
                className="BudgetLens-card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  borderColor: isHighlighted ? '#10b981' : 'var(--border-card)',
                  boxShadow: isHighlighted
                    ? '0 0 0 2px rgba(16, 185, 129, 0.28), var(--shadow-md)'
                    : 'var(--shadow-sm)',
                  transition: 'border-color 0.35s ease, box-shadow 0.35s ease',
                }}
              >
                {/* Record Summary Row */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleExpand(entry.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpand(entry.id);
                    }
                  }}
                  style={{
                    padding: '1.1rem 1.25rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    cursor: 'pointer',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(16, 185, 129, 0.14)',
                        border: '1px solid rgba(16, 185, 129, 0.28)',
                        color: '#10b981',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>
                        verified
                      </span>
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '14.5px', fontWeight: 800, color: 'var(--text-main)' }}>
                          {entry.title}
                        </h3>
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            letterSpacing: '0.05em',
                            textTransform: 'uppercase',
                            color: '#10b981',
                            backgroundColor: 'rgba(16, 185, 129, 0.12)',
                            border: '1px solid rgba(16, 185, 129, 0.28)',
                            padding: '2px 7px',
                            borderRadius: '99px',
                          }}
                        >
                          {isEarly ? `Cleared Early · ${snap?.monthsSaved} mo saved` : 'Settled'}
                        </span>
                        {snap?.linkedTag && (
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 700,
                              color: 'var(--text-muted)',
                              backgroundColor: 'var(--bg-canvas-subtle)',
                              border: '1px solid var(--border-subtle)',
                              padding: '1px 7px',
                              borderRadius: '6px',
                            }}
                          >
                            #{snap.linkedTag}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
                        Loan Cleared · {formatReadableDate(entry.effectiveDate)}
                        {snap?.startDate ? ` (Started ${formatReadableDate(snap.startDate)})` : ''}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', flexShrink: 0 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div
                        style={{
                          fontSize: '16px',
                          fontWeight: 800,
                          color: 'var(--text-main)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatCurrency(entry.amount)}
                      </div>
                      <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-subtle)' }}>
                        Original Principal
                      </div>
                    </div>
                    <span
                      className="material-symbols-outlined"
                      style={{
                        fontSize: '20px',
                        color: 'var(--text-subtle)',
                        transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s ease',
                      }}
                    >
                      expand_more
                    </span>
                  </div>
                </div>

                {/* Expanded Loan Snapshot Details */}
                {isExpanded && snap && (
                  <div
                    style={{
                      borderTop: '1px solid var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas-subtle)',
                      padding: '1rem 1.25rem 1.15rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.9rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                        gap: '0.75rem',
                      }}
                    >
                      <DetailCell label="Interest Rate" value={`${snap.interestRate}% p.a.`} />
                      <DetailCell label="Original Term" value={`${snap.termMonths} months`} />
                      <DetailCell label="Duration Elapsed" value={`${snap.monthsElapsed} month${snap.monthsElapsed === 1 ? '' : 's'}`} />
                      <DetailCell label="Cleared Date" value={formatReadableDate(snap.clearedDate)} />
                      <DetailCell label="Recorded Payments" value={formatCurrency(snap.totalPaidRecorded)} accent />
                      <DetailCell label="Principal Tracked" value={formatCurrency(snap.principalPaidRecorded)} />
                      {snap.interestRate > 0 && (
                        <DetailCell label="Interest Tracked" value={formatCurrency(snap.interestPaidRecorded)} />
                      )}
                      <DetailCell label="Settled at Closure" value={formatCurrency(snap.remainingBalanceAtClear)} />
                    </div>

                    {snap.isReverseEstimated && (
                      <div
                        style={{
                          fontSize: '11.5px',
                          color: 'var(--text-main)',
                          backgroundColor: 'rgba(59, 130, 246, 0.1)',
                          border: '1px solid rgba(59, 130, 246, 0.25)',
                          borderRadius: '8px',
                          padding: '8px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '15px', color: '#3b82f6' }}>
                          auto_awesome
                        </span>
                        <span>Original principal was estimated via reverse calculation.</span>
                      </div>
                    )}

                    {snap.note && (
                      <div
                        style={{
                          fontSize: '12px',
                          color: 'var(--text-main)',
                          backgroundColor: 'var(--bg-card)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '8px',
                          padding: '9px 12px',
                          lineHeight: 1.45,
                        }}
                      >
                        <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: '2px' }}>
                          Closing Note
                        </span>
                        {snap.note}
                      </div>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        borderTop: '1px dashed var(--border-subtle)',
                        paddingTop: '0.7rem',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: '10.5px', color: 'var(--text-subtle)' }}>
                        Archived {formatReadableDate(snap.clearedAt)}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          if (!isConfirmingDel) {
                            setConfirmDeleteId(entry.id);
                            window.setTimeout(() => {
                              setConfirmDeleteId((cur) => (cur === entry.id ? null : cur));
                            }, 3500);
                          } else {
                            setConfirmDeleteId(null);
                            onDeleteEntry(entry.id);
                          }
                        }}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '7px',
                          border: isConfirmingDel
                            ? '1px solid #b91c1c'
                            : '1px solid rgba(239, 68, 68, 0.25)',
                          backgroundColor: isConfirmingDel
                            ? '#dc2626'
                            : 'rgba(239, 68, 68, 0.08)',
                          color: isConfirmingDel ? '#ffffff' : '#ef4444',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>
                          {isConfirmingDel ? 'warning' : 'delete'}
                        </span>
                        {isConfirmingDel ? 'Click Again to Delete' : 'Remove Record'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

const DetailCell: React.FC<{ label: string; value: string; accent?: boolean }> = ({
  label,
  value,
  accent = false,
}) => (
  <div
    style={{
      backgroundColor: 'var(--bg-card)',
      border: '1px solid var(--border-subtle)',
      borderRadius: '8px',
      padding: '8px 10px',
    }}
  >
    <div
      style={{
        fontSize: '9.5px',
        fontWeight: 700,
        color: 'var(--text-subtle)',
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
      }}
    >
      {label}
    </div>
    <div
      style={{
        fontSize: '13px',
        fontWeight: 700,
        color: accent ? '#10b981' : 'var(--text-main)',
        fontVariantNumeric: 'tabular-nums',
        marginTop: '2px',
      }}
    >
      {value}
    </div>
  </div>
);
