/**
 * Comprehensive TDS Quarter-Wise Reconciliation, Challan CIN Mapping,
 * Deductee Breakup & 10-Report Export Engine (Print / PDF / Excel / CSV)
 */
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import {
  AppState,
  ChallanRow,
  DeducteeRow,
  FilingRecord,
  FirmInfo,
  FvuProcessingRecord,
  QuarterKey,
  SignerInfo,
} from '../types';
import {
  QK,
  ayOf,
  calcDeducteeTdsRate,
  calcTotalTaxAmount,
  fmtD,
  getDualActSectionCodes,
  is2025Act,
  normalizeTdsFormName,
  okPan,
  qInfo,
  todayISO,
} from './tds';

export type TdsReportType =
  | 'fy_summary'
  | 'q_statement'
  | 'challan_recon'
  | 'deductee_detail'
  | 'pan_deduction'
  | 'form_summary'
  | 'fvu_import'
  | 'q_recon_stmt'
  | 'discrepancy'
  | 'audit_trail';

export interface TdsReportDefinition {
  id: TdsReportType;
  title: string;
  shortTitle: string;
  description: string;
}

export const TDS_REPORT_DEFINITIONS: TdsReportDefinition[] = [
  {
    id: 'fy_summary',
    title: '1. Financial Year-Wise TDS Summary',
    shortTitle: 'FY-Wise Summary',
    description: 'Annual consolidation across Q1–Q4 by Form Type (24Q, 26Q, 27Q, 27EQ), challans deposited, TDS deducted & closing balance.',
  },
  {
    id: 'q_statement',
    title: '2. Quarter-Wise TDS Statement',
    shortTitle: 'Quarter Statement',
    description: 'Strict quarter-isolated return statement showing due dates, filing status, challan deposits & deductee tax totals.',
  },
  {
    id: 'challan_recon',
    title: '3. Challan-Wise Reconciliation Report',
    shortTitle: 'Challan Recon',
    description: 'Full CIN (BSR-Date-ChallanNo) ledger mapped to linked deductees, allocated TDS, unallocated balance & short/excess flags.',
  },
  {
    id: 'deductee_detail',
    title: '4. Deductee-Wise Detailed Report',
    shortTitle: 'Deductee Detail',
    description: 'Transaction-level breakup: Name, PAN, Section, Payment Date, Paid Amount, Rate %, TDS, CIN, Quarter, FY & Return Status.',
  },
  {
    id: 'pan_deduction',
    title: '5. PAN-Wise Deduction Report',
    shortTitle: 'PAN-Wise Report',
    description: 'PAN-wise aggregation within selected FY/Quarter showing transaction count, gross amount paid, TDS deducted & PAN compliance.',
  },
  {
    id: 'form_summary',
    title: '6. Form-Wise Summary Report',
    shortTitle: 'Form-Wise Summary',
    description: 'Breakdown across Form 24Q, 26Q, 27Q & 27EQ with challans, deductee counts, interest/234E fees & variance.',
  },
  {
    id: 'fvu_import',
    title: '7. RPU / FVU Import Report',
    shortTitle: 'RPU / FVU Imports',
    description: 'Complete file upload & re-import history log with FY, Quarter, Form Type, timestamps, counts & processing statuses.',
  },
  {
    id: 'q_recon_stmt',
    title: '8. Quarterly Reconciliation Statement',
    shortTitle: 'Q-Recon Statement',
    description: 'Q1–Q4 & Full FY reconciliation with Opening Balance, Additions, Corrections, Adjustments & Closing Balance.',
  },
  {
    id: 'discrepancy',
    title: '9. Discrepancy and Exception Report',
    shortTitle: 'Discrepancy Report',
    description: 'Automated exceptions: Short deduction, Excess deduction, Duplicate deductees, Invalid PAN & Unmatched challans.',
  },
  {
    id: 'audit_trail',
    title: '10. Complete Audit Trail Report',
    shortTitle: 'Audit Trail',
    description: 'Chronological audit trail of FVU imports, re-imports, reconciliations, filing status updates & master modifications.',
  },
];

export interface TdsReconFilters {
  fy?: string;
  quarter?: QuarterKey | 'ALL';
  form?: string; // 'ALL' | '24Q' | '26Q' | '27Q' | '27EQ' | full form name
  clientCode?: string;
  challanCin?: string;
  deducteeQuery?: string;
}

export interface ChallanAnalysisRow {
  uid: string;
  source: 'Filing' | 'FVU';
  sourceRecordId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  quarter: QuarterKey;
  form: string;
  filingStatus: string;
  challanId: string;
  challanNo: string;
  bsrCode: string;
  depositDate: string;
  cin: string;
  section: string;
  section1961: string;
  section2025: string;
  majorHead: string;
  minorHead: string;
  tdsAmount: number;
  surcharge: number;
  cess: number;
  interest: number;
  fee234e: number;
  totalDeposited: number;
  linkedDeducteeCount: number;
  allocatedTds: number;
  unallocatedBalance: number;
  reconFlag: 'Matched' | 'Unallocated Surplus' | 'Over-Allocated (Short)' | 'Unmatched Challan';
  paymentType: string;
}

export interface DeducteeBreakupRow {
  uid: string;
  source: 'Filing' | 'FVU';
  sourceRecordId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  quarter: QuarterKey;
  form: string;
  filingStatus: string;
  deducteeId: string;
  name: string;
  pan: string;
  panValid: boolean;
  deducteeType: string;
  section: string;
  section1961: string;
  section2025: string;
  natureOfPayment: string;
  creditDate: string;
  paymentDate: string;
  deductionDate: string;
  amountPaid: number;
  rateNumeric: number;
  rateLabel: string;
  expectedRateLabel: string;
  expectedRateNumeric: number;
  tdsAmount: number;
  expectedTdsAmount: number;
  varianceTds: number; // tdsAmount - expectedTdsAmount
  challanMapping: string;
  challanNo: string;
  cin: string;
  deductionType: string;
  certNo: string;
  ldcStatus?: 'Available' | 'Available in Source' | 'Not available in source' | 'Linked Manually' | 'Linked Certificate' | 'Invalid / Expired Cert' | 'Not Applicable';
  linkedLdcId?: string;
  exactAmountPaid?: number;
  exactTdsAmount?: number;
  lineNo?: number;
  rawLineText?: string;
  isDuplicate: boolean;
  discrepancyFlags: string[];
}

export interface QuarterReconRow {
  quarter: QuarterKey | 'FY TOTAL';
  quarterLabel: string;
  openingBalance: number;
  challanCount: number;
  challanDeposited: number;
  deducteeCount: number;
  deducteeTds: number;
  correctionsDelta: number;
  adjustmentsInterestFee: number;
  closingBalance: number;
  variance: number;
  discrepancyCount: number;
  filingCount: number;
  filedCount: number;
}

export interface TdsDiscrepancyItem {
  id: string;
  severity: 'High' | 'Medium' | 'Low';
  category:
    | 'Short Deduction'
    | 'Excess Deduction'
    | 'Duplicate Deductee'
    | 'Invalid PAN'
    | 'Unmatched Challan'
    | 'Over-Allocated Challan'
    | 'Unallocated Balance';
  fy: string;
  quarter: QuarterKey;
  form: string;
  clientCode: string;
  reference: string;
  partyOrChallan: string;
  expectedAmount: number;
  actualAmount: number;
  difference: number;
  recommendation: string;
}

export interface TdsReconciliationSummary {
  fy: string;
  challanRows: ChallanAnalysisRow[];
  deducteeRows: DeducteeBreakupRow[];
  quarterMatrix: QuarterReconRow[];
  discrepancies: TdsDiscrepancyItem[];
  totals: {
    challanCount: number;
    deducteeCount: number;
    totalPaid: number;
    totalTdsDeducted: number;
    totalChallanTds: number;
    totalInterestAndFee: number;
    totalChallanDeposited: number;
    unallocatedBalance: number;
    variance: number;
    duplicateCount: number;
    shortDeductionCount: number;
    excessDeductionCount: number;
    invalidPanCount: number;
    unmatchedChallanCount: number;
  };
}

const pNum = (v: unknown): number => {
  const n = Number(String(v ?? '0').replace(/,/g, '').replace(/%/g, '').trim());
  return isNaN(n) ? 0 : n;
};

const normChNo = (v: string | undefined): string => {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s)) return s.replace(/^0+/, '') || '0';
  return s.toUpperCase();
};

function getValidStatutoryRatesForSection(sectionRaw: string): number[] | null {
  const s = String(sectionRaw || '')
    .toUpperCase()
    .replace(/^SEC(?:TION)?\s*/i, '')
    .replace(/[^A-Z0-9()]/g, '');
  if (!s) return null;
  if (s.includes('192A') || s.includes('392A')) return [10];
  if (s.includes('192') || s.includes('392') || s.includes('195') || s.includes('395')) return null; // Slab / DTAA variable rates
  if (s.includes('194C') || s.includes('394C')) return [1, 2];
  if (s.includes('194J') || s.includes('394J')) return [2, 10];
  if (s.includes('194IA') || s.includes('394IA')) return [1];
  if (s.includes('194IB') || s.includes('394IB')) return [2, 5];
  if (s.includes('194I') || s.includes('394I')) return [2, 10];
  if (s.includes('194H') || s.includes('394H')) return [2, 5];
  if (s.includes('194DA') || s.includes('394DA')) return [2, 5];
  if (s.includes('194G') || s.includes('394G')) return [2, 5];
  if (s.includes('194M') || s.includes('394M')) return [2, 5];
  if (s.includes('194D') || s.includes('394D')) return [2, 5, 10];
  if (s.includes('194O') || s.includes('394O') || s.includes('194Q') || s.includes('394Q')) return [0.1, 1];
  if (s.includes('194S') || s.includes('394S')) return [1];
  if (s.includes('194BA') || s.includes('394BA') || s.includes('194BB') || s.includes('394BB') || s.includes('194B') || s.includes('394B')) return [30];
  if (s.includes('193') || s.includes('393') || s.includes('194A') || s.includes('394A') || s.includes('194K') || s.includes('394K') || s.includes('194LA') || s.includes('394LA') || s.includes('194R') || s.includes('394R') || s.includes('194T') || s.includes('394T') || s === '194' || s === '394') return [10];
  if (s.includes('206C') || s.includes('406C')) return [0.1, 1, 2, 2.5, 5, 20];
  return null;
}

/**
 * Formats official OLTAS CIN string as `BSR(7)-DDMMYY-CHALLAN(5)`
 */
export function formatCin(bsr: string | undefined, isoDate: string | undefined, challanNo: string | undefined): string {
  const cleanBsr = String(bsr || '').replace(/\D/g, '').padStart(7, '0').slice(0, 7);
  const cleanCh = String(challanNo || '').replace(/\D/g, '').padStart(5, '0').slice(-5);
  let dd = '00', mm = '00', yy = '00';
  const mIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  const mCompact = /^(\d{2})(\d{2})(\d{4})$/.exec(String(isoDate || '').trim());
  if (mIso) {
    yy = mIso[1].slice(-2);
    mm = mIso[2];
    dd = mIso[3];
  } else if (mCompact) {
    dd = mCompact[1];
    mm = mCompact[2];
    yy = mCompact[3].slice(-2);
  }
  return `${cleanBsr}-${dd}${mm}${yy}-${cleanCh}`;
}

function formMatchesFilter(formValue: string, filterForm: string | undefined): boolean {
  if (!filterForm || filterForm === 'ALL' || filterForm === 'all') return true;
  const normVal = normalizeTdsFormName(formValue).toUpperCase();
  const normFilter = filterForm.toUpperCase();
  if (normVal === normFilter) return true;
  return normVal.includes(normFilter);
}

function normalizeQuarterSafe(q: string | undefined): QuarterKey {
  const up = String(q || '').toUpperCase().trim();
  if (up === 'Q1' || up === 'Q2' || up === 'Q3' || up === 'Q4') return up;
  return 'Q1';
}

function resolveClientForBatch(
  code: string | undefined,
  tan: string | undefined,
  state: AppState
): { code: string; name: string } {
  const byCode = code
    ? state.deductors.find((d) => d.code === code) || state.clients?.find((c) => c.code === code)
    : undefined;
  if (byCode) return { code: byCode.code, name: byCode.name || byCode.code };
  const byTan = tan
    ? state.deductors.find((d) => (d.tan || '').toUpperCase() === tan.toUpperCase()) ||
      state.clients?.find((c) => (c.tan || '').toUpperCase() === tan.toUpperCase())
    : undefined;
  if (byTan) return { code: byTan.code, name: byTan.name || byTan.code };
  return { code: code || 'UNASSIGNED', name: code || tan || 'Unassigned Deductor' };
}

/**
 * Computes strictly quarter-isolated & FY-isolated challan, deductee,
 * reconciliation & discrepancy datasets without merging across quarters or FYs.
 */
export function analyzeTdsWorkspace(
  state: AppState,
  filters: TdsReconFilters = {}
): TdsReconciliationSummary {
  const targetFy = filters.fy || state.ui.fy;
  const qFilter = filters.quarter || 'ALL';
  const formFilter = filters.form || 'ALL';
  const clientFilter = filters.clientCode || '';
  const challanCinFilter = (filters.challanCin || '').trim().toUpperCase();
  const dedQuery = (filters.deducteeQuery || '').trim().toLowerCase();

  const challanRows: ChallanAnalysisRow[] = [];
  const deducteeRows: DeducteeBreakupRow[] = [];
  const discrepancies: TdsDiscrepancyItem[] = [];

  // Track which (code|fy|quarter|normalizedForm) buckets already have FilingRecord data
  // so FVU records for already-synced batches are not double-counted.
  const populatedFilingBuckets = new Set<string>();

  const analyzeBatch = (batch: {
    source: 'Filing' | 'FVU';
    sourceRecordId: string;
    clientCode: string;
    clientName: string;
    fy: string;
    quarter: QuarterKey;
    form: string;
    filingStatus: string;
    statementType: string;
    challans: Array<{
      id: string;
      challanNo: string;
      bsr: string;
      depositDate: string;
      section: string;
      majorHead: string;
      minorHead: string;
      tdsAmount: number;
      surcharge: number;
      cess: number;
      interest: number;
      fee234e: number;
      totalAmount: number;
      paymentType: string;
      srNo?: number;
    }>;
    deductees: Array<{
      id: string;
      name: string;
      pan: string;
      deducteeType: string;
      section: string;
      natureOfPayment: string;
      creditDate: string;
      paymentDate: string;
      deductionDate: string;
      amountPaid: number;
      rateRaw: string;
      tdsAmount: number;
      challanMapping: string;
      challanSrNo?: number;
      deductionType: string;
      certNo: string;
      ldcStatus?: 'Available' | 'Available in Source' | 'Not available in source' | 'Linked Manually' | 'Linked Certificate' | 'Invalid / Expired Cert' | 'Not Applicable';
      linkedLdcId?: string;
      lineNo?: number;
      rawLineText?: string;
    }>;
  }) => {
    if (targetFy && targetFy !== 'ALL' && batch.fy !== targetFy) return;
    if (qFilter !== 'ALL' && batch.quarter !== qFilter) return;
    if (!formMatchesFilter(batch.form, formFilter)) return;
    if (clientFilter && batch.clientCode !== clientFilter) return;

    const batchCinById = new Map<string, { challanNo: string; cin: string; chId: string }>();
    const batchCinBySrNo = new Map<number, { challanNo: string; cin: string; chId: string }>();

    // First pre-compute CIN map for batch challans (including leading-zero normalized challanNo)
    batch.challans.forEach((ch, idx) => {
      const cin = formatCin(ch.bsr, ch.depositDate, ch.challanNo);
      const info = { challanNo: ch.challanNo, cin, chId: ch.id };
      batchCinById.set(ch.id, info);
      if (ch.challanNo) {
        batchCinById.set(ch.challanNo, info);
        const norm = normChNo(ch.challanNo);
        if (norm && !batchCinById.has(norm)) batchCinById.set(norm, info);
      }
      batchCinBySrNo.set(ch.srNo || idx + 1, info);
    });

    // Track duplicates strictly within THIS quarter+fy+form+client batch (with challan & exact paise separation)
    const seenDedKeys = new Map<string, number>();
    const batchDeducteeRows: DeducteeBreakupRow[] = [];
    const deducteesByChallanId = new Map<string, DeducteeBreakupRow[]>();

    batch.deductees.forEach((d) => {
      const cleanPan = (d.pan || '').toUpperCase().trim() || 'PANNOTAVBL';
      const panValid = okPan(cleanPan);

      // Resolve linked challan strictly inside the same batch (exact ID, raw challanNo, leading-zero normalized challanNo, or srNo)
      const normMap = d.challanMapping ? normChNo(d.challanMapping) : '';
      const linkedCh =
        (d.challanMapping && batchCinById.get(d.challanMapping)) ||
        (normMap && batchCinById.get(normMap)) ||
        (d.challanSrNo !== undefined && batchCinBySrNo.get(d.challanSrNo)) ||
        (batch.challans.length === 1 ? batchCinBySrNo.get(batch.challans[0].srNo || 1) : undefined);

      const dupKey = `${cleanPan}|${d.section}|${d.paymentDate}|${d.amountPaid.toFixed(2)}|${d.tdsAmount.toFixed(2)}|${normChNo(linkedCh?.challanNo || d.challanMapping || '')}`;
      const seenCount = (seenDedKeys.get(dupKey) || 0) + 1;
      seenDedKeys.set(dupKey, seenCount);
      const isDuplicate = seenCount > 1;

      const defaultRateLabel = calcDeducteeTdsRate(
        d.section,
        d.deducteeType,
        panValid ? 'Valid PAN' : 'PAN Not Available',
        d.deductionType === 'Lower Rate' || Boolean(d.certNo)
      );
      const defaultRateNumeric = pNum(defaultRateLabel);
      const rateNumeric =
        pNum(d.rateRaw) ||
        (d.amountPaid > 0 && d.tdsAmount > 0 ? Number(((d.tdsAmount / d.amountPaid) * 100).toFixed(2)) : 0);
      const rateLabel = d.rateRaw || (rateNumeric > 0 ? `${rateNumeric}%` : '0%');

      const validSectionRates = getValidStatutoryRatesForSection(d.section);
      const isValidTierOrVariableRate =
        panValid &&
        rateNumeric > 0 &&
        (validSectionRates === null
          ? d.section.includes('192') || d.section.includes('392') || d.section.includes('195') || d.section.includes('395')
            ? Math.abs(d.tdsAmount - (d.amountPaid * rateNumeric) / 100) <= 5
            : false
          : validSectionRates.some((r) => Math.abs(r - rateNumeric) < 0.05));

      const effectiveExpectedRateNumeric = isValidTierOrVariableRate ? rateNumeric : defaultRateNumeric;
      const expectedRateLabel = isValidTierOrVariableRate ? `${rateNumeric}%` : defaultRateLabel;

      const isLowerOrNil = d.deductionType === 'Lower Rate' || d.deductionType === 'Nil Rate' || Boolean(d.certNo);
      const expectedTdsExact =
        isLowerOrNil || effectiveExpectedRateNumeric === 0
          ? d.tdsAmount
          : (d.amountPaid * effectiveExpectedRateNumeric) / 100;
      const expectedTdsAmount = Math.round(expectedTdsExact);
      const rawVarianceExact = d.tdsAmount - expectedTdsExact;
      const varianceTds = Math.abs(rawVarianceExact) <= 2 ? 0 : Math.round(rawVarianceExact);

      const flags: string[] = [];
      if (!panValid) flags.push('Invalid PAN');
      if (isDuplicate) flags.push('Duplicate Deductee');
      if (!linkedCh) flags.push('Unmatched Challan');
      if (d.amountPaid > 0 && !isLowerOrNil && expectedTdsExact > 0 && d.tdsAmount < expectedTdsExact - 2) {
        flags.push('Short Deduction');
      } else if (d.amountPaid > 0 && expectedTdsExact > 0 && d.tdsAmount > expectedTdsExact + 10) {
        flags.push('Excess Deduction');
      }

      const dedDual = getDualActSectionCodes(d.section);
      const row: DeducteeBreakupRow = {
        uid: `${batch.sourceRecordId}_${d.id}`,
        source: batch.source,
        sourceRecordId: batch.sourceRecordId,
        clientCode: batch.clientCode,
        clientName: batch.clientName,
        fy: batch.fy,
        quarter: batch.quarter,
        form: batch.form,
        filingStatus: batch.filingStatus,
        deducteeId: d.id,
        name: d.name,
        pan: cleanPan,
        panValid,
        deducteeType: d.deducteeType,
        section: d.section,
        section1961: dedDual.sec1961,
        section2025: dedDual.sec2025,
        natureOfPayment: d.natureOfPayment,
        creditDate: d.creditDate,
        paymentDate: d.paymentDate,
        deductionDate: d.deductionDate,
        amountPaid: Math.round(d.amountPaid),
        exactAmountPaid: d.amountPaid,
        rateNumeric,
        rateLabel,
        expectedRateLabel,
        expectedRateNumeric: effectiveExpectedRateNumeric,
        tdsAmount: Math.round(d.tdsAmount),
        exactTdsAmount: d.tdsAmount,
        expectedTdsAmount,
        varianceTds,
        challanMapping: linkedCh?.chId || d.challanMapping || '',
        challanNo: linkedCh?.challanNo || 'Unmapped',
        cin: linkedCh?.cin || 'Unmatched',
        deductionType: d.deductionType,
        certNo: d.certNo,
        ldcStatus: d.ldcStatus,
        linkedLdcId: d.linkedLdcId,
        lineNo: d.lineNo,
        rawLineText: d.rawLineText,
        isDuplicate,
        discrepancyFlags: flags,
      };
      if (linkedCh?.chId) {
        const arr = deducteesByChallanId.get(linkedCh.chId) || [];
        arr.push(row);
        deducteesByChallanId.set(linkedCh.chId, arr);
      }

      // Discrepancy items for Deductee
      if (flags.includes('Short Deduction')) {
        discrepancies.push({
          id: `disc_short_${row.uid}`,
          severity: 'High',
          category: 'Short Deduction',
          fy: row.fy,
          quarter: row.quarter,
          form: row.form,
          clientCode: row.clientCode,
          reference: `${row.pan} · Sec ${row.section}`,
          partyOrChallan: row.name,
          expectedAmount: expectedTdsAmount,
          actualAmount: row.tdsAmount,
          difference: row.tdsAmount - expectedTdsAmount,
          recommendation: `Expected ${expectedRateLabel} (Rs. ${expectedTdsAmount.toLocaleString('en-IN')}); deducted Rs. ${row.tdsAmount.toLocaleString('en-IN')}. Check interest u/s 201(1A) or attach Form 197 LDC.`,
        });
      }
      if (flags.includes('Excess Deduction')) {
        discrepancies.push({
          id: `disc_excess_${row.uid}`,
          severity: 'Low',
          category: 'Excess Deduction',
          fy: row.fy,
          quarter: row.quarter,
          form: row.form,
          clientCode: row.clientCode,
          reference: `${row.pan} · Sec ${row.section}`,
          partyOrChallan: row.name,
          expectedAmount: expectedTdsAmount,
          actualAmount: row.tdsAmount,
          difference: row.tdsAmount - expectedTdsAmount,
          recommendation: `Deducted Rs. ${row.tdsAmount.toLocaleString('en-IN')} vs statutory Rs. ${expectedTdsAmount.toLocaleString('en-IN')}. Confirm surcharge/cess or revise return.`,
        });
      }
      if (isDuplicate) {
        discrepancies.push({
          id: `disc_dup_${row.uid}`,
          severity: 'Medium',
          category: 'Duplicate Deductee',
          fy: row.fy,
          quarter: row.quarter,
          form: row.form,
          clientCode: row.clientCode,
          reference: `${row.pan} · ${row.paymentDate}`,
          partyOrChallan: row.name,
          expectedAmount: row.amountPaid,
          actualAmount: row.tdsAmount,
          difference: 0,
          recommendation: `Repeated entry for same PAN, Section (${row.section}), Payment Date (${row.paymentDate}) and Amount Paid in ${row.quarter}.`,
        });
      }
      if (!panValid) {
        discrepancies.push({
          id: `disc_pan_${row.uid}`,
          severity: 'High',
          category: 'Invalid PAN',
          fy: row.fy,
          quarter: row.quarter,
          form: row.form,
          clientCode: row.clientCode,
          reference: `${row.pan} · Sec ${row.section}`,
          partyOrChallan: row.name,
          expectedAmount: Math.round(row.amountPaid * 0.2),
          actualAmount: row.tdsAmount,
          difference: row.tdsAmount - Math.round(row.amountPaid * 0.2),
          recommendation: 'Invalid/missing PAN triggers higher rate u/s 206AA (20%) & disables Form 16A credit.',
        });
      }
      if (!linkedCh) {
        discrepancies.push({
          id: `disc_unmapped_${row.uid}`,
          severity: 'High',
          category: 'Unmatched Challan',
          fy: row.fy,
          quarter: row.quarter,
          form: row.form,
          clientCode: row.clientCode,
          reference: `${row.pan} · Sec ${row.section}`,
          partyOrChallan: row.name,
          expectedAmount: row.tdsAmount,
          actualAmount: 0,
          difference: -row.tdsAmount,
          recommendation: 'Deductee row is not mapped to any CIN Challan 281 inside this quarter.',
        });
      }

      batchDeducteeRows.push(row);
    });

    // Now analyze Challans in this batch in O(1) per challan using exact unrounded paise sums
    batch.challans.forEach((ch, idx) => {
      const cin = formatCin(ch.bsr, ch.depositDate, ch.challanNo);
      const linkedDeds = deducteesByChallanId.get(ch.id) || [];
      const allocatedTdsExact = linkedDeds.reduce((s, d) => s + (d.exactTdsAmount ?? d.tdsAmount), 0);
      const allocatedTds = Math.round(allocatedTdsExact);
      const availableTdsCapExact = ch.tdsAmount + ch.surcharge + ch.cess;
      const availableTdsCap = Math.round(availableTdsCapExact);
      const unallocatedExact = availableTdsCapExact - allocatedTdsExact;
      const unallocatedBalance = Math.abs(unallocatedExact) <= 2 ? 0 : Math.round(unallocatedExact);

      let reconFlag: ChallanAnalysisRow['reconFlag'] = 'Matched';
      if (linkedDeds.length === 0 && availableTdsCapExact > 0) reconFlag = 'Unmatched Challan';
      else if (unallocatedExact < -2) reconFlag = 'Over-Allocated (Short)';
      else if (unallocatedExact > 10) reconFlag = 'Unallocated Surplus';

      const chEffectiveSection = ch.section || linkedDeds.find((ld) => ld.section && ld.section !== '—')?.section || '';
      const chDual = getDualActSectionCodes(chEffectiveSection);
      const chRow: ChallanAnalysisRow = {
        uid: `${batch.sourceRecordId}_${ch.id}_${idx}`,
        source: batch.source,
        sourceRecordId: batch.sourceRecordId,
        clientCode: batch.clientCode,
        clientName: batch.clientName,
        fy: batch.fy,
        quarter: batch.quarter,
        form: batch.form,
        filingStatus: batch.filingStatus,
        challanId: ch.id,
        challanNo: ch.challanNo,
        bsrCode: ch.bsr,
        depositDate: ch.depositDate,
        cin,
        section: chEffectiveSection,
        section1961: chDual.sec1961,
        section2025: chDual.sec2025,
        majorHead: ch.majorHead || '0020',
        minorHead: ch.minorHead || '200',
        tdsAmount: Math.round(ch.tdsAmount),
        surcharge: Math.round(ch.surcharge),
        cess: Math.round(ch.cess),
        interest: Math.round(ch.interest),
        fee234e: Math.round(ch.fee234e),
        totalDeposited: Math.round(ch.totalAmount),
        linkedDeducteeCount: linkedDeds.length,
        allocatedTds,
        unallocatedBalance,
        reconFlag,
        paymentType: ch.paymentType || batch.statementType,
      };

      if (reconFlag === 'Unmatched Challan') {
        discrepancies.push({
          id: `disc_ch_unm_${chRow.uid}`,
          severity: 'Medium',
          category: 'Unmatched Challan',
          fy: chRow.fy,
          quarter: chRow.quarter,
          form: chRow.form,
          clientCode: chRow.clientCode,
          reference: chRow.cin,
          partyOrChallan: `Challan #${chRow.challanNo} (${chRow.section})`,
          expectedAmount: 0,
          actualAmount: chRow.totalDeposited,
          difference: chRow.totalDeposited,
          recommendation: `Challan CIN ${chRow.cin} has Rs. ${chRow.totalDeposited.toLocaleString('en-IN')} with zero mapped deductees in ${chRow.quarter}.`,
        });
      } else if (reconFlag === 'Over-Allocated (Short)') {
        discrepancies.push({
          id: `disc_ch_short_${chRow.uid}`,
          severity: 'High',
          category: 'Over-Allocated Challan',
          fy: chRow.fy,
          quarter: chRow.quarter,
          form: chRow.form,
          clientCode: chRow.clientCode,
          reference: chRow.cin,
          partyOrChallan: `Challan #${chRow.challanNo} (${chRow.section})`,
          expectedAmount: allocatedTds,
          actualAmount: availableTdsCap,
          difference: unallocatedBalance,
          recommendation: `Deductees claim Rs. ${allocatedTds.toLocaleString('en-IN')} against challan tax balance of Rs. ${availableTdsCap.toLocaleString('en-IN')} (Shortfall Rs. ${Math.abs(unallocatedBalance).toLocaleString('en-IN')}).`,
        });
      } else if (reconFlag === 'Unallocated Surplus') {
        discrepancies.push({
          id: `disc_ch_surp_${chRow.uid}`,
          severity: 'Low',
          category: 'Unallocated Balance',
          fy: chRow.fy,
          quarter: chRow.quarter,
          form: chRow.form,
          clientCode: chRow.clientCode,
          reference: chRow.cin,
          partyOrChallan: `Challan #${chRow.challanNo} (${chRow.section})`,
          expectedAmount: allocatedTds,
          actualAmount: availableTdsCap,
          difference: unallocatedBalance,
          recommendation: `Unutilized challan balance of Rs. ${unallocatedBalance.toLocaleString('en-IN')} available for future deductees / correction statement.`,
        });
      }

      if (!challanCinFilter || chRow.cin.toUpperCase().includes(challanCinFilter) || chRow.challanNo.toUpperCase().includes(challanCinFilter)) {
        challanRows.push(chRow);
      }
    });

    batchDeducteeRows.forEach((row) => {
      if (challanCinFilter && !row.cin.toUpperCase().includes(challanCinFilter) && !row.challanNo.toUpperCase().includes(challanCinFilter)) {
        return;
      }
      if (
        dedQuery &&
        ![row.name, row.pan, row.section, row.cin, row.challanNo, row.clientCode, row.quarter, row.form]
          .join(' ')
          .toLowerCase()
          .includes(dedQuery)
      ) {
        return;
      }
      deducteeRows.push(row);
    });
  };

  // 1. Authoritative synced / manual FilingRecords
  state.records.forEach((r: FilingRecord) => {
    const chList = r.challans || [];
    const ddList = r.deductees || [];
    const normForm = normalizeTdsFormName(r.form);
    const bucketKey = `${r.code}|${r.fy}|${r.q}|${normForm}`;
    if (chList.length > 0 || ddList.length > 0) {
      populatedFilingBuckets.add(bucketKey);
    } else {
      return;
    }
    const cl = resolveClientForBatch(r.code, undefined, state);
    analyzeBatch({
      source: 'Filing',
      sourceRecordId: r.id,
      clientCode: cl.code,
      clientName: cl.name,
      fy: r.fy,
      quarter: r.q,
      form: normForm,
      filingStatus: r.status,
      statementType: r.x?.stmt || 'Regular',
      challans: chList.map((c: ChallanRow, i: number) => ({
        id: c.id || `ch_${i}`,
        challanNo: c.challanNo || String(i + 1),
        bsr: c.bsr || '',
        depositDate: c.date || '',
        section: c.section || r.x?.secCode || '',
        majorHead: c.majorHead || '0020',
        minorHead: c.minorHead || '200',
        tdsAmount: pNum(c.tdsAmt),
        surcharge: pNum(c.surch),
        cess: pNum(c.cess),
        interest: pNum(c.interest),
        fee234e: pNum(c.fee234e),
        totalAmount: calcTotalTaxAmount(c),
        paymentType: c.paymentType || 'Regular',
        srNo: i + 1,
      })),
      deductees: ddList.map((d: DeducteeRow, i: number) => ({
        id: d.id || `dd_${i}`,
        name: d.name || d.pan || 'Deductee',
        pan: d.pan || 'PANNOTAVBL',
        deducteeType: d.deducteeType || 'Other',
        section: d.section || r.x?.secCode || '194C',
        natureOfPayment: d.natureOfPayment || '',
        creditDate: d.creditDate || d.paymentDate || '',
        paymentDate: d.paymentDate || '',
        deductionDate: d.deductionDate || d.paymentDate || '',
        amountPaid: pNum(d.amountPaid),
        rateRaw: d.rate || '',
        tdsAmount: pNum(d.tdsDeducted),
        challanMapping: d.challanMapping || '',
        deductionType: d.deductionType || 'Normal Rate',
        certNo: d.certNo || '',
      })),
    });
  });

  // 2. Uploaded RPU / FVU Records (strictly skip duplicates if same bucket is already in FilingRecords)
  (state.fvuRecords || []).forEach((fvu: FvuProcessingRecord) => {
    const fvuQ = normalizeQuarterSafe(fvu.targetQuarter || fvu.quarter);
    const fvuFy = fvu.targetFy || fvu.fy || state.ui.fy;
    const normForm = normalizeTdsFormName(fvu.form);
    const cl = resolveClientForBatch(fvu.targetCode || fvu.code, fvu.tan, state);
    const bucketKey = `${cl.code}|${fvuFy}|${fvuQ}|${normForm}`;
    if (populatedFilingBuckets.has(bucketKey)) return;

    const chList = fvu.parsedChallans || [];
    const ddList = fvu.parsedDeductees || [];
    if (chList.length === 0 && ddList.length === 0) return;

    analyzeBatch({
      source: 'FVU',
      sourceRecordId: fvu.id,
      clientCode: cl.code,
      clientName: cl.name,
      fy: fvuFy,
      quarter: fvuQ,
      form: normForm,
      filingStatus: fvu.processingStatus || (fvu.isFvuValid ? 'Successfully Imported' : 'Validation Failed'),
      statementType: fvu.statementType || 'Regular',
      challans: chList.map((c) => ({
        id: `fvu_${fvu.id}_cd_${c.srNo}`,
        challanNo: c.challanNo || String(c.srNo),
        bsr: c.bsrCode || '',
        depositDate: c.depositDate || '',
        section: c.section || '',
        majorHead: c.majorHead || '0020',
        minorHead: c.minorHead || '200',
        tdsAmount: c.tdsAmount || 0,
        surcharge: c.surcharge || 0,
        cess: c.cess || 0,
        interest: c.interest || 0,
        fee234e: c.fee234e || 0,
        totalAmount: c.totalAmount || c.tdsAmount || 0,
        paymentType: fvu.statementType === 'Correction' ? 'Correction' : 'Regular',
        srNo: c.srNo,
      })),
      deductees: ddList.map((d) => ({
        id: `fvu_${fvu.id}_dd_${d.lineNo}_${d.srNo}`,
        name: d.name || d.pan || 'Deductee',
        pan: d.pan || 'PANNOTAVBL',
        deducteeType: d.partyType || 'Non-Company',
        section: d.section || chList[0]?.section || '194C',
        natureOfPayment: d.natureOfPayment || '',
        creditDate: d.creditDate || d.paymentDate || '',
        paymentDate: d.paymentDate || '',
        deductionDate: d.deductionDate || d.paymentDate || '',
        amountPaid: d.exactAmountPaid ?? d.amountPaid ?? 0,
        rateRaw: d.rate ? `${d.rate}%` : '',
        tdsAmount: d.exactTdsAmount ?? d.tdsAmount ?? 0,
        challanMapping: `fvu_${fvu.id}_cd_${d.challanSrNo}`,
        challanSrNo: d.challanSrNo,
        deductionType:
          d.deductionFlag === 'Lower (197)'
            ? 'Lower Rate'
            : d.deductionFlag === 'Nil (197A/194C)'
            ? 'Nil Rate'
            : d.deductionFlag === 'Higher (206AA)'
            ? 'Higher Rate'
            : 'Normal Rate',
        certNo: d.certNo || '',
        ldcStatus: d.ldcStatus,
        linkedLdcId: d.linkedLdcId,
        lineNo: d.lineNo,
        rawLineText: d.sourceTrace?.rawLineText,
      })),
    });
  });

  // Build strict Q1–Q4 Reconciliation Matrix (with running opening->closing unallocated balance carry across quarters)
  const fyStart = parseInt(targetFy, 10) || 2025;
  let runningOpening = 0;
  const quarterMatrix: QuarterReconRow[] = QK.map((q) => {
    const qCh = challanRows.filter((c) => c.quarter === q);
    const qDd = deducteeRows.filter((d) => d.quarter === q);
    const qDisc = discrepancies.filter((di) => di.quarter === q);
    const qFilings = state.records.filter(
      (r) =>
        (targetFy === 'ALL' || r.fy === targetFy) &&
        r.q === q &&
        formMatchesFilter(r.form, formFilter) &&
        (!clientFilter || r.code === clientFilter)
    );

    const challanDeposited = Math.round(qCh.reduce((s, c) => s + c.tdsAmount + c.surcharge + c.cess, 0));
    const adjustmentsInterestFee = Math.round(qCh.reduce((s, c) => s + c.interest + c.fee234e, 0));
    const deducteeTds = Math.round(qDd.reduce((s, d) => s + (d.exactTdsAmount ?? d.tdsAmount), 0));
    const correctionsDelta = Math.round(
      qCh
        .filter((c) => /correction/i.test(c.paymentType))
        .reduce((s, c) => s + c.totalDeposited, 0)
    );
    const variance = challanDeposited - deducteeTds;
    const openingBalance = runningOpening;
    const closingBalance = openingBalance + variance;
    runningOpening = closingBalance;

    return {
      quarter: q,
      quarterLabel: `${q} (${qInfo(q, fyStart).short})`,
      openingBalance,
      challanCount: qCh.length,
      challanDeposited,
      deducteeCount: qDd.length,
      deducteeTds,
      correctionsDelta,
      adjustmentsInterestFee,
      closingBalance,
      variance,
      discrepancyCount: qDisc.length,
      filingCount: qFilings.length,
      filedCount: qFilings.filter((r) => r.status === 'Filed').length,
    };
  });

  const fyTotalRow: QuarterReconRow = {
    quarter: 'FY TOTAL',
    quarterLabel: `FY ${targetFy}`,
    openingBalance: quarterMatrix[0]?.openingBalance || 0,
    challanCount: quarterMatrix.reduce((s, r) => s + r.challanCount, 0),
    challanDeposited: quarterMatrix.reduce((s, r) => s + r.challanDeposited, 0),
    deducteeCount: quarterMatrix.reduce((s, r) => s + r.deducteeCount, 0),
    deducteeTds: quarterMatrix.reduce((s, r) => s + r.deducteeTds, 0),
    correctionsDelta: quarterMatrix.reduce((s, r) => s + r.correctionsDelta, 0),
    adjustmentsInterestFee: quarterMatrix.reduce((s, r) => s + r.adjustmentsInterestFee, 0),
    closingBalance: quarterMatrix[quarterMatrix.length - 1]?.closingBalance || 0,
    variance: quarterMatrix.reduce((s, r) => s + r.variance, 0),
    discrepancyCount: discrepancies.length,
    filingCount: quarterMatrix.reduce((s, r) => s + r.filingCount, 0),
    filedCount: quarterMatrix.reduce((s, r) => s + r.filedCount, 0),
  };

  quarterMatrix.push(fyTotalRow);

  const totalPaid = Math.round(deducteeRows.reduce((s, d) => s + (d.exactAmountPaid ?? d.amountPaid), 0));
  const totalTdsDeducted = Math.round(deducteeRows.reduce((s, d) => s + (d.exactTdsAmount ?? d.tdsAmount), 0));
  const totalChallanTds = Math.round(challanRows.reduce((s, c) => s + c.tdsAmount + c.surcharge + c.cess, 0));
  const totalInterestAndFee = Math.round(challanRows.reduce((s, c) => s + c.interest + c.fee234e, 0));
  const totalChallanDeposited = Math.round(challanRows.reduce((s, c) => s + c.totalDeposited, 0));
  const unallocatedBalance = Math.round(challanRows.reduce((s, c) => s + c.unallocatedBalance, 0));

  return {
    fy: targetFy,
    challanRows,
    deducteeRows,
    quarterMatrix,
    discrepancies,
    totals: {
      challanCount: challanRows.length,
      deducteeCount: deducteeRows.length,
      totalPaid,
      totalTdsDeducted,
      totalChallanTds,
      totalInterestAndFee,
      totalChallanDeposited,
      unallocatedBalance,
      variance: totalChallanTds - totalTdsDeducted,
      duplicateCount: deducteeRows.filter((d) => d.isDuplicate).length,
      shortDeductionCount: discrepancies.filter((d) => d.category === 'Short Deduction').length,
      excessDeductionCount: discrepancies.filter((d) => d.category === 'Excess Deduction').length,
      invalidPanCount: deducteeRows.filter((d) => !d.panValid).length,
      unmatchedChallanCount: discrepancies.filter((d) => d.category === 'Unmatched Challan').length,
    },
  };
}

export interface TdsReportPayload {
  reportType: TdsReportType;
  title: string;
  subtitle: string;
  firmName: string;
  companyScope: string;
  fyLabel: string;
  ayLabel: string;
  quarterLabel: string;
  formLabel: string;
  generatedAt: string;
  headers: string[];
  rightAlignCols: number[];
  rows: string[][];
  totalsRow?: string[];
  summaryCards: Array<{ label: string; value: string }>;
  notes: string[];
}

const fmtCur = (n: number) => `Rs. ${Math.round(n || 0).toLocaleString('en-IN')}`;

export function buildTdsReportPayload(
  reportType: TdsReportType,
  state: AppState,
  filters: TdsReconFilters = {}
): TdsReportPayload {
  const def = TDS_REPORT_DEFINITIONS.find((d) => d.id === reportType) || TDS_REPORT_DEFINITIONS[0];
  const targetFy = filters.fy || state.ui.fy;
  const qFilter = filters.quarter || 'ALL';
  const formFilter = filters.form || 'ALL';
  const clientCode = filters.clientCode || '';
  const act2025 = is2025Act(targetFy, state.ui.yearMode || 'fy');
  const analysis = analyzeTdsWorkspace(state, filters);

  const clientObj = clientCode
    ? state.deductors.find((d) => d.code === clientCode) || state.clients?.find((c) => c.code === clientCode)
    : undefined;

  const baseMeta = {
    reportType,
    title: def.title.replace(/^\d+\.\s*/, ''),
    subtitle: `${def.description} | Governing Law: ${act2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961'}`,
    firmName: state.firm.name || 'TAXMASTER PRO PRACTICE',
    companyScope: clientObj ? `${clientObj.code} - ${clientObj.name} (${clientObj.tan || clientObj.pan || 'N/A'})` : `All Clients (${state.deductors.length} Deductors)`,
    fyLabel: targetFy,
    ayLabel: ayOf(targetFy),
    quarterLabel: qFilter === 'ALL' ? 'All Quarters (Q1–Q4)' : qFilter,
    formLabel: formFilter === 'ALL' ? 'All Forms (24Q, 26Q, 27Q, 27EQ)' : formFilter,
    generatedAt: fmtD(todayISO()),
  };

  if (reportType === 'fy_summary') {
    const qRows = analysis.quarterMatrix.filter((q) => q.quarter !== 'FY TOTAL');
    const tot = analysis.quarterMatrix[analysis.quarterMatrix.length - 1];
    return {
      ...baseMeta,
      headers: ['Quarter', 'Returns Filed/Tot', 'Challans (CD)', 'Challan Tax (INR)', 'Deductees (DD)', 'Deductee TDS (INR)', 'Int/Fee 234E', 'Closing Bal.'],
      rightAlignCols: [1, 2, 3, 4, 5, 6, 7],
      rows: qRows.map((q) => [
        q.quarterLabel,
        `${q.filedCount} / ${q.filingCount}`,
        String(q.challanCount),
        fmtCur(q.challanDeposited),
        String(q.deducteeCount),
        fmtCur(q.deducteeTds),
        fmtCur(q.adjustmentsInterestFee),
        fmtCur(q.closingBalance),
      ]),
      totalsRow: [
        `FY ${targetFy} TOTAL`,
        `${tot.filedCount} / ${tot.filingCount}`,
        String(tot.challanCount),
        fmtCur(tot.challanDeposited),
        String(tot.deducteeCount),
        fmtCur(tot.deducteeTds),
        fmtCur(tot.adjustmentsInterestFee),
        fmtCur(tot.closingBalance),
      ],
      summaryCards: [
        { label: 'Challan TDS Deposited', value: fmtCur(analysis.totals.totalChallanTds) },
        { label: 'Deductee TDS Booked', value: fmtCur(analysis.totals.totalTdsDeducted) },
        { label: 'Interest + 234E Fee', value: fmtCur(analysis.totals.totalInterestAndFee) },
        { label: 'Net FY Variance', value: fmtCur(analysis.totals.variance) },
      ],
      notes: ['Strict quarter-by-quarter totals for selected FY without cross-year mixing.'],
    };
  }

  if (reportType === 'q_statement') {
    const filings = state.records.filter(
      (r) =>
        (targetFy === 'ALL' || r.fy === targetFy) &&
        (qFilter === 'ALL' || r.q === qFilter) &&
        formMatchesFilter(r.form, formFilter) &&
        (!clientCode || r.code === clientCode)
    );
    const totalDed = filings.reduce((s, r) => s + pNum(r.x?.amt), 0);
    const totalDep = filings.reduce((s, r) => s + pNum(r.x?.dep), 0);
    const totalFee = filings.reduce((s, r) => s + pNum(r.x?.fee234e || r.x?.fee) + pNum(r.x?.interest201), 0);
    return {
      ...baseMeta,
      headers: ['Client', 'Quarter', 'Form', 'Due Date', 'Status', 'Ack / Token', 'TDS Deducted', 'Tax Deposited', 'Int/234E'],
      rightAlignCols: [6, 7, 8],
      rows: filings.map((r) => [
        r.code,
        r.q,
        r.form,
        fmtD(r.due) || '-',
        r.status,
        r.ack || r.x?.token || '-',
        fmtCur(pNum(r.x?.amt)),
        fmtCur(pNum(r.x?.dep)),
        fmtCur(pNum(r.x?.fee234e || r.x?.fee) + pNum(r.x?.interest201)),
      ]),
      totalsRow: [
        `TOTAL (${filings.length})`,
        '',
        '',
        '',
        '',
        '',
        fmtCur(totalDed),
        fmtCur(totalDep),
        fmtCur(totalFee),
      ],
      summaryCards: [
        { label: 'Quarterly Returns', value: String(filings.length) },
        { label: 'Filed Returns', value: String(filings.filter((f) => f.status === 'Filed').length) },
        { label: 'Total Deducted', value: fmtCur(totalDed) },
        { label: 'Total Deposited', value: fmtCur(totalDep) },
      ],
      notes: ['Each row maps strictly to its individual Quarter (Q1–Q4) & Form Type.'],
    };
  }

  if (reportType === 'challan_recon') {
    const rows = analysis.challanRows;
    return {
      ...baseMeta,
      headers: ['Qtr', 'Form', 'Challan No', 'CIN (BSR-Date-No)', 'Sec (1961 / 2025)', 'TDS Tax', 'Int / 234E', 'Total Challan', 'DD Linked', 'Allocated TDS', 'Unallocated', 'Status'],
      rightAlignCols: [5, 6, 7, 8, 9, 10],
      rows: rows.map((c) => [
        c.quarter,
        normalizeTdsFormName(c.form).replace(/.*\(([^)]+)\).*/, '$1'),
        c.challanNo || '-',
        c.cin,
        c.section1961 !== '—' ? `${c.section1961} / ${c.section2025}` : '-',
        fmtCur(c.tdsAmount + c.surcharge + c.cess),
        fmtCur(c.interest + c.fee234e),
        fmtCur(c.totalDeposited),
        String(c.linkedDeducteeCount),
        fmtCur(c.allocatedTds),
        fmtCur(c.unallocatedBalance),
        c.reconFlag,
      ]),
      totalsRow: [
        `TOTAL (${rows.length})`,
        '',
        '',
        '',
        '',
        fmtCur(analysis.totals.totalChallanTds),
        fmtCur(analysis.totals.totalInterestAndFee),
        fmtCur(analysis.totals.totalChallanDeposited),
        String(rows.reduce((s, r) => s + r.linkedDeducteeCount, 0)),
        fmtCur(rows.reduce((s, r) => s + r.allocatedTds, 0)),
        fmtCur(analysis.totals.unallocatedBalance),
        '',
      ],
      summaryCards: [
        { label: 'Challans Matched', value: String(rows.filter((r) => r.reconFlag === 'Matched').length) },
        { label: 'Unmatched Challans', value: String(rows.filter((r) => r.reconFlag === 'Unmatched Challan').length) },
        { label: 'Short / Over-Allocated', value: String(rows.filter((r) => r.reconFlag === 'Over-Allocated (Short)').length) },
        { label: 'Unallocated Balance', value: fmtCur(analysis.totals.unallocatedBalance) },
      ],
      notes: ['CIN formatted strictly as 7-digit BSR Code - DDMMYY - 5-digit Challan Serial No. Sections mapped across 1961 & 2025 Acts.'],
    };
  }

  if (reportType === 'deductee_detail') {
    const rows = analysis.deducteeRows;
    return {
      ...baseMeta,
      headers: ['Qtr', 'Deductee Name', 'PAN', 'Sec (1961 / 2025)', 'Pay Date', 'Amount Paid', 'Rate', 'TDS Deducted', 'Challan No', 'Challan CIN', 'Status', 'Flags'],
      rightAlignCols: [5, 6, 7],
      rows: rows.map((d) => [
        d.quarter,
        d.name,
        d.pan,
        d.section1961 !== '—' ? `${d.section1961} / ${d.section2025}` : d.section,
        fmtD(d.paymentDate) || d.paymentDate || '-',
        fmtCur(d.amountPaid),
        d.rateLabel,
        fmtCur(d.tdsAmount),
        d.challanNo || '-',
        d.cin,
        d.filingStatus,
        d.discrepancyFlags.length > 0 ? d.discrepancyFlags.join(', ') : 'OK',
      ]),
      totalsRow: [
        `TOTAL (${rows.length})`,
        '',
        '',
        '',
        '',
        fmtCur(analysis.totals.totalPaid),
        '',
        fmtCur(analysis.totals.totalTdsDeducted),
        '',
        '',
        '',
        '',
      ],
      summaryCards: [
        { label: 'Deductee Entries', value: String(rows.length) },
        { label: 'Gross Paid / Credited', value: fmtCur(analysis.totals.totalPaid) },
        { label: 'Total TDS Deducted', value: fmtCur(analysis.totals.totalTdsDeducted) },
        { label: 'Exception Rows', value: String(rows.filter((r) => r.discrepancyFlags.length > 0).length) },
      ],
      notes: ['All deductee transactions show both 1961 & 2025 Act sections and Challan No within strict Quarter/FY isolation.'],
    };
  }

  if (reportType === 'pan_deduction') {
    const byPan = new Map<
      string,
      { pan: string; name: string; panValid: boolean; sections: Set<string>; quarters: Set<string>; txns: number; paid: number; tds: number; flags: Set<string> }
    >();
    analysis.deducteeRows.forEach((d) => {
      const k = `${d.pan}|${d.quarter}`;
      const existing = byPan.get(k) || {
        pan: d.pan,
        name: d.name,
        panValid: d.panValid,
        sections: new Set<string>(),
        quarters: new Set<string>(),
        txns: 0,
        paid: 0,
        tds: 0,
        flags: new Set<string>(),
      };
      existing.sections.add(d.section1961 !== '—' ? `${d.section1961}/${d.section2025}` : d.section);
      existing.quarters.add(d.quarter);
      existing.txns += 1;
      existing.paid += d.amountPaid;
      existing.tds += d.tdsAmount;
      d.discrepancyFlags.forEach((f) => existing.flags.add(f));
      byPan.set(k, existing);
    });
    const panRows = Array.from(byPan.values());
    return {
      ...baseMeta,
      headers: ['Quarter', 'PAN', 'Deductee Name', 'PAN Status', 'Sections (1961 / 2025)', 'Txns', 'Total Paid (INR)', 'Total TDS (INR)', 'Audit Flags'],
      rightAlignCols: [5, 6, 7],
      rows: panRows.map((p) => [
        Array.from(p.quarters).join(', '),
        p.pan,
        p.name,
        p.panValid ? 'Valid PAN' : 'Invalid / 206AA',
        Array.from(p.sections).join(', '),
        String(p.txns),
        fmtCur(p.paid),
        fmtCur(p.tds),
        p.flags.size > 0 ? Array.from(p.flags).join(', ') : 'Compliant',
      ]),
      totalsRow: [
        `TOTAL (${panRows.length} PANs)`,
        '',
        '',
        '',
        '',
        String(panRows.reduce((s, r) => s + r.txns, 0)),
        fmtCur(panRows.reduce((s, r) => s + r.paid, 0)),
        fmtCur(panRows.reduce((s, r) => s + r.tds, 0)),
        '',
      ],
      summaryCards: [
        { label: 'Unique PAN-Quarter Groups', value: String(panRows.length) },
        { label: 'Valid PAN Groups', value: String(panRows.filter((p) => p.panValid).length) },
        { label: '206AA / Invalid PAN', value: String(panRows.filter((p) => !p.panValid).length) },
        { label: 'Aggregate TDS', value: fmtCur(panRows.reduce((s, p) => s + p.tds, 0)) },
      ],
      notes: ['PAN aggregation respects Quarter boundaries to avoid cross-quarter overstatement.'],
    };
  }

  if (reportType === 'form_summary') {
    const formBuckets = ['138 (24Q)', '140 (26Q)', '144 (27Q)', '143 (27EQ)'];
    const formRows = formBuckets.map((fb) => {
      const fCh = analysis.challanRows.filter((c) => normalizeTdsFormName(c.form) === fb);
      const fDd = analysis.deducteeRows.filter((d) => normalizeTdsFormName(d.form) === fb);
      const fFil = state.records.filter(
        (r) =>
          (targetFy === 'ALL' || r.fy === targetFy) &&
          (qFilter === 'ALL' || r.q === qFilter) &&
          normalizeTdsFormName(r.form) === fb &&
          (!clientCode || r.code === clientCode)
      );
      const dep = fCh.reduce((s, c) => s + c.tdsAmount + c.surcharge + c.cess, 0);
      const fee = fCh.reduce((s, c) => s + c.interest + c.fee234e, 0);
      const ded = fDd.reduce((s, d) => s + d.tdsAmount, 0);
      return [
        fb,
        `${fFil.filter((f) => f.status === 'Filed').length} / ${fFil.length}`,
        String(fCh.length),
        String(fDd.length),
        fmtCur(dep),
        fmtCur(fee),
        fmtCur(ded),
        fmtCur(dep - ded),
      ];
    });
    return {
      ...baseMeta,
      headers: ['Form Type', 'Filed / Total', 'Challans', 'Deductees', 'Challan Tax', 'Int / 234E', 'Deductee TDS', 'Variance'],
      rightAlignCols: [1, 2, 3, 4, 5, 6, 7],
      rows: formRows,
      totalsRow: [
        'ALL FORMS TOTAL',
        '',
        String(analysis.totals.challanCount),
        String(analysis.totals.deducteeCount),
        fmtCur(analysis.totals.totalChallanTds),
        fmtCur(analysis.totals.totalInterestAndFee),
        fmtCur(analysis.totals.totalTdsDeducted),
        fmtCur(analysis.totals.variance),
      ],
      summaryCards: [
        { label: 'Forms Active', value: String(formRows.filter((r) => Number(r[2]) > 0 || Number(r[3]) > 0).length) },
        { label: 'Challan Tax', value: fmtCur(analysis.totals.totalChallanTds) },
        { label: 'Deductee TDS', value: fmtCur(analysis.totals.totalTdsDeducted) },
        { label: 'Total Variance', value: fmtCur(analysis.totals.variance) },
      ],
      notes: ['Covers Salary (24Q), Domestic Non-Salary (26Q), Non-Resident (27Q) & TCS (27EQ).'],
    };
  }

  if (reportType === 'fvu_import') {
    const fvus = (state.fvuRecords || []).filter((f) => {
      const fFy = f.targetFy || f.fy;
      const fQ = normalizeQuarterSafe(f.targetQuarter || f.quarter);
      if (targetFy !== 'ALL' && fFy !== targetFy) return false;
      if (qFilter !== 'ALL' && fQ !== qFilter) return false;
      if (!formMatchesFilter(f.form, formFilter)) return false;
      if (clientCode && f.targetCode !== clientCode && f.code !== clientCode) return false;
      return true;
    });
    return {
      ...baseMeta,
      headers: ['Timestamp', 'File Name', 'FY · Qtr', 'Form', 'TAN', 'Mode', 'CD / DD', 'Total TDS', 'Status'],
      rightAlignCols: [6, 7],
      rows: fvus.map((f) => {
        const ts = f.timestamp || f.importedAt || '';
        const tsLabel = ts ? `${fmtD(ts.slice(0, 10))} ${ts.slice(11, 16)}`.trim() : '-';
        return [
          tsLabel,
          f.fileName,
          `${f.targetFy || f.fy} · ${f.targetQuarter || f.quarter}`,
          f.form,
          f.tan || '-',
          (f.importMode || 'replace').toUpperCase(),
          `${f.challanCount || 0} / ${f.deducteeCount || 0}`,
          fmtCur(f.totalTds || 0),
          f.processingStatus || (f.isFvuValid ? 'Successfully Imported' : 'Validation Failed'),
        ];
      }),
      totalsRow: [
        `TOTAL (${fvus.length} Files)`,
        '',
        '',
        '',
        '',
        '',
        `${fvus.reduce((s, f) => s + (f.challanCount || 0), 0)} / ${fvus.reduce((s, f) => s + (f.deducteeCount || 0), 0)}`,
        fmtCur(fvus.reduce((s, f) => s + (f.totalTds || 0), 0)),
        '',
      ],
      summaryCards: [
        { label: 'Files Imported', value: String(fvus.length) },
        { label: 'Validated / Success', value: String(fvus.filter((f) => f.isFvuValid).length) },
        { label: 'With Validation Errors', value: String(fvus.filter((f) => !f.isFvuValid).length) },
        { label: 'Re-imported / Replaced', value: String(fvus.filter((f) => f.importMode === 'reimport' || f.processingStatus === 'Re-imported').length) },
      ],
      notes: ['Tracks every uploaded RPU TXT / FVU batch including re-imports and validation status.'],
    };
  }

  if (reportType === 'q_recon_stmt') {
    return {
      ...baseMeta,
      headers: ['Period', 'Opening Bal.', 'Challan Tax (+)', 'Deductee TDS (-)', 'Corrections', 'Int/Fee 234E', 'Closing Bal.', 'Qtr Variance', 'Discrepancies'],
      rightAlignCols: [1, 2, 3, 4, 5, 6, 7, 8],
      rows: analysis.quarterMatrix.map((q) => [
        q.quarterLabel,
        fmtCur(q.openingBalance),
        fmtCur(q.challanDeposited),
        fmtCur(q.deducteeTds),
        fmtCur(q.correctionsDelta),
        fmtCur(q.adjustmentsInterestFee),
        fmtCur(q.closingBalance),
        fmtCur(q.variance),
        String(q.discrepancyCount),
      ]),
      summaryCards: [
        { label: 'Opening Balance', value: fmtCur(analysis.quarterMatrix[0]?.openingBalance || 0) },
        { label: 'Challan Additions', value: fmtCur(analysis.totals.totalChallanTds) },
        { label: 'Deductee TDS Claimed', value: fmtCur(analysis.totals.totalTdsDeducted) },
        { label: 'Closing Unallocated Bal.', value: fmtCur(analysis.quarterMatrix[analysis.quarterMatrix.length - 1]?.closingBalance || 0) },
      ],
      notes: ['Opening + (Challan Deposited - Deductee TDS) = Closing Unallocated Balance per Quarter.'],
    };
  }

  if (reportType === 'discrepancy') {
    const items = analysis.discrepancies;
    return {
      ...baseMeta,
      headers: ['Sev', 'Category', 'Qtr · Form', 'Reference', 'Party / Challan', 'Expected', 'Actual', 'Diff', 'Resolution Note'],
      rightAlignCols: [5, 6, 7],
      rows: items.map((i) => [
        i.severity,
        i.category,
        `${i.quarter} · ${normalizeTdsFormName(i.form).replace(/.*\(([^)]+)\).*/, '$1')}`,
        i.reference,
        i.partyOrChallan,
        fmtCur(i.expectedAmount),
        fmtCur(i.actualAmount),
        fmtCur(i.difference),
        i.recommendation,
      ]),
      summaryCards: [
        { label: 'Total Exceptions', value: String(items.length) },
        { label: 'Short Deductions', value: String(analysis.totals.shortDeductionCount) },
        { label: 'Duplicates / Invalid PAN', value: String(analysis.totals.duplicateCount + analysis.totals.invalidPanCount) },
        { label: 'Unmatched Challans', value: String(analysis.totals.unmatchedChallanCount) },
      ],
      notes: ['Covers Short Deduction, Excess Deduction, Duplicate Deductees, Invalid PAN & Unmatched Challans.'],
    };
  }

  // 10. Complete Audit Trail Report
  const logs = (state.auditLogs || []).filter((l) => {
    if (clientCode && l.code && l.code !== clientCode) return false;
    return ['FVU / TXT', 'Filing', 'Deductor', '26AS Recon', 'Notices', 'Documents', 'System'].includes(l.module);
  });
  return {
    ...baseMeta,
    headers: ['Timestamp', 'Module', 'Client Code', 'Audit Activity Summary'],
    rightAlignCols: [],
    rows: logs.slice(0, 200).map((l) => [
      fmtD(l.timestamp.slice(0, 10)) + ' ' + l.timestamp.slice(11, 19),
      l.module,
      l.code || 'Workspace',
      l.summary,
    ]),
    summaryCards: [
      { label: 'Total Audit Entries', value: String(logs.length) },
      { label: 'FVU / TXT Events', value: String(logs.filter((l) => l.module === 'FVU / TXT').length) },
      { label: 'Filing Modifications', value: String(logs.filter((l) => l.module === 'Filing').length) },
      { label: 'Recon & Notices', value: String(logs.filter((l) => l.module === '26AS Recon' || l.module === 'Notices').length) },
    ],
    notes: ['Immutable chronological compliance audit trail maintained across imports, edits and reconciliations.'],
  };
}

function escapeCsvCell(val: string): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportTdsReportCsv(payload: TdsReportPayload): void {
  const lines: string[] = [];
  lines.push([payload.firmName, payload.title].map(escapeCsvCell).join(','));
  lines.push([`FY ${payload.fyLabel} (AY ${payload.ayLabel})`, payload.quarterLabel, payload.formLabel, payload.companyScope].map(escapeCsvCell).join(','));
  lines.push('');
  lines.push(payload.headers.map(escapeCsvCell).join(','));
  payload.rows.forEach((row) => lines.push(row.map(escapeCsvCell).join(',')));
  if (payload.totalsRow) lines.push(payload.totalsRow.map(escapeCsvCell).join(','));

  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `TDS_${payload.reportType}_${payload.fyLabel}_${todayISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTdsReportExcel(payload: TdsReportPayload): void {
  const wb = XLSX.utils.book_new();
  const sheetAoa: Array<Array<string | number>> = [
    [payload.firmName, '', '', payload.title],
    [`Scope: ${payload.companyScope}`, `FY ${payload.fyLabel} (AY ${payload.ayLabel})`, `Quarter: ${payload.quarterLabel}`, `Form: ${payload.formLabel}`, `Generated: ${payload.generatedAt}`],
    [],
    payload.headers,
    ...payload.rows,
  ];
  if (payload.totalsRow) sheetAoa.push(payload.totalsRow);

  const ws = XLSX.utils.aoa_to_sheet(sheetAoa);
  ws['!cols'] = payload.headers.map((h, i) => {
    const maxLen = Math.max(h.length, ...payload.rows.map((r) => String(r[i] || '').length));
    return { wch: Math.min(44, Math.max(12, maxLen + 3)) };
  });
  XLSX.utils.book_append_sheet(wb, ws, payload.reportType.slice(0, 31));
  XLSX.writeFile(wb, `TDS_${payload.reportType}_${payload.fyLabel}_${todayISO()}.xlsx`);
}

export function exportTdsReportPdf(
  payload: TdsReportPayload,
  firm?: FirmInfo,
  signer?: SignerInfo
): string {
  const isWide = payload.headers.length >= 8;
  const doc = new jsPDF({
    orientation: isWide ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 11;
  const usableW = pageW - margin * 2;
  let y = 24;

  const drawHeader = () => {
    doc.setFillColor(9, 19, 38);
    doc.rect(0, 0, pageW, 18, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, 18, pageW, 1.2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(firm?.name || payload.firmName, margin, 7.5);
    doc.setFontSize(8.5);
    doc.setTextColor(253, 230, 138);
    doc.text(payload.title.toUpperCase(), margin, 13.5);

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(`FY ${payload.fyLabel} (AY ${payload.ayLabel}) | ${payload.quarterLabel}`, pageW - margin, 7.5, { align: 'right' });
    doc.text(`${payload.companyScope.slice(0, 48)} | Printed: ${payload.generatedAt}`, pageW - margin, 13.5, { align: 'right' });
  };

  drawHeader();

  // KPI strip box
  const cards = payload.summaryCards.slice(0, 4);
  if (cards.length > 0) {
    const cardW = usableW / cards.length;
    cards.forEach((c, idx) => {
      const cx = margin + idx * cardW;
      doc.setFillColor(244, 246, 250);
      doc.setDrawColor(203, 213, 225);
      doc.rect(cx, y, cardW - 2, 12, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(120, 113, 108);
      doc.text(c.label.toUpperCase(), cx + 2.5, y + 4.3);
      doc.setFontSize(8.8);
      doc.setTextColor(9, 19, 38);
      doc.text(String(c.value).slice(0, 24), cx + 2.5, y + 9.5);
    });
    y += 16;
  }

  // Compute proportional column widths
  const rawWeights = payload.headers.map((h, i) => {
    const avgSample = payload.rows.slice(0, 20).reduce((mx, r) => Math.max(mx, String(r[i] || '').length), h.length);
    return Math.min(34, Math.max(9, avgSample + 2));
  });
  const sumW = rawWeights.reduce((a, b) => a + b, 0) || 1;
  const colWidths = rawWeights.map((w) => (w / sumW) * usableW);

  const rowH = 6.2;
  const drawTableHead = () => {
    doc.setFillColor(15, 33, 69);
    doc.rect(margin, y, usableW, rowH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    let x = margin;
    payload.headers.forEach((h, i) => {
      const right = payload.rightAlignCols.includes(i);
      const tx = right ? x + colWidths[i] - 1.5 : x + 1.5;
      doc.text(String(h).slice(0, 22), tx, y + 4.2, { align: right ? 'right' : 'left' });
      x += colWidths[i];
    });
    y += rowH;
  };

  drawTableHead();

  const renderDataRow = (row: string[], isTotal: boolean, rowIdx: number) => {
    if (y + rowH > pageH - 18) {
      doc.addPage();
      drawHeader();
      y = 24;
      drawTableHead();
    }
    if (isTotal) doc.setFillColor(254, 243, 199);
    else if (rowIdx % 2 === 1) doc.setFillColor(250, 250, 249);
    else doc.setFillColor(255, 255, 255);

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, usableW, rowH, 'FD');

    doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(isTotal ? 9 : 15, isTotal ? 19 : 23, isTotal ? 38 : 42);

    let x = margin;
    row.forEach((cell, i) => {
      const right = payload.rightAlignCols.includes(i);
      const maxChars = Math.max(6, Math.floor(colWidths[i] * 0.56));
      const cleanCell = String(cell || '-').replace(/₹/g, 'Rs.');
      const text = cleanCell.length > maxChars ? `${cleanCell.slice(0, maxChars - 1)}…` : cleanCell;
      const tx = right ? x + colWidths[i] - 1.5 : x + 1.5;
      doc.text(text, tx, y + 4.2, { align: right ? 'right' : 'left' });
      x += colWidths[i];
    });
    y += rowH;
  };

  if (payload.rows.length === 0) {
    renderDataRow(['No matching records found for selected FY / Quarter / Form filter.', ...payload.headers.slice(1).map(() => '')], false, 0);
  } else {
    payload.rows.forEach((r, idx) => renderDataRow(r, false, idx));
    if (payload.totalsRow) renderDataRow(payload.totalsRow, true, payload.rows.length);
  }

  if (signer?.name) {
    if (y + 16 > pageH - 14) {
      doc.addPage();
      drawHeader();
      y = 26;
    } else {
      y += 6;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(68, 64, 60);
    doc.text(
      `Authorized Signatory: ${signer.name} (${signer.designation || 'Partner'}) · ${signer.regLabel || 'M.No.'} ${signer.regNo || ''}`,
      margin,
      y + 4
    );
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(120, 113, 108);
    doc.text(
      `${payload.firmName} · ${payload.title} · FY ${payload.fyLabel} · Page ${p} of ${pageCount}`,
      pageW / 2,
      pageH - 6,
      { align: 'center' }
    );
  }

  const fileName = `TDS_${payload.reportType}_${payload.fyLabel}_${todayISO()}.pdf`;
  doc.save(fileName);
  return fileName;
}
