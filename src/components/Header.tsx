import { useEffect, useState } from 'react';
import { Menu, Compass, HardDrive } from 'lucide-react';
import { AccountSwitcher, type SwitcherProps } from './AccountSwitcher';
import { ThemeToggle } from './ThemeToggle';

interface HeaderProps {
  saving: boolean;
  switcher: SwitcherProps;
  onStartTour: () => void;
  onMenu: () => void;
}

export function Header({ switcher, saving, onStartTour, onMenu }: HeaderProps) {
  const [offlineReady, setOfflineReady] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let mounted = true;
    navigator.serviceWorker.ready.then(() => { if (mounted) setOfflineReady(true); });
    return () => { mounted = false; };
  }, []);
  return <header className="top-header">
    <div className="header-main-bar">
      <button className="mobile-nav" aria-label="Open navigation" onClick={onMenu}><Menu size={21}/></button>
      <div className="account-picker" inert={saving} title={saving ? "Finish saving before switching accounts" : undefined}><AccountSwitcher {...switcher}/></div>
      <span className="local-label"><HardDrive size={16}/> {offlineReady ? 'Ready offline' : 'Local storage'}</span>
      <ThemeToggle/>

      <div className="utility-actions">
        <button aria-label="Take a tour" title="Take a tour" onClick={onStartTour}><Compass size={18}/><span>Tour</span></button>
      </div>
    </div>
  </header>;
}
