import { ArrowUpRight, ArrowDownLeft, ArrowRight, PiggyBank } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import type { CategoryConfig, Transaction } from '../types/finance';

interface Props {
  rows: Transaction[];
  categories: Record<string, CategoryConfig>;
  edit: (row: Transaction) => void;
  navigate: (section: string) => void;
  add: () => void;
  upload: () => void;
}

export function Highlights({ rows, categories, edit, add, upload, navigate }: Props) {
  const { formatCurrency: money } = useCurrency();
  const latest = [...rows].sort((a,b) => b.date.localeCompare(a.date)).slice(0,4);
  const totals = new Map<string,number>();
  for (const row of rows) {
    if (row.type === 'expense' && row.category !== 'Savings')
      totals.set(row.category,(totals.get(row.category) ?? 0)+Math.abs(row.amount));
  }
  const ranked = [...totals].sort((a,b) => b[1]-a[1]);
  const total = ranked.reduce((n,entry) => n+entry[1],0);
  return <div className="highlights">
    <section>
      <header><h2>Recent activity</h2><a href="#ledger" onClick={e => { e.preventDefault(); navigate('ledger'); }}>View ledger <ArrowRight size={15}/></a></header>
      {latest.map(row => {
        const income = row.type === 'income';
        const saving = row.type === 'savings' || row.category === 'Savings';
        const Icon = income ? ArrowDownLeft : saving ? PiggyBank : ArrowUpRight;
        return <button className="activity" key={row.id} onClick={() => edit(row)} title="Edit transaction">
          <Icon className={income ? 'positive' : saving ? 'reserve' : 'negative'}/>
          <span>{row.title}<small>{categories[row.category]?.label ?? row.category} · {new Date(row.date+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</small></span>
          <b>{income ? '+' : saving ? '' : '−'}{money(row.amount)}</b>
        </button>;
      })}
      {!latest.length && <div className="empty-panel"><p>Add a transaction or paste several entries at once.</p><button onClick={add}>Add your first transaction</button></div>}
    </section>
    <section>
      <header><h2>Top expenses</h2><a href="#breakdown" onClick={e => { e.preventDefault(); navigate('breakdown'); }}>Breakdown <ArrowRight size={15}/></a></header>
      {total > 0 ? <>
        <p>Share of all recorded spending</p>
        {ranked.slice(0,4).map(([key,value]) => <div className="rank" key={key}>
          <span>{categories[key]?.label ?? key}</span><small>{Math.round(value/total*100)}%</small><b>{money(value)}</b>
          <div><i style={{width: value/total*100+'%', background:categories[key]?.color}}/></div>
        </div>)}
      </> : <div className="empty-panel"><p>See which categories account for most of your spending.</p><button onClick={upload}>Import activity</button></div>}
    </section>
  </div>;
}
