import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { useAccounts } from '../context/AccountContext';
import { formatCurrency } from '../config/currencyConfig';
import { round, prepare, summarize, monthName, shiftMonth, type Ledger, type Profile, type Group, type Review as Draft } from './engine';
import { topics } from './prices';
import { suggestTopics } from './localModel';
import { loadLedger } from './ledger';

interface Props {
  active: Ledger; profile:Profile; back:()=>void;
  submit:(review:Draft, excluded:string[], reserve:number, committed:number)=>void;
  busy:boolean; error:string; cancel:()=>void;
}

function localMonth() {
  const today = new Date();
  return today.getFullYear() + '-' + String(today.getMonth()+1).padStart(2,'0');
}

export function Review({active,profile,back,submit,busy,error,cancel}:Props) {
  const {accounts} = useAccounts();
  const {currency} = active;
  const money = (amount:number) => formatCurrency(amount,currency);
  const [ids,setIds] = useState([active.id]);
  const [other,setOther] = useState<Ledger[]>([]);
  const [loading,setLoading] = useState(false);
  const [failure,setFailure] = useState('');
  const [reserve,setReserve] = useState('');
  const [committed,setCommitted] = useState('');
  const [excluded,setExcluded] = useState<string[]>([]);
  const [overrides,override] = useState<Record<string,Partial<Group>>>({});
  const [confirmed,confirm] = useState(false);
  const [search,setSearch] = useState('');
  const [aiMessage,setMessage] = useState('');
  const [thinking,setThinking] = useState(false);
  const task = useRef<AbortController | null>(null);
  const last = shiftMonth(localMonth(),-1);
  const [end,setEnd] = useState(last);
  const [length,setLength] = useState(3);
  useEffect(()=>()=>task.current?.abort(),[]);
  function reset() {
    task.current?.abort(); setThinking(false); setMessage('');
    setExcluded([]); override({}); confirm(false); setReserve(''); setCommitted(''); setSearch('');
  }
  async function toggle(id:string) {
    const selected = ids.includes(id) ? ids.filter(i=>i!==id) : [...ids,id];
    setLoading(true); setFailure('');
    try {
      const others = await Promise.all(accounts.filter(a=>a.id!==active.id && selected.includes(a.id)).map(loadLedger));
      reset(); setIds(selected); setOther(others);
    } catch {setFailure('Could not open that account. Your previous selection is still in use.');}
    finally {setLoading(false);}
  }
  const draft = useMemo(()=>prepare([active,...other],end,length),[active,other,end,length]);
  const review = useMemo(()=>({...draft, groups:draft.groups.map(g=>({...g,...overrides[g.id]}))}),[draft,overrides]);
  const stats = useMemo(()=>summarize(review,excluded),[review,excluded]);
  const {average} = stats;
  const candidates = review.entries.filter(e=>e.possibleTransfer);
  const items = useMemo(()=>review.entries.filter(e=>(e.account+' '+e.title+' '+e.amount).toLowerCase().includes(search.toLowerCase()))
    .sort((a,b)=> Number(b.possibleTransfer)-Number(a.possibleTransfer) || b.date.localeCompare(a.date)),[review.entries,search]);
  const [limit,setLimit] = useState(50);
  const missing = stats.history.filter(h=>!(h.needs+h.loans+h.choices+h.income+h.savings));
  const unknown = review.groups.filter(g=>!g.topic && g.role!=='Transfers' && g.role!=='Loans');
  const valid = reserve.trim()!=='' && Number(reserve)>=0 && Number(reserve)<=Math.max(0,review.balance)
    && Number(committed)>=0 && round(Number(committed)+Number(reserve),currency)<=Math.max(0,review.balance)
    && [reserve,committed].every(value=>round(Number(value),currency)===Number(value));
  async function suggest() {
    const controller = new AbortController();
    const timer = setTimeout(()=>{controller.abort();setThinking(false);setMessage('Choose a price group yourself or leave it blank.');},15000);
    controller.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    task.current = controller;
    setThinking(true); setMessage('');
    try {
      const guesses = await suggestTopics(unknown.map(g=>g.title),controller.signal);
      if (controller.signal.aborted) return;
      const updates = {...overrides};
      unknown.forEach((g,i)=>{if(guesses[i]) updates[g.id]={...updates[g.id],topic:guesses[i]};});
      override(updates); confirm(false);
      setMessage(guesses.some(Boolean)?'Check the suggested matches before continuing.':'No clear matches. You can choose them yourself.');
    } catch {if(!controller.signal.aborted) setMessage('No local suggestions available. Choose a price group yourself or leave it blank.');}
    finally {clearTimeout(timer);if(!controller.signal.aborted) setThinking(false);}
  }

  return <form className="fh-sheet fh-review" onSubmit={e=>{e.preventDefault(); if(valid && confirmed && stats.count && !busy && !loading && !thinking) submit(review,excluded,Number(reserve),Number(committed));}}>
    <fieldset disabled={busy || loading || thinking}>
      <h2>Check your numbers</h2>
      <p>These choices apply only to this report. Use personal accounts in {currency}. Switch accounts to use a different currency.</p>
      <div className="fh-chips">{accounts.filter(a=>a.currency===currency).map(a=>
        <button type="button" key={a.id} aria-pressed={ids.includes(a.id)} disabled={a.id===active.id} onClick={()=>toggle(a.id)}>
          <i style={{background:a.color}}/>{a.name}</button>)}</div>
      {failure && <p role="alert">{failure}</p>}
      <div className="fh-fields">
        <label>Completed months<select value={length} onChange={e=>{reset();setLength(Number(e.target.value));}}>
          {[1,2,3,6,12].map(n=><option key={n} value={n}>{n} {n===1?'month':'months'}</option>)}
        </select></label>
        <label>Last month<select value={end} onChange={e=>{reset();setEnd(e.target.value);}}>
          {Array.from({length:24},(_,i)=>shiftMonth(last,-i)).map(m=><option key={m} value={m}>{monthName(m)}</option>)}
        </select></label>
      </div>
      <div className="fh-facts">
        <div>Entries used<b>{stats.count}</b></div>
        <div>Balance at end of {monthName(end)}<b>{money(review.balance)}</b></div>
        <div>Monthly needs and loans<b>{money(average.needs+average.loans)}</b></div>
      </div>
      {!review.entries.length ? <p role="alert">No entries for those months. Choose another period or add a statement for a completed month.</p> : <>
        {(!stats.count || missing.length>0 || length<2 || stats.history.some(h=>!(h.needs+h.loans)) || (!!review.loanCount && !average.loans)) &&
          <p className="fh-note">For a spending estimate, include basic costs in each month, any loan payments and at least two months of records.
            {!!missing.length && ' No entries in ' + missing.map(m=>monthName(m.date)).join(', ') + '.'}
            {!!review.loanCount && !average.loans && ' Check how your loan payments are grouped.'}</p>}
        <details open={review.groups.length<=6}>
          <summary>Check spending groups ({review.groups.length})</summary>
          <p>Needs are costs you still have to pay if income stops. Choices are costs you could cut. Amounts cover the whole period. Linked loan payments are counted separately.</p>
          {profile.country==='SG' && <p>Check each price group. Leave mixed purchases unmatched.</p>}
          {review.groups.map(g=><div className="fh-group" key={g.id}>
            <span>{g.title}<small>{money(g.amount)}</small></span>
            <select aria-label={'Spending group for '+g.title} value={g.role} onChange={e=>{confirm(false);override({...overrides,[g.id]:{...overrides[g.id],role:e.target.value as Group['role']}});}}>
              {['Needs','Choices','Loans','Transfers'].map(r=><option key={r}>{r}</option>)}
            </select>
            {profile.country==='SG' && g.role!=='Loans' && g.role!=='Transfers' &&
              <select aria-label={'Price group for '+g.title} value={g.topic} onChange={e=>{confirm(false);override({...overrides,[g.id]:{...overrides[g.id],topic:e.target.value as Group['topic']}});}}>
                <option value="">No price match</option>{Object.keys(topics).map(t=><option key={t}>{t}</option>)}
              </select>}
          </div>)}
          {profile.country==='SG' && unknown.length>0 && 'LanguageModel' in window &&
            <button type="button" onClick={suggest}>Suggest price groups with on-device AI</button>}
          {aiMessage && <p role="status">{aiMessage}</p>}
        </details>
        <details>
          <summary>Check transfers ({candidates.length} possible entries) · {excluded.length} skipped</summary>
          <p>Tick both sides of money moved between your accounts. These entries stay in your balance but drop out of income and spending.</p>
          <input aria-label="Find entries" type="search" placeholder="Search by name or amount" value={search} onChange={e=>{setSearch(e.target.value);setLimit(50);}}/>
          <div className="fh-entries">
            {items.slice(0,limit).map(e=><label key={e.id}>
              <input type="checkbox" checked={excluded.includes(e.id)} onChange={()=>{confirm(false);setExcluded(excluded.includes(e.id)?excluded.filter(v=>v!==e.id):[...excluded,e.id]);}}/>
              <span>{e.title}<small>{e.date} · {e.account}{e.possibleTransfer?' · Check transfer':''}</small></span>
              <span>{e.kind}<small>{money(e.amount)}</small></span>
            </label>)}
            {items.length>limit && <button type="button" onClick={()=>setLimit(limit+50)}>Show more</button>}
          </div>
        </details>
        <label className="fh-reserve">How much of the closing balance was ready for emergencies?
          <input required type="number" min="0" max={Math.max(0,review.balance)} step={currency==='JPY'?1:0.01}
            value={reserve} onChange={e=>setReserve(e.target.value)} placeholder={'Amount in '+currency}/></label>
        <p>Enter 0 if none. Include only money you could use right away. Count savings once, even if they appear in several vaults.</p>
        <label className="fh-reserve">Other money you need to keep aside (optional)
          <input type="number" min="0" step={currency==='JPY'?1:0.01} value={committed} onChange={e=>setCommitted(e.target.value)} placeholder="0"/></label>
        <p>Include cash already promised for something else, such as school fees or a deposit. Leave out your emergency fund.</p>
        {reserve && !valid && <p role="alert">Together these amounts must fit within {money(Math.max(0,review.balance))}. Check the decimal places too.</p>}
        <label className="fh-check"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>
          I checked transfers, income and bills for {profile.household==='Just me'?'myself':'everyone who relies on this money'}.</label>
      </>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <p className="fh-privacy"><ShieldCheck size={17}/> Only public prices are downloaded. Your entries and answers stay on this device.</p>
    <div className="fh-actions">
      {busy || thinking ? <><button type="button" onClick={()=>{if(thinking){task.current?.abort();setThinking(false);}else cancel();}}>Cancel</button>
        <span role="status">{busy?'Getting public prices…':'Checking labels on your device…'}</span></> :
        <><button type="button" onClick={back}><ArrowLeft/>Back</button>
        <button className="fh-primary" disabled={!confirmed || !valid || !stats.count || loading}>{loading?'Opening accounts…':'Generate report'}<ArrowRight/></button></>}
    </div>
  </form>;
}
