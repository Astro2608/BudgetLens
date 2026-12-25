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

export async function parseBankPDF(file: File): Promise<CSVParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const parsedList: Transaction[] = [];
  let totalIncome = 0;
  let totalExpense = 0;

  const extractedRawRows: string[][] = [];
  const rawColumnLabels = ['Date', 'Ref / Chq No', 'Description / Narration', 'Amount', 'Withdrawal (Debit)', 'Deposit (Credit)', 'Closing Balance'];

  // Opening balance seed from "Balance Brought Forward" / "Previous balance" line
  let openingBalance: number | undefined;

  // PASS 1: Extract horizontal lines across all pages and detect global metadata & headers
  const pages: { pageNum: number; lineMap: PdfLine[]; headerY: number; zones: ColumnZone[] | null }[] = [];
  let fullPdfText = '';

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

    let headerY = -1;
    let zones: ColumnZone[] | null = null;
    for (const line of lineMap) {
      const detected = detectHeaderZonesOnLine(line);
      if (detected) {
        headerY = line.y;
        zones = detected;
        break;
      }
    }

    pages.push({ pageNum, lineMap, headerY, zones });
  }

  // Detect bank template & statement period across the entire document (not just page 1!)
  const matchedTemplate = detectBankTemplateByKeywords(fullPdfText);
  const statementPeriod = extractStatementPeriod(fullPdfText);
  const hasAnyTableHeader = pages.some((p) => p.zones !== null);

  let detectedZones: ColumnZone[] = [];

  // PASS 2: Parse transaction rows using global template + discovered table zones
  for (const pageData of pages) {
    if (pageData.zones) {
      detectedZones = pageData.zones;
    }

    // Never run loose fallback line parsing on cover/summary pages when the PDF has a real table elsewhere
    if (hasAnyTableHeader && detectedZones.length < 3) {
      continue;
    }

    const pageHeaderY = pageData.headerY;

    pageData.lineMap.forEach((line) => {
      // Ignore header line and any metadata lines placed above the table header
      if (pageHeaderY !== -1 && line.y >= pageHeaderY - 2) {
        return;
      }

      const fullLineText = line.items.map((i) => i.str.trim()).join(' ');

      // MODULE A: Quarantine known noise lines (page headers, account labels, section pills)
      if (isQuarantinedNoiseLine(fullLineText, matchedTemplate?.id)) {
        return;
      }

      // MODULE B: Detect "Balance Brought Forward" / "Previous balance" seed
      const lineTokenStrings = line.items.map((i) => i.str.trim()).filter(Boolean);
      const seed = extractOpeningBalanceFromLine(fullLineText, lineTokenStrings, matchedTemplate?.id);
      if (seed !== undefined) {
        if (openingBalance === undefined) {
          openingBalance = seed;
        }
        return; // Balance header row — never a transaction
      }

      // If we have spatial zones established, bucket tokens into table columns
      if (detectedZones.length >= 3) {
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
          const matchedZone = detectedZones.find((z) => itemMidX >= z.minX && itemMidX < z.maxX);
          if (matchedZone) {
            cellMap[matchedZone.key].push(item.str.trim());
          } else {
            let closest = detectedZones[0];
            let minDist = Math.abs(itemMidX - closest.centerX);
            for (let i = 1; i < detectedZones.length; i++) {
              const d = Math.abs(itemMidX - detectedZones[i].centerX);
              if (d < minDist) {
                minDist = d;
                closest = detectedZones[i];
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
        // Ignore balance headers, summaries, or footers (including date-prefixed rows like "01 Jan Previous balance")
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
              // Trust Bank convention: explicit '+' marks inflows; unsigned entries are always outflows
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

          // MODULE E: SG multi-line narration title extractor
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

          const runningBalance = balanceParsed.amount > 0 ? balanceParsed.amount : undefined;

          const noteFragments = [`PDF e-Statement (${file.name})`, `Original: ${originalTitle}`];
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
            runningBalance
          });
          return;
        }

        // Multi-line narration continuation:
        if (!hasDate && rowDescStr && parsedList.length > 0 && debitParsed.amount === 0 && creditParsed.amount === 0 && amountParsed.amount === 0) {
          const lastTx = parsedList[parsedList.length - 1];
          if (rowDescStr.length > 2 && !rowDescStr.toLowerCase().includes('page')) {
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

        // When table columns are detected, don't let unmatched table lines bleed into the loose fallback parser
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

      // Push 7-column aligned row matching rawColumnLabels:
      // ['Date', 'Ref / Chq No', 'Description / Narration', 'Amount', 'Withdrawal (Debit)', 'Deposit (Credit)', 'Closing Balance']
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
        runningBalance
      });
    });
  }

  if (parsedList.length === 0) {
    throw new Error(
      'Could not detect structured transaction tables in this PDF. Please ensure the statement is an official digital bank e-statement (not a scanned image).'
    );
  }

  // MODULE C: Mathematical Self-Healing Reconciler
  // Corrects income/expense misclassifications using the running balance equation,
  // then flags any remaining genuine discrepancies.
  const {
    transactions: healedList,
    reconciliation,
    balanceDiscrepancyCount
  } = healAndReconcileTransactions(parsedList, openingBalance);

  // Compute unrecognizedCount AFTER healing (type may have changed from income→expense)
  const unrecognizedCount = countUnrecognizedTransactions(healedList);

  // Calculate final totals (post-healing, so income/expense totals are correct)
  healedList.forEach((t) => {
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
    reconciliation
  };
}
