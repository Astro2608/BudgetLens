import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowRightLeft, X } from 'lucide-react';
import type { Transaction, TimeframeFilter, CategoryAmount, CategoryConfig } from '../types/finance';
import { generateChartBuckets } from '../utils/financeCalculator';
import { DEFAULT_CATEGORY_CONFIGS } from '../config/categoryConfig';
import { useCurrency } from '../context/CurrencyContext';
import { SectionInfoButton } from './SectionInfoButton';
import './cashflow.css';
import { flowRows } from '../utils/transactionFilters';

const periods = { '1M': '30 days', '3M': '13 weeks', '1Y': '12 months', ALL: 'All time' };
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const range = (a: string, b: string) => a === b ? date.format(Date.parse(a))
  : date.format(Date.parse(a)) + ' – ' + date.format(Date.parse(b));
const compact = new Intl.NumberFormat('en', {notation: 'compact', maximumSignificantDigits: 3});

interface Props {
  onEdit:(tx:Transaction)=>void;
  onDelete:(id:string)=>void;
  transactions: Transaction[];
  categoryConfigs?: Record<string, CategoryConfig>;
}

export function CashflowChart({ transactions, categoryConfigs = DEFAULT_CATEGORY_CONFIGS,onEdit,onDelete }: Props) {
  const [direction,setDirection] = useState<'income'|'expense'>();
  const { formatCurrency: money } = useCurrency();
  const [period, setPeriod] = useState<TimeframeFilter>('1Y');
  const [selected, select] = useState<string>();
  const [highlight, setHighlight] = useState<string>();
  const bins = useMemo(() => generateChartBuckets(transactions, period, categoryConfigs),
    [transactions, period, categoryConfigs]);
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const plot = scroller.current;
    if (plot) plot.scrollLeft = plot.scrollWidth;
  }, [period, bins.length]);
  const active = bins.find(b => b.startDate === selected);
  const entries = useMemo(()=>active ? flowRows(transactions,active,highlight,direction) : [],[active,transactions,highlight,direction]);
  const categories = new Map<string, string>();
  let incoming = 0, outgoing = 0, max = 0;
  for (const b of bins) {
    incoming += b.totalInflow;
    outgoing += b.totalOutflow;
    max = Math.max(max, b.totalInflow, b.totalOutflow);
    for (const part of [...b.inflowCategories, ...b.outflowCategories]) categories.set(part.category, part.color);
  }
  const net = Math.round((incoming - outgoing) * 100) / 100;
  const scale = 10 ** Math.floor(Math.log10(max || 1));
  const limit = Math.ceil(max / scale) * scale || 1;
  const label = (key: string) => categoryConfigs[key]?.label || key;
  const stack = (parts: CategoryAmount[], total: number, direction: string) =>
    <span className={'flow-half ' + direction}>
      <span className="flow-stack" style={{height: total / limit * 100 + '%'}}>
        {parts.map(p => <span key={p.category} title={label(p.category) + ' · ' + money(p.amount)}
          style={{flex: p.amount / total, backgroundColor: p.color, opacity: highlight && highlight !== p.category ? .22 : 1}} />)}
      </span>
    </span>;
  const breakdown = (title: string, total: number, parts: CategoryAmount[],kind:'income'|'expense') =>
    <div>
      <strong>{title}<span>{money(total)}</span></strong>
      {parts.map(p => <button key={p.category} aria-pressed={highlight===p.category && (!direction || direction===kind)}
        onClick={()=>{setHighlight(highlight===p.category && direction===kind?undefined:p.category);setDirection(kind);}}>
        <span><i style={{backgroundColor:p.color}}/>{label(p.category)}</span>{money(p.amount)}</button>)}
    </div>;

  return <section className="flow-panel" id="analytics-section" aria-label="Cash flow"
    onKeyDown={event => { if (event.key === 'Escape') { select(undefined); setHighlight(undefined); } }}>
    <header>
      <div>
        <h2>Cash flow <SectionInfoButton title="Cash flow"
          description="Money in minus money out gives your net cash flow. Savings transfers stay in your balance."
          howItWorks="The range ends on your latest transaction. Income rises above zero and expenses fall below it. All time shows years with records."
          example="Select a bar for exact amounts or highlight a category to follow it across periods."/></h2>
        {bins.length > 0 && <p>{range(bins[0].startDate, bins[bins.length - 1].endDate)}</p>}
      </div>
      <div className="flow-period" role="group" aria-label="Time range">
        {(Object.keys(periods) as TimeframeFilter[]).map(key =>
          <button key={key} aria-pressed={period === key} onClick={() => {
            setPeriod(key); select(undefined); setHighlight(undefined);
          }}>{periods[key]}</button>)}
      </div>
    </header>
    <div className="flow-totals" key={period}>
      <div><span><ArrowDownLeft/>Money in</span><strong>{money(incoming)}</strong></div>
      <div><span><ArrowUpRight/>Money out</span><strong>{money(outgoing)}</strong></div>
      <div><span><ArrowRightLeft/>Net cash flow</span><strong>{money(net, net > 0)}</strong></div>
    </div>
    {!max ? <p className="flow-empty">{transactions.length ? 'No income or expenses in this range. Savings transfers are excluded.' : 'Add or import transactions to see your cash flow.'}</p> : <>
      <div className="flow-scroll" ref={scroller}>
        <div className="flow-plot" key={period} style={{minWidth: bins.length * (period === '3M' ? 54 : 40) + 54}}>
          <div className="flow-grid" aria-hidden="true">{[1,.5,0,-.5,-1].map(t => <span key={t}/>)}</div>
          <div className="flow-axis" aria-hidden="true">
            {[1,.5,0,-.5,-1].map(t => <span key={t}>{compact.format(t * limit)}</span>)}
          </div>
          {bins.map((b,i) => {
            const title = range(b.startDate,b.endDate) + ' · In ' + money(b.totalInflow) + ' · Out ' + money(b.totalOutflow);
            return <button className="flow-column" key={b.startDate} aria-label={title} title={title}
              aria-pressed={active === b} onClick={() => select(active === b ? undefined : b.startDate)}>
              {stack(b.inflowCategories, b.totalInflow, 'up')}
              {stack(b.outflowCategories, b.totalOutflow, 'down')}
              <span className="flow-tick">{period === '1M' && i % 3 !== 0 && i !== bins.length - 1 ? '' : b.label}</span>
            </button>;
          })}
        </div>
      </div>
      <div className="flow-legend" role="group" aria-label="Highlight a category">
        {Array.from(categories, ([key, color]) =>
          <button key={key} aria-pressed={highlight === key} onClick={() => {setDirection(undefined);setHighlight(highlight === key ? undefined : key);}}>
            <i style={{backgroundColor:color}}/>{label(key)}
          </button>)}
      </div>
      <div aria-live="polite">
        {active ? <div className="flow-detail">
          <header><strong>{range(active.startDate,active.endDate)}</strong>
            <span>Net {money(Math.round((active.totalInflow - active.totalOutflow) * 100) / 100, true)}</span>
            <button aria-label="Close breakdown" onClick={() => select(undefined)}><X size={17}/></button>
          </header>
          {breakdown('Money in', active.totalInflow, active.inflowCategories,'income')}
          {breakdown('Money out', active.totalOutflow, active.outflowCategories,'expense')}
        </div> : <p>Select a bar for amounts or a category to highlight it. Savings transfers are excluded.</p>}
      </div>
      {active && <section className="flow-entries">
        <header><h3>{highlight ? label(highlight) : 'All transactions'} · {entries.length}</h3>
          {highlight ? <button onClick={()=>setHighlight(undefined)}>Show all</button> : <span>Select a category above to filter.</span>}
        </header>
        {!entries.length && <p>No matching transactions in this period.</p>}
        <div className="flow-list">
          {entries.map(t=><div key={t.id}>
            <div><strong>{t.title}</strong><small>{date.format(Date.parse(t.date))} · {label(t.category)}</small></div>
            <b>{money((t.type==='income'?1:-1)*Math.abs(t.amount),true)}</b>
            <button aria-label={'Edit '+t.title} onClick={()=>onEdit(t)}>Edit</button>
            <button className="ledger-remove" aria-label={'Delete '+t.title} onClick={()=>{
              if(window.confirm(`Delete ${t.title} for ${money(Math.abs(t.amount))} on ${t.date}?`)) onDelete(t.id);
            }}>Delete</button>
          </div>)}
        </div>
      </section>}
    </>}
  </section>;
}
