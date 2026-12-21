import { validAmount } from '../utils/entryAmount';
import { useRef, useState } from 'react';
import { Check, Plus, Repeat2, Zap } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import type { CategoryConfig, FinanceSummary, Transaction } from '../types/finance';

interface Props {
  summary: FinanceSummary;
  transactions: Transaction[];
  onAddTransaction: (tx: Omit<Transaction,'id'>) => void;
  categoryConfigs: Record<string,CategoryConfig>;
}

function today() {
  const now = new Date();
  return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}

export function QuickEntryBar({summary,transactions,onAddTransaction,categoryConfigs}: Props) {
  const {currencyCode,formatCurrency} = useCurrency();
  const [category, choose] = useState('General');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today);
  const [tags, setTags] = useState<string[]>([]);
  const field = useRef<HTMLInputElement>(null);
  const options = Object.values(categoryConfigs);
  const selected = categoryConfigs[category] ?? options[0];
  const previous = transactions.find(row => row.category === selected.key && row.source === 'Quick entry')?.amount ?? 0;
  const unit = currencyCode === 'JPY' ? 1 : 0.01;

  const value = Number(amount);
  const delta = selected.type === 'savings' ? 0 : selected.type === 'income' ? value : -value;
  const days = summary.hasMinimumDataForRunway ? Math.abs(delta) * 30.4167 / summary.overallMonthlyBurn : 0;
  const valid = validAmount(Number(amount), currencyCode);

  return <form className="quick-entry tour-quick-entry" onSubmit={event => {
    event.preventDefault();
    if (!valid) return;
    onAddTransaction({date, title:title.trim() || selected.label, amount:Number(amount),
      description:description.trim() || undefined, category:selected.key, type:selected.type,
      tags:tags.length ? tags : undefined, source:'Quick entry'});
    setAmount(''); setTitle(''); setDescription(''); setTags([]);
    field.current?.focus();
  }}>
    <h2><Zap size={18}/>Quick entry</h2>
    <div className="choice-row" role="group" aria-label="Transaction category">
      {options.map(option => <button key={option.key} type="button" aria-pressed={option.key === selected.key}
        onClick={()=>{choose(option.key); setTags([]); field.current?.focus();}}>
        <i style={{background:option.color}}/>{option.label}
      </button>)}
    </div>
    <div className="quick-fields">
      <input id="quick-amount" ref={field} inputMode={unit === 1 ? "numeric" : "decimal"} type="number" aria-label="Amount" min={unit} step={unit} required placeholder={currencyCode+' amount'} value={amount} onChange={e=>setAmount(e.target.value)}/>
      <input aria-label="Merchant or title" placeholder="Title (optional)" value={title} onChange={e=>setTitle(e.target.value)}/>
      <input aria-label="Description" placeholder="Optional note" value={description} onChange={e=>setDescription(e.target.value)}/>
      <input aria-label="Date" type="date" required value={date} onChange={e=>setDate(e.target.value)}/>
      <button className="action" disabled={!valid}><Plus size={16}/> Add {selected.type}</button>
    </div>
    <output className="entry-preview" aria-live="polite">
      {valid ? <>
        <strong>Balance after entry {formatCurrency(summary.totalBalance + delta)}</strong>
        {delta === 0 ? 'Savings stay in your balance.' : days > 0 && summary.totalBalance > 0 && summary.totalBalance + delta >= 0
          ? (days < 0.1 ? 'Under 0.1' : 'About ' + days.toFixed(1)) + ' days ' + (delta > 0 ? 'gained' : 'used') + ' at your current spending pace.'
          : delta > 0 ? 'Money in' : 'Money out'}
      </> : amount ? (unit === 1 ? 'Use a positive whole amount.' : 'Use a positive amount with up to two decimals.')
        : 'Choose a category, enter an amount and press Enter. Only the amount is required.'}
    </output>
    {(previous > 0 || !!selected.tags?.length) && <div className="choice-row">
      {previous > 0 && <button type="button" onClick={()=>{setAmount(String(previous));field.current?.focus();}}>
        <Repeat2 size={15}/>Reuse {formatCurrency(previous)}
      </button>}
      {selected.tags?.map(tag=>{
        const name=tag.toLowerCase().replace(/^#/,'').trim();
        const active=tags.includes(name);
        return <button key={tag} type="button" aria-pressed={active}
          onClick={()=>setTags(active ? tags.filter(t=>t!==name) : [...tags,name])}>
          {active && <Check size={13}/>}#{name}
        </button>;
      })}
    </div>}
  </form>;
}
