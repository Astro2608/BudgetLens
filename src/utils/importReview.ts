import type { CategoryConfig, Transaction } from '../types/finance';

const merchant = (row: Transaction) => row.title.trim().replace(/\s+/g,' ').toLowerCase();
const identity = (row: Transaction) =>
  JSON.stringify([row.date, merchant(row), row.type, Number(row.amount), row.bankSection || '']);

export function reviewBatch(rows: Transaction[], ledger: Transaction[], configs: Record<string, CategoryConfig>, corrections: ReadonlySet<string> = new Set()) {
  const known = new Set(ledger.map(identity));
  const history = new Map<string, Set<string>>();
  for (const row of ledger) {
    if (row.type !== 'expense' || row.category === 'General' || !merchant(row)) continue;
    const key = merchant(row);
    const categories = history.get(key) ?? new Set<string>();
    categories.add(row.category);
    history.set(key, categories);
  }
  // Explicit corrections are local to this draft until the import is accepted.
  const corrected = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!corrections.has(row.id) || row.type !== 'expense' || !merchant(row)) continue;
    const key = merchant(row);
    const categories = corrected.get(key) ?? new Set<string>();
    categories.add(row.category);
    corrected.set(key, categories);
  }
  const duplicates = new Set<string>();
  const suggestions = new Map<string,string>();
  const flagged = new Set<string>();
  for (const row of rows) {
    const key = identity(row);
    if (known.has(key)) duplicates.add(row.id);
    known.add(key);
    const options = corrected.get(merchant(row)) ?? history.get(merchant(row));
    if (row.type === 'expense' && row.category === 'General' && options?.size === 1) {
      const [category] = options;
      if (category !== 'General' && configs[category]?.type === 'expense') suggestions.set(row.id, category);
    }
    if (row.balanceMismatch || duplicates.has(row.id) || !configs[row.category] || row.category === 'General')
      flagged.add(row.id);
  }
  return { duplicates, suggestions, flagged };
}

export function isStatementTable(text: string) {
  const header = text.trim().split(/\r?\n/, 1)[0];
  return /[,;\t]/.test(header) && /\bdate\b/i.test(header) &&
    /\b(amount|debit|credit|withdrawal|deposit|inflow|outflow)\b/i.test(header);
}
