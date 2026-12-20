import type { Transaction } from '../types/finance';

export function incomeGap(balance: number, monthly: number, days: number, payment: number) {
  const daily = monthly / 30.4167;
  const before = balance - daily * days;
  return { before, after: before + payment, shortfall: Math.max(0, -before) };
}

// Use only repeated, explicitly flagged expenses. Skip old or irregular series.
export function nextBills(rows: Transaction[], asOf: string) {
  const groups = new Map<string, Transaction[]>();
  for (const row of rows) {
    if (row.type !== 'expense' || row.category === 'Savings' || !row.isRecurring || row.date > asOf) continue;
    const key = row.title.trim().toLowerCase();
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key,group);
  }
  const bills = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const [last, prior] = group.sort((a,b) => b.date.localeCompare(a.date));
    const gap = (Date.parse(last.date)-Date.parse(prior.date))/86400000;
    if (!(gap >= 26 && gap <= 35)) continue;
    const date = new Date(last.date);
    const end = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+2,0));
    const expected = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,
      Math.min(end.getUTCDate(),Math.max(date.getUTCDate(),new Date(prior.date).getUTCDate()))));
    const days = (expected.getTime()-Date.parse(asOf))/86400000;
    if (days >= 0 && days <= 31) bills.push({date:expected.toISOString().slice(0,10),title:last.title,amount:last.amount});
  }
  return bills.sort((a,b) => a.date.localeCompare(b.date));
}

export const spendingPaces = [
  { name: 'Spend 15% less', factor: 0.85 },
  { name: 'Current pace', factor: 1 },
  { name: 'Spend 25% more', factor: 1.25 },
];

// Compare whole currency units (cents for most accounts). Round reserve up.
export function purchaseImpact(balance: number, monthly: number, price: number, months: number, scale: number) {
  const cash = Math.round(balance * scale);
  const cost = Math.round(price * scale);
  const remaining = (cash - cost) / scale;
  if (!(monthly > 0)) return { remaining, projection: null };
  const target = Math.ceil(Number((monthly * months * scale).toFixed(8)));
  const before = Math.max(0, cash / scale) / monthly;
  const after = Math.max(0, remaining) / monthly;
  return { remaining, projection: {
    before, after, daysLost: Math.round((before - after) * 30.4167),
    limit: Math.max(0, cash - target) / scale,
    margin: (cash - cost - target) / scale,
  }};
}
