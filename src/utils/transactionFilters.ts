import type { Transaction } from '../types/finance';

export function dateRows(rows:Transaction[],month:string,from:string,to:string,oldest=false) {
  return rows.filter(t=>(!month || t.date.slice(0,7)===month) && (!from || t.date>=from) && (!to || t.date<=to))
    .sort((a,b)=>oldest?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
}

export function withoutMonth(rows:Transaction[], month:string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return rows;
  return rows.filter(t=>t.date.slice(0,7)!==month);
}

export function flowRows(rows:Transaction[],period:{startDate:string;endDate:string},category?:string,direction?:string) {
  return dateRows(rows,'',period.startDate,period.endDate).filter(t=>
    Number.isFinite(t.amount) && t.amount!==0 &&
    (t.type==='income' || (t.type==='expense' && t.category!=='Savings')) &&
    (!category || (t.category===category && (!direction || t.type===direction))));
}
