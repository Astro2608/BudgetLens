export type TransactionType = 'income' | 'expense' | 'savings';

export type CategoryKey = string;

export interface CategoryConfig {
  key: CategoryKey;
  label: string;
  color: string;
  icon: string;
  type: TransactionType;
  keywords: string[];
  tags?: string[];
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  description?: string;
  amount: number;
  type: TransactionType;
  category: CategoryKey;
  isRecurring?: boolean;
  note?: string;
  source?: string;
  tags?: string[];
  loanAllocations?: Record<string, number>; // loanId -> allocated amount
  runningBalance?: number;
  balanceMismatch?: boolean;
  expectedBalance?: number;
  /** Origin bank statement section label (e.g. "Main Account", "Emergency Funds") */
  bankSection?: string;
  /** Role of the origin bank section for durable split/merge tracking */
  bankSectionRole?: 'main' | 'vault';
  /** True when this row is part of an internal transfer between bank sections/vaults */
  isInternalTransfer?: boolean;
  /** Direction within its own bank section/vault (prevents sign inversion in Vault views) */
  vaultDirection?: 'in' | 'out';
  /** Shared ID linking the two mirror legs of an internal bank transfer */
  transferPairId?: string;
}

export interface DetectedBankSection {
  name: string;
  role: 'main' | 'vault';
  slug: string;
  transactionCount: number;
  externalCount: number;
  internalTransferCount: number;
  openingBalance?: number;
  closingBalance?: number;
}

export interface CategoryRunway {
  category: CategoryKey;
  label: string;
  color: string;
  icon: string;
  monthlyBurn: number;
  remainingMonths: number;
  percentageOfSpend: number;
}

export interface FinanceSummary {
  initialBalance: number;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  totalBalance: number;
  overallMonthlyBurn: number;
  overallRunwayMonths: number;
  averageWeeklySpend: number;
  categoryRunways: CategoryRunway[];
  hasMinimumDataForRunway: boolean;
  daysRecorded: number;
  lastRecordedDate: string | null;
}

export type TimeframeFilter = '1M' | '3M' | '1Y' | 'ALL';
export type ViewTab = 'Day' | 'Week' | 'Month';

export interface CategoryAmount {
  category: CategoryKey;
  amount: number;
  color: string;
}

export interface ChartBucket {
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  totalInflow: number;
  totalOutflow: number;
  inflowCategories: CategoryAmount[];
  outflowCategories: CategoryAmount[];
}

export interface Loan {
  id: string;
  name: string;             // e.g. "Student Loan"
  initialPrincipal: number; // e.g. 50000
  interestRate: number;     // Annual % (e.g. 4.5)
  startDate: string;        // YYYY-MM-DD
  termMonths: number;       // e.g. 60 months
  linkedTag: string;        // e.g. "edu-loan" (matches transaction tags)
  fixedMonthlyPayment?: number; 
  isReverseEstimated?: boolean; // Reverse estimated from monthly payment
}

// ============================================================
// Account History & Lifecycle Event Types
// ============================================================

export type AccountHistoryEventType = 'loan_cleared';

export interface ClearedLoanSnapshot {
  loanId: string;
  loanName: string;
  linkedTag: string;
  initialPrincipal: number;
  interestRate: number;
  termMonths: number;
  startDate: string;
  clearedDate: string;             // YYYY-MM-DD
  clearedAt: string;               // ISO 8601
  clearanceType: 'early' | 'scheduled';
  totalPaidRecorded: number;
  principalPaidRecorded: number;
  interestPaidRecorded: number;
  remainingBalanceAtClear: number;
  monthsElapsed: number;
  monthsSaved: number;
  isReverseEstimated?: boolean;
  note?: string;
}

export interface AccountHistoryEntry {
  id: string;
  accountId: string;
  type: AccountHistoryEventType;
  title: string;
  subtitle?: string;
  amount: number;
  occurredAt: string;              // ISO 8601
  effectiveDate: string;           // YYYY-MM-DD
  loanSnapshot?: ClearedLoanSnapshot;
}
