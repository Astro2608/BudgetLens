import { ArrowDownLeft, ArrowUpRight, Plus, Upload, Wallet, Plane } from 'lucide-react';
import { Horizon } from './Horizon';
import { useState } from 'react';
import { useCurrency } from '../context/CurrencyContext';
import type { FinanceSummary } from '../types/finance';
import './hero.css';

interface Props {
  summary: FinanceSummary;
  saveState: 'saving' | 'saved' | 'failed';
  onScrollToImport: () => void;
  onPlan: () => void;
  onAdd: () => void;
}

const scenarios = [
  { name: 'Spend 15% less', factor: 0.85 },
  { name: 'Current pace', factor: 1 },
  { name: 'Spend 25% more', factor: 1.25 },
];

export function HeroSection({ summary, saveState, onScrollToImport, onAdd, onPlan }: Props) {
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
  const last = summary.lastRecordedDate;
  return <section aria-label="Cash overview">
    <div className="desk-title">
      <div>
        <h1>Overview</h1>
        <p>{last ? 'Last entry · ' + new Date(last+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : 'Start with a statement or try the sample runway.'}</p>
      </div>
      <div className="cash-actions">
        <button onClick={onScrollToImport}><Upload size={16}/> Import statement</button>
        <button onClick={onAdd}><Plus size={18}/> Add transaction</button>
      </div>
    </div>
    <div className="overview">
      <div className="cash-summary">
        <h2><Wallet size={19}/> Ledger balance <small>{currencyCode}</small></h2>
        <strong className="balance-number">{money(totalBalance)}</strong>
        <p title="Opening balance plus income less expenses">Includes savings · All recorded activity</p>
        <div className="totals">
          <div><span><ArrowDownLeft/> Income</span><strong>{money(totalIncome)}</strong></div>
          <div><span><ArrowUpRight/> Expenses</span><strong>{money(totalExpenses)}</strong></div>
        </div>
        <small role="status" data-save={saveState}>{saveState === 'saved' ? 'Saved on this device' : saveState === 'failed' ? 'Unsaved changes' : 'Saving…'}</small>
      </div>
      <div className="outlook">
        <Horizon pace={choice}/>
        <h2><Plane size={19}/> {demo ? 'Sample runway' : 'Cash runway'}</h2>
        {!demo && <button className="plan-link" onClick={onPlan}>What if pay is late? →</button>}
        {ready || demo ? <>
          <div aria-live="polite">
            <strong key={choice}>{months.toFixed(1)} <span>months</span></strong>
            <p>{demo ? money(balance)+' at ' : 'Without income at '}{money(monthly)}/mo</p>
            <p>{change ? Math.abs(change).toFixed(1)+' months '+(change > 0 ? 'longer' : 'shorter')+' than current pace' : demo ? 'Sample only · Nothing saved' : 'Based on a '+daysRecorded+'-day ledger span'}</p>
          </div>
          <div className="scenarios">{scenarios.map(({name}, i) =>
            <button key={name} aria-pressed={choice === i} onClick={() => select(i)}>{name}</button>
          )}</div>
          {demo && <button className="exit-demo" onClick={() => { showExample(false); select(1); }}>Exit example</button>}
        </> : <>
          <h3>How long could your cash last?</h3>
          <p>Import 30 days of activity with expenses to compare spending scenarios.</p>
          <button className="sample" onClick={() => showExample(true)}>Try with sample numbers →</button>
        </>}
      </div>
    </div>
  </section>;
}
