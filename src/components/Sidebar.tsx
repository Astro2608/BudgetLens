import React from 'react';

interface SidebarProps {
  inactive: boolean;
  section: string;
  navigate: (section: string) => void;
  closeMenu: () => void;
  onOpenSettings: () => void;
  activePage: 'dashboard' | 'history' | 'subaccount';
  historyCount: number;
  onNavigateDashboard: () => void;
  onNavigateHistory: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  inactive, section, navigate, closeMenu,
  onOpenSettings,
  activePage,
  historyCount,
  onNavigateDashboard,
  onNavigateHistory,
}) => {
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
            ['health','radar','Financial health'],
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
      </div>
    </aside>
  );
};
