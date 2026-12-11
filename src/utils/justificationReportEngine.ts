import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  AppState,
  JustificationDefaultLineItem,
  JustificationReportRecord,
  JustificationResolutionStage,
  QuarterKey,
} from '../types';
import { extractPdfViaPdfjs } from './documentSemanticMapper';
import { okPan, okTan, todayISO, uid } from './tds';
import {
  classifyFormCodeForPeriod,
  isPeriodGovernedByAct2025,
} from './tdsStatutoryMaster';
import { extractZipArchiveSecurely } from './zipCryptoReader';

export const JUSTIFICATION_STAGES: JustificationResolutionStage[] = [
  'Pending',
  'Marked for Review',
  'Assigned to Staff',
  'Preparing Correction',
  'Challan Verification',
  'Interest Recalculated',
  'Rectification Working Ready',
  'Corrected Statement Uploaded',
  'Resolved',
];

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const s = String(val).replace(/[₹,\s]/g, '').trim();
  if (!s || s === '-' || s === '--' || /^na|n\/a|null$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function classifyDefaultCategory(text: string): JustificationDefaultLineItem['defaultCategory'] {
  const u = text.toUpperCase();
  if (u.includes('234E') || u.includes('LATE FEE') || u.includes('LATE FILING')) return 'Late Filing Fee u/s 234E';
  if (u.includes('201(1A)') || u.includes('INTEREST')) return 'Interest u/s 201(1A)';
  if (u.includes('SHORT DED')) return 'Short Deduction';
  if (u.includes('SHORT PAY') || u.includes('SHORT DEP')) return 'Short Payment';
  if (u.includes('PENALTY') || u.includes('271') || u.includes('221')) return 'Penalty';
  if (u.includes('CHALLAN') || u.includes('OLTAS') || u.includes('UNCONSUMED') || u.includes('OVERBOOK')) {
    return 'Challan Mismatch';
  }
  if (u.includes('PAN') || u.includes('206AA') || u.includes('INOPERATIVE')) return 'PAN Error';
  if (u.includes('DUPLICATE')) return 'Duplicate Entry';
  if (u.includes('SECTION') || u.includes('DATE')) return 'Section / Date Error';
  return 'Other Default';
}

function suggestRectificationText(cat: JustificationDefaultLineItem['defaultCategory']): string {
  switch (cat) {
    case 'Short Deduction':
      return 'Verify applicable rate / Sec 197 LDC / lower rate flag; if genuine shortfall, deposit balance via Challan 281 and file C3/C5 correction.';
    case 'Short Payment':
      return 'Match unconsumed challan balances or tag paid challan CIN (C2/C1 correction) before paying demand.';
    case 'Interest u/s 201(1A)':
      return 'Verify date of deduction vs credit/payment and deposit date (1% / 1.5% per month/part of month) and pay residual interest via Challan 281.';
    case 'Late Filing Fee u/s 234E':
      return 'Check statement filing RRR date vs statutory due date; verify fee cap against total tax deductible and adjust unconsumed fee challan.';
    case 'Challan Mismatch':
      return 'Cross-check BSR code, Deposit Date, Serial No, and Minor Head against OLTAS / Challan 281 receipt; prepare C2 challan correction.';
    case 'PAN Error':
      return 'Obtain valid operative PAN from deductee and submit C3/C5 PAN correction to eliminate 20% Sec 206AA demand.';
    case 'Duplicate Entry':
      return 'Identify duplicate deductee row inside Consolidated File and submit C3 line correction / zero-out duplicate.';
    case 'Section / Date Error':
      return 'Verify invoice narration and statutory section mapping; revise section/deduction date via TRACES correction.';
    default:
      return 'Review departmental working paper and attach supporting challan/invoice evidence before rectification.';
  }
}

function computeMonthsDelay(startIso?: string, endIso?: string): number | undefined {
  if (!startIso || !endIso) return undefined;
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) return undefined;
  // Sec 201(1A): every month or part of a month counts as 1 month
  let months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  if (e.getDate() > s.getDate()) months += 1;
  return Math.max(1, months);
}

function computeDaysLate(dueIso?: string, filingOrDepIso?: string): number | undefined {
  if (!dueIso || !filingOrDepIso) return undefined;
  const d = new Date(dueIso);
  const f = new Date(filingOrDepIso);
  if (Number.isNaN(d.getTime()) || Number.isNaN(f.getTime()) || f <= d) return undefined;
  return Math.ceil((f.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
}

function computeIndependentRecalculation(item: {
  defaultCategory: JustificationDefaultLineItem['defaultCategory'];
  originalReportedAmount: number | null;
  departmentalCorrectAmount: number | null;
  taxInvolved: number;
  departmentalInterest: number | null;
  departmentalFee234e: number | null;
  monthsDelay?: number;
  daysLate?: number;
}): {
  recalculatedShortDeduction: number | null;
  recalculatedInterest: number | null;
  recalculatedFee234e: number | null;
  recalculationBasis: string;
} {
  const {
    defaultCategory,
    originalReportedAmount,
    departmentalCorrectAmount,
    taxInvolved,
    departmentalInterest,
    daysLate,
    monthsDelay,
  } = item;

  const computedInterest =
    taxInvolved > 0 && monthsDelay && monthsDelay > 0
      ? Math.round(taxInvolved * 0.015 * monthsDelay * 100) / 100
      : null;

  if (defaultCategory === 'Short Deduction' || defaultCategory === 'PAN Error' || defaultCategory === 'Short Payment') {
    const diff =
      originalReportedAmount !== null && departmentalCorrectAmount !== null
        ? Math.max(0, Math.round((departmentalCorrectAmount - originalReportedAmount) * 100) / 100)
        : null;
    const basisParts: string[] = [];
    if (diff !== null) {
      basisParts.push(`Gap check: Req (${departmentalCorrectAmount}) - Rep (${originalReportedAmount}) = ₹${diff}.`);
    }
    if (computedInterest !== null && monthsDelay) {
      basisParts.push(`Sec 201(1A) independent interest: ₹${taxInvolved} × 1.5% × ${monthsDelay} mo = ₹${computedInterest}.`);
    }
    return {
      recalculatedShortDeduction: diff,
      recalculatedInterest: computedInterest,
      recalculatedFee234e: null,
      recalculationBasis:
        basisParts.length > 0
          ? basisParts.join(' ')
          : 'Reported/required base or dates absent in upload — independent recalculation marked Not Available.',
    };
  }

  if (defaultCategory === 'Interest u/s 201(1A)') {
    if (computedInterest !== null && monthsDelay) {
      return {
        recalculatedShortDeduction: null,
        recalculatedInterest: computedInterest,
        recalculationBasis: `Independent Sec 201(1A) check: ₹${taxInvolved} × 1.5% × ${monthsDelay} month(s) = ₹${computedInterest}.${departmentalInterest !== null ? ` (Compare vs Dept ₹${departmentalInterest})` : ''}`,
        recalculatedFee234e: null,
      };
    }
    return {
      recalculatedShortDeduction: null,
      recalculatedInterest: null,
      recalculatedFee234e: null,
      recalculationBasis: 'Deduction/deposit dates not enumerated in upload — independent interest not fabricated.',
    };
  }

  if (defaultCategory === 'Late Filing Fee u/s 234E') {
    if (daysLate && daysLate > 0) {
      const uncapped = daysLate * 200;
      const capped = taxInvolved > 0 ? Math.min(uncapped, taxInvolved) : uncapped;
      return {
        recalculatedShortDeduction: null,
        recalculatedInterest: null,
        recalculatedFee234e: capped,
        recalculationBasis: `Independent Sec 234E check: ${daysLate} day(s) × ₹200/day = ₹${uncapped}${taxInvolved > 0 ? ` (capped at Tax ₹${taxInvolved} -> ₹${capped})` : ''}.`,
      };
    }
    return {
      recalculatedShortDeduction: null,
      recalculatedInterest: null,
      recalculatedFee234e: null,
      recalculationBasis: 'Filing/due dates not extracted in rows — fee marked Not Available pending date check.',
    };
  }

  return {
    recalculatedShortDeduction: null,
    recalculatedInterest: computedInterest,
    recalculatedFee234e: null,
    recalculationBasis: 'Verify underlying challan/statement record; no deterministic surcharge formula altered.',
  };
}

function buildLineItem(raw: {
  code?: string;
  description: string;
  transactionRef?: string;
  pan?: string;
  deducteeName?: string;
  challanRef?: string;
  section?: string;
  origAmt?: number | null;
  corrAmt?: number | null;
  diffAmt?: number | null;
  tax?: number;
  interest?: number | null;
  fee?: number | null;
  penalty?: number | null;
  payable?: number;
  monthsDelay?: number;
  daysLate?: number;
  periodOfCalculation?: string;
}): JustificationDefaultLineItem {
  const cat = classifyDefaultCategory(`${raw.code || ''} ${raw.description}`);
  const taxInvolved = raw.tax ?? 0;
  const deptInterest = raw.interest !== undefined ? raw.interest : null;
  const deptFee = raw.fee !== undefined ? raw.fee : null;
  const deptPenalty = raw.penalty !== undefined ? raw.penalty : null;
  const payable =
    raw.payable ??
    Math.round((taxInvolved + (deptInterest || 0) + (deptFee || 0) + (deptPenalty || 0)) * 100) / 100;

  const recalc = computeIndependentRecalculation({
    defaultCategory: cat,
    originalReportedAmount: raw.origAmt ?? null,
    departmentalCorrectAmount: raw.corrAmt ?? null,
    taxInvolved,
    departmentalInterest: deptInterest,
    departmentalFee234e: deptFee,
    monthsDelay: raw.monthsDelay,
    daysLate: raw.daysLate,
  });

  return {
    id: `jdef-${uid()}`,
    defaultCode: raw.code || cat.slice(0, 6).toUpperCase().replace(/\s+/g, ''),
    defaultCategory: cat,
    defaultDescription: raw.description.trim() || cat,
    transactionRef: raw.transactionRef || 'Statement Level',
    deducteePan: raw.pan && okPan(raw.pan) ? raw.pan : raw.pan || undefined,
    deducteeName: raw.deducteeName || undefined,
    challanCinOrRef: raw.challanRef || undefined,
    sectionCode: raw.section || undefined,
    originalReportedAmount: raw.origAmt ?? null,
    departmentalCorrectAmount: raw.corrAmt ?? null,
    departmentalDifference:
      raw.diffAmt !== undefined
        ? raw.diffAmt
        : raw.origAmt !== null && raw.corrAmt !== null && raw.origAmt !== undefined && raw.corrAmt !== undefined
        ? Math.round((raw.corrAmt - raw.origAmt) * 100) / 100
        : null,
    taxInvolved,
    departmentalInterest: deptInterest,
    departmentalFee234e: deptFee,
    departmentalPenalty: deptPenalty,
    amountPayableDepartment: payable,
    recalculatedShortDeduction: recalc.recalculatedShortDeduction,
    recalculatedInterest: recalc.recalculatedInterest,
    recalculatedFee234e: recalc.recalculatedFee234e,
    recalculationBasis: recalc.recalculationBasis,
    periodOfCalculation: raw.periodOfCalculation,
    suggestedRectification: suggestRectificationText(cat),
    resolutionStage: 'Pending',
  };
}

function parseRowsIntoDefaults(rows: string[][], headers?: string[]): JustificationDefaultLineItem[] {
  const items: JustificationDefaultLineItem[] = [];
  const normH = (headers || []).map((h) => h.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    normH.findIndex((h) => patterns.some((p) => p.test(h)));

  const colPan = findCol([/\bpan\b/]);
  const colName = findCol([/deductee.*name|party.*name|^name$/]);
  const colSec = findCol([/section/]);
  const colCode = findCol([/default.*code|^code$/]);
  const colDesc = findCol([/default.*type|default.*category|description|particular|reason|category/]);
  const colChallan = findCol([/challan|cin|bsr/]);
  const colOrig = findCol([/reported|deducted.*actual|original/]);
  const colReq = findCol([/correct|required|computed|deductible/]);
  const colTax = findCol([/short.*ded|short.*pay|tax.*involved|principal/]);
  const colInt = findCol([/interest|201\(1a\)/]);
  const colFee = findCol([/234e|late.*fee|fee/]);
  const colPen = findCol([/penalty/]);
  const colTotal = findCol([/total.*default|payable|outstanding|demand/]);
  const colTxDate = findCol([/transaction.*date|deduct.*date|credit.*date|payment.*date/]);
  const colDueDate = findCol([/due.*date/]);
  const colDepDate = findCol([/deposit.*date|challan.*date|filing.*date/]);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => !String(c || '').trim())) continue;
    const joined = r.join(' ').trim();
    if (/^(sr\.?\s*no|pan\b|default\s*code|total\s*$)/i.test(joined) && i === 0) continue;

    if (headers && headers.length >= 3 && (colDesc >= 0 || colTax >= 0 || colInt >= 0 || colFee >= 0 || colTotal >= 0)) {
      const desc = (colDesc >= 0 ? r[colDesc] : '') || (colCode >= 0 ? r[colCode] : '') || joined;
      const tax = colTax >= 0 ? toNumOrNull(r[colTax]) || 0 : 0;
      const interest = colInt >= 0 ? toNumOrNull(r[colInt]) : null;
      const fee = colFee >= 0 ? toNumOrNull(r[colFee]) : null;
      const penalty = colPen >= 0 ? toNumOrNull(r[colPen]) : null;
      const payable = colTotal >= 0 ? toNumOrNull(r[colTotal]) ?? undefined : undefined;
      if (tax === 0 && !interest && !fee && !penalty && !payable && !/pan|challan|section|duplicate/i.test(desc)) {
        continue;
      }
      const txDate = colTxDate >= 0 ? r[colTxDate]?.trim() : undefined;
      const dueDate = colDueDate >= 0 ? r[colDueDate]?.trim() : undefined;
      const depDate = colDepDate >= 0 ? r[colDepDate]?.trim() : undefined;
      const monthsDelay = computeMonthsDelay(txDate || dueDate, depDate);
      const daysLate = computeDaysLate(dueDate, depDate);
      const periodOfCalculation =
        (txDate || dueDate) && depDate ? `${txDate || dueDate} to ${depDate}` : undefined;

      items.push(
        buildLineItem({
          code: colCode >= 0 ? r[colCode] : undefined,
          description: desc,
          transactionRef: `Row #${i + 1}`,
          pan: colPan >= 0 ? r[colPan]?.toUpperCase() : undefined,
          deducteeName: colName >= 0 ? r[colName] : undefined,
          challanRef: colChallan >= 0 ? r[colChallan] : undefined,
          section: colSec >= 0 ? r[colSec] : undefined,
          origAmt: colOrig >= 0 ? toNumOrNull(r[colOrig]) : null,
          corrAmt: colReq >= 0 ? toNumOrNull(r[colReq]) : null,
          tax,
          interest,
          fee,
          penalty,
          payable,
          monthsDelay,
          daysLate,
          periodOfCalculation,
        })
      );
    } else {
      // Unstructured delimited line fallback
      const panMatch = joined.match(/\b[A-Z]{5}\d{4}[A-Z]\b/);
      const secMatch = joined.match(/\b(?:192|194[A-Z]{0,2}|195|206C|392|393|394)\b/);
      const nums = Array.from(joined.matchAll(/\b\d[\d,]*(?:\.\d{1,2})?\b/g))
        .map((m) => Number(m[0].replace(/,/g, '')))
        .filter((n) => Number.isFinite(n) && n < 1e11);

      if (
        /short|interest|201|234e|fee|penalty|challan|mismatch|invalid\s*pan|pannotavbl|duplicate/i.test(joined)
      ) {
        const lastNum = nums.length > 0 ? nums[nums.length - 1] : 0;
        const cat = classifyDefaultCategory(joined);
        items.push(
          buildLineItem({
            description: joined.slice(0, 160),
            transactionRef: `Line #${i + 1}`,
            pan: panMatch ? panMatch[0] : undefined,
            section: secMatch ? secMatch[0] : undefined,
            tax: cat === 'Short Deduction' || cat === 'Short Payment' ? lastNum : 0,
            interest: cat === 'Interest u/s 201(1A)' ? lastNum : null,
            fee: cat === 'Late Filing Fee u/s 234E' ? lastNum : null,
            penalty: cat === 'Penalty' ? lastNum : null,
            payable: lastNum,
          })
        );
      }
    }
  }
  return items;
}

function finalizeJustificationRecord(params: {
  items: JustificationDefaultLineItem[];
  rawText: string;
  fileName: string;
  fileFormat: string;
  vaultFileId?: string;
  defaultClientCode: string;
  defaultFy: string;
  actor: string;
  state: AppState;
}): JustificationReportRecord {
  const { items, rawText, fileName, fileFormat, vaultFileId, defaultClientCode, defaultFy, actor, state } = params;

  const tanMatch = rawText.match(/\b[A-Z]{4}\d{5}[A-Z]\b/);
  const detectedTan = tanMatch && okTan(tanMatch[0]) ? tanMatch[0] : '';
  const fyMatch = rawText.match(/\b(20\d{2}-\d{2})\b/);
  const effectiveFy = fyMatch ? fyMatch[1] : defaultFy;
  const qMatch = rawText.match(/\b(Q[1-4])\b/i);
  const quarter = (qMatch ? qMatch[1].toUpperCase() : 'Q1') as QuarterKey;
  const formMatch = rawText.match(/\b(24Q|26Q|27Q|27EQ|138|140|144|143|141|142)\b/i);
  const formCode = classifyFormCodeForPeriod(formMatch ? formMatch[1].toUpperCase() : '26Q', effectiveFy, 'fy');
  const governingAct = isPeriodGovernedByAct2025(effectiveFy, 'fy') ? 'ACT_2025' : 'ACT_1961';

  const matchedDed = state.deductors.find(
    (d) => (detectedTan && d.tan?.toUpperCase() === detectedTan) || d.code === defaultClientCode
  );

  const totalShortDeduction = items
    .filter((i) => i.defaultCategory === 'Short Deduction')
    .reduce((s, i) => s + i.taxInvolved, 0);
  const totalShortPayment = items
    .filter((i) => i.defaultCategory === 'Short Payment')
    .reduce((s, i) => s + i.taxInvolved, 0);
  const totalInterest = items.reduce((s, i) => s + (i.departmentalInterest || 0), 0);
  const totalLateFee = items.reduce((s, i) => s + (i.departmentalFee234e || 0), 0);
  const totalPenalty = items.reduce((s, i) => s + (i.departmentalPenalty || 0), 0);
  const challanDefaultsCount = items.filter((i) => i.defaultCategory === 'Challan Mismatch').length;
  const panDefaultsCount = items.filter((i) => i.defaultCategory === 'PAN Error').length;
  const otherDefaultsCount = items.filter(
    (i) => i.defaultCategory === 'Section / Date Error' || i.defaultCategory === 'Duplicate Entry' || i.defaultCategory === 'Other Default'
  ).length;
  const totalOutstandingAmount = items.reduce((s, i) => s + i.amountPayableDepartment, 0);

  return {
    id: `just-${uid()}`,
    code: matchedDed?.code || defaultClientCode || 'GENERAL',
    tan: detectedTan || matchedDed?.tan || '—',
    deductorName: matchedDed?.name || defaultClientCode || 'Deductor',
    fy: effectiveFy,
    taxYear: governingAct === 'ACT_2025' ? effectiveFy : 'N/A',
    quarter,
    formCode,
    governingAct,
    fileName,
    fileFormat,
    originalVaultFileId: vaultFileId,
    importedAt: new Date().toISOString(),
    importedBy: actor,
    totalDefaults: items.length,
    totalShortDeduction,
    totalShortPayment,
    totalInterest,
    totalLateFee,
    totalPenalty,
    challanDefaultsCount,
    panDefaultsCount,
    otherDefaultsCount,
    totalOutstandingAmount,
    rectificationStatus: items.length === 0 ? 'Verified & Resolved' : 'Open',
    defaults: items,
    revisionHistory: [
      {
        id: `jrev-${uid()}`,
        timestamp: new Date().toISOString(),
        actor,
        action: 'Imported Report',
        note: `Extracted ${items.length} default line(s) from ${fileName} (${fileFormat}).`,
      },
    ],
  };
}

export async function processJustificationUploadFile(params: {
  bytes: Uint8Array;
  fileName: string;
  volatilePassword?: string;
  vaultFileId?: string;
  defaultClientCode: string;
  defaultFy: string;
  actor: string;
  state: AppState;
}): Promise<{
  ok: boolean;
  needsPassword?: boolean;
  wrongPassword?: boolean;
  record?: JustificationReportRecord;
  error?: string;
}> {
  const { bytes, fileName, volatilePassword, vaultFileId, defaultClientCode, defaultFy, actor, state } = params;
  const lower = fileName.toLowerCase();

  let targetBytes = bytes;
  let targetName = fileName;
  let formatLabel = 'TXT';

  if (lower.endsWith('.zip')) {
    const zipOutcome = await extractZipArchiveSecurely(bytes, volatilePassword);
    if (!zipOutcome.ok) {
      return {
        ok: false,
        needsPassword: zipOutcome.needsPassword,
        wrongPassword: zipOutcome.wrongPassword,
        error: zipOutcome.error,
      };
    }
    const candidate =
      zipOutcome.entries.find((e) => /\.(xlsx|xls|csv|txt|pdf)$/i.test(e.fileName)) ||
      zipOutcome.entries[0];
    if (!candidate) {
      return { ok: false, error: 'ZIP decrypted but contains no Justification Report file.' };
    }
    targetBytes = candidate.bytes;
    targetName = `${fileName} (${candidate.fileName})`;
    formatLabel = zipOutcome.encrypted ? 'Encrypted ZIP' : 'ZIP';
  }

  const targetLower = targetName.toLowerCase();

  if (targetLower.endsWith('.xlsx') || targetLower.endsWith('.xls')) {
    try {
      const wb = XLSX.read(targetBytes, { type: 'array' });
      const allItems: JustificationDefaultLineItem[] = [];
      let combinedText = '';
      for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
        if (!matrix || matrix.length === 0) continue;
        combinedText += ' ' + matrix.slice(0, 12).flat().join(' ');
        const headerIdx = matrix.findIndex((row) =>
          row.some((c) => /pan|default|short|interest|234e|challan/i.test(String(c || '')))
        );
        if (headerIdx >= 0) {
          const headers = matrix[headerIdx].map((c) => String(c || ''));
          const body = matrix.slice(headerIdx + 1).map((r) => r.map((c) => String(c ?? '')));
          allItems.push(...parseRowsIntoDefaults(body, headers));
        } else {
          const body = matrix.map((r) => r.map((c) => String(c ?? '')));
          allItems.push(...parseRowsIntoDefaults(body));
        }
      }
      const record = finalizeJustificationRecord({
        items: allItems,
        rawText: combinedText,
        fileName: targetName,
        fileFormat: `${formatLabel === 'TXT' ? '' : `${formatLabel} -> `}XLSX`,
        vaultFileId,
        defaultClientCode,
        defaultFy,
        actor,
        state,
      });
      return { ok: true, record };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Unable to parse Excel Justification Report.' };
    }
  }

  if (targetLower.endsWith('.pdf')) {
    const pdfRes = await extractPdfViaPdfjs(new Uint8Array(targetBytes).buffer, volatilePassword);
    if (pdfRes.passwordRequired && !volatilePassword) {
      return { ok: false, needsPassword: true };
    }
    if (pdfRes.passwordRequired && (pdfRes.incorrectPassword || (volatilePassword && !pdfRes.text.trim()))) {
      return { ok: false, needsPassword: true, wrongPassword: true };
    }
    const rows = pdfRes.text.split(/\r?\n/).map((l) => l.split(/\s{2,}|\t|\|/));
    const items = parseRowsIntoDefaults(rows);
    const record = finalizeJustificationRecord({
      items,
      rawText: pdfRes.text,
      fileName: targetName,
      fileFormat: `${formatLabel === 'TXT' ? '' : `${formatLabel} -> `}PDF`,
      vaultFileId,
      defaultClientCode,
      defaultFy,
      actor,
      state,
    });
    return { ok: true, record };
  }

  // Delimited text / CSV / TRACES justification text
  const text = new TextDecoder('utf-8', { fatal: false }).decode(targetBytes);
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const sep = lines[0]?.includes('^') ? '^' : lines[0]?.includes('|') ? '|' : lines[0]?.includes('\t') ? '\t' : ',';
  const matrix = lines.map((l) => l.split(sep).map((c) => c.trim()));
  const headerIdx = matrix.findIndex((r) =>
    r.some((c) => /pan|default|short|interest|234e|challan/i.test(c))
  );
  const items =
    headerIdx >= 0
      ? parseRowsIntoDefaults(matrix.slice(headerIdx + 1), matrix[headerIdx])
      : parseRowsIntoDefaults(matrix);

  const record = finalizeJustificationRecord({
    items,
    rawText: text,
    fileName: targetName,
    fileFormat: targetLower.endsWith('.csv') ? 'CSV' : formatLabel,
    vaultFileId,
    defaultClientCode,
    defaultFy,
    actor,
    state,
  });
  return { ok: true, record };
}

export function updateJustificationDefaultStage(params: {
  record: JustificationReportRecord;
  defaultId: string;
  nextStage: JustificationResolutionStage;
  assignedStaff?: string;
  resolutionNotes?: string;
  evidenceRef?: string;
  verificationNote?: string;
  actor: string;
}): { ok: boolean; updated?: JustificationReportRecord; error?: string } {
  const { record, defaultId, nextStage, assignedStaff, resolutionNotes, evidenceRef, verificationNote, actor } = params;
  const target = record.defaults.find((d) => d.id === defaultId);
  if (!target) return { ok: false, error: 'Default line item not found.' };

  const effEvidence = evidenceRef !== undefined ? evidenceRef.trim() : (target.evidenceRef || '').trim();
  const effVerification = verificationNote !== undefined ? verificationNote.trim() : (target.verificationNote || '').trim();

  if (nextStage === 'Resolved' && !effEvidence && !effVerification) {
    return {
      ok: false,
      error: 'Resolution Gate Blocked: Provide Challan/Correction Evidence Reference or Verification Note before marking a default as Resolved.',
    };
  }

  const nextDefaults = record.defaults.map((d) =>
    d.id !== defaultId
      ? d
      : {
          ...d,
          resolutionStage: nextStage,
          assignedStaff: assignedStaff !== undefined ? assignedStaff : d.assignedStaff,
          resolutionNotes: resolutionNotes !== undefined ? resolutionNotes : d.resolutionNotes,
          evidenceRef: effEvidence || undefined,
          verificationNote: effVerification || undefined,
          verifiedBy: nextStage === 'Resolved' ? actor : d.verifiedBy,
          verifiedAt: nextStage === 'Resolved' ? new Date().toISOString() : d.verifiedAt,
        }
  );

  const allResolved = nextDefaults.length > 0 && nextDefaults.every((d) => d.resolutionStage === 'Resolved');
  const anyCorrectionUploaded = nextDefaults.some((d) => d.resolutionStage === 'Corrected Statement Uploaded');
  const anyInProgress = nextDefaults.some((d) => d.resolutionStage !== 'Pending');

  const nextRectStatus: JustificationReportRecord['rectificationStatus'] = allResolved
    ? 'Verified & Resolved'
    : anyCorrectionUploaded
    ? 'Correction Filed'
    : anyInProgress
    ? 'In Progress'
    : 'Open';

  return {
    ok: true,
    updated: {
      ...record,
      defaults: nextDefaults,
      rectificationStatus: nextRectStatus,
      revisionHistory: [
        {
          id: `jrev-${uid()}`,
          timestamp: new Date().toISOString(),
          actor,
          action: `Stage -> ${nextStage}`,
          note: `Line ${target.defaultCode} (${target.deducteePan || target.transactionRef}) updated to ${nextStage}${effEvidence ? ` [Evidence: ${effEvidence}]` : ''}.`,
        },
        ...record.revisionHistory,
      ].slice(0, 100),
    },
  };
}

export function exportJustificationReportExcel(rec: JustificationReportRecord, preparedBy: string): void {
  const wb = XLSX.utils.book_new();
  const headerSheet = XLSX.utils.json_to_sheet([
    {
      ClientCode: rec.code,
      Deductor: rec.deductorName,
      TAN: rec.tan,
      Form: rec.formCode,
      Period: `${rec.fy} ${rec.quarter}`,
      TotalDefaults: rec.totalDefaults,
      ShortDeductionINR: rec.totalShortDeduction,
      ShortPaymentINR: rec.totalShortPayment,
      Interest201_1A_INR: rec.totalInterest,
      LateFee234E_INR: rec.totalLateFee,
      PenaltyINR: rec.totalPenalty,
      TotalOutstandingDeptINR: rec.totalOutstandingAmount,
      Status: rec.rectificationStatus,
      PreparedBy: preparedBy,
      GeneratedDate: todayISO(),
    },
  ]);
  XLSX.utils.book_append_sheet(wb, headerSheet, 'Summary_Header');

  const linesSheet = XLSX.utils.json_to_sheet(
    rec.defaults.map((d, idx) => ({
      Sr: idx + 1,
      Code: d.defaultCode,
      Category: d.defaultCategory,
      Description: d.defaultDescription,
      DeducteePAN: d.deducteePan || '—',
      DeducteeName: d.deducteeName || '—',
      Section: d.sectionCode || '—',
      ChallanRef: d.challanCinOrRef || '—',
      OriginalReported: d.originalReportedAmount === null ? 'Not Available' : d.originalReportedAmount,
      DeptCorrectAmount: d.departmentalCorrectAmount === null ? 'Not Available' : d.departmentalCorrectAmount,
      DeptTaxInvolved: d.taxInvolved,
      DeptInterest: d.departmentalInterest === null ? 'Not Available' : d.departmentalInterest,
      DeptFee234E: d.departmentalFee234e === null ? 'Not Available' : d.departmentalFee234e,
      DeptTotalPayable: d.amountPayableDepartment,
      TaxmasterRecalcShortDed: d.recalculatedShortDeduction === null ? 'Not Available' : d.recalculatedShortDeduction,
      TaxmasterRecalcInterest: d.recalculatedInterest === null ? 'Not Available' : d.recalculatedInterest,
      TaxmasterRecalcFee234E: d.recalculatedFee234e === null ? 'Not Available' : d.recalculatedFee234e,
      RecalculationBasis: d.recalculationBasis,
      SuggestedRectification: d.suggestedRectification,
      ResolutionStage: d.resolutionStage,
      AssignedStaff: d.assignedStaff || 'Unassigned',
      EvidenceRef: d.evidenceRef || '—',
      VerificationNote: d.verificationNote || '—',
    }))
  );
  XLSX.utils.book_append_sheet(wb, linesSheet, 'Defaults_And_Recalc');
  XLSX.writeFile(wb, `Justification_Rectification_${rec.tan}_${rec.fy}_${rec.quarter}.xlsx`);
}

export function exportJustificationReportCsv(rec: JustificationReportRecord): void {
  const headers = [
    'Code',
    'Category',
    'Description',
    'PAN',
    'Section',
    'DeptTax',
    'DeptInterest',
    'DeptFee234E',
    'DeptPayable',
    'TaxmasterRecalcInterest',
    'TaxmasterRecalcFee234E',
    'Stage',
    'EvidenceRef',
  ];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.join(','),
    ...rec.defaults.map((d) =>
      [
        d.defaultCode,
        d.defaultCategory,
        d.defaultDescription,
        d.deducteePan || '',
        d.sectionCode || '',
        d.taxInvolved,
        d.departmentalInterest ?? 'Not Available',
        d.departmentalFee234e ?? 'Not Available',
        d.amountPayableDepartment,
        d.recalculatedInterest ?? 'Not Available',
        d.recalculatedFee234e ?? 'Not Available',
        d.resolutionStage,
        d.evidenceRef || '',
      ]
        .map(esc)
        .join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Justification_Defaults_${rec.tan}_${rec.fy}_${rec.quarter}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportJustificationReportPdf(rec: JustificationReportRecord, preparedBy: string): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 22, 297, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text('TAXMASTER PRO · TDS/TCS JUSTIFICATION DEFAULT ANALYSIS & RECTIFICATION PAPER', 10, 10);
  doc.setFontSize(8);
  doc.text(
    `Deductor: ${rec.deductorName} (${rec.tan}) | Form ${rec.formCode} | ${rec.fy} ${rec.quarter} | Status: ${rec.rectificationStatus} | By: ${preparedBy} | Date: ${todayISO()}`,
    10,
    17
  );

  doc.setTextColor(15, 23, 42);
  let y = 30;
  doc.setFontSize(9);
  doc.text(
    `Total Defaults: ${rec.totalDefaults} | Short Ded: Rs.${Math.round(rec.totalShortDeduction).toLocaleString('en-IN')} | 201(1A) Interest: Rs.${Math.round(rec.totalInterest).toLocaleString('en-IN')} | 234E Fee: Rs.${Math.round(rec.totalLateFee).toLocaleString('en-IN')} | Total Dept Payable: Rs.${Math.round(rec.totalOutstandingAmount).toLocaleString('en-IN')}`,
    10,
    y
  );
  y += 8;

  doc.setFontSize(7.3);
  for (const d of rec.defaults.slice(0, 45)) {
    if (y > 192) {
      doc.addPage();
      y = 18;
    }
    const recalcLabel =
      d.recalculatedShortDeduction !== null
        ? `TM Recalc ShortDed: Rs.${d.recalculatedShortDeduction}`
        : d.recalculatedInterest !== null
        ? `TM Recalc Int: Rs.${d.recalculatedInterest}`
        : d.recalculatedFee234e !== null
        ? `TM Recalc Fee: Rs.${d.recalculatedFee234e}`
        : 'TM Recalc: N/A';
    doc.text(
      `[${d.defaultCategory}] ${d.deducteePan || d.transactionRef} (${d.sectionCode || '-'}) | Dept Payable: Rs.${d.amountPayableDepartment} | ${recalcLabel} | Stage: ${d.resolutionStage}`,
      10,
      y
    );
    y += 4.5;
    doc.setTextColor(71, 85, 105);
    doc.text(`   Action: ${d.suggestedRectification.slice(0, 130)}`, 10, y);
    doc.setTextColor(15, 23, 42);
    y += 5;
  }

  doc.save(`Justification_Working_${rec.tan}_${rec.fy}_${rec.quarter}.pdf`);
}
