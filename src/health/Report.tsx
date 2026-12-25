import { useState } from 'react';
import { ArrowUpRight, Bookmark, Trash2, SlidersHorizontal } from 'lucide-react';
import { formatCurrency } from '../config/currencyConfig';
import { Radar } from './Radar';
import { regionName } from './Survey';
import { monthName, net, free, round, type Flow, type Report } from './engine';
import { sources } from './prices';
import { priceExample, priceTips } from './planning';
import { Planning } from './SpendingPlan';

function CashFlow({r}: {r:Report}) {
  const [item,select] = useState(r.average.needs ? 'needs' : r.average.choices ? 'choices' : r.average.loans ? 'loans' : r.average.savings ? 'savings' : 'left');
  const money = (n:number) => formatCurrency(n,r.currency);
  const values = [
    {id:'needs',title:'Basic costs',amount:r.average.needs,color:'#389b92',text:'Costs you marked as needs, such as rent, food and transport.'},
    {id:'loans',title:'Loan payments',amount:r.average.loans,color:'#9784d6',text:'Payments linked to loans and other amounts you marked as loans.'},
    {id:'choices',title:'Other spending',amount:r.average.choices,color:'#d78b52',text:'Purchases you marked as choices. Review these first if you want to spend less.'},
    {id:'savings',title:'Set aside',amount:r.average.savings,color:'#5994ce',text:'Money marked as savings stays in your balance. We keep it out of the spending estimate.'},
    {id:'left',title:'Left over',amount:Math.max(0,r.remaining),color:'#8eae54',text:'Income left after the spending and savings you recorded.'},
  ];
  const total = values.reduce((sum,v)=>sum+v.amount,0);
  let y=8;
  const paths = values.map((v,i)=>{
    const height = total ? 170*v.amount/total : 0;
    const start = y+16;
    const end = y+i*8;
    y+=height;
    return `M0 ${start} C92 ${start} 113 ${end} 215 ${end} v${height} C113 ${end+height} 92 ${start+height} 0 ${start+height}Z`;
  });
  return <section className="fh-sheet">
    <div className="fh-kicker">Monthly averages</div>
    <h2>Where your money went</h2>
    <div className="fh-flow">
      <div><p>Income</p><strong>{money(r.average.income)}</strong>
        {r.remaining<0 && <p className="fh-shortfall">Short by {money(-r.remaining)} after savings</p>}
      </div>
      <svg viewBox="0 0 215 218" preserveAspectRatio="none" aria-hidden="true">
        {values.map((v,i)=><path key={v.id} d={paths[i]} fill={v.color} opacity={v.id===item?1:.63} onClick={()=>select(v.id)}/>)}
      </svg>
      <div>{values.map(v=><button key={v.id} aria-pressed={item===v.id} onClick={()=>select(v.id)}>
        <i style={{background:v.color}}/>{v.title}<b>{money(v.amount)}</b></button>)}</div>
    </div>
    <p className="fh-note" aria-live="polite">{values.find(v=>v.id===item)?.text}</p>
    <details><summary>See monthly figures and spending groups</summary>
      <div className="fh-table" role="region" aria-label="Monthly figures" tabIndex={0}><table>
        <thead><tr><th>Month</th><th>Income</th><th>Costs</th><th>Loans</th><th>Savings</th><th>Left</th></tr></thead>
        <tbody>{r.history.map(m=><tr key={m.date}><th>{monthName(m.date)}</th>
          {[m.income,m.needs+m.choices,m.loans,m.savings,free(m)].map((v,i)=><td key={i}>{money(round(v,r.currency))}</td>)}
        </tr>)}</tbody>
      </table></div>
      {r.categories.map(c=><div className="fh-line" key={c.name}>{c.name}<b>{money(c.amount)} per month</b></div>)}
    </details>
  </section>;
}

function Trend({r}:{r:Report}) {
  const [selected,select] = useState(r.history.length-1);
  const money = (n:number) => formatCurrency(round(n,r.currency),r.currency);
  const costs = r.history.map(m=>m.needs+m.choices+m.loans);
  const high = Math.max(1,...costs,...r.history.map(m=>m.income));
  const month = r.history[selected];
  const gap = round(net(month),r.currency);
  const delta = selected>0 ? round(gap-net(r.history[selected-1]),r.currency) : null;
  return <section className="fh-sheet">
    <div className="fh-kicker">Monthly progress</div>
    <h2>Did your income cover your costs?</h2>
    <div className="fh-trend">
      <div>
        <div className="fh-key"><i/>Income<i/>Spending and loans</div>
        <div className="fh-columns">
          {r.history.map((m,i)=><button key={m.date} onClick={()=>select(i)} aria-pressed={i===selected}
            aria-label={monthName(m.date)+', income '+money(m.income)+', costs '+money(costs[i])}>
            <span><i style={{height:m.income/high*100+'%'}}/><i style={{height:costs[i]/high*100+'%'}}/></span>
            {monthName(m.date).slice(0,3)}
          </button>)}
        </div>
      </div>
      <div aria-live="polite">
        <p>{monthName(month.date)}</p>
        <strong>{money(Math.abs(gap))} {gap<0?'short':'left'}</strong>
        <p>Income was {money(month.income)}. You spent {money(costs[selected])}, including loans.</p>
        {delta!==null && <p>{delta===0?'Your balance changed by the same amount as last month.':
          'That left you '+money(Math.abs(delta))+(delta>0?' more':' less')+' than in '+monthName(r.history[selected-1].date)+'.'}</p>}
        <p>Savings stay in your balance.</p>
      </div>
    </div>
  </section>;
}

function Simulator({r}:{r:Report}) {
  const [amount,set] = useState(0);
  const money = (n:number) => formatCurrency(n,r.currency);
  const room = r.available;
  const result = round((room??0)-amount,r.currency);
  const unit = r.currency==='JPY'?1:.01;
  const max = Math.ceil(Math.max(1,(room??0)*1.5,r.average.income*.25));
  const [main,setMode] = useState(r.profile.goal==='Build emergency savings' && r.gap>0);
  return <section className="fh-sheet fh-plan">
    <div className="fh-kicker"><SlidersHorizontal size={16}/> Try a change</div>
    <h2>{main?'What if you saved more?':'What could you spend?'}</h2>
    {room===null ? <p>We need at least two months with entries, basic costs and any loan payments to make this estimate. Check the dates and spending groups in a new report.</p> : <>
      <strong>{money(room)}</strong>
      <p>Estimated extra room per month after usual spending and savings.</p>
      {r.gap>0 && <div className="fh-chips">
        <button aria-pressed={!main} onClick={()=>setMode(false)}>Spend more</button>
        <button aria-pressed={main} onClick={()=>setMode(true)}>Save more</button>
      </div>}
      <label>{main?'Extra savings':'Extra spending'} <b>{money(amount)}</b>
        <input type="range" aria-valuetext={money(amount)} min={0} max={max} step={unit} value={amount} onChange={e=>set(Number(e.target.value))}/></label>
      <output className={result<0?'over':''} aria-live="polite">{result<0 ? money(-result)+' over the estimate.' : money(result)+' left each month.'}
        {main && amount>0 && result>=0 && ' This extra saving alone could close the gap in '+Math.ceil(Math.round(r.gap/unit)/Math.round(amount/unit))+(amount>=r.gap?' month.':' months.')}
      </output>
      <details><summary>How we worked this out</summary>
        {([['income',r.profile.income==='No income now'?'Current income':r.profile.income==='Regular pay'?'Average income':'Lowest income'],['needs','Basic costs'],['loans','Loan payments'],
          ['choices','Other spending'],['savings','Savings']] as [Flow,string][]).map(([key,label])=>
          <div className="fh-line" key={key}>{label}<b>{money(key==='income'?r.plannedIncome:r.average[key])}</b></div>)}
        <div className="fh-line">Closing balance<b>{money(r.balance)}</b></div>
        <div className="fh-line">Emergency fund<b>{money(r.reserve)}</b></div>
        <div className="fh-line">Other money set aside<b>{money(r.committed)}</b></div>
        <p>We cap the estimate at the cash left outside these funds, {money(Math.max(0,r.balance-r.reserve-r.committed))}. Check upcoming bills before spending.</p>
      </details>
    </>}
  </section>;
}

function PricePanel({r}:{r:Report}) {
  const [index,set] = useState(0);
  const {source,period,change,comparisons} = r.prices;
  const match = comparisons[index];
  const example = match && priceExample(match,r.currency);
  const money = (n:number)=>formatCurrency(n,r.currency);
  const percent = (n:number) => Math.abs(n)<.05?'0.0%':(n>0?'+':'')+n.toFixed(1)+'%';
  const country = regionName(r.profile.country);
  return <section className="fh-sheet fh-price">
    <div className="fh-kicker">{country}</div>
    <h2>What changed in prices?</h2>
    {change==null ? <p>There was no published figure for this country in the download.</p> :
      <p>Average prices {Math.abs(change)<.05?'changed by less than 0.1%':(change>0?'rose ':'fell ')+Math.abs(change).toFixed(1)+'%'} in {source==='sg'?monthName(period):period} compared with {source==='sg'?'the same month a year earlier':'the previous year'}.</p>}
    {match ? <>
      <select aria-label="Compare spending group" value={index} onChange={e=>set(Number(e.target.value))}>
        {comparisons.map((v,i)=><option key={v.topic} value={i}>{v.topic}</option>)}
      </select>
      <p>{monthName(match.from)} to {monthName(match.to)}</p>
      {[match.personal,match.cost].map((value,i)=>{
        const width = Math.abs(value)/Math.max(.01,Math.abs(match.personal),Math.abs(match.cost))*50;
        return <div key={i}>
          <div className="fh-line">{i?'Local prices':'Your spending'}<b>{percent(value)}</b></div>
          <div className="fh-bars"><i style={{left:(value>=0?50:50-width)+'%',width:width+'%'}}/></div>
        </div>;
      })}
      <p>You spent {money(match.before)} then {money(match.after)}. At the local rate of change, the same purchases would have cost about {money(example.estimate)}.</p>
      <div className="fh-note" aria-live="polite">
        {example.difference ? 'Your bill was '+money(Math.abs(example.difference))+(example.difference>0?' higher. ':' lower. ') : 'Your bill matched that estimate. '}
        {priceTips[match.topic]}
      </div>
      <small>Local prices are averages. What you bought and how much you bought also matter.</small>
    </> : <p>{source==='sg'?'We need matching purchases in two consecutive months with published prices to compare your spending.':
      (r.profile.country==='SG'?'Monthly Singapore data was unavailable. ':'')+'This is a national average. It cannot explain a change in a single spending group.'}</p>}
    <a href={sources[source].link} target="_blank" rel="noopener noreferrer">{sources[source].name}<ArrowUpRight size={15}/></a>
  </section>;
}

function nextSteps(r:Report) {
  const money = (n:number) => formatCurrency(n,r.currency);
  const steps: string[] = [];
  const first = r.history[0], last = r.history[r.history.length-1];
  if (r.missing) return ['Fill in the months with no entries. Missing bills or pay can change your monthly average. Generate a new report after you check your statements.'];
  if (r.axes[0]===null) return ['Check that each month includes bills and any loan payments. Mark the costs you must keep paying as needs, then generate a new report.'];
  if (r.remaining<0) steps.push('Your spending and savings exceeded income by '+money(-r.remaining)+' a month. Check for missing income before you change your plan.');
  if (r.profile.income==='No income now' && r.reserve && r.axes[0]!=null) steps.push('List bills due before your next payment. Your reserve covers '+(r.reserve/r.base).toFixed(1)+' months at the recorded pace.');
  if (r.profile.goal==='Pay down loans') steps.push(r.average.loans?'Check the next due date for your loans. You paid '+money(r.average.loans)+' a month on average.':'Link loan payments in Transactions so you can see what they cost each month.');
  if (r.gap>0 && r.axes[0]!=null) {
    const scale = r.currency==='JPY'?1:100;
    const extra = Math.ceil(Math.round(r.gap * scale) / 12) / scale;
    steps.push('You need '+money(r.gap)+' more to cover '+r.profile.months+(r.profile.months===1?' month':' months')+' of basic costs and loan payments.'+
      (r.available && r.available>=extra?' Setting aside an extra '+money(extra)+' each month would close that gap within a year.':' Check your regular costs before choosing what to set aside.'));
  } else if (r.profile.goal==='Build emergency savings') {
    steps.push('Your emergency savings meet your goal of '+money(r.target)+'. Check that you can reach this money quickly. Review the target when your bills change.');
  }
  if (r.profile.goal==='Keep spending steady' && !r.missing && first!==last) {
    const delta = round(last.needs+last.choices+last.loans-first.needs-first.choices-first.loans,r.currency);
    if(delta) steps.push('You spent '+money(Math.abs(delta))+(delta>0?' more':' less')+' in '+monthName(last.date)+' than in '+monthName(first.date)+'. Check which purchases are likely to repeat.');
  }
  if (r.available && r.profile.goal==='Save for a purchase') steps.push('Create a vault for your purchase. Use the slider to test a monthly amount within '+money(r.available)+'.');
  if (r.available && r.profile.goal==='Make room for fun') steps.push('Try your next outing in the spending slider. The estimate leaves '+money(r.available)+' after your usual spending and savings.');
  const growth = r.categories.filter(c=>c.last>c.first && c.first>0)
    .sort((a,b)=>(b.last-b.first)-(a.last-a.first))[0];
  if (growth && !r.missing) {
    steps.push('Spending on '+growth.name+' rose from '+money(growth.first)+' in '+monthName(first.date)+' to '+money(growth.last)+' in '+monthName(last.date)+'. Check whether the extra '+money(growth.last-growth.first)+' will come up again.');
  } else if (r.categories.length) steps.push(r.categories[0].name+' was your largest spending group at '+money(r.categories[0].amount)+' a month. Check it for one-time purchases before using that amount next month.');
  if (r.profile.goal!=='Keep spending steady' && !r.missing && first!==last && free(last)<free(first)) steps.push('You had '+money(free(first)-free(last))+' less left in '+monthName(last.date)+' than in '+monthName(first.date)+'. Compare income and bills in the monthly figures.');
  if (!steps.length) steps.push('Check your next bills against the closing balance of '+money(r.balance)+'. Add any missing costs before planning extra spending.');
  return steps.slice(0,3);
}

export function HealthReport({report:r,previous,saved,save,remove}:{report:Report;previous?:Report;saved:boolean;save:()=>void;remove:()=>void}) {
  const date = new Date(r.created).toLocaleDateString('en-GB',{year:'numeric',month:'long',day:'numeric'});
  return <>
    <div className="fh-report-heading"><div><h2>{monthName(r.history[0].date)}{r.history.length>1?' to '+monthName(r.history[r.history.length-1].date):''}</h2>
      <p>{r.accounts.map(a=>a.name).join(', ')} · {r.count} entries · Prepared {date}</p></div>
      {saved?<button onClick={remove}><Trash2/>Delete saved report</button>:<button onClick={save}><Bookmark/>Save on device</button>}
    </div>
    {!saved && <p className="fh-save-note">This report stays in this tab until you replace it or close the tab. Save it to keep a copy.</p>}
    {r.missing && <p className="fh-note">Some months have no entries. Monthly averages include those months as zero. Check the monthly figures before using them.</p>}
    <Radar report={r} previous={previous}/>
    <CashFlow r={r}/>
    {!r.missing && r.history.length>1 && <Trend r={r}/>}
    <div className="fh-pair"><Simulator r={r}/><PricePanel r={r}/></div>
    <section className="fh-sheet"><div className="fh-kicker">Your goal · {r.profile.goal}</div><h2>What to do next</h2>
      <ol className="fh-steps">{nextSteps(r).map(text=><li key={text}>{text}</li>)}</ol>
    </section>
    <Planning r={r}/>
  </>;
}
