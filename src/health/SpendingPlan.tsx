import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatCurrency } from '../config/currencyConfig';
import { monthName, type Report } from './engine';
import { helpFor, testLimit } from './planning';

export function Planning({r}:{r:Report}) {
  const [index,select] = useState(0);
  const [percent,set] = useState(10);
  const trial = testLimit(r,index,percent);
  const item = r.choices?.[index];
  const money = (n:number)=>formatCurrency(n,r.currency);
  const {resources,prioritiseDebt} = helpFor(r);
  const last = r.history.length-1;
  const month = monthName(r.history[last].date);
  return <div className={trial?'fh-pair':'fh-single'}>
    {trial && <section className="fh-sheet fh-limit">
      <div className="fh-kicker">Spending plan</div>
      <h2>Try a lower limit</h2>
      <p>These are choices you paid for in both of the last two months.</p>
      <select aria-label="Choose spending to reduce" value={index} onChange={e=>select(Number(e.target.value))}>
        {r.choices.map((c,i)=><option key={c.name} value={i}>{c.name}</option>)}
      </select>
      <div className="fh-line">{monthName(r.history[last-1].date)}<b>{money(item.previous)}</b></div>
      <div className="fh-line">{month}<b>{money(item.last)}</b></div>
      <div className="fh-chips" role="group" aria-label={'Spend less than in '+month}>
        {[5,10,20].map(n=><button key={n} aria-pressed={percent===n} onClick={()=>set(n)}>{n}% less</button>)}
      </div>
      <div className="fh-limit-result" aria-live="polite">
        <div className="fh-line">New monthly limit<b>{money(trial.limit)}</b></div>
        <div className="fh-limit-bar" aria-hidden="true"><i style={{width:100-percent+'%'}}/></div>
        <p>{trial.cut ? 'That cuts spending by '+money(trial.cut)+'. ' : 'This change rounds to zero in your currency. '}
          {trial.after<0 ? 'You would still be short by '+money(-trial.after)+'. Check which bills are due first.' :
            trial.after===0?'That would leave nothing extra after savings.':
            'You would have '+money(trial.after)+' left after bills, other spending and savings.'}</p>
      </div>
      <details><summary>What this assumes</summary>
        <p>We used {money(r.plannedIncome)} for income and kept all other spending and savings at {month} levels. This tests one month only. Check your cash balance and upcoming bills before setting money aside.</p>
      </details>
    </section>}
    <section className="fh-sheet fh-help">
      <div className="fh-kicker">Trusted sources</div>
      <h2>Where to get help</h2>
      {prioritiseDebt && <p>If you might miss a payment, contact your lender before the due date. Ask what you would pay each month, for how long and what it would cost in total.</p>}
      {resources.map(([name,url,use])=><div key={url}>
        <a href={url} target="_blank" rel="noopener noreferrer">{name}<ArrowUpRight aria-hidden="true"/></a>
        <p>{use}</p>
      </div>)}
      {resources.length===1 && <p>For local advice, ask your national financial regulator how to check an adviser’s credentials and fees.</p>}
      <small>Links open in a new tab. Your report is never sent.</small>
    </section>
  </div>;
}
