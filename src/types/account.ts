/**
 * src/types/account.ts
 *
 * Types and presets for Multi-Account (Vault) support in BudgetLens.
 * Each account operates as an independent, isolated ledger with its own
 * transactions, starting balance, category configurations, loans, and currency.
 *
 * Also contains Sub-Account (Personal Savings Vault) types — isolated views
 * tethered to a parent account, filtering transactions by category/tag linkage.
 */

export interface AccountVault {
  id: string;               // Unique id, e.g. "vault-default" or "vault-1729500000"
  name: string;             // User customizable name, e.g. "Primary Account", "Freelance"
  description?: string;      // Optional brief note, e.g. "DBS Multiplier / Daily Spend"
  currency: string;         // Currency code e.g. "SGD", "USD", "EUR", "INR"
  icon: string;             // Material Symbol name e.g. "account_balance"
  color: string;            // Accent color hex e.g. "#10b981"
  createdAt: string;        // ISO 8601 date string
  isDefault?: boolean;      // System default account flag
}

export interface CreateAccountInput {
  name: string;
  description?: string;
  currency: string;
  icon?: string;
  color?: string;
  initialBalance?: number;
}

export interface UpdateAccountInput {
  name?: string;
  description?: string;
  currency?: string;
  icon?: string;
  color?: string;
}

export const PRESET_VAULT_COLORS = [
  { label: 'Emerald Green', hex: '#10b981' },
  { label: 'Teal Cyan', hex: '#0d9488' },
  { label: 'Sky Blue', hex: '#0284c7' },
  { label: 'Indigo', hex: '#6366f1' },
  { label: 'Purple Lavender', hex: '#8b5cf6' },
  { label: 'Amber Orange', hex: '#f59e0b' },
  { label: 'Rose Red', hex: '#ef4444' },
  { label: 'Pink Crimson', hex: '#ec4899' },
  { label: 'Slate Gray', hex: '#64748b' },
];

export const PRESET_VAULT_ICONS = [
  { name: 'account_balance', label: 'Bank' },
  { name: 'wallet', label: 'Wallet' },
  { name: 'credit_card', label: 'Card' },
  { name: 'payments', label: 'Cashflow' },
  { name: 'savings', label: 'Savings' },
  { name: 'storefront', label: 'Business' },
  { name: 'work', label: 'Freelance' },
  { name: 'home', label: 'Household' },
  { name: 'travel_explore', label: 'Travel' },
  { name: 'trending_up', label: 'Investments' },
];

export const DEFAULT_VAULT_ID = 'vault-default';

export const DEFAULT_PRIMARY_VAULT: AccountVault = {
  id: DEFAULT_VAULT_ID,
  name: 'Primary Account',
  description: 'Default main ledger',
  currency: 'SGD',
  icon: 'account_balance',
  color: '#10b981',
  createdAt: new Date().toISOString(),
  isDefault: true,
};

// ============================================================
// Sub-Account (Personal Savings Vault) Types
// ============================================================

/**
 * Defines the optional linkage rule for a sub-account.
 * Transactions matching these rules are automatically surfaced inside the vault.
 */
export interface SubAccountLinkRule {
  /** Match transactions whose category matches this key (e.g. "Savings", "Bills") */
  linkedCategory?: string;
  /** Match transactions whose tags array includes any of these strings */
  linkedTags?: string[];
  /** 'any' — match if category OR any tag matches; 'all' — requires all tags to match */
  matchType: 'any' | 'all';
}

/**
 * A Sub-Account is a focused, single-purpose savings vault tethered to a parent account.
 * It does not hold its own separate ledger — it surfaces filtered transactions from the parent.
 */
export interface SubAccountVault {
  id: string;                    // e.g. "subvault-1729500000000"
  parentAccountId: string;       // Parent AccountVault.id this belongs to
  name: string;                  // e.g. "Emergency Fund", "Japan Trip 2026"
  description?: string;          // e.g. "6 months of living expenses"
  icon: string;                  // Material Symbol name e.g. "savings", "flight_takeoff"
  color: string;                 // Hex accent color
  targetAmount?: number;         // Optional goal amount e.g. 10000
  targetDate?: string;           // Optional goal deadline YYYY-MM-DD
  initialBalance?: number;       // Optional seed / starting balance
  linkRule: SubAccountLinkRule;  // How to auto-pull transactions into this vault
  createdAt: string;             // ISO 8601
}

export interface CreateSubAccountInput {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  targetAmount?: number;
  targetDate?: string;
  initialBalance?: number;
  linkRule?: Partial<SubAccountLinkRule>;
}

export interface UpdateSubAccountInput {
  name?: string;
  description?: string;
  icon?: string;
  color?: string;
  targetAmount?: number;
  targetDate?: string;
  initialBalance?: number;
  linkRule?: Partial<SubAccountLinkRule>;
}

export const PRESET_SUBVAULT_ICONS = [
  { name: 'savings',           label: 'Savings' },
  { name: 'shield_with_heart', label: 'Emergency' },
  { name: 'flight_takeoff',    label: 'Travel' },
  { name: 'home',              label: 'Housing' },
  { name: 'school',            label: 'Education' },
  { name: 'health_and_beauty', label: 'Health' },
  { name: 'directions_car',    label: 'Vehicle' },
  { name: 'diamond',           label: 'Luxury' },
  { name: 'storefront',        label: 'Business' },
  { name: 'child_care',        label: 'Family' },
  { name: 'sports_esports',    label: 'Fun' },
  { name: 'volunteer_activism', label: 'Giving' },
];
