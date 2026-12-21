import { useMemo, useState } from 'react';
import { Activity, ArrowRight, Repeat, ScanSearch } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import type { CategoryConfig, Transaction } from '../types/finance';
import { spendingInsights } from '../utils/spendingInsights';

interface Props {
  rows: Transaction[];
  asOf: string;
  categories: Record<string, CategoryConfig>;
  edit: (row: Transaction) => void;
}

export function SpendingInsights({ rows, asOf, categories, edit }: Props) {
  const [days, setDays] = useState(7);
  const [view, setView] = useState<'trend' | 'unusual' | 'repeating'>('trend');
  const { formatCurrency: money } = useCurrency();
  const insight = useMemo(() => spendingInsights(rows, asOf, days), [rows, asOf, days]);
  const difference = insight.current - insight.previous;
  const max = Math.max(insight.current, insight.previous, 1);
  const categoryName = (key: string) => categories[key]?.label ?? key;
  const comparison = difference === 0 ? 'Same spending as the prior period' :
    `${money(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than the prior period`;

  return <section className="insight-panel">
    <header className="insight-header">
      <div><h2><Activity size={19}/> Spending insights</h2><p>Based on activity recorded through {asOf}</p></div>
      <div className="choice-row" role="group" aria-label="Insight type">
        <button aria-pressed={view === 'trend'} onClick={() => setView('trend')}><Activity size={15}/> Trends</button>
        <button aria-pressed={view === 'unusual'} onClick={() => setView('unusual')}><ScanSearch size={15}/> Unusual spending{insight.unusual.length ? ` (${insight.unusual.length})` : ''}</button>
        <button aria-pressed={view === 'repeating'} onClick={() => setView('repeating')}><Repeat size={15}/> Repeating payments{insight.repeating.length ? ` (${insight.repeating.length})` : ''}</button>
      </div>
    </header>
    {view !== 'repeating' && <div className="choice-row insight-period" role="group" aria-label="Insight period">
      {[7, 30, 90].map(period => <button key={period} aria-pressed={days === period} onClick={() => setDays(period)}>{period} days</button>)}
      <small>{insight.from} – {insight.to}</small>
    </div>}
    <div className="insight-body" aria-live="polite">
      {view === 'trend' && <div className="insight-trend">
        <div className="insight-metric">
          <span>Recorded spending</span><strong>{money(insight.current)}</strong>
          <p>{insight.covered ? comparison : 'More ledger history is needed for an equal-period comparison.'}</p>
          <div className="insight-bar"><span>Selected period <b>{money(insight.current)}</b></span><i style={{width: `${insight.current / max * 100}%`}}/></div>
          {insight.covered && <div className="insight-bar previous"><span>Prior {days} days <b>{money(insight.previous)}</b></span><i style={{width: `${insight.previous / max * 100}%`}}/></div>}
        </div>
        <div className="insight-details">
          <h3>Where the money went</h3>
          {insight.categories.filter(category => category.current > 0 || insight.covered).slice(0, 5).map(category => <div key={category.key} className="insight-category">
            <span><i style={{background: categories[category.key]?.color ?? 'var(--accent)'}}/>{categoryName(category.key)}</span>
            <b>{money(category.current)}</b>
            {insight.covered && <small>{money(category.current - category.previous, true)} vs prior</small>}
          </div>)}
          {!insight.categories.some(category => category.current > 0 || insight.covered) && <p>No expenses recorded for this period.</p>}
        </div>
      </div>}
      {view === 'unusual' && <div className="insight-details">
        <h3>Purchases at least twice your usual category amount</h3>
        <p>Compared with the median of at least three earlier expenses in the same category over 90 days.</p>
        {insight.unusual.slice(0, 6).map(({row, median}) => <button className="insight-entry" key={row.id} onClick={() => edit(row)}>
          <span>{row.title}<small>{categoryName(row.category)} · Typical {money(median)}</small></span><b>{money(row.amount)}</b><ArrowRight size={15}/>
        </button>)}
        {!insight.unusual.length && <p className="insight-empty">No unusually large purchases detected with enough comparison history.</p>}
      </div>}
      {view === 'repeating' && <div className="insight-details">
        <h3>Possible monthly commitments</h3>
        <p>Detected from three recent, similar payments to the same merchant, about a month apart.</p>
        {insight.repeating.slice(0, 6).map(({row, confirmed}) => <button className="insight-entry" key={row.id} onClick={() => edit(row)}>
          <span>{row.title}<small>{confirmed ? 'Marked recurring' : 'Review and mark recurring if appropriate'} · Last paid {row.date}</small></span><b>{money(row.amount)}</b><ArrowRight size={15}/>
        </button>)}
        {!insight.repeating.length && <p className="insight-empty">No monthly patterns detected yet. Import more history to reveal repeating payments.</p>}
      </div>}
    </div>
  </section>;
}
