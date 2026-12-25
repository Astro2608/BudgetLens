import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, ArrowLeft, ShieldCheck, RefreshCw, Wifi, ChartNoAxesCombined, Trash2 } from 'lucide-react';
import { generate, monthName, type Profile, type Review as Draft, type Report, type Ledger } from './engine';
import { downloadPrices } from './prices';
import { forgetReport, isReport, rememberReport, reportRevision, savedReports, storeReports, subscribeReports, tabReport } from './history';
import { Landscape } from './Landscape';
import { Survey } from './Survey';
import { Review } from './Review';
import { HealthReport } from './Report';
import './health.css';

const blank:Profile = {country:'',income:'',household:'',goal:'',months:0};
function eligibleForComparison(a:Report,b:Report) {
  return a.created>b.created && a.currency===b.currency && a.profile.country===b.profile.country && a.profile.months===b.profile.months
    && a.history.length===b.history.length && a.profile.income===b.profile.income
    && a.accounts.length===b.accounts.length && a.accounts.every(ac=>b.accounts.some(other=>other.id===ac.id));
}
export function FinancialHealth({active,saved}:{active:Ledger;saved:boolean}) {
  const revision = useSyncExternalStore(subscribeReports,reportRevision);
  const latest = tabReport(active.id);
  const [screen,show] = useState<'home'|'questions'|'review'|'report'>(latest?'report':'home');
  const [step,setStep] = useState(0);
  const [profile,update] = useState(blank);
  const reports = useMemo(()=>{
    try {return savedReports().filter(r=>isReport(r) && r.accounts[0].id===active.id);}
    catch {return [];}
  },[active.id,revision]);
  // Looking at an older saved snapshot must not replace an unsaved report.
  const [selected,select] = useState<string>();
  const report = reports.find(r=>r.created===selected) ?? latest;
  const page = screen==='report' && !report ? 'home' : screen;
  const [error,fail] = useState('');
  const [busy,setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const header = useRef<HTMLHeadingElement>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    window.scrollTo(0,0);
    header.current?.focus({preventScroll:true});
  },[page,step,report?.created]);
  function start() {
    if (!navigator.onLine) {fail('Connect to the internet to create a report. Saved reports still open offline.');return;}
    fail(''); setStep(0); update(report?.profile ?? reports[0]?.profile ?? blank); show('questions');
  }
  function open(r:Report) {fail('');select(r.created);show('report');}
  async function run(draft:Draft,excluded:string[],reserve:number,committed:number) {
    if (!saved) {fail('Wait until your entries are saved, then try again.');return;}
    if (!navigator.onLine) {fail('Connect to the internet and try again.');return;}
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);fail('');
    let loaded = false;
    const timeout = setTimeout(()=>controller.abort(),25000);
    try {
      const prices = await downloadPrices(profile.country,controller.signal);
      if (controller.signal.aborted || request.current!==controller) return;
      loaded = true;
      const next = generate(draft,profile,excluded,reserve,prices,committed);
      rememberReport(next);
      open(next);
    } catch {
      if (request.current===controller) fail(loaded ? 'Check the entries and the amounts set aside, then try again.' : 'We could not get public prices. Check your connection and try again. Your saved reports have not changed.');
    } finally {
      clearTimeout(timeout);
      if (request.current===controller) {setBusy(false);request.current=null;}
    }
  }
  function persist(r:Report,remove=false) {
    if (remove && !window.confirm('Delete this saved report and its answers from this device?')) return;
    try {
      const all = savedReports().filter(item=>item.created!==r.created || item.accounts[0].id!==active.id);
      if (!remove) all.unshift(r);
      storeReports(all);
      if (remove) {
        forgetReport(r);
        if (report?.created===r.created) {select(undefined);update(blank);show('home');}
      }
      fail('');
    } catch {fail('Could not update the reports saved in this browser. Check device storage.');}
  }
  const stored = reports.some(r=>r.created===report?.created);
  return <div className="fh">
    <div className="fh-top">
      <h1 tabIndex={-1} ref={header}>Financial health</h1>
      {(page!=='home' || latest) && <div>
        {latest && (page!=='report' || latest.created!==report?.created) &&
          <button disabled={busy} onClick={()=>open(latest)}>Return to latest report</button>}
        {page!=='home' &&
          <button disabled={busy} onClick={()=>{fail('');show('home');}}><ArrowLeft/>Reports</button>}
        {page==='report' && <button className="fh-primary" onClick={start}><RefreshCw/>Generate new report</button>}
      </div>}
    </div>
    {page!=='review' && error && <p role="alert">{error}</p>}
    {page==='home' && <>
      <section className="fh-cover">
        <Landscape/>
        <div className="fh-intro">
          <div className="fh-kicker"><ChartNoAxesCombined size={19}/> Personal report</div>
          <h2>How far could your money go?</h2>
          <p>See how long your savings could last, where your pay goes and what you might have left to spend.</p>
          <button onClick={start}>{report || reports.length?'Generate new report':'Know my financial health'}<ArrowRight/></button>
          <small>Five questions · <Wifi size={15}/> Internet required</small>
        </div>
      </section>
      <div className="fh-about"><ShieldCheck/><div><h3>Your numbers stay on this device</h3>
        <p>We download public prices only when you ask for a report. The data provider can see your internet address. Your answers and transactions stay here.</p>
        <p>Your latest report stays in this tab until you replace it or close the tab. Anyone using this browser profile can open reports you save on this device.</p></div></div>
      {reports.length>0 && <section className="fh-sheet"><h2>Saved reports for {active.name}</h2>
        {reports.map(r=><div className="fh-line" key={r.created}>
          <button onClick={()=>open(r)}>{new Date(r.created).toLocaleString('en-GB')} · Through {monthName(r.history[r.history.length-1].date)}<ArrowRight/></button>
          <button aria-label={'Delete report from '+new Date(r.created).toLocaleString('en-GB')} onClick={()=>persist(r,true)}><Trash2/></button>
        </div>)}
      </section>}
    </>}
    {page==='questions' && <Survey step={step} profile={profile} update={update}
      back={()=>step?setStep(step-1):show('home')} next={()=>step===4?show('review'):setStep(step+1)}/>}
    {page==='review' && <Review active={active} profile={profile} busy={busy} error={error}
      cancel={()=>{request.current?.abort();request.current=null;setBusy(false);}}
      back={()=>{fail('');show('questions');}} submit={run}/>}
    {page==='report' && report && <HealthReport key={report.created} report={report} previous={reports.find(r=>eligibleForComparison(report,r))}
      saved={stored} save={()=>persist(report)} remove={()=>persist(report,true)}/>}
  </div>;
}
