import { useRef, useState } from 'react';
import { Check, Plus, Repeat2, Zap } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { getScopedKey, useAccounts } from '../context/AccountContext';
import type { CategoryConfig, Transaction } from '../types/finance';

interface Props {
  onAddTransaction: (tx: Omit<Transaction,'id'>) => void;
  categoryConfigs: Record<string,CategoryConfig>;
}

function today() {
  const now = new Date();
  return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}

export function QuickEntryBar({onAddTransaction,categoryConfigs}: Props) {
  const {currencyCode,formatCurrency} = useCurrency();
  const key = getScopedKey('quicklog_amounts',useAccounts().activeAccount.id);
  const [remembered, remember] = useState<Record<string,string>>(() => {
    try { return JSON.parse(localStorage.getItem(key) || '{}') ?? {}; }
    catch { return {}; }
  });
  const [category, choose] = useState('General');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today);
  const [tags, setTags] = useState<string[]>([]);
  const field = useRef<HTMLInputElement>(null);
  const options = Object.values(categoryConfigs);
  const selected = categoryConfigs[category] ?? options[0];
  const previous = Number(remembered[selected.key]);
  const unit = currencyCode === 'JPY' ? 1 : 0.01;

  return <form className="quick-entry tour-quick-entry" onSubmit={event => {
    event.preventDefault();
    if (!Number.isFinite(Number(amount)) || Number(amount)<=0) return;
    onAddTransaction({date, title:title.trim() || selected.label, amount:Number(amount),
      description:description.trim() || undefined, category:selected.key, type:selected.type,
      tags:tags.length ? tags : undefined, source:'Quick entry'});
    const next = {...remembered,[selected.key]:amount};
    remember(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch { /* Optional shortcut */ }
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
      <input ref={field} type="number" aria-label="Amount" min={unit} step={unit} required placeholder={currencyCode+' amount'} value={amount} onChange={e=>setAmount(e.target.value)}/>
      <input aria-label="Merchant or title" placeholder="Merchant or title" value={title} onChange={e=>setTitle(e.target.value)}/>
      <input aria-label="Description" placeholder="Optional note" value={description} onChange={e=>setDescription(e.target.value)}/>
      <input aria-label="Date" type="date" required value={date} onChange={e=>setDate(e.target.value)}/>
      <button className="action"><Plus size={16}/> Add {selected.type}</button>
    </div>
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
