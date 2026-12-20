import { useState, type ReactNode } from 'react';
import { Plane, RotateCcw, ShoppingBag } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import type { FinanceSummary } from '../types/finance';
import { purchaseImpact } from '../utils/runwayPlan';
import { Horizon } from './Horizon';

interface Props {
  summary: FinanceSummary;
  monthly: number;
  pace: number;
  onReset: () => void;
  children: ReactNode;
}

export function PurchasePlan({ summary, monthly, pace, onReset, children }: Props) {
  const { formatCurrency: money, currencyCode } = useCurrency();
  const [amount, setAmount] = useState('');
  const [reserve, setReserve] = useState(3);
  const scale = currencyCode === 'JPY' ? 1 : 100;
  const { totalBalance, hasMinimumDataForRunway, lastRecordedDate } = summary;
  const max = Math.max(0, Math.round(totalBalance * scale) / scale);
  const price = Number(amount);
  const valid = price >= 0 && Number.isSafeInteger(Math.round(price * scale)) &&
    Math.round(price * scale) / scale === price;
  const { remaining, projection } = purchaseImpact(totalBalance,
    hasMinimumDataForRunway ? monthly : 0, valid ? price : 0, reserve, scale);
  return <div className="plan-grid">
    <section className="plan-settings">
      <h2><ShoppingBag size={19}/> What would it cost in time?</h2>
      <div className="choice-row purchase-price">
        <label htmlFor="price">Purchase price ({currencyCode})</label>
        <input id="price" type="number" min="0" step={1/scale} placeholder="0"
          value={amount} aria-invalid={!valid} onChange={e=>setAmount(e.target.value)}/>
      </div>
      <input className="price-slider" aria-label="Purchase price from available balance"
        type="range" min="0" max={max} step={1/scale} disabled={!max}
        value={valid ? Math.min(max, price) : 0} onChange={e=>setAmount(e.target.value)}/>
      {!valid && <p role="alert">Enter a non-negative {scale===1 ? 'whole amount' : 'amount with up to two decimal places'}.</p>}
      {projection && <>
        <h3>Keep in reserve</h3>
        <div className="choice-row">{[1,3,6].map(n=>
          <button key={n} aria-pressed={reserve===n} onClick={()=>setReserve(n)}>
            {n} {n===1 ? 'month' : 'months'}
          </button>)}
        </div>
      </>}
      {children}
      <div className="choice-row">
        {projection && projection.limit>0 &&
          <button onClick={()=>setAmount(String(projection.limit))}>Use limit · {money(projection.limit)}</button>}
        <button onClick={()=>{setAmount(''); setReserve(3); onReset();}}><RotateCcw size={14}/>Reset plan</button>
      </div>
    </section>
    <section className="outlook purchase-view" aria-live="polite">
      <Horizon pace={pace}/>
      <h2><Plane size={18}/> Runway after purchase</h2>
      {!valid ? <p>Adjust the price to preview your runway.</p> : <>
        {projection && <>
          <strong>{projection.after.toFixed(1)} <span>months</span></strong>
          <div className="time-comparison">
            <div>Before · {projection.before.toFixed(1)} mo
              <span>{projection.daysLost || (price>0 && max>0 ? '<1' : 0)} {projection.daysLost===1 ? 'day' : 'days'} lost</span>
            </div>
            <div className="time-track" aria-hidden="true">
              <div style={{width:(max ? Math.max(0,remaining)/max*100 : 0)+'%'}}/>
              {projection.before >= reserve && <i style={{left:reserve/projection.before*100+'%'}}/>}
            </div>
            {projection.margin === 0 ? reserve+'-month reserve met' : <>
              {money(Math.abs(projection.margin))} {projection.margin<0 ? 'below' : 'above'} your {reserve}-month reserve
            </>}
          </div>
        </>}
        <p>{money(Math.abs(remaining))} {remaining<0 ? 'cash shortfall' : 'left'} from {money(totalBalance)} including savings.</p>
        <p>{projection ? <>{money(monthly)}/mo without income · <time>As of {lastRecordedDate}</time></> :
          'Record 30 days of activity with expenses to estimate runway.'} · Preview only</p>
      </>}
    </section>
  </div>;
}
