import React, { useMemo, useState } from 'react';
import { SubAccountVault } from '../types/account';
import { Transaction, CategoryConfig, CategoryKey } from '../types/finance';
import { useCurrency } from '../context/CurrencyContext';
import { getCategoryConfig } from '../config/categoryConfig';

interface SubAccountViewProps {
  subAccount: SubAccountVault;
  transactions: Transaction[];
  categoryConfigs: Record<CategoryKey, CategoryConfig>;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddTransaction: (tx: Omit<Transaction, 'id'>) => void;
}

type TimeRange = '1M' | '3M' | '6M' | '1Y' | 'ALL';

/** Returns transactions that match a sub-account's linkRule */
function filterForVault(txs: Transaction[], vault: SubAccountVault): Transaction[] {
  const { linkedCategory, linkedTags = [], matchType } = vault.linkRule;
  const hasCategory = !!linkedCategory;
  const hasTags = linkedTags.length > 0;

  if (!hasCategory && !hasTags) return [];

  return txs.filter((t) => {
    const catMatch = hasCategory && t.category === linkedCategory;
    const txTags = t.tags || [];
    const tagMatch = hasTags &&
      (matchType === 'all'
        ? linkedTags.every(tag => txTags.includes(tag))
        : linkedTags.some(tag => txTags.includes(tag)));

    if (!hasCategory) return tagMatch;
    if (!hasTags) return catMatch;
    return matchType === 'any' ? (catMatch || tagMatch) : (catMatch && tagMatch);
  });
}

function filterByTimeRange(txs: Transaction[], range: TimeRange): Transaction[] {
  const now = new Date();
  return txs.filter((t) => {
    const d = new Date(t.date);
    if (range === 'ALL') return true;
    const months = range === '1M' ? 1 : range === '3M' ? 3 : range === '6M' ? 6 : 12;
    const cutoff = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);
    return d >= cutoff;
  });
}

// Simple SVG Donut Pie chart
interface PieSlice { label: string; amount: number; color: string; percentage: number; }

function PieChart({ slices, totalLabel }: { slices: PieSlice[]; totalLabel: string }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const r = 72;
  const circumference = 2 * Math.PI * r;
  let cumulative = 0;

  if (slices.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '180px', gap: '0.5rem' }}>
        <span className="material-symbols-outlined" style={{ fontSize: '36px', color: 'var(--text-subtle)', opacity: 0.5 }}>donut_large</span>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No data for this period</span>
      </div>
    );
  }

  const segments = slices.map((s, i) => {
    const dash = (s.percentage / 100) * circumference;
    const offset = -((cumulative / 100) * circumference);
    cumulative += s.percentage;
    return { ...s, dash, offset, i };
  });

  const hov = hovered !== null ? slices[hovered] : null;

  return (
    <div style={{ position: 'relative', width: '180px', height: '180px', flexShrink: 0 }}>
      <svg viewBox="0 0 180 180" width="180" height="180">
        <circle cx="90" cy="90" r={r} fill="none" stroke="var(--bg-canvas-subtle)" strokeWidth="20" />
        {segments.map((seg) => (
          <circle
            key={seg.i}
            cx="90" cy="90" r={r}
            fill="none"
            stroke={seg.color}
            strokeWidth={hovered === seg.i ? 24 : 20}
            strokeDasharray={`${seg.dash} ${circumference}`}
            strokeDashoffset={seg.offset}
            strokeLinecap="round"
            style={{ transformOrigin: '90px 90px', transform: 'rotate(-90deg)', cursor: 'pointer', transition: 'stroke-width 0.2s' }}
            onMouseEnter={() => setHovered(seg.i)}
            onMouseLeave={() => setHovered(null)}
          />
        ))}
      </svg>
      {/* Center label */}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
        {hov ? (
          <>
            <span style={{ fontSize: '10px', fontWeight: 700, color: hov.color, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{hov.label}</span>
            <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>{hov.percentage.toFixed(1)}%</span>
          </>
        ) : (
          <>
            <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>TOTAL</span>
            <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', textAlign: 'center', maxWidth: '70px', wordBreak: 'break-word', lineHeight: 1.2 }}>{totalLabel}</span>
          </>
        )}
      </div>
    </div>
  );
}

// Monthly bar chart
interface MonthBucket { label: string; inflow: number; outflow: number; }

function BarChart({ buckets, formatCurrency }: { buckets: MonthBucket[]; formatCurrency: (n: number) => string }) {
  const [hovered, setHovered] = useState<number | null>(null);
  if (buckets.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '140px' }}>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No data for this period</span>
      </div>
    );
  }
  const maxVal = Math.max(1, ...buckets.map(b => Math.max(b.inflow, b.outflow)));

  return (
    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', height: '140px', padding: '0 0.25rem' }}>
      {buckets.map((b, i) => {
        const inflowH = Math.max(2, (b.inflow / maxVal) * 120);
        const outflowH = Math.max(2, (b.outflow / maxVal) * 120);
        const isHov = hovered === i;
        return (
          <div key={i}
            style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', cursor: 'pointer' }}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
          >
            {isHov && (
              <div style={{ position: 'absolute', transform: 'translateY(-100%)', marginBottom: '4px', background: 'var(--bg-card)', border: '1px solid var(--border-card)', borderRadius: '8px', padding: '6px 10px', boxShadow: '0 4px 16px rgba(0,0,0,0.15)', zIndex: 10, pointerEvents: 'none', whiteSpace: 'nowrap' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '2px' }}>{b.label}</div>
                <div style={{ fontSize: '11px', color: '#10b981' }}>In: {formatCurrency(b.inflow)}</div>
                <div style={{ fontSize: '11px', color: '#f87171' }}>Out: {formatCurrency(b.outflow)}</div>
              </div>
            )}
            <div style={{ width: '100%', display: 'flex', gap: '2px', alignItems: 'flex-end', height: '120px' }}>
              <div style={{ flex: 1, backgroundColor: isHov ? '#10b981' : '#10b98155', borderRadius: '3px 3px 0 0', height: `${inflowH}px`, transition: 'height 0.3s, background-color 0.2s' }} />
              <div style={{ flex: 1, backgroundColor: isHov ? '#f87171' : '#f8717155', borderRadius: '3px 3px 0 0', height: `${outflowH}px`, transition: 'height 0.3s, background-color 0.2s' }} />
            </div>
            <span style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-subtle)', textAlign: 'center' }}>{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export const SubAccountView: React.FC<SubAccountViewProps> = ({
  subAccount,
  transactions,
  categoryConfigs,
  onBack,
  onEdit,
  onDelete,
}) => {
  const { formatCurrency } = useCurrency();
  const [timeRange, setTimeRange] = useState<TimeRange>('3M');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const allVaultTxs = useMemo(() => filterForVault(transactions, subAccount), [transactions, subAccount]);
  const filteredTxs = useMemo(() => filterByTimeRange(allVaultTxs, timeRange), [allVaultTxs, timeRange]);

  // KPI metrics (using ALL transactions for the balance, filtered for period analysis)
  const totalInflow = useMemo(() => allVaultTxs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0), [allVaultTxs]);
  const totalOutflow = useMemo(() => allVaultTxs.filter(t => t.type !== 'income').reduce((s, t) => s + Math.abs(t.amount), 0), [allVaultTxs]);
  const currentBalance = (subAccount.initialBalance || 0) + totalInflow - totalOutflow;

  // Donut slices — breakdown by category of filtered transactions
  const pieSlices = useMemo((): PieSlice[] => {
    const totals: Record<string, { amount: number; color: string; label: string }> = {};
    let grandTotal = 0;
    filteredTxs.forEach((t) => {
      const amt = Math.abs(t.amount);
      const cfg = getCategoryConfig(t.category, categoryConfigs);
      if (!totals[t.category]) totals[t.category] = { amount: 0, color: cfg.color, label: cfg.label };
      totals[t.category].amount += amt;
      grandTotal += amt;
    });
    if (grandTotal === 0) return [];
    return Object.entries(totals)
      .map(([, v]) => ({ label: v.label, amount: v.amount, color: v.color, percentage: (v.amount / grandTotal) * 100 }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [filteredTxs, categoryConfigs]);

  // Monthly buckets for bar chart
  const monthBuckets = useMemo((): MonthBucket[] => {
    const map: Record<string, MonthBucket> = {};
    allVaultTxs.forEach((t) => {
      const key = t.date.slice(0, 7); // YYYY-MM
      if (!map[key]) {
        const [y, m] = key.split('-');
        const label = new Date(Number(y), Number(m) - 1).toLocaleString('default', { month: 'short', year: '2-digit' });
        map[key] = { label, inflow: 0, outflow: 0 };
      }
      if (t.type === 'income') map[key].inflow += t.amount;
      else map[key].outflow += Math.abs(t.amount);
    });
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v).slice(-12);
  }, [allVaultTxs]);

  // Goal progress
  const goalPct = subAccount.targetAmount && subAccount.targetAmount > 0
    ? Math.min(100, (currentBalance / subAccount.targetAmount) * 100)
    : null;

  // Days to target date
  const daysToTarget = useMemo(() => {
    if (!subAccount.targetDate) return null;
    const diff = new Date(subAccount.targetDate).getTime() - Date.now();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }, [subAccount.targetDate]);

  const ranges: TimeRange[] = ['1M', '3M', '6M', '1Y', 'ALL'];
  const accentColor = subAccount.color;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* Breadcrumb back button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <button type="button" onClick={onBack}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.45rem 0.875rem', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '8px', fontSize: '12.5px', fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer', fontFamily: 'inherit', transition: 'color 0.15s' }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-main)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
        >
          <span className="material-symbols-outlined" style={{ fontSize: '17px' }}>arrow_back</span>
          Dashboard
        </button>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" onClick={onEdit}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.875rem', background: `${accentColor}15`, border: `1px solid ${accentColor}35`, borderRadius: '8px', fontSize: '12.5px', fontWeight: 700, color: accentColor, cursor: 'pointer', fontFamily: 'inherit' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>edit</span>
            Edit Vault
          </button>
          {!confirmDelete ? (
            <button type="button" onClick={() => setConfirmDelete(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.875rem', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '8px', fontSize: '12.5px', fontWeight: 700, color: '#ef4444', cursor: 'pointer', fontFamily: 'inherit' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>delete</span>
              Delete
            </button>
          ) : (
            <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
              <span style={{ fontSize: '11.5px', color: '#ef4444', fontWeight: 700 }}>Confirm?</span>
              <button type="button" onClick={onDelete}
                style={{ padding: '0.4rem 0.75rem', background: '#ef4444', color: 'white', border: 'none', borderRadius: '7px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Yes, Delete</button>
              <button type="button" onClick={() => setConfirmDelete(false)}
                style={{ padding: '0.4rem 0.75rem', background: 'var(--bg-canvas-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '7px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer', fontFamily: 'inherit' }}>Cancel</button>
            </div>
          )}
        </div>
      </div>

      {/* Hero Card */}
      <div className="BudgetLens-card" style={{ gap: '1.25rem', borderLeft: `4px solid ${accentColor}` }}>
        {/* Title row */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '13px', backgroundColor: `${accentColor}20`, color: accentColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <span className="material-symbols-outlined" style={{ fontSize: '26px' }}>{subAccount.icon}</span>
            </div>
            <div>
              <h1 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', margin: 0, lineHeight: 1.2 }}>{subAccount.name}</h1>
              {subAccount.description && (
                <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{subAccount.description}</p>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                {subAccount.linkRule.linkedCategory && (
                  <span style={{ fontSize: '10.5px', fontWeight: 700, background: `${accentColor}14`, color: accentColor, border: `1px solid ${accentColor}30`, borderRadius: '99px', padding: '1px 8px' }}>
                    📂 {categoryConfigs[subAccount.linkRule.linkedCategory]?.label || subAccount.linkRule.linkedCategory}
                  </span>
                )}
                {(subAccount.linkRule.linkedTags || []).map(tag => (
                  <span key={tag} style={{ fontSize: '10.5px', fontWeight: 700, background: 'var(--bg-canvas-subtle)', color: 'var(--text-muted)', border: '1px solid var(--border-subtle)', borderRadius: '99px', padding: '1px 8px' }}>
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Balance */}
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '2px' }}>Current Balance</div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: currentBalance >= 0 ? accentColor : '#ef4444', letterSpacing: '-0.03em', lineHeight: 1 }}>
              {formatCurrency(currentBalance)}
            </div>
          </div>
        </div>

        {/* KPI row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.875rem' }}>
          {[
            { label: 'Total In', value: formatCurrency(totalInflow), color: '#10b981', icon: 'south' },
            { label: 'Total Out', value: formatCurrency(totalOutflow), color: '#f87171', icon: 'north' },
            { label: 'Transactions', value: String(allVaultTxs.length), color: accentColor, icon: 'receipt_long' },
          ].map(({ label, value, color, icon }) => (
            <div key={label} style={{ padding: '0.75rem 1rem', background: 'var(--bg-canvas-subtle)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.3rem' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '14px', color }}>{icon}</span>
                <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
              </div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)' }}>{value}</div>
            </div>
          ))}
        </div>

        {/* Goal Progress */}
        {goalPct !== null && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '15px', color: accentColor }}>flag</span>
                <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  Goal: {formatCurrency(subAccount.targetAmount!)}
                  {daysToTarget !== null && daysToTarget > 0 && (
                    <span style={{ marginLeft: '0.5rem', color: 'var(--text-subtle)' }}>· {daysToTarget}d remaining</span>
                  )}
                  {daysToTarget !== null && daysToTarget <= 0 && (
                    <span style={{ marginLeft: '0.5rem', color: '#f59e0b' }}>· Target date passed</span>
                  )}
                </span>
              </div>
              <span style={{ fontSize: '13px', fontWeight: 800, color: accentColor }}>{goalPct.toFixed(1)}%</span>
            </div>
            <div style={{ height: '8px', borderRadius: '99px', backgroundColor: 'var(--bg-canvas-subtle)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${goalPct}%`, borderRadius: '99px', background: `linear-gradient(90deg, ${accentColor}cc, ${accentColor})`, transition: 'width 0.6s cubic-bezier(0.34,1.56,0.64,1)' }} />
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '0.35rem', textAlign: 'right' }}>
              {formatCurrency(Math.max(0, (subAccount.targetAmount || 0) - currentBalance))} remaining
            </div>
          </div>
        )}
      </div>

      {/* Timeframe selector */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Analysis Period</span>
        <div className="tab-toggle-group">
          {ranges.map((r) => (
            <button key={r} type="button" onClick={() => setTimeRange(r)}
              className={`tab-toggle-btn${timeRange === r ? ' active' : ''}`}
              style={timeRange === r ? { color: accentColor } : undefined}>
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Analytics — 2-column */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>

        {/* Donut Breakdown */}
        <div className="BudgetLens-card" style={{ gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '17px', color: accentColor }}>donut_large</span>
            <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>Category Breakdown</span>
          </div>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <PieChart slices={pieSlices} totalLabel={formatCurrency(filteredTxs.reduce((s, t) => s + Math.abs(t.amount), 0))} />
            {/* Legend */}
            {pieSlices.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1, minWidth: '100px' }}>
                {pieSlices.map((s) => (
                  <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: s.color, flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.label}</div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{s.percentage.toFixed(1)}%</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Monthly Bar Chart */}
        <div className="BudgetLens-card" style={{ gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '17px', color: accentColor }}>bar_chart</span>
              <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>Monthly Flow</span>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '2px', backgroundColor: '#10b981' }} />
                <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>In</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '2px', backgroundColor: '#f87171' }} />
                <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>Out</span>
              </div>
            </div>
          </div>
          <div style={{ position: 'relative' }}>
            <BarChart buckets={monthBuckets} formatCurrency={formatCurrency} />
          </div>
        </div>
      </div>

      {/* Activity Ledger */}
      <div className="BudgetLens-card" style={{ gap: '0.875rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '17px', color: accentColor }}>receipt_long</span>
            <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>Vault Activity</span>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-canvas-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '99px', padding: '1px 8px' }}>
              {filteredTxs.length} transactions
            </span>
          </div>
          {!subAccount.linkRule.linkedCategory && (subAccount.linkRule.linkedTags || []).length === 0 && (
            <span style={{ fontSize: '11px', color: '#f59e0b', fontWeight: 700 }}>⚠ No link rules set — add category/tag links to auto-populate this vault.</span>
          )}
        </div>

        {filteredTxs.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '36px', opacity: 0.35 }}>inbox</span>
            <span style={{ fontSize: '12.5px', fontWeight: 600 }}>No transactions in this period</span>
            <span style={{ fontSize: '11px', color: 'var(--text-subtle)', textAlign: 'center' }}>
              {subAccount.linkRule.linkedCategory || (subAccount.linkRule.linkedTags || []).length > 0
                ? 'Log transactions with matching category/tags in the main dashboard.'
                : 'Configure link rules above to automatically pull transactions into this vault.'}
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
            {filteredTxs.slice(0, 20).map((t, idx) => {
              const cfg = getCategoryConfig(t.category, categoryConfigs);
              const isIncome = t.type === 'income';
              return (
                <div key={t.id}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.625rem 0.25rem', borderBottom: idx < Math.min(filteredTxs.length - 1, 19) ? '1px solid var(--border-subtle)' : 'none' }}>
                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: `${cfg.color}18`, color: cfg.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>{cfg.icon}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t.date} · {cfg.label}</div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '13.5px', fontWeight: 800, color: isIncome ? '#10b981' : '#f87171' }}>
                      {isIncome ? '+' : '-'}{formatCurrency(Math.abs(t.amount))}
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredTxs.length > 20 && (
              <div style={{ padding: '0.5rem', textAlign: 'center', fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                +{filteredTxs.length - 20} more transactions
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
