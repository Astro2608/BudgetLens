/**
 * @summary Modal dialog for creating and editing loans, supporting principal/term entry or reverse estimation.
 * Captures loan parameters, linked tags, and scheduled monthly payment targets.
 *
 * @ai-directive Strictly avoid God-class patterns; keep modal behavior focused on input validation and submission.
 * Preserve SOLID and DRY principles; delegate shared financial math to dedicated utility helpers.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Loan } from '../types/finance';
import { useCurrency } from '../context/CurrencyContext';

interface AddLoanModalProps {
  isOpen: boolean;
  mode?: 'create' | 'edit';
  initialLoan?: Loan | null;
  onClose: () => void;
  onAddLoan: (loan: Omit<Loan, 'id'>) => void;
  onUpdateLoan?: (loan: Loan) => void;
}

export const AddLoanModal: React.FC<AddLoanModalProps> = ({
  isOpen,
  mode = 'create',
  initialLoan = null,
  onClose,
  onAddLoan,
  onUpdateLoan,
}) => {
  const { currencyCode, formatCurrency } = useCurrency();
  const isEditMode = mode === 'edit' && Boolean(initialLoan);

  const [name, setName] = useState('');
  const [initialPrincipal, setInitialPrincipal] = useState('');
  const [interestRate, setInterestRate] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [termMonths, setTermMonths] = useState('');
  const [linkedTag, setLinkedTag] = useState('');
  const [fixedMonthlyPayment, setFixedMonthlyPayment] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Hydrate or reset form whenever modal opens or target loan changes
  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);

    if (isEditMode && initialLoan) {
      setName(initialLoan.name || '');
      setInitialPrincipal(
        initialLoan.initialPrincipal !== undefined ? String(initialLoan.initialPrincipal) : ''
      );
      setInterestRate(
        initialLoan.interestRate !== undefined ? String(initialLoan.interestRate) : '0'
      );
      setStartDate(initialLoan.startDate || new Date().toISOString().split('T')[0]);
      setTermMonths(
        initialLoan.termMonths !== undefined ? String(initialLoan.termMonths) : ''
      );
      setLinkedTag(initialLoan.linkedTag || '');
      setFixedMonthlyPayment(
        initialLoan.fixedMonthlyPayment && initialLoan.fixedMonthlyPayment > 0
          ? String(initialLoan.fixedMonthlyPayment)
          : ''
      );
    } else {
      setName('');
      setInitialPrincipal('');
      setInterestRate('');
      setStartDate(new Date().toISOString().split('T')[0]);
      setTermMonths('');
      setLinkedTag('');
      setFixedMonthlyPayment('');
    }
  }, [isOpen, isEditMode, initialLoan]);

  // Close cleanly on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Calculate reverse estimation logic in real-time
  const calculation = useMemo(() => {
    const parsedPrincipal = parseFloat(initialPrincipal);
    const parsedRate = parseFloat(interestRate);
    const parsedTerm = parseInt(termMonths, 10);
    const parsedPayment = parseFloat(fixedMonthlyPayment);

    const isPrincipalProvided = !isNaN(parsedPrincipal) && parsedPrincipal > 0;
    const isRateProvided = !isNaN(parsedRate) && parsedRate >= 0;
    const isTermProvided = !isNaN(parsedTerm) && parsedTerm > 0;
    const isPaymentProvided = !isNaN(parsedPayment) && parsedPayment > 0;

    // Trigger reverse estimation if Monthly Payment & Interest Rate are provided while Principal or Term is missing
    const isReverseCalculation =
      isPaymentProvided && isRateProvided && (!isPrincipalProvided || !isTermProvided);

    let effectivePrincipal = isPrincipalProvided ? parsedPrincipal : 0;
    let effectiveTerm = isTermProvided ? parsedTerm : 60;
    const effectiveRate = isRateProvided ? parsedRate : 0;
    const effectivePayment = isPaymentProvided ? parsedPayment : 0;

    if (isReverseCalculation) {
      const monthlyRate = effectiveRate / 100 / 12;

      // Case A: Missing Principal, but Payment & Term (or default 60m) exist
      if (!isPrincipalProvided && effectivePayment > 0) {
        if (monthlyRate === 0) {
          effectivePrincipal = effectivePayment * effectiveTerm;
        } else {
          const factor = Math.pow(1 + monthlyRate, effectiveTerm);
          effectivePrincipal = effectivePayment * ((factor - 1) / (monthlyRate * factor));
        }
      }
      // Case B: Principal & Payment exist, but Term is missing
      else if (isPrincipalProvided && !isTermProvided && effectivePayment > 0) {
        if (monthlyRate === 0) {
          effectiveTerm = Math.max(1, Math.round(effectivePrincipal / effectivePayment));
        } else if (effectivePayment > effectivePrincipal * monthlyRate) {
          const calculatedTerm =
            Math.log(effectivePayment / (effectivePayment - effectivePrincipal * monthlyRate)) /
            Math.log(1 + monthlyRate);
          effectiveTerm = Math.max(1, Math.round(calculatedTerm));
        }
      }
    }

    return {
      isReverseCalculation,
      effectivePrincipal: Math.round(effectivePrincipal * 100) / 100,
      effectiveTerm,
      effectiveRate,
      effectivePayment,
      isPrincipalProvided,
      isTermProvided,
      isPaymentProvided,
      isRateProvided,
    };
  }, [initialPrincipal, interestRate, termMonths, fixedMonthlyPayment]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const { effectivePrincipal, effectiveTerm, effectiveRate, effectivePayment, isReverseCalculation } =
      calculation;
    const cleanName = name.trim();
    const cleanTag = linkedTag.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');

    if (!cleanName || !cleanTag) {
      setValidationError('Please provide both a loan name and a smart tracking tag.');
      return;
    }

    if (effectivePrincipal <= 0 || effectiveTerm <= 0) {
      setValidationError(
        'Please enter either Initial Principal & Term, or Monthly Payment & Interest Rate.'
      );
      return;
    }

    const payload: Omit<Loan, 'id'> = {
      name: cleanName,
      initialPrincipal: effectivePrincipal,
      interestRate: effectiveRate,
      startDate: startDate || new Date().toISOString().split('T')[0],
      termMonths: effectiveTerm,
      linkedTag: cleanTag,
      fixedMonthlyPayment: effectivePayment > 0 ? effectivePayment : undefined,
      isReverseEstimated: isReverseCalculation,
    };

    if (isEditMode && initialLoan && onUpdateLoan) {
      onUpdateLoan({
        ...initialLoan,
        ...payload,
      });
    } else {
      onAddLoan(payload);
    }

    onClose();
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 14px',
    borderRadius: '10px',
    border: '1px solid var(--border-subtle)',
    backgroundColor: 'var(--bg-input)',
    fontSize: '14px',
    color: 'var(--text-main)',
    outline: 'none',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '11.5px',
    fontWeight: 700,
    color: 'var(--text-muted)',
    marginBottom: '6px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(5px)',
        zIndex: 100,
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
          padding: '28px 32px',
          width: '100%',
          maxWidth: '520px',
          boxShadow: 'var(--shadow-lg)',
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: '22px',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span
                className="material-symbols-outlined"
                style={{ fontSize: '20px', color: 'var(--color-primary)' }}
              >
                {isEditMode ? 'edit_note' : 'account_balance'}
              </span>
              <h2 style={{ margin: 0, fontSize: '21px', fontWeight: 800, color: 'var(--text-main)' }}>
                {isEditMode ? 'Edit Loan' : 'Add New Loan'}
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              {isEditMode
                ? 'Correct loan figures, adjust the linked tracking tag, or update the scheduled payment.'
                : 'Track a mortgage, auto loan, or student debt. Leave unknown fields blank for reverse calculation.'}
            </p>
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
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {validationError && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '10px',
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#ef4444',
                fontSize: '12.5px',
                fontWeight: 600,
              }}
            >
              {validationError}
            </div>
          )}

          <div>
            <label style={labelStyle}>Loan Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Master's Degree Loan"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div style={{ display: 'flex', gap: '14px' }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Initial Principal ({currencyCode})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder={
                  calculation.isReverseCalculation
                    ? `Est. ${calculation.effectivePrincipal}`
                    : '50000 (Optional)'
                }
                value={initialPrincipal}
                onChange={(e) => setInitialPrincipal(e.target.value)}
                style={{
                  ...inputStyle,
                  borderColor:
                    calculation.isReverseCalculation && !calculation.isPrincipalProvided
                      ? '#3b82f6'
                      : 'var(--border-subtle)',
                  backgroundColor:
                    calculation.isReverseCalculation && !calculation.isPrincipalProvided
                      ? 'rgba(59, 130, 246, 0.08)'
                      : 'var(--bg-input)',
                }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Interest Rate (% p.a.) *</label>
              <input
                type="number"
                required
                step="0.01"
                min="0"
                placeholder="4.5"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px' }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Term (Months)</label>
              <input
                type="number"
                min="1"
                placeholder={
                  calculation.isReverseCalculation && !calculation.isTermProvided
                    ? `Est. ${calculation.effectiveTerm}m`
                    : '60 (Optional)'
                }
                value={termMonths}
                onChange={(e) => setTermMonths(e.target.value)}
                style={{
                  ...inputStyle,
                  borderColor:
                    calculation.isReverseCalculation && !calculation.isTermProvided
                      ? '#3b82f6'
                      : 'var(--border-subtle)',
                  backgroundColor:
                    calculation.isReverseCalculation && !calculation.isTermProvided
                      ? 'rgba(59, 130, 246, 0.08)'
                      : 'var(--bg-input)',
                }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Smart Tracking Tag *</label>
            <p style={{ margin: '0 0 8px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
              {isEditMode
                ? 'Changing this tag updates which future and tag-matched expenses count toward this loan.'
                : 'Any expense logged with this tag will automatically pay down this loan.'}
            </p>
            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                  fontWeight: 700,
                }}
              >
                #
              </span>
              <input
                type="text"
                required
                placeholder="edu-loan"
                value={linkedTag}
                onChange={(e) => setLinkedTag(e.target.value)}
                style={{ ...inputStyle, paddingLeft: '28px' }}
              />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Monthly Payment ({currencyCode})</label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Optional — or enter to reverse calculate unknown fields"
              value={fixedMonthlyPayment}
              onChange={(e) => setFixedMonthlyPayment(e.target.value)}
              style={{
                ...inputStyle,
                borderColor: fixedMonthlyPayment ? '#3b82f6' : 'var(--border-subtle)',
              }}
            />
            <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--text-subtle)' }}>
              Leave blank to auto-compute the standard amortized monthly installment.
            </p>
          </div>

          {/* Reverse Calculation Banner Notification */}
          {calculation.isReverseCalculation && (
            <div
              style={{
                backgroundColor: 'rgba(59, 130, 246, 0.1)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                borderRadius: '12px',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: '#3b82f6',
                  fontWeight: 700,
                  fontSize: '12.5px',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '17px' }}>
                  auto_awesome
                </span>
                Reverse Calculation Activated
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-main)', lineHeight: 1.4 }}>
                Estimated Initial Principal:{' '}
                <strong>{formatCurrency(calculation.effectivePrincipal)}</strong> (based on{' '}
                {formatCurrency(calculation.effectivePayment)}/mo at {calculation.effectiveRate}% p.a.
                over {calculation.effectiveTerm} months).
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 0.4,
                backgroundColor: 'var(--bg-canvas-subtle)',
                color: 'var(--text-muted)',
                border: '1px solid var(--border-subtle)',
                padding: '12px 16px',
                borderRadius: '10px',
                fontSize: '14px',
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
                backgroundColor: 'var(--color-primary)',
                color: '#ffffff',
                border: 'none',
                padding: '12px 16px',
                borderRadius: '10px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: 'inherit',
                transition: 'background-color 0.15s ease',
              }}
              onMouseOver={(e) => (e.currentTarget.style.backgroundColor = 'var(--color-primary-hover)')}
              onMouseOut={(e) => (e.currentTarget.style.backgroundColor = 'var(--color-primary)')}
            >
              {isEditMode
                ? 'Save Changes'
                : calculation.isReverseCalculation
                  ? 'Add Estimated Loan'
                  : 'Add Loan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
