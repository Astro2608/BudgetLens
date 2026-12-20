/**
 * @summary Executive-style quick-time settlement confirmation overlay shown when a loan is cleared.
 * Uses a precision-choreographed SVG seal, tabular count-up readout, and subtle hairline sheen.
 *
 * @ai-directive Keep motion restrained, purposeful, and free of flashy/novelty effects.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AccountHistoryEntry } from '../types/finance';
import { useCurrency } from '../context/CurrencyContext';
import '../styles/loanClearance.css';

interface LoanClearedOverlayProps {
  entry: AccountHistoryEntry | null;
  onDismiss: () => void;
  onViewHistory: (entryId: string) => void;
}

const AUTO_DISMISS_MS = 5200;

export const LoanClearedOverlay: React.FC<LoanClearedOverlayProps> = ({
  entry,
  onDismiss,
  onViewHistory,
}) => {
  const { formatCurrency } = useCurrency();
  const [displayAmount, setDisplayAmount] = useState(0);
  const isPausedRef = useRef(false);
  const remainingRef = useRef(AUTO_DISMISS_MS);
  const lastTickRef = useRef<number>(Date.now());

  // Precision eased count-up for settled principal
  useEffect(() => {
    if (!entry) return;
    const target = entry.amount || 0;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || target <= 0) {
      setDisplayAmount(target);
      return;
    }

    const duration = 700;
    const start = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayAmount(target * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplayAmount(target);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [entry]);

  // Auto-dismiss timer that pauses cleanly while hovering the card
  useEffect(() => {
    if (!entry) return;
    remainingRef.current = AUTO_DISMISS_MS;
    lastTickRef.current = Date.now();
    isPausedRef.current = false;

    const interval = window.setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;
      if (!isPausedRef.current) {
        remainingRef.current -= delta;
        if (remainingRef.current <= 0) {
          window.clearInterval(interval);
          onDismiss();
        }
      }
    }, 60);

    return () => window.clearInterval(interval);
  }, [entry, onDismiss]);

  // Dismiss cleanly with Escape
  useEffect(() => {
    if (!entry) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [entry, onDismiss]);

  if (!entry || !entry.loanSnapshot) return null;

  const snap = entry.loanSnapshot;
  const formattedClearedDate = (() => {
    const d = new Date(snap.clearedDate);
    if (isNaN(d.getTime())) return snap.clearedDate;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  const isEarly = snap.clearanceType === 'early' && snap.monthsSaved > 0;

  return (
    <div
      className="lc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Loan cleared: ${snap.loanName}`}
      onClick={onDismiss}
    >
      <div
        className="lc-card"
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => {
          isPausedRef.current = true;
        }}
        onMouseLeave={() => {
          lastTickRef.current = Date.now();
          isPausedRef.current = false;
        }}
      >
        {/* Precision SVG Settlement Seal */}
        <div className="lc-seal-wrap" aria-hidden="true">
          <div className="lc-seal-halo" />
          <svg className="lc-seal-svg" viewBox="0 0 80 80">
            <circle className="lc-ring-track" cx="40" cy="40" r="34" />
            <circle className="lc-ring-progress" cx="40" cy="40" r="34" />
            <path className="lc-checkmark" d="M27 41.2 L36 50 L53.5 31.5" />
          </svg>
        </div>

        {/* Eyebrow & Title */}
        <div className="lc-stagger lc-stagger-1">
          <span className="lc-eyebrow">
            {isEarly ? 'Early Payoff Milestone' : 'Obligation Settled'}
          </span>
          <h2 className="lc-title">{snap.loanName}</h2>
        </div>

        {/* Settled Principal Readout */}
        <div className="lc-stagger lc-stagger-2">
          <div className="lc-amount">{formatCurrency(displayAmount)}</div>
          <p className="lc-caption">
            Principal fully cleared · #{snap.linkedTag}
          </p>
        </div>

        {/* Crisp Summary Strip */}
        <div className="lc-stagger lc-stagger-3 lc-meta-grid">
          <div>
            <div className="lc-meta-label">Status</div>
            <div className="lc-meta-value accent">
              {isEarly ? 'Cleared Early' : 'Settled'}
            </div>
          </div>
          <div>
            <div className="lc-meta-label">Cleared On</div>
            <div className="lc-meta-value">{formattedClearedDate}</div>
          </div>
          {isEarly && (
            <div>
              <div className="lc-meta-label">Time Saved</div>
              <div className="lc-meta-value accent">
                {snap.monthsSaved} mo
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="lc-stagger lc-stagger-4 lc-actions">
          <button type="button" className="lc-btn-secondary" onClick={onDismiss}>
            Done
          </button>
          <button
            type="button"
            className="lc-btn-primary"
            onClick={() => onViewHistory(entry.id)}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
              history
            </span>
            View in History
          </button>
        </div>

        <div className="lc-stagger lc-stagger-5 lc-archive-note">
          <span className="material-symbols-outlined" style={{ fontSize: '13px' }}>
            verified_user
          </span>
          <span>Recorded permanently in Account History</span>
        </div>

        {/* Subtle bottom auto-dismiss progress hairline */}
        <div className="lc-progress-rail" aria-hidden="true">
          <div className="lc-progress-fill" />
        </div>
      </div>
    </div>
  );
};
