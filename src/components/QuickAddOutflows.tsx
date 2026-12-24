import { useState } from 'react';
import { Bolt, Plus } from 'lucide-react';
import type { CategoryConfig, Transaction } from '../types/finance';
import { useCurrency } from '../context/CurrencyContext';
import { useAccounts, getScopedKey } from '../context/AccountContext';
import { validAmount } from '../utils/entryAmount';
import './quickLog.css';

interface Props {
  onQuickAdd: (tx: Omit<Transaction, 'id'>) => void;
  categoryConfigs: Record<string, CategoryConfig>;
}

function readAmounts(key: string): Record<string,string> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    return Object.fromEntries(Object.entries(saved).filter((pair): pair is [string,string] => typeof pair[1] === 'string'));
  } catch { return {}; }
}

export function QuickAddOutflows({onQuickAdd, categoryConfigs}: Props) {
  const { activeAccount } = useAccounts();
  const storageKey = getScopedKey('quicklog_amounts', activeAccount.id);
  const { currencyCode, formatCurrency } = useCurrency();
  const [amounts, setAmounts] = useState(() => readAmounts(storageKey));
  const [tags, setTags] = useState<Record<string,string[]>>({});
  const [temporary, setTemporary] = useState(false);
  const whole = currencyCode === 'JPY';

  function update(key: string, value: string) {
    const next = {...amounts, [key]: value};
    setAmounts(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTemporary(false);
    } catch { setTemporary(true); }
  }

  return <section className="quick-entry daily-log" aria-label="Quick Log">
    <header>
      <h2><Bolt size={18}/>Quick Log</h2>
      <p>Set each amount once. Pick a tag if needed, then log for today.</p>
    </header>
    {temporary && <p role="alert">Could not remember these amounts. They will clear when you leave this page.</p>}
    <div className="daily-presets">
      {Object.values(categoryConfigs).map(cat => {
        const key = cat.key;
        const amount = Number(amounts[key]);
        const ready = validAmount(amount, currencyCode);
        const options = [...new Set(cat.tags?.map(tag => tag.trim().replace(/^#/,'').toLowerCase()).filter(Boolean))];
        const selected = options.filter(tag => tags[key]?.includes(tag));
        return <form key={key} onSubmit={event => {
          event.preventDefault();
          if (!ready) return;
          const now = new Date();
          const date = new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
          onQuickAdd({title:cat.label, category:key, type:cat.type, amount, date,
            tags:selected.length ? selected : undefined, source:'Quick Log'});
          setTags({...tags,[key]:[]});
        }}>
          <h3><i style={{backgroundColor:cat.color}}/>{cat.label}</h3>
          <label>{currencyCode}
            <input type="number" inputMode={whole ? 'numeric' : 'decimal'} min={whole ? 1 : .01}
              step={whole ? 1 : .01} placeholder={whole ? '0' : '0.00'} aria-label={cat.label + ' preset in ' + currencyCode}
              value={amounts[key] ?? ''} onChange={event => update(key,event.target.value)}/>
          </label>
          <div className="daily-tags">
            {options.map(tag => {
              const checked = selected.includes(tag);
              return <button type="button" key={tag} aria-pressed={checked}
                onClick={() => setTags({...tags,[key]: checked ? selected.filter(t => t !== tag) : [...selected,tag]})}>
                #{tag}
              </button>;
            })}
          </div>
          <button className="action" disabled={!ready}
            aria-label={'Log ' + cat.label + (ready ? ' ' + formatCurrency(amount) : '') + ' today'}>
            <Plus size={15}/> Log {cat.type}
          </button>
        </form>;
      })}
    </div>
  </section>;
}
