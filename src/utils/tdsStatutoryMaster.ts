import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  AppState,
  FilingRecord,
  Form141SpecialScheduleEntry,
  Form142VdaStatementEntry,
  FvuProcessingRecord,
  QuarterKey,
  StatutoryFormSchemaVersion,
  StatutoryTdsFormCode,
  TdsCertificateRecord,
} from '../types';
import { ayOf, is2025Act, todayISO, tyOf } from './tds';

export const DEFAULT_STATUTORY_FORM_SCHEMAS: StatutoryFormSchemaVersion[] = [
  {
    id: 'schema-24q-1961',
    formCode: '24Q',
    formName: 'Form 24Q – Quarterly Salary TDS Statement',
    category: 'Quarterly TDS',
    governingAct: 'ACT_1961',
    applicableFromPeriod: 'FY 2013-14',
    applicableToPeriod: 'FY 2025-26',
    schemaVersion: 'Protean FVU v9.x (Rule 31A)',
    tableSerials: ['Sec 192', 'Part A Q1-Q4', 'Annexure I (Deductee)', 'Annexure II (Q4 Salary)'],
    dueDatesSummary: 'Q1: 31 Jul · Q2: 31 Oct · Q3: 31 Jan · Q4: 31 May',
    fileFormats: ['.txt', '.fvu', '.zip (TRACES Conso)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: true,
    officialSourceRef: 'Income-tax Rules, 1962 Rule 31A / Protean FVU Spec',
    linkedCertificateForm: 'Form 16',
    validationRules: [
      'Employee PAN mandatory (valid 10-char PAN)',
      'Q4 requires Annexure II complete salary & Chapter VI-A computation',
      'Challan CIN (BSR + Date + Serial) must match OLTAS/e-Pay',
    ],
    updatedAt: '2026-03-31',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-26q-1961',
    formCode: '26Q',
    formName: 'Form 26Q – Quarterly Non-Salary Resident TDS',
    category: 'Quarterly TDS',
    governingAct: 'ACT_1961',
    applicableFromPeriod: 'FY 2013-14',
    applicableToPeriod: 'FY 2025-26',
    schemaVersion: 'Protean FVU v9.x (Rule 31A)',
    tableSerials: ['193', '194', '194A', '194C', '194H', '194I', '194J', '194Q'],
    dueDatesSummary: 'Q1: 31 Jul · Q2: 31 Oct · Q3: 31 Jan · Q4: 31 May',
    fileFormats: ['.txt', '.fvu', '.zip (TRACES Conso)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: true,
    officialSourceRef: 'Income-tax Rules, 1962 Rule 31A / Protean FVU Spec',
    linkedCertificateForm: 'Form 16A',
    validationRules: [
      'Resident deductees only',
      'Reason code A/B requires valid 10-char Sec 197 LDC Certificate No',
      'Reason code C invokes Sec 206AA 20% higher rate check',
    ],
    updatedAt: '2026-03-31',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-27q-1961',
    formCode: '27Q',
    formName: 'Form 27Q – Quarterly Non-Resident / Foreign Co TDS',
    category: 'Quarterly TDS',
    governingAct: 'ACT_1961',
    applicableFromPeriod: 'FY 2013-14',
    applicableToPeriod: 'FY 2025-26',
    schemaVersion: 'Protean FVU v9.x (Rule 31A)',
    tableSerials: ['195', '194E', '194LB', '194LC', '194LD', '196A', '196B', '196C', '196D'],
    dueDatesSummary: 'Q1: 31 Jul · Q2: 31 Oct · Q3: 31 Jan · Q4: 31 May',
    fileFormats: ['.txt', '.fvu', '.zip (TRACES Conso)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: true,
    officialSourceRef: 'Income-tax Rules, 1962 Rule 31A / DTAA & Country Code Spec',
    linkedCertificateForm: 'Form 16A',
    validationRules: [
      'DTAA rate indicator & Country of Residence mandatory',
      'Tax Identification Number (TIN) / TRC reference required when PAN unavailable',
      'Grossing-up & remittance Form 15CA/15CB linkage check',
    ],
    updatedAt: '2026-03-31',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-27eq-1961',
    formCode: '27EQ',
    formName: 'Form 27EQ – Quarterly TCS Collection Statement',
    category: 'Quarterly TCS',
    governingAct: 'ACT_1961',
    applicableFromPeriod: 'FY 2013-14',
    applicableToPeriod: 'FY 2025-26',
    schemaVersion: 'Protean FVU v9.x (Rule 31AA)',
    tableSerials: ['206C(1)', '206C(1C)', '206C(1F)', '206C(1G)', '206C(1H)'],
    dueDatesSummary: 'Q1: 15 Jul · Q2: 15 Oct · Q3: 15 Jan · Q4: 15 May',
    fileFormats: ['.txt', '.fvu', '.zip (TRACES Conso)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: true,
    officialSourceRef: 'Income-tax Rules, 1962 Rule 31AA (TCS Isolated Workflow)',
    linkedCertificateForm: 'Form 27D',
    validationRules: [
      'Strictly isolated from TDS deduction records',
      'Collector minor head & collection codes must match Sec 206C sub-sections',
      'Sec 206C(1H) sunset checked after 31-Mar-2025',
    ],
    updatedAt: '2026-03-31',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-138-2025',
    formCode: '138',
    legacyEquivalent: '24Q',
    formName: 'Form 138 – Quarterly Salary TDS Statement (Act 2025)',
    category: 'Quarterly TDS',
    governingAct: 'ACT_2025',
    applicableFromPeriod: 'Tax Year 2026-27',
    schemaVersion: 'IT Rules, 2026 · Draft/Notified Structure v1.0',
    tableSerials: ['Sec 392 (Salary)', 'Employer & Employee Schedule', 'Salary Computation & Exemptions', 'Deposited Challan Schedule'],
    dueDatesSummary: 'Q1: 31 Jul · Q2: 31 Oct · Q3: 31 Jan · Q4: 31 May',
    fileFormats: ['Notified Schema (.json / .txt upon Protean RPU release)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: false,
    officialSourceRef: 'Income-tax Act, 2025 Sec 392 / Notified Income-tax Rules, 2026 (Awaiting final Protean FVU binary spec)',
    linkedCertificateForm: 'Form 130',
    validationRules: [
      'Applicable strictly for Tax Year 2026-27 onwards',
      'Distinct schema from legacy Form 24Q; cannot overwrite FY <= 2025-26 statements',
      'Links employee salary annexures to Form 130 certificate generation',
    ],
    updatedAt: '2026-04-01',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-140-2025',
    formCode: '140',
    legacyEquivalent: '26Q',
    formName: 'Form 140 – Quarterly Resident Non-Salary TDS (Act 2025)',
    category: 'Quarterly TDS',
    governingAct: 'ACT_2025',
    applicableFromPeriod: 'Tax Year 2026-27',
    schemaVersion: 'IT Rules, 2026 · Notified Structure v1.0',
    tableSerials: ['Sec 393(1) Table (Resident)', 'Contractor', 'Professional & Tech', 'Commission', 'Rent', 'Goods Purchase'],
    dueDatesSummary: 'Q1: 31 Jul · Q2: 31 Oct · Q3: 31 Jan · Q4: 31 May',
    fileFormats: ['Notified Schema (.json / .txt upon Protean RPU release)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: false,
    officialSourceRef: 'Income-tax Act, 2025 Sec 393 / Notified Income-tax Rules, 2026 (Awaiting final Protean FVU binary spec)',
    linkedCertificateForm: 'Form 131',
    validationRules: [
      'Applicable strictly for Tax Year 2026-27 onwards',
      'Enforces March-April 2026 earlier-of-credit-or-payment boundary test',
      'Links deductee credits directly to Form 131 certificate register',
    ],
    updatedAt: '2026-04-01',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-144-2025',
    formCode: '144',
    legacyEquivalent: '27Q',
    formName: 'Form 144 – Quarterly NRI / Non-Resident TDS (Act 2025)',
    category: 'Quarterly TDS',
    governingAct: 'ACT_2025',
    applicableFromPeriod: 'Tax Year 2026-27',
    schemaVersion: 'IT Rules, 2026 · Notified Structure v1.0',
    tableSerials: ['Sec 393(2) / Cl. 395 (Non-Resident)', 'DTAA Treaty Benefit Schedule', 'Tax Residency & Country Schedule', 'Gross-up Working'],
    dueDatesSummary: 'Q1: 31 Jul · Q2: 31 Oct · Q3: 31 Jan · Q4: 31 May',
    fileFormats: ['Notified Schema (.json / .txt upon Protean RPU release)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: false,
    officialSourceRef: 'Income-tax Act, 2025 Sec 393(2)/395 / Notified Income-tax Rules, 2026',
    linkedCertificateForm: 'Form 131',
    validationRules: [
      'Requires Country Code, TRC / DTAA Treaty clause & Foreign TIN',
      'Tracks gross-up computation & remittance acknowledgement references',
      'Distinct from Form 140 resident TDS and legacy Form 27Q',
    ],
    updatedAt: '2026-04-01',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-143-2025',
    formCode: '143',
    legacyEquivalent: '27EQ',
    formName: 'Form 143 – Quarterly TCS Collection Statement (Act 2025)',
    category: 'Quarterly TCS',
    governingAct: 'ACT_2025',
    applicableFromPeriod: 'Tax Year 2026-27',
    schemaVersion: 'IT Rules, 2026 · Notified Structure v1.0',
    tableSerials: ['Sec 394 Table (TCS)', 'Collector & Collectee Schedule', 'LRS / Overseas Tour / Motor Vehicle / Scrap'],
    dueDatesSummary: 'Q1: 15 Jul · Q2: 15 Oct · Q3: 15 Jan · Q4: 15 May',
    fileFormats: ['Notified Schema (.json / .txt upon Protean RPU release)'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: false,
    officialSourceRef: 'Income-tax Act, 2025 Sec 394 / Notified Income-tax Rules, 2026',
    linkedCertificateForm: 'Form 133',
    validationRules: [
      'Strictly isolated TCS collection workflow — never mixed with TDS deductions',
      'Links collectee records to Form 133 TCS Certificates',
      'Requires collector TAN & collection rate verification',
    ],
    updatedAt: '2026-04-01',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-141-2025',
    formCode: '141',
    formName: 'Form 141 – Specified Challan-cum-Statement (Act 2025)',
    category: 'Special Statement',
    governingAct: 'ACT_2025',
    applicableFromPeriod: 'Tax Year 2026-27',
    schemaVersion: 'IT Rules, 2026 · Challan-cum-Statement v1.0',
    tableSerials: ['Schedule I (Immovable Property)', 'Schedule II (Rent)', 'Schedule III (Contract / Prof)', 'Schedule IV (VDA)'],
    dueDatesSummary: '30 days from end of month of deduction (transaction-driven)',
    fileFormats: ['e-Filing JSON / Challan-cum-Statement Schema'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: false,
    officialSourceRef: 'Notified Income-tax Rules, 2026 (replaces Form 26QB/26QC/26QD/26QE schedules)',
    linkedCertificateForm: 'Form 132',
    validationRules: [
      'Transaction-level schedule entry — NOT treated as quarterly TDS return',
      'Mandatory link to Form 132 Special TDS Certificate',
      'Validates transferee/transferor PAN without TAN requirement where exempt',
    ],
    updatedAt: '2026-04-01',
    updatedBy: 'Statutory Master',
  },
  {
    id: 'schema-142-2025',
    formCode: '142',
    formName: 'Form 142 – Virtual Digital Asset (VDA) Exchange Statement',
    category: 'Special Statement',
    governingAct: 'ACT_2025',
    applicableFromPeriod: 'Tax Year 2026-27',
    schemaVersion: 'IT Rules, 2026 · VDA Exchange Statement v1.0',
    tableSerials: ['Sec 393 / Cl. 194S Equivalent VDA Exchange Schedule'],
    dueDatesSummary: 'Quarterly / notified periodic statement by VDA Exchange',
    fileFormats: ['e-Filing VDA Exchange Schema'],
    correctionSupported: true,
    officialDepartmentSpecAvailable: false,
    officialSourceRef: 'Notified Income-tax Rules, 2026 · VDA Exchange Reporting',
    linkedCertificateForm: 'Form 131',
    validationRules: [
      'Dedicated VDA Exchange seller-wise & asset-wise reporting',
      'Distinct from quarterly Form 140/144 returns and Form 141 challan-cum-statements',
    ],
    updatedAt: '2026-04-01',
    updatedBy: 'Statutory Master',
  },
];

export function isPeriodGovernedByAct2025(
  fyOrTy: string | undefined,
  yearMode?: 'fy' | 'ty'
): boolean {
  const clean = String(fyOrTy || '').trim();
  if (!clean) return yearMode === 'ty';
  if (/^\s*TY/i.test(clean)) {
    const m = clean.match(/(\d{4})/);
    return m ? parseInt(m[1], 10) >= 2026 : true;
  }
  const m = clean.match(/(\d{4})/);
  if (m) {
    return parseInt(m[1], 10) >= 2026;
  }
  return yearMode === 'ty';
}

export interface StatutoryPeriodResolution {
  fyLabel: string;
  taxYearLabel: string;
  ayLabel: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  periodTag: string;
}

export function resolveStatutoryPeriodInfo(
  fyOrTy: string,
  yearMode: 'fy' | 'ty' = 'fy'
): StatutoryPeriodResolution {
  const act2025 = isPeriodGovernedByAct2025(fyOrTy || '2026-27', yearMode);
  const clean = fyOrTy && fyOrTy !== 'N/A' ? fyOrTy : '2026-27';
  return {
    fyLabel: clean,
    taxYearLabel: act2025 ? tyOf(clean) : 'N/A',
    ayLabel: act2025 ? 'N/A (Tax Year Regime)' : ayOf(clean),
    governingAct: act2025 ? 'ACT_2025' : 'ACT_1961',
    periodTag: act2025 ? `Tax Year ${clean} (IT Act, 2025)` : `FY ${clean} (IT Act, 1961)`,
  };
}

export function classifyFormCodeForPeriod(
  rawForm: string | undefined,
  fyOrTy: string,
  yearMode: 'fy' | 'ty' = 'fy'
): StatutoryTdsFormCode {
  const s = String(rawForm || '').toUpperCase().trim();
  const act2025 = isPeriodGovernedByAct2025(fyOrTy || '2026-27', yearMode);

  if (s.includes('141') || s.includes('26QB') || s.includes('26QC') || s.includes('26QD') || s.includes('26QE')) {
    return '141';
  }
  if (s.includes('142') || s.includes('VDA')) {
    return '142';
  }
  if (s.includes('27EQ') || s.includes('143')) {
    return act2025 ? '143' : '27EQ';
  }
  if (s.includes('27Q') || s.includes('144')) {
    return act2025 ? '144' : '27Q';
  }
  if (s.includes('24Q') || s.includes('138')) {
    return act2025 ? '138' : '24Q';
  }
  if (s.includes('26Q') || s.includes('140')) {
    return act2025 ? '140' : '26Q';
  }
  return act2025 ? '140' : '26Q';
}

export interface TransitionRuleCheckResult {
  governingAct: 'ACT_1961' | 'ACT_2025';
  statutoryEventDate: string;
  boundaryStatus: 'Clean FY <= 2025-26' | 'Clean TY >= 2026-27' | 'March-April 2026 Transition Flag';
  requiresProfessionalReview: boolean;
  reason: string;
}

/**
 * Implements Part 5B & Part 12 March–April 2026 transition earlier-of-credit-or-payment rule.
 */
export function detectMarchApril2026TransitionRule(params: {
  creditDate?: string;
  paymentDate?: string;
  fyOrTy?: string;
}): TransitionRuleCheckResult {
  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  const cDt = isoRegex.test(String(params.creditDate || '').trim()) ? String(params.creditDate).trim() : '';
  const pDt = isoRegex.test(String(params.paymentDate || '').trim()) ? String(params.paymentDate).trim() : '';

  const cutoff = '2026-04-01';
  const earliest = cDt && pDt ? (cDt <= pDt ? cDt : pDt) : cDt || pDt;

  if (cDt && pDt && ((cDt < cutoff && pDt >= cutoff) || (pDt < cutoff && cDt >= cutoff))) {
    const isAct1961 = earliest < cutoff;
    return {
      governingAct: isAct1961 ? 'ACT_1961' : 'ACT_2025',
      statutoryEventDate: earliest,
      boundaryStatus: 'March-April 2026 Transition Flag',
      requiresProfessionalReview: true,
      reason: `Credit (${cDt}) and Payment (${pDt}) straddle 01-Apr-2026 transition cutoff. Earlier-of-credit-or-payment date is ${earliest} -> ${
        isAct1961 ? 'IT Act 1961 (FY 2025-26)' : 'IT Act 2025 (TY 2026-27)'
      }; verify accrual/invoice booking & Form 26Q vs Form 140 mapping.`,
    };
  }

  if (earliest) {
    const isAct2025 = earliest >= cutoff;
    return {
      governingAct: isAct2025 ? 'ACT_2025' : 'ACT_1961',
      statutoryEventDate: earliest,
      boundaryStatus: isAct2025 ? 'Clean TY >= 2026-27' : 'Clean FY <= 2025-26',
      requiresProfessionalReview: false,
      reason: `Statutory event date ${earliest} falls cleanly in ${isAct2025 ? 'Tax Year 2026-27+' : 'FY 2025-26 or earlier'}.`,
    };
  }

  const fallback2025 = isPeriodGovernedByAct2025(params.fyOrTy || '2026-27', 'fy');
  return {
    governingAct: fallback2025 ? 'ACT_2025' : 'ACT_1961',
    statutoryEventDate: '',
    boundaryStatus: 'March-April 2026 Transition Flag',
    requiresProfessionalReview: true,
    reason: 'Missing both credit date and payment date — cannot confirm pre/post 01-Apr-2026 cutoff automatically.',
  };
}

export interface StatutoryFormDashboardCard {
  formCode: StatutoryTdsFormCode;
  schema: StatutoryFormSchemaVersion;
  periodTag: string;
  taxYear: string;
  fy: string;
  ay: string;
  quarterSummary: Array<{
    quarter: QuarterKey;
    originalCount: number;
    correctionCount: number;
    fvuCount: number;
    filingStatus: string;
    acknowledgementNo: string;
    challanCount: number;
    challanPaidCount: number;
    deducteeCount: number;
    taxAmount: number;
    interestAndFee: number;
    outstandingDefaultAmount: number;
    certificatesCount: number;
    reconStatus: 'Reconciled' | 'Variance' | 'Pending';
  }>;
  totals: {
    originalCount: number;
    correctionCount: number;
    fvuCount: number;
    deducteeCount: number;
    taxAmount: number;
    interestAndFee: number;
    outstandingDefaultAmount: number;
    certificatesCount: number;
    challanAmount: number;
    reconStatus: 'Reconciled' | 'Variance' | 'Pending';
  };
}

export function getEffectiveSchemas(state: AppState): StatutoryFormSchemaVersion[] {
  const custom = state.statutoryFormSchemas || [];
  if (custom.length === 0) return DEFAULT_STATUTORY_FORM_SCHEMAS;
  const byCode = new Map<string, StatutoryFormSchemaVersion>();
  for (const s of DEFAULT_STATUTORY_FORM_SCHEMAS) byCode.set(s.formCode, s);
  for (const s of custom) byCode.set(s.formCode, s);
  return Array.from(byCode.values());
}

export function buildStatutoryDashboardCards(
  state: AppState,
  filters: {
    fy: string;
    yearMode: 'fy' | 'ty';
    clientCode?: string;
    tanFilter?: string;
    panFilter?: string;
    quarterFilter?: QuarterKey | 'ALL';
    statusFilter?: string;
    formFilter?: string;
  }
): StatutoryFormDashboardCard[] {
  const schemas = getEffectiveSchemas(state);
  const period = resolveStatutoryPeriodInfo(filters.fy, filters.yearMode);
  const targetSchemas = schemas.filter((s) => {
    if (filters.formFilter && filters.formFilter !== 'ALL' && s.formCode !== filters.formFilter) {
      return false;
    }
    if (period.governingAct === 'ACT_2025') {
      return s.governingAct === 'ACT_2025';
    }
    return s.governingAct === 'ACT_1961';
  });

  const matchingDeductorCodes = new Set<string>();
  const tanUpper = String(filters.tanFilter || '').trim().toUpperCase();
  const panUpper = String(filters.panFilter || '').trim().toUpperCase();
  for (const d of state.deductors || []) {
    if (filters.clientCode && d.code !== filters.clientCode) continue;
    if (tanUpper && !(d.tan || '').toUpperCase().includes(tanUpper)) continue;
    if (panUpper && !(d.pan || '').toUpperCase().includes(panUpper)) continue;
    matchingDeductorCodes.add(d.code);
  }

  const matchesRecord = (code?: string, fy?: string): boolean => {
    if (fy && fy !== filters.fy) return false;
    if (filters.clientCode && code !== filters.clientCode) return false;
    if ((tanUpper || panUpper) && code && !matchingDeductorCodes.has(code)) return false;
    return true;
  };

  const quarters: QuarterKey[] =
    filters.quarterFilter && filters.quarterFilter !== 'ALL'
      ? [filters.quarterFilter]
      : ['Q1', 'Q2', 'Q3', 'Q4'];

  return targetSchemas.map((schema) => {
    const isTcs = schema.category === 'Quarterly TCS';
    const quarterSummary = quarters.map((q) => {
      const formFilings = (state.records || []).filter((r: FilingRecord) => {
        if (!matchesRecord(r.code, r.fy) || r.q !== q) return false;
        if (filters.statusFilter && filters.statusFilter !== 'ALL' && r.status !== filters.statusFilter) return false;
        const classified = classifyFormCodeForPeriod(r.form, r.fy, filters.yearMode);
        return classified === schema.formCode;
      });

      const formFvu = (state.fvuRecords || []).filter((f: FvuProcessingRecord) => {
        if (!matchesRecord(f.code || f.targetCode, f.fy)) return false;
        const fq = (f.targetQuarter || f.quarter) as QuarterKey;
        if (fq !== q) return false;
        const classified = classifyFormCodeForPeriod(f.form, f.fy, filters.yearMode);
        return classified === schema.formCode;
      });

      const formCerts = (state.tdsCertificates || []).filter((c: TdsCertificateRecord) => {
        if (!matchesRecord(c.code, c.fy)) return false;
        if (c.q !== q && c.q !== 'Annual') return false;
        if (c.linkedReturnForm) {
          return classifyFormCodeForPeriod(c.linkedReturnForm, c.fy, filters.yearMode) === schema.formCode;
        }
        return c.certType === schema.linkedCertificateForm;
      });

      const formChallans = (state.unifiedChallans || []).filter((ch) => {
        if (ch.challanType !== 'Challan 281') return false;
        if (!matchesRecord(ch.code, ch.fy)) return false;
        if (ch.quarter && ch.quarter !== q) return false;
        const isChallanTcs = (ch.paymentType || '').toUpperCase().includes('TCS') || (ch.minorHead || '') === '206C';
        return isTcs ? isChallanTcs : !isChallanTcs;
      });

      const justReports = (state.justificationReports || []).filter(
        (jr) => matchesRecord(jr.code, jr.fy) && jr.quarter === q && classifyFormCodeForPeriod(jr.formCode, jr.fy, filters.yearMode) === schema.formCode
      );

      const originalCount = formFilings.filter((r) => (r.x?.stmt || 'Regular') !== 'Correction').length;
      const correctionCount = formFilings.filter((r) => (r.x?.stmt || '') === 'Correction').length;
      const deducteeCount = Math.max(
        formFilings.reduce((s, r) => s + (Number(r.x?.cnt) || r.deductees?.length || 0), 0),
        formFvu.reduce((s, f) => s + (f.deducteeCount || f.parsedDeductees?.length || 0), 0)
      );
      const taxAmount = Math.max(
        formFilings.reduce((s, r) => s + (Number(r.x?.amt) || 0), 0),
        formFvu.reduce((s, f) => s + (f.totalTds || 0), 0)
      );
      const interestAndFee = formFilings.reduce(
        (s, r) => s + (Number(r.x?.fee) || Number(r.x?.challanInt) || 0) + (Number(r.x?.lateFee234e) || 0),
        0
      );
      const outstandingDefaultAmount = justReports.reduce((s, jr) => s + (jr.totalOutstandingAmount || 0), 0);
      const ackList = formFilings.map((r) => r.ack).filter(Boolean);
      const latestStatus = formFilings[0]?.status || (formFvu.length > 0 ? 'FVU Imported' : 'Not Started');

      const reconItems = (state.reconItems || []).filter((ri) => matchesRecord(ri.code, ri.fy) && ri.q === q);
      const hasReconDiff =
        outstandingDefaultAmount > 0 || reconItems.some((ri) => ri.status !== 'Matched');
      const reconStatus: 'Reconciled' | 'Variance' | 'Pending' =
        hasReconDiff
          ? 'Variance'
          : reconItems.length > 0 || (taxAmount > 0 && formChallans.some((c) => c.status === 'Paid – Verified'))
          ? 'Reconciled'
          : 'Pending';

      return {
        quarter: q,
        originalCount,
        correctionCount,
        fvuCount: formFvu.length,
        filingStatus: latestStatus,
        acknowledgementNo: ackList[0] || '—',
        challanCount: formChallans.length,
        challanPaidCount: formChallans.filter((c) => c.status === 'Paid – Verified').length,
        deducteeCount,
        taxAmount,
        interestAndFee,
        outstandingDefaultAmount,
        certificatesCount: formCerts.length,
        reconStatus,
      };
    });

    const special141 =
      schema.formCode === '141'
        ? (state.form141Schedules || []).filter((e: Form141SpecialScheduleEntry) =>
            matchesRecord(e.code, e.taxYear)
          )
        : [];
    const special142 =
      schema.formCode === '142'
        ? (state.form142VdaEntries || []).filter((e: Form142VdaStatementEntry) =>
            matchesRecord(e.code, e.taxYear)
          )
        : [];

    const totalTax =
      schema.formCode === '141'
        ? special141.reduce((s, e) => s + (e.tdsAmount || 0), 0)
        : schema.formCode === '142'
        ? special142.reduce((s, e) => s + (e.tdsAmount || 0), 0)
        : quarterSummary.reduce((s, q) => s + q.taxAmount, 0);

    const totalDeductees =
      schema.formCode === '141'
        ? special141.length
        : schema.formCode === '142'
        ? special142.length
        : quarterSummary.reduce((s, q) => s + q.deducteeCount, 0);

    const totalOrig =
      schema.formCode === '141'
        ? special141.filter((e) => e.status === 'Filed' || e.status === 'Certificate Issued (Form 132)').length
        : schema.formCode === '142'
        ? special142.filter((e) => e.filingStatus === 'Filed').length
        : quarterSummary.reduce((s, q) => s + q.originalCount, 0);

    const totalDefaults = quarterSummary.reduce((s, q) => s + q.outstandingDefaultAmount, 0);
    const anyVariance = quarterSummary.some((q) => q.reconStatus === 'Variance');
    const anyRecon = quarterSummary.some((q) => q.reconStatus === 'Reconciled');

    return {
      formCode: schema.formCode,
      schema,
      periodTag: period.periodTag,
      taxYear: period.taxYearLabel,
      fy: period.fyLabel,
      ay: period.ayLabel,
      quarterSummary,
      totals: {
        originalCount: totalOrig,
        correctionCount: quarterSummary.reduce((s, q) => s + q.correctionCount, 0),
        fvuCount: quarterSummary.reduce((s, q) => s + q.fvuCount, 0),
        deducteeCount: totalDeductees,
        taxAmount: totalTax,
        interestAndFee: quarterSummary.reduce((s, q) => s + q.interestAndFee, 0),
        outstandingDefaultAmount: totalDefaults,
        certificatesCount: quarterSummary.reduce((s, q) => s + q.certificatesCount, 0),
        challanAmount: 0,
        reconStatus: anyVariance ? 'Variance' : anyRecon ? 'Reconciled' : 'Pending',
      },
    };
  });
}

export function exportStatutoryDashboardExcel(
  cards: StatutoryFormDashboardCard[],
  meta: { clientName: string; panTan: string; period: string; preparedBy: string }
): void {
  const wb = XLSX.utils.book_new();
  const rows: Array<Record<string, string | number>> = [];
  for (const c of cards) {
    for (const q of c.quarterSummary) {
      rows.push({
        Client: meta.clientName,
        'PAN / TAN': meta.panTan,
        Period: meta.period,
        'Governing Act': c.schema.governingAct,
        Form: c.formCode,
        Category: c.schema.category,
        Quarter: q.quarter,
        'Original Returns': q.originalCount,
        'Correction Returns': q.correctionCount,
        'FVU Imported': q.fvuCount,
        'Filing Status': q.filingStatus,
        'Acknowledgement No': q.acknowledgementNo,
        'Challans Paid / Total': `${q.challanPaidCount} / ${q.challanCount}`,
        'Deductee / Collectee Count': q.deducteeCount,
        'Tax Amount (INR)': q.taxAmount,
        'Interest & Fee (INR)': q.interestAndFee,
        'Outstanding Defaults (INR)': q.outstandingDefaultAmount,
        Certificates: q.certificatesCount,
        'Reconciliation Status': q.reconStatus,
        'Generated On': todayISO(),
        'Prepared By': meta.preparedBy,
      });
    }
  }
  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0 ? rows : [{ Info: 'No statutory return records matched current filters' }]
  );
  XLSX.utils.book_append_sheet(wb, ws, 'TDS_TCS_Returns_Summary');
  XLSX.writeFile(wb, `TDS_TCS_Statutory_Centre_${todayISO()}.xlsx`);
}

export function exportStatutoryDashboardPdf(
  cards: StatutoryFormDashboardCard[],
  meta: { clientName: string; panTan: string; period: string; preparedBy: string }
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 22, 297, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text('TAXMASTER PRO · TDS & TCS STATUTORY RETURNS, CERTIFICATES & RECONCILIATION CENTRE', 10, 10);
  doc.setFontSize(8);
  doc.text(`Client: ${meta.clientName} | ${meta.panTan} | ${meta.period} | Prepared By: ${meta.preparedBy} | Date: ${todayISO()}`, 10, 17);

  let y = 30;
  doc.setTextColor(15, 23, 42);
  for (const c of cards) {
    if (y > 175) {
      doc.addPage();
      y = 18;
    }
    doc.setFontSize(9.5);
    doc.text(`${c.formCode} · ${c.schema.formName} (${c.schema.category}) · ${c.schema.governingAct}`, 10, y);
    y += 5;
    doc.setFontSize(7.5);
    for (const q of c.quarterSummary) {
      doc.text(
        `${q.quarter}: Orig ${q.originalCount} | Corr ${q.correctionCount} | FVU ${q.fvuCount} | Status ${q.filingStatus} | Ack ${q.acknowledgementNo} | Deductees ${q.deducteeCount} | Tax Rs.${Math.round(q.taxAmount).toLocaleString('en-IN')} | Defaults Rs.${Math.round(q.outstandingDefaultAmount).toLocaleString('en-IN')} | Certs ${q.certificatesCount} | Recon ${q.reconStatus}`,
        14,
        y
      );
      y += 4.8;
    }
    y += 3;
  }
  doc.save(`TDS_TCS_Statutory_Centre_${todayISO()}.pdf`);
}
