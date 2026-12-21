import type { Transaction } from '../types/finance';

const DAY = 86_400_000;
const dateString = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
const dayNumber = (date: string) => Date.parse(date) / DAY;
const sum = (rows: Transaction[]) => rows.reduce((total, row) => total + row.amount, 0);

export function spendingInsights(rows: Transaction[], asOf: string, days: number) {
  const end = dayNumber(asOf);
  const start = end - days + 1;
  const priorStart = start - days;
  const dated = rows.filter(row => Number.isFinite(dayNumber(row.date)) && row.date <= asOf);
  const expenses = dated.filter(row => row.type === 'expense' && row.category !== 'Savings' && row.amount > 0);
  const current = expenses.filter(row => dayNumber(row.date) >= start);
  const previous = expenses.filter(row => dayNumber(row.date) >= priorStart && dayNumber(row.date) < start);
  const covered = dated.some(row => dayNumber(row.date) <= priorStart);
  const totals = new Map<string, { current: number; previous: number }>();
  for (const [period, entries] of [['current', current], ['previous', previous]] as const) {
    for (const row of entries) {
      const values = totals.get(row.category) ?? { current: 0, previous: 0 };
      values[period] += row.amount;
      totals.set(row.category, values);
    }
  }
  const categories = [...totals].map(([key, values]) => ({ key, ...values }))
    .sort((a, b) => b.current - a.current || b.previous - a.previous);

  // Compare each purchase with earlier purchases in its category. A minimum of
  // three observations avoids treating a first purchase as an anomaly.
  const unusual = current.flatMap(row => {
    const history = expenses.filter(other => other.category === row.category &&
      other.date < row.date && dayNumber(row.date) - dayNumber(other.date) <= 90)
      .map(other => other.amount).sort((a, b) => a - b);
    if (history.length < 3) return [];
    const middle = Math.floor(history.length / 2);
    const median = history.length % 2 ? history[middle] : (history[middle - 1] + history[middle]) / 2;
    return row.amount >= median * 2 ? [{ row, median }] : [];
  }).sort((a, b) => b.row.amount - b.median - (a.row.amount - a.median));

  const groups = new Map<string, Transaction[]>();
  for (const row of expenses) {
    const title = row.title.trim().toLowerCase();
    if (!title) continue;
    const group = groups.get(title) ?? [];
    group.push(row);
    groups.set(title, group);
  }
  const repeating = [...groups.values()].flatMap(group => {
    const [last, prior, older] = group.sort((a, b) => b.date.localeCompare(a.date));
    if (!older || end - dayNumber(last.date) > 35) return [];
    const gaps = [dayNumber(last.date) - dayNumber(prior.date), dayNumber(prior.date) - dayNumber(older.date)];
    if (!gaps.every(gap => gap >= 26 && gap <= 35)) return [];
    const amounts = [last.amount, prior.amount, older.amount];
    if (Math.max(...amounts) > Math.min(...amounts) * 1.2) return [];
    return [{ row: last, confirmed: Boolean(last.isRecurring), count: 3 }];
  }).sort((a, b) => b.row.amount - a.row.amount);

  return { from: dateString(start), to: asOf, covered, current: sum(current), previous: sum(previous),
    categories, unusual, repeating };
}
