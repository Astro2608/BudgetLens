import { Menu, Compass, HardDrive } from 'lucide-react';
import { AccountSwitcher } from './AccountSwitcher';
import { ThemeToggle } from './ThemeToggle';

interface HeaderProps {
  onStartTour: () => void;
  onMenu: () => void;
}

export function Header({ onStartTour, onMenu }: HeaderProps) {
  return <header className="top-header">
    <div className="header-main-bar">
      <button className="mobile-nav" aria-label="Open navigation" onClick={onMenu}><Menu size={21}/></button>
      <AccountSwitcher/>
      <span className="local-label"><HardDrive size={16}/> Local storage</span>
      <ThemeToggle/>

      <div className="utility-actions">
        <button aria-label="Take a tour" title="Take a tour" onClick={onStartTour}><Compass size={18}/><span>Tour</span></button>
      </div>
    </div>
  </header>;
}
