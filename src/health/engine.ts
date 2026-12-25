import type { Loan, Transaction } from '../types/finance';
import { change, matchTopic, type Prices, type Topic } from './prices.ts';

export interface Profile {
  country: string;
  income: string;
  household: string;
  goal: string;
  months: number;
}
export interface Ledger {
  id: string;
  name: string;
  currency: string;
  rows: Transaction[];
  opening: number;
  loans: Loan[];
  labels: Record<string, string>;
}
export type Role = 'Needs' | 'Choices' | 'Loans' | 'Transfers';
export interface Group { id: string; title: string; role: Role; topic: Topic | ''; amount: number }
export interface Entry {
  id: string; accountId: string; account: string; title: string; date: string; amount: number;
  kind: 'income' | 'expense' | 'savings'; group: string; loan: number; possibleTransfer: boolean;
}
export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}
export function monthName(value: string) {
  return new Date(value + '-01T00:00:00Z').toLocaleDateString('en-GB', {month:'short', year:'numeric', timeZone:'UTC'});
}
export function round(value: number, currency: string) {
  const scale = currency === 'JPY' ? 1 : 100;
  return Math.round(value * scale) / scale;
}

// Work on copies. Corrections here can never change a ledger or its category rules.
export function prepare(ledgers: Ledger[], end: string, length: number) {
  if (length < 1 || !Number.isInteger(length) || length > 12) throw Error('Invalid report period.');
  if (!ledgers.length || ledgers.some(l => l.currency !== ledgers[0].currency)) throw Error('Select accounts in one currency.');
  const currency = ledgers[0].currency;
  const months = Array.from({length}, (_,i) => shiftMonth(end, 1 - length + i));
  const groups = new Map<string, Group>();
  const entries: Entry[] = [];
  let balance = 0;
  // Group candidate transfers by day and amount, even when a preset repeats many times.
  const pairs = new Map<string, Set<string>>();
  for (const ledger of ledgers) {
    balance += ledger.opening;
    for (const [index, row] of ledger.rows.entries()) {
      const period = row.date.slice(0,7);
      if (period > end) continue;
      const amount = round(Math.abs(row.amount), currency);
      if (!Number.isFinite(amount)) throw Error('Check the amounts in ' + ledger.name + '.');
      const kind = row.type === 'expense' && row.category === 'Savings' ? 'savings' : row.type;
      balance += kind === 'income' ? amount : kind === 'expense' ? -amount : 0;
      if (period < months[0] || !amount) continue;
      const label = ledger.labels[row.category] || row.category;
      const loan = kind !== 'expense' ? 0 : row.loanAllocations
        ? Math.min(amount, Object.values(row.loanAllocations).reduce((sum,n) => sum + Math.max(0, Number(n) || 0), 0))
        : ledger.loans.some(l => l.linkedTag && row.tags?.some(t => t.toLowerCase() === l.linkedTag.toLowerCase())) ? amount : 0;
      const title = row.title || label;
      const topic = matchTopic(title) ?? matchTopic((row.tags ?? []).join(' ')) ?? matchTopic(label);
      const group = topic || label;
      const id = JSON.stringify([ledger.id, index]);
      const entry: Entry = {id, accountId:ledger.id, account:ledger.name, title, date:row.date, amount, kind, group, loan,
        possibleTransfer:/\b(transfer|xfer)\b/i.test(title)};
      if (kind === 'expense' && amount > loan) {
        const role = /^(loan|mortgage|debt)(s| payments?)?$/i.test(group) ? 'Loans'
          : /^(dining|flights|entertainment|shopping|clothing|leisure)$/i.test(group) ? 'Choices' : 'Needs';
        const existing = groups.get(group) ?? {id:group, title:group, role, topic:topic ?? '', amount:0};
        existing.amount += amount - loan;
        groups.set(group,existing);
      }
      if (ledgers.length > 1) {
        const key = [amount, Date.parse(row.date)/86400000, kind==='income'].join('/');
        const accounts = pairs.get(key) ?? new Set<string>();
        accounts.add(ledger.id);
        pairs.set(key,accounts);
      }
      entries.push(entry);
    }
  }
  if (ledgers.length > 1) {
    for (const entry of entries) {
      const day = Date.parse(entry.date)/86400000;
      for (let offset=-3; offset<=3; offset++) {
        const accounts = pairs.get([entry.amount, day+offset, entry.kind!=='income'].join('/'));
        if (accounts && (accounts.size>1 || !accounts.has(entry.accountId))) {
          entry.possibleTransfer=true;
          break;
        }
      }
    }
  }
  return {currency, months, balance:round(balance,currency), entries, groups:[...groups.values()].sort((a,b) => b.amount-a.amount),
    accounts:ledgers.map(({id,name}) => ({id,name})), loanCount:ledgers.reduce((n,l) => n+l.loans.length,0)};
}
export type Review = ReturnType<typeof prepare>;
export interface Month { date: string; income: number; needs: number; choices: number; savings: number; loans: number }
export type Flow = Exclude<keyof Month, 'date'>;
export const flows: Flow[] = ['income','needs','loans','savings','choices'];
export const net = (m: Month) => m.income - m.needs - m.choices - m.loans;
export const free = (m: Month) => net(m) - m.savings;
export function summarize(review: Review, excluded: string[]) {
  const {months, currency, groups} = review;
  const skip = new Set(excluded);
  const rules = new Map(groups.map(g => [g.id,g]));
  const byTopic = new Map<Topic, number[]>();
  const spending = new Map<string, number[]>();
  const history: Month[] = months.map(date => ({date,income:0,needs:0,choices:0,savings:0,loans:0}));
  let count = 0;
  for (const entry of review.entries) {
    if (skip.has(entry.id)) continue;
    const i = months.indexOf(entry.date.slice(0,7));
    const month = history[i];
    if (entry.kind !== 'expense') {
      month[entry.kind] += entry.amount;
      count++;
      continue;
    }
    const group = rules.get(entry.group);
    const rest = entry.amount - entry.loan;
    month.loans += entry.loan;
    if (entry.loan || group?.role !== 'Transfers') count++;
    if (!group || group.role === 'Transfers' || !rest) continue;
    if (group.role === 'Loans') { month.loans += rest; continue; }
    month[group.role === 'Needs' ? 'needs' : 'choices'] += rest;
    const totals = spending.get(group.title) ?? months.map(() => 0);
    totals[i] += rest;
    spending.set(group.title,totals);
    if (group.topic) {
      const amounts = byTopic.get(group.topic) ?? months.map(() => 0);
      amounts[i] += rest;
      byTopic.set(group.topic, amounts);
    }
  }
  const average = {...history[0]};
  for (const flow of flows) {
    for (const month of history) month[flow] = round(month[flow],currency);
    average[flow] = round(history.reduce((sum,h) => sum + h[flow],0)/months.length,currency);
  }
  // A one-off purchase is not a recurring opportunity to save. Keep only the
  // totals needed to try limits on choices, without retaining individual entries.
  const choices = [...spending].flatMap(([name,totals])=>{
    const last = totals[totals.length-1];
    if (rules.get(name)?.role!=='Choices' || !last || totals.length<2 || !totals[totals.length-2]) return [];
    return [{name, last:round(last,currency), previous:round(totals[totals.length-2],currency)}];
  }).sort((a,b)=>b.last-a.last);
  return {history, average, count, byTopic, choices, categories:[...spending].map(([name,totals]) => ({
    name, amount:round(totals.reduce((sum,n) => sum+n,0) / months.length,currency),
    first:round(totals[0],currency), last:round(totals[months.length-1],currency)
  })).sort((a,b) => b.amount-a.amount)};
}

export function generate(review: Review, profile: Profile, excluded: string[], reserve: number, prices: Prices, committed = 0) {
  const {currency, balance, accounts, months} = review;
  if (!Number.isFinite(reserve) || reserve < 0 || reserve > Math.max(0,balance)) throw Error('Check your emergency savings.');
  if (!Number.isFinite(committed) || committed < 0 || round(committed+reserve,currency)>Math.max(0,balance)) {
    throw Error('Check the money set aside for other plans.');
  }
  const {history, average, count, categories, byTopic, choices} = summarize(review, excluded);
  if (!count) throw Error('No entries in this period.');
  const comparisons = [];
  for (const [topic, amounts] of byTopic) {
    const series = prices.monthly[topic];
    if (!series) continue;
    for (let i = months.length-1; i > 0; i--) {
      const cost = change(series[months[i-1]],series[months[i]]);
      const personal = change(amounts[i-1],amounts[i]);
      if (cost != null && personal != null && amounts[i] > 0) {
        comparisons.push({topic, from:months[i-1], to:months[i], cost, personal, before:round(amounts[i-1],currency), after:round(amounts[i],currency)});
        break;
      }
    }
  }
  const base = round(average.needs + average.loans,currency);
  const target = round(base * profile.months,currency);
  const gap = round(Math.max(0,target - reserve),currency);
  const remaining = round(free(average),currency);
  const lowest = Math.min(...history.map(h => h.income));
  const variable = profile.income !== 'Regular pay';
  const plannedIncome = profile.income === 'No income now' ? 0 : variable ? lowest : average.income;
  const available = round(Math.max(0,Math.min(balance-reserve-committed, remaining + plannedIncome - average.income)),currency);
  const missing = history.some(h => flows.every(k => !h[k]));
  const incompleteCosts = missing || !base || history.some(h => !h.needs && !h.loans) || (review.loanCount > 0 && !average.loans);
  const limited = incompleteCosts || history.length < 2;
  const consistent = history.length >= 2 && !missing;
  const ratio = (n:number,d:number) => d > 0 ? Math.min(1,Math.max(0,n/d)) : null;
  const axes = [
    incompleteCosts ? null : ratio(reserve,target),
    consistent ? ratio(lowest, Math.max(...history.map(h => h.income))) : null,
    missing || (review.loanCount && !average.loans) ? null : ratio(average.income - average.loans, average.income),
    consistent ? history.filter(h => round(net(h),currency) >= 0).length / months.length : null,
    limited ? null : ratio(available,average.income),
    consistent ? history.filter(h => h.savings > 0 && round(free(h),currency) >= 0).length / months.length : null,
  ];
  return {created: new Date().toISOString(), currency, accounts, profile, balance, reserve, committed, target, gap, base, remaining,
    plannedIncome, available:limited ? null : available, average, history, count, categories, choices, axes, missing,
    prices:{source:prices.source, period:prices.period, change:prices.change, comparisons:comparisons.sort((a,b) => b.after-a.after)}};
}
export type Report = ReturnType<typeof generate>;
