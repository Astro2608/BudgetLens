import { validAmount } from '../utils/entryAmount';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X, ShieldCheck, TrendingUp, Wallet, Receipt } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { Horizon } from './Horizon';

const steps = [
  { title: 'How long could your cash last?', icon: Wallet, action: 'Open runway planner', page: 'runway-section' },
  { title: 'Try a quick entry', icon: Receipt, action: 'Open transactions', page: 'ledger' },
  { title: 'Follow your cash flow', icon: TrendingUp, action: 'Open cash flow', page: 'cashflow' },
  { title: 'Keep a copy you control', icon: ShieldCheck, action: 'Open backup & recovery', page: 'backup' },
];

export function DashboardTour({ finish }: { finish: (page?: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, change] = useState(0);
  const [pace, setPace] = useState(1);
  const [amount, setAmount] = useState('25');
  const [income, setIncome] = useState(false);
  const { formatCurrency: money, currencyCode } = useCurrency();
  const monthly = [2040,2400,3000][pace];
  const current = steps[step];
  const valid = validAmount(Number(amount), currencyCode);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    heading.current?.focus({preventScroll:true});
    dialog.current?.scrollTo(0,0);
  }, [step]);

  return <dialog ref={dialog} className="guide" aria-labelledby="guide-title" onCancel={() => finish()}>
    <div className="welcome-sky"><Horizon pace={pace}/>
      <button aria-label="Close tour" onClick={() => finish()}><X size={18}/></button>
    </div>
    <div className="guide-content">
      <header><current.icon size={18}/>Step {step + 1} of {steps.length} · Practice only</header>
      <progress value={step+1} max={steps.length} aria-label="Tour progress"/>
      <h2 id="guide-title" tabIndex={-1} ref={heading}>{current.title}</h2>
      <div className="guide-example" key={step}>
        {step === 0 && <>
          <p>Imagine you have {money(12000)} and no new income. Change your spending to see how much time you have.</p>
          <div className="choice-row">{['15% less','Usual pace','25% more'].map((text,i) =>
            <button key={text} aria-pressed={i === pace} onClick={() => setPace(i)}>{text}</button>)}</div>
          <output>{(12000/monthly).toFixed(1)} months at {money(monthly)} a month</output>
          <p>Your own estimate needs expenses and at least 30 days of records. Try a purchase in Runway planner before spending.</p>
        </>}
        {step === 1 && <>
          <p>Overview remembers a Quick Log amount for each category. Pick a tag if you like and tap Log for today. For a different date or title, use Quick entry in Transactions.</p>
          <div className="choice-row">{['Money out','Money in'].map((name,i) =>
            <button key={name} aria-pressed={income === !!i} onClick={() => setIncome(!!i)}>{name}</button>)}</div>
          <label>Practice amount ({currencyCode})<input type="number" min="0" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)}/></label>
          <output>{valid ? money(500) + (income ? ' + ' : ' − ') + money(Number(amount)) + ' = ' + money(500 + (income ? 1 : -1)*Number(amount)) : 'Enter a positive amount in your currency.'}</output>
          <p>This example never saves. In Quick entry, Enter adds the transaction and Undo reverses it.</p>
        </>}
        {step === 2 && <>
          <p>Set your opening balance in Settings to the amount just before your first record. Check the import preview for duplicates.</p>
          <output>{money(3000)} in − {money(2200)} out = {money(800)} net</output>
          <p>Net cash flow is the change over the selected period. Savings transfers stay in your balance. Select a bar for exact amounts or a category to follow it over time.</p>
        </>}
        {step === 3 && <>
          <p>Your records live in this browser profile. Clearing site data or losing the device can erase them.</p>
          <output>Settings → Backup & recovery</output>
          <p>Download a private copy after importing. The readable JSON includes transactions and opening balance only. Restore creates a separate account and leaves your current one intact.</p>
        </>}
        <button className="guide-link" onClick={() => finish(current.page)}>{current.action} <ArrowRight size={15}/></button>
      </div>
      <footer><button onClick={() => step ? change(step-1) : finish()}>{step ? 'Back' : 'Skip tour'}</button>
        <button className="action" onClick={() => step === steps.length-1 ? finish() : change(step+1)}>
          {step === steps.length-1 ? 'Finish tour' : 'Next'} <ArrowRight size={16}/>
        </button></footer>
    </div>
  </dialog>;
}
