/**
 * @summary Pure helpers for multi-section bank statement vaults, persistent source tags,
 * and mirror internal transfer pairing.
 *
 * @ai-directive Keep strictly pure and decoupled from React components.
 */

import type { DetectedBankSection, Transaction } from '../types/finance';

export const MAIN_ACCOUNT_TAG = 'main-account';
export const VAULT_BASE_TAG = 'vault';

/**
 * Converts a bank section name into a stable lowercase kebab-case slug.
 */
export function slugifyName(name: string): string {
  return (name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Returns the durable section tag attached to transactions from that bank section.
 * - Main section -> "main-account"
 * - Vault section (e.g. "Emergency Funds") -> "vault-emergency-funds"
 */
export function getSectionTag(name: string, role: 'main' | 'vault'): string {
  if (role === 'main') return MAIN_ACCOUNT_TAG;
  const slug = slugifyName(name) || 'savings';
  return slug.startsWith('vault-') ? slug : `vault-${slug}`;
}

/**
 * Strips trailing "Account No. 290-15490-1" metadata from consolidated statement headings
 * while preserving the extracted account number for reliable internal transfer pairing.
 */
export function parseSectionHeading(raw: string): { displayName: string; accountNo?: string } {
  const cleaned = (raw || '').replace(/\s+/g, ' ').trim();
  const acctMatch = cleaned.match(/\s+Account\s+No\.?\s*:?\s*([A-Z0-9-]{6,})$/i);
  if (acctMatch) {
    return {
      displayName: cleaned.slice(0, acctMatch.index).trim() || cleaned,
      accountNo: acctMatch[1].trim(),
    };
  }
  return { displayName: cleaned };
}

/**
 * Determines whether a statement section heading represents the primary checking/main account.
 */
export function isMainSectionName(name: string): boolean {
  const normalized = (name || '').trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized === 'main account' ||
    normalized === 'primary account' ||
    normalized === 'current account' ||
    normalized === 'everyday account' ||
    normalized === 'savings account' ||
    normalized === 'main'
  );
}

/**
 * Assigns 'main' vs 'vault' roles across ordered section names discovered in a statement.
 * - If any section is explicitly named "Main Account" (etc.), that section is 'main'.
 * - Otherwise (e.g. DBS/POSB Consolidated Statements with named accounts), the FIRST section
 *   encountered is treated as 'main' and all subsequent accounts are treated as 'vault'.
 */
export function assignSectionRoles(sectionNames: string[]): Map<string, 'main' | 'vault'> {
  const unique = Array.from(new Set(sectionNames.filter(Boolean)));
  const roles = new Map<string, 'main' | 'vault'>();
  if (unique.length === 0) return roles;

  const explicitMain = unique.find((n) => isMainSectionName(n));
  const primaryName = explicitMain || unique[0];

  for (const name of unique) {
    roles.set(name, name === primaryName ? 'main' : 'vault');
  }
  return roles;
}

/**
 * Returns the durable tags to attach for a given bank section.
 * Always preserves "main-account" on Main rows and "vault" + "vault-<name>" on Vault rows
 * so users can split or merge views by tag anytime in the future.
 */
export function buildSectionTags(name: string, role: 'main' | 'vault', existingTags?: string[]): string[] {
  const next = new Set((existingTags || []).map((t) => t.trim().toLowerCase()).filter(Boolean));
  if (role === 'main') {
    next.add(MAIN_ACCOUNT_TAG);
  } else {
    next.add(VAULT_BASE_TAG);
    next.add(getSectionTag(name, 'vault'));
  }
  return Array.from(next);
}

/**
 * Picks a sensible Material Symbol icon from PRESET_SUBVAULT_ICONS for auto-created vaults.
 */
export function suggestVaultIcon(name: string): string {
  const s = (name || '').toLowerCase();
  if (/emergency|rainy|shield|backup|safety/.test(s)) return 'shield_with_heart';
  if (/travel|trip|holiday|vacation|flight|japan|tour/.test(s)) return 'flight_takeoff';
  if (/home|house|bto|hdb|renovat|rent|mortgage/.test(s)) return 'home';
  if (/edu|school|tuition|study|degree|college|uni/.test(s)) return 'school';
  if (/health|medical|hospital|dental|wellness/.test(s)) return 'health_and_beauty';
  if (/car|vehicle|transport|auto|coe/.test(s)) return 'directions_car';
  if (/wedding|luxury|ring|gift|jewel/.test(s)) return 'diamond';
  if (/business|side|startup|tax|gst/.test(s)) return 'storefront';
  if (/baby|child|kid|family/.test(s)) return 'child_care';
  if (/fun|game|hobby|leisure/.test(s)) return 'sports_esports';
  if (/charity|donat|giving|tithe/.test(s)) return 'volunteer_activism';
  return 'savings';
}

/**
 * Detects mirror internal transfers between Main Account and secondary bank vault/account sections
 * (same date, exact same amount, opposite direction).
 * Matches via ANY of:
 *   1. Cross-referenced display names (e.g. Trust "Emergency Funds" <-> "Main Account")
 *   2. Shared bank transfer reference ID (e.g. DBS "FT261019MB80242753")
 *   3. Cross-referenced account numbers (e.g. DBS "271-422199-1:IB" <-> "290-15490-1:IB")
 */
export function pairInternalVaultTransfers(
  transactions: Transaction[],
  sectionAccountNos?: Map<string, string>
): number {
  const mainTxs = transactions.filter((t) => t.bankSectionRole === 'main');
  const vaultTxs = transactions.filter((t) => t.bankSectionRole === 'vault');
  if (mainTxs.length === 0 || vaultTxs.length === 0) return 0;

  const getSearchableText = (t: Transaction) =>
    `${t.title || ''} ${t.description || ''} ${t.note || ''}`.toLowerCase();

  const extractTransferRefs = (text: string): string[] => {
    const matches = text.match(/\bft\d{6}[a-z0-9]{4,}\b/gi) || [];
    return matches.map((m) => m.toLowerCase());
  };

  const usedMainIds = new Set<string>();
  let pairCount = 0;

  for (const vTx of vaultTxs) {
    if (vTx.isInternalTransfer) continue;
    const vaultName = vTx.bankSection || '';
    const vaultNameLower = vaultName.trim().toLowerCase();
    const vaultAcctNo = (sectionAccountNos?.get(vaultName) || '').toLowerCase();
    const vText = getSearchableText(vTx);
    const vRefs = extractTransferRefs(vText);
    const vDir = vTx.vaultDirection || (vTx.type === 'income' ? 'in' : 'out');

    const match = mainTxs.find((mTx) => {
      if (usedMainIds.has(mTx.id) || mTx.isInternalTransfer) return false;
      if (mTx.date !== vTx.date) return false;
      if (Math.abs(Math.abs(mTx.amount) - Math.abs(vTx.amount)) > 0.009) return false;

      const mDir = mTx.vaultDirection || (mTx.type === 'income' ? 'in' : 'out');
      // Must move in opposite directions (out of main -> into vault, or vice versa)
      if (mDir === vDir) return false;

      const mainName = mTx.bankSection || 'Main Account';
      const mainNameLower = mainName.trim().toLowerCase();
      const mainAcctNo = (sectionAccountNos?.get(mainName) || '').toLowerCase();
      const mText = getSearchableText(mTx);

      // Criterion 1: Display name cross-reference (Trust style)
      const mainMentionsVault = Boolean(vaultNameLower && mText.includes(vaultNameLower));
      const vaultMentionsMain = Boolean(
        (mainNameLower && vText.includes(mainNameLower)) ||
        vText.includes('main account')
      );
      if (mainMentionsVault || vaultMentionsMain) return true;

      // Criterion 2: Exact shared funds transfer reference ID (DBS/POSB style)
      if (vRefs.length > 0 && vRefs.some((ref) => mText.includes(ref))) return true;

      // Criterion 3: Cross-referenced account numbers (DBS/POSB style)
      if (vaultAcctNo && mText.includes(vaultAcctNo)) return true;
      if (mainAcctNo && vText.includes(mainAcctNo)) return true;

      return false;
    });

    if (match) {
      usedMainIds.add(match.id);
      pairCount++;
      const pairId = `xfer-${pairCount}-${vTx.date}`;

      // Preserve exact direction within each section BEFORE changing type to 'savings'
      match.vaultDirection = match.vaultDirection || (match.type === 'income' ? 'in' : 'out');
      vTx.vaultDirection = vTx.vaultDirection || (vTx.type === 'income' ? 'in' : 'out');

      match.isInternalTransfer = true;
      match.transferPairId = pairId;
      match.type = 'savings';
      match.category = 'Savings';

      vTx.isInternalTransfer = true;
      vTx.transferPairId = pairId;
      vTx.type = 'savings';
      vTx.category = 'Savings';
    }
  }

  return pairCount;
}

/**
 * Builds summary metadata for each detected bank statement section.
 */
export function buildDetectedSections(
  transactions: Transaction[],
  sectionBalances: Map<string, { openingBalance?: number; closingBalance?: number }>,
  sectionRoles?: Map<string, 'main' | 'vault'>
): DetectedBankSection[] {
  const map = new Map<string, DetectedBankSection>();

  for (const [name, bal] of sectionBalances.entries()) {
    const role: 'main' | 'vault' = sectionRoles?.get(name) ?? (isMainSectionName(name) ? 'main' : 'vault');
    map.set(name, {
      name,
      role,
      slug: getSectionTag(name, role),
      transactionCount: 0,
      externalCount: 0,
      internalTransferCount: 0,
      openingBalance: bal.openingBalance,
      closingBalance: bal.closingBalance,
    });
  }

  for (const tx of transactions) {
    const name = tx.bankSection || 'Main Account';
    const role: 'main' | 'vault' = tx.bankSectionRole || sectionRoles?.get(name) || (isMainSectionName(name) ? 'main' : 'vault');
    let section = map.get(name);
    if (!section) {
      const bal = sectionBalances.get(name);
      section = {
        name,
        role,
        slug: getSectionTag(name, role),
        transactionCount: 0,
        externalCount: 0,
        internalTransferCount: 0,
        openingBalance: bal?.openingBalance,
        closingBalance: bal?.closingBalance,
      };
      map.set(name, section);
    }
    section.transactionCount++;
    if (tx.isInternalTransfer) section.internalTransferCount++;
    else section.externalCount++;
  }

  // Sort Main Account first, then vault sections alphabetically
  return Array.from(map.values()).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'main' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
