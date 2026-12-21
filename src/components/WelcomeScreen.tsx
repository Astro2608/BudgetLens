import { useEffect, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { Horizon } from './Horizon';
import { useCurrency } from '../context/CurrencyContext';

interface WelcomeScreenProps {
  onEntry: () => void;
  onDismiss: () => void;
  onImport: () => void;
  onStartTour: () => void;
}

export const WelcomeScreen = ({ onEntry, onDismiss, onImport, onStartTour }: WelcomeScreenProps) => {
  const [sample, setSample] = useState(false);
  const [pace, setPace] = useState(1);
  const { formatCurrency: money } = useCurrency();
  const monthly = [2040,2400,3000][pace];
  const [installing, setInstalling] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const canPrompt = !!deferredInstallPrompt;

  // Register PWA install prompt — inside useEffect so it never runs at module evaluation time
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredInstallPrompt) return;
    setInstalling(true);
    try {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        setInstalled(true);
        setDeferredInstallPrompt(null);
      }
    } catch (e) {
      console.warn('Install prompt error:', e);
    } finally {
      setInstalling(false);
    }
  };

  return <div className="welcome-shade" onKeyDown={e => { if (e.key === "Escape") onDismiss(); }}>
    <section role="dialog" aria-modal="true" aria-label="Welcome to BudgetLens" className="welcome-panel">
      <div className="welcome-sky"><Horizon pace={pace}/>
        <button autoFocus aria-label="Skip welcome" onClick={onDismiss}><X size={19}/></button>
      </div>
      <div className="welcome-body">
        {sample ? <>
          <p>Sample account · No changes saved</p>
          <h2 aria-live="polite">{(12000/monthly).toFixed(1)} months of runway</h2>
          <p>{money(12000)} in cash covers {money(monthly)} per month with no new income.</p>
          <div className="scenarios">{['Spend 15% less','Current pace','Spend 25% more'].map((name,i) =>
            <button key={name} aria-pressed={pace === i} onClick={() => setPace(i)}>{name}</button>)}</div>
        </> : <>
          <h2>Welcome to BudgetLens</h2>
          <p>See how long your cash could last between paychecks. Try the tour, enter one amount or preview a statement. Your records stay in this browser.</p>
        </>}
        <button className="start-import" onClick={onImport}><Upload size={17}/> Import a statement</button>
        <button className="welcome-entry" onClick={onEntry}>Enter an amount manually</button>
        <button onClick={() => setSample(!sample)}>{sample ? 'Back to welcome' : 'Try a sample account'}</button>
        <div><button onClick={onStartTour}>Take a tour</button>
          {canPrompt && <button disabled={installing || installed} onClick={handleInstall}>{installed ? 'Installed' : 'Install app'}</button>}
          <button onClick={onDismiss}>Skip for now</button></div>
      </div>
    </section>
  </div>;
};
