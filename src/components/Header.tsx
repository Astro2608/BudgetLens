import React, { useState } from 'react';
import { AccountSwitcher } from './AccountSwitcher';
import { ThemeToggle } from './ThemeToggle';

interface HeaderProps {
  onResetWorkspace?: () => void;
  onStartTour?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onResetWorkspace, onStartTour }) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <header className="top-header">
      <div className="header-main-bar">
        {/* Left breadcrumb / page title & Account Switcher */}
        <div className="header-title-group">
          <div className="header-title-badge">
            <span className="material-symbols-outlined" style={{ color: 'var(--color-primary)', fontSize: '22px' }}>
              space_dashboard
            </span>
            <span className="header-title-text">
              Overview
            </span>
          </div>

          <span className="header-divider"></span>

          {/* Multi-Account Vault Switcher */}
          <AccountSwitcher />
        </div>

        {/* Right Actions for Desktop */}
        <div className="header-desktop-actions">
          {/* Dark / Light Theme Toggle */}
          <ThemeToggle />

          {onStartTour && (
            <button
              type="button"
              onClick={onStartTour}
              className="header-btn-tour"
              title="Start interactive visual tutorial"
            >
              <span className="material-symbols-outlined" style={{ fontSize: '17px', color: '#4f46e5' }}>
                explore
              </span>
              <span>Tutorial Tour</span>
            </button>
          )}

          {onResetWorkspace && (
            <button
              type="button"
              onClick={onResetWorkspace}
              className="header-btn-reset"
              title="Reset all balances to zero and archive current data into an offline backup file"
            >
              <span className="material-symbols-outlined" style={{ fontSize: '17px', color: '#dc2626' }}>
                restart_alt
              </span>
              <span>Reset & Start Fresh</span>
            </button>
          )}
        </div>

        {/* Collapsible Button for Mobile / Small Screens */}
        <div className="header-mobile-controls">
          <button
            type="button"
            className="header-mobile-toggle-btn"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            aria-expanded={isMobileMenuOpen}
            aria-label="Toggle header options"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
              {isMobileMenuOpen ? 'close' : 'tune'}
            </span>
            <span>{isMobileMenuOpen ? 'Close' : 'Quick Actions'}</span>
            <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
              {isMobileMenuOpen ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Collapsible Drawer */}
      {isMobileMenuOpen && (
        <div className="header-mobile-drawer">
          {/* Mobile Theme Toggle */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Appearance
            </span>
            <ThemeToggle />
          </div>

          {/* Mobile Action Buttons */}
          <div className="header-mobile-actions-row">
            {onStartTour && (
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onStartTour();
                }}
                className="header-btn-tour"
                style={{ flex: 1, justifyContent: 'center', padding: '0.6rem 0.75rem' }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '18px', color: '#4f46e5' }}>
                  explore
                </span>
                <span>Tutorial Tour</span>
              </button>
            )}

            {onResetWorkspace && (
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onResetWorkspace();
                }}
                className="header-btn-reset"
                style={{ flex: 1, justifyContent: 'center', padding: '0.6rem 0.75rem' }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '18px', color: '#dc2626' }}>
                  restart_alt
                </span>
                <span>Reset & Start Fresh</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

