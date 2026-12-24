import { useAccounts } from '../context/AccountContext';
import { GoalPlan } from './GoalPlan';
import React, { useState, useEffect } from 'react';
import {
  SubAccountVault,
  CreateSubAccountInput,
  UpdateSubAccountInput,
  PRESET_SUBVAULT_ICONS,
  PRESET_VAULT_COLORS,
} from '../types/account';
import { CategoryConfig, CategoryKey } from '../types/finance';

interface SubAccountModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  subAccount?: SubAccountVault | null;
  categoryConfigs: Record<CategoryKey, CategoryConfig>;
  onClose: () => void;
  onDelete: (id: string) => Promise<void>;
  onCreate?: (input: CreateSubAccountInput) => Promise<void>;
  onUpdate?: (id: string, input: UpdateSubAccountInput) => Promise<void>;
}

const DEFAULT_COLOR = '#8b5cf6';

export const SubAccountModal: React.FC<SubAccountModalProps> = ({
  isOpen,
  mode,
  subAccount,
  categoryConfigs,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const { activeAccount } = useAccounts();
  const [saveError, setSaveError] = useState('');
  const handleDelete = async () => {
    if (!subAccount || !window.confirm('Delete “' + subAccount.name + '”? Transactions in ' + activeAccount.name + ' will be kept.')) return;
    setIsSaving(true);
    try {
      await onDelete(subAccount.id);
      onClose();
    } catch {
      setSaveError('Could not delete the vault. Please retry.');
    } finally { setIsSaving(false); }
  };
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIcon, setSelectedIcon] = useState('savings');
  const [selectedColor, setSelectedColor] = useState(DEFAULT_COLOR);
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [initialBalance, setInitialBalance] = useState('');
  const [linkedCategory, setLinkedCategory] = useState('');
  const [linkedTagsRaw, setLinkedTagsRaw] = useState('');
  const [matchType, setMatchType] = useState<'any' | 'all'>('any');
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && subAccount) {
      setName(subAccount.name);
      setDescription(subAccount.description || '');
      setSelectedIcon(subAccount.icon);
      setSelectedColor(subAccount.color);
      setTargetAmount(subAccount.targetAmount !== undefined ? String(subAccount.targetAmount) : '');
      setTargetDate(subAccount.targetDate || '');
      setInitialBalance(subAccount.initialBalance !== undefined && subAccount.initialBalance > 0 ? String(subAccount.initialBalance) : '');
      setLinkedCategory(subAccount.linkRule.linkedCategory || '');
      setLinkedTagsRaw((subAccount.linkRule.linkedTags || []).join(', '));
      setMatchType(subAccount.linkRule.matchType);
    } else {
      setName(''); setDescription(''); setSelectedIcon('savings');
      setSelectedColor(DEFAULT_COLOR); setTargetAmount(''); setTargetDate('');
      setInitialBalance(''); setLinkedCategory(''); setLinkedTagsRaw(''); setMatchType('any');
    }
    setErrors({});
  }, [isOpen, mode, subAccount]);

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Vault name is required.';
    if (targetAmount && (!Number.isFinite(Number(targetAmount)) || Number(targetAmount) <= 0)) errs.targetAmount = 'Enter a positive goal amount.';
    if (initialBalance && isNaN(Number(initialBalance))) errs.initialBalance = 'Must be a valid number.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const buildLinkRule = () => {
    const tags = linkedTagsRaw.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean);
    return { linkedCategory: linkedCategory || undefined, linkedTags: tags, matchType };
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setIsSaving(true);
    try {
      const input = {
        name: name.trim(), description: description.trim(),
        icon: selectedIcon, color: selectedColor,
        targetAmount: targetAmount ? Number(targetAmount) : undefined,
        targetDate: targetDate || undefined,
        initialBalance: initialBalance ? Number(initialBalance) : 0,
        linkRule: buildLinkRule(),
      };
      if (mode === 'create' && onCreate) await onCreate(input);
      else if (mode === 'edit' && subAccount && onUpdate) await onUpdate(subAccount.id, input);
      onClose();
    } catch {
      setSaveError('Could not save the vault. Please retry.');
    } finally { setIsSaving(false); }
  };

  if (!isOpen) return null;

  const inp = (extra?: React.CSSProperties): React.CSSProperties => ({
    padding: '0.6rem 0.875rem',
    backgroundColor: 'var(--bg-canvas-subtle)',
    border: '1.5px solid var(--border-subtle)',
    borderRadius: '8px',
    fontSize: '13px',
    color: 'var(--text-main)',
    outline: 'none',
    fontFamily: 'inherit',
    width: '100%',
    boxSizing: 'border-box',
    ...extra,
  });

  const lbl: React.CSSProperties = {
    fontSize: '11px',
    fontWeight: 700,
    color: 'var(--text-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: '0.35rem',
    display: 'block',
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 300, backgroundColor: 'rgba(9,13,22,0.75)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', borderRadius: '14px', boxShadow: '0 24px 64px rgba(0,0,0,0.35)', width: '100%', maxWidth: '520px', maxHeight: '92vh', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ padding: '1.25rem 1.5rem 1rem', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: `${selectedColor}20`, color: selectedColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>{selectedIcon}</span>
            </div>
            <div>
              <h2 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)', margin: 0, lineHeight: 1.2 }}>
                {mode === 'create' ? 'New Savings Vault' : 'Edit Savings Vault'}
              </h2>
              <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', margin: 0 }}>
                {activeAccount.name} · {activeAccount.currency}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'var(--bg-canvas-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '8px', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-muted)' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>close</span>
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>

          {/* Name */}
          <div>
            <label style={lbl}>Vault Name *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Emergency Fund, Japan Trip, Tax Reserve"
              style={{ ...inp(), border: `1.5px solid ${errors.name ? '#ef4444' : 'var(--border-subtle)'}` }} />
            {errors.name && <span style={{ fontSize: '11px', color: '#ef4444' }}>{errors.name}</span>}
          </div>

          {/* Description */}
          <div>
            <label style={lbl}>Description</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. 6 months of living expenses" style={inp()} />
          </div>

          {/* Icon Picker */}
          <div>
            <label style={lbl}>Icon</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {PRESET_SUBVAULT_ICONS.map((ic) => (
                <button key={ic.name} type="button" title={ic.label} onClick={() => setSelectedIcon(ic.name)}
                  style={{ width: '38px', height: '38px', borderRadius: '9px', border: `2px solid ${selectedIcon === ic.name ? selectedColor : 'var(--border-subtle)'}`, backgroundColor: selectedIcon === ic.name ? `${selectedColor}18` : 'var(--bg-canvas-subtle)', color: selectedIcon === ic.name ? selectedColor : 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.15s' }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>{ic.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Color Picker */}
          <div>
            <label style={lbl}>Accent Color</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {PRESET_VAULT_COLORS.map((col) => (
                <button key={col.hex} type="button" title={col.label} onClick={() => setSelectedColor(col.hex)}
                  style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: col.hex, border: `3px solid ${selectedColor === col.hex ? 'var(--text-main)' : 'transparent'}`, cursor: 'pointer', transition: 'transform 0.15s', transform: selectedColor === col.hex ? 'scale(1.18)' : 'scale(1)' }} />
              ))}
            </div>
          </div>

          {/* Goal & Date */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={lbl}>Goal Amount</label>
              <input type="number" min="0" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="e.g. 10000"
                style={{ ...inp(), border: `1.5px solid ${errors.targetAmount ? '#ef4444' : 'var(--border-subtle)'}` }} />
              {errors.targetAmount && <span style={{ fontSize: '11px', color: '#ef4444' }}>{errors.targetAmount}</span>}
            </div>
            <div>
              <label style={lbl}>Target Date</label>
              <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} style={inp()} />
            </div>
          </div>

          {/* Initial Balance */}
          <div>
            <label style={lbl}>Vault starting balance</label>
            <input type="number" min="0" value={initialBalance} onChange={(e) => setInitialBalance(e.target.value)}
              placeholder="Optional · Affects this vault only"
              style={{ ...inp(), border: `1.5px solid ${errors.initialBalance ? '#ef4444' : 'var(--border-subtle)'}` }} />
            {errors.initialBalance && <span style={{ fontSize: '11px', color: '#ef4444' }}>{errors.initialBalance}</span>}
          </div>

          {mode === 'create' && Number(targetAmount) > 0 && <>
            <small>Preview using your starting balance before linked entries.</small>
            <GoalPlan balance={Number(initialBalance)} target={Number(targetAmount)} deadline={targetDate}/>
          </>}

          {/* Divider */}
          <div style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '16px', color: 'var(--color-primary)' }}>link</span>
              <span style={{ fontSize: '11.5px', fontWeight: 800, color: 'var(--text-main)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Auto-Link Rule</span>
              <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-primary)', background: 'var(--color-primary-light)', border: '1px solid var(--color-primary-border)', borderRadius: '99px', padding: '1px 7px' }}>Optional</span>
            </div>
            <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.5, margin: 0 }}>
              Linked income and savings add to this vault. Linked expenses reduce it. Your ledger balance stays the same.
            </p>
          </div>

          {/* Linked Category */}
          <div>
            <label style={lbl}>Link to Category</label>
            <select value={linkedCategory} onChange={(e) => setLinkedCategory(e.target.value)} style={{ ...inp(), cursor: 'pointer' }}>
              <option value="">— No category link —</option>
              {Object.keys(categoryConfigs).map((key) => (
                <option key={key} value={key}>{categoryConfigs[key].label}</option>
              ))}
            </select>
          </div>

          {/* Linked Tags */}
          <div>
            <label style={lbl}>Link to Tags</label>
            <input type="text" value={linkedTagsRaw} onChange={(e) => setLinkedTagsRaw(e.target.value)}
              placeholder="emergency, rainy-day, travel (comma-separated)" style={inp()} />
            <span style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '0.25rem', display: 'block' }}>
              Separate with commas. # prefix optional.
            </span>
          </div>

          {/* Match Type */}
          {(linkedCategory || linkedTagsRaw.trim()) && (
            <div>
              <label style={lbl}>Match Rule</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {(['any', 'all'] as const).map((mt) => (
                  <button key={mt} type="button" onClick={() => setMatchType(mt)}
                    style={{ flex: 1, padding: '0.5rem', borderRadius: '8px', border: `2px solid ${matchType === mt ? selectedColor : 'var(--border-subtle)'}`, backgroundColor: matchType === mt ? `${selectedColor}14` : 'var(--bg-canvas-subtle)', color: matchType === mt ? selectedColor : 'var(--text-muted)', fontFamily: 'inherit', fontSize: '12px', fontWeight: 700, cursor: 'pointer', transition: 'all 0.15s' }}>
                    {mt === 'any' ? '🔄 Match ANY' : '🎯 Match ALL'}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '0.25rem', display: 'block' }}>
                {matchType === 'any' ? 'Category OR any tag matches.' : 'All specified tags must match.'}
              </span>
            </div>
          )}
        </div>

        {saveError && <p role="alert">{saveError}</p>}
        {/* Footer */}
        <div style={{ padding: '1rem 1.5rem 1.25rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: '0.625rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {mode === 'edit' && <button type="button" disabled={isSaving} onClick={handleDelete}
            style={{ marginRight: 'auto', color: 'var(--apricot)', background: 'none', border: 0, cursor: 'pointer' }}>Delete vault</button>}
          <button type="button" onClick={onClose} className="btn-secondary" style={{ minWidth: '80px' }}>Cancel</button>
          <button type="button" onClick={handleSubmit} disabled={isSaving}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.625rem 1.25rem', backgroundColor: selectedColor, color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 700, cursor: isSaving ? 'wait' : 'pointer', opacity: isSaving ? 0.7 : 1, fontFamily: 'inherit' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>{mode === 'create' ? 'add_circle' : 'save'}</span>
            {isSaving ? 'Saving…' : mode === 'create' ? 'Create Vault' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};
