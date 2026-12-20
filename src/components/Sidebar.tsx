import React from 'react';
import { useAccounts } from '../context/AccountContext';
import { SubAccountVault } from '../types/account';
import { Transaction, CategoryKey, CategoryConfig } from '../types/finance';
import { useCurrency } from '../context/CurrencyContext';

interface SidebarProps {
  inactive: boolean;
  section: string;
  navigate: (section: string) => void;
  closeMenu: () => void;
  totalBalance?: number;
  overallRunwayMonths?: number;
  onOpenSettings: () => void;
  subAccounts: SubAccountVault[];
  transactions: Transaction[];
  categoryConfigs: Record<CategoryKey, CategoryConfig>;
  activePage: 'dashboard' | 'history' | 'subaccount';
  historyCount: number;
  activeSubAccountId: string | null;
  onNavigateDashboard: () => void;
  onNavigateHistory: () => void;
  onSelectSubAccount: (id: string) => void;
  onNewSubAccount: () => void;
}

function getVaultBalance(vault: SubAccountVault, transactions: Transaction[]): number {
  const { linkedCategory, linkedTags = [], matchType } = vault.linkRule;
  const hasCategory = !!linkedCategory;
  const hasTags = linkedTags.length > 0;
  if (!hasCategory && !hasTags) return vault.initialBalance || 0;
  const matched = transactions.filter((t) => {
    const catMatch = hasCategory && t.category === linkedCategory;
    const txTags = t.tags || [];
    const tagMatch = hasTags && (matchType === 'all' ? linkedTags.every(tag => txTags.includes(tag)) : linkedTags.some(tag => txTags.includes(tag)));
    if (!hasCategory) return tagMatch;
    if (!hasTags) return catMatch;
    return matchType === 'any' ? (catMatch || tagMatch) : (catMatch && tagMatch);
  });
  const inflow = matched.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const outflow = matched.filter(t => t.type !== 'income').reduce((s, t) => s + Math.abs(t.amount), 0);
  return (vault.initialBalance || 0) + inflow - outflow;
}

export const Sidebar: React.FC<SidebarProps> = ({
  inactive, section, navigate, closeMenu,
  onOpenSettings,
  subAccounts,
  transactions,
  activePage,
  historyCount,
  activeSubAccountId,
  onNavigateDashboard,
  onNavigateHistory,
  onSelectSubAccount,
  onNewSubAccount,
}) => {
  const { activeAccount } = useAccounts();
  const { formatCurrency } = useCurrency();
  const mySubAccounts = subAccounts.filter(sv => sv.parentAccountId === activeAccount.id);

  return (
    <aside inert={inactive} className="sidebar" onClick={e => { if ((e.target as Element).closest('button,a')) closeMenu(); }}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
        <div className="brand-wrapper" style={{ marginBottom: '0.25rem' }}>
          <div className="brand-logo-icon">
            <span className="material-symbols-outlined" style={{ fontSize: '24px' }}>finance_chip</span>
          </div>
          <div className="brand-text">
            <span className="brand-title">BudgetLens</span>

          </div>
        </div>
        <nav className="nav-menu" style={{ marginTop: '1.25rem' }}>
          <a className={`nav-item${activePage === 'dashboard' && !section ? ' active' : ''}`} href="#"
            onClick={(e) => { e.preventDefault(); onNavigateDashboard(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
            <span className={`material-symbols-outlined${activePage === 'dashboard' ? ' fill' : ''}`}>grid_view</span>
            <span>Overview</span>
          </a>
          {[
            ['ledger','receipt_long','Transactions'],
            ['cashflow','bar_chart','Cash flow'],
            ['breakdown','donut_large','Categories'],
            ['debt','account_balance','Loans'],
            ['runway-section','flight_takeoff','Runway planner'],
          ].map(([id,icon,label]) => (
            <button type="button" className={activePage === 'dashboard' && section === id ? 'nav-item active' : 'nav-item'} key={id} onClick={() => navigate(id)}>
              <span className="material-symbols-outlined">{icon}</span>{label}
            </button>
          ))}
          <button className={`nav-item${activePage === 'history' ? ' active' : ''}`} type="button"
            onClick={() => { onNavigateHistory(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            style={{ width: '100%', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit', justifyContent: 'space-between' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span className={`material-symbols-outlined${activePage === 'history' ? ' fill' : ''}`}>history</span>
              <span>History</span>
            </span>
            {historyCount > 0 && (
              <span style={{ fontSize: '9.5px', fontWeight: 800, background: 'rgba(16, 185, 129, 0.14)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.28)', borderRadius: '99px', padding: '0 6px', lineHeight: '17px' }}>
                {historyCount}
              </span>
            )}
          </button>
          <button className="nav-item" type="button" onClick={onOpenSettings}
            style={{ width: '100%', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
            <span className="material-symbols-outlined">tune</span>
            <span>Settings</span>
          </button>
        </nav>
        <div style={{ margin: '1.25rem 0.75rem 0', flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem', paddingRight: '0.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '14px', color: 'var(--text-subtle)' }}>savings</span>
              <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Savings Vaults</span>
              {mySubAccounts.length > 0 && (
                <span style={{ fontSize: '9px', fontWeight: 800, background: 'var(--color-primary-light)', color: 'var(--color-primary)', border: '1px solid var(--color-primary-border)', borderRadius: '99px', padding: '0 5px', lineHeight: '16px' }}>
                  {mySubAccounts.length}
                </span>
              )}
            </div>
            <button type="button" onClick={onNewSubAccount} title="Create new savings vault"
              style={{ width: '22px', height: '22px', borderRadius: '6px', background: 'var(--color-primary-light)', border: '1px solid var(--color-primary-border)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, transition: 'background 0.15s' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-primary-border)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--color-primary-light)')}>
              <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>add</span>
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', overflowY: 'auto', flex: 1, paddingRight: '0.15rem' }}>
            {mySubAccounts.length === 0 ? (
              <button type="button" onClick={onNewSubAccount}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem', padding: '1rem 0.75rem', background: 'transparent', border: '1.5px dashed var(--border-subtle)', borderRadius: '10px', cursor: 'pointer', color: 'var(--text-subtle)', fontFamily: 'inherit', transition: 'border-color 0.15s, color 0.15s' }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--color-primary)'; e.currentTarget.style.color = 'var(--color-primary)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-subtle)'; e.currentTarget.style.color = 'var(--text-subtle)'; }}>
                <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>add_circle</span>
                <span style={{ fontSize: '11px', fontWeight: 700, textAlign: 'center', lineHeight: 1.3 }}>Create your first<br />savings vault</span>
              </button>
            ) : (
              mySubAccounts.map((sv) => {
                const balance = getVaultBalance(sv, transactions);
                const isActive = activePage === 'subaccount' && activeSubAccountId === sv.id;
                const goalPct = sv.targetAmount && sv.targetAmount > 0 ? Math.min(100, (balance / sv.targetAmount) * 100) : null;
                return (
                  <button key={sv.id} type="button" onClick={() => onSelectSubAccount(sv.id)}
                    style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', padding: '0.6rem 0.75rem', background: isActive ? `${sv.color}14` : 'transparent', border: `1.5px solid ${isActive ? `${sv.color}40` : 'transparent'}`, borderRadius: '10px', cursor: 'pointer', textAlign: 'left', width: '100%', fontFamily: 'inherit', transition: 'all 0.15s' }}
                    onMouseEnter={(e) => { if (!isActive) { e.currentTarget.style.background = 'var(--bg-canvas-subtle)'; e.currentTarget.style.borderColor = 'var(--border-subtle)'; } }}
                    onMouseLeave={(e) => { if (!isActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; } }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <div style={{ width: '24px', height: '24px', borderRadius: '6px', backgroundColor: `${sv.color}20`, color: sv.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>{sv.icon}</span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: isActive ? sv.color : 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.2 }}>{sv.name}</div>
                        <div style={{ fontSize: '10.5px', fontWeight: 800, color: isActive ? sv.color : 'var(--text-muted)' }}>{formatCurrency(balance)}</div>
                      </div>
                    </div>
                    {goalPct !== null && (
                      <div>
                        <div style={{ height: '3px', borderRadius: '99px', backgroundColor: `${sv.color}25`, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${goalPct}%`, borderRadius: '99px', backgroundColor: sv.color, transition: 'width 0.4s ease' }} />
                        </div>
                        <div style={{ fontSize: '9.5px', color: 'var(--text-subtle)', marginTop: '2px', textAlign: 'right' }}>{goalPct.toFixed(0)}% of {formatCurrency(sv.targetAmount!)}</div>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
      <div className="sidebar-account" style={{ margin: '0 0.75rem 1rem 0.75rem', padding: '0.625rem 0.875rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--bg-canvas-subtle)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}
        title={`Active Vault: ${activeAccount.name} (${activeAccount.currency}) - 100% offline private storage`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: activeAccount.color || '#10b981', display: 'inline-block', flexShrink: 0 }} />
          <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{activeAccount.name}</span>
        </div>
        <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', flexShrink: 0 }}>{activeAccount.currency}</span>
      </div>
    </aside>
  );
};
