import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './workspace.css';
import './styles/horizon.css';
import './styles/guide.css';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '30px', background: '#fef2f2', color: '#991b1b', fontFamily: 'monospace', minHeight: '100vh' }}>
          <h2 style={{ fontSize: '20px', fontWeight: 'bold' }}>⚠️ Dashboard Encountered an Error</h2>
          <pre style={{ background: '#ffffff', padding: '16px', borderRadius: '8px', border: '1px solid #fecaca', whiteSpace: 'pre-wrap' }}>
            {String(this.state.error?.stack || this.state.error?.message || this.state.error)}
          </pre>
          <button 
            onClick={() => window.location.reload()} 
            style={{ marginTop: '16px', padding: '8px 16px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// Service Worker management for PWA offline support
if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // Automatically unregister service worker in development mode to prevent cached production assets from breaking dev server
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        registration.unregister().then((unregistered) => {
          if (unregistered) {
            console.log('[BudgetLens] Unregistered stale service worker in dev mode.');
          }
        });
      }
    });
  } else {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          console.log('[BudgetLens] Service worker registered:', reg.scope);
          // Listen for updates and prompt user to refresh
          reg.onupdatefound = () => {
            const newWorker = reg.installing;
            if (newWorker) {
              newWorker.onstatechange = () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  console.log('[BudgetLens] New version available — reload to update.');
                }
              };
            }
          };
        })
        .catch((err) => console.warn('[BudgetLens] SW registration failed:', err));
    });
  }
}

