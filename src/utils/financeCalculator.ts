import type { Transaction, FinanceSummary, CategoryRunway, CategoryKey, TimeframeFilter, ChartBucket, CategoryConfig } from '../types/finance';
import { DEFAULT_CATEGORY_CONFIGS, getCategoryConfig } from '../config/categoryConfig.ts';

export function ledgerTotals(transactions: Transaction[], initialBalance: number) {
  // 1. Calculate Incomes, Expenses, and Savings
  let totalIncome = 0;
  let totalExpenses = 0;
  let totalSavings = 0;

  transactions.forEach((tx) => {
    const amt = Math.abs(Number(tx.amount)) || 0;
    // Internal transfers between a bank's Main Account and its own Vault/Pot must never
    // inflate Income/Expenses or double-count across mirrored statement legs.
    if (tx.isInternalTransfer) {
      if (tx.bankSectionRole === 'vault') {
        totalSavings += tx.vaultDirection === 'out' ? -amt : amt;
      }
      return;
    }
    if (tx.type === 'income') {
      totalIncome += amt;
    } else if (tx.type === 'savings') {
      totalSavings += amt;
    } else {
      // type === 'expense'
      // CRITICAL MATH RULE: 'Savings' category or type is NOT added to totalExpenses
      if (tx.category !== 'Savings') {
        totalExpenses += amt;
      } else {
        totalSavings += amt;
      }
    }
  });

  // CRITICAL MATH RULE: totalBalance = initialBalance + totalIncome - totalExpenses (Savings is retained)
  const totalBalance = initialBalance + totalIncome - totalExpenses;

  return { totalIncome, totalExpenses, totalSavings, totalBalance };
}

export function calculateFinanceSummary(
  transactions: Transaction[],
  initialBalance: number = 0,
  configs: Record<CategoryKey, CategoryConfig> = DEFAULT_CATEGORY_CONFIGS
): FinanceSummary {
  const { totalIncome, totalExpenses, totalSavings, totalBalance } = ledgerTotals(transactions, initialBalance);

  // 2. Compute date range for burn-rate calculation
  const expenseTransactions = transactions.filter(
    (tx) => tx.type === 'expense' && tx.category !== 'Savings'
  );

  let lastRecordedDate: string | null = null;
  let daysRecorded = 0;
  let hasMinimumDataForRunway = false;
  let monthsSpan = 1;

  if (transactions.length > 0) {
    const timestamps = transactions.map((tx) => new Date(tx.date).getTime());
    const minTime = Math.min(...timestamps);
    const maxTime = Math.max(...timestamps);
    if (Number.isFinite(maxTime)) lastRecordedDate = new Date(maxTime).toISOString().slice(0, 10);
    const spanDays = Math.round((maxTime - minTime) / (1000 * 60 * 60 * 24)) + 1;
    daysRecorded = spanDays;
    hasMinimumDataForRunway = spanDays >= 30;
    monthsSpan = Math.max(1, spanDays / 30.4167);
  }

  // 3. Category Runways & Burn Rates (dynamically derived from expense categories)
  const expenseCategories: CategoryKey[] = Object.keys(configs).filter(
    (k) => configs[k]?.type === 'expense'
  );
  
  const categoryRunways: CategoryRunway[] = expenseCategories.map((catKey) => {
    const catConfig = getCategoryConfig(catKey, configs);
    const catTxs = expenseTransactions.filter((tx) => tx.category === catKey);
    const catTotal = catTxs.reduce((sum, tx) => sum + (Math.abs(Number(tx.amount)) || 0), 0);

    const monthlyBurn = monthsSpan > 0 ? catTotal / monthsSpan : 0;
    const remainingMonths = monthlyBurn > 0 && totalBalance > 0 ? totalBalance / monthlyBurn : 0;
    const percentageOfSpend = totalExpenses > 0 ? (catTotal / totalExpenses) * 100 : 0;

    return {
      category: catKey,
      label: catConfig.label,
      color: catConfig.color,
      icon: catConfig.icon,
      monthlyBurn,
      remainingMonths: Number(remainingMonths.toFixed(1)),
      percentageOfSpend: Math.round(percentageOfSpend)
    };
  });

  // Total monthly expense burn
  const overallMonthlyBurn = totalExpenses / monthsSpan;
  hasMinimumDataForRunway = hasMinimumDataForRunway && overallMonthlyBurn > 0;
  const overallRunwayMonths = hasMinimumDataForRunway && totalBalance > 0
    ? Number((totalBalance / overallMonthlyBurn).toFixed(1))
    : 0;

  const averageWeeklySpend = overallMonthlyBurn / 4.345;

  return {
    initialBalance,
    totalIncome,
    totalExpenses,
    totalSavings,
    totalBalance,
    overallMonthlyBurn,
    overallRunwayMonths,
    averageWeeklySpend,
    categoryRunways,
    hasMinimumDataForRunway,
    daysRecorded,
    lastRecordedDate
  };
}

import { formatCurrency as formatCurrencyUtil, DEFAULT_CURRENCY_CODE } from '../config/currencyConfig.ts';

export function formatSGD(amount: number, forceSign: boolean = false, currencyCode: string = DEFAULT_CURRENCY_CODE): string {
  return formatCurrencyUtil(amount, currencyCode, forceSign);
}

export function generateChartBuckets(
  transactions: Transaction[],
  timeframe: TimeframeFilter,
  configs: Record<CategoryKey, CategoryConfig> = DEFAULT_CATEGORY_CONFIGS
): ChartBucket[] {
  if (!transactions.length) return [];
  // Use UTC for calendar arithmetic only. Ledger dates are civil dates without a time zone.
  const day = 86400000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const last = transactions.reduce((end, row) => row.date > end ? row.date : end, '');
  const anchor = Date.parse(last);
  if (!Number.isFinite(anchor)) return [];
  const buckets: ChartBucket[] = [];
  const add = (start: number, end: number, label: string) => {
    buckets.push({
      label, startDate: iso(start), endDate: iso(Math.min(anchor, end)),
      totalInflow: 0, totalOutflow: 0, inflowCategories: [], outflowCategories: [],
    });
  };
  const month = new Intl.DateTimeFormat('en', {month: 'short', timeZone: 'UTC'});
  if (timeframe === 'ALL') {
    // Only draw years with records. Never truncate the totals on long histories.
    const years = [...new Set(transactions.map(row => row.date.slice(0, 4)))].sort();
    for (const year of years) {
      add(Date.parse(year + '-01-01'), Date.parse(year + '-12-31'), year);
    }
  } else if (timeframe === '1Y') {
    const date = new Date(anchor);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - 11);
    for (let i = 0; i < 12; i++) {
      const start = date.getTime();
      date.setUTCMonth(date.getUTCMonth() + 1);
      add(start, date.getTime() - day, month.format(start));
    }
  } else {
    const width = timeframe === '1M' ? 1 : 7;
    for (let i = width === 1 ? 30 : 13; i > 0; i--) {
      const start = anchor - (width * i - 1) * day;
      add(start, start + (width - 1) * day, month.format(start) + ' ' + new Date(start).getUTCDate());
    }
  }

  const byYear = new Map(buckets.map(bucket => [bucket.label, bucket]));
  for (const row of transactions) {
    if (row.isInternalTransfer) continue;
    const incoming = row.type === 'income';
    if (!incoming && (row.type !== 'expense' || row.category === 'Savings')) continue;
    const bucket = timeframe === 'ALL' ? byYear.get(row.date.slice(0, 4))
      : buckets.find(b => row.date >= b.startDate && row.date <= b.endDate);
    const amount = Math.abs(row.amount);
    if (!bucket || !amount || !Number.isFinite(amount)) continue;
    const entries = incoming ? bucket.inflowCategories : bucket.outflowCategories;
    if (incoming) bucket.totalInflow += amount;
    else bucket.totalOutflow += amount;
    const entry = entries.find(item => item.category === row.category);
    if (entry) entry.amount += amount;
    else entries.push({category: row.category, amount, color: getCategoryConfig(row.category, configs).color});
  }
  return buckets;
}
