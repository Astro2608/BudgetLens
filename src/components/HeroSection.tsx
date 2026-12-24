import { ArrowDownLeft, ArrowUpRight, Plus, Upload, Wallet, Plane } from 'lucide-react';
import { CombinedBalance, type BalanceProps } from './CombinedBalance';
import { useAccounts } from '../context/AccountContext';
import { Horizon } from './Horizon';
import { useState } from 'react';
import { useCurrency } from '../context/CurrencyContext';
import type { FinanceSummary } from '../types/finance';
import { spendingPaces as scenarios } from '../utils/runwayPlan';
import './hero.css';

interface Props extends BalanceProps {
  choice: number;
  select: (index: number) => void;
  summary: FinanceSummary;
  saveState: 'saving' | 'saved' | 'failed';
  onScrollToImport: () => void;
  onPlan: () => void;
  onAdd: () => void;
}

export function HeroSection({ choice, select, summary, saveState, onScrollToImport, onAdd, onPlan, ...balanceProps }: Props) {
  const { activeAccount } = useAccounts();
  const { combined, excluded } = balanceProps.preferences;
  const { formatCurrency: money, currencyCode } = useCurrency();
  const { totalBalance, totalIncome, totalExpenses, overallMonthlyBurn, daysRecorded } = summary;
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
        {combined ? <>
          <CombinedBalance {...balanceProps}/>
          <div className="active-balance">
            <span>{activeAccount.name}{excluded.includes(activeAccount.id) && <small>Excluded from total</small>}</span>
            <strong>{money(totalBalance)}</strong>
          </div>
        </> : <>
          <h2><Wallet size={19}/> {activeAccount.name} <small>{currencyCode}</small></h2>
          <strong className="balance-number">{money(totalBalance)}</strong>
          <p title="Opening balance plus income less expenses">Opening balance + money in − money out · Includes savings</p>
        </>}
        <div className="totals">
          <div><span><ArrowDownLeft/> Money in</span><strong key={totalIncome}>{money(totalIncome)}</strong></div>
          <div><span><ArrowUpRight/> Money out</span><strong key={totalExpenses}>{money(totalExpenses)}</strong></div>
        </div>
        <small role="status" data-save={saveState}>{saveState === 'saved' ? 'Saved on this device' : saveState === 'failed' ? 'Unsaved changes' : 'Saving…'}</small>
      </div>
      <div className="outlook">
        <Horizon pace={choice}/>
        <h2><Plane size={19}/> {demo ? 'Sample runway' : 'Cash runway'}{combined && !demo && <small> · {activeAccount.name}</small>}</h2>
        {!demo && <button className="plan-link" onClick={onPlan}>Explore scenarios →</button>}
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
          <p>Record 30 days of activity with expenses to compare spending scenarios.</p>
          <button className="sample" onClick={() => showExample(true)}>Try with sample numbers →</button>
        </>}
      </div>
    </div>
  </section>;
}
