import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { getScopedKey, useAccounts } from '../context/AccountContext';
import { useCurrency } from '../context/CurrencyContext';
import type { FinanceSummary, Transaction } from '../types/finance';

export function WeeklyReview({rows,summary,open}: {rows:Transaction[];summary:FinanceSummary;open:()=>void}) {
  const key=getScopedKey('review_after',useAccounts().activeAccount.id);
  const {formatCurrency:money}=useCurrency();
  const [hidden,hide]=useState(()=>{
    try { return Number(localStorage.getItem(key))>Date.now(); } catch { return false; }
  });
  if(hidden || !summary.lastRecordedDate || !summary.hasMinimumDataForRunway) return null;
  const end=Date.parse(summary.lastRecordedDate);
  const cutoff=end-6*86400000;
  const net=rows.reduce((sum,row)=>{
    if(Date.parse(row.date)<cutoff || row.type==='savings' || row.category==='Savings') return sum;
    return sum+(row.type==='income' ? row.amount : -row.amount);
  },0);
  const days=Math.abs(net)*30.4167/summary.overallMonthlyBurn;
  return <section className="weekly">
    <CalendarCheck size={21}/>
    <div><strong>Week ending {summary.lastRecordedDate}</strong>
      <p>{money(net,true)} net activity · {days.toFixed(1)} days of spending at your average pace.</p>
    </div>
    <button onClick={open}>Review entries</button>
    <button onClick={()=>{
      hide(true);
      try { localStorage.setItem(key,String(Date.now()+7*86400000)); } catch { /* Session only */ }
    }}>Hide for a week</button>
  </section>;
}
