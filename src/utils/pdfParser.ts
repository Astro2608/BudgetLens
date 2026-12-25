import * as pdfjsLib from 'pdfjs-dist';
// Vite ?url import creates a local offline URL for the worker script
// @ts-ignore
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
// In-memory module import for guaranteed fail-safe execution (works on file://, password-protected hosts, offline)
// @ts-ignore
import * as pdfjsWorkerModule from 'pdfjs-dist/build/pdf.worker.min.mjs';
import { Transaction, CategoryKey, TransactionType } from '../types/finance';
import { detectCategoryFromTitle } from '../config/categoryConfig';
import { CSVParseResult } from './csvParser';
import {
  parseCleanFinancialAmount,
  normalizeDateUniversal,
  cleanTransactionTitle,
  detectBankTemplateByKeywords
} from './bankTemplates';
import { smartCleanBankTitle } from './localAiService';
import {
  isQuarantinedNoiseLine,
  extractOpeningBalanceFromLine,
  extractSgNarrationTitle,
  healAndReconcileTransactions,
  countUnrecognizedTransactions
} from './pdfAccuracyEngine';
import {
  isMainSectionName,
  parseSectionHeading,
  assignSectionRoles,
  buildSectionTags,
  pairInternalVaultTransfers,
  buildDetectedSections
} from './bankVaultUtils';

// Attach to globalThis so PDF.js fake worker fallback ALWAYS succeeds without network fetch
if (typeof globalThis !== 'undefined') {
  (globalThis as any).pdfjsWorker = pdfjsWorkerModule;
}

// Set offline local worker
if (pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;
}

interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ColumnZone {
  key: 'date' | 'ref' | 'description' | 'fcy' | 'amount' | 'debit' | 'credit' | 'balance';
  label: string;
  minX: number;
  maxX: number;
  centerX: number;
}

interface PdfLine {
  y: number;
  items: TextItem[];
}

interface PageTableSection {
  headerY: number;
  headingY?: number;
  endY: number;
  zones: ColumnZone[];
  sectionName: string;
}

interface HeaderPhrase {
  text: string;
  minX: number;
  maxX: number;
  centerX: number;
}

interface StatementPeriodContext {
  startDate?: Date;
  endDate?: Date;
  fallbackYear: number;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

const DEPOSIT_KEYWORDS = [
  'salary', 'payroll', 'paynow in', 'paynow rec', 'paynow qr',
  'fast / inward', 'fast in', 'inward fast', 'transfer from', 'funds transfer from',
  'giro credit', 'deposit', 'dividend', 'refund', 'reversal', 'reimbursement',
  'interest credit', 'interest earned', 'cash in', 'cash deposit', 'inward remitt',
  'credit adv', 'direct credit', 'interbank giro cr', 'fixed deposit', 'rebate', 'cashback',
  'freelance', 'paycheck', 'imps/inward', 'neft/inward', 'rtgs/inward', 'upi/cr'
];

const WITHDRAWAL_KEYWORDS = [
  'fairprice', 'ntuc', 'grab', 'gojek', 'foodpanda', 'deliveroo', 'starbucks', 'mcdonald',
  'uniqlo', 'shopee', 'lazada', 'amazon', 'singtel', 'starhub', 'm1', 'sp services', 'sp digital',
  'shell', 'esso', 'caltex', 'sinopec', 'din tai fung', 'watsons', 'guardian', 'sephora',
  'supermarket', 'mart', 'restaurant', 'cafe', 'baking', 'coffee', 'bakery', 'transport',
  'simplygo', 'mrt', 'bus', 'taxi', 'petrol', 'fuel', 'insurance', 'rental', 'rent',
  'subscription', 'netflix', 'spotify', 'apple.com', 'google *', 'payment to', 'transfer to',
  'withdraw', 'atm', 'outward fast', 'fee', 'charge', 'tax', 'interest charged', 'card purchase',
  'upi/dr', 'pos purchase'
];

// Table-row date matcher (supports DD Mon with optional year, e.g. Trust Bank "02 Jan")
const DATE_REGEX = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{2,4})?|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/i;

// Strict full-date matcher requiring a year (used by non-table fallback parser to avoid false positives)
const FULL_DATE_REGEX = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/i;

/**
 * Merges adjacent horizontal PDF text spans on the same baseline into logical column header phrases
 * (e.g. "Amount" + "in" + "SGD" -> "Amount in SGD") while keeping distinct columns separated.
 */
function groupHeaderPhrases(items: TextItem[]): HeaderPhrase[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const phrases: HeaderPhrase[] = [];

  for (const item of sorted) {
    const clean = item.str.trim();
    if (!clean) continue;
    const itemMinX = item.x;
    const itemMaxX = item.x + (item.width || 0);
    const maxGap = Math.max(8, (item.height || 9) * 0.9);
    const prev = phrases[phrases.length - 1];

    if (prev && itemMinX - prev.maxX <= maxGap) {
      prev.text = `${prev.text} ${clean}`.replace(/\s+/g, ' ').trim();
      prev.maxX = Math.max(prev.maxX, itemMaxX);
      prev.centerX = (prev.minX + prev.maxX) / 2;
    } else {
      phrases.push({
        text: clean,
        minX: itemMinX,
        maxX: itemMaxX,
        centerX: (itemMinX + itemMaxX) / 2
      });
    }
  }

  return phrases;
}

/**
 * Extracts statement period / year context from cover metadata so yearless dates like "02 Jan"
 * resolve to the true statement year (including cross-year periods like Dec 2025 - Jan 2026).
 */
function extractStatementPeriod(fullText: string): StatementPeriodContext {
  const parseTextDate = (s: string): Date | undefined => {
    const m = s.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})$/);
    if (!m) return undefined;
    const day = parseInt(m[1], 10);
    const month = MONTH_INDEX[m[2].toLowerCase()];
    const year = parseInt(m[3], 10);
    if (month === undefined || isNaN(day) || isNaN(year)) return undefined;
    return new Date(year, month, day);
  };

  // Match "Statement period 1 Jan 2026 - 31 Jan 2026"
  const periodMatch = fullText.match(
    /statement\s+period\s*:?\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\s*(?:[-–—]|to)\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i
  );
  if (periodMatch) {
    const startDate = parseTextDate(periodMatch[1]);
    const endDate = parseTextDate(periodMatch[2]);
    if (startDate && endDate) {
      return { startDate, endDate, fallbackYear: endDate.getFullYear() };
    }
  }

  // Fallback: "Statement date 3 Feb 2026"
  const stmtDateMatch = fullText.match(
    /statement\s+date\s*:?\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i
  );
  if (stmtDateMatch) {
    const parsed = parseTextDate(stmtDateMatch[1]);
    if (parsed) {
      return { fallbackYear: parsed.getFullYear() };
    }
  }

  return { fallbackYear: new Date().getFullYear() };
}

/**
 * Resolves the best year for a potentially yearless date (e.g. "15 Dec" in a Dec 2025 - Jan 2026 period).
 */
function inferYearForDate(rawDate: string, period: StatementPeriodContext): number {
  const m = rawDate.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})/i);
  if (m && period.startDate && period.endDate) {
    const startYear = period.startDate.getFullYear();
    const endYear = period.endDate.getFullYear();
    if (startYear !== endYear) {
      const monthIdx = MONTH_INDEX[m[2].toLowerCase()];
      if (monthIdx !== undefined) {
        return monthIdx >= period.startDate.getMonth() ? startYear : endYear;
      }
    }
  }
  return period.fallbackYear;
}

/**
 * Detects table column header zones on a single horizontal PDF line.
 */
function detectHeaderZonesOnLine(line: PdfLine): ColumnZone[] | null {
  const phrases = groupHeaderPhrases(line.items);
  const lineText = phrases.map((p) => p.text.toLowerCase()).join(' ');

  const hasDateWord = lineText.includes('date') || lineText.includes('txn dt');
  const hasRefWord =
    lineText.includes('transaction id') ||
    lineText.includes('txn id') ||
    lineText.includes('chq') ||
    lineText.includes('ref') ||
    lineText.includes('cheque');
  const hasNarrationWord =
    lineText.includes('remarks') ||
    lineText.includes('remark') ||
    lineText.includes('narration') ||
    lineText.includes('description') ||
    lineText.includes('particulars') ||
    lineText.includes('details');
  const hasDebitWord =
    lineText.includes('withdrawal') ||
    lineText.includes('debit') ||
    lineText.includes('paid out') ||
    lineText.includes('money out');
  const hasCreditWord =
    lineText.includes('deposit') ||
    lineText.includes('credit') ||
    lineText.includes('paid in') ||
    lineText.includes('money in');
  const hasAmountWord = lineText.includes('amount');
  const hasBalWord = lineText.includes('balance') || lineText.includes('bal');

  // If at least 3 column keywords appear on the same horizontal line, it's a table header
  const headerMatches = [
    hasDateWord,
    hasRefWord,
    hasNarrationWord,
    hasAmountWord,
    hasDebitWord,
    hasCreditWord,
    hasBalWord
  ].filter(Boolean).length;

  // Also treat Date + Description + Amount/FCY/SGD (e.g. Trust Bank 4-col table) cleanly
  if (headerMatches < 3) return null;

  let dateX = -1;
  let refX = -1;
  let descX = -1;
  let fcyX = -1;
  let amountX = -1;
  let debitX = -1;
  let creditX = -1;
  let balanceX = -1;

  phrases.forEach((phrase) => {
    const s = phrase.text.toLowerCase().trim();
    const midX = phrase.centerX;
    if (s.includes('date') || s.includes('txn dt')) dateX = midX;
    else if (s.includes('chq') || s.includes('ref') || s.includes('cheque') || s.includes('transaction id') || s.includes('txn id')) refX = midX;
    else if (s.includes('narration') || s.includes('particular') || s.includes('desc') || s.includes('detail') || s.includes('remark')) descX = midX;
    else if (s.includes('withdrawal') || s.includes('debit') || s.includes('paid out') || s.includes('money out')) debitX = midX;
    else if (s.includes('deposit') || s.includes('credit') || s.includes('paid in') || s.includes('money in')) creditX = midX;
    else if (s.includes('fcy') || s.includes('foreign')) fcyX = midX;
    else if (s.includes('amount')) amountX = midX;
    else if (s.includes('balance') || s.includes('bal')) balanceX = midX;
  });

  const cols: { key: ColumnZone['key']; label: string; x: number }[] = [];
  if (dateX !== -1) cols.push({ key: 'date', label: 'Date', x: dateX });
  if (refX !== -1) cols.push({ key: 'ref', label: 'Ref No', x: refX });
  if (descX !== -1) cols.push({ key: 'description', label: 'Description', x: descX });
  if (fcyX !== -1) cols.push({ key: 'fcy', label: 'Amount (FCY)', x: fcyX });
  if (amountX !== -1) cols.push({ key: 'amount', label: 'Amount', x: amountX });
  if (debitX !== -1) cols.push({ key: 'debit', label: 'Debit', x: debitX });
  if (creditX !== -1) cols.push({ key: 'credit', label: 'Credit', x: creditX });
  if (balanceX !== -1) cols.push({ key: 'balance', label: 'Balance', x: balanceX });

  cols.sort((a, b) => a.x - b.x);
  if (cols.length < 3) return null;

  return cols.map((col, idx) => {
    const prevCol = cols[idx - 1];
    const nextCol = cols[idx + 1];
    const minX = prevCol ? (prevCol.x + col.x) / 2 : 0;
    const maxX = nextCol ? (col.x + nextCol.x) / 2 : 9999;
    return {
      key: col.key,
      label: col.label,
      minX,
      maxX,
      centerX: col.x
    };
  });
}

/**
 * Finds the section/account heading line directly above a detected table header
 * (e.g. "Main Account", "Emergency Funds", "Japan Trip") while skipping page headers & previous rows.
 */
function findSectionHeadingAbove(
  lines: PdfLine[],
  headerIdx: number,
  fallbackName: string
): { name: string; accountNo?: string; headingY?: number } {
  const PAGE_CHROME_RX =
    /^(?:trust\s+bank\s+singapore|gst\s+reg\s+no|transaction\s+details|activity\s+summary|important\s+notice|deposit\s+insurance|savings\s+account\s+by\s+trust|deposits|page\s+\d+(?:\s*of\s*\d+)?)/i;
  const ROW_LIKE_RX =
    /\b(?:previous\s+balance|closing\s+balance|opening\s+balance|balance\s+brought\s+forward|balance\s+carried\s+forward)\b/i;

  for (let i = headerIdx - 1; i >= Math.max(0, headerIdx - 4); i--) {
    const candidate = lines[i].items.map((it) => it.str.trim()).join(' ').replace(/\s+/g, ' ').trim();
    if (!candidate || candidate.length < 2 || candidate.length > 90) continue;
    if (PAGE_CHROME_RX.test(candidate)) continue;
    if (ROW_LIKE_RX.test(candidate)) break;
    // Skip data rows (dates or ending currency figures)
    if (DATE_REGEX.test(candidate)) break;
    if (/\d+\.\d{2}$/.test(candidate)) break;
    const parsed = parseSectionHeading(candidate);
    return { name: parsed.displayName, accountNo: parsed.accountNo, headingY: lines[i].y };
  }

  return { name: fallbackName };
}

/**
 * Extracts closing balance from a "Closing balance" or "Total Balance Carried Forward" line.
 */
function extractClosingBalanceFromLine(lineText: string, lineTokens: string[]): number | undefined {
  if (!/\b(?:closing\s+balance|total\s+balance\s+carried\s+forward)\b/i.test(lineText)) return undefined;
  for (let i = lineTokens.length - 1; i >= 0; i--) {
    const tok = lineTokens[i].trim();
    if (!/\d/.test(tok)) continue;
    const parsed = parseCleanFinancialAmount(tok);
    if (/\d+\.\d{2}/.test(tok) || parsed.amount > 0) return parsed.amount;
  }
  return undefined;
}

export async function parseBankPDF(file: File): Promise<CSVParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const parsedList: Transaction[] = [];
  let totalIncome = 0;
  let totalExpense = 0;

  const extractedRawRows: string[][] = [];
  const rawColumnLabels = ['Date', 'Ref / Chq No', 'Description / Narration', 'Amount', 'Withdrawal (Debit)', 'Deposit (Credit)', 'Closing Balance'];

  // Opening balance seed from "Balance Brought Forward" / "Previous balance" line (Main Account)
  let openingBalance: number | undefined;
  const sectionBalances = new Map<string, { openingBalance?: number; closingBalance?: number }>();
  const sectionAccountNos = new Map<string, string>();
  const orderedSectionNames: string[] = [];

  const registerSection = (name: string, accountNo?: string) => {
    if (name && !orderedSectionNames.includes(name)) {
      orderedSectionNames.push(name);
    }
    if (name && accountNo && !sectionAccountNos.has(name)) {
      sectionAccountNos.set(name, accountNo);
    }
  };

  const recordSectionBalance = (sectionName: string, kind: 'opening' | 'closing', value: number) => {
    const existing = sectionBalances.get(sectionName) || {};
    if (kind === 'opening' && existing.openingBalance === undefined) existing.openingBalance = value;
    if (kind === 'closing') existing.closingBalance = value;
    sectionBalances.set(sectionName, existing);
  };

  // PASS 1: Extract horizontal lines across all pages and detect ALL table sections on every page
  const pages: { pageNum: number; lineMap: PdfLine[]; tables: PageTableSection[] }[] = [];
  let fullPdfText = '';
  let lastSeenSectionName = 'Main Account';

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const items = textContent.items as any[];

    if (!items || items.length === 0) continue;

    const lineMap: PdfLine[] = [];

    items.forEach((it) => {
      const str = (it.str || '').trim();
      if (!str) return;
      const x = it.transform[4];
      const y = Math.round(it.transform[5]);
      const width = it.width || 0;
      const height = it.height || 0;

      const existingLine = lineMap.find((l) => Math.abs(l.y - y) <= 3.5);
      if (existingLine) {
        existingLine.items.push({ str: it.str, x, y, width, height });
      } else {
        lineMap.push({ y, items: [{ str: it.str, x, y, width, height }] });
      }
    });

    // Sort lines top-to-bottom (descending Y) and build reading-order text
    lineMap.sort((a, b) => b.y - a.y);
    lineMap.forEach((line) => {
      line.items.sort((a, b) => a.x - b.x);
      fullPdfText += ' ' + line.items.map((i) => i.str.trim()).join(' ');
    });

    // Detect ALL table headers on this page (supports multi-section pages like Trust Main + Emergency Funds!)
    const tables: PageTableSection[] = [];
    for (let idx = 0; idx < lineMap.length; idx++) {
      const detected = detectHeaderZonesOnLine(lineMap[idx]);
      if (detected) {
        const heading = findSectionHeadingAbove(lineMap, idx, lastSeenSectionName);
        lastSeenSectionName = heading.name;
        registerSection(heading.name, heading.accountNo);
        tables.push({
          headerY: lineMap[idx].y,
          headingY: heading.headingY,
          endY: -Infinity,
          zones: detected,
          sectionName: heading.name
        });
      }
    }

    // Bound each table's bottom Y to the next table's heading (or header) on the same page
    for (let t = 0; t < tables.length - 1; t++) {
      const next = tables[t + 1];
      tables[t].endY = (next.headingY ?? next.headerY) + 1;
    }

    pages.push({ pageNum, lineMap, tables });
  }

  // Detect bank template & statement period across the entire document
  const matchedTemplate = detectBankTemplateByKeywords(fullPdfText);
  const statementPeriod = extractStatementPeriod(fullPdfText);
  const hasAnyTableHeader = pages.some((p) => p.tables.length > 0);

  let activeZones: ColumnZone[] = [];
  let activeSectionName = 'Main Account';

  const processLine = (line: PdfLine, zones: ColumnZone[], sectionName: string) => {
    const sectionRole: 'main' | 'vault' = isMainSectionName(sectionName) ? 'main' : 'vault';
    const fullLineText = line.items.map((i) => i.str.trim()).join(' ');
    const lineTokenStrings = line.items.map((i) => i.str.trim()).filter(Boolean);

    // Capture per-section opening/closing balances BEFORE quarantining noise lines
    const openSeed = extractOpeningBalanceFromLine(fullLineText, lineTokenStrings, matchedTemplate?.id);
    if (openSeed !== undefined) {
      recordSectionBalance(sectionName, 'opening', openSeed);
      if (sectionRole === 'main' && openingBalance === undefined) {
        openingBalance = openSeed;
      }
      return;
    }

    const closeSeed = extractClosingBalanceFromLine(fullLineText, lineTokenStrings);
    if (closeSeed !== undefined) {
      recordSectionBalance(sectionName, 'closing', closeSeed);
      return;
    }

    // MODULE A: Quarantine known noise lines (page headers, account labels, section pills)
    if (isQuarantinedNoiseLine(fullLineText, matchedTemplate?.id)) {
      return;
    }

    // Spatial table parser
    if (zones.length >= 3) {
      const cellMap: Record<string, string[]> = {
        date: [],
        ref: [],
        description: [],
        fcy: [],
        amount: [],
        debit: [],
        credit: [],
        balance: []
      };

      line.items.forEach((item) => {
        const itemMidX = item.x + (item.width || 0) / 2;
        const matchedZone = zones.find((z) => itemMidX >= z.minX && itemMidX < z.maxX);
        if (matchedZone) {
          cellMap[matchedZone.key].push(item.str.trim());
        } else {
          let closest = zones[0];
          let minDist = Math.abs(itemMidX - closest.centerX);
          for (let i = 1; i < zones.length; i++) {
            const d = Math.abs(itemMidX - zones[i].centerX);
            if (d < minDist) {
              minDist = d;
              closest = zones[i];
            }
          }
          cellMap[closest.key].push(item.str.trim());
        }
      });

      const rowDateStr = cellMap.date.join(' ').trim();
      const rowRefStr = cellMap.ref.join(' ').trim();
      const rowDescStr = cellMap.description.join(' ').trim();
      const rowFcyStr = cellMap.fcy.join(' ').trim();
      const rowAmountStr = cellMap.amount.join(' ').trim();
      const rowDebitStr = cellMap.debit.join(' ').trim();
      const rowCreditStr = cellMap.credit.join(' ').trim();
      const rowBalanceStr = cellMap.balance.join(' ').trim();

      const combinedRowText = `${rowDateStr} ${rowRefStr} ${rowDescStr}`.toLowerCase();
      if (
        combinedRowText.includes('balance brought forward') ||
        combinedRowText.includes('balance carried forward') ||
        combinedRowText.includes('total balance carried forward') ||
        combinedRowText.includes('previous balance') ||
        combinedRowText.includes('closing balance') ||
        combinedRowText.includes('opening balance') ||
        combinedRowText.includes('account summary') ||
        combinedRowText.includes('summary of currency')
      ) {
        return;
      }

      const dateMatch = rowDateStr.match(DATE_REGEX);
      const hasDate = Boolean(dateMatch);
      const debitParsed = parseCleanFinancialAmount(rowDebitStr);
      const creditParsed = parseCleanFinancialAmount(rowCreditStr);
      const amountParsed = parseCleanFinancialAmount(rowAmountStr);
      const balanceParsed = parseCleanFinancialAmount(rowBalanceStr);

      const hasValidAmount = debitParsed.amount > 0 || creditParsed.amount > 0 || amountParsed.amount > 0;

      if (hasDate && hasValidAmount) {
        const rawDateToken = dateMatch ? dateMatch[0] : rowDateStr;
        const inferredYear = inferYearForDate(rawDateToken, statementPeriod);
        const validDate = normalizeDateUniversal(rawDateToken, inferredYear);

        let amount = 0;
        let txType: TransactionType = 'expense';

        if (creditParsed.amount > 0) {
          amount = creditParsed.amount;
          txType = 'income';
        } else if (debitParsed.amount > 0) {
          amount = debitParsed.amount;
          txType = 'expense';
        } else if (amountParsed.amount > 0) {
          amount = amountParsed.amount;
          if (amountParsed.isCR) {
            txType = 'income';
          } else if (amountParsed.isDR) {
            txType = 'expense';
          } else if (matchedTemplate?.id === 'trust_bank_sg') {
            txType = 'expense';
          } else {
            const combinedText = `${rowDescStr} ${rowRefStr}`.toLowerCase();
            if (DEPOSIT_KEYWORDS.some((kw) => combinedText.includes(kw))) {
              txType = 'income';
            } else {
              txType = 'expense';
            }
          }
        }

        const rawNarration = rowDescStr || rowRefStr;
        const isSgBank = matchedTemplate?.currency === 'SGD' || !matchedTemplate;
        let title: string;
        let fxNote = rowFcyStr ? `FX: ${rowFcyStr}` : '';
        let txRef = '';

        if (isSgBank && rawNarration && matchedTemplate?.id !== 'trust_bank_sg') {
          const narrationLines = rawNarration
            .split(/\s*\|\s*/)
            .map((s) => s.trim())
            .filter(Boolean);
          const extracted = extractSgNarrationTitle(narrationLines, txType);
          title = extracted.rawTitle;
          if (!fxNote) fxNote = extracted.note;
          txRef = extracted.ref;
        } else {
          title = rawNarration;
        }

        const originalTitle = rawNarration;

        title = matchedTemplate?.id === 'trust_bank_sg'
          ? title.trim()
          : smartCleanBankTitle(title);

        if (matchedTemplate?.titleExtractors) {
          title = cleanTransactionTitle(title, matchedTemplate.titleExtractors);
        }

        if (!title || title.length < 2) {
          title = txType === 'income' ? `Inward Bank Transfer (${validDate})` : `Bank Payment (${validDate})`;
        }

        let category: CategoryKey = 'General';
        if (txType === 'income') {
          category = 'Salary';
        } else {
          category = detectCategoryFromTitle(title);
        }

        const runningBalance =
          rowBalanceStr && /\d/.test(rowBalanceStr)
            ? balanceParsed.isDR && balanceParsed.rawNumeric >= 0
              ? -balanceParsed.amount
              : balanceParsed.rawNumeric
            : undefined;

        const noteFragments = [`PDF e-Statement (${file.name})`, `Section: ${sectionName}`, `Original: ${originalTitle}`];
        if (fxNote) noteFragments.push(fxNote);
        if (txRef) noteFragments.push(`Ref: ${txRef}`);
        const txNote = noteFragments.join('\n');

        // Push exact 7-column raw row aligned to rawColumnLabels for user-assisted Column Mapper
        extractedRawRows.push([
          validDate,
          rowRefStr || txRef,
          rawNarration,
          rowAmountStr,
          rowDebitStr,
          rowCreditStr,
          rowBalanceStr
        ]);

        // Attach durable section metadata & permanent tags ("main-account" or "vault" + "vault-<name>")
        const tags = buildSectionTags(sectionName, sectionRole);

        parsedList.push({
          id: `pdf-${Date.now()}-${parsedList.length}`,
          date: validDate,
          title,
          description: originalTitle || undefined,
          amount,
          type: txType,
          category,
          isRecurring: false,
          note: txNote,
          source: file.name,
          runningBalance,
          tags,
          bankSection: sectionName,
          bankSectionRole: sectionRole,
          vaultDirection: txType === 'income' ? 'in' : 'out'
        });
        return;
      }

      // Multi-line narration continuation (only append to last tx from the SAME section!)
      if (!hasDate && rowDescStr && parsedList.length > 0 && debitParsed.amount === 0 && creditParsed.amount === 0 && amountParsed.amount === 0) {
        const lastTx = parsedList[parsedList.length - 1];
        if (lastTx.bankSection === sectionName && rowDescStr.length > 2 && !rowDescStr.toLowerCase().includes('page')) {
          if (lastTx.description && !lastTx.description.includes(rowDescStr)) {
            lastTx.description = `${lastTx.description} | ${rowDescStr}`;
          } else if (!lastTx.description) {
            lastTx.description = rowDescStr;
          }
          const isSgBank = matchedTemplate?.currency === 'SGD' || !matchedTemplate;
          if (isSgBank && matchedTemplate?.id !== 'trust_bank_sg' && lastTx.description) {
            const accumulatedLines = lastTx.description
              .split(/\s*\|\s*/)
              .map((s) => s.trim())
              .filter(Boolean);
            const extracted = extractSgNarrationTitle(accumulatedLines, lastTx.type);
            const reClean = smartCleanBankTitle(extracted.rawTitle);
            if (reClean && reClean.length >= 2) {
              lastTx.title = reClean;
            }
            if (extracted.note && !lastTx.note?.includes(extracted.note)) {
              lastTx.note = `${lastTx.note}\n${extracted.note}`;
            }
            if (extracted.ref && !lastTx.note?.includes(extracted.ref)) {
              lastTx.note = `${lastTx.note}\nRef: ${extracted.ref}`;
            }
          } else if (!lastTx.title.includes(rowDescStr)) {
            lastTx.title = `${lastTx.title} ${rowDescStr}`.trim();
          }
        }
        return;
      }

      return;
    }

    // 3. Fallback Heuristic Line Parser (ONLY for PDFs without any detectable table headers)
    const fallbackDateMatch = fullLineText.match(FULL_DATE_REGEX);
    if (!fallbackDateMatch) return;

    const amountsFound: { raw: string; amount: number; isCR: boolean; isDR: boolean; x: number }[] = [];
    line.items.forEach((item) => {
      const itemStr = item.str.trim();
      const letterCount = (itemStr.match(/[a-zA-Z]/g) || []).length;
      if (letterCount > 3 && !itemStr.toUpperCase().includes('(CR)') && !itemStr.toUpperCase().includes('(DR)')) {
        return;
      }
      const parsed = parseCleanFinancialAmount(itemStr);
      if (parsed.amount > 0) {
        amountsFound.push({
          raw: itemStr,
          amount: parsed.amount,
          isCR: parsed.isCR,
          isDR: parsed.isDR,
          x: item.x
        });
      }
    });

    if (amountsFound.length === 0) return;

    const inferredYear = inferYearForDate(fallbackDateMatch[0], statementPeriod);
    const date = normalizeDateUniversal(fallbackDateMatch[0], inferredYear);

    amountsFound.sort((a, b) => a.x - b.x);
    let runningBalance: number | undefined;
    let txAmountObj = amountsFound[0];

    if (amountsFound.length >= 2) {
      runningBalance = amountsFound[amountsFound.length - 1].amount;
      txAmountObj = amountsFound[amountsFound.length - 2];
    }

    const amount = txAmountObj.amount;
    const lowerLineText = fullLineText.toLowerCase();

    const hasDepositKeyword = DEPOSIT_KEYWORDS.some((kw) => lowerLineText.includes(kw));
    const hasWithdrawalKeyword = WITHDRAWAL_KEYWORDS.some((kw) => lowerLineText.includes(kw));

    let isIncome = false;
    if (hasWithdrawalKeyword && !hasDepositKeyword) {
      isIncome = false;
    } else if (hasDepositKeyword && !hasWithdrawalKeyword) {
      isIncome = true;
    } else if (txAmountObj.isCR && !txAmountObj.isDR) {
      isIncome = true;
    } else if (txAmountObj.isDR) {
      isIncome = false;
    }

    const txType: TransactionType = isIncome ? 'income' : 'expense';

    let description = fullLineText.replace(fallbackDateMatch[0], '');
    amountsFound.forEach((a) => {
      description = description.replace(a.raw, '');
    });

    description = description
      .replace(/SGD|USD|INR|EUR|GBP|JPY|AUD|CAD|MYR|CNY|₹|€|£|¥|\$|RM/gi, '')
      .replace(/\((?:CR|DR|\+|-)\)/gi, '')
      .replace(/\b(?:CR|DR)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const originalFallbackTitle = description;

    if (matchedTemplate && matchedTemplate.titleExtractors) {
      description = cleanTransactionTitle(description, matchedTemplate.titleExtractors);
    }

    if (!description || description.length < 1) {
      description = isIncome ? `Inward Bank Transfer (${date})` : `Bank Payment (${date})`;
    }

    const category: CategoryKey = isIncome ? 'Salary' : detectCategoryFromTitle(description);

    extractedRawRows.push([
      date,
      '',
      description,
      txAmountObj.raw,
      isIncome ? '' : String(amount),
      isIncome ? String(amount) : '',
      runningBalance ? String(runningBalance) : ''
    ]);

    parsedList.push({
      id: `pdf-${Date.now()}-${parsedList.length}`,
      date,
      title: description,
      amount,
      type: txType,
      category,
      isRecurring: false,
      note: `PDF e-Statement (${file.name})\nOriginal: ${originalFallbackTitle}`,
      source: file.name,
      runningBalance,
      tags: buildSectionTags(sectionName, sectionRole),
      bankSection: sectionName,
      bankSectionRole: sectionRole,
      vaultDirection: isIncome ? 'in' : 'out'
    });
  };

  // PASS 2: Process every table section across all pages strictly inside its vertical bounds
  const TRAILING_INFO_PAGE_RX = /\b(?:messages\s+for\s+you|for\s+your\s+information|deposit\s+insurance\s+scheme)\b/i;
  let seenAnyTablePage = false;

  for (const pageData of pages) {
    if (pageData.tables.length > 0) {
      seenAnyTablePage = true;
      for (const table of pageData.tables) {
        activeZones = table.zones;
        activeSectionName = table.sectionName;
        for (const line of pageData.lineMap) {
          if (line.y >= table.headerY - 2) continue;
          if (line.y <= table.endY) continue;
          processLine(line, table.zones, table.sectionName);
        }
      }
      continue;
    }

    // Never run loose fallback line parsing on cover/summary pages when the PDF has real tables elsewhere
    if (hasAnyTableHeader && activeZones.length < 3) {
      continue;
    }

    // Stop reading trailing legal/disclaimer pages (e.g. DBS Pages 8-9 "Messages For You")
    if (seenAnyTablePage) {
      const pageText = pageData.lineMap
        .map((l) => l.items.map((it) => it.str.trim()).join(' '))
        .join(' ');
      if (TRAILING_INFO_PAGE_RX.test(pageText)) {
        break;
      }
    }

    for (const line of pageData.lineMap) {
      processLine(line, activeZones, activeSectionName);
    }
  }

  if (parsedList.length === 0) {
    throw new Error(
      'Could not detect structured transaction tables in this PDF. Please ensure the statement is an official digital bank e-statement (not a scanned image).'
    );
  }

  // Assign durable 'main' vs 'vault' roles across discovered sections
  // (e.g. Trust: Main Account -> main, Emergency Funds -> vault;
  //       DBS:   POSB eEveryday Savings Account -> main, My Account (BAT Account) -> vault)
  const discoveredNames = [
    ...orderedSectionNames,
    ...parsedList.map((t) => t.bankSection || 'Main Account')
  ];
  const sectionRoles = assignSectionRoles(discoveredNames);

  parsedList.forEach((tx) => {
    const secName = tx.bankSection || 'Main Account';
    const role = sectionRoles.get(secName) ?? (isMainSectionName(secName) ? 'main' : 'vault');
    tx.bankSectionRole = role;
    // Rebuild durable source tags cleanly using resolved role (drops stale 'vault'/'main-account' guesses)
    const preserved = (tx.tags || []).filter(
      (tg) => tg !== 'main-account' && tg !== 'vault' && !tg.startsWith('vault-')
    );
    tx.tags = buildSectionTags(secName, role, preserved);
  });

  // MODULE C: Per-section Mathematical Self-Healing Reconciler
  // Reconciles each account's running balance chain independently so switching from
  // POSB (e.g. 2,115.15) to My Account (e.g. 6.13) never raises a false mismatch.
  const sectionGroups = new Map<string, Transaction[]>();
  parsedList.forEach((tx) => {
    const secName = tx.bankSection || 'Main Account';
    const arr = sectionGroups.get(secName) || [];
    arr.push(tx);
    sectionGroups.set(secName, arr);
  });

  let totalRowsVerified = 0;
  let allVerified = true;
  const combinedDiscrepancies: Array<{
    rowIndex: number;
    date: string;
    expectedBalance: number;
    actualBalance: number;
    diff: number;
  }> = [];
  let mainOpeningBalance: number | undefined = openingBalance;
  let mainClosingBalance: number | undefined;

  for (const [secName, secTxs] of sectionGroups.entries()) {
    const secOpen = sectionBalances.get(secName)?.openingBalance;
    const res = healAndReconcileTransactions(secTxs, secOpen);
    totalRowsVerified += res.reconciliation.totalRowsVerified;
    if (!res.reconciliation.is100PercentVerified) {
      allVerified = false;
    }
    res.reconciliation.discrepancies.forEach((d) => {
      const globalIdx = parsedList.indexOf(secTxs[d.rowIndex]);
      combinedDiscrepancies.push({
        ...d,
        rowIndex: globalIdx >= 0 ? globalIdx : d.rowIndex,
      });
    });
    if (sectionRoles.get(secName) === 'main') {
      if (mainOpeningBalance === undefined) mainOpeningBalance = secOpen;
      mainClosingBalance = res.reconciliation.closingBalance;
    }
  }

  const reconciliation = {
    is100PercentVerified: allVerified,
    openingBalance: mainOpeningBalance,
    closingBalance: mainClosingBalance,
    totalRowsVerified,
    discrepancies: combinedDiscrepancies,
  };
  const balanceDiscrepancyCount = combinedDiscrepancies.length;
  const healedList = parsedList;

  // Keep vaultDirection in sync after any self-healing income/expense flips
  healedList.forEach((tx) => {
    if (tx.type === 'income') tx.vaultDirection = 'in';
    else if (tx.type === 'expense') tx.vaultDirection = 'out';
  });

  // Pair mirrored internal transfers between Main Account and Vault sections
  // (runs AFTER per-section balance reconciliation so balance chains remain exact!)
  pairInternalVaultTransfers(healedList, sectionAccountNos);

  // Build detected section summary for auto-vault mapping in Review Statement
  const detectedSections = buildDetectedSections(healedList, sectionBalances, sectionRoles);

  // Compute unrecognizedCount AFTER healing and pairing
  const unrecognizedCount = countUnrecognizedTransactions(healedList);

  // Calculate final external totals (excluding internal vault transfers so nothing double-counts!)
  healedList.forEach((t) => {
    if (t.isInternalTransfer || t.type === 'savings') return;
    if (t.type === 'income') totalIncome += t.amount;
    else totalExpense += t.amount;
  });

  return {
    fileName: file.name,
    transactions: healedList,
    totalIncome,
    totalExpense,
    unrecognizedCount,
    rawColumns: rawColumnLabels,
    rawRows: extractedRawRows,
    balanceDiscrepancyCount,
    reconciliation,
    detectedSections
  };
}
