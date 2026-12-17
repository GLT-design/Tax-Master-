import * as XLSX from 'xlsx';
import {
  AccountGroup,
  AccountingAuditFinding,
  AccountingCompletionMeta,
  AccountingVoucher,
  AppState,
  BankAccountRecord,
  BankReconciliationSnapshot,
  BankReconciliationStatus14,
  BankStatementLine,
  BankStatementUploadMetadata,
  ClientLedgerMappingRule,
  DrCrAllocationLine,
  DrCrEntryMapping,
  InvoiceVoucherProposal,
  LedgerAccount,
  LedgerClassificationStatus5,
  VoucherLine,
  VoucherType,
} from '../types';
import { uid } from './tds';
import { extractPdfViaPdfjs } from './documentSemanticMapper';
import { classifyTransactionModeAndCategory, detectBankFromStatementText, validateBankStatementIntegrity } from './indianBankDirectory';
import { decodeUploadedTextBuffer } from './xmlFinancialEngine';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function normalizeEnterpriseDate(raw: unknown): string {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 65000) {
    const dt = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return dt.toISOString().slice(0, 10);
  }
  const s = String(raw || '').trim();
  if (!s) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // YYYYMMDD (OFX / MT940)
  const compact = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  // DD MMM YYYY (e.g. 12 Apr 2025 or 12-APR-2025)
  const monMap: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', sept: '09', oct: '10', nov: '11', dec: '12',
  };
  const dMonY = s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3,4})[\s\-\/](\d{2,4})$/);
  if (dMonY) {
    const mm = monMap[dMonY[2].toLowerCase()];
    if (mm) {
      const dd = dMonY[1].padStart(2, '0');
      const yyyy = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return new Date().toISOString().slice(0, 10);
}

function cleanAmount(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const s = String(raw || '').trim();
  if (!s || s === '-' || s === '--') return 0;
  const parenNeg = /^\(.*\)$/.test(s);
  const cleaned = s.replace(/[,₹$\s()]/g, '').replace(/(CR|DR)$/i, '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return parenNeg ? -Math.abs(n) : n;
}

export function extractReferenceDetailsFromNarration(narration: string, explicitRef = ''): {
  referenceNo: string;
  utrNumber: string;
  chequeNumber: string;
  partyName: string;
  txnType: string;
} {
  const n = String(narration || '').trim();
  const upper = n.toUpperCase();
  const utrMatch =
    upper.match(/\b(?:UTR|IMPS|NEFT|RTGS|UPI)[\/\-\s:]*([A-Z0-9]{8,24})\b/) ||
    upper.match(/\b([A-Z]{4}R?\d{10,18})\b/) ||
    upper.match(/\b(\d{12,18})\b/);
  const chqMatch = upper.match(/\b(?:CHQ|CHEQUE|CLG|INST)[\s\.#:\-\/]*(\d{5,8})\b/);
  const utrNumber = utrMatch ? utrMatch[1] : '';
  const chequeNumber = chqMatch ? chqMatch[1] : '';
  const referenceNo = (explicitRef || utrNumber || chequeNumber || '').trim();

  // Extract probable counterparty from structured slash/hyphen segments
  let partyName = '';
  const segments = n.split(/[\/\|]+/).map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    const u = seg.toUpperCase();
    if (
      seg.length >= 3 &&
      !/^(UPI|NEFT|RTGS|IMPS|ACH|NACH|BY|TO|TRANSFER|CR|DR|CHQ|MB|INB|ATM|POS|REF|BIL|TXN)$/i.test(u) &&
      !/^\d+$/.test(seg) &&
      !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(u) &&
      !/@/.test(seg)
    ) {
      partyName = seg.slice(0, 60);
      break;
    }
  }
  if (!partyName && segments.length > 0) {
    const emailSeg = segments.find((s) => s.includes('@'));
    if (emailSeg) partyName = emailSeg.split('@')[0].slice(0, 40);
  }

  let txnType = 'Transfer';
  if (/UPI|@[A-Z]+/i.test(upper)) txnType = 'UPI';
  else if (/RTGS/i.test(upper)) txnType = 'RTGS';
  else if (/NEFT/i.test(upper)) txnType = 'NEFT';
  else if (/IMPS/i.test(upper)) txnType = 'IMPS';
  else if (/CHQ|CHEQUE|CLG/i.test(upper)) txnType = 'Cheque';
  else if (/NACH|ACH|ECS|MANDATE/i.test(upper)) txnType = 'NACH / ECS';
  else if (/CHARGE|FEE|SMS|MAB|FOLIO|PENALTY/i.test(upper)) txnType = 'Bank Charges';
  else if (/INT\.|INTEREST|CREDIT INT/i.test(upper)) txnType = 'Interest';
  else if (/CHALLAN|GST|CBDT|TDS|OLTAS|TRACES|ITNS/i.test(upper)) txnType = 'Tax Payment';
  else if (/CASH|ATM/i.test(upper)) txnType = 'Cash / ATM';

  return { referenceNo, utrNumber, chequeNumber, partyName, txnType };
}

export function extractStatementHeaderMetadata(rawText: string, fileName: string): {
  bankName: string;
  accountHolderName: string;
  accountNumberMasked: string;
  accountType: string;
  branchName: string;
  ifscCode: string;
  currency: string;
  periodFrom: string;
  periodTo: string;
  declaredOpeningBalance?: number;
  declaredClosingBalance?: number;
} {
  const bankInfo = detectBankFromStatementText(`${rawText}\n${fileName}`);
  const holderMatch = rawText.match(/(?:Account\s*Holder|Customer\s*Name|Name\s*of\s*Account)\s*[:\-]\s*([^\r\n]{3,65})/i);
  const branchMatch = rawText.match(/(?:Branch(?:\s*Name)?)\s*[:\-]\s*([^\r\n]{3,60})/i);
  const typeMatch = rawText.match(/(?:Account\s*Type)\s*[:\-]\s*(Savings|Current|Overdraft|Cash\s*Credit|CC|Escrow)/i);
  const acctMatch = rawText.match(/(?:Account\s*(?:No|Number|#)|A\/c\s*No)\s*[:\-]?\s*([X*x\d]{4,20})/);
  const openMatch = rawText.match(/(?:Opening\s*Balance|Brought\s*Forward|Op\.?\s*Bal\.?)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+\.?\d*)/i);
  const closeMatch = rawText.match(/(?:Closing\s*Balance|Carried\s*Forward|Cl\.?\s*Bal\.?)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+\.?\d*)/i);
  const periodParts = (bankInfo.detectedPeriod || '').split(/\s+to\s+/i);

  return {
    bankName: bankInfo.detectedBankName || 'Unknown / Custom Bank',
    accountHolderName: holderMatch ? holderMatch[1].trim() : '',
    accountNumberMasked: acctMatch ? acctMatch[1].trim() : '',
    accountType: typeMatch ? typeMatch[1].trim() : 'Current',
    branchName: branchMatch ? branchMatch[1].trim() : '',
    ifscCode: bankInfo.detectedIfsc || '',
    currency: /USD|\$/i.test(rawText) && !/INR|₹|Rs\./i.test(rawText) ? 'USD' : 'INR',
    periodFrom: periodParts[0] ? normalizeEnterpriseDate(periodParts[0]) : '',
    periodTo: periodParts[1] ? normalizeEnterpriseDate(periodParts[1]) : '',
    declaredOpeningBalance: openMatch ? cleanAmount(openMatch[1]) : undefined,
    declaredClosingBalance: closeMatch ? cleanAmount(closeMatch[1]) : undefined,
  };
}

export function buildBankFingerprint(line: Pick<BankStatementLine, 'txnDate' | 'debit' | 'credit' | 'referenceNo' | 'narration'>): string {
  const ref = (line.referenceNo || '').trim().toLowerCase();
  const narr = (line.narration || '').trim().toLowerCase().slice(0, 42);
  return `${line.txnDate}|${round2(line.debit).toFixed(2)}|${round2(line.credit).toFixed(2)}|${ref || narr}`;
}

export function recomputeRunningBalancesAndCheck(
  lines: BankStatementLine[],
  declaredOpening?: number
): { lines: BankStatementLine[]; runningMismatchCount: number } {
  if (lines.length === 0) return { lines, runningMismatchCount: 0 };
  let running =
    typeof declaredOpening === 'number'
      ? declaredOpening
      : round2((lines[0].closingBalance || 0) - (lines[0].credit || 0) + (lines[0].debit || 0));

  let runningMismatchCount = 0;
  const updated = lines.map((line) => {
    const expected = round2(running + (line.credit || 0) - (line.debit || 0));
    const hasReportedBal = typeof line.closingBalance === 'number' && line.closingBalance !== 0;
    const variance = hasReportedBal ? round2(line.closingBalance - expected) : 0;
    let balanceCheckWarning = line.balanceCheckWarning;
    if (hasReportedBal && Math.abs(variance) > 1.5) {
      runningMismatchCount++;
      balanceCheckWarning = `Running balance variance of ${variance.toFixed(2)} (Expected ${expected.toFixed(2)}, Statement ${line.closingBalance.toFixed(2)})`;
    }
    running = hasReportedBal ? line.closingBalance : expected;
    return {
      ...line,
      expectedRunningBalance: expected,
      runningBalanceVariance: variance,
      balanceCheckWarning,
    };
  });
  return { lines: updated, runningMismatchCount };
}

function finalizeExtractedLine(params: {
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  txnDate: string;
  valueDate?: string;
  originalNarration: string;
  explicitRef?: string;
  debit: number;
  credit: number;
  closingBalance: number;
  pageNumber?: number;
  sheetName?: string;
  rowNumber?: number;
  existingFingerprints: Map<string, string>;
  clientRules?: ClientLedgerMappingRule[];
}): BankStatementLine {
  const originalNarration = params.originalNarration.trim();
  const refs = extractReferenceDetailsFromNarration(originalNarration, params.explicitRef || '');
  const modeInfo = classifyTransactionModeAndCategory(originalNarration, params.debit, params.credit);

  const fp = `${params.txnDate}|${round2(params.debit).toFixed(2)}|${round2(params.credit).toFixed(2)}|${(refs.referenceNo || originalNarration.slice(0, 42)).toLowerCase()}`;
  const dupId = params.existingFingerprints.get(fp);

  const baseLine: BankStatementLine = {
    id: `bsl-${uid()}`,
    code: params.clientCode,
    fy: params.fy,
    bankAccountId: params.bankAccountId,
    batchId: params.batchId,
    txnDate: params.txnDate,
    valueDate: params.valueDate,
    narration: originalNarration,
    originalNarration,
    aiInterpretation: `${modeInfo.mode} · ${modeInfo.category}${refs.partyName ? ` (${refs.partyName})` : ''}`,
    partyName: refs.partyName || undefined,
    referenceNo: refs.referenceNo,
    utrNumber: refs.utrNumber || undefined,
    chequeNumber: refs.chequeNumber || undefined,
    txnType: refs.txnType,
    pageNumber: params.pageNumber,
    sheetName: params.sheetName,
    rowNumber: params.rowNumber,
    debit: round2(params.debit),
    credit: round2(params.credit),
    closingBalance: round2(params.closingBalance),
    suggestedLedger: modeInfo.suggestedLedger,
    suggestedCategory: modeInfo.category,
    aiConfidence: modeInfo.confidence,
    classificationStatus:
      modeInfo.confidence >= 0.9
        ? 'Automatically Classified – High Confidence'
        : modeInfo.confidence >= 0.72
        ? 'Suggested – Review Required'
        : 'Unmapped',
    classificationReason: `Matched ${modeInfo.mode} rule (${Math.round(modeInfo.confidence * 100)}% confidence)`,
    reviewStatus: dupId ? 'Rejected' : 'Pending Review',
    reconStatus: 'Unmatched',
    reconStatus14: dupId ? 'Duplicate Flagged' : 'Unmatched (Bank Only)',
    matchTier: 'Unmatched',
    duplicateOfId: dupId,
    mappedAmount: 0,
    unmappedAmount: round2(params.debit > 0 ? params.debit : params.credit),
    remarks: dupId ? 'Flagged as potential duplicate of existing statement line' : '',
  };

  if (params.clientRules && params.clientRules.length > 0) {
    const matched = matchClientMappingRule(baseLine, params.clientRules, params.clientCode);
    if (matched) {
      baseLine.suggestedLedger = matched.targetLedgerName;
      baseLine.classificationStatus = 'Automatically Classified – High Confidence';
      baseLine.classificationReason = `Client rule "${matched.ruleName}" matched (${matched.matchField})`;
      baseLine.aiConfidence = 0.98;
    }
  }

  return baseLine;
}

/* ============================================================================
 * 1. MULTI-FORMAT BANK STATEMENT PARSERS (OFX, MT940, TXT, XLSX/ODS ALL SHEETS, PDF STAGE A/B)
 * ============================================================================ */

export function parseOfxBankStatement(params: {
  text: string;
  fileName: string;
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  existingLines: BankStatementLine[];
  clientRules?: ClientLedgerMappingRule[];
}): { lines: BankStatementLine[]; duplicatesDetected: number; metadata: BankStatementUploadMetadata } {
  const existingFingerprints = new Map<string, string>();
  params.existingLines
    .filter((l) => l.bankAccountId === params.bankAccountId)
    .forEach((l) => existingFingerprints.set(buildBankFingerprint(l), l.id));

  const acctId = (params.text.match(/<ACCTID>([^\r\n<]+)/i) || [])[1]?.trim() || '';
  const bankId = (params.text.match(/<BANKID>([^\r\n<]+)/i) || [])[1]?.trim() || '';
  const acctType = (params.text.match(/<ACCTTYPE>([^\r\n<]+)/i) || [])[1]?.trim() || 'Current';
  const currency = (params.text.match(/<CURDEF>([^\r\n<]+)/i) || [])[1]?.trim() || 'INR';
  const ledgerBal = cleanAmount((params.text.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^\r\n<]+)/i) || [])[1]);
  const dtStart = (params.text.match(/<DTSTART>([^\r\n<]+)/i) || [])[1]?.trim() || '';
  const dtEnd = (params.text.match(/<DTEND>([^\r\n<]+)/i) || [])[1]?.trim() || '';

  const blocks = params.text.split(/<STMTTRN>/i).slice(1);
  const rawLines: BankStatementLine[] = [];
  let duplicatesDetected = 0;

  blocks.forEach((blk, idx) => {
    const dt = (blk.match(/<DTPOSTED>([^\r\n<]+)/i) || [])[1] || '';
    const amt = cleanAmount((blk.match(/<TRNAMT>([^\r\n<]+)/i) || [])[1]);
    const fitId = (blk.match(/<FITID>([^\r\n<]+)/i) || [])[1]?.trim() || '';
    const chq = (blk.match(/<CHECKNUM>([^\r\n<]+)/i) || [])[1]?.trim() || '';
    const name = (blk.match(/<NAME>([^\r\n<]+)/i) || [])[1]?.trim() || '';
    const memo = (blk.match(/<MEMO>([^\r\n<]+)/i) || [])[1]?.trim() || '';
    const trnType = (blk.match(/<TRNTYPE>([^\r\n<]+)/i) || [])[1]?.trim() || '';
    if (amt === 0 && !name && !memo) return;

    const narration = [name, memo, trnType].filter(Boolean).join(' - ') || 'OFX Transaction';
    const debit = amt < 0 ? Math.abs(amt) : 0;
    const credit = amt > 0 ? amt : 0;
    const line = finalizeExtractedLine({
      clientCode: params.clientCode,
      fy: params.fy,
      bankAccountId: params.bankAccountId,
      batchId: params.batchId,
      txnDate: normalizeEnterpriseDate(dt.slice(0, 8)),
      originalNarration: narration,
      explicitRef: fitId || chq,
      debit,
      credit,
      closingBalance: 0,
      rowNumber: idx + 1,
      existingFingerprints,
      clientRules: params.clientRules,
    });
    if (line.duplicateOfId) duplicatesDetected++;
    rawLines.push(line);
  });

  const totalDebits = round2(rawLines.reduce((s, l) => s + l.debit, 0));
  const totalCredits = round2(rawLines.reduce((s, l) => s + l.credit, 0));
  const inferredOpening = ledgerBal ? round2(ledgerBal - totalCredits + totalDebits) : 0;
  const { lines } = recomputeRunningBalancesAndCheck(rawLines, inferredOpening);
  const metadata = computeBankUploadMetadata({
    lines,
    fileName: params.fileName,
    fileFormat: 'OFX',
    uploadMode: 'New',
    clientCode: params.clientCode,
    fy: params.fy,
    bankAccountId: params.bankAccountId,
    batchId: params.batchId,
    declaredOpeningBalance: inferredOpening,
    declaredClosingBalance: ledgerBal || undefined,
    bankName: bankId ? `Bank (${bankId})` : 'OFX Bank Account',
    accountNumberMasked: acctId ? `XXXX${acctId.slice(-4)}` : '',
    accountType: acctType,
    currency,
    periodFrom: dtStart ? normalizeEnterpriseDate(dtStart.slice(0, 8)) : '',
    periodTo: dtEnd ? normalizeEnterpriseDate(dtEnd.slice(0, 8)) : '',
    pageOrSheetCount: 1,
  });
  return { lines, duplicatesDetected, metadata };
}

export function parseMt940BankStatement(params: {
  text: string;
  fileName: string;
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  existingLines: BankStatementLine[];
  clientRules?: ClientLedgerMappingRule[];
}): { lines: BankStatementLine[]; duplicatesDetected: number; metadata: BankStatementUploadMetadata } {
  const existingFingerprints = new Map<string, string>();
  params.existingLines
    .filter((l) => l.bankAccountId === params.bankAccountId)
    .forEach((l) => existingFingerprints.set(buildBankFingerprint(l), l.id));

  const acctMatch = params.text.match(/:25:([^\r\n]+)/);
  const openTag = params.text.match(/:60[FM]:([CD])(\d{6})([A-Z]{3})([\d,\.]+)/);
  const closeTag = params.text.match(/:62[FM]:([CD])(\d{6})([A-Z]{3})([\d,\.]+)/);

  const parseMtAmt = (sign: string, numStr: string) => {
    const val = Number(numStr.replace(',', '.')) || 0;
    return sign === 'D' ? -val : val;
  };
  const declaredOpen = openTag ? parseMtAmt(openTag[1], openTag[4]) : undefined;
  const declaredClose = closeTag ? parseMtAmt(closeTag[1], closeTag[4]) : undefined;
  const currency = (openTag?.[3] || closeTag?.[3] || 'INR').toUpperCase();

  // Split by :61: lines; optional :86: narration follows
  const rawLinesList = params.text.split(/\r?\n/);
  const entries: Array<{ tag61: string; narr86: string; rowNum: number }> = [];
  for (let i = 0; i < rawLinesList.length; i++) {
    const ln = rawLinesList[i].trim();
    if (ln.startsWith(':61:')) {
      let narr = '';
      let j = i + 1;
      while (j < rawLinesList.length && !rawLinesList[j].trim().startsWith(':')) {
        narr += ' ' + rawLinesList[j].trim();
        j++;
      }
      if (j < rawLinesList.length && rawLinesList[j].trim().startsWith(':86:')) {
        narr = rawLinesList[j].trim().slice(4);
        j++;
        while (j < rawLinesList.length && !rawLinesList[j].trim().startsWith(':')) {
          narr += ' ' + rawLinesList[j].trim();
          j++;
        }
      }
      entries.push({ tag61: ln.slice(4), narr86: narr.trim(), rowNum: i + 1 });
    }
  }

  const parsed: BankStatementLine[] = [];
  let duplicatesDetected = 0;
  entries.forEach(({ tag61, narr86, rowNum }) => {
    // :61:YYMMDD[MMDD](D|C|RD|RC)[fundsCode]Amount[,decimals]NxxxRef//BankRef
    const m = tag61.match(/^(\d{2})(\d{2})(\d{2})(?:\d{4})?(R?[DC])[A-Z]?([\d,\.]+)([A-Z0-9]{4})([^\r\n]*)/i);
    if (!m) return;
    const txnDate = `20${m[1]}-${m[2]}-${m[3]}`;
    const dc = m[4].toUpperCase();
    const amt = Number(m[5].replace(',', '.')) || 0;
    const isDebit = dc.endsWith('D');
    const refPart = (m[7] || '').trim();
    const narration = narr86 || refPart || 'MT940 Swift Transaction';
    const line = finalizeExtractedLine({
      clientCode: params.clientCode,
      fy: params.fy,
      bankAccountId: params.bankAccountId,
      batchId: params.batchId,
      txnDate,
      originalNarration: narration,
      explicitRef: refPart.split('//')[0].trim(),
      debit: isDebit ? amt : 0,
      credit: isDebit ? 0 : amt,
      closingBalance: 0,
      rowNumber: rowNum,
      existingFingerprints,
      clientRules: params.clientRules,
    });
    if (line.duplicateOfId) duplicatesDetected++;
    parsed.push(line);
  });

  const { lines } = recomputeRunningBalancesAndCheck(parsed, declaredOpen);
  const acctRaw = acctMatch ? acctMatch[1].trim() : '';
  const metadata = computeBankUploadMetadata({
    lines,
    fileName: params.fileName,
    fileFormat: 'MT940',
    uploadMode: 'New',
    clientCode: params.clientCode,
    fy: params.fy,
    bankAccountId: params.bankAccountId,
    batchId: params.batchId,
    declaredOpeningBalance: declaredOpen,
    declaredClosingBalance: declaredClose,
    bankName: 'SWIFT MT940 Statement',
    accountNumberMasked: acctRaw ? `XXXX${acctRaw.slice(-4)}` : '',
    currency,
    pageOrSheetCount: 1,
  });
  return { lines, duplicatesDetected, metadata };
}

export function parseTextBankStatementLines(params: {
  text: string;
  fileName: string;
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  existingLines: BankStatementLine[];
  clientRules?: ClientLedgerMappingRule[];
  pageNumber?: number;
}): { lines: BankStatementLine[]; duplicatesDetected: number; metadata: BankStatementUploadMetadata } {
  const existingFingerprints = new Map<string, string>();
  params.existingLines
    .filter((l) => l.bankAccountId === params.bankAccountId)
    .forEach((l) => existingFingerprints.set(buildBankFingerprint(l), l.id));

  const headerMeta = extractStatementHeaderMetadata(params.text, params.fileName);
  const rawRows = params.text.split(/\r?\n/);
  const parsed: BankStatementLine[] = [];
  let duplicatesDetected = 0;

  // Match tabular/delimited or free-text lines containing date + amounts
  const dateRegex = /\b(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s\-][A-Za-z]{3}[\s\-]\d{2,4})\b/;

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i].trim();
    if (!row || /^(date|txn\s*date|opening\s*balance|closing\s*balance|total)/i.test(row)) continue;

    // Case 1: Pipe/tab/semicolon delimited text
    const delim = row.includes('\t') ? '\t' : row.includes('|') ? '|' : row.includes(';') ? ';' : '';
    if (delim) {
      const cols = row.split(delim).map((c) => c.trim());
      if (cols.length >= 4 && dateRegex.test(cols[0])) {
        const txnDate = normalizeEnterpriseDate(cols[0]);
        const narration = cols[1] || 'Bank Transaction';
        const ref = cols.length >= 6 ? cols[2] : '';
        const drIdx = cols.length >= 6 ? 3 : 2;
        const crIdx = cols.length >= 6 ? 4 : 3;
        const balIdx = cols.length >= 6 ? 5 : 4;
        const debit = Math.abs(cleanAmount(cols[drIdx]));
        const credit = Math.abs(cleanAmount(cols[crIdx]));
        const closingBalance = cleanAmount(cols[balIdx]);
        if (debit > 0 || credit > 0) {
          const line = finalizeExtractedLine({
            clientCode: params.clientCode,
            fy: params.fy,
            bankAccountId: params.bankAccountId,
            batchId: params.batchId,
            txnDate,
            originalNarration: narration,
            explicitRef: ref,
            debit,
            credit,
            closingBalance,
            pageNumber: params.pageNumber,
            rowNumber: i + 1,
            existingFingerprints,
            clientRules: params.clientRules,
          });
          if (line.duplicateOfId) duplicatesDetected++;
          parsed.push(line);
          continue;
        }
      }
    }

    // Case 2: Free-text bank PDF line (e.g., "04-04-2025  UPI/409182/Vendor  REF123  12,500.00  0.00  87,500.00")
    const dm = row.match(dateRegex);
    if (!dm) continue;
    const afterDate = row.slice((dm.index || 0) + dm[0].length).trim();
    const amountsMatches = [...afterDate.matchAll(/(\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?:\s*(?:DR|CR))?/gi)];
    if (amountsMatches.length >= 1) {
      const firstAmtIdx = amountsMatches[0].index || afterDate.length;
      const narration = afterDate.slice(0, firstAmtIdx).trim() || 'Statement Entry';
      const vals = amountsMatches.map((m) => ({
        amt: cleanAmount(m[0]),
        tag: /CR$/i.test(m[0]) ? 'CR' : /DR$/i.test(m[0]) ? 'DR' : '',
      }));

      let debit = 0;
      let credit = 0;
      let closingBalance = 0;
      if (vals.length >= 3) {
        debit = vals[vals.length - 3].amt;
        credit = vals[vals.length - 2].amt;
        closingBalance = vals[vals.length - 1].amt;
      } else if (vals.length === 2) {
        const firstVal = vals[0];
        closingBalance = vals[1].amt;
        if (firstVal.tag === 'CR' || /CREDIT|DEPOSIT|INT\.?CR|BY\s+|RECEIPT/i.test(narration)) {
          credit = firstVal.amt;
        } else {
          debit = firstVal.amt;
        }
      } else {
        const single = vals[0];
        if (single.tag === 'CR' || /CREDIT|DEPOSIT|RECEIPT/i.test(narration)) credit = single.amt;
        else debit = single.amt;
      }

      if (debit > 0 || credit > 0) {
        const line = finalizeExtractedLine({
          clientCode: params.clientCode,
          fy: params.fy,
          bankAccountId: params.bankAccountId,
          batchId: params.batchId,
          txnDate: normalizeEnterpriseDate(dm[1]),
          originalNarration: narration,
          debit,
          credit,
          closingBalance,
          pageNumber: params.pageNumber,
          rowNumber: i + 1,
          existingFingerprints,
          clientRules: params.clientRules,
        });
        if (line.duplicateOfId) duplicatesDetected++;
        parsed.push(line);
      }
    }
  }

  const { lines } = recomputeRunningBalancesAndCheck(parsed, headerMeta.declaredOpeningBalance);
  const metadata = computeBankUploadMetadata({
    lines,
    fileName: params.fileName,
    fileFormat: params.fileName.toLowerCase().endsWith('.pdf') ? 'PDF Native Text' : 'TXT / Delimited',
    uploadMode: 'New',
    clientCode: params.clientCode,
    fy: params.fy,
    bankAccountId: params.bankAccountId,
    batchId: params.batchId,
    declaredOpeningBalance: headerMeta.declaredOpeningBalance,
    declaredClosingBalance: headerMeta.declaredClosingBalance,
    bankName: headerMeta.bankName,
    accountHolderName: headerMeta.accountHolderName,
    accountNumberMasked: headerMeta.accountNumberMasked,
    accountType: headerMeta.accountType,
    branchName: headerMeta.branchName,
    ifscCode: headerMeta.ifscCode,
    currency: headerMeta.currency,
    periodFrom: headerMeta.periodFrom,
    periodTo: headerMeta.periodTo,
    pageOrSheetCount: params.pageNumber || 1,
  });
  return { lines, duplicatesDetected, metadata };
}

export function parseEnterpriseSpreadsheetBankStatement(params: {
  buffer: ArrayBuffer;
  fileName: string;
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  existingLines: BankStatementLine[];
  clientRules?: ClientLedgerMappingRule[];
}): {
  lines: BankStatementLine[];
  duplicatesDetected: number;
  sheetNames: string[];
  metadata: BankStatementUploadMetadata;
} {
  const wb = XLSX.read(new Uint8Array(params.buffer), { type: 'array', cellDates: true });
  const existingFingerprints = new Map<string, string>();
  params.existingLines
    .filter((l) => l.bankAccountId === params.bankAccountId)
    .forEach((l) => existingFingerprints.set(buildBankFingerprint(l), l.id));

  let allHeaderText = '';
  const allParsed: BankStatementLine[] = [];
  let duplicatesDetected = 0;

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
    if (aoa.length === 0) continue;

    // Collect pre-header metadata text
    const topText = aoa.slice(0, 15).map((r) => r.map((c) => String(c || '').trim()).filter(Boolean).join(' ')).join('\n');
    allHeaderText += '\n' + topText;

    // Dynamically locate true header row (Indian bank Excels often have 5-14 banner rows before column headers)
    let headerIdx = -1;
    let headers: string[] = [];
    for (let r = 0; r < Math.min(aoa.length, 30); r++) {
      const cells = (aoa[r] || []).map((c) => String(c || '').trim().toLowerCase());
      const hasDate = cells.some((c) => /\b(date|txn date|tran date|value date|posting date)\b/.test(c));
      const hasNarrOrAmt = cells.some((c) =>
        /(narration|particulars|description|remarks|debit|withdrawal|credit|deposit|amount|balance)/.test(c)
      );
      if (hasDate && hasNarrOrAmt && cells.filter(Boolean).length >= 3) {
        headerIdx = r;
        headers = (aoa[r] || []).map((c) => String(c || '').trim());
        break;
      }
    }

    if (headerIdx === -1) {
      headerIdx = 0;
      headers = (aoa[0] || []).map((c, idx) => String(c || '').trim() || `Col${idx + 1}`);
    }

    const findColIdx = (patterns: RegExp[]): number =>
      headers.findIndex((h) => patterns.some((p) => p.test(h.trim().toLowerCase())));

    const dateIdx = findColIdx([/txn\s*date/, /tran\s*date/, /transaction\s*date/, /^date$/, /posting\s*date/]);
    const valDateIdx = findColIdx([/value\s*date/, /val\s*date/]);
    const fallbackDateIdx = dateIdx >= 0 ? dateIdx : valDateIdx;
    const narrIdx = findColIdx([/narration/, /particulars/, /description/, /details/, /remarks/, /transaction\s*remarks/]);
    const refIdx = findColIdx([/utr/, /ref/, /chq/, /cheque/, /instrument/, /tran\s*id/]);
    const drIdx = findColIdx([/debit/, /withdrawal/, /\bdr\b/, /paid\s*out/]);
    const crIdx = findColIdx([/credit/, /deposit/, /\bcr\b/, /paid\s*in/]);
    const amtIdx = findColIdx([/^amount$/, /txn\s*amount/, /transaction\s*amount/]);
    const typeIdx = findColIdx([/dr\s*\/\s*cr/, /^type$/, /txn\s*type/, /cr\/dr/]);
    const balIdx = findColIdx([/balance/, /closing\s*bal/, /running\s*bal/]);

    for (let r = headerIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const rowJoined = row.map((c) => String(c || '').trim()).join(' ').trim();
      if (!rowJoined || /^(total|opening\s*balance|closing\s*balance|statement\s*summary|page\s+\d)/i.test(rowJoined)) {
        continue;
      }

      const rawDate = fallbackDateIdx >= 0 ? row[fallbackDateIdx] : row[0];
      if (!rawDate) continue;
      const txnDate = normalizeEnterpriseDate(rawDate);
      const valueDate = valDateIdx >= 0 && row[valDateIdx] ? normalizeEnterpriseDate(row[valDateIdx]) : undefined;
      const narration = String(narrIdx >= 0 ? row[narrIdx] : row[1] || '').trim();
      const explicitRef = String(refIdx >= 0 ? row[refIdx] : '').trim();

      let debit = drIdx >= 0 ? Math.abs(cleanAmount(row[drIdx])) : 0;
      let credit = crIdx >= 0 ? Math.abs(cleanAmount(row[crIdx])) : 0;

      if (debit === 0 && credit === 0 && amtIdx >= 0) {
        const amtRaw = cleanAmount(row[amtIdx]);
        const dirTag = String(typeIdx >= 0 ? row[typeIdx] : '').trim().toUpperCase();
        if (dirTag === 'DR' || dirTag === 'D' || dirTag === 'DEBIT') {
          debit = Math.abs(amtRaw);
        } else if (dirTag === 'CR' || dirTag === 'C' || dirTag === 'CREDIT') {
          credit = Math.abs(amtRaw);
        } else if (amtRaw < 0) {
          debit = Math.abs(amtRaw);
        } else {
          credit = Math.abs(amtRaw);
        }
      }

      const closingBalance = balIdx >= 0 ? cleanAmount(row[balIdx]) : 0;
      if (!narration && debit === 0 && credit === 0) continue;
      if (debit === 0 && credit === 0) continue;

      const line = finalizeExtractedLine({
        clientCode: params.clientCode,
        fy: params.fy,
        bankAccountId: params.bankAccountId,
        batchId: params.batchId,
        txnDate,
        valueDate,
        originalNarration: narration || 'Bank Statement Entry',
        explicitRef,
        debit,
        credit,
        closingBalance,
        sheetName,
        rowNumber: r + 1,
        existingFingerprints,
        clientRules: params.clientRules,
      });
      if (line.duplicateOfId) duplicatesDetected++;
      allParsed.push(line);
    }
  }

  const headerMeta = extractStatementHeaderMetadata(allHeaderText, params.fileName);
  const { lines } = recomputeRunningBalancesAndCheck(allParsed, headerMeta.declaredOpeningBalance);
  const ext = (params.fileName.split('.').pop() || 'XLSX').toUpperCase();
  const metadata = computeBankUploadMetadata({
    lines,
    fileName: params.fileName,
    fileFormat: ext,
    uploadMode: 'New',
    clientCode: params.clientCode,
    fy: params.fy,
    bankAccountId: params.bankAccountId,
    batchId: params.batchId,
    declaredOpeningBalance: headerMeta.declaredOpeningBalance,
    declaredClosingBalance: headerMeta.declaredClosingBalance,
    bankName: headerMeta.bankName,
    accountHolderName: headerMeta.accountHolderName,
    accountNumberMasked: headerMeta.accountNumberMasked,
    accountType: headerMeta.accountType,
    branchName: headerMeta.branchName,
    ifscCode: headerMeta.ifscCode,
    currency: headerMeta.currency,
    periodFrom: headerMeta.periodFrom,
    periodTo: headerMeta.periodTo,
    pageOrSheetCount: wb.SheetNames.length,
  });

  return {
    lines,
    duplicatesDetected,
    sheetNames: wb.SheetNames,
    metadata,
  };
}

export async function extractBankStatementFromPdfStages(params: {
  buffer: ArrayBuffer;
  fileName: string;
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  existingLines: BankStatementLine[];
  clientRules?: ClientLedgerMappingRule[];
  password?: string;
  onStageBOcrFallback?: () => Promise<{
    lines: Array<{
      txnDate: string;
      narration: string;
      referenceNo?: string;
      debit: number;
      credit: number;
      closingBalance?: number;
      pageNumber?: number;
    }>;
    bankName?: string;
    openingBalance?: number;
    closingBalance?: number;
  }>;
}): Promise<{
  status: 'ok' | 'password_required' | 'incorrect_password' | 'failed';
  stageUsed: 'Stage A (PDF.js Native Text)' | 'Stage B (Gemini Vision OCR)' | 'None';
  pageCount: number;
  lines: BankStatementLine[];
  duplicatesDetected: number;
  metadata?: BankStatementUploadMetadata;
  errorMessage?: string;
}> {
  const stageA = await extractPdfViaPdfjs(params.buffer, params.password);
  if (stageA.passwordRequired) {
    return {
      status: stageA.incorrectPassword ? 'incorrect_password' : 'password_required',
      stageUsed: 'None',
      pageCount: 0,
      lines: [],
      duplicatesDetected: 0,
      errorMessage: stageA.incorrectPassword
        ? 'Incorrect PDF password. Re-enter password to unlock statement.'
        : 'PDF is encrypted. Enter password to unlock native extraction.',
    };
  }

  const existingFingerprints = new Map<string, string>();
  params.existingLines
    .filter((l) => l.bankAccountId === params.bankAccountId)
    .forEach((l) => existingFingerprints.set(buildBankFingerprint(l), l.id));

  const stageALines: BankStatementLine[] = [];
  let duplicatesDetected = 0;

  for (const page of stageA.pages) {
    const pageParsed = parseTextBankStatementLines({
      text: page.text,
      fileName: params.fileName,
      clientCode: params.clientCode,
      fy: params.fy,
      bankAccountId: params.bankAccountId,
      batchId: params.batchId,
      existingLines: params.existingLines,
      clientRules: params.clientRules,
      pageNumber: page.pageNumber,
    });
    duplicatesDetected += pageParsed.duplicatesDetected;
    stageALines.push(...pageParsed.lines);
  }

  const headerMeta = extractStatementHeaderMetadata(stageA.text, params.fileName);

  // If Stage A found valid transaction rows across native PDF text, use Stage A directly
  if (stageALines.length > 0) {
    const { lines } = recomputeRunningBalancesAndCheck(stageALines, headerMeta.declaredOpeningBalance);
    const metadata = computeBankUploadMetadata({
      lines,
      fileName: params.fileName,
      fileFormat: 'PDF (Stage A Native Text)',
      uploadMode: 'New',
      clientCode: params.clientCode,
      fy: params.fy,
      bankAccountId: params.bankAccountId,
      batchId: params.batchId,
      declaredOpeningBalance: headerMeta.declaredOpeningBalance,
      declaredClosingBalance: headerMeta.declaredClosingBalance,
      bankName: headerMeta.bankName,
      accountHolderName: headerMeta.accountHolderName,
      accountNumberMasked: headerMeta.accountNumberMasked,
      accountType: headerMeta.accountType,
      branchName: headerMeta.branchName,
      ifscCode: headerMeta.ifscCode,
      currency: headerMeta.currency,
      periodFrom: headerMeta.periodFrom,
      periodTo: headerMeta.periodTo,
      pageOrSheetCount: stageA.pageCount,
    });
    return {
      status: 'ok',
      stageUsed: 'Stage A (PDF.js Native Text)',
      pageCount: stageA.pageCount,
      lines,
      duplicatesDetected,
      metadata,
    };
  }

  // Stage B Vision OCR fallback ONLY when native text yielded 0 transaction lines (scanned PDF)
  const charsPerPage = stageA.pageCount > 0 ? stageA.text.trim().length / stageA.pageCount : 0;
  if (params.onStageBOcrFallback && (charsPerPage < 150 || stageALines.length === 0)) {
    try {
      const ocr = await params.onStageBOcrFallback();
      const ocrLines: BankStatementLine[] = [];
      let ocrDups = 0;
      (ocr.lines || []).forEach((r, idx) => {
        const line = finalizeExtractedLine({
          clientCode: params.clientCode,
          fy: params.fy,
          bankAccountId: params.bankAccountId,
          batchId: params.batchId,
          txnDate: normalizeEnterpriseDate(r.txnDate),
          originalNarration: r.narration || 'Scanned Statement Line',
          explicitRef: r.referenceNo || '',
          debit: Number(r.debit || 0),
          credit: Number(r.credit || 0),
          closingBalance: Number(r.closingBalance || 0),
          pageNumber: r.pageNumber || 1,
          rowNumber: idx + 1,
          existingFingerprints,
          clientRules: params.clientRules,
        });
        if (line.duplicateOfId) ocrDups++;
        ocrLines.push(line);
      });
      const { lines } = recomputeRunningBalancesAndCheck(ocrLines, ocr.openingBalance ?? headerMeta.declaredOpeningBalance);
      const metadata = computeBankUploadMetadata({
        lines,
        fileName: params.fileName,
        fileFormat: 'PDF (Stage B OCR)',
        uploadMode: 'New',
        clientCode: params.clientCode,
        fy: params.fy,
        bankAccountId: params.bankAccountId,
        batchId: params.batchId,
        declaredOpeningBalance: ocr.openingBalance ?? headerMeta.declaredOpeningBalance,
        declaredClosingBalance: ocr.closingBalance ?? headerMeta.declaredClosingBalance,
        bankName: ocr.bankName || headerMeta.bankName,
        accountHolderName: headerMeta.accountHolderName,
        accountNumberMasked: headerMeta.accountNumberMasked,
        accountType: headerMeta.accountType,
        branchName: headerMeta.branchName,
        ifscCode: headerMeta.ifscCode,
        currency: headerMeta.currency,
        periodFrom: headerMeta.periodFrom,
        periodTo: headerMeta.periodTo,
        pageOrSheetCount: stageA.pageCount || 1,
      });
      return {
        status: 'ok',
        stageUsed: 'Stage B (Gemini Vision OCR)',
        pageCount: stageA.pageCount || 1,
        lines,
        duplicatesDetected: ocrDups,
        metadata,
      };
    } catch (err: any) {
      return {
        status: 'failed',
        stageUsed: 'Stage B (Gemini Vision OCR)',
        pageCount: stageA.pageCount,
        lines: [],
        duplicatesDetected: 0,
        errorMessage: err?.message || 'Stage B OCR fallback failed.',
      };
    }
  }

  return {
    status: 'failed',
    stageUsed: 'Stage A (PDF.js Native Text)',
    pageCount: stageA.pageCount,
    lines: [],
    duplicatesDetected: 0,
    errorMessage: stageA.errorMessage || 'No transaction rows found in PDF pages.',
  };
}

export function parseBankStatementBufferUnified(params: {
  buffer: ArrayBuffer;
  fileName: string;
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  existingLines: BankStatementLine[];
  clientRules?: ClientLedgerMappingRule[];
}): {
  lines: BankStatementLine[];
  duplicatesDetected: number;
  metadata: BankStatementUploadMetadata;
  sourceMethod: 'CSV / Excel' | 'OFX / MT940 / TXT';
} {
  const lower = params.fileName.toLowerCase();
  if (lower.endsWith('.ofx') || lower.endsWith('.qfx')) {
    const text = decodeUploadedTextBuffer(params.buffer);
    const res = parseOfxBankStatement({ ...params, text });
    return { ...res, sourceMethod: 'OFX / MT940 / TXT' };
  }
  if (lower.endsWith('.mt940') || lower.endsWith('.sta') || lower.endsWith('.940')) {
    const text = decodeUploadedTextBuffer(params.buffer);
    const res = parseMt940BankStatement({ ...params, text });
    return { ...res, sourceMethod: 'OFX / MT940 / TXT' };
  }
  if (lower.endsWith('.txt')) {
    const text = decodeUploadedTextBuffer(params.buffer);
    if (text.includes('<OFX>') || text.includes('<STMTTRN>')) {
      const res = parseOfxBankStatement({ ...params, text });
      return { ...res, sourceMethod: 'OFX / MT940 / TXT' };
    }
    if (text.includes(':61:') && (text.includes(':20:') || text.includes(':60F:'))) {
      const res = parseMt940BankStatement({ ...params, text });
      return { ...res, sourceMethod: 'OFX / MT940 / TXT' };
    }
    const res = parseTextBankStatementLines({ ...params, text });
    return { ...res, sourceMethod: 'OFX / MT940 / TXT' };
  }
  const res = parseEnterpriseSpreadsheetBankStatement(params);
  return {
    lines: res.lines,
    duplicatesDetected: res.duplicatesDetected,
    metadata: res.metadata,
    sourceMethod: 'CSV / Excel',
  };
}

export function computeBankUploadMetadata(params: {
  lines: BankStatementLine[];
  fileName: string;
  fileFormat: string;
  uploadMode: 'New' | 'Replace Existing' | 'Merge';
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  declaredOpeningBalance?: number;
  declaredClosingBalance?: number;
  bankName?: string;
  accountHolderName?: string;
  accountNumberMasked?: string;
  accountType?: string;
  branchName?: string;
  ifscCode?: string;
  currency?: string;
  periodFrom?: string;
  periodTo?: string;
  pageOrSheetCount?: number;
  uploadedBy?: string;
}): BankStatementUploadMetadata {
  const ordered = [...params.lines].sort(
    (a, b) => a.txnDate.localeCompare(b.txnDate) || (a.rowNumber || 0) - (b.rowNumber || 0)
  );
  const totalDebits = round2(ordered.reduce((s, l) => s + Number(l.debit || 0), 0));
  const totalCredits = round2(ordered.reduce((s, l) => s + Number(l.credit || 0), 0));
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const openingBalance =
    typeof params.declaredOpeningBalance === 'number'
      ? round2(params.declaredOpeningBalance)
      : first
      ? round2((first.closingBalance || 0) - (first.credit || 0) + (first.debit || 0))
      : 0;
  const computedClosing = round2(openingBalance + totalCredits - totalDebits);
  const closingBalance =
    typeof params.declaredClosingBalance === 'number'
      ? round2(params.declaredClosingBalance)
      : last && last.closingBalance !== 0
      ? round2(last.closingBalance)
      : computedClosing;
  const balanceVariance = round2(Math.abs(computedClosing - closingBalance));

  return {
    id: `bum-${uid()}`,
    code: params.clientCode,
    fy: params.fy,
    bankAccountId: params.bankAccountId,
    batchId: params.batchId,
    sourceFileName: params.fileName,
    fileFormat: params.fileFormat,
    uploadMode: params.uploadMode,
    bankName: params.bankName || 'Unknown / Custom Bank',
    accountHolderName: params.accountHolderName || '',
    accountNumberMasked: params.accountNumberMasked || '',
    accountType: params.accountType || 'Current',
    branchName: params.branchName || '',
    ifscCode: params.ifscCode || '',
    currency: params.currency || 'INR',
    periodFrom: params.periodFrom || (first ? first.txnDate : ''),
    periodTo: params.periodTo || (last ? last.txnDate : ''),
    openingBalance,
    closingBalance,
    totalDebits,
    totalCredits,
    txCount: ordered.length,
    balanceEquationValid: ordered.length === 0 || balanceVariance <= 1.0,
    balanceVariance,
    pageOrSheetCount: params.pageOrSheetCount || 1,
    uploadedBy: params.uploadedBy || 'CA Staff',
    uploadedAt: new Date().toISOString(),
  };
}

export function applyBankStatementUploadMode(params: {
  mode: 'New' | 'Replace Existing' | 'Merge';
  newLines: BankStatementLine[];
  existingLines: BankStatementLine[];
  bankAccountId: string;
  fy: string;
  clientCode: string;
}): {
  mergedAllLines: BankStatementLine[];
  addedCount: number;
  skippedDuplicateCount: number;
  replacedCount: number;
} {
  if (params.mode === 'Replace Existing') {
    const keptOther = params.existingLines.filter(
      (l) => !(l.code === params.clientCode && l.fy === params.fy && l.bankAccountId === params.bankAccountId)
    );
    const replacedCount = params.existingLines.length - keptOther.length;
    const cleanNew = params.newLines.map((l) => ({
      ...l,
      duplicateOfId: undefined,
      reviewStatus: l.reviewStatus === 'Rejected' ? ('Pending Review' as const) : l.reviewStatus,
      reconStatus14: 'Unmatched (Bank Only)' as BankReconciliationStatus14,
    }));
    return {
      mergedAllLines: [...cleanNew, ...keptOther],
      addedCount: cleanNew.length,
      skippedDuplicateCount: 0,
      replacedCount,
    };
  }

  if (params.mode === 'Merge') {
    const existingSet = new Set(
      params.existingLines
        .filter((l) => l.code === params.clientCode && l.bankAccountId === params.bankAccountId)
        .map((l) => buildBankFingerprint(l))
    );
    const uniqueNew: BankStatementLine[] = [];
    let skippedDuplicateCount = 0;
    params.newLines.forEach((l) => {
      const fp = buildBankFingerprint(l);
      if (existingSet.has(fp)) {
        skippedDuplicateCount++;
      } else {
        existingSet.add(fp);
        uniqueNew.push({ ...l, duplicateOfId: undefined });
      }
    });
    return {
      mergedAllLines: [...uniqueNew, ...params.existingLines],
      addedCount: uniqueNew.length,
      skippedDuplicateCount,
      replacedCount: 0,
    };
  }

  // 'New': Keep all rows cleanly flagged if duplicates exist so user reviews every line
  return {
    mergedAllLines: [...params.newLines, ...params.existingLines],
    addedCount: params.newLines.length,
    skippedDuplicateCount: params.newLines.filter((l) => Boolean(l.duplicateOfId)).length,
    replacedCount: 0,
  };
}

/* ============================================================================
 * 2. CLIENT-ISOLATED AUTO LEDGER CLASSIFICATION (5 STATUSES) & LEDGER MERGE/RENAME
 * ============================================================================ */

export function matchClientMappingRule(
  line: BankStatementLine,
  rules: ClientLedgerMappingRule[],
  clientCode: string
): ClientLedgerMappingRule | null {
  const clientRules = rules.filter((r) => r.code === clientCode && r.active && r.pattern.trim());
  for (const rule of clientRules) {
    if (rule.txnDirection === 'Debit' && line.debit <= 0) continue;
    if (rule.txnDirection === 'Credit' && line.credit <= 0) continue;
    const pat = rule.pattern.trim().toLowerCase();
    const hay =
      rule.matchField === 'party'
        ? (line.partyName || '').toLowerCase()
        : rule.matchField === 'reference'
        ? (line.referenceNo || line.utrNumber || line.chequeNumber || '').toLowerCase()
        : rule.matchField === 'narration'
        ? (line.originalNarration || line.narration).toLowerCase()
        : `${line.originalNarration || line.narration} ${line.partyName || ''} ${line.referenceNo || ''}`.toLowerCase();
    if (hay.includes(pat)) return rule;
  }
  return null;
}

export function classifyStatementLinesWithClientRules(params: {
  lines: BankStatementLine[];
  rules: ClientLedgerMappingRule[];
  ledgers: LedgerAccount[];
  clientCode: string;
}): {
  updatedLines: BankStatementLine[];
  counts: Record<LedgerClassificationStatus5, number>;
} {
  const counts: Record<LedgerClassificationStatus5, number> = {
    'Automatically Classified – High Confidence': 0,
    'Suggested – Review Required': 0,
    Unmapped: 0,
    Suspense: 0,
    'Manually Approved': 0,
  };

  const clientLedgers = params.ledgers.filter((l) => l.code === params.clientCode);

  const updatedLines = params.lines.map((line) => {
    if (line.code !== params.clientCode) return line;
    if (line.reviewStatus === 'Approved' || line.reviewStatus === 'Posted to Books') {
      const status: LedgerClassificationStatus5 = 'Manually Approved';
      counts[status]++;
      return { ...line, classificationStatus: status };
    }

    const rule = matchClientMappingRule(line, params.rules, params.clientCode);
    if (rule) {
      const status: LedgerClassificationStatus5 = 'Automatically Classified – High Confidence';
      counts[status]++;
      return {
        ...line,
        suggestedLedger: rule.targetLedgerName,
        classificationStatus: status,
        classificationReason: `Client rule "${rule.ruleName}" matched`,
        aiConfidence: 0.98,
      };
    }

    const mode = classifyTransactionModeAndCategory(
      line.originalNarration || line.narration,
      line.debit,
      line.credit
    );
    const matchingLedger = clientLedgers.find(
      (l) => l.name.toLowerCase() === mode.suggestedLedger.toLowerCase()
    );
    let status: LedgerClassificationStatus5 = 'Suggested – Review Required';
    if (!mode.suggestedLedger || mode.suggestedLedger.toLowerCase().includes('suspense')) {
      status = mode.confidence < 0.65 ? 'Unmapped' : 'Suspense';
    } else if (mode.confidence >= 0.93) {
      status = 'Automatically Classified – High Confidence';
    }
    counts[status]++;
    return {
      ...line,
      suggestedLedger: matchingLedger ? matchingLedger.name : mode.suggestedLedger,
      suggestedCategory: mode.category,
      classificationStatus: status,
      classificationReason: `${mode.mode} heuristic (${Math.round(mode.confidence * 100)}%)`,
      aiConfidence: mode.confidence,
    };
  });

  return { updatedLines, counts };
}

export function renameLedgerSafe(
  state: AppState,
  params: { clientCode: string; ledgerId: string; newName: string }
): AppState {
  const cleanName = params.newName.trim();
  if (!cleanName) return state;
  const target = (state.ledgerAccounts || []).find((l) => l.id === params.ledgerId && l.code === params.clientCode);
  if (!target) return state;
  const oldName = target.name;

  return {
    ...state,
    ledgerAccounts: (state.ledgerAccounts || []).map((l) =>
      l.id === params.ledgerId && l.code === params.clientCode ? { ...l, name: cleanName } : l
    ),
    accountingVouchers: (state.accountingVouchers || []).map((v) =>
      v.code !== params.clientCode
        ? v
        : {
            ...v,
            lines: v.lines.map((ln) =>
              ln.ledgerId === params.ledgerId || ln.ledgerName === oldName
                ? { ...ln, ledgerId: params.ledgerId, ledgerName: cleanName }
                : ln
            ),
          }
    ),
    bankStatementLines: (state.bankStatementLines || []).map((b) =>
      b.code === params.clientCode && b.suggestedLedger === oldName
        ? { ...b, suggestedLedger: cleanName }
        : b
    ),
    clientLedgerMappingRules: (state.clientLedgerMappingRules || []).map((r) =>
      r.code === params.clientCode && r.targetLedgerId === params.ledgerId
        ? { ...r, targetLedgerName: cleanName }
        : r
    ),
    drCrMappings: (state.drCrMappings || []).map((m) =>
      m.code !== params.clientCode
        ? m
        : {
            ...m,
            allocations: m.allocations.map((a) =>
              a.ledgerId === params.ledgerId ? { ...a, ledgerName: cleanName } : a
            ),
          }
    ),
  };
}

export function mergeDuplicateLedgersSafe(
  state: AppState,
  params: { clientCode: string; sourceLedgerId: string; targetLedgerId: string; actor: string }
): AppState {
  if (params.sourceLedgerId === params.targetLedgerId) return state;
  const source = (state.ledgerAccounts || []).find((l) => l.id === params.sourceLedgerId && l.code === params.clientCode);
  const target = (state.ledgerAccounts || []).find((l) => l.id === params.targetLedgerId && l.code === params.clientCode);
  if (!source || !target) return state;

  // Combine opening balances mathematically (signed: Dr +, Cr -)
  const srcSigned = (source.openingType === 'Dr' ? 1 : -1) * (source.openingBalance || 0);
  const tgtSigned = (target.openingType === 'Dr' ? 1 : -1) * (target.openingBalance || 0);
  const netSigned = round2(srcSigned + tgtSigned);
  const mergedOpeningBal = Math.abs(netSigned);
  const mergedOpeningType: 'Dr' | 'Cr' = netSigned >= 0 ? 'Dr' : 'Cr';

  return {
    ...state,
    ledgerAccounts: (state.ledgerAccounts || [])
      .filter((l) => !(l.id === source.id && l.code === params.clientCode))
      .map((l) =>
        l.id === target.id && l.code === params.clientCode
          ? {
              ...l,
              openingBalance: mergedOpeningBal,
              openingType: mergedOpeningType,
              gstin: l.gstin || source.gstin,
              pan: l.pan || source.pan,
              udyamNo: l.udyamNo || source.udyamNo,
            }
          : l
      ),
    accountingVouchers: (state.accountingVouchers || []).map((v) =>
      v.code !== params.clientCode
        ? v
        : {
            ...v,
            lines: v.lines.map((ln) =>
              ln.ledgerId === source.id || ln.ledgerName.toLowerCase() === source.name.toLowerCase()
                ? { ...ln, ledgerId: target.id, ledgerName: target.name }
                : ln
            ),
          }
    ),
    bankStatementLines: (state.bankStatementLines || []).map((b) =>
      b.code === params.clientCode && b.suggestedLedger === source.name
        ? { ...b, suggestedLedger: target.name, remarks: `${b.remarks ? b.remarks + ' · ' : ''}Merged from "${source.name}" by ${params.actor}` }
        : b
    ),
    clientLedgerMappingRules: (state.clientLedgerMappingRules || []).map((r) =>
      r.code === params.clientCode && r.targetLedgerId === source.id
        ? { ...r, targetLedgerId: target.id, targetLedgerName: target.name }
        : r
    ),
    drCrMappings: (state.drCrMappings || []).map((m) =>
      m.code !== params.clientCode
        ? m
        : {
            ...m,
            allocations: m.allocations.map((a) =>
              a.ledgerId === source.id ? { ...a, ledgerId: target.id, ledgerName: target.name } : a
            ),
          }
    ),
  };
}

/* ============================================================================
 * 3. AUTOMATIC 10-LEVEL LINE-ITEM BANK RECONCILIATION & APPROVAL-GATED AUTO-VOUCHERS
 * ============================================================================ */

export interface EnterpriseReconRow {
  id: string;
  side: 'Bank' | 'Books Only';
  date: string;
  bankLineId?: string;
  voucherId?: string;
  linkedVoucherIds: string[];
  bankNarration: string;
  bookNarration: string;
  referenceNo: string;
  bankDebit: number;
  bankCredit: number;
  bookDebit: number;
  bookCredit: number;
  difference: number;
  matchConfidencePct: number;
  matchExplanation: string;
  reconStatus14: BankReconciliationStatus14;
  suggestedLedger: string;
  suggestedJvNote: string;
  reviewerName: string;
}

export interface EnterpriseReconResult {
  updatedBankLines: BankStatementLine[];
  rows: EnterpriseReconRow[];
  unmatchedBookVouchers: AccountingVoucher[];
  proposedBankAdjustmentLines: BankStatementLine[];
  bookBalance: number;
  addUnpresentedCheques: number;
  addDirectBankCredits: number;
  lessDepositsInTransit: number;
  lessUnrecordedBankCharges: number;
  computedAdjustedBankBalance: number;
  statementClosingBalance: number;
  reconciliationDifference: number;
  countsByStatus: Record<BankReconciliationStatus14, number>;
}

function daysBetween(d1: string, d2: string): number {
  const t1 = new Date(d1).getTime();
  const t2 = new Date(d2).getTime();
  if (isNaN(t1) || isNaN(t2)) return 9999;
  return Math.round(Math.abs(t1 - t2) / (1000 * 60 * 60 * 24));
}

function tokenOverlapScore(a: string, b: string): number {
  const tokA = new Set(
    a.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 3)
  );
  const tokB = new Set(
    b.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 3)
  );
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let shared = 0;
  tokA.forEach((t) => {
    if (tokB.has(t)) shared++;
  });
  return shared / Math.max(tokA.size, tokB.size);
}

export function runEnterpriseBankReconciliation(params: {
  bankLines: BankStatementLine[];
  vouchers: AccountingVoucher[];
  bankAccount: BankAccountRecord;
  clientCode: string;
  fy: string;
  toleranceDays?: number;
}): EnterpriseReconResult {
  const tol = Math.max(0, Math.min(30, params.toleranceDays ?? 5));
  const accountLines = params.bankLines.filter(
    (l) => l.code === params.clientCode && l.bankAccountId === params.bankAccount.id
  );

  // Extract relevant bank ledger vouchers for client & FY
  const bankVouchers = params.vouchers
    .filter((v) => v.status !== 'Cancelled' && v.code === params.clientCode && (!params.fy || v.fy === params.fy))
    .map((v) => {
      const bLine = v.lines.find(
        (ln) =>
          (params.bankAccount.linkedLedgerId && ln.ledgerId === params.bankAccount.linkedLedgerId) ||
          ln.ledgerName.toLowerCase().includes(params.bankAccount.bankName.toLowerCase().split(' ')[0]) ||
          ln.ledgerName.toLowerCase().includes('bank')
      );
      if (!bLine) return null;
      return {
        voucher: v,
        bankLine: bLine,
        isBookDebit: bLine.drCr === 'Dr', // Book Dr = Receipt in bank statement Cr
        amount: round2(bLine.amount),
      };
    })
    .filter(Boolean) as Array<{
    voucher: AccountingVoucher;
    bankLine: VoucherLine;
    isBookDebit: boolean;
    amount: number;
  }>;

  const usedVoucherIds = new Set<string>();
  const usedBankLineIds = new Set<string>();

  // Respect already reconciled/posted lines first
  accountLines.forEach((l) => {
    if (
      l.reconStatus === 'Bank Charge Posted' ||
      l.reconStatus === 'Manual Match' ||
      l.reconStatus14 === 'Manually Reconciled'
    ) {
      usedBankLineIds.add(l.id);
      if (l.matchedVoucherId) usedVoucherIds.add(l.matchedVoucherId);
      (l.linkedBookVoucherIds || []).forEach((vid) => usedVoucherIds.add(vid));
    }
  });

  const lineReconMap = new Map<
    string,
    {
      linkedVoucherIds: string[];
      bookDebit: number;
      bookCredit: number;
      confidence: number;
      explanation: string;
      status14: BankReconciliationStatus14;
      reconLegacy: BankStatementLine['reconStatus'];
      suggestedJvNote?: string;
    }
  >();

  // Helper to claim single match
  const assignSingleMatch = (
    line: BankStatementLine,
    cand: typeof bankVouchers[number],
    confidence: number,
    explanation: string,
    status14: BankReconciliationStatus14,
    legacy: BankStatementLine['reconStatus']
  ) => {
    usedBankLineIds.add(line.id);
    usedVoucherIds.add(cand.voucher.id);
    lineReconMap.set(line.id, {
      linkedVoucherIds: [cand.voucher.id],
      bookDebit: cand.isBookDebit ? cand.amount : 0,
      bookCredit: cand.isBookDebit ? 0 : cand.amount,
      confidence,
      explanation,
      status14,
      reconLegacy: legacy,
    });
  };

  // Pass 0: Preserve previously manually matched / charge-posted lines
  accountLines.forEach((line) => {
    if (!usedBankLineIds.has(line.id)) return;
    const linked = Array.from(
      new Set([line.matchedVoucherId, ...(line.linkedBookVoucherIds || [])].filter(Boolean) as string[])
    );
    const linkedObjs = bankVouchers.filter((bv) => linked.includes(bv.voucher.id));
    const bookDr = round2(linkedObjs.filter((o) => o.isBookDebit).reduce((s, o) => s + o.amount, 0));
    const bookCr = round2(linkedObjs.filter((o) => !o.isBookDebit).reduce((s, o) => s + o.amount, 0));
    lineReconMap.set(line.id, {
      linkedVoucherIds: linked,
      bookDebit: bookDr,
      bookCredit: bookCr,
      confidence: line.matchConfidencePct || 100,
      explanation: line.matchExplanation || 'Approved / Posted in Books',
      status14:
        line.reconStatus === 'Bank Charge Posted'
          ? 'Manually Reconciled'
          : line.reconStatus14 || 'Manually Reconciled',
      reconLegacy: line.reconStatus,
    });
  });

  // Pass 1–5: Deterministic 1-to-1 matching in descending strictness
  accountLines.forEach((line) => {
    if (usedBankLineIds.has(line.id)) return;
    if (line.reviewStatus === 'Rejected' || line.duplicateOfId) {
      usedBankLineIds.add(line.id);
      lineReconMap.set(line.id, {
        linkedVoucherIds: [],
        bookDebit: 0,
        bookCredit: 0,
        confidence: 100,
        explanation: 'Duplicate bank statement row detected against fingerprint',
        status14: 'Duplicate Flagged',
        reconLegacy: 'Unmatched',
      });
      return;
    }

    const lineAmt = round2(line.credit > 0 ? line.credit : line.debit);
    const expectBookDebit = line.credit > 0; // Bank credit == Book receipt (Bank Dr)

    const matchingAmtCandidates = bankVouchers.filter(
      (bv) =>
        !usedVoucherIds.has(bv.voucher.id) &&
        bv.isBookDebit === expectBookDebit &&
        Math.abs(bv.amount - lineAmt) <= 1.0
    );

    // 1. Exact Ref/UTR/Cheque + Amount
    const lineRef = (line.utrNumber || line.chequeNumber || line.referenceNo || '').trim().toLowerCase();
    if (lineRef.length >= 4) {
      const refCand = matchingAmtCandidates.find((bv) => {
        const vRef = `${bv.voucher.referenceNo || ''} ${bv.voucher.narration || ''} ${bv.bankLine.billRef || ''}`.toLowerCase();
        return vRef.includes(lineRef);
      });
      if (refCand && daysBetween(line.txnDate, refCand.voucher.voucherDate) <= Math.max(tol, 15)) {
        assignSingleMatch(
          line,
          refCand,
          99,
          `Exact UTR/Cheque Ref "${lineRef.toUpperCase()}" + Amount ₹${lineAmt.toFixed(2)}`,
          'Matched (Exact)',
          'Matched (Exact)'
        );
        return;
      }
    }

    // 2. Exact Date + Exact Amount
    const exactDateCand = matchingAmtCandidates.find((bv) => bv.voucher.voucherDate === line.txnDate);
    if (exactDateCand) {
      assignSingleMatch(
        line,
        exactDateCand,
        96,
        `Exact Date (${line.txnDate}) + Amount ₹${lineAmt.toFixed(2)}`,
        'Matched (Exact)',
        'Matched (Exact)'
      );
      return;
    }

    // 3. Configurable Date Tolerance (±tol days) + Exact Amount
    const tolCands = matchingAmtCandidates
      .map((bv) => ({ bv, diff: daysBetween(line.txnDate, bv.voucher.voucherDate) }))
      .filter((x) => x.diff <= tol)
      .sort((a, b) => a.diff - b.diff);

    if (tolCands.length > 0) {
      const best = tolCands[0];
      const narrScore = tokenOverlapScore(line.originalNarration || line.narration, best.bv.voucher.narration);
      const conf = narrScore >= 0.25 ? 91 : 84;
      assignSingleMatch(
        line,
        best.bv,
        conf,
        `Amount ₹${lineAmt.toFixed(2)} matched within ${best.diff} day(s)${narrScore > 0 ? ' + party/narration overlap' : ''}`,
        'Matched (Tolerance)',
        'Matched (Fuzzy)'
      );
      return;
    }

    // 4. Suggested fuzzy review match (wider window <= 30 days + narration similarity; NEVER auto-mark Matched)
    const fuzzyCand = matchingAmtCandidates
      .map((bv) => ({
        bv,
        diff: daysBetween(line.txnDate, bv.voucher.voucherDate),
        sim: tokenOverlapScore(line.originalNarration || line.narration, bv.voucher.narration),
      }))
      .filter((x) => x.diff <= 30 && x.sim >= 0.25)
      .sort((a, b) => b.sim - a.sim)[0];

    if (fuzzyCand) {
      usedBankLineIds.add(line.id);
      // Do NOT lock voucher as used — require explicit review confirmation
      lineReconMap.set(line.id, {
        linkedVoucherIds: [fuzzyCand.bv.voucher.id],
        bookDebit: fuzzyCand.bv.isBookDebit ? fuzzyCand.bv.amount : 0,
        bookCredit: fuzzyCand.bv.isBookDebit ? 0 : fuzzyCand.bv.amount,
        confidence: Math.round(60 + fuzzyCand.sim * 25),
        explanation: `Suggested candidate ${fuzzyCand.bv.voucher.voucherNo} (${fuzzyCand.diff}d apart, narration ${Math.round(fuzzyCand.sim * 100)}% overlap) — Verify before confirming`,
        status14: 'Suggested Match (Review Required)',
        reconLegacy: 'Unmatched',
      });
    }
  });

  // Pass 6: Split 1-to-N matching (1 bank row == sum of 2..4 unused book vouchers within ±tol days)
  accountLines.forEach((line) => {
    if (usedBankLineIds.has(line.id)) return;
    const targetAmt = round2(line.credit > 0 ? line.credit : line.debit);
    if (targetAmt <= 0) return;
    const expectBookDebit = line.credit > 0;
    const pool = bankVouchers.filter(
      (bv) =>
        !usedVoucherIds.has(bv.voucher.id) &&
        bv.isBookDebit === expectBookDebit &&
        bv.amount < targetAmt &&
        daysBetween(line.txnDate, bv.voucher.voucherDate) <= Math.max(tol, 7)
    );
    if (pool.length >= 2) {
      // Search pairs first, then triples
      let matchedCombo: typeof bankVouchers | null = null;
      for (let i = 0; i < pool.length && !matchedCombo; i++) {
        for (let j = i + 1; j < pool.length; j++) {
          if (Math.abs(pool[i].amount + pool[j].amount - targetAmt) <= 1.0) {
            matchedCombo = [pool[i], pool[j]];
            break;
          }
          for (let k = j + 1; k < pool.length; k++) {
            if (Math.abs(pool[i].amount + pool[j].amount + pool[k].amount - targetAmt) <= 1.0) {
              matchedCombo = [pool[i], pool[j], pool[k]];
              break;
            }
          }
          if (matchedCombo) break;
        }
      }
      if (matchedCombo) {
        usedBankLineIds.add(line.id);
        matchedCombo.forEach((c) => usedVoucherIds.add(c.voucher.id));
        const sumAmt = round2(matchedCombo.reduce((s, c) => s + c.amount, 0));
        lineReconMap.set(line.id, {
          linkedVoucherIds: matchedCombo.map((c) => c.voucher.id),
          bookDebit: expectBookDebit ? sumAmt : 0,
          bookCredit: expectBookDebit ? 0 : sumAmt,
          confidence: 92,
          explanation: `Split 1-to-${matchedCombo.length} match: ${matchedCombo.map((c) => c.voucher.voucherNo).join(' + ')} = ₹${sumAmt.toFixed(2)}`,
          status14: 'Matched (Split / Multi-Entry)',
          reconLegacy: 'Matched (Fuzzy)',
        });
      }
    }
  });

  // Pass 7: Batch N-to-1 matching (2..4 bank rows summing to 1 unused book voucher)
  bankVouchers.forEach((bv) => {
    if (usedVoucherIds.has(bv.voucher.id)) return;
    const pool = accountLines.filter(
      (l) =>
        !usedBankLineIds.has(l.id) &&
        ((bv.isBookDebit && l.credit > 0) || (!bv.isBookDebit && l.debit > 0)) &&
        round2(l.credit > 0 ? l.credit : l.debit) < bv.amount &&
        daysBetween(l.txnDate, bv.voucher.voucherDate) <= Math.max(tol, 7)
    );
    if (pool.length < 2) return;
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const amtI = round2(pool[i].credit > 0 ? pool[i].credit : pool[i].debit);
        const amtJ = round2(pool[j].credit > 0 ? pool[j].credit : pool[j].debit);
        if (Math.abs(amtI + amtJ - bv.amount) <= 1.0) {
          usedVoucherIds.add(bv.voucher.id);
          [pool[i], pool[j]].forEach((l) => {
            usedBankLineIds.add(l.id);
            const amtL = round2(l.credit > 0 ? l.credit : l.debit);
            lineReconMap.set(l.id, {
              linkedVoucherIds: [bv.voucher.id],
              bookDebit: bv.isBookDebit ? round2(amtL) : 0,
              bookCredit: bv.isBookDebit ? 0 : round2(amtL),
              confidence: 90,
              explanation: `Multi-bank N-to-1 batch match into ${bv.voucher.voucherNo} (Total ₹${bv.amount.toFixed(2)})`,
              status14: 'Matched (Split / Multi-Entry)',
              reconLegacy: 'Matched (Fuzzy)',
            });
          });
          return;
        }
      }
    }
  });

  // Pass 8 & 9: Classify remaining Unmatched Bank lines (Bank Charges, Interest, Reversal/Bounce, Unmatched Bank Only)
  accountLines.forEach((line) => {
    if (usedBankLineIds.has(line.id)) return;
    const upper = (line.originalNarration || line.narration).toUpperCase();
    const isRev = /REVERSAL|REV\b|BOUNCE|DISHONOUR|RETURN|FAILED|REJECTED/i.test(upper);
    const isChg =
      line.debit > 0 &&
      (/BANK CHG|SMS CHG|MAB|FOLIO|SERVICE CHARGE|PROCESSING FEE|PENALTY|DEMAND DRAFT CHG|NEFT CHG|IMPS CHG/i.test(upper) ||
        line.txnType === 'Bank Charges');
    const isInt =
      line.credit > 0 &&
      (/INTEREST|INT\.PD|CREDIT INT|DIVIDEND/i.test(upper) || line.txnType === 'Interest');

    let status14: BankReconciliationStatus14 = 'Unmatched (Bank Only)';
    let explanation = 'Present in Bank Statement; not recorded in Books Bank Ledger.';
    let suggestedJvNote = '';
    if (isRev) {
      status14 = 'Reversal / Dishonour';
      explanation = 'Detected reversal/cheque dishonour — pass reversal JV after verification.';
      suggestedJvNote = `Reversal JV required for ₹${(line.debit || line.credit).toFixed(2)}`;
    } else if (isChg) {
      status14 = 'Bank Charges (Auto-Entry Pending)';
      explanation = `Unrecorded Bank Charges ₹${line.debit.toFixed(2)} — ready for Approval-gated Payment/Charges JV.`;
      suggestedJvNote = `Dr Bank Charges & Processing Fees ₹${line.debit.toFixed(2)} / Cr ${params.bankAccount.bankName}`;
    } else if (isInt) {
      status14 = 'Interest / Dividend (Auto-Entry Pending)';
      explanation = `Unrecorded Bank Credit Interest/Dividend ₹${line.credit.toFixed(2)} — ready for Approval-gated Receipt JV.`;
      suggestedJvNote = `Dr ${params.bankAccount.bankName} ₹${line.credit.toFixed(2)} / Cr Bank Interest Income`;
    }

    lineReconMap.set(line.id, {
      linkedVoucherIds: [],
      bookDebit: 0,
      bookCredit: 0,
      confidence: isChg || isInt ? 94 : 0,
      explanation,
      status14,
      reconLegacy: 'Unmatched',
      suggestedJvNote,
    });
  });

  // Pass 10: Build updated BankStatementLines & Unmatched Books rows (Timing Differences)
  const updatedAccountLinesMap = new Map<string, BankStatementLine>();
  const rows: EnterpriseReconRow[] = [];

  accountLines.forEach((line) => {
    const rec = lineReconMap.get(line.id);
    if (!rec) return;
    const diff = round2(
      line.credit - line.debit - (rec.bookDebit - rec.bookCredit)
    );
    const updatedLine: BankStatementLine = {
      ...line,
      reconStatus: rec.reconLegacy,
      reconStatus14: rec.status14,
      matchedVoucherId: rec.linkedVoucherIds[0],
      linkedBookVoucherIds: rec.linkedVoucherIds,
      matchConfidencePct: rec.confidence,
      matchExplanation: rec.explanation,
      suggestedJvNote: rec.suggestedJvNote || line.suggestedJvNote,
      varianceAmount: diff,
      matchTier:
        rec.status14.startsWith('Matched') || rec.status14 === 'Manually Reconciled'
          ? 'Matched'
          : rec.status14 === 'Partially Matched'
          ? 'Partially Matched'
          : 'Unmatched',
    };
    updatedAccountLinesMap.set(line.id, updatedLine);

    const bookNarr =
      rec.linkedVoucherIds.length > 0
        ? rec.linkedVoucherIds
            .map((vid) => {
              const found = bankVouchers.find((b) => b.voucher.id === vid);
              return found ? `${found.voucher.voucherNo}: ${found.voucher.narration}` : vid;
            })
            .join(' | ')
        : 'Not recorded in Books';

    rows.push({
      id: `rr-${line.id}`,
      side: 'Bank',
      date: line.txnDate,
      bankLineId: line.id,
      voucherId: rec.linkedVoucherIds[0],
      linkedVoucherIds: rec.linkedVoucherIds,
      bankNarration: line.originalNarration || line.narration,
      bookNarration: bookNarr,
      referenceNo: line.referenceNo || line.utrNumber || line.chequeNumber || '-',
      bankDebit: round2(line.debit),
      bankCredit: round2(line.credit),
      bookDebit: rec.bookDebit,
      bookCredit: rec.bookCredit,
      difference: diff,
      matchConfidencePct: rec.confidence,
      matchExplanation: rec.explanation,
      reconStatus14: rec.status14,
      suggestedLedger: line.suggestedLedger || 'Suspense / Unclassified Clearing',
      suggestedJvNote: rec.suggestedJvNote || '-',
      reviewerName: line.reviewerName || '-',
    });
  });

  const unmatchedBookVouchers: AccountingVoucher[] = [];
  let addUnpresentedCheques = 0;
  let lessDepositsInTransit = 0;

  bankVouchers.forEach((bv) => {
    if (usedVoucherIds.has(bv.voucher.id)) return;
    unmatchedBookVouchers.push(bv.voucher);
    const hasChqOrPay = !bv.isBookDebit;
    const isTransit = bv.isBookDebit;
    if (hasChqOrPay) addUnpresentedCheques = round2(addUnpresentedCheques + bv.amount);
    if (isTransit) lessDepositsInTransit = round2(lessDepositsInTransit + bv.amount);

    const status14: BankReconciliationStatus14 = hasChqOrPay
      ? 'Timing Difference (Cheque Issued, Not Cleared)'
      : isTransit
      ? 'Timing Difference (Deposit in Transit)'
      : 'Unmatched (Books Only)';

    rows.push({
      id: `rr-vch-${bv.voucher.id}`,
      side: 'Books Only',
      date: bv.voucher.voucherDate,
      voucherId: bv.voucher.id,
      linkedVoucherIds: [bv.voucher.id],
      bankNarration: 'Not reflected in Bank Statement',
      bookNarration: `${bv.voucher.voucherNo} · ${bv.voucher.narration}`,
      referenceNo: bv.voucher.referenceNo || bv.voucher.voucherNo,
      bankDebit: 0,
      bankCredit: 0,
      bookDebit: bv.isBookDebit ? bv.amount : 0,
      bookCredit: bv.isBookDebit ? 0 : bv.amount,
      difference: bv.isBookDebit ? -bv.amount : bv.amount,
      matchConfidencePct: 0,
      matchExplanation: hasChqOrPay
        ? 'Issued / paid in Books Bank Ledger, pending clearing in Bank Statement.'
        : 'Deposited / receipt recorded in Books, pending credit in Bank Statement.',
      reconStatus14: status14,
      suggestedLedger: bv.bankLine.ledgerName,
      suggestedJvNote: 'Timing difference — verify clearing in subsequent period',
      reviewerName: '-',
    });
  });

  // Sort unified line-item comparison chronologically
  rows.sort((a, b) => a.date.localeCompare(b.date));

  const updatedBankLines = params.bankLines.map((l) => updatedAccountLinesMap.get(l.id) || l);

  // Formal BRS calculation (No double counting):
  // Book Balance = Opening Balance of Bank Account + Book Dr (Receipts) - Book Cr (Payments)
  const bookTotalDr = round2(bankVouchers.filter((b) => b.isBookDebit).reduce((s, b) => s + b.amount, 0));
  const bookTotalCr = round2(bankVouchers.filter((b) => !b.isBookDebit).reduce((s, b) => s + b.amount, 0));
  const bookBalance = round2((params.bankAccount.openingBalance || 0) + bookTotalDr - bookTotalCr);

  let addDirectBankCredits = 0;
  let lessUnrecordedBankCharges = 0;
  const proposedBankAdjustmentLines: BankStatementLine[] = [];

  updatedAccountLinesMap.forEach((l) => {
    if (
      l.reconStatus14 === 'Interest / Dividend (Auto-Entry Pending)' ||
      l.reconStatus14 === 'Bank Charges (Auto-Entry Pending)'
    ) {
      proposedBankAdjustmentLines.push(l);
    }
    if (
      l.reconStatus14 === 'Unmatched (Bank Only)' ||
      l.reconStatus14 === 'Interest / Dividend (Auto-Entry Pending)' ||
      l.reconStatus14 === 'Bank Charges (Auto-Entry Pending)' ||
      l.reconStatus14 === 'Reversal / Dishonour'
    ) {
      addDirectBankCredits = round2(addDirectBankCredits + (l.credit || 0));
      lessUnrecordedBankCharges = round2(lessUnrecordedBankCharges + (l.debit || 0));
    }
  });

  const computedAdjustedBankBalance = round2(
    bookBalance + addUnpresentedCheques + addDirectBankCredits - lessDepositsInTransit - lessUnrecordedBankCharges
  );

  const orderedBank = [...updatedAccountLinesMap.values()].sort((a, b) => a.txnDate.localeCompare(b.txnDate));
  const lastBank = orderedBank[orderedBank.length - 1];
  const statementClosingBalance = lastBank
    ? round2(lastBank.closingBalance || (params.bankAccount.openingBalance || 0) + orderedBank.reduce((s, l) => s + l.credit - l.debit, 0))
    : round2(params.bankAccount.openingBalance || 0);

  const reconciliationDifference = round2(computedAdjustedBankBalance - statementClosingBalance);

  const countsByStatus: Record<BankReconciliationStatus14, number> = {
    'Matched (Exact)': 0,
    'Matched (Tolerance)': 0,
    'Matched (Split / Multi-Entry)': 0,
    'Suggested Match (Review Required)': 0,
    'Partially Matched': 0,
    'Unmatched (Bank Only)': 0,
    'Unmatched (Books Only)': 0,
    'Timing Difference (Cheque Issued, Not Cleared)': 0,
    'Timing Difference (Deposit in Transit)': 0,
    'Bank Charges (Auto-Entry Pending)': 0,
    'Interest / Dividend (Auto-Entry Pending)': 0,
    'Reversal / Dishonour': 0,
    'Duplicate Flagged': 0,
    'Manually Reconciled': 0,
  };
  rows.forEach((r) => {
    countsByStatus[r.reconStatus14] = (countsByStatus[r.reconStatus14] || 0) + 1;
  });

  return {
    updatedBankLines,
    rows,
    unmatchedBookVouchers,
    proposedBankAdjustmentLines,
    bookBalance,
    addUnpresentedCheques,
    addDirectBankCredits,
    lessDepositsInTransit,
    lessUnrecordedBankCharges,
    computedAdjustedBankBalance,
    statementClosingBalance,
    reconciliationDifference,
    countsByStatus,
  };
}

export function buildApprovedBankAdjustmentVoucher(params: {
  bankLine: BankStatementLine;
  bankAccount: BankAccountRecord;
  ledgers: LedgerAccount[];
  counterLedgerIdOrName: string;
  approverName: string;
}): { voucher: AccountingVoucher; updatedBankLine: BankStatementLine } {
  const clientLedgers = params.ledgers.filter((l) => l.code === params.bankLine.code);
  const bankLedger =
    clientLedgers.find((l) => l.id === params.bankAccount.linkedLedgerId) ||
    clientLedgers.find((l) => l.isBankLedger) || {
      id: params.bankAccount.linkedLedgerId || `ldg-${params.bankLine.code}-bank`,
      name: `${params.bankAccount.bankName} Account`,
    };

  const counterLedger =
    clientLedgers.find(
      (l) =>
        l.id === params.counterLedgerIdOrName ||
        l.name.toLowerCase() === params.counterLedgerIdOrName.toLowerCase()
    ) || {
      id: params.counterLedgerIdOrName,
      name: params.counterLedgerIdOrName,
    };

  const isBankReceipt = params.bankLine.credit > 0;
  const amount = round2(isBankReceipt ? params.bankLine.credit : params.bankLine.debit);
  const isCharge = params.bankLine.reconStatus14 === 'Bank Charges (Auto-Entry Pending)' || params.bankLine.txnType === 'Bank Charges';
  const voucherType: VoucherType = isBankReceipt ? 'Receipt' : isCharge ? 'Bank Charges' : 'Payment';

  const lines: VoucherLine[] = isBankReceipt
    ? [
        { id: `vl-${uid()}`, ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Dr', amount },
        { id: `vl-${uid()}`, ledgerId: counterLedger.id, ledgerName: counterLedger.name, drCr: 'Cr', amount },
      ]
    : [
        { id: `vl-${uid()}`, ledgerId: counterLedger.id, ledgerName: counterLedger.name, drCr: 'Dr', amount },
        { id: `vl-${uid()}`, ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Cr', amount },
      ];

  const voucherId = `vch-brs-${uid()}`;
  const voucher: AccountingVoucher = {
    id: voucherId,
    code: params.bankLine.code,
    fy: params.bankLine.fy,
    voucherNo: `BRS-${params.bankLine.txnDate.replace(/-/g, '')}-${voucherId.slice(-4).toUpperCase()}`,
    voucherType,
    voucherDate: params.bankLine.txnDate,
    referenceNo: params.bankLine.referenceNo || undefined,
    narration: `${params.bankLine.originalNarration || params.bankLine.narration} [Approved via BRS by ${params.approverName}]`,
    lines,
    totalDebit: amount,
    totalCredit: amount,
    status: 'Approved',
    entryNature: 'Standard Transaction',
    sourceBankLineId: params.bankLine.id,
    createdBy: params.approverName,
    createdAt: new Date().toISOString(),
  };

  const updatedBankLine: BankStatementLine = {
    ...params.bankLine,
    suggestedLedger: counterLedger.name,
    classificationStatus: 'Manually Approved',
    reviewStatus: 'Posted to Books',
    reconStatus: isCharge ? 'Bank Charge Posted' : 'Manual Match',
    reconStatus14: 'Manually Reconciled',
    matchTier: 'Matched',
    matchedVoucherId: voucherId,
    linkedBookVoucherIds: [voucherId],
    matchConfidencePct: 100,
    matchExplanation: `Approved adjustment JV ${voucher.voucherNo} posted by ${params.approverName}`,
    varianceAmount: 0,
    reviewerName: params.approverName,
  };

  return { voucher, updatedBankLine };
}

export function buildBankReconciliationSnapshot(params: {
  clientCode: string;
  fy: string;
  bankAccount: BankAccountRecord;
  toleranceDays: number;
  recon: EnterpriseReconResult;
  preparedBy: string;
  reviewedBy?: string;
  notes?: string;
}): BankReconciliationSnapshot {
  const matchedCount =
    params.recon.countsByStatus['Matched (Exact)'] +
    params.recon.countsByStatus['Matched (Tolerance)'] +
    params.recon.countsByStatus['Matched (Split / Multi-Entry)'] +
    params.recon.countsByStatus['Manually Reconciled'];

  const unmatchedBankCount =
    params.recon.countsByStatus['Unmatched (Bank Only)'] +
    params.recon.countsByStatus['Bank Charges (Auto-Entry Pending)'] +
    params.recon.countsByStatus['Interest / Dividend (Auto-Entry Pending)'] +
    params.recon.countsByStatus['Reversal / Dishonour'];

  const unmatchedBooksCount =
    params.recon.countsByStatus['Unmatched (Books Only)'] +
    params.recon.countsByStatus['Timing Difference (Cheque Issued, Not Cleared)'] +
    params.recon.countsByStatus['Timing Difference (Deposit in Transit)'];

  return {
    id: `brs-snap-${uid()}`,
    code: params.clientCode,
    fy: params.fy,
    bankAccountId: params.bankAccount.id,
    bankName: params.bankAccount.bankName,
    asOnDate: new Date().toISOString().slice(0, 10),
    toleranceDays: params.toleranceDays,
    bookBalance: params.recon.bookBalance,
    addUnpresentedCheques: params.recon.addUnpresentedCheques,
    addDirectBankCredits: params.recon.addDirectBankCredits,
    lessDepositsInTransit: params.recon.lessDepositsInTransit,
    lessUnrecordedBankCharges: params.recon.lessUnrecordedBankCharges,
    computedAdjustedBankBalance: params.recon.computedAdjustedBankBalance,
    statementClosingBalance: params.recon.statementClosingBalance,
    reconciliationDifference: params.recon.reconciliationDifference,
    matchedCount,
    unmatchedBankCount,
    unmatchedBooksCount,
    splitMatchedCount: params.recon.countsByStatus['Matched (Split / Multi-Entry)'],
    preparedBy: params.preparedBy,
    reviewedBy: params.reviewedBy,
    status: Math.abs(params.recon.reconciliationDifference) <= 1 ? 'Reviewed' : 'Draft',
    createdAt: new Date().toISOString(),
    notes: params.notes,
  };
}

/* ============================================================================
 * 4. DEBIT/CREDIT ENTRY MAPPER (1-TO-1, 1-TO-MANY, MANY-TO-1, PARTIAL + AUDIT TRAIL)
 * ============================================================================ */

export function applyDrCrEntryMapping(params: {
  existingMapping?: DrCrEntryMapping;
  clientCode: string;
  fy: string;
  sourceType: DrCrEntryMapping['sourceType'];
  sourceLineId: string;
  sourceDate: string;
  sourceNarration: string;
  totalAmount: number;
  sourceDirection: 'Debit' | 'Credit';
  mappingMode: DrCrEntryMapping['mappingMode'];
  allocations: DrCrAllocationLine[];
  notes?: string;
  actor: string;
}): { ok: boolean; error?: string; mapping?: DrCrEntryMapping } {
  const totalAmount = round2(params.totalAmount);
  if (totalAmount <= 0) return { ok: false, error: 'Source transaction amount must be greater than zero.' };

  const sumAllocated = round2(
    params.allocations.reduce((s, a) => s + Math.max(0, Number(a.allocatedAmount || 0)), 0)
  );
  if (sumAllocated <= 0) {
    return { ok: false, error: 'Allocate a positive amount to at least one ledger.' };
  }
  if (sumAllocated > totalAmount + 0.01) {
    return {
      ok: false,
      error: `Over-allocation rejected: Allocated ₹${sumAllocated.toFixed(2)} exceeds source amount ₹${totalAmount.toFixed(2)}.`,
    };
  }

  const remainingAmount = round2(Math.max(0, totalAmount - sumAllocated));
  const status: DrCrEntryMapping['status'] =
    remainingAmount <= 0.01 ? 'Fully Mapped' : 'Partially Mapped';

  const now = new Date().toISOString();
  const historyEntry = {
    id: `dmh-${uid()}`,
    timestamp: now,
    actor: params.actor,
    action: (status === 'Fully Mapped' ? 'Mapped' : 'Partial Mapped') as 'Mapped' | 'Partial Mapped',
    detail: `${params.mappingMode}: ₹${sumAllocated.toFixed(2)} mapped across ${params.allocations.length} ledger line(s); remaining ₹${remainingAmount.toFixed(2)}`,
  };

  return {
    ok: true,
    mapping: {
      id: params.existingMapping?.id || `drcr-${uid()}`,
      code: params.clientCode,
      fy: params.fy,
      sourceType: params.sourceType,
      sourceLineId: params.sourceLineId,
      sourceDate: params.sourceDate,
      sourceNarration: params.sourceNarration,
      totalAmount,
      sourceDirection: params.sourceDirection,
      mappingMode: params.mappingMode,
      allocations: params.allocations.map((a) => ({ ...a, allocatedAmount: round2(a.allocatedAmount) })),
      allocatedAmount: sumAllocated,
      remainingAmount,
      linkedVoucherId: params.existingMapping?.linkedVoucherId,
      status,
      notes: params.notes,
      history: [...(params.existingMapping?.history || []), historyEntry],
      updatedAt: now,
    },
  };
}

export function unmapDrCrEntryMapping(
  mapping: DrCrEntryMapping,
  actor: string,
  reason = 'Unmapped by reviewer'
): DrCrEntryMapping {
  const now = new Date().toISOString();
  return {
    ...mapping,
    allocations: [],
    allocatedAmount: 0,
    remainingAmount: mapping.totalAmount,
    status: 'Unmapped',
    history: [
      ...mapping.history,
      {
        id: `dmh-${uid()}`,
        timestamp: now,
        actor,
        action: 'Unmapped',
        detail: `${reason} (Previous allocated ₹${mapping.allocatedAmount.toFixed(2)} cleared)`,
      },
    ],
    updatedAt: now,
  };
}

export function postDrCrMappingToVoucher(params: {
  mapping: DrCrEntryMapping;
  counterBankOrCashLedger: { id: string; name: string };
  actor: string;
  voucherType?: VoucherType;
}): { ok: boolean; error?: string; voucher?: AccountingVoucher; updatedMapping?: DrCrEntryMapping } {
  const { mapping } = params;
  if (mapping.allocations.length === 0 || mapping.allocatedAmount <= 0) {
    return { ok: false, error: 'Cannot post an empty Dr/Cr mapping.' };
  }
  if (mapping.remainingAmount > 0.01) {
    return {
      ok: false,
      error: `Cannot post partial mapping: ₹${mapping.remainingAmount.toFixed(2)} remains unallocated.`,
    };
  }

  const counterSide: 'Dr' | 'Cr' = mapping.sourceDirection === 'Credit' ? 'Dr' : 'Cr';
  const lines: VoucherLine[] = [
    {
      id: `vl-${uid()}`,
      ledgerId: params.counterBankOrCashLedger.id,
      ledgerName: params.counterBankOrCashLedger.name,
      drCr: counterSide,
      amount: mapping.allocatedAmount,
      narration: mapping.sourceNarration,
    },
    ...mapping.allocations.map((a) => ({
      id: `vl-${uid()}`,
      ledgerId: a.ledgerId,
      ledgerName: a.ledgerName,
      drCr: (mapping.sourceDirection === 'Credit' ? 'Cr' : 'Dr') as 'Dr' | 'Cr',
      amount: a.allocatedAmount,
      billRef: a.billRef,
      narration: a.remarks || mapping.notes,
    })),
  ];

  const totalDebit = round2(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0));
  const totalCredit = round2(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0));
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    return { ok: false, error: `Dr (${totalDebit}) and Cr (${totalCredit}) mismatch.` };
  }

  const voucherId = `vch-map-${uid()}`;
  const voucher: AccountingVoucher = {
    id: voucherId,
    code: mapping.code,
    fy: mapping.fy,
    voucherNo: `MAP-${mapping.sourceDate.replace(/-/g, '')}-${voucherId.slice(-4).toUpperCase()}`,
    voucherType: params.voucherType || (mapping.sourceDirection === 'Credit' ? 'Receipt' : 'Payment'),
    voucherDate: mapping.sourceDate,
    narration: `${mapping.sourceNarration}${mapping.notes ? ` · ${mapping.notes}` : ''}`,
    lines,
    totalDebit,
    totalCredit,
    status: 'Approved',
    sourceBankLineId: mapping.sourceType === 'Bank Statement Line' ? mapping.sourceLineId : undefined,
    createdBy: params.actor,
    createdAt: new Date().toISOString(),
  };

  const now = new Date().toISOString();
  return {
    ok: true,
    voucher,
    updatedMapping: {
      ...mapping,
      linkedVoucherId: voucherId,
      status: 'Posted',
      history: [
        ...mapping.history,
        {
          id: `dmh-${uid()}`,
          timestamp: now,
          actor: params.actor,
          action: 'Posted Voucher',
          detail: `Posted balanced voucher ${voucher.voucherNo} (₹${totalDebit.toFixed(2)})`,
        },
      ],
      updatedAt: now,
    },
  };
}

/* ============================================================================
 * 5. INVOICE-TO-ACCOUNTING PROPOSAL (PART 5.2)
 * ============================================================================ */

export function generateInvoiceVoucherProposalFromUpload(params: {
  clientCode: string;
  fy: string;
  sourceDocId?: string;
  sourceFileName: string;
  rawText: string;
  invoiceCategory?: InvoiceVoucherProposal['invoiceCategory'];
  ledgers: LedgerAccount[];
}): InvoiceVoucherProposal {
  const txt = String(params.rawText || '');
  const gstinMatch = txt.match(/\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/);
  const panMatch = txt.match(/\b([A-Z]{5}\d{4}[A-Z])\b/);
  const invMatch = txt.match(/(?:Invoice\s*(?:No|Number|#)|Bill\s*No)\s*[:\-#]?\s*([A-Z0-9\/\-]{3,32})/i);
  const dateMatch = txt.match(/(?:Invoice\s*Date|Bill\s*Date|Date)\s*[:\-]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/i);
  const supplierMatch = txt.match(/(?:Supplier|Vendor|From|Billed\s*By|Party\s*Name|M\/s\.?)\s*[:\-]?\s*([^\r\n]{3,65})/i);

  const taxableMatch = txt.match(/(?:Taxable\s*(?:Value|Amount)|Sub\s*Total|Basic\s*Amount)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+\.?\d*)/i);
  const cgstMatch = txt.match(/CGST\s*(?:@\s*[\d\.]+%?)?\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+\.?\d*)/i);
  const sgstMatch = txt.match(/SGST\s*(?:@\s*[\d\.]+%?)?\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+\.?\d*)/i);
  const igstMatch = txt.match(/IGST\s*(?:@\s*[\d\.]+%?)?\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+\.?\d*)/i);
  const totalMatch = txt.match(/(?:Grand\s*Total|Invoice\s*Total|Total\s*Amount|Net\s*Payable)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+\.?\d*)/i);

  const cgstAmount = round2(cgstMatch ? cleanAmount(cgstMatch[1]) : 0);
  const sgstAmount = round2(sgstMatch ? cleanAmount(sgstMatch[1]) : 0);
  const igstAmount = round2(igstMatch ? cleanAmount(igstMatch[1]) : 0);
  const gstSum = round2(cgstAmount + sgstAmount + igstAmount);

  let taxableValue = round2(taxableMatch ? cleanAmount(taxableMatch[1]) : 0);
  let totalAmount = round2(totalMatch ? cleanAmount(totalMatch[1]) : 0);
  if (totalAmount > 0 && taxableValue === 0) {
    taxableValue = round2(Math.max(0, totalAmount - gstSum));
  } else if (taxableValue > 0 && totalAmount === 0) {
    totalAmount = round2(taxableValue + gstSum);
  }

  const lower = txt.toLowerCase();
  const isAsset = /laptop|macbook|computer|server|printer|machinery|furniture|air\s*conditioner|vehicle|equipment/i.test(lower) && taxableValue >= 20000;
  const isSales = params.invoiceCategory === 'Sales Invoice' || /tax\s*invoice\s+issued\s+to/i.test(lower);
  const category: InvoiceVoucherProposal['invoiceCategory'] =
    params.invoiceCategory || (isSales ? 'Sales Invoice' : isAsset ? 'Capital Asset Bill' : 'Purchase Bill');

  const nature: InvoiceVoucherProposal['assetOrExpenseNature'] = isSales
    ? 'Sales Revenue'
    : isAsset
    ? 'Fixed Asset'
    : /rent|consulting|legal|audit|software|cloud|internet|advertising|repair|travelling/i.test(lower)
    ? 'Expense'
    : 'Purchase / Inventory';

  // TDS applicability detection (194J, 194C, 194I, 194H)
  let tdsApplicable = false;
  let tdsSection = '';
  let tdsRate = 0;
  if (!isSales && taxableValue > 0) {
    if (/consult|professional|audit|legal|technical|architect|advocate|retainer/i.test(lower) && taxableValue >= 30000) {
      tdsApplicable = true;
      tdsSection = '194J(b) - 10%';
      tdsRate = 0.1;
    } else if (/rent|lease\s*rent/i.test(lower) && taxableValue >= 50000) {
      tdsApplicable = true;
      tdsSection = '194I - 10%';
      tdsRate = 0.1;
    } else if (/contract|job\s*work|freight|labour|security|housekeeping|maintenance/i.test(lower) && taxableValue >= 30000) {
      tdsApplicable = true;
      tdsSection = '194C - 2%';
      tdsRate = 0.02;
    } else if (/commission|brokerage/i.test(lower) && taxableValue >= 15000) {
      tdsApplicable = true;
      tdsSection = '194H - 5%';
      tdsRate = 0.05;
    }
  }
  const tdsAmount = tdsApplicable ? Math.round(taxableValue * tdsRate) : 0;

  const clientLedgers = params.ledgers.filter((l) => l.code === params.clientCode);
  const pickLedger = (pattern: RegExp, fallbackId: string, fallbackName: string) => {
    const found = clientLedgers.find((l) => pattern.test(l.name));
    return found ? { id: found.id, name: found.name } : { id: fallbackId, name: fallbackName };
  };

  const headLedger = isSales
    ? pickLedger(/sales|revenue|professional/i, `ldg-${params.clientCode}-sales`, 'Sales & Professional Receipts')
    : isAsset
    ? pickLedger(/fixed\s*asset|equipment|computer|plant/i, `ldg-${params.clientCode}-fa`, 'Fixed Assets / Office Equipment')
    : nature === 'Expense'
    ? pickLedger(/rent|office|expense/i, `ldg-${params.clientCode}-rent`, 'Office Rent & Utilities')
    : pickLedger(/purchas|direct/i, `ldg-${params.clientCode}-purch`, 'Purchases & Direct Expenses');

  const partyLedger = isSales
    ? pickLedger(/debtor/i, `ldg-${params.clientCode}-dr`, 'Sundry Debtors Control')
    : pickLedger(/creditor/i, `ldg-${params.clientCode}-cr`, 'Sundry Creditors Control');

  const gstLedger = isSales
    ? pickLedger(/output\s*gst/i, `ldg-${params.clientCode}-gstout`, 'Output GST Payable')
    : pickLedger(/input\s*gst/i, `ldg-${params.clientCode}-gstin`, 'Input GST (CGST/SGST/IGST)');

  const tdsLedger = pickLedger(/tds/i, `ldg-${params.clientCode}-tdspay`, 'TDS / TCS Payable');

  const partyName = (supplierMatch ? supplierMatch[1].trim() : params.sourceFileName.replace(/\.[^.]+$/, '')).slice(0, 65);
  const invoiceNo = invMatch ? invMatch[1].trim() : `INV-${uid().slice(-5).toUpperCase()}`;
  const invoiceDate = dateMatch ? normalizeEnterpriseDate(dateMatch[1]) : new Date().toISOString().slice(0, 10);

  const proposedLines: VoucherLine[] = [];
  if (totalAmount > 0) {
    if (isSales) {
      proposedLines.push({ id: `vl-${uid()}`, ledgerId: partyLedger.id, ledgerName: partyLedger.name, drCr: 'Dr', amount: totalAmount, billRef: invoiceNo });
      if (taxableValue > 0) {
        proposedLines.push({ id: `vl-${uid()}`, ledgerId: headLedger.id, ledgerName: headLedger.name, drCr: 'Cr', amount: taxableValue, billRef: invoiceNo });
      }
      if (gstSum > 0) {
        proposedLines.push({ id: `vl-${uid()}`, ledgerId: gstLedger.id, ledgerName: gstLedger.name, drCr: 'Cr', amount: gstSum, billRef: invoiceNo });
      }
    } else {
      if (taxableValue > 0) {
        proposedLines.push({ id: `vl-${uid()}`, ledgerId: headLedger.id, ledgerName: headLedger.name, drCr: 'Dr', amount: taxableValue, billRef: invoiceNo });
      }
      if (gstSum > 0) {
        proposedLines.push({ id: `vl-${uid()}`, ledgerId: gstLedger.id, ledgerName: gstLedger.name, drCr: 'Dr', amount: gstSum, billRef: invoiceNo });
      }
      const netCreditor = round2(totalAmount - tdsAmount);
      if (netCreditor > 0) {
        proposedLines.push({ id: `vl-${uid()}`, ledgerId: partyLedger.id, ledgerName: partyLedger.name, drCr: 'Cr', amount: netCreditor, billRef: invoiceNo });
      }
      if (tdsAmount > 0) {
        proposedLines.push({ id: `vl-${uid()}`, ledgerId: tdsLedger.id, ledgerName: tdsLedger.name, drCr: 'Cr', amount: tdsAmount, billRef: invoiceNo });
      }
    }
  }

  return {
    id: `invp-${uid()}`,
    code: params.clientCode,
    fy: params.fy,
    sourceDocId: params.sourceDocId,
    sourceFileName: params.sourceFileName,
    invoiceCategory: category,
    partyName,
    partyGstin: gstinMatch ? gstinMatch[1] : undefined,
    partyPan: panMatch ? panMatch[1] : gstinMatch ? gstinMatch[1].slice(2, 12) : undefined,
    invoiceNo,
    invoiceDate,
    taxableValue,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalAmount,
    suggestedHeadLedgerName: headLedger.name,
    assetOrExpenseNature: nature,
    tdsApplicable,
    tdsSection: tdsApplicable ? tdsSection : undefined,
    tdsAmount,
    proposedVoucherType: isSales ? 'Sales' : isAsset || nature === 'Expense' ? 'Journal' : 'Purchase',
    proposedLines,
    approvalStatus: 'Pending Approval',
    createdAt: new Date().toISOString(),
  };
}

export function approveAndPostInvoiceProposal(params: {
  proposal: InvoiceVoucherProposal;
  reviewerName: string;
}): { ok: boolean; error?: string; voucher?: AccountingVoucher; updatedProposal?: InvoiceVoucherProposal } {
  const p = params.proposal;
  const dr = round2(p.proposedLines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0));
  const cr = round2(p.proposedLines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0));
  if (dr <= 0 || Math.abs(dr - cr) > 0.01) {
    return {
      ok: false,
      error: `Invoice proposal cannot post: Dr (${dr.toFixed(2)}) != Cr (${cr.toFixed(2)}). Edit line values first.`,
    };
  }
  const voucherId = `vch-inv-${uid()}`;
  const voucher: AccountingVoucher = {
    id: voucherId,
    code: p.code,
    fy: p.fy,
    voucherNo: p.invoiceNo,
    voucherType: p.proposedVoucherType,
    voucherDate: p.invoiceDate,
    referenceNo: p.invoiceNo,
    narration: `${p.invoiceCategory}: ${p.partyName}${p.partyGstin ? ` (GSTIN ${p.partyGstin})` : ''} · Bill ${p.invoiceNo}`,
    lines: p.proposedLines,
    totalDebit: dr,
    totalCredit: cr,
    status: 'Approved',
    supportingDocRef: p.sourceDocId || p.sourceFileName,
    gstTreatment: p.cgstAmount + p.sgstAmount + p.igstAmount > 0 ? 'ITC / Output GST Recorded' : 'Exempt / Unregistered',
    tdsTcsImplication: p.tdsApplicable ? `TDS ${p.tdsSection} ₹${p.tdsAmount}` : 'None',
    createdBy: params.reviewerName,
    createdAt: new Date().toISOString(),
  };

  return {
    ok: true,
    voucher,
    updatedProposal: {
      ...p,
      approvalStatus: 'Approved & Posted',
      linkedVoucherId: voucherId,
      reviewedBy: params.reviewerName,
      reviewedAt: new Date().toISOString(),
    },
  };
}

/* ============================================================================
 * 6. UNIFIED 14-CLASS ACCOUNTING AUDIT & AI REVIEW AGENT
 * ============================================================================ */

export function runAccounting14IssueAudit(params: {
  clientCode: string;
  fy: string;
  vouchers: AccountingVoucher[];
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  bankLines: BankStatementLine[];
  existingFindings?: AccountingAuditFinding[];
}): AccountingAuditFinding[] {
  const clientVouchers = params.vouchers.filter(
    (v) => v.status !== 'Cancelled' && v.code === params.clientCode && (!params.fy || v.fy === params.fy)
  );
  const clientLedgers = params.ledgers.filter((l) => l.code === params.clientCode);
  const clientBankLines = params.bankLines.filter((b) => b.code === params.clientCode && (!params.fy || b.fy === params.fy));
  const validGroupIds = new Set(params.groups.map((g) => g.id));

  const findings: AccountingAuditFinding[] = [];
  const existingActionMap = new Map((params.existingFindings || []).map((f) => [f.sourceRef + '|' + f.issueClass, f]));

  const addFinding = (f: Omit<AccountingAuditFinding, 'id' | 'code' | 'fy' | 'createdAt' | 'approvalStatus'>) => {
    const prev = existingActionMap.get(f.sourceRef + '|' + f.issueClass);
    findings.push({
      ...f,
      id: prev?.id || `aud-${uid()}`,
      code: params.clientCode,
      fy: params.fy,
      approvalStatus: prev?.approvalStatus || (f.proposedJournalLines?.length ? 'Proposed JV Ready' : 'Open'),
      linkedVoucherId: prev?.linkedVoucherId,
      assignedStaff: prev?.assignedStaff,
      reviewer: prev?.reviewer,
      resolvedAt: prev?.resolvedAt,
      createdAt: prev?.createdAt || new Date().toISOString(),
    });
  };

  // 1. Unbalanced Entry
  clientVouchers.forEach((v) => {
    const dr = round2(v.lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0));
    const cr = round2(v.lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0));
    if (Math.abs(dr - cr) > 0.01) {
      addFinding({
        issueClass: 'Unbalanced Entry',
        severity: 'Critical',
        sourceRef: v.voucherNo,
        title: `Voucher ${v.voucherNo} Dr (₹${dr.toFixed(2)}) ≠ Cr (₹${cr.toFixed(2)})`,
        reason: 'Double-entry imbalance breaks Trial Balance.',
        suggestedCorrection: `Correct voucher line amounts or route ₹${Math.abs(dr - cr).toFixed(2)} difference after verification.`,
        estimatedImpactInr: Math.abs(dr - cr),
      });
    }

    // 2. Sec 40A(3) Cash > 10,000
    const cashCr = v.lines
      .filter((l) => l.drCr === 'Cr' && /cash/i.test(l.ledgerName))
      .reduce((s, l) => s + l.amount, 0);
    if ((v.voucherType === 'Payment' || v.voucherType === 'Purchase') && cashCr > 10000) {
      addFinding({
        issueClass: 'Sec 40A(3) Cash Threshold',
        severity: 'High',
        sourceRef: v.voucherNo,
        title: `Cash payment ₹${cashCr.toLocaleString('en-IN')} exceeds ₹10,000 u/s 40A(3)`,
        reason: 'Cash expenditure > ₹10,000 in a day attracts 100% disallowance in Income Tax computation.',
        suggestedCorrection: 'Verify if covered under Rule 6DD exception or mark Tax Audit 3CD Clause 21(d) disallowance.',
        estimatedImpactInr: cashCr,
      });
    }

    // 3. Fixed Asset Expensed
    v.lines.forEach((ln) => {
      if (
        ln.drCr === 'Dr' &&
        ln.amount >= 25000 &&
        /expense|office|repair|purchase/i.test(ln.ledgerName) &&
        /laptop|macbook|computer|server|furniture|ac |machinery|printer/i.test(v.narration)
      ) {
        addFinding({
          issueClass: 'Fixed Asset Expensed',
          severity: 'High',
          sourceRef: v.voucherNo,
          title: `Capital item ₹${ln.amount.toLocaleString('en-IN')} booked as revenue expense (${ln.ledgerName})`,
          reason: 'Sec 37(1) / AS-10 prohibits expensing enduring capital equipment.',
          suggestedCorrection: 'Reclassify from Expense to Fixed Assets and claim depreciation u/s 32.',
          estimatedImpactInr: ln.amount,
          proposedVoucherType: 'Adjustment',
          proposedJournalLines: [
            { id: `vl-${uid()}`, ledgerId: `ldg-${params.clientCode}-fa`, ledgerName: 'Property, Plant & Equipment', drCr: 'Dr', amount: ln.amount },
            { id: `vl-${uid()}`, ledgerId: ln.ledgerId, ledgerName: ln.ledgerName, drCr: 'Cr', amount: ln.amount },
          ],
        });
      }
    });

    // 4. Personal Expense Mix
    if (/netflix|personal|family|vacation|holiday|swiggy\s*home|jewellery|salon/i.test(v.narration)) {
      addFinding({
        issueClass: 'Personal Expense Mix',
        severity: 'Medium',
        sourceRef: v.voucherNo,
        title: `Possible personal expense in business books (${v.voucherNo})`,
        reason: 'Personal expenditures are disallowable u/s 37(1) and must be debited to Proprietor Drawings / Director Loan.',
        suggestedCorrection: 'Reclassify debit to Capital Drawings / Partner Drawings.',
        estimatedImpactInr: v.totalDebit,
      });
    }
  });

  // 5. Duplicate Vendor Bill (same date+amount or invoice pattern)
  const seenBills = new Map<string, string>();
  clientVouchers
    .filter((v) => v.voucherType === 'Purchase')
    .forEach((v) => {
      const k = `${v.voucherDate}|${v.totalDebit.toFixed(2)}|${(v.referenceNo || v.narration).slice(0, 25).toLowerCase()}`;
      if (seenBills.has(k)) {
        addFinding({
          issueClass: 'Duplicate Vendor Bill',
          severity: 'High',
          sourceRef: v.voucherNo,
          title: `Potential duplicate Purchase Bill ${v.voucherNo} (matches ${seenBills.get(k)})`,
          reason: 'Same date, amount, and bill reference detected.',
          suggestedCorrection: 'Verify supplier bill and cancel duplicate entry if double-booked.',
          estimatedImpactInr: v.totalDebit,
        });
      } else {
        seenBills.set(k, v.voucherNo);
      }
    });

  // 6. Unmapped Ledger & Suspense Balance & Negative Cash/Bank
  clientLedgers.forEach((l) => {
    if (!l.groupId || !validGroupIds.has(l.groupId)) {
      addFinding({
        issueClass: 'Unmapped Ledger',
        severity: 'High',
        sourceRef: l.name,
        title: `Ledger "${l.name}" has missing Account Group`,
        reason: 'Ungrouped ledgers cannot classify correctly into P&L / Balance Sheet / Schedule III.',
        suggestedCorrection: 'Assign valid Schedule III Account Group in Ledger Management.',
        estimatedImpactInr: l.openingBalance || 0,
      });
    }
  });

  // 7. Bank Statement lines (Unreconciled, Bank Charges, Interest, Duplicate)
  const bChgLedger = clientLedgers.find((l) => /bank\s*charge/i.test(l.name)) || {
    id: `ldg-${params.clientCode}-bchg`,
    name: 'Bank Charges & Processing Fees',
  };
  const intLedger = clientLedgers.find((l) => /interest\s*income/i.test(l.name)) || {
    id: `ldg-${params.clientCode}-intinc`,
    name: 'Bank Interest Income',
  };
  const bankLedger = clientLedgers.find((l) => l.isBankLedger) || {
    id: `ldg-${params.clientCode}-bank`,
    name: 'Main Current Bank Account',
  };

  clientBankLines.forEach((b) => {
    if (b.duplicateOfId || b.reconStatus14 === 'Duplicate Flagged') {
      addFinding({
        issueClass: 'Duplicate Transaction',
        severity: 'Medium',
        sourceRef: b.id,
        title: `Duplicate bank line on ${b.txnDate}: ${b.narration.slice(0, 50)}`,
        reason: 'Statement import flagged identical date, amount, and reference.',
        suggestedCorrection: 'Keep rejected / exclude duplicate from ledger posting.',
        estimatedImpactInr: b.debit || b.credit,
      });
    } else if (b.reconStatus14 === 'Bank Charges (Auto-Entry Pending)' || (b.debit > 0 && b.reconStatus === 'Unmatched' && /charge|sms|folio/i.test(b.narration))) {
      addFinding({
        issueClass: 'Bank Statement vs Ledger Mismatch',
        severity: 'Medium',
        sourceRef: b.id,
        title: `Unrecorded Bank Charges ₹${b.debit.toFixed(2)} on ${b.txnDate}`,
        reason: `Bank statement shows charge "${b.originalNarration || b.narration}" absent in Books.`,
        suggestedCorrection: 'Approve Bank Charges Adjustment JV to record expense and reconcile bank ledger.',
        estimatedImpactInr: b.debit,
        proposedVoucherType: 'Bank Charges',
        proposedJournalLines: [
          { id: `vl-${uid()}`, ledgerId: bChgLedger.id, ledgerName: bChgLedger.name, drCr: 'Dr', amount: b.debit },
          { id: `vl-${uid()}`, ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Cr', amount: b.debit },
        ],
      });
    } else if (b.reconStatus14 === 'Interest / Dividend (Auto-Entry Pending)' || (b.credit > 0 && b.reconStatus === 'Unmatched' && /interest/i.test(b.narration))) {
      addFinding({
        issueClass: 'Bank Statement vs Ledger Mismatch',
        severity: 'Medium',
        sourceRef: b.id,
        title: `Unrecorded Bank Interest ₹${b.credit.toFixed(2)} on ${b.txnDate}`,
        reason: `Bank statement credits interest "${b.originalNarration || b.narration}" absent in Books.`,
        suggestedCorrection: 'Approve Interest Receipt JV to record income and reconcile bank ledger.',
        estimatedImpactInr: b.credit,
        proposedVoucherType: 'Receipt',
        proposedJournalLines: [
          { id: `vl-${uid()}`, ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Dr', amount: b.credit },
          { id: `vl-${uid()}`, ledgerId: intLedger.id, ledgerName: intLedger.name, drCr: 'Cr', amount: b.credit },
        ],
      });
    } else if ((b.classificationStatus === 'Unmapped' || b.classificationStatus === 'Suspense') && b.reviewStatus !== 'Rejected') {
      addFinding({
        issueClass: 'Suspense Balance',
        severity: 'Medium',
        sourceRef: b.id,
        title: `Unclassified / Suspense bank transaction on ${b.txnDate} (₹${(b.debit || b.credit).toFixed(2)})`,
        reason: `Narration "${b.originalNarration || b.narration}" lacks clear ledger classification.`,
        suggestedCorrection: 'Assign correct Party / Head Ledger or use Dr/Cr Entry Mapper.',
        estimatedImpactInr: b.debit || b.credit,
      });
    }
  });

  // 8. Negative Cash / Bank Balance (sign check across Cash/Bank ledgers + vouchers)
  clientLedgers
    .filter((l) => l.isBankLedger || /\b(cash|bank)\b/i.test(l.name))
    .forEach((l) => {
      const grp = params.groups.find((g) => g.id === l.groupId);
      let bal = (l.openingType === 'Dr' ? 1 : -1) * (l.openingBalance || 0);
      clientVouchers.forEach((v) => {
        v.lines.forEach((ln) => {
          if (ln.ledgerId === l.id || ln.ledgerName.toLowerCase() === l.name.toLowerCase()) {
            bal += ln.drCr === 'Dr' ? ln.amount : -ln.amount;
          }
        });
      });
      const isOdOrCc = /overdraft|od\b|cc\b|cash credit/i.test(`${l.name} ${grp?.name || ''}`);
      if (bal < -0.01 && !isOdOrCc) {
        addFinding({
          issueClass: 'Negative Cash / Bank Balance',
          severity: 'Critical',
          sourceRef: l.name,
          title: `Negative balance ₹${Math.abs(bal).toFixed(2)} Cr in "${l.name}"`,
          reason: 'Non-OD Cash/Bank ledger shows credit closing balance, indicating missing receipts or wrong voucher date.',
          suggestedCorrection: 'Verify receipt entries / bank deposit dates or reclassify OD account.',
          estimatedImpactInr: Math.abs(bal),
        });
      }
      if (grp && grp.nature !== 'Asset' && grp.nature !== 'Liability') {
        addFinding({
          issueClass: 'Wrong Accounting Group',
          severity: 'High',
          sourceRef: l.name,
          title: `Cash/Bank ledger "${l.name}" mapped to non-Asset/Liability group "${grp.name}"`,
          reason: 'Wrong Schedule III group distorts Balance Sheet & Cash Flow.',
          suggestedCorrection: 'Move ledger to Cash & Cash Equivalents / Bank Accounts group.',
          estimatedImpactInr: Math.abs(bal),
        });
      }
    });

  // 9. Missing GST Classification & Missing TDS Deduction on Purchase/Expense vouchers
  clientVouchers
    .filter((v) => v.voucherType === 'Purchase' || v.voucherType === 'Sales')
    .forEach((v) => {
      const hasGstLine = v.lines.some((ln) => /gst|cgst|sgst|igst/i.test(ln.ledgerName));
      if (!hasGstLine && !v.gstTreatment && v.totalDebit >= 10000) {
        addFinding({
          issueClass: 'Missing GST Classification',
          severity: 'Info',
          sourceRef: v.voucherNo,
          title: `${v.voucherType} voucher ${v.voucherNo} (₹${v.totalDebit.toLocaleString('en-IN')}) has no GST classification`,
          reason: 'Verify whether supply is Taxable, RCM, Exempt, or Unregistered.',
          suggestedCorrection: 'Update GST Treatment tag or split CGST/SGST/IGST lines.',
          estimatedImpactInr: v.totalDebit,
        });
      }
      const isProfOrContract = /consult|legal|audit|contract|rent|professional|retainer/i.test(v.narration);
      const hasTdsLine = v.lines.some((ln) => /tds/i.test(ln.ledgerName));
      if (v.voucherType === 'Purchase' && isProfOrContract && v.totalDebit >= 30000 && !hasTdsLine && !v.tdsTcsImplication) {
        addFinding({
          issueClass: 'Missing TDS Deduction',
          severity: 'High',
          sourceRef: v.voucherNo,
          title: `Possible TDS 194C/194J/194I non-deduction on ${v.voucherNo} (₹${v.totalDebit.toLocaleString('en-IN')})`,
          reason: 'Expense above statutory threshold lacks TDS deduction or 40(a)(ia) review.',
          suggestedCorrection: 'Deduct applicable TDS or document exemption / lower deduction certificate.',
          estimatedImpactInr: Math.round(v.totalDebit * 0.3),
        });
      }
    });

  // 10. MSME 43B(h) overdue creditor alert (creditors tagged Micro/Small)
  clientLedgers
    .filter((l) => (l.isMsmeSupplier || /micro|small|msme|udyam/i.test(`${l.name} ${l.udyamNo || ''}`)) && (l.openingBalance || 0) > 0)
    .forEach((l) => {
      addFinding({
        issueClass: 'MSME 43B(h) Overdue Payable',
        severity: 'High',
        sourceRef: l.name,
        title: `Verify Sec 43B(h) 45-day payment compliance for MSME creditor "${l.name}"`,
        reason: 'Amounts payable to Micro/Small enterprises beyond 45 days at FY close are disallowable u/s 43B(h).',
        suggestedCorrection: 'Review invoice due dates in Ageing & MSME 43B(h) report before Tax Audit signoff.',
        estimatedImpactInr: l.openingBalance || 0,
      });
    });

  return findings;
}

export function approveAuditFindingProposedJv(params: {
  finding: AccountingAuditFinding;
  reviewerName: string;
}): { ok: boolean; error?: string; voucher?: AccountingVoucher; updatedFinding?: AccountingAuditFinding } {
  const f = params.finding;
  if (!f.proposedJournalLines || f.proposedJournalLines.length < 2) {
    return { ok: false, error: 'Finding does not contain a balanced proposed JV.' };
  }
  const dr = round2(f.proposedJournalLines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0));
  const cr = round2(f.proposedJournalLines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0));
  if (Math.abs(dr - cr) > 0.01) {
    return { ok: false, error: `Proposed JV unbalanced: Dr ${dr} != Cr ${cr}` };
  }
  const voucherId = `vch-aud-${uid()}`;
  const voucher: AccountingVoucher = {
    id: voucherId,
    code: f.code,
    fy: f.fy,
    voucherNo: `AUD-${voucherId.slice(-5).toUpperCase()}`,
    voucherType: f.proposedVoucherType || 'Adjustment',
    voucherDate: new Date().toISOString().slice(0, 10),
    referenceNo: f.sourceRef,
    narration: `${f.title} [Audit Agent JV approved by ${params.reviewerName}]`,
    lines: f.proposedJournalLines,
    totalDebit: dr,
    totalCredit: cr,
    status: 'Approved',
    entryNature: 'Correction / Rectification',
    createdBy: params.reviewerName,
    createdAt: new Date().toISOString(),
  };
  return {
    ok: true,
    voucher,
    updatedFinding: {
      ...f,
      approvalStatus: 'Approved & Posted',
      reviewer: params.reviewerName,
      linkedVoucherId: voucherId,
      resolvedAt: new Date().toISOString(),
    },
  };
}

/* ============================================================================
 * 7. ACCOUNTING COMPLETION DASHBOARD SUMMARY (PART 5.3)
 * ============================================================================ */

export interface AccountingCompletionSummary {
  bankStatementsReceived: number;
  bankStatementsProcessed: number;
  bankTxnsTotal: number;
  reconciledCount: number;
  unmatchedBankCount: number;
  reconciliationPct: number;
  ledgerMappingPendingCount: number;
  salesVouchersPending: number;
  purchaseVouchersPending: number;
  journalVouchersPending: number;
  invoiceProposalsPending: number;
  openAuditFindings: number;
  trialBalancedApproved: boolean;
  completionMeta?: AccountingCompletionMeta;
}

export function computeAccountingCompletionSummary(params: {
  state: AppState;
  clientCode: string;
  fy: string;
  trialBalancedApproved: boolean;
}): AccountingCompletionSummary {
  const { state, clientCode, fy } = params;
  const batches = (state.bankImportBatches || []).filter((b) => b.code === clientCode && b.fy === fy);
  const uploadMetas = (state.bankUploadMetas || []).filter((m) => m.code === clientCode && m.fy === fy);
  const bankLines = (state.bankStatementLines || []).filter((l) => l.code === clientCode && l.fy === fy && l.reviewStatus !== 'Rejected');
  const vouchers = (state.accountingVouchers || []).filter((v) => v.code === clientCode && v.fy === fy && v.status !== 'Cancelled');
  const invProps = (state.invoiceVoucherProposals || []).filter((p) => p.code === clientCode && p.fy === fy);
  const findings = (state.accountingAuditFindings || []).filter((f) => f.code === clientCode && f.fy === fy);

  const reconciledCount = bankLines.filter(
    (l) =>
      l.reconStatus !== 'Unmatched' ||
      l.reconStatus14?.startsWith('Matched') ||
      l.reconStatus14 === 'Manually Reconciled'
  ).length;
  const unmatchedBankCount = bankLines.length - reconciledCount;
  const ledgerMappingPendingCount = bankLines.filter(
    (l) =>
      l.classificationStatus === 'Unmapped' ||
      l.classificationStatus === 'Suspense' ||
      l.classificationStatus === 'Suggested – Review Required' ||
      (!l.classificationStatus && l.reviewStatus === 'Pending Review')
  ).length;

  const salesVouchersPending = vouchers.filter((v) => v.voucherType === 'Sales' && v.status === 'Draft').length;
  const purchaseVouchersPending = vouchers.filter((v) => v.voucherType === 'Purchase' && v.status === 'Draft').length;
  const journalVouchersPending = vouchers.filter(
    (v) => (v.voucherType === 'Journal' || v.voucherType === 'Adjustment') && v.status === 'Draft'
  ).length;

  return {
    bankStatementsReceived: Math.max(batches.length, uploadMetas.length),
    bankStatementsProcessed: batches.filter((b) => b.status === 'Committed').length || uploadMetas.length,
    bankTxnsTotal: bankLines.length,
    reconciledCount,
    unmatchedBankCount,
    reconciliationPct: bankLines.length > 0 ? Math.round((reconciledCount / bankLines.length) * 100) : 0,
    ledgerMappingPendingCount,
    salesVouchersPending,
    purchaseVouchersPending,
    journalVouchersPending,
    invoiceProposalsPending: invProps.filter((p) => p.approvalStatus === 'Pending Approval').length,
    openAuditFindings: findings.filter((f) => f.approvalStatus === 'Open' || f.approvalStatus === 'Proposed JV Ready').length,
    trialBalancedApproved: params.trialBalancedApproved,
    completionMeta: (state.accountingCompletionMetas || []).find(
      (m) => m.code === clientCode && m.fy === fy
    ),
  };
}
