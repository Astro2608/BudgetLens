import type { CategoryConfig, Transaction } from '../types/finance';

const merchant = (row: Transaction) => row.title.trim().replace(/\s+/g,' ').toLowerCase();
const identity = (row: Transaction) => JSON.stringify([row.date, merchant(row), row.type, Number(row.amount)]);

export function reviewBatch(rows: Transaction[], ledger: Transaction[], configs: Record<string, CategoryConfig>) {
  const known = new Set(ledger.map(identity));
  const history = new Map<string, Set<string>>();
  for (const row of ledger) {
    if (row.type !== 'expense' || row.category === 'General' || !merchant(row)) continue;
    const key = merchant(row);
    const categories = history.get(key) ?? new Set<string>();
    categories.add(row.category);
    history.set(key, categories);
  }
  const duplicates = new Set<string>();
  const suggestions = new Map<string,string>();
  const flagged = new Set<string>();
  for (const row of rows) {
    const key = identity(row);
    if (known.has(key)) duplicates.add(row.id);
    known.add(key);
    const options = history.get(merchant(row));
    if (row.type === 'expense' && row.category === 'General' && options?.size === 1) {
      const [category] = options;
      if (configs[category]?.type === 'expense') suggestions.set(row.id, category);
    }
    if (row.balanceMismatch || duplicates.has(row.id) || !configs[row.category] || row.category === 'General')
      flagged.add(row.id);
  }
  return { duplicates, suggestions, flagged };
}
