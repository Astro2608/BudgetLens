import { useState } from 'react';
import { useCurrency } from '../context/CurrencyContext';
import type { FinanceSummary } from '../types/finance';
import './hero.css';

interface Props {
  summary: FinanceSummary;
  saveState: 'saving' | 'saved' | 'failed';
  onScrollToImport: () => void;
  onAdd: () => void;
}

const scenarios = [
  { name: 'Spend 15% less', factor: 0.85 },
  { name: 'Current pace', factor: 1 },
  { name: 'Spend 25% more', factor: 1.25 },
];

export function HeroSection({ summary, saveState, onScrollToImport, onAdd }: Props) {
  const { formatCurrency: money, currencyCode } = useCurrency();
  const { totalBalance, totalIncome, totalExpenses, overallMonthlyBurn, daysRecorded } = summary;
  const [choice, select] = useState(1);
  const [example, showExample] = useState(false);
  const ready = summary.hasMinimumDataForRunway && overallMonthlyBurn > 0;
  const demo = !ready && example;
  const balance = demo ? 12000 : Math.max(0, totalBalance);
  const burn = demo ? 2400 : overallMonthlyBurn;
  const monthly = burn * scenarios[choice].factor;
  const months = monthly > 0 ? balance / monthly : 0;
  const change = burn > 0 ? Number((months - balance / burn).toFixed(1)) : 0;
  return (
    <section className="overview" aria-label="Cash overview">
      <div className="cash-summary">
        <small role="status">{saveState === 'saved' ? 'Saved on this device' : saveState === 'failed' ? 'Unsaved changes' : 'Saving…'}</small>
        <h2>Ledger balance · {currencyCode}</h2>
        {summary.lastRecordedDate && <small>Last entry · <time dateTime={summary.lastRecordedDate}>
          {new Date(summary.lastRecordedDate + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </time></small>}
        <h1>{money(totalBalance)}</h1>
        <p>Opening balance plus income, less expenses. Includes savings.</p>
        <div className="totals">
          <span>Income<strong>{money(totalIncome)}</strong></span>
          <span>Expenses<strong>{money(totalExpenses)}</strong></span>
        </div>
        <div className="cash-actions">
          <button className="btn-primary" onClick={onScrollToImport}>Import statement</button>
          <button className="btn-secondary" onClick={onAdd}>+ Add transaction</button>
        </div>
      </div>
      <div className="outlook">
        <small>{demo ? 'Sample numbers · nothing saved' : 'Cash runway'}</small>
        {ready || demo ? <>
          <h2>How long could your cash last without income?</h2>
          <div aria-live="polite">
            <strong>{months.toFixed(1)} months</strong>
            <p>{money(balance)} at {money(monthly)} per month</p>
            <div className="runway-track"><div style={{width: balance ? (85 / scenarios[choice].factor) + '%' : '0%'}} /></div>
            <p>{change ? (Math.abs(change).toFixed(1) + ' months ' + (change > 0 ? 'longer' : 'shorter') + ' than current pace') : demo ? 'Try a different spending pace.' : 'Based on a ' + daysRecorded + '-day ledger span. Assumes complete records.'}</p>
          </div>
          <div className="scenarios">{scenarios.map(({name}, i) =>
            <button key={name} aria-pressed={choice === i} onClick={() => select(i)}>{name}</button>
          )}</div>
          {demo && <button className="sample" onClick={() => { showExample(false); select(1); }}>Exit example</button>}
        </> : <>
          <h2>How long could your cash last without income?</h2>
          <p>Import at least 30 days of activity with expenses to compare three spending scenarios. Your statement stays on this device.</p>
          <button className="sample" onClick={() => showExample(true)}>Try with sample numbers →</button>
        </>}
      </div>
    </section>
  );
}
