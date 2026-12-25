import { clearAccountReports } from '../health/history';
import type { Transaction } from '../types/finance';
import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import {
  AccountVault,
  CreateAccountInput,
  UpdateAccountInput,
  DEFAULT_PRIMARY_VAULT,
  DEFAULT_VAULT_ID,
  SubAccountVault,
  CreateSubAccountInput,
  UpdateSubAccountInput,
} from '../types/account';
import { getAppData, saveAppData, saveBatch } from '../utils/fileSystem';

import { getScopedKey } from '../utils/accountLedger';
export { getScopedKey };

const STORAGE_KEY_VAULTS = 'budgetlens_vaults_list';
const STORAGE_KEY_ACTIVE_VAULT = 'budgetlens_active_vault_id';
const STORAGE_KEY_SUBVAULTS = 'budgetlens_subvaults';

// Legacy keys for migration
const LEGACY_STORAGE_KEY_CURRENCY = 'budgetlens_currency';

interface AccountContextType {
  accounts: AccountVault[];
  activeAccountId: string;
  activeAccount: AccountVault;
  isAccountDataLoaded: boolean;
  switchAccount: (id: string) => void;
  createAccount: (input: CreateAccountInput, ledger?: Transaction[]) => Promise<AccountVault>;
  updateAccount: (id: string, input: UpdateAccountInput) => Promise<void>;
  deleteAccount: (id: string) => Promise<boolean>;
  // Sub-account vault management
  subAccounts: SubAccountVault[];
  createSubAccount: (parentAccountId: string, input: CreateSubAccountInput) => Promise<SubAccountVault>;
  updateSubAccount: (id: string, input: UpdateSubAccountInput) => Promise<void>;
  deleteSubAccount: (id: string) => Promise<boolean>;
}

const AccountContext = createContext<AccountContextType | undefined>(undefined);

export const AccountProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [accounts, setAccounts] = useState<AccountVault[]>(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEY_VAULTS);
      if (cached) return JSON.parse(cached);
    } catch {}
    return [DEFAULT_PRIMARY_VAULT];
  });

  const [activeAccountId, setActiveAccountId] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_ACTIVE_VAULT) || DEFAULT_VAULT_ID;
  });

  const [isAccountDataLoaded, setIsAccountDataLoaded] = useState(false);

  // Sub-accounts persisted globally across all accounts
  const [subAccounts, setSubAccounts] = useState<SubAccountVault[]>([]);

  const [failed, setFailed] = useState(false);

  // Initialize and migrate on mount
  useEffect(() => {
    const initAccounts = async () => {
      try {
        let savedVaults: AccountVault[] | null = await getAppData(STORAGE_KEY_VAULTS);
        let savedActiveId: string | null = await getAppData(STORAGE_KEY_ACTIVE_VAULT);

        if (!savedVaults || !Array.isArray(savedVaults) || savedVaults.length === 0) {
          // Perform transparent migration from existing single-account keys
          const legacyCurrency = (await getAppData(LEGACY_STORAGE_KEY_CURRENCY)) || localStorage.getItem('budgetlens_currency') || 'SGD';
          
          const primaryVault: AccountVault = {
            ...DEFAULT_PRIMARY_VAULT,
            currency: legacyCurrency,
          };

          // AppContent reads legacy values only when the scoped key is missing.
          savedVaults = [primaryVault];
          savedActiveId = DEFAULT_VAULT_ID;

          await saveAppData(STORAGE_KEY_VAULTS, savedVaults);
          await saveAppData(STORAGE_KEY_ACTIVE_VAULT, savedActiveId);
        }

        setAccounts(savedVaults);

        // Ensure active account exists in current accounts
        const matched = savedVaults.find(v => v.id === savedActiveId);
        const resolvedActiveId = matched ? matched.id : savedVaults[0].id;
        setActiveAccountId(resolvedActiveId);

        localStorage.setItem(STORAGE_KEY_VAULTS, JSON.stringify(savedVaults));
        localStorage.setItem(STORAGE_KEY_ACTIVE_VAULT, resolvedActiveId);

        // Load sub-accounts
        const savedSubVaults = await getAppData(STORAGE_KEY_SUBVAULTS);
        if (savedSubVaults && Array.isArray(savedSubVaults)) {
          setSubAccounts(savedSubVaults);
        }
        setIsAccountDataLoaded(true);
      } catch (err) {
        console.error('[BudgetLens] Failed to initialize account vaults:', err);
        setFailed(true);

      }
    };

    initAccounts();
  }, []);

  const switchAccount = (id: string) => {
    const target = accounts.find(a => a.id === id);
    if (!target) return;
    setActiveAccountId(id);
    localStorage.setItem(STORAGE_KEY_ACTIVE_VAULT, id);
    saveAppData(STORAGE_KEY_ACTIVE_VAULT, id).catch(() => {});
  };

  const createAccount = async (input: CreateAccountInput, ledger?: Transaction[]): Promise<AccountVault> => {
    const newId = 'vault-' + crypto.randomUUID();
    const newVault: AccountVault = {
      id: newId,
      name: input.name.trim() || 'New Account',
      description: input.description?.trim() || '',
      currency: input.currency || 'SGD',
      icon: input.icon || 'account_balance',
      color: input.color || '#10b981',
      createdAt: new Date().toISOString(),
      isDefault: false
    };

    const updated = [...accounts, newVault];
    await saveBatch({
      [STORAGE_KEY_VAULTS]: updated,
      [STORAGE_KEY_ACTIVE_VAULT]: newId,
      [getScopedKey('txs', newId)]: ledger ?? [],
      [getScopedKey('bal', newId)]: Number(input.initialBalance) || 0,
    });
    setAccounts(updated);
    setActiveAccountId(newId);
    try {
      localStorage.setItem(STORAGE_KEY_VAULTS, JSON.stringify(updated));
      localStorage.setItem(STORAGE_KEY_ACTIVE_VAULT, newId);
    } catch { /* IndexedDB is authoritative if the startup cache is full. */ }
    return newVault;
  };

  const updateAccount = async (id: string, input: UpdateAccountInput): Promise<void> => {
    const updated = accounts.map(acc => {
      if (acc.id !== id) return acc;
      return {
        ...acc,
        ...(input.name !== undefined ? { name: input.name.trim() || acc.name } : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      };
    });

    await saveAppData(STORAGE_KEY_VAULTS, updated);
    setAccounts(updated);
    try { localStorage.setItem(STORAGE_KEY_VAULTS, JSON.stringify(updated)); } catch { /* Startup cache only */ }
  };

  const deleteAccount = async (id: string): Promise<boolean> => {
    const updated = accounts.filter(acc => acc.id !== id);
    if (!updated.length || updated.length === accounts.length) return false;
    const remaining = subAccounts.filter(vault => vault.parentAccountId !== id);
    const nextId = activeAccountId === id ? updated[0].id : activeAccountId;
    clearAccountReports(id);
    // Commit the account list, its vaults and the selected workspace together.
    await saveBatch({
      [STORAGE_KEY_VAULTS]: updated,
      [STORAGE_KEY_SUBVAULTS]: remaining,
      [STORAGE_KEY_ACTIVE_VAULT]: nextId,
      [getScopedKey('txs', id)]: [],
      [getScopedKey('bal', id)]: 0,
      [getScopedKey('loans', id)]: [],
      [getScopedKey('history', id)]: [],
      [getScopedKey('conf', id)]: null,
    });
    setAccounts(updated);
    setSubAccounts(remaining);
    setActiveAccountId(nextId);
    try {
      localStorage.setItem(STORAGE_KEY_VAULTS, JSON.stringify(updated));
      localStorage.setItem(STORAGE_KEY_ACTIVE_VAULT, nextId);
    } catch { /* Startup cache only */ }
    return true;
  };

  // ---- Sub-Account CRUD ----

  const createSubAccount = async (parentAccountId: string, input: CreateSubAccountInput): Promise<SubAccountVault> => {
    const newSubVault: SubAccountVault = {
      id: `subvault-${Date.now()}`,
      parentAccountId,
      name: input.name.trim() || 'New Vault',
      description: input.description?.trim() || '',
      icon: input.icon || 'savings',
      color: input.color || '#8b5cf6',
      targetAmount: input.targetAmount,
      targetDate: input.targetDate,
      initialBalance: input.initialBalance || 0,
      linkRule: {
        linkedCategory: input.linkRule?.linkedCategory,
        linkedTags: input.linkRule?.linkedTags || [],
        matchType: input.linkRule?.matchType || 'any',
      },
      createdAt: new Date().toISOString(),
    };

    const updated = [...subAccounts, newSubVault];
    await saveAppData(STORAGE_KEY_SUBVAULTS, updated);
    setSubAccounts(updated);
    return newSubVault;
  };

  const updateSubAccount = async (id: string, input: UpdateSubAccountInput): Promise<void> => {
    const updated = subAccounts.map(sv => {
      if (sv.id !== id) return sv;
      return {
        ...sv,
        ...(input.name !== undefined ? { name: input.name.trim() || sv.name } : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...('targetAmount' in input ? { targetAmount: input.targetAmount } : {}),
        ...('targetDate' in input ? { targetDate: input.targetDate } : {}),
        ...(input.initialBalance !== undefined ? { initialBalance: input.initialBalance } : {}),
        ...(input.linkRule !== undefined ? {
          linkRule: {
            ...sv.linkRule,
            ...input.linkRule,
          }
        } : {}),
      };
    });

    await saveAppData(STORAGE_KEY_SUBVAULTS, updated);
    setSubAccounts(updated);
  };

  const deleteSubAccount = async (id: string): Promise<boolean> => {
    const updated = subAccounts.filter(sv => sv.id !== id);
    await saveAppData(STORAGE_KEY_SUBVAULTS, updated);
    setSubAccounts(updated);
    return true;
  };

  const activeAccount = useMemo(() => {
    const found = accounts.find(a => a.id === activeAccountId);
    return found || accounts[0] || DEFAULT_PRIMARY_VAULT;
  }, [accounts, activeAccountId]);

  if (failed) return <main role="alert">Could not open local accounts. <button onClick={() => location.reload()}>Retry</button></main>;

  return (
    <AccountContext.Provider
      value={{
        accounts,
        activeAccountId,
        activeAccount,
        isAccountDataLoaded,
        switchAccount,
        createAccount,
        updateAccount,
        deleteAccount,
        subAccounts,
        createSubAccount,
        updateSubAccount,
        deleteSubAccount,
      }}
    >
      {children}
    </AccountContext.Provider>
  );
};

export const useAccounts = (): AccountContextType => {
  const context = useContext(AccountContext);
  if (!context) {
    throw new Error('useAccounts must be used within an AccountProvider');
  }
  return context;
};

