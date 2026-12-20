import { useState } from 'react';
import { CalendarDays, Plane, RotateCcw } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import type { FinanceSummary, Transaction } from '../types/finance';
import { nextBills, incomeGap } from '../utils/runwayPlan';
import { Horizon } from './Horizon';

export function RunwayPlan({rows,summary}:{rows:Transaction[];summary:FinanceSummary}) {
  const {formatCurrency: money,currencyCode} = useCurrency();
  const [days,setDays] = useState(30);
  const [payment,setPayment] = useState('');
  const [pace,setPace] = useState(1);
  const lastIncome = rows.filter(row=>row.type==='income').sort((a,b)=>b.date.localeCompare(a.date))[0];
  const {lastRecordedDate,overallMonthlyBurn,totalBalance,hasMinimumDataForRunway} = summary;
  const bills = lastRecordedDate ? nextBills(rows,lastRecordedDate) : [];
  const monthly = overallMonthlyBurn * [0.85,1,1.25][pace];
  const valid = Number.isFinite(Number(payment)) && Number(payment)>=0;
  const plan = incomeGap(totalBalance,monthly,days,valid ? Number(payment) : 0);
  return <div className="plan-grid">
    <section className="plan-settings">
      <h2><CalendarDays size={19}/> Between payments</h2>
      <p>Choose when you expect to be paid. The preview starts from your last entry and leaves your balance unchanged.</p>
      <h3>Days until your next payment</h3>
      <div className="choice-row">{[7,14,30,60,90].map(n=>
        <button key={n} aria-pressed={days===n} onClick={()=>setDays(n)}>{n} days</button>)}</div>
      <h3>Spending pace</h3>
      <div className="choice-row">{['15% less','Current','25% more'].map((name,i)=>
        <button key={i} aria-pressed={pace===i} onClick={()=>setPace(i)}>{name}</button>)}</div>
      <label htmlFor="incoming">Expected payment ({currencyCode})</label>
      <div className="choice-row">
        <input id="incoming" type="number" min="0" step="any" placeholder="Optional" value={payment} onChange={e=>setPayment(e.target.value)}/>
        {lastIncome && <button onClick={()=>setPayment(String(lastIncome.amount))}>Use last income · {money(lastIncome.amount)}</button>}
        <button onClick={()=>{setDays(30);setPace(1);setPayment('');}}><RotateCcw size={14}/>Reset plan</button>
      </div>
      {!valid && <p role="alert">Enter a positive payment or leave it blank.</p>}
    </section>
    <section className="outlook" aria-live="polite">
      <Horizon pace={pace}/>
      <h2><Plane size={18}/> {plan.shortfall && hasMinimumDataForRunway ? 'Estimated shortfall' : 'Cash before payment'}</h2>
      {hasMinimumDataForRunway ? <>
        <strong key={days+'-'+pace}>{money(Math.abs(plan.before))}</strong>
        <p>After {days} days at {money(monthly)}/mo, starting from {lastRecordedDate}.</p>
        {valid && Number(payment)>0 && <p>After payment · {money(plan.after)}</p>}
        <p>{money(totalBalance)} starting balance. Assumes evenly spread expenses and no other income.</p>
      </> : <p>Record at least 30 days of activity with expenses to estimate your cash gap.</p>}
    </section>
    {bills.length>0 && <section className="plan-settings upcoming">
      <h2>Likely monthly bills</h2>
      <p>Next 31 days from {lastRecordedDate}, estimated from repeated expenses. These costs are already reflected in the historical average.</p>
      {bills.map(b=><div key={b.title}><time>{b.date}</time>{b.title}<b>{money(b.amount)}</b></div>)}
    </section>}
  </div>;
}
