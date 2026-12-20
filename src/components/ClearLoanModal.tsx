/**
 * @summary Confirmation modal for marking an active loan as cleared and archiving it to Account History.
 * Captures clearance date and optional closing note while presenting payoff summary metrics.
 *
 * @ai-directive Keep strictly focused on clearance confirmation UX; delegate snapshot math to utils.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Loan, Transaction } from '../types/finance';
import { useCurrency } from '../context/CurrencyContext';
import {
  calculateLoanAmortization,
  calculateMonthlyTargetPayment,
  calculateMonthsElapsed,
} from '../utils/loanAmortization';

interface ClearLoanModalProps {
  isOpen: boolean;
  loan: Loan | null;
  transactions: Transaction[];
  allLoans: Loan[];
  onClose: () => void;
  onConfirmClear: (loan: Loan, clearedDate: string, note?: string) => void;
}

export const ClearLoanModal: React.FC<ClearLoanModalProps> = ({
  isOpen,
  loan,
  transactions,
  allLoans,
  onClose,
  onConfirmClear,
}) => {
  const { formatCurrency } = useCurrency();
  const [clearedDate, setClearedDate] = useState(new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setClearedDate(new Date().toISOString().split('T')[0]);
    setNote('');
  }, [isOpen, loan?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const preview = useMemo(() => {
    if (!loan) return null;
    const monthlyTarget = calculateMonthlyTargetPayment(loan);
    const amortization = calculateLoanAmortization(loan, transactions, allLoans, monthlyTarget);
    const monthsElapsed = calculateMonthsElapsed(loan.startDate, clearedDate);
    const monthsSaved = Math.max(0, (loan.termMonths || 0) - monthsElapsed);
    const isEarly = monthsSaved > 0;
    return {
      amortization,
      monthsElapsed,
      monthsSaved,
      isEarly,
    };
  }, [loan, transactions, allLoans, clearedDate]);

  if (!isOpen || !loan || !preview) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmClear(loan, clearedDate || new Date().toISOString().split('T')[0], note.trim() || undefined);
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(5px)',
        zIndex: 110,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-card)',
          borderRadius: '20px',
          padding: '28px 30px',
          width: '100%',
          maxWidth: '480px',
          boxShadow: 'var(--shadow-lg)',
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: '20px',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#10b981',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>verified</span>
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: 'var(--text-main)' }}>
                Mark Loan as Cleared
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {loan.name} · #{loan.linkedTag}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{
              background: 'var(--bg-canvas-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '8px',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              width: '30px',
              height: '30px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '17px' }}>close</span>
          </button>
        </div>

        {/* Summary Snapshot Card */}
        <div
          style={{
            backgroundColor: 'var(--bg-canvas-subtle)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '12px',
            padding: '14px 16px',
            marginBottom: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Original Principal
              </div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)', fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>
                {formatCurrency(loan.initialPrincipal)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Recorded Payments
              </div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: '#10b981', fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>
                {formatCurrency(preview.amortization.totalPaid)}
              </div>
            </div>
          </div>

          <div
            style={{
              height: '1px',
              backgroundColor: 'var(--border-subtle)',
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Remaining balance settled</span>
            <span style={{ fontWeight: 700, color: 'var(--text-main)', fontVariantNumeric: 'tabular-nums' }}>
              {formatCurrency(preview.amortization.remainingBalance)}
            </span>
          </div>

          {preview.isEarly && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
              <span style={{ color: 'var(--text-muted)' }}>Schedule status</span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#10b981',
                  backgroundColor: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                  padding: '2px 8px',
                  borderRadius: '99px',
                }}
              >
                {preview.monthsSaved} month{preview.monthsSaved === 1 ? '' : 's'} ahead of schedule
              </span>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Cleared Date
            </label>
            <input
              type="date"
              required
              value={clearedDate}
              onChange={(e) => setClearedDate(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-main)',
                fontSize: '14px',
                fontFamily: 'inherit',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Closing Note (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Settled early with lump-sum repayment"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-main)',
                fontSize: '13.5px',
                fontFamily: 'inherit',
                outline: 'none',
                resize: 'vertical',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div
            style={{
              fontSize: '11.5px',
              color: 'var(--text-muted)',
              lineHeight: 1.45,
              display: 'flex',
              alignItems: 'flex-start',
              gap: '7px',
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '15px', color: 'var(--text-subtle)', marginTop: '1px', flexShrink: 0 }}>
              inventory_2
            </span>
            <span>
              This removes the loan from your active tracker and archives a permanent snapshot in{' '}
              <strong style={{ color: 'var(--text-main)' }}>Account History</strong>. Past payment transactions remain untouched.
            </span>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 0.42,
                backgroundColor: 'var(--bg-canvas-subtle)',
                color: 'var(--text-muted)',
                border: '1px solid var(--border-subtle)',
                padding: '11px 16px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={{
                flex: 1,
                backgroundColor: '#10b981',
                color: '#ffffff',
                border: 'none',
                padding: '11px 16px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: 'inherit',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                transition: 'background-color 0.15s ease',
              }}
              onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#059669')}
              onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#10b981')}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '17px' }}>check_circle</span>
              Confirm &amp; Clear Loan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
