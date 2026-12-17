/**
 * TDS Compliance Manager - Utilities & Excel Integration
 */
import * as XLSX from 'xlsx';
import {
  AppState,
  Deductor,
  FilingRecord,
  FormDefinition,
  QuarterKey,
  ChallanRow,
  DeducteeRow,
  DocCategory,
  DocStatus,
  ReconStatus,
  NoticeType,
  NoticeStatus,
  StatutoryChecklistTask,
  StatutoryRuleVersion,
  UpdateSettingsPolicy,
  UpdateSuiteScope,
} from '../types';
import {
  defaultPayrollDepartments,
  defaultPayrollDesignations,
  defaultPayrollHolidays,
  defaultPayrollLeaveTypes,
  defaultPayrollPolicyConfig,
  getDefaultActionPermissions,
  getDefaultPayrollAllowedMenus,
  normalizeRoleCategory,
} from './payrollEnterpriseEngine';
import { getDefaultClientPermissions } from './clientRbac';
import {
  DEFAULT_DASHBOARD_TEMPLATES,
  createEmptySuiteAccess,
  createFullSuiteAccess,
  defaultGovernanceSecurityPolicy,
  migrateGovernanceState,
} from './accessGovernanceEngine';
import { INDIAN_BANK_DIRECTORY } from './indianBankDirectory';

export const LOCAL_STORAGE_KEY = 'tdsComplianceV3';

export const MON = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

export const pad = (n: number | string): string =>
  String(n).padStart(2, '0');

export const pad3 = (n: number | string): string =>
  String(n).padStart(3, '0');

// Financial Years list (2021-22 through 2030-31)
export const FYS: string[] = [];
for (let y = 2021; y <= 2030; y++) {
  FYS.push(`${y}-${pad((y + 1) % 100)}`);
}

// Tax Years list (2026-27 through 2035-36)
export const TYS: string[] = [];
for (let y = 2026; y <= 2035; y++) {
  TYS.push(`${y}-${pad((y + 1) % 100)}`);
}
TYS.push('N/A');

export const ayOf = (fy: string): string => {
  const y = parseInt(fy, 10);
  return isNaN(y) ? '' : `${y + 1}-${pad((y + 2) % 100)}`;
};

export const tyOf = (fy: string): string => {
  const y = parseInt(fy, 10);
  return y >= 2026 ? fy : 'N/A';
};

export const fyFromTy = (ty: string): string => {
  if (!ty || ty === 'N/A') return '2026-27';
  return ty;
};

export const iso = (y: number, m: number, d: number): string =>
  new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

export const todayISO = (): string => {
  const t = new Date();
  return iso(t.getFullYear(), t.getMonth() + 1, t.getDate());
};

export const fmtD = (s: string | undefined): string => {
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? `${m[3]}-${MON[+m[2] - 1]}-${m[1]}` : s;
};

export const diff = (a: string, b: string): number =>
  Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

export const money = (v: string | number | undefined | null): string => {
  if (v === '' || v == null) return '';
  const n = Number(String(v).replace(/,/g, ''));
  return isNaN(n) ? String(v) : `₹ ${n.toLocaleString('en-IN')}`;
};

let _uidSeq = 0;
export const uid = (): string => {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  }
  _uidSeq = (_uidSeq + 1) % 1679616;
  return `${Date.now().toString(36)}${_uidSeq.toString(36).padStart(4, '0')}${Math.random().toString(36).slice(2, 6)}`;
};

export const okTan = (t: string | undefined): boolean =>
  /^[A-Za-z]{4}\d{5}[A-Za-z]$/.test(t || '');

export const okPan = (t: string | undefined): boolean =>
  /^[A-Za-z]{5}\d{4}[A-Za-z]$/.test(t || '');

export const okGstin = (g: string | undefined): boolean =>
  /^\d{2}[A-Za-z]{5}\d{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]$/.test(g || '');

export const ENTITY_TYPES: string[] = [
  'Private Limited Company',
  'Public Limited Company',
  'LLP (Limited Liability Partnership)',
  'Partnership Firm',
  'Proprietorship / Individual',
  'HUF',
  'Trust / Society / Section 8',
  'AOP / BOI',
  'Government / Local Authority',
];

export const DOC_CATEGORIES: DocCategory[] = [
  'Challan 281 Counterfoil',
  'Form 27A Signed Receipt',
  'FVU & Conso File',
  'Form 16 / 16A Batch',
  'Form 26AS / AIS Extract',
  'Form 15CA / 15CB',
  'Lower Deduction Cert (197)',
  'MSME 43B(h) Declaration',
  'Form 3CD Working Paper',
  'Justification Report',
  'Other Supporting Doc',
];

export const DOC_STATUSES: DocStatus[] = [
  'Verified',
  'Pending Review',
  'Issued / Filed',
  'Required',
];

export const RECON_STATUSES: ReconStatus[] = [
  'Matched',
  'Missing in 26AS',
  'Amount Difference',
  'Section Mismatch',
  'Timing Diff (Rule 37BA)',
  'Higher Rate (206AA/206AB)',
  'Missing in Books',
];

export const NOTICE_TYPES: NoticeType[] = [
  'Sec 200A Intimation (CPC-TDS)',
  'Sec 201(1)/(1A) Short Deduction',
  'Sec 234E Late Filing Fee',
  'Sec 271H Penalty Notice',
  'Justification Report Demand',
  'Sec 139(9) Defective Return',
  'Sec 143(1) Intimation',
  'Other Statutory Notice',
];

export const NOTICE_STATUSES: NoticeStatus[] = [
  'Open',
  'Reply Drafted',
  'Submitted',
  'Resolved',
];

export const QK: QuarterKey[] = ['Q1', 'Q2', 'Q3', 'Q4'];

export const curFY = (): string => {
  const t = new Date();
  const y = t.getMonth() >= 3 ? t.getFullYear() : t.getFullYear() - 1;
  return `${y}-${pad((y + 1) % 100)}`;
};

export const curQ = (): QuarterKey => {
  const m = new Date().getMonth() + 1;
  return m >= 4 && m <= 6 ? 'Q1' : m >= 7 && m <= 9 ? 'Q2' : m >= 10 ? 'Q3' : 'Q4';
};

export function qInfo(q: QuarterKey, fy0: number) {
  const i = QK.indexOf(q);
  const startM = [4, 7, 10, 1][i];
  const y0 = i === 3 ? fy0 + 1 : fy0;
  const last = startM + 2;
  return {
    name: ['Q1 (Apr–Jun)', 'Q2 (Jul–Sep)', 'Q3 (Oct–Dec)', 'Q4 (Jan–Mar)'][i],
    span: `${MON[startM - 1]}–${MON[last - 1]} ${y0}`,
    short: ['Apr–Jun', 'Jul–Sep', 'Oct–Dec', 'Jan–Mar'][i],
    yEnd: y0,
  };
}

/* Forms definition */
export const FORMS: FormDefinition[] = [
  { f: '138 (24Q)', d: 'Salary TDS statement' },
  { f: '140 (26Q)', d: 'Non-salary TDS – residents' },
  { f: '144 (27Q)', d: 'TDS on payments to non-residents' },
  { f: '143 (27EQ)', d: 'TCS statement', tcs: true },
];

export const normalizeTdsFormName = (rawForm: string | undefined): string => {
  const s = String(rawForm || '').toUpperCase().trim();
  if (!s) return '140 (26Q)';
  if (s.includes('24Q') || s === '138') return '138 (24Q)';
  if (s.includes('27EQ') || s === '143') return '143 (27EQ)';
  if (s.includes('27Q') || s === '144') return '144 (27Q)';
  if (s.includes('26Q') || s === '140') return '140 (26Q)';
  return '140 (26Q)';
};

export const formOf = (f: string): FormDefinition =>
  FORMS.find((x) => x.f === f || x.f.includes(f)) || FORMS[0];

export const formIdx = (f: string): number =>
  Math.max(0, FORMS.findIndex((x) => x.f === f || x.f.includes(f)));

/**
 * Statutory Due Dates per ICAI & Income-tax Rules:
 * - TDS (Forms 24Q, 26Q, 27Q under Rule 31A):
 *   Q1 (Apr-Jun): 31st July
 *   Q2 (Jul-Sep): 31st October
 *   Q3 (Oct-Dec): 31st January
 *   Q4 (Jan-Mar): 31st May of the Assessment Year
 *
 * - TCS (Form 27EQ under Rule 31AA):
 *   Q1 (Apr-Jun): 15th July
 *   Q2 (Jul-Sep): 15th October
 *   Q3 (Oct-Dec): 15th January
 *   Q4 (Jan-Mar): 15th May of the Assessment Year
 */
export const tdsDue = (q: QuarterKey, fy0: number, form?: string): string => {
  const isTcs = form ? formOf(form).tcs === true : false;

  if (isTcs) {
    const tcsMap: Record<QuarterKey, string> = {
      Q1: iso(fy0, 7, 15),
      Q2: iso(fy0, 10, 15),
      Q3: iso(fy0 + 1, 1, 15),
      Q4: iso(fy0 + 1, 5, 15),
    };
    return tcsMap[q] || '';
  }

  const tdsMap: Record<QuarterKey, string> = {
    Q1: iso(fy0, 7, 31),
    Q2: iso(fy0, 10, 31),
    Q3: iso(fy0 + 1, 1, 31),
    Q4: iso(fy0 + 1, 5, 31),
  };
  return tdsMap[q] || '';
};

export const STATUSES = [
  'Not Started',
  'In Preparation',
  'Prepared',
  'Pending',
  'Filed',
  'Rejected',
  'Not Applicable',
] as const;

export const isOpen = (r: FilingRecord): boolean =>
  r.status !== 'Filed' && r.status !== 'Not Applicable';

export const isOverdue = (r: FilingRecord): boolean =>
  isOpen(r) && !!r.due && r.due < todayISO();

export const XF_FIELDS: [string, string, 'txt' | 'sel' | 'money', string[]?][] = [
  ['stmt', 'Statement type', 'sel', ['Regular', 'Correction', 'Revised']],
  ['token', 'Token / provisional receipt no.', 'txt'],
  ['cnt', 'No. of deductees / challans', 'txt'],
  ['amt', 'Tax amount', 'money'],
  ['dep', 'Total tax deposited (₹)', 'money'],
  ['fee', 'Late fee u/s 234E / interest (₹)', 'money'],
  ['secCode', 'Statutory Section Code', 'txt'],
  ['secRate', 'Applicable Section Rate (%)', 'txt'],
  ['bsrCode', 'Primary BSR Code (7 digits)', 'txt'],
  ['challanNo', 'Challan Serial No.', 'txt'],
  ['challanDelay', 'Challan Delay (Months)', 'txt'],
  ['challanInt', 'Challan Interest u/s 201(1A) (₹)', 'money'],
  ['filingDelay', 'Return Delay (Days)', 'txt'],
  ['lateFee234e', 'Late Filing Fee u/s 234E (₹)', 'money'],
];

export const xLabel = (k: string, l: string, fm: FormDefinition): string => {
  if (k === 'amt') {
    return fm.tcs ? 'Total tax collected (₹)' : 'Total tax deducted (₹)';
  }
  return l;
};

export type TaxActRegime = 'ACT_1961' | 'ACT_2025';

export interface MasterSectionEntry {
  id: string;
  formKey: '24Q' | '26Q' | '27Q' | '27EQ';
  paymentNature: string;
  // 1961 Act provisions (Old Section)
  oldCode: string;
  oldName: string;
  oldDescription: string;
  oldChapter: string;
  oldEffectiveUntil: string;
  // 2025 Act provisions (New Section)
  newCode: string;
  newName: string;
  newDescription: string;
  newChapter: string;
  newEffectiveFrom: string;
  // Shared statutory attributes
  rates: string[];
  defaultRate: string;
  threshold: string;
  cbdtNotification: string;
  notes: string;
  // Advanced statutory metadata
  deducteeCategoryRates?: string;
  lowerDeductionEligible?: boolean;
  sec206aaRate?: string;
  surchargeCessNotes?: string;
  formRequirement?: string;
  latestAmendment?: string;
}

export interface TdsSectionDef {
  code: string;
  name: string;
  formKey: string; // '24Q' | '26Q' | '27Q' | '27EQ'
  rates: string[];
  defaultRate: string;
  threshold: string;
  description: string;
  act: TaxActRegime;
  actName: string;
  correspondingCode: string;
  correspondingActName: string;
  chapter: string;
  cbdtNotification: string;
  effectivePeriod: string;
  deducteeCategoryRates?: string;
  lowerDeductionEligible?: boolean;
  sec206aaRate?: string;
  surchargeCessNotes?: string;
  formRequirement?: string;
  latestAmendment?: string;
}

/**
 * Centralised Section Code Database:
 * Comprehensive coverage across Forms 24Q, 26Q, 27Q & 27EQ
 * mapping Income-tax Act, 1961 (FY up to 2025-26) to Income-tax Act, 2025 (TY 2026-27 onwards)
 * including Finance Act 2024, Finance Act 2025 & Finance Act 2026 amendments.
 */
export const MASTER_SECTION_DATABASE: MasterSectionEntry[] = [
  // ---------------- FORM 24Q (Salary TDS) ----------------
  {
    id: 'sec_salary_192',
    formKey: '24Q',
    paymentNature: 'Salaries & Remuneration',
    oldCode: '192',
    oldName: 'Salary payments',
    oldDescription: 'TDS on salaries payable under section 192 calculated on estimated annual income after Chapter VI-A / 115BAC regime deductions.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '392',
    newName: 'Salary payments & Perquisites',
    newDescription: 'TDS on salaries under Income-tax Act, 2025 based on simplified default new tax regime slabs or opted old regime.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['Average Slab Rate', 'New Regime 115BAC', 'Old Regime'],
    defaultRate: 'Average Slab Rate',
    threshold: 'Basic Exemption (₹4L New Regime / ₹2.5L Old)',
    cbdtNotification: 'Finance Act 2025 & Sec 392 Guidelines',
    notes: 'Employer must consider TCS/TDS credits declared in Form 12BAA from FY 2024-25 onwards.',
    deducteeCategoryRates: 'Resident / Non-Resident Employees: Average Slab Rate + Health & Education Cess 4% + Surcharge if >₹50L',
    lowerDeductionEligible: true,
    sec206aaRate: '20% or Average Slab Rate (whichever is higher)',
    surchargeCessNotes: 'Surcharge (10%–25% New / 37% Old) + 4% HEC mandatory on Salary TDS',
    formRequirement: 'Form 24Q (Q1–Q4 + Annexure II in Q4) · Form 16 Part A & B · Form 12BB/12BAA',
    latestAmendment: 'Finance Act 2025: 115BAC rebate threshold raised (tax-free up to ₹12L income + ₹75K Std Deduction).',
  },
  {
    id: 'sec_epf_192a',
    formKey: '24Q',
    paymentNature: 'Premature EPF Withdrawal',
    oldCode: '192A',
    oldName: 'Premature withdrawal of EPF',
    oldDescription: 'Accumulated balance due to an employee from recognized provident fund scheme before 5 years of continuous service.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '392A',
    newName: 'Premature withdrawal of EPF',
    newDescription: 'Withholding on premature EPF corpus payout before 5 years of continuous service under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹50,000',
    cbdtNotification: 'Finance Act 2023 Amendment (No MMR, uniform 20% No-PAN)',
    notes: 'No TDS if employee renders 5+ yrs continuous service or balance transferred to another RPF.',
    deducteeCategoryRates: 'Individual Employees: 10% (with valid PAN); 20% u/s 206AA if PAN missing',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    surchargeCessNotes: 'No Surcharge / No Cess for Residents',
    formRequirement: 'Form 24Q / 26Q · Form 15G/15H declaration accepted',
    latestAmendment: 'Finance Act 2023 reduced No-PAN penal rate on EPF withdrawal from MMR (30%+) to 20%.',
  },

  // ---------------- FORM 26Q (Non-Salary Resident) ----------------
  {
    id: 'sec_interest_sec_193',
    formKey: '26Q',
    paymentNature: 'Interest on Securities',
    oldCode: '193',
    oldName: 'Interest on Securities',
    oldDescription: 'Interest payable on any securities (Government bonds, listed/unlisted debentures, 8%/7.75% Savings Bonds).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '393',
    newName: 'Interest on Securities',
    newDescription: 'Withholding on interest income from securities under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹10,000 (Finance Act 2025 uniform threshold)',
    cbdtNotification: 'Finance Act 2025 & CBDT Notification 2025/08',
    notes: 'Exemption on listed demat debentures withdrawn from 01-04-2023; uniform ₹10,000 threshold w.e.f. 01-04-2025.',
    deducteeCategoryRates: 'All Resident Entities: 10% flat',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Resident deductees',
    formRequirement: 'Form 26Q · Form 16A · Form 15G/15H / Form 13',
    latestAmendment: 'Finance Act 2025: Uniform threshold raised from ₹5,000 / ₹0 to ₹10,000 across securities w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_dividends_194',
    formKey: '26Q',
    paymentNature: 'Dividends (Sec 2(22) incl. Buyback Deemed Dividend)',
    oldCode: '194',
    oldName: 'Dividends',
    oldDescription: 'Dividend distributed or paid by an Indian domestic company to resident shareholders (including deemed dividend on buyback u/s 2(22)(f)).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394',
    newName: 'Dividends',
    newDescription: 'TDS on corporate dividend payouts and buyback deemed dividends under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹10,000 (w.e.f. 01-04-2025; earlier ₹5,000)',
    cbdtNotification: 'Finance (No. 2) Act 2024 (Sec 2(22)(f)) & Finance Act 2025',
    notes: 'Includes share buyback consideration taxable as dividend from 01-10-2024; threshold enhanced to ₹10,000 w.e.f. 01-04-2025.',
    deducteeCategoryRates: 'All Resident Shareholders (Ind/HUF/Co): 10%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Resident deductees',
    formRequirement: 'Form 26Q · Form 16A · Form 15G/15H',
    latestAmendment: 'Finance Act 2025 doubled annual dividend TDS threshold from ₹5,000 to ₹10,000 w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_interest_other_194a',
    formKey: '26Q',
    paymentNature: 'Interest other than Securities (FD / RD / Loans)',
    oldCode: '194A',
    oldName: 'Interest other than securities (Bank/Loans)',
    oldDescription: 'Interest from bank fixed/recurring deposits, co-op banks, post office schemes, NBFCs, trade advances, or inter-corporate loans.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394A',
    newName: 'Interest other than securities (Bank/Loans)',
    newDescription: 'Withholding on non-security interest under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹1,00,000 (Sr. Citizen Banks) / ₹50,000 (Banks) / ₹10,000 (Others)',
    cbdtNotification: 'Finance Act 2025 Sec 194A Threshold Revision',
    notes: 'Thresholds significantly enhanced w.e.f. 01-04-2025: ₹1,00,000 for Senior Citizens (banks/PO), ₹50,000 for general bank deposits, ₹10,000 for other payers.',
    deducteeCategoryRates: 'Resident Individuals / Companies / Firms: 10%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A · Form 15G/15H',
    latestAmendment: 'Finance Act 2025 raised Sr Citizen limit ₹50K→₹1L, Banks ₹40K→₹50K, Others ₹5K→₹10K w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_lottery_194b',
    formKey: '26Q',
    paymentNature: 'Winnings from Lottery, Crossword Puzzle or Card Games',
    oldCode: '194B',
    oldName: 'Winnings from Lottery / Crossword / Card Games',
    oldDescription: 'Winnings from any lottery, crossword puzzle, card game and other game of any sort (excluding online games u/s 194BA).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394B',
    newName: 'Winnings from Lottery / Crossword / Card Games',
    newDescription: 'TDS on lottery & game winnings under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['30%'],
    defaultRate: '30%',
    threshold: '₹10,000 per single transaction (w.e.f. 01-04-2025)',
    cbdtNotification: 'Finance Act 2025 Per-Transaction Threshold Amendment',
    notes: 'Where winnings are wholly or partly in kind, payer must ensure tax is paid before releasing prize.',
    deducteeCategoryRates: 'All Persons: 30% flat',
    lowerDeductionEligible: false,
    sec206aaRate: '30%',
    surchargeCessNotes: 'None for Residents; SC + 4% HEC if Non-Resident',
    formRequirement: 'Form 26Q (Resident) / Form 27Q (NR) · Form 16A',
    latestAmendment: 'Finance Act 2025 changed ₹10,000 aggregate threshold to per single transaction limit w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_online_games_194ba',
    formKey: '26Q',
    paymentNature: 'Winnings from Online Games',
    oldCode: '194BA',
    oldName: 'Winnings from Online Games',
    oldDescription: 'Net winnings comprised in user account of an online gaming intermediary at withdrawal or financial year-end.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394BA',
    newName: 'Winnings from Online Games',
    newDescription: 'TDS on net winnings in online games under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['30%'],
    defaultRate: '30%',
    threshold: 'No threshold (Above ₹100 net withdrawal per CBDT Rule 133)',
    cbdtNotification: 'CBDT Circular 05/2023 & Rule 133 Guidelines',
    notes: 'Computed strictly on Net Winnings = (Withdrawals + Closing Bal) - (Non-taxable Deposits + Opening Bal).',
    deducteeCategoryRates: 'All Users: 30% on Net Winnings',
    lowerDeductionEligible: false,
    sec206aaRate: '30%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q / 27Q · Form 16A',
    latestAmendment: 'Rule 133 computation on net winnings at time of withdrawal or 31st March.',
  },
  {
    id: 'sec_horse_race_194bb',
    formKey: '26Q',
    paymentNature: 'Winnings from Horse Races',
    oldCode: '194BB',
    oldName: 'Winnings from Horse Race',
    oldDescription: 'Income by way of winnings from any horse race paid by a licensed bookmaker or race club.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394BB',
    newName: 'Winnings from Horse Race',
    newDescription: 'TDS on horse race winnings under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['30%'],
    defaultRate: '30%',
    threshold: '₹10,000 per single transaction (w.e.f. 01-04-2025)',
    cbdtNotification: 'Finance Act 2025 Sec 194BB Per-Transaction Amendment',
    notes: 'Applies per individual winning ticket/transaction from FY 2025-26.',
    deducteeCategoryRates: 'All Persons: 30% flat',
    lowerDeductionEligible: false,
    sec206aaRate: '30%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Finance Act 2025 switched from annual aggregate to per single transaction ₹10,000 limit.',
  },
  {
    id: 'sec_contractors_194c',
    formKey: '26Q',
    paymentNature: 'Payments to Contractors & Sub-contractors',
    oldCode: '194C',
    oldName: 'Payments to Contractors / Sub-contractors',
    oldDescription: 'Carrying out any work (advertising, broadcasting, catering, transport of goods/passengers, job-work, labour contracts).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394C',
    newName: 'Payments to Contractors / Sub-contractors',
    newDescription: 'Contractual withholding under Income-tax Act, 2025 (excluding personal purposes & 194J services).',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['1% (Ind/HUF)', '2% (Company/Firm/LLP)', '0% (Transporter <10 vehicles + PAN)', '20% (No PAN)'],
    defaultRate: '2% (Company/Firm/LLP)',
    threshold: 'Single ₹30,000 / Aggregate ₹1,00,000 per FY',
    cbdtNotification: 'Finance (No. 2) Act 2024 Explanation on 194C vs 194J',
    notes: '0% exemption u/s 194C(6) for goods transport contractor owning ≤10 carriages on furnishing valid PAN declaration.',
    deducteeCategoryRates: 'Ind/HUF: 1% | Company/Firm/LLP/Others: 2% | Small Transporter (≤10 trucks + PAN): 0%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A · Transporter PAN Declaration for Reason T',
    latestAmendment: 'Finance (No. 2) Act 2024 clarified work excludes fees for technical/professional services covered u/s 194J.',
  },
  {
    id: 'sec_insurance_comm_194d',
    formKey: '26Q',
    paymentNature: 'Insurance Commission',
    oldCode: '194D',
    oldName: 'Insurance Commission',
    oldDescription: 'Remuneration or reward by way of commission or otherwise for soliciting or procuring insurance business.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394D',
    newName: 'Insurance Commission',
    newDescription: 'TDS on insurance agency commissions under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2% (Ind/HUF w.e.f. 01-04-2025)', '5% (Prior to 01-04-2025 / Domestic Co 10%)', '20% (No PAN)'],
    defaultRate: '2%',
    threshold: '₹20,000 (w.e.f. 01-04-2025; earlier ₹15,000)',
    cbdtNotification: 'Finance Act 2025 Sec 194D Rate & Threshold Revision',
    notes: 'Individual/HUF rate reduced from 5% to 2% and threshold raised from ₹15,000 to ₹20,000 w.e.f. 01-04-2025.',
    deducteeCategoryRates: 'Ind/HUF: 2% (from FY 2025-26) | Domestic Company: 10%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A · Form 15G/15H',
    latestAmendment: 'Finance Act 2025 lowered rate 5%→2% and raised threshold ₹15,000→₹20,000 w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_lic_maturity_194da',
    formKey: '26Q',
    paymentNature: 'Maturity of Life Insurance Policy',
    oldCode: '194DA',
    oldName: 'Maturity of Life Insurance Policy',
    oldDescription: 'Sum under life insurance policy (including bonus) not exempt under section 10(10D).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394DA',
    newName: 'Maturity of Life Insurance Policy',
    newDescription: 'Withholding on taxable payout under life insurance policies under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2% on net income (w.e.f. 01-10-2024)', '5% (Prior to 01-10-2024)', '20% (No PAN)'],
    defaultRate: '2%',
    threshold: '₹1,00,000 aggregate per FY',
    cbdtNotification: 'Finance (No. 2) Act 2024 Sec 194DA Rate Reduction',
    notes: 'Rate reduced from 5% to 2% w.e.f. 01-10-2024; deducted only on income component (payout minus total premiums paid).',
    deducteeCategoryRates: 'Resident Policyholders: 2% on Net Income component',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Finance (No. 2) Act 2024 cut TDS rate from 5% to 2% w.e.f. 01-10-2024.',
  },
  {
    id: 'sec_nss_194ee',
    formKey: '26Q',
    paymentNature: 'Payments out of National Savings Scheme (NSS)',
    oldCode: '194EE',
    oldName: 'National Savings Scheme Deposits',
    oldDescription: 'Payments in respect of deposits under National Savings Scheme (note: Sec 80CCA withdrawals exempted by CBDT/Finance Act 2025 for individuals).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394EE',
    newName: 'National Savings Scheme Deposits',
    newDescription: 'Withholding on taxable NSS withdrawals under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹2,500 per FY',
    cbdtNotification: 'Finance Act 2025 Sec 80CCA Amendment',
    notes: 'No deduction when paid to legal heirs on death of assessee.',
    deducteeCategoryRates: 'Resident Individuals: 10%',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 15G/15H',
    latestAmendment: 'Finance Act 2025 exempted post-29-Aug-2024 NSS withdrawals by individuals u/s 80CCA.',
  },
  {
    id: 'sec_lottery_comm_194g',
    formKey: '26Q',
    paymentNature: 'Commission on Sale of Lottery Tickets',
    oldCode: '194G',
    oldName: 'Commission on Lottery Tickets',
    oldDescription: 'Commission, remuneration or prize paid to any person stocking, distributing, purchasing or selling lottery tickets.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394G',
    newName: 'Commission on Lottery Tickets',
    newDescription: 'TDS on lottery ticket distribution commission under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2% (w.e.f. 01-10-2024)', '5% (Prior)', '20% (No PAN)'],
    defaultRate: '2%',
    threshold: '₹20,000 (w.e.f. 01-04-2025; earlier ₹15,000)',
    cbdtNotification: 'Finance (No. 2) Act 2024 & Finance Act 2025',
    notes: 'Rate slashed from 5% to 2% w.e.f. 01-10-2024; threshold raised to ₹20,000 w.e.f. 01-04-2025.',
    deducteeCategoryRates: 'All Resident Agents: 2%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Rate cut 5%→2% (01-10-2024) & threshold raised ₹15,000→₹20,000 (01-04-2025).',
  },
  {
    id: 'sec_brokerage_194h',
    formKey: '26Q',
    paymentNature: 'Commission or Brokerage',
    oldCode: '194H',
    oldName: 'Commission or Brokerage',
    oldDescription: 'Services rendered in course of buying/selling goods, agency commissions, dealer incentives (non-securities).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394H',
    newName: 'Commission or Brokerage',
    newDescription: 'Withholding on commercial brokerage & sales agency commissions under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2% (w.e.f. 01-10-2024)', '5% (Prior to 01-10-2024)', '20% (No PAN)'],
    defaultRate: '2%',
    threshold: '₹20,000 (w.e.f. 01-04-2025; earlier ₹15,000)',
    cbdtNotification: 'Finance (No. 2) Act 2024 & Finance Act 2025',
    notes: 'Excludes underwriting commission and insurance commission.',
    deducteeCategoryRates: 'All Resident Agents/Brokers: 2%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Rate cut 5%→2% w.e.f. 01-10-2024; annual threshold raised ₹15,000→₹20,000 w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_rent_plant_194ia',
    formKey: '26Q',
    paymentNature: 'Rent – Plant, Machinery & Equipment',
    oldCode: '194I(a)',
    oldName: 'Rent – Plant & Machinery',
    oldDescription: 'Rent for use of any machinery, plant, or commercial equipment.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394I(a)',
    newName: 'Rent – Plant & Machinery',
    newDescription: 'Withholding on plant and commercial equipment leasing under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2%', '20% (No PAN)'],
    defaultRate: '2%',
    threshold: '₹50,000 per month (w.e.f. 01-04-2025; earlier ₹2,40,000 p.a.)',
    cbdtNotification: 'Finance Act 2025 Monthly Rent Threshold Amendment',
    notes: 'Finance Act 2025 replaced ₹2,40,000 annual limit with ₹50,000 per month/part of month.',
    deducteeCategoryRates: 'All Residents: 2%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A · GST component excluded if shown separately',
    latestAmendment: 'Finance Act 2025 changed ₹2.4L p.a. threshold to ₹50,000 per month w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_rent_immov_194ib',
    formKey: '26Q',
    paymentNature: 'Rent – Land, Building, Furniture or Fittings',
    oldCode: '194I(b)',
    oldName: 'Rent – Land, Building or Furniture',
    oldDescription: 'Rent for land, building, factory shed, warehouse, or furniture/fittings.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394I(b)',
    newName: 'Rent – Land, Building or Furniture',
    newDescription: 'TDS on real estate and premises tenancy under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹50,000 per month (w.e.f. 01-04-2025; earlier ₹2,40,000 p.a.)',
    cbdtNotification: 'Finance Act 2025 Monthly Rent Threshold Amendment',
    notes: 'Applies to commercial, office, and industrial premises leases excluding GST on rent.',
    deducteeCategoryRates: 'All Residents: 10%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Finance Act 2025 changed ₹2.4L p.a. threshold to ₹50,000 per month w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_transfer_property_194ia',
    formKey: '26Q',
    paymentNature: 'Transfer of Immovable Property (Challan-cum-Statement 26QB)',
    oldCode: '194IA',
    oldName: 'Transfer of Immovable Property',
    oldDescription: 'Consideration for transfer of immovable property other than agricultural land (resident seller).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394IA',
    newName: 'Transfer of Immovable Property',
    newDescription: 'TDS on sale consideration / stamp duty value of real estate under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['1%', '20% (No PAN)'],
    defaultRate: '1%',
    threshold: '₹50,00,000 aggregate across all buyers/sellers',
    cbdtNotification: 'Finance (No. 2) Act 2024 Aggregate Buyer/Seller Clarification',
    notes: 'Finance (No. 2) Act 2024 clarified ₹50L threshold applies to aggregate consideration across co-owners.',
    deducteeCategoryRates: 'Resident Seller: 1% (Non-resident seller falls u/s 195 / 27Q)',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26QB / Form 16B (TAN not required)',
    latestAmendment: 'Finance (No. 2) Act 2024: ₹50L limit measured across all joint transferees & transferors.',
  },
  {
    id: 'sec_rent_ind_194ib',
    formKey: '26Q',
    paymentNature: 'Rent by Individuals/HUF not subject to Tax Audit (26QC)',
    oldCode: '194IB',
    oldName: 'Rent by Individuals/HUF (not in audit)',
    oldDescription: 'Rent payments exceeding ₹50,000/month by individuals/HUF not covered under section 194I.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394IB',
    newName: 'Rent by Individuals/HUF (not in audit)',
    newDescription: 'Monthly tenancy withholding by non-audit individuals under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2% (w.e.f. 01-10-2024)', '5% (Prior)', '20% (No PAN, capped at last month rent)'],
    defaultRate: '2%',
    threshold: '₹50,000 per month or part of a month',
    cbdtNotification: 'Finance (No. 2) Act 2024 Sec 194IB Rate Reduction',
    notes: 'Deducted once a year in March or last month of tenancy; TAN not required (Form 26QC).',
    deducteeCategoryRates: 'Resident Landlords: 2% (reduced from 5% w.e.f. 01-10-2024)',
    lowerDeductionEligible: false,
    sec206aaRate: '20% (capped at last month rent)',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26QC / Form 16C (within 30 days of month-end)',
    latestAmendment: 'Finance (No. 2) Act 2024 reduced TDS rate from 5% to 2% w.e.f. 01-10-2024.',
  },
  {
    id: 'sec_jda_194ic',
    formKey: '26Q',
    paymentNature: 'Joint Development Agreement (Specified Monetary Consideration)',
    oldCode: '194IC',
    oldName: 'Joint Development Agreement',
    oldDescription: 'Monetary consideration under specified JDA agreement u/s 45(5A) paid to resident landowner.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394IC',
    newName: 'Joint Development Agreement',
    newDescription: 'TDS on monetary payouts under joint development agreements under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: 'No threshold',
    cbdtNotification: 'CBDT Notification 2025/30',
    notes: 'Deduction on monetary consideration (non-kind) paid to individual/HUF landowner.',
    deducteeCategoryRates: 'Ind/HUF Landowner: 10%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
  },
  {
    id: 'sec_tech_services_194ja',
    formKey: '26Q',
    paymentNature: 'Fees for Technical Services (FTS) & Call Centres',
    oldCode: '194J(a)',
    oldName: 'Technical Services / Call Centres / Film Royalty',
    oldDescription: 'Fees for technical services (not being professional services), call centre businesses, or cinematographic film royalty.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394J(a)',
    newName: 'Technical Services / Call Centres / Film Royalty',
    newDescription: 'Concessional 2% withholding on technical, IT, SaaS implementation & call-centre services under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2%', '20% (No PAN)'],
    defaultRate: '2%',
    threshold: '₹50,000 (w.e.f. 01-04-2025; earlier ₹30,000)',
    cbdtNotification: 'Finance Act 2025 Sec 194J Threshold Enhancement',
    notes: 'Separated from 10% professional fees to reduce litigation on IT & engineering services.',
    deducteeCategoryRates: 'All Residents: 2%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Finance Act 2025 raised annual threshold from ₹30,000 to ₹50,000 w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_prof_services_194jb',
    formKey: '26Q',
    paymentNature: 'Professional Services, Non-Film Royalty & Director Sitting Fees',
    oldCode: '194J(b)',
    oldName: 'Professional Services / Royalty / Director Fees',
    oldDescription: 'Legal, medical, engineering, architectural, CA/CS/CMA consultancy, non-compete fees, royalty, or director sitting fees.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394J(b)',
    newName: 'Professional Services / Royalty / Director Fees',
    newDescription: 'Professional fees, royalty and corporate director sitting fees under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹50,000 (w.e.f. 01-04-2025; Nil limit for Director Fees)',
    cbdtNotification: 'Finance Act 2025 Sec 194J Threshold Enhancement',
    notes: 'Director sitting fees / remuneration not covered u/s 192 attract 10% from Rupee 1 (no threshold).',
    deducteeCategoryRates: 'All Residents: 10% (separate ₹50K limits per sub-category)',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Finance Act 2025 raised ₹30,000 threshold to ₹50,000 w.e.f. 01-04-2025 (Nil threshold for Directors).',
  },
  {
    id: 'sec_mf_units_194k',
    formKey: '26Q',
    paymentNature: 'Income in respect of Mutual Fund / UTI Units',
    oldCode: '194K',
    oldName: 'Income from Units of Mutual Funds',
    oldDescription: 'Dividend/IDCW income in respect of units of a Mutual Fund or Administrator of specified undertaking (excludes capital gains on redemption).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394K',
    newName: 'Income from Units of Mutual Funds',
    newDescription: 'TDS on Mutual Fund unit distributions to resident unitholders under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹10,000 (w.e.f. 01-04-2025; earlier ₹5,000)',
    cbdtNotification: 'Finance Act 2025 Sec 194K Threshold Enhancement',
    notes: 'Does NOT apply to capital gains arising on sale/redemption of mutual fund units.',
    deducteeCategoryRates: 'All Resident Unitholders: 10%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A · Form 15G/15H',
    latestAmendment: 'Finance Act 2025 raised annual IDCW threshold from ₹5,000 to ₹10,000 w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_compulsory_acq_194la',
    formKey: '26Q',
    paymentNature: 'Compensation on Compulsory Acquisition of Immovable Property',
    oldCode: '194LA',
    oldName: 'Compulsory Acquisition of Property',
    oldDescription: 'Compensation or enhanced compensation on compulsory acquisition of immovable property other than agricultural land.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394LA',
    newName: 'Compulsory Acquisition of Property',
    newDescription: 'TDS on compulsory acquisition compensation under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹5,00,000 (w.e.f. 01-04-2025; earlier ₹2,50,000)',
    cbdtNotification: 'Finance Act 2025 Sec 194LA Threshold Doubling',
    notes: 'Exempt under RFCTLARR Act, 2013 Section 96.',
    deducteeCategoryRates: 'Resident Landowners: 10%',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Finance Act 2025 doubled exemption limit from ₹2.5L to ₹5,00,000 w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_business_trust_194lba',
    formKey: '26Q',
    paymentNature: 'Income Distributed by Business Trust (REIT / InvIT)',
    oldCode: '194LBA',
    oldName: 'Income from Units of Business Trust (REIT/InvIT)',
    oldDescription: 'Interest or rental income distributed by REIT / InvIT to resident (10%) or non-resident (5% interest / slab rent) unitholders.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394LBA',
    newName: 'Income from Units of Business Trust',
    newDescription: 'Withholding on REIT/InvIT pass-through distributions under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10% (Resident)', '5% (NR Interest)', 'Rates in Force (NR Rent)'],
    defaultRate: '10%',
    threshold: 'No threshold',
    cbdtNotification: 'CBDT Pass-through REIT/InvIT Circular',
    notes: 'Form 64B statement issued to unitholders; dividend pass-through taxable depending on SPV Sec 115BAA option.',
    deducteeCategoryRates: 'Resident: 10% | NR Interest: 5% | NR Rent: MMR/Rates in Force',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    formRequirement: 'Form 26Q / 27Q · Form 64B',
  },
  {
    id: 'sec_aif_194lbb',
    formKey: '26Q',
    paymentNature: 'Income from Units of Investment Fund (Cat I / II AIF)',
    oldCode: '194LBB',
    oldName: 'Income from Investment Fund (AIF)',
    oldDescription: 'Income other than business income distributed/credited by Category I or Category II AIF to unitholders.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394LBB',
    newName: 'Income from Investment Fund (AIF)',
    newDescription: 'Pass-through income withholding by Category I/II AIF under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10% (Resident)', 'Rates in Force (Non-Resident)'],
    defaultRate: '10%',
    threshold: 'No threshold',
    cbdtNotification: 'Sec 115UB Pass-through Regulations',
    notes: 'AIF must furnish Form 64C to investors and 64D to Income-tax Department.',
    deducteeCategoryRates: 'Resident: 10% | Non-Resident: Rates in Force (DTAA subject to TRC)',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    formRequirement: 'Form 26Q / 27Q · Form 64C',
  },
  {
    id: 'sec_securitisation_194lbc',
    formKey: '26Q',
    paymentNature: 'Income from Investment in Securitisation Trust',
    oldCode: '194LBC',
    oldName: 'Income from Securitisation Trust',
    oldDescription: 'Income distributed by a Securitisation Trust to resident/non-resident investors.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394LBC',
    newName: 'Income from Securitisation Trust',
    newDescription: 'Withholding on securitisation trust distributions under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10% (Uniform Resident w.e.f. 01-04-2025)', '25% (Prior Ind/HUF)', '30% (Prior Others)'],
    defaultRate: '10%',
    threshold: 'No threshold',
    cbdtNotification: 'Finance Act 2025 Uniform 10% Rate Rationalisation',
    notes: 'Finance Act 2025 rationalized rate from 25%/30% down to uniform 10% for all resident investors w.e.f. 01-04-2025.',
    deducteeCategoryRates: 'Resident (All categories): 10% (w.e.f. 01-04-2025)',
    lowerDeductionEligible: true,
    sec206aaRate: '20%',
    formRequirement: 'Form 26Q / 27Q · Form 64F',
    latestAmendment: 'Finance Act 2025 reduced TDS rate from 25%/30% to uniform 10% w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_pay_ind_prof_194m',
    formKey: '26Q',
    paymentNature: 'Contractual/Commission/Professional Payments by Ind/HUF (26QD)',
    oldCode: '194M',
    oldName: 'Payments to Contractors/Professionals/Brokerage by Ind/HUF',
    oldDescription: 'Sums paid by individual/HUF (not liable u/s 194C, 194H, 194J) for work, commission or professional services exceeding ₹50L.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394M',
    newName: 'Payments to Contractors/Professionals by Ind/HUF',
    newDescription: 'High-value personal contractual/professional remittances by individuals under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2% (w.e.f. 01-10-2024)', '5% (Prior)', '20% (No PAN)'],
    defaultRate: '2%',
    threshold: '₹50,00,000 per annum',
    cbdtNotification: 'Finance (No. 2) Act 2024 Sec 194M Rate Cut',
    notes: 'PAN-based challan-cum-statement Form 26QD (no TAN registration required).',
    deducteeCategoryRates: 'Resident Contractors/Professionals: 2% (slashed from 5% w.e.f. 01-10-2024)',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Residents',
    formRequirement: 'Form 26QD / Form 16D (due within 30 days of month-end)',
    latestAmendment: 'Finance (No. 2) Act 2024 reduced rate from 5% to 2% w.e.f. 01-10-2024.',
  },
  {
    id: 'sec_cash_withd_194n',
    formKey: '26Q',
    paymentNature: 'Cash Withdrawals from Banks / Post Office / Co-op Society',
    oldCode: '194N',
    oldName: 'Cash withdrawal exceeding threshold',
    oldDescription: 'Cash withdrawal from bank, post office or cooperative credit society exceeding ₹1 Crore (or ₹3 Crore for Co-operative Societies).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394N',
    newName: 'Cash withdrawal exceeding threshold',
    newDescription: 'High-value banking cash withdrawal withholding under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['2%', '5% (ITR Non-filers >₹1Cr)'],
    defaultRate: '2%',
    threshold: '₹1 Cr (₹3 Cr Co-op Societies; ₹20L for 3-yr ITR Non-filers)',
    cbdtNotification: 'CBDT Circular 09/2024 & DTC Sec 394N',
    notes: 'TDS deducted u/s 194N cannot be carried forward; claimed in same AY against total tax.',
    deducteeCategoryRates: 'Regular Filers: 2% >₹1Cr (Co-op >₹3Cr) | Non-filers: 2% (₹20L–₹1Cr), 5% (>₹1Cr)',
    lowerDeductionEligible: false,
    sec206aaRate: '5% / 20%',
    formRequirement: 'Form 26Q · Form 16A',
  },
  {
    id: 'sec_ecom_194o',
    formKey: '26Q',
    paymentNature: 'E-Commerce Operator Payments to Participants',
    oldCode: '194O',
    oldName: 'Payment by E-Commerce Operator to Participant',
    oldDescription: 'Gross amount of sale of goods or provision of services facilitated by an e-commerce operator through its digital platform.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394O',
    newName: 'Payment by E-Commerce Operator to Participant',
    newDescription: 'Marketplace withholding on digital platform sellers under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['0.1% (w.e.f. 01-10-2024)', '1% (Prior to 01-10-2024)', '5% (No PAN u/s 206AA)'],
    defaultRate: '0.1%',
    threshold: '₹5,00,000 for Ind/HUF participants furnishing PAN/Aadhaar',
    cbdtNotification: 'Finance (No. 2) Act 2024 Sec 194O 90% Rate Cut',
    notes: 'Once 194O applies, transaction is exempt from 194C/194H/194J/194Q; ONDC Guidelines circular applies.',
    deducteeCategoryRates: 'Ind/HUF (≤₹5L + PAN): 0% | All Other E-Com Sellers: 0.1%',
    lowerDeductionEligible: true,
    sec206aaRate: '5% (special lower 206AA cap for 194O/194Q)',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'Finance (No. 2) Act 2024 reduced TDS rate from 1% to 0.1% w.e.f. 01-10-2024.',
  },
  {
    id: 'sec_sr_citizen_194p',
    formKey: '26Q',
    paymentNature: 'Tax Deduction by Specified Bank for Senior Citizens ≥75 yrs',
    oldCode: '194P',
    oldName: 'Specified Senior Citizen (Age ≥75 yrs) Pension + Interest',
    oldDescription: 'Specified bank computes total income and deducts tax for resident senior citizens ≥75 yrs having only pension + interest in same bank.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394P',
    newName: 'Specified Senior Citizen Pension & Interest',
    newDescription: 'Return-exempt withholding by specified banks for super senior citizens under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['Slab Rates in Force'],
    defaultRate: 'Slab Rates in Force',
    threshold: 'Basic Exemption + Chapter VI-A + 87A Rebate',
    cbdtNotification: 'CBDT Form 12BBA Notification',
    notes: 'Eligible senior citizen is exempt from filing ITR u/s 139 once Form 12BBA declaration is submitted.',
    deducteeCategoryRates: 'Resident Individuals ≥75 yrs: Applicable Slab Rates',
    lowerDeductionEligible: false,
    formRequirement: 'Form 12BBA Declaration to Specified Bank · Form 24Q/26Q',
  },
  {
    id: 'sec_goods_pur_194q',
    formKey: '26Q',
    paymentNature: 'Purchase of Goods (>₹50 Lakhs)',
    oldCode: '194Q',
    oldName: 'Purchase of Goods',
    oldDescription: 'Buyer (prior-FY turnover > ₹10 Cr) purchasing goods of value/aggregate exceeding ₹50 Lakhs from a resident seller.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394Q',
    newName: 'Purchase of Goods',
    newDescription: 'TDS on high-volume commercial goods acquisition under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['0.1%', '5% (No PAN u/s 206AA)'],
    defaultRate: '0.1%',
    threshold: '₹50,00,000 per seller per FY (Buyer Turnover > ₹10 Cr)',
    cbdtNotification: 'Finance Act 2025 (206C(1H) Omission makes 194Q Sole Provision)',
    notes: 'Calculated on amount exceeding ₹50L (excluding GST if invoiced separately on credit basis).',
    deducteeCategoryRates: 'Resident Sellers: 0.1% on sum >₹50L',
    lowerDeductionEligible: true,
    sec206aaRate: '5%',
    formRequirement: 'Form 26Q · Form 16A',
    latestAmendment: 'With TCS u/s 206C(1H) sunsetting on 01-04-2025, 194Q remains the exclusive provision on goods purchases.',
  },
  {
    id: 'sec_perquisite_194r',
    formKey: '26Q',
    paymentNature: 'Business Benefits & Perquisites (Cash or Kind)',
    oldCode: '194R',
    oldName: 'Benefit or Perquisite in Business/Profession',
    oldDescription: 'Value of any benefit or perquisite (convertible into money or not) arising from carrying on business or profession.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394R',
    newName: 'Benefit or Perquisite in Business/Profession',
    newDescription: 'Withholding on dealer incentives, foreign trips & non-cash perquisites under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹20,000 aggregate per FY',
    cbdtNotification: 'CBDT Guidelines 12/2022 & 18/2022',
    notes: 'Covers overseas incentive trips, free samples/gifts, product launches, and waived business loans.',
    deducteeCategoryRates: 'Resident Business Recipients: 10% (in-kind requires tax deposit proof before release)',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    formRequirement: 'Form 26Q · Form 16A · Reported under Clause 21B/Challan 280 advance proof',
  },
  {
    id: 'sec_crypto_194s',
    formKey: '26Q',
    paymentNature: 'Transfer of Virtual Digital Assets (VDA / Crypto / NFT)',
    oldCode: '194S',
    oldName: 'Transfer of Virtual Digital Assets (Crypto)',
    oldDescription: 'Consideration for transfer of any Virtual Digital Asset (Crypto currency, NFT, tokens) by resident.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394S',
    newName: 'Transfer of Virtual Digital Assets (Crypto)',
    newDescription: 'TDS on cryptocurrency exchange and OTC trades under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['1%', '20% (No PAN)'],
    defaultRate: '1%',
    threshold: '₹50,000 (Specified Person) / ₹10,000 (Others) per FY',
    cbdtNotification: 'CBDT Circular 13/2022 & 14/2022 (Form 26QE)',
    notes: 'Specified persons (Ind/HUF without business audit or T/O ≤₹1Cr / Prof ≤₹50L) file Form 26QE without TAN.',
    deducteeCategoryRates: 'All Residents: 1% on gross consideration',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    formRequirement: 'Form 26Q (Exchanges/Entities) or Form 26QE (Specified Persons)',
    latestAmendment: 'Finance Act 2025 expanded VDA definition to cover any crypto-asset storing/transferring value on distributed ledger.',
  },
  {
    id: 'sec_partner_payments_194t',
    formKey: '26Q',
    paymentNature: 'Payments to Partners by Partnership Firm / LLP (New Finance Act 2024)',
    oldCode: '194T',
    oldName: 'Salary, Remuneration, Commission, Bonus or Interest to Partners',
    oldDescription: 'Any sum in the nature of salary, remuneration, commission, bonus or interest on capital/loan credited or paid by a firm/LLP to a partner (effective 01-04-2025).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394T',
    newName: 'Payments to Partners by Partnership Firm / LLP',
    newDescription: 'Withholding on partner remuneration, bonus, commission & interest under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10%', '20% (No PAN)'],
    defaultRate: '10%',
    threshold: '₹20,000 aggregate per partner per FY',
    cbdtNotification: 'Finance (No. 2) Act 2024 Sec 194T (w.e.f. 01-04-2025)',
    notes: 'Applies on entire amount once aggregate salary/remuneration/commission/bonus/interest to a partner exceeds ₹20,000 in the FY.',
    deducteeCategoryRates: 'Resident Partners of Firm/LLP: 10% (Foreign Partners governed by Sec 195)',
    lowerDeductionEligible: false,
    sec206aaRate: '20%',
    surchargeCessNotes: 'None for Resident Partners',
    formRequirement: 'Form 26Q · Form 16A (Note: Drawings/profit share u/s 10(2A) exempt)',
    latestAmendment: 'Newly inserted Sec 194T effective 1 April 2025 for FY 2025-26 / TY 2026-27 onwards.',
  },

  // ---------------- FORM 27Q (Non-Residents & Foreign Companies) ----------------
  {
    id: 'sec_nr_sports_194e',
    formKey: '27Q',
    paymentNature: 'Payments to Non-Resident Sportsmen, Sports Assoc. or Entertainers',
    oldCode: '194E',
    oldName: 'Non-Resident Sportsmen / Sports Associations / Entertainers',
    oldDescription: 'Income u/s 115BBA payable to a non-resident foreign citizen sportsman, entertainer, or non-resident sports association.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394E',
    newName: 'Non-Resident Sportsmen / Sports Associations / Entertainers',
    newDescription: 'TDS on non-resident sports & entertainment fees under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['20% + SC + 4% HEC'],
    defaultRate: '20%',
    threshold: 'No threshold',
    cbdtNotification: 'Sec 115BBA / CBDT Rule 37BB',
    notes: 'Effective rate 20.8% (Ind/No SC) or higher with surcharge; check DTAA relief.',
    deducteeCategoryRates: 'Non-Resident Foreign Sportsmen/Entertainers/Associations: 20% + Surcharge + 4% HEC',
    lowerDeductionEligible: true,
    sec206aaRate: '20% + SC + HEC',
    surchargeCessNotes: 'Mandatory Surcharge + 4% Health & Education Cess on Non-Resident TDS',
    formRequirement: 'Form 27Q · Form 16A · Form 15CA/15CB',
  },
  {
    id: 'sec_infra_debt_194lb',
    formKey: '27Q',
    paymentNature: 'Interest from Infrastructure Debt Fund to Non-Resident',
    oldCode: '194LB',
    oldName: 'Income by way of Interest from Infrastructure Debt Fund',
    oldDescription: 'Interest paid by a notified Infrastructure Debt Fund u/s 10(47) to a non-resident or foreign company.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394LB',
    newName: 'Interest from Infrastructure Debt Fund (NR)',
    newDescription: 'Concessional 5% withholding on IDF interest to foreign investors under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['5% + SC + 4% HEC'],
    defaultRate: '5%',
    threshold: 'No threshold',
    cbdtNotification: 'Sec 194LB CBDT Infrastructure Guidelines',
    notes: 'Taxable gross basis without chapter VI-A deductions.',
    deducteeCategoryRates: 'Non-Resident / Foreign Co: 5% + Surcharge + 4% HEC',
    lowerDeductionEligible: false,
    surchargeCessNotes: 'Applicable Surcharge + 4% HEC',
    formRequirement: 'Form 27Q · Form 16A',
  },
  {
    id: 'sec_foreign_loan_194lc',
    formKey: '27Q',
    paymentNature: 'Interest from Indian Company on Foreign Currency Loan / Long-Term Bonds',
    oldCode: '194LC',
    oldName: 'Interest on Foreign Currency Loan / Masala / Infra Bonds',
    oldDescription: 'Interest paid by an Indian company/business trust on approved foreign currency borrowings, ECBs, or IFSC long-term infrastructure bonds.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394LC',
    newName: 'Interest on Foreign Currency Borrowings / IFSC Bonds',
    newDescription: 'Concessional withholding on approved foreign currency loans & IFSC bonds under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['5% + SC + HEC', '9% + SC + HEC (IFSC Listed Bonds post-Jul 2023)', '4% (IFSC 2020-23)'],
    defaultRate: '5%',
    threshold: 'No threshold',
    cbdtNotification: 'Finance Act 2023 IFSC 9% Bond Amendment',
    notes: 'Long-term bonds listed on IFSC stock exchange attract 9% + SC + HEC if issued on/after 01-07-2023.',
    deducteeCategoryRates: 'NR Lenders: 5% (Loans/Bonds) | 9% (IFSC Bonds)',
    lowerDeductionEligible: false,
    surchargeCessNotes: 'Surcharge + 4% HEC mandatory',
    formRequirement: 'Form 27Q · Form 15CA/15CB',
  },
  {
    id: 'sec_rdb_194ld',
    formKey: '27Q',
    paymentNature: 'Interest on Rupee Denominated Bonds / G-Sec to FII/QFI',
    oldCode: '194LD',
    oldName: 'Interest on Specified Bonds / Govt Securities (FII/QFI)',
    oldDescription: 'Interest payable to FII or QFI on Rupee Denominated Bonds (RDB), Municipal Debt Securities, or Government Securities.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '394LD',
    newName: 'Interest on Rupee Denominated Bonds / G-Sec (FII/QFI)',
    newDescription: 'Withholding on FII debt securities interest under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['5% + SC + HEC'],
    defaultRate: '5%',
    threshold: 'No threshold',
    cbdtNotification: 'CBDT Sovereign & Municipal Bond Guidelines',
    notes: 'Subject to sunset clauses where applicable; otherwise Sec 196D / DTAA rates apply.',
    deducteeCategoryRates: 'FII / QFI: 5% + Surcharge + 4% HEC',
    lowerDeductionEligible: false,
    surchargeCessNotes: 'Surcharge + 4% HEC',
    formRequirement: 'Form 27Q · Form 16A',
  },
  {
    id: 'sec_non_res_195',
    formKey: '27Q',
    paymentNature: 'Other Sums Payable to Non-Residents / Foreign Companies',
    oldCode: '195',
    oldName: 'Payments to Non-Residents / Foreign Companies',
    oldDescription: 'Any interest or other sum chargeable to income-tax payable to a non-resident or foreign company (Royalty, FTS, Cap Gains, Property, etc.).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '395',
    newName: 'Payments to Non-Residents / Foreign Companies',
    newDescription: 'Cross-border remittances withholding under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['DTAA Concessional', '12.5% (LTCG Post 23-Jul-2024)', '20% (Royalty/FTS/Interest)', '30%', '35% (Foreign Co post-2024)'],
    defaultRate: '20%',
    threshold: 'No threshold (every rupee chargeable to tax)',
    cbdtNotification: 'Finance (No. 2) Act 2024 (12.5% LTCG / 35% Foreign Co Rate) & Rule 37BB',
    notes: 'Requires Form 15CA/15CB, Tax Residency Certificate (TRC) & Form 10F filed electronically for DTAA benefit.',
    deducteeCategoryRates: 'Royalty/FTS: 20% | LTCG: 12.5% | Foreign Co Business Income: 35% + SC + 4% HEC (or lower DTAA)',
    lowerDeductionEligible: true,
    sec206aaRate: '20% or DTAA/Act Rate (higher; Rule 37BC exception for specified payments)',
    surchargeCessNotes: 'Surcharge + 4% HEC applies unless DTAA gross rate supersedes Act rate',
    formRequirement: 'Form 27Q · Form 16A · Form 15CA & Form 15CB · Form 10F + TRC',
    latestAmendment: 'Finance (No. 2) Act 2024: Foreign company general tax rate cut 40%→35%; LTCG standardized at 12.5%.',
  },
  {
    id: 'sec_units_non_res_196a',
    formKey: '27Q',
    paymentNature: 'Income from Mutual Fund Units of Non-Residents',
    oldCode: '196A',
    oldName: 'Income from Units of Non-Residents',
    oldDescription: 'Income in respect of units of a mutual fund or specified company payable to a non-resident or foreign company.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '396A',
    newName: 'Income from Units of Non-Residents',
    newDescription: 'Mutual fund distribution withholding for foreign investors under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['20% + SC + HEC', 'DTAA Rate'],
    defaultRate: '20%',
    threshold: 'No threshold',
    cbdtNotification: 'Finance Act 2023 DTAA Proviso for 196A',
    notes: 'DTAA concessional rate permitted since 01-04-2023 on furnishing TRC & e-Form 10F.',
    deducteeCategoryRates: 'Non-Resident Unitholders: 20% + SC + 4% HEC or DTAA Rate',
    lowerDeductionEligible: false,
    surchargeCessNotes: 'Surcharge + 4% HEC (unless DTAA applied)',
    formRequirement: 'Form 27Q · Form 16A · TRC + Form 10F',
  },
  {
    id: 'sec_offshore_196b',
    formKey: '27Q',
    paymentNature: 'Income / LTCG from Units Purchased in Foreign Currency (Offshore Fund)',
    oldCode: '196B',
    oldName: 'Income / LTCG from Units of Offshore Fund',
    oldDescription: 'Income or long-term capital gains arising from transfer of units u/s 115AB payable to an Offshore Fund.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '396B',
    newName: 'Income / LTCG from Units of Offshore Fund',
    newDescription: 'Offshore fund income & LTCG withholding under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10% (Income)', '12.5% (LTCG w.e.f. 23-07-2024)'],
    defaultRate: '12.5%',
    threshold: 'No threshold',
    cbdtNotification: 'Finance (No. 2) Act 2024 Sec 196B LTCG 12.5% Amendment',
    notes: 'LTCG tax rate aligned from 10% to 12.5% on transfers on or after 23-07-2024.',
    deducteeCategoryRates: 'Offshore Funds: 10% (Income) / 12.5% (LTCG) + SC + 4% HEC',
    lowerDeductionEligible: false,
    surchargeCessNotes: 'Surcharge + 4% HEC',
    formRequirement: 'Form 27Q · Form 16A',
    latestAmendment: 'Finance (No. 2) Act 2024 updated LTCG rate on Offshore Fund units from 10% to 12.5%.',
  },
  {
    id: 'sec_gdr_196c',
    formKey: '27Q',
    paymentNature: 'Income / LTCG from Foreign Currency Bonds or GDRs',
    oldCode: '196C',
    oldName: 'Foreign Currency Bonds / Global Depository Receipts (GDR)',
    oldDescription: 'Interest, dividends or long-term capital gains from foreign currency convertible bonds (FCCB) or GDRs u/s 115AC payable to a non-resident.',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '396C',
    newName: 'Foreign Currency Bonds / GDRs',
    newDescription: 'Withholding on FCCB/GDR distributions & LTCG under 2025 Act.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['10% (Interest/Dividend)', '12.5% (LTCG w.e.f. 23-07-2024)'],
    defaultRate: '10%',
    threshold: 'No threshold',
    cbdtNotification: 'Finance (No. 2) Act 2024 Sec 196C LTCG 12.5% Amendment',
    notes: 'LTCG rate revised from 10% to 12.5% for transfers on/after 23-07-2024.',
    deducteeCategoryRates: 'Non-Resident Holders: 10% (Int/Div) / 12.5% (LTCG) + SC + 4% HEC',
    lowerDeductionEligible: false,
    surchargeCessNotes: 'Surcharge + 4% HEC',
    formRequirement: 'Form 27Q · Form 16A',
    latestAmendment: 'Finance (No. 2) Act 2024 revised LTCG withholding rate from 10% to 12.5%.',
  },
  {
    id: 'sec_fii_196d',
    formKey: '27Q',
    paymentNature: 'Income of Foreign Institutional Investors (FII / FPI) from Securities',
    oldCode: '196D',
    oldName: 'Income of FII / FPI from Securities',
    oldDescription: 'Income (dividend/interest, excluding capital gains) in respect of securities u/s 115AD(1)(a) payable to an FII / FPI or IFSC Specified Fund (10%).',
    oldChapter: 'Chapter XVII-B',
    oldEffectiveUntil: '2026-03-31',
    newCode: '396D',
    newName: 'Income of FII / FPI from Securities',
    newDescription: 'FPI/FII securities income withholding under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-B',
    newEffectiveFrom: '2026-04-01',
    rates: ['20% + SC + HEC (FPI)', '10% (IFSC Specified Fund)', 'DTAA Rate'],
    defaultRate: '20%',
    threshold: 'No threshold',
    cbdtNotification: 'Sec 196D(1A) IFSC Specified Fund & TRC Proviso',
    notes: 'No TDS required on capital gains arising to FII/FPI under Sec 196D(2).',
    deducteeCategoryRates: 'FPI: 20% or DTAA Rate (with TRC/10F) | IFSC Cat-III AIF: 10%',
    lowerDeductionEligible: false,
    surchargeCessNotes: 'Surcharge + 4% HEC unless DTAA applied',
    formRequirement: 'Form 27Q · Form 16A · TRC + Form 10F',
  },

  // ---------------- FORM 27EQ (TCS - Tax Collection at Source) ----------------
  {
    id: 'sec_tcs_scrap_206c1',
    formKey: '27EQ',
    paymentNature: 'TCS on Scrap, Minerals, Timber, Tendu Leaves & Alcoholic Liquor',
    oldCode: '206C(1)',
    oldName: 'TCS on Scrap, Minerals, Timber, Tendu Leaves, Liquor',
    oldDescription: 'Tax collected at source by seller upon debiting buyer account or receiving payment for specified commodities.',
    oldChapter: 'Chapter XVII-BB',
    oldEffectiveUntil: '2026-03-31',
    newCode: '406C(1)',
    newName: 'TCS on Scrap, Minerals, Timber, Tendu Leaves, Liquor',
    newDescription: 'Tax collection on specified commodities under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-BB',
    newEffectiveFrom: '2026-04-01',
    rates: ['1% (Liquor / Scrap / Minerals)', '2% (Timber w.e.f. 01-04-2025)', '5% (Tendu Leaves)'],
    defaultRate: '1% (Scrap/Minerals)',
    threshold: 'No threshold (Form 27C Buyer Manufacturing Exemption available)',
    cbdtNotification: 'Finance Act 2025 Forest Produce Rationalisation',
    notes: 'Finance Act 2025 clarified Timber/forest produce TCS applies at 2% (down from 2.5%) solely on forest produce.',
    deducteeCategoryRates: 'All Buyers: 1% Liquor/Scrap/Coal/Iron Ore | 2% Timber/Forest | 5% Tendu Leaves',
    lowerDeductionEligible: false,
    sec206aaRate: '5% u/s 206CC if buyer does not furnish PAN',
    formRequirement: 'Form 27EQ · Form 27D · Form 27C Declaration',
    latestAmendment: 'Finance Act 2025 reduced TCS on Timber/forest produce from 2.5% to 2% w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_tcs_lease_206c1c',
    formKey: '27EQ',
    paymentNature: 'TCS on Parking Lot, Toll Plaza & Mining / Quarry Leases',
    oldCode: '206C(1C)',
    oldName: 'TCS on Parking Lot, Toll Plaza, Mining & Quarrying',
    oldDescription: 'Grant of lease or license or contract transferring right/interest in parking lot, toll plaza, mine or quarry.',
    oldChapter: 'Chapter XVII-BB',
    oldEffectiveUntil: '2026-03-31',
    newCode: '406C(1C)',
    newName: 'TCS on Parking Lot, Toll Plaza, Mining & Quarrying',
    newDescription: 'Collection on concessionaire rights and mining royalties under 2025 Act.',
    newChapter: 'Chapter XIV-BB',
    newEffectiveFrom: '2026-04-01',
    rates: ['2%', '5% (No PAN u/s 206CC)'],
    defaultRate: '2%',
    threshold: 'No threshold',
    cbdtNotification: 'CBDT Notification 2025/52',
    notes: 'Excludes mining or quarrying for mineral oils and natural gas.',
    deducteeCategoryRates: 'Licensees / Contractors (Non-Govt): 2%',
    lowerDeductionEligible: false,
    sec206aaRate: '5% u/s 206CC',
    formRequirement: 'Form 27EQ · Form 27D',
  },
  {
    id: 'sec_tcs_vehicle_206c1f',
    formKey: '27EQ',
    paymentNature: 'TCS on Motor Vehicles & Specified Luxury Goods (>₹10 Lakhs)',
    oldCode: '206C(1F)',
    oldName: 'TCS on Motor Vehicle & Specified Luxury Goods',
    oldDescription: 'Sale of motor vehicle or any other notified luxury goods (wristwatch, artwork, yacht, collectibles, horse, designer handbag, footwear, eyewear >₹10L per item).',
    oldChapter: 'Chapter XVII-BB',
    oldEffectiveUntil: '2026-03-31',
    newCode: '406C(1F)',
    newName: 'TCS on Motor Vehicle & Specified Luxury Goods',
    newDescription: 'TCS on motor vehicles & notified luxury goods exceeding ₹10L under 2025 Act.',
    newChapter: 'Chapter XIV-BB',
    newEffectiveFrom: '2026-04-01',
    rates: ['1%', '5% (No PAN u/s 206CC)'],
    defaultRate: '1%',
    threshold: 'Exceeding ₹10,00,000 per vehicle / specified item',
    cbdtNotification: 'Finance (No. 2) Act 2024 & CBDT Notification 36/2025 (Luxury Goods w.e.f. 22-04-2025)',
    notes: 'Expanded w.e.f. 01-01-2025 / Notification 36/2025 to luxury wristwatches, art/antiques, yachts, golf kits, handbags, etc. >₹10L.',
    deducteeCategoryRates: 'Retail Buyers: 1% on full invoice value when >₹10,00,000',
    lowerDeductionEligible: false,
    sec206aaRate: '5% u/s 206CC',
    formRequirement: 'Form 27EQ · Form 27D',
    latestAmendment: 'CBDT Notification 36/2025 (Apr 2025) notified luxury goods >₹10L covered under 206C(1F).',
  },
  {
    id: 'sec_tcs_lrs_206c1g',
    formKey: '27EQ',
    paymentNature: 'TCS on LRS Foreign Remittance & Overseas Tour Packages',
    oldCode: '206C(1G)',
    oldName: 'TCS on LRS Foreign Remittance / Overseas Tour Package',
    oldDescription: 'Authorised dealer receiving amount under Liberalised Remittance Scheme (LRS) or seller of overseas tour program package.',
    oldChapter: 'Chapter XVII-BB',
    oldEffectiveUntil: '2026-03-31',
    newCode: '406C(1G)',
    newName: 'TCS on LRS Foreign Remittance / Overseas Tour Package',
    newDescription: 'Collection on outbound LRS remittances and tour packages under Income-tax Act, 2025.',
    newChapter: 'Chapter XIV-BB',
    newEffectiveFrom: '2026-04-01',
    rates: ['0% (Edu Loan Specified FI w.e.f. 01-04-2025)', '5% (Edu/Med >₹10L or Tour ≤₹10L)', '20% (Other LRS/Tour >₹10L)'],
    defaultRate: '5%',
    threshold: '₹10,00,000 per PAN per FY (w.e.f. 01-04-2025; earlier ₹7,00,000)',
    cbdtNotification: 'Finance Act 2025 LRS ₹10L Threshold & Education Loan Exemption',
    notes: 'Finance Act 2025 raised LRS threshold from ₹7L to ₹10L AND eliminated 0.5% TCS completely on LRS funded via education loan from specified financial institution.',
    deducteeCategoryRates: 'Edu Loan: 0% | Self-funded Edu/Medical >₹10L: 5% | Other LRS >₹10L: 20% | Tour Package: 5% up to ₹10L, 20% >₹10L',
    lowerDeductionEligible: false,
    sec206aaRate: 'Higher of 2x / 5% / 20% u/s 206CC',
    formRequirement: 'Form 27EQ · Form 27D (Employee credit allowed via Form 12BAA)',
    latestAmendment: 'Finance Act 2025 raised LRS threshold ₹7L→₹10L and reduced Edu Loan LRS TCS from 0.5% to Nil w.e.f. 01-04-2025.',
  },
  {
    id: 'sec_tcs_goods_206c1h',
    formKey: '27EQ',
    paymentNature: 'TCS on Sale of Goods exceeding ₹50L (Omitted w.e.f. 01-04-2025)',
    oldCode: '206C(1H)',
    oldName: 'TCS on Sale of Goods >₹50L (Applicable up to 31-03-2025)',
    oldDescription: 'Seller turnover > ₹10 Cr receiving sale consideration exceeding ₹50L (SUNSET / OMITTED w.e.f. 01-04-2025 by Finance Act 2025 to avoid overlap with Sec 194Q).',
    oldChapter: 'Chapter XVII-BB',
    oldEffectiveUntil: '2025-03-31',
    newCode: '406C(1H)',
    newName: 'TCS on Sale of Goods (Omitted / Repealed w.e.f. 01-04-2025)',
    newDescription: 'Provision discontinued from FY 2025-26 / TY 2026-27 onwards; only TDS u/s 194Q/394Q applies.',
    newChapter: 'Chapter XIV-BB',
    newEffectiveFrom: '2026-04-01',
    rates: ['0.1% (Up to 31-03-2025 only)', '0% (Discontinued w.e.f. 01-04-2025)'],
    defaultRate: '0.1%',
    threshold: 'Exceeding ₹50,00,000 (Historical / Omitted w.e.f. 01-04-2025)',
    cbdtNotification: 'Finance Act 2025 Proviso — Omitted Sec 206C(1H) w.e.f. 01-04-2025',
    notes: 'For receipts up to 31-03-2025: 0.1% unless buyer deducted u/s 194Q. From 01-04-2025 onwards: Not applicable.',
    deducteeCategoryRates: 'Up to FY 2024-25: 0.1% (1% No PAN) | From FY 2025-26: Omitted (0%)',
    lowerDeductionEligible: false,
    sec206aaRate: '1% (Up to 31-03-2025)',
    formRequirement: 'Form 27EQ (Historical corrections up to FY 2024-25 only)',
    latestAmendment: 'Finance Act 2025 omitted Sec 206C(1H) completely effective 1 April 2025.',
  },
];

/**
 * Intelligent Act Identifier:
 * Distinguishes between Income-tax Act, 1961 (FY up to 2025-26)
 * and Income-tax Act, 2025 (TY 2026-27 onwards effective 1 April 2026).
 */
export function is2025Act(yearOrTy: string | undefined, mode?: 'fy' | 'ty'): boolean {
  if (!yearOrTy) return mode === 'ty';
  const clean = String(yearOrTy).trim();

  // Explicit Tax Year mode or TY string
  if (mode === 'ty' || clean.toUpperCase().startsWith('TY')) {
    if (clean === 'N/A') return false;
    const match = clean.match(/(\d{4})/);
    if (match) {
      const startYear = parseInt(match[1], 10);
      return startYear >= 2026;
    }
    return true;
  }

  // Explicit Financial Year mode or FY string
  if (mode === 'fy' || clean.toUpperCase().startsWith('FY')) {
    return false; // Financial Years up to 2025-26 are governed by Income-tax Act, 1961
  }

  // Fallback checking start year if bare year string (e.g. "2026-27")
  const m = clean.match(/(\d{4})/);
  if (m) {
    const y = parseInt(m[1], 10);
    return y >= 2026 && mode !== 'fy';
  }
  return false;
}

export interface GoverningActInfo {
  regime: TaxActRegime;
  actName: string;
  actShort: string;
  badgeText: string;
  badgeColor: string;
  effectiveDate: string;
  is2025: boolean;
  chapter: string;
  rulesRef: string;
  yearLabel: string;
  description: string;
}

export function getGoverningActInfo(yearOrTy: string | undefined, mode?: 'fy' | 'ty'): GoverningActInfo {
  const is2025 = is2025Act(yearOrTy, mode);
  if (is2025) {
    return {
      regime: 'ACT_2025',
      actName: 'Income-tax Act, 2025',
      actShort: 'IT Act 2025',
      badgeText: '✨ Income-tax Act, 2025 (TY Regime)',
      badgeColor: 'bg-emerald-100 text-emerald-950 border-emerald-300',
      effectiveDate: 'Effective 1 April 2026 (TY 2026-27 onwards)',
      is2025: true,
      chapter: 'Chapter XIV-B (TDS) & XIV-BB (TCS)',
      rulesRef: 'Income-tax Rules, 2025 / CBDT Notifications',
      yearLabel: `Tax Year (TY ${yearOrTy && yearOrTy !== 'N/A' ? yearOrTy : '2026-27'})`,
      description: 'Governed by the new Income-tax Act, 2025 provisions and section codes (392, 394C, 394J, 406C, etc.).',
    };
  }
  return {
    regime: 'ACT_1961',
    actName: 'Income-tax Act, 1961',
    actShort: 'IT Act 1961',
    badgeText: '📜 Income-tax Act, 1961 (FY Regime)',
    badgeColor: 'bg-amber-100 text-amber-950 border-amber-300',
    effectiveDate: 'Governs all Financial Years up to FY 2025-26',
    is2025: false,
    chapter: 'Chapter XVII-B (TDS) & XVII-BB (TCS)',
    rulesRef: 'Income-tax Rules, 1962 (Rule 31A & 31AA)',
    yearLabel: `Financial Year (FY ${yearOrTy || '2024-25'})`,
    description: 'Governed by the classic Income-tax Act, 1961 statutory section codes (192, 194C, 194J, 206C, etc.).',
  };
}

/**
 * Returns the exact list of statutory sections applicable for a given return form
 * and governing tax regime (1961 Act vs 2025 Act).
 */
export function getSectionsForRegime(formName: string, is2025: boolean): TdsSectionDef[] {
  let targetFormKey = '26Q';
  if (formName.includes('24Q')) targetFormKey = '24Q';
  else if (formName.includes('27EQ')) targetFormKey = '27EQ';
  else if (formName.includes('27Q')) targetFormKey = '27Q';

  const matches = MASTER_SECTION_DATABASE.filter((m) => m.formKey === targetFormKey);

  return matches.map((m) => {
    const base = {
      formKey: m.formKey,
      rates: m.rates,
      defaultRate: m.defaultRate,
      threshold: m.threshold,
      cbdtNotification: m.cbdtNotification,
      deducteeCategoryRates: m.deducteeCategoryRates,
      lowerDeductionEligible: m.lowerDeductionEligible,
      sec206aaRate: m.sec206aaRate,
      surchargeCessNotes: m.surchargeCessNotes,
      formRequirement: m.formRequirement,
      latestAmendment: m.latestAmendment,
    };
    if (is2025) {
      return {
        ...base,
        code: m.newCode,
        name: m.newName,
        description: m.newDescription,
        act: 'ACT_2025' as TaxActRegime,
        actName: 'Income-tax Act, 2025',
        correspondingCode: m.oldCode,
        correspondingActName: 'Income-tax Act, 1961',
        chapter: m.newChapter,
        effectivePeriod: `From ${m.newEffectiveFrom}`,
      };
    } else {
      return {
        ...base,
        code: m.oldCode,
        name: m.oldName,
        description: m.oldDescription,
        act: 'ACT_1961' as TaxActRegime,
        actName: 'Income-tax Act, 1961',
        correspondingCode: m.newCode,
        correspondingActName: 'Income-tax Act, 2025',
        chapter: m.oldChapter,
        effectivePeriod: `Up to ${m.oldEffectiveUntil}`,
      };
    }
  });
}

/**
 * Maps an Income-tax Act, 1961 section code to its corresponding Income-tax Act, 2025 section code.
 */
export function mapOldToNewSection(code: string): string {
  if (!code) return '';
  const clean = code.trim();
  const entry = MASTER_SECTION_DATABASE.find(
    (m) => m.oldCode.toLowerCase() === clean.toLowerCase()
  );
  if (entry) return entry.newCode;
  const alreadyNew = MASTER_SECTION_DATABASE.find(
    (m) => m.newCode.toLowerCase() === clean.toLowerCase()
  );
  if (alreadyNew) return alreadyNew.newCode;
  if (/^19\d/.test(clean)) return clean.replace(/^19/, '39');
  if (/^206/.test(clean)) return clean.replace(/^206/, '406');
  return clean;
}

/**
 * Maps an Income-tax Act, 2025 section code back to its corresponding Income-tax Act, 1961 section code.
 */
export function mapNewToOldSection(code: string): string {
  if (!code) return '';
  const clean = code.trim();
  const entry = MASTER_SECTION_DATABASE.find(
    (m) => m.newCode.toLowerCase() === clean.toLowerCase()
  );
  if (entry) return entry.oldCode;
  const alreadyOld = MASTER_SECTION_DATABASE.find(
    (m) => m.oldCode.toLowerCase() === clean.toLowerCase()
  );
  if (alreadyOld) return alreadyOld.oldCode;
  if (/^39\d/.test(clean)) return clean.replace(/^39/, '19');
  if (/^406/.test(clean)) return clean.replace(/^406/, '206');
  return clean;
}

/**
 * Maps any section code to the target regime (1961 vs 2025 Act).
 */
export function mapSectionByRegime(code: string, targetIs2025: boolean): string {
  return targetIs2025 ? mapOldToNewSection(code) : mapNewToOldSection(code);
}

/**
 * Resolves any TDS/TCS section code (or comma-separated list of codes) into both
 * Income-tax Act, 1961 and Income-tax Act, 2025 section codes.
 */
export function getDualActSectionCodes(rawCode: string | undefined): {
  raw: string;
  sec1961: string;
  sec2025: string;
  shortLabel: string;
  label: string;
} {
  const clean = String(rawCode || '').trim();
  if (!clean || clean === '—' || clean === '-') {
    return { raw: '—', sec1961: '—', sec2025: '—', shortLabel: '—', label: '—' };
  }
  const tokens = clean
    .split(/[,;/]+/)
    .map((t) => t.trim())
    .filter((t) => Boolean(t) && t !== '—' && t !== '-');
  if (tokens.length === 0) {
    return { raw: '—', sec1961: '—', sec2025: '—', shortLabel: '—', label: '—' };
  }
  const oldSet: string[] = [];
  const newSet: string[] = [];
  tokens.forEach((tok) => {
    const o = mapNewToOldSection(tok) || tok;
    const n = mapOldToNewSection(tok) || tok;
    if (o && !oldSet.includes(o)) oldSet.push(o);
    if (n && !newSet.includes(n)) newSet.push(n);
  });
  const sec1961 = oldSet.join(', ');
  const sec2025 = newSet.join(', ');
  const shortLabel = sec1961 === sec2025 ? sec1961 : `${sec1961} / ${sec2025}`;
  const label = `1961: ${sec1961} | 2025: ${sec2025}`;
  return { raw: clean, sec1961, sec2025, shortLabel, label };
}

export interface SectionValidationResult {
  isCompliant: boolean;
  isRecognized: boolean;
  currentRegime: 'ACT_1961' | 'ACT_2025' | 'UNKNOWN';
  expectedRegime: 'ACT_1961' | 'ACT_2025';
  suggestedCode?: string;
  entry?: MasterSectionEntry;
  message: string;
}

/**
 * Validates whether a typed section code is compliant with the active Act regime,
 * preventing accidental mixing of 1961 and 2025 provisions in the same return.
 */
export function validateSectionForRegime(code: string | undefined, is2025: boolean): SectionValidationResult {
  if (!code) {
    return {
      isCompliant: false,
      isRecognized: false,
      currentRegime: 'UNKNOWN',
      expectedRegime: is2025 ? 'ACT_2025' : 'ACT_1961',
      message: 'Section code is required',
    };
  }
  const clean = code.trim();
  const entry = MASTER_SECTION_DATABASE.find(
    (m) =>
      m.oldCode.toLowerCase() === clean.toLowerCase() ||
      m.newCode.toLowerCase() === clean.toLowerCase()
  );

  if (!entry) {
    return {
      isCompliant: true,
      isRecognized: false,
      currentRegime: 'UNKNOWN',
      expectedRegime: is2025 ? 'ACT_2025' : 'ACT_1961',
      message: `Section ${clean} is a custom/special entry (verify manually)`,
    };
  }

  const isOldMatch = entry.oldCode.toLowerCase() === clean.toLowerCase();
  const isNewMatch = entry.newCode.toLowerCase() === clean.toLowerCase();

  if (is2025) {
    // Expected Act 2025
    if (isNewMatch) {
      return {
        isCompliant: true,
        isRecognized: true,
        currentRegime: 'ACT_2025',
        expectedRegime: 'ACT_2025',
        entry,
        message: `Section ${clean} is valid under Income-tax Act, 2025 (TY 2026-27+)`,
      };
    }
    return {
      isCompliant: false,
      isRecognized: true,
      currentRegime: 'ACT_1961',
      expectedRegime: 'ACT_2025',
      suggestedCode: entry.newCode,
      entry,
      message: `Section ${clean} belongs to Income-tax Act, 1961. In Tax Year (2025 Act), the corresponding provision is Section ${entry.newCode}.`,
    };
  } else {
    // Expected Act 1961
    if (isOldMatch) {
      return {
        isCompliant: true,
        isRecognized: true,
        currentRegime: 'ACT_1961',
        expectedRegime: 'ACT_1961',
        entry,
        message: `Section ${clean} is valid under Income-tax Act, 1961 (FY regime)`,
      };
    }
    return {
      isCompliant: false,
      isRecognized: true,
      currentRegime: 'ACT_2025',
      expectedRegime: 'ACT_1961',
      suggestedCode: entry.oldCode,
      entry,
      message: `Section ${clean} is enacted under Income-tax Act, 2025. In FY returns up to 2025-26, use Section ${entry.oldCode} under Income-tax Act, 1961.`,
    };
  }
}

/**
 * Backward-compatible full list of TDS sections
 */
export const TDS_SECTIONS: TdsSectionDef[] = [
  ...getSectionsForRegime('140 (26Q)', false),
  ...getSectionsForRegime('138 (24Q)', false),
  ...getSectionsForRegime('144 (27Q)', false),
  ...getSectionsForRegime('143 (27EQ)', false),
];

/**
 * Resolves sections for a given form, optionally taking the governing regime (is2025) into account.
 */
export const sectionsForForm = (formName: string, is2025?: boolean): TdsSectionDef[] => {
  return getSectionsForRegime(formName, !!is2025);
};

export const getAllSectionsForRegime = (is2025: boolean): TdsSectionDef[] => [
  ...getSectionsForRegime('138 (24Q)', is2025),
  ...getSectionsForRegime('140 (26Q)', is2025),
  ...getSectionsForRegime('144 (27Q)', is2025),
  ...getSectionsForRegime('143 (27EQ)', is2025),
];

/* =========================================================================
   STANDARDISED DROPDOWN OPTIONS & STATUTORY MASTER LISTS
   ========================================================================= */

/* Predefined Bank List — synced to complete 38-bank Indian Bank Directory */
export const BANK_NAMES: string[] = INDIAN_BANK_DIRECTORY.map((b) => b.bankName);

/* Major Heads */
export const MAJOR_HEADS = [
  { code: '0020', label: '0020 – Corporation Tax (Companies)' },
  { code: '0021', label: '0021 – Other Than Corporation Tax (Non-Companies)' },
];

/* Minor Heads */
export const MINOR_HEADS = [
  { code: '200', label: '200 – TDS/TCS Regular Return by Deductor' },
  { code: '400', label: '400 – TDS/TCS Regular on Demand/Sale of Property' },
  { code: '100', label: '100 – TDS/TCS Advance Tax / Self-Assessment' },
];

/* Payment Types for Challans */
export const CHALLAN_PAYMENT_TYPES = ['Regular', 'Correction', 'Demand Payment'] as const;

/* Challan Statuses */
export const CHALLAN_STATUSES = ['Paid', 'Pending', 'Verified', 'Failed'] as const;

/* Deductee Types */
export const DEDUCTEE_TYPES = [
  'Individual',
  'Company',
  'Firm',
  'HUF',
  'LLP',
  'AOP',
  'BOI',
  'Government',
  'Other',
] as const;

/* Residential Statuses */
export const RESIDENTIAL_STATUSES = ['Resident', 'Non-Resident'] as const;

/* PAN Statuses */
export const PAN_STATUSES = ['Valid PAN', 'Invalid PAN', 'PAN Not Available'] as const;

/* Deduction Types */
export const DEDUCTION_TYPES = ['Normal Rate', 'Lower Rate', 'Nil Rate', 'Higher Rate'] as const;

/* TDS Deduction Timing */
export const DEDUCTION_TIMINGS = ['At Credit', 'At Payment', 'Earlier of the Two'] as const;

/**
 * Returns the statutory nature of payment for any section code (Old 1961 or New 2025 Act)
 */
export function getNatureOfPaymentForSection(sectionCode: string | undefined): string {
  if (!sectionCode) return '';
  const clean = sectionCode.trim();
  const entry = MASTER_SECTION_DATABASE.find(
    (e) =>
      e.oldCode.toLowerCase() === clean.toLowerCase() ||
      e.newCode.toLowerCase() === clean.toLowerCase()
  );
  return entry ? entry.paymentNature : clean;
}

/**
 * Automatically calculates the statutory TDS rate based on Section Code, Deductee Type,
 * PAN Status (20% flat penal rate if missing/invalid under Sec 206AA), and Lower Deduction Certificate.
 */
export function calcDeducteeTdsRate(
  sectionCode: string | undefined,
  deducteeType: string | undefined,
  panStatus: string | undefined,
  lowerCert: boolean | string | undefined,
  customLowerRate?: string
): string {
  const clean = (sectionCode || '').trim().toUpperCase();

  // 1. Mandatory Sec 206AA / 206CC Higher Rate for missing/invalid PAN
  if (panStatus === 'PAN Not Available' || panStatus === 'Invalid PAN') {
    if (clean.includes('194O') || clean.includes('394O') || clean.includes('194Q') || clean.includes('394Q') || clean.includes('206C') || clean.includes('406C')) {
      return '5%';
    }
    if (clean.includes('194B') || clean.includes('394B') || clean.includes('194BA') || clean.includes('394BA') || clean.includes('194BB') || clean.includes('394BB')) {
      return '30%';
    }
    return '20%';
  }

  // 2. Lower deduction certificate rate u/s 197
  const isLower = lowerCert === true || lowerCert === 'Yes';
  if (isLower) {
    if (customLowerRate && customLowerRate.trim()) {
      return customLowerRate.includes('%') ? customLowerRate : `${customLowerRate}%`;
    }
    return '0.5%';
  }

  if (!clean) return '2%';

  // 3. Section 192 / 392 (Salaries) vs 192A / 392A (EPF)
  if (clean === '192A' || clean === '392A') return '10%';
  if (clean.includes('192') || clean.includes('392')) return 'Average Slab Rate';

  // 4. Winnings (194B / 194BA / 194BB & 394B / 394BA / 394BB)
  if (clean.includes('194B') || clean.includes('394B')) return '30%';

  // 5. Section 194C / 394C (Contractors)
  if (clean.includes('194C') || clean.includes('394C')) {
    if (deducteeType === 'Individual' || deducteeType === 'HUF') return '1%';
    return '2%';
  }

  // 6. Reduced 2% sections (194D, 194DA, 194G, 194H, 194IB, 194M)
  if (
    clean === '194D' || clean === '394D' ||
    clean === '194DA' || clean === '394DA' ||
    clean === '194G' || clean === '394G' ||
    clean === '194H' || clean === '394H' ||
    clean === '194IB' || clean === '394IB' ||
    clean === '194M' || clean === '394M'
  ) {
    if ((clean === '194D' || clean === '394D') && deducteeType === 'Company') return '10%';
    return '2%';
  }

  // 7. Section 194IA (Immovable Property Transfer - 1%) vs 194I(a) (Plant 2%) vs 194I(b) (Land/Bldg 10%)
  if (clean === '194IA' || clean === '394IA') return '1%';
  if (clean.includes('194I') || clean.includes('394I')) {
    if (clean.includes('(A)') || clean.includes('PLANT')) return '2%';
    return '10%';
  }

  // 8. Section 194J / 394J (FTS 2% vs Professional/Royalty/Director 10%)
  if (clean.includes('194J') || clean.includes('394J')) {
    if (clean.includes('(A)') || clean.includes('TECHNICAL')) return '2%';
    return '10%';
  }

  // 9. E-Commerce 194O & Goods 194Q (0.1%) & Crypto 194S (1%)
  if (clean.includes('194O') || clean.includes('394O') || clean.includes('194Q') || clean.includes('394Q')) {
    return '0.1%';
  }
  if (clean.includes('194S') || clean.includes('394S')) return '1%';

  // 10. 10% Sections (193, 194, 194A, 194EE, 194IC, 194K, 194LA, 194LBA, 194LBB, 194LBC, 194R, 194T)
  if (
    clean === '193' || clean === '393' ||
    clean === '194' || clean === '394' ||
    clean === '194A' || clean === '394A' ||
    clean === '194EE' || clean === '394EE' ||
    clean === '194IC' || clean === '394IC' ||
    clean === '194K' || clean === '394K' ||
    clean === '194LA' || clean === '394LA' ||
    clean.includes('194LB') || clean.includes('394LB') ||
    clean === '194R' || clean === '394R' ||
    clean === '194T' || clean === '394T'
  ) {
    if (clean === '194LB' || clean === '394LB' || clean === '194LC' || clean === '394LC' || clean === '194LD' || clean === '394LD') {
      return '5%';
    }
    return '10%';
  }

  // 11. Non-Resident 27Q (194E, 195, 196A, 196B, 196C, 196D)
  if (clean === '194E' || clean === '394E' || clean === '195' || clean === '395' || clean === '196A' || clean === '396A' || clean === '196D' || clean === '396D') {
    return '20%';
  }
  if (clean === '196B' || clean === '396B') return '12.5%';
  if (clean === '196C' || clean === '396C') return '10%';

  // 12. 194N Cash Withdrawal
  if (clean === '194N' || clean === '394N') return '2%';

  // 13. TCS Section 206C / 406C
  if (clean.includes('206C') || clean.includes('406C')) {
    if (clean.includes('(1H)') || clean.includes('GOODS')) return '0.1%';
    if (clean.includes('(1F)') || clean.includes('VEHICLE')) return '1%';
    if (clean.includes('(1G)') || clean.includes('LRS')) return '5%';
    if (clean.includes('(1C)') || clean.includes('MINING')) return '2%';
    return '1%';
  }

  // Fallback to section default rate in MASTER_SECTION_DATABASE
  const entry = MASTER_SECTION_DATABASE.find(
    (e) =>
      e.oldCode.toUpperCase() === clean ||
      e.newCode.toUpperCase() === clean
  );
  if (entry && entry.defaultRate) {
    return entry.defaultRate;
  }
  return '10%';
}

/**
 * Computes total challan deposit (TDS + Surcharge + Cess + Interest + Sec 234E Fee, or fallback to total)
 */
export function calcTotalTaxAmount(c: Partial<ChallanRow> | undefined): number {
  if (!c) return 0;
  const p = (v: any) => Number(String(v || '0').replace(/,/g, '')) || 0;
  const breakdown = p(c.tdsAmt) + p(c.surch) + p(c.cess) + p(c.interest) + p(c.fee234e);
  const explicitTotal = p(c.total);
  return Math.max(breakdown, explicitTotal);
}

/**
 * Calculates total allocated amount mapped to a specific challan from deductee records
 */
export function calcSingleChallanAllocated(
  challanId: string,
  challanNo: string | undefined,
  deductees: DeducteeRow[]
): number {
  if (!deductees || deductees.length === 0) return 0;
  return deductees.reduce((sum, d) => {
    const isMapped =
      (d.challanMapping && d.challanMapping === challanId) ||
      (challanNo && d.challanMapping === challanNo) ||
      (challanNo && d.challanMapping?.includes(challanNo));
    if (!isMapped) return sum;
    const tax = Number(String(d.tdsDeducted || '0').replace(/,/g, '')) || 0;
    return sum + tax;
  }, 0);
}

export interface ChallanValidationResult {
  isCompliant: boolean;
  errors: string[];
  warnings: string[];
  allocated: number;
  balance: number;
  fieldErrors: Record<string, string>;
}

/**
 * Independent Challan Validation System
 */
export function validateSingleChallan(
  c: ChallanRow,
  fy: string,
  is2025: boolean,
  otherChallans: ChallanRow[] = [],
  deductees: DeducteeRow[] = []
): ChallanValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fieldErrors: Record<string, string> = {};

  // 1. Financial Year validation
  if (!fy) {
    errors.push('Please select Financial Year.');
    fieldErrors['fy'] = 'Please select Financial Year.';
  }

  // 2. BSR Code validation (7 numeric digits)
  const bsrClean = (c.bsr || '').trim();
  if (!bsrClean) {
    errors.push('BSR Code is required.');
    fieldErrors['bsr'] = 'BSR Code is required.';
  } else if (!/^\d{7}$/.test(bsrClean)) {
    errors.push('Invalid BSR Code (7 numeric digits required).');
    fieldErrors['bsr'] = 'Invalid BSR Code.';
  }

  // 3. Challan Serial Number (Mandatory; validate format, typically 1 to 5 digits)
  const cNoClean = (c.challanNo || '').trim();
  if (!cNoClean) {
    errors.push('Challan Serial Number is required.');
    fieldErrors['challanNo'] = 'Challan Serial Number is required.';
  } else if (!/^\d{1,5}$/.test(cNoClean)) {
    errors.push('Invalid Challan Serial Number (numeric digits required).');
    fieldErrors['challanNo'] = 'Invalid Challan Serial Number.';
  }

  // 4. Challan Date validation
  if (!c.date) {
    errors.push('Challan Date is required.');
    fieldErrors['date'] = 'Challan Date is required.';
  } else {
    // Check if Challan Date aligns with the Financial Year
    const startYear = parseInt(fy, 10);
    if (!isNaN(startYear)) {
      const minDate = `${startYear}-04-01`;
      const maxDate = `${startYear + 1}-05-07`; // Allow grace period for deposit
      if (c.date < minDate || c.date > maxDate) {
        warnings.push('Challan Date does not match Financial Year.');
        fieldErrors['date'] = 'Challan Date does not match Financial Year.';
      }
    }
  }

  // 5. Section Code validation against active regime
  if (!c.section) {
    errors.push('Section Code is required.');
    fieldErrors['section'] = 'Section Code is required.';
  } else {
    const secVal = validateSectionForRegime(c.section, is2025);
    if (!secVal.isCompliant) {
      errors.push(`Section Code does not match the selected Tax Act: ${secVal.message}`);
      fieldErrors['section'] = 'Section Code does not match the selected Tax Act.';
    }
  }

  // 6. Bank Name validation
  if (!c.bankName) {
    warnings.push('Please select Bank Name.');
    fieldErrors['bankName'] = 'Please select Bank Name.';
  }

  // 7. Challan Amount validation (> 0)
  const totalNum =
    Number(String(c.total || '0').replace(/,/g, '')) ||
    (Number(String(c.tdsAmt || '0').replace(/,/g, '')) +
      Number(String(c.surch || '0').replace(/,/g, '')) +
      Number(String(c.cess || '0').replace(/,/g, '')) +
      Number(String(c.interest || '0').replace(/,/g, '')) +
      Number(String(c.fee234e || '0').replace(/,/g, '')));

  if (totalNum <= 0) {
    errors.push('Challan Amount must be greater than zero.');
    fieldErrors['total'] = 'Challan Amount must be greater than zero.';
  }

  // 8. Duplicate Challan Entry check
  if (bsrClean && cNoClean && c.date) {
    const isDup = otherChallans.some(
      (oc) =>
        oc.id !== c.id &&
        (oc.bsr || '').trim() === bsrClean &&
        (oc.challanNo || '').trim() === cNoClean &&
        oc.date === c.date
    );
    if (isDup) {
      errors.push('Duplicate Challan Entry.');
      fieldErrors['challanNo'] = 'Duplicate Challan Entry.';
    }
  }

  // 9. Payment Status validation
  if (c.status === 'Paid') {
    if (!bsrClean || !c.date || totalNum <= 0) {
      errors.push('Challan cannot be marked Paid without valid payment details.');
      fieldErrors['status'] = 'Payment details incomplete.';
    }
  }

  // 10. Balance & Deductee allocation validation
  const allocated = calcSingleChallanAllocated(c.id, c.challanNo, deductees);
  const balance = totalNum - allocated;
  if (allocated > totalNum && totalNum > 0) {
    errors.push(`Available Challan Balance is insufficient (Allocated ₹${allocated} exceeds Challan total ₹${totalNum}).`);
    fieldErrors['balance'] = 'Available Challan Balance is insufficient.';
  }

  return {
    isCompliant: errors.length === 0,
    errors,
    warnings,
    allocated,
    balance,
    fieldErrors,
  };
}

export interface DeducteeValidationResult {
  isCompliant: boolean;
  errors: string[];
  warnings: string[];
  linkedChallan?: ChallanRow;
  fieldErrors: Record<string, string>;
}

/**
 * Independent Deductee Records Validation System
 */
export function validateSingleDeductee(
  d: DeducteeRow,
  is2025: boolean,
  challans: ChallanRow[] = [],
  otherDeductees: DeducteeRow[] = []
): DeducteeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fieldErrors: Record<string, string> = {};

  // 1. Deductee Name
  if (!d.name || !d.name.trim()) {
    errors.push('Please enter Deductee Name.');
    fieldErrors['name'] = 'Please enter Deductee Name.';
  }

  // 2. Deductee Type
  if (!d.deducteeType) {
    errors.push('Please select Deductee Type.');
    fieldErrors['deducteeType'] = 'Please select Deductee Type.';
  }

  // 3. PAN validation & status
  const panClean = (d.pan || '').trim().toUpperCase();
  if (d.panStatus === 'PAN Not Available') {
    // Allowed, but must carry 20% rate
    const rNum = parseFloat(String(d.rate || '0').replace(/%/g, ''));
    if (rNum < 20) {
      warnings.push('PAN Not Available requires penal rate of at least 20% under Sec 206AA.');
      fieldErrors['rate'] = 'Higher rate required for PAN Not Available.';
    }
  } else {
    if (!panClean) {
      errors.push('PAN is required.');
      fieldErrors['pan'] = 'PAN is required.';
    } else if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(panClean)) {
      errors.push('Invalid PAN Format (ABCDE1234F).');
      fieldErrors['pan'] = 'Invalid PAN Format.';
    }
  }

  // 4. Section Code validation against active Tax Act
  if (!d.section) {
    errors.push('Section Code is required.');
    fieldErrors['section'] = 'Section Code is required.';
  } else {
    const secVal = validateSectionForRegime(d.section, is2025);
    if (!secVal.isCompliant) {
      errors.push(`Section Code is not applicable for the selected Tax Act: ${secVal.message}`);
      fieldErrors['section'] = 'Section Code is not applicable for the selected Tax Act.';
    }
  }

  // 5. Nature of Payment
  if (!d.natureOfPayment && !getNatureOfPaymentForSection(d.section)) {
    warnings.push('Nature of Payment is missing.');
    fieldErrors['natureOfPayment'] = 'Nature of Payment is missing.';
  }

  // 6. Amount Paid/Credited
  const amtPaid = Number(String(d.amountPaid || '0').replace(/,/g, '')) || 0;
  if (amtPaid <= 0) {
    errors.push('Amount Paid/Credited must be greater than zero.');
    fieldErrors['amountPaid'] = 'Amount Paid/Credited must be greater than zero.';
  }

  // 7. TDS Rate
  if (!d.rate || !d.rate.trim()) {
    errors.push('TDS Rate could not be determined.');
    fieldErrors['rate'] = 'TDS Rate could not be determined.';
  }

  // 8. TDS Amount calculation check
  const tdsDeducted = Number(String(d.tdsDeducted || '0').replace(/,/g, '')) || 0;
  if (tdsDeducted <= 0 && d.deductionType !== 'Nil Rate') {
    errors.push('TDS Deducted must be greater than zero unless Nil Rate is selected.');
    fieldErrors['tdsDeducted'] = 'TDS Amount required.';
  }

  // 9. Lower deduction certificate check
  if (d.lowerDeductionCert === 'Yes') {
    if (!d.certNo || !d.certNo.trim()) {
      errors.push('Certificate Details are invalid: certificate number required.');
      fieldErrors['certNo'] = 'Certificate Details are invalid.';
    }
  }

  // 10. Challan Mapping Check
  let linkedChallan: ChallanRow | undefined = undefined;
  if (!d.challanMapping) {
    warnings.push('Please select a valid Challan to link this deduction.');
    fieldErrors['challanMapping'] = 'Please select a valid Challan.';
  } else {
    linkedChallan = challans.find(
      (c) => c.id === d.challanMapping || c.challanNo === d.challanMapping
    );
    if (!linkedChallan && challans.length > 0) {
      warnings.push('Linked Challan was not found in Challan Details.');
      fieldErrors['challanMapping'] = 'Invalid Challan reference.';
    }
  }

  // 11. Duplicate deductee record check
  if (panClean && d.paymentDate && amtPaid > 0) {
    const isDup = otherDeductees.some(
      (od) =>
        od.id !== d.id &&
        (od.pan || '').trim().toUpperCase() === panClean &&
        od.section === d.section &&
        od.paymentDate === d.paymentDate &&
        (Number(String(od.amountPaid || '0').replace(/,/g, '')) || 0) === amtPaid
    );
    if (isDup) {
      warnings.push('Deductee Record Already Exists.');
      fieldErrors['pan'] = 'Deductee Record Already Exists.';
    }
  }

  return {
    isCompliant: errors.length === 0,
    errors,
    warnings,
    linkedChallan,
    fieldErrors,
  };
}

export interface FilingNoteTemplate {
  id: string;
  label: string;
  target: 'remarks' | 'notes';
  text: string;
}

export const FILING_NOTE_TEMPLATES: FilingNoteTemplate[] = [
  {
    id: 'on_time',
    label: '✓ Paid & Filed On Time',
    target: 'remarks',
    text: 'All TDS deductions deposited on or before the 7th of succeeding month via e-tax payment; statement filed on time under standard guidelines with zero interest or fee.',
  },
  {
    id: 'delayed_challan',
    label: '⚠️ Delayed Deposit u/s 201(1A)',
    target: 'remarks',
    text: 'Challan deposited with delay. Statutory interest of 1.5% per month or part of a month u/s 201(1A) calculated and deposited under Minor Head 200/400.',
  },
  {
    id: 'late_fee_234e',
    label: '🚨 Late Fee u/s 234E Paid',
    target: 'remarks',
    text: 'Late filing fee under Section 234E at ₹200/day for default period included and paid in challan prior to statement upload on TRACES.',
  },
  {
    id: 'nil_return',
    label: '⚪ Nil TDS Return',
    target: 'remarks',
    text: 'Nil return filed. No deductee transaction exceeded statutory thresholds under applicable sections for this quarter.',
  },
  {
    id: 'sec_197_cert',
    label: '📜 Lower Deduction u/s 197',
    target: 'remarks',
    text: 'TDS deducted at lower / nil rate pursuant to valid certificate issued under Section 197 by Jurisdictional Assessing Officer; certificate details verified.',
  },
  {
    id: 'form16_gen',
    label: '📋 Form 16 / 16A Generated',
    target: 'notes',
    text: 'Quarterly return accepted at TRACES with RRR Token. Form 16/16A TDS certificates downloaded, digitally signed, and dispatched to all deductees within 15 days.',
  },
  {
    id: 'correction_c3',
    label: '🔄 Correction Statement C3/C5',
    target: 'notes',
    text: 'Correction statement filed to rectify deductee PANs and map unconsumed challans following TRACES defaults memo. Justification report reviewed.',
  },
  {
    id: 'audit_verified',
    label: '🛡️ Audit Checklist Completed',
    target: 'notes',
    text: 'Internal compliance audit checklist verified: BSR codes cross-checked with bank counterfoils, PANs authenticated on e-Filing portal, zero short deduction demand.',
  },
  {
    id: 'within_due_date',
    label: '✅ Return Filed Within Due Date',
    target: 'remarks',
    text: 'Return filed within the statutory due date. All challans and deductee entries reconciled prior to submission.',
  },
  {
    id: 'after_due_date',
    label: '⏰ Return Filed After Due Date',
    target: 'remarks',
    text: 'Return filed after the statutory due date; applicable Section 234E late filing fees and interest computed and discharged.',
  },
  {
    id: 'challan_completed',
    label: '💳 Challan Payment Completed',
    target: 'remarks',
    text: 'Challan payment completed through authorized bank / TIN-FC with verified BSR code and Challan Serial Number.',
  },
  {
    id: 'interest_payable',
    label: '📊 Interest Payable',
    target: 'remarks',
    text: 'Statutory interest under Section 201(1A) / 2025 Act equivalent calculated at applicable monthly rate and allocated to challan.',
  },
  {
    id: 'challan_mismatch',
    label: '⚠️ Challan Mismatch',
    target: 'notes',
    text: 'Challan amount or BSR/CSI mismatch noticed against OLTAS / TRACES record. Pending verification and correction.',
  },
  {
    id: 'deductee_pending',
    label: '📋 Deductee Details Pending',
    target: 'notes',
    text: 'Awaiting missing deductee PAN / address / invoice details from client accounting team before final validation.',
  },
  {
    id: 'successfully_processed',
    label: '🏛️ Return Successfully Processed',
    target: 'notes',
    text: 'Return processed at CPC-TDS / TRACES without defaults. Conso file & Form 16/16A download enabled.',
  },
  {
    id: 'dept_recon_pending',
    label: '🔍 Department Data Recon Pending',
    target: 'notes',
    text: 'Department Form 26AS / AIS / TIS reconciliation pending verification against client books of account.',
  },
];

/**
 * Calculates Challan Payment Delay & Statutory Interest u/s 201(1A) or 2025 Act equivalent:
 * - Delay in deposit: 1.5% per month (or part of month) from date of deduction to date of deposit
 * - Statutory deposit due date: 7th of succeeding month (30th April for March)
 */
export function calcChallanDelayInterest(
  deductionDateStr: string,
  depositDateStr: string,
  taxAmount: number,
  options?: { ratePerMonth?: number; is2025?: boolean }
): {
  isDelayed: boolean;
  statutoryDueDate: string;
  monthsOfDelay: number;
  ratePerMonth: number;
  interestDue: number;
  explanation: string;
} {
  const ratePerMonth = options?.ratePerMonth ?? 1.5;
  if (!deductionDateStr) {
    return {
      isDelayed: false,
      statutoryDueDate: '',
      monthsOfDelay: 0,
      ratePerMonth,
      interestDue: 0,
      explanation: 'Enter deduction date to calculate challan timeline',
    };
  }

  const dDate = new Date(deductionDateStr + 'T00:00:00Z');
  if (isNaN(dDate.getTime())) {
    return {
      isDelayed: false,
      statutoryDueDate: '',
      monthsOfDelay: 0,
      ratePerMonth,
      interestDue: 0,
      explanation: 'Invalid deduction date',
    };
  }

  const dYear = dDate.getUTCFullYear();
  const dMonth = dDate.getUTCMonth(); // 0-11

  // Statutory due date is 7th of next month, except for March (which is 30th April)
  let dueYear = dYear;
  let dueMonth = dMonth + 1;
  let dueDay = 7;
  if (dMonth === 2) {
    dueMonth = 3; // April
    dueDay = 30;
  } else if (dueMonth > 11) {
    dueYear += 1;
    dueMonth = 0;
  }
  const statutoryDueDate = iso(dueYear, dueMonth + 1, dueDay);

  const actualDeposit = depositDateStr || todayISO();
  const depDate = new Date(actualDeposit + 'T00:00:00Z');

  if (actualDeposit <= statutoryDueDate) {
    return {
      isDelayed: false,
      statutoryDueDate,
      monthsOfDelay: 0,
      ratePerMonth,
      interestDue: 0,
      explanation: `Deposited on or before statutory due date (${fmtD(statutoryDueDate)})`,
    };
  }

  let months = (depDate.getUTCFullYear() - dYear) * 12 + (depDate.getUTCMonth() - dMonth);
  if (depDate.getUTCDate() > dDate.getUTCDate() || months === 0) {
    months += 1;
  }
  months = Math.max(1, months);

  const interestDue = Math.round(taxAmount * (ratePerMonth / 100) * months);
  const actRef = options?.is2025 ? 'Income-tax Act, 2025 (Corresponding Interest Provision)' : 'Sec 201(1A)(ii) IT Act 1961';

  return {
    isDelayed: true,
    statutoryDueDate,
    monthsOfDelay: months,
    ratePerMonth,
    interestDue,
    explanation: `Delayed by ${months} month(s) (${actRef} @ ${ratePerMonth}%/mo) from deduction date ${fmtD(deductionDateStr)} (Due: ${fmtD(statutoryDueDate)})`,
  };
}

/**
 * Calculates Late Filing Fee under Section 234E / 2025 Act & Penalty u/s 271H:
 * - Rs. 200 per day of default (configurable) capped at total TDS/TCS for the return
 */
export function calcLateFilingFee(
  dueDateStr: string,
  filedDateStr: string,
  taxAmount: number,
  options?: { feePerDay?: number; is2025?: boolean }
): {
  isLate: boolean;
  daysLate: number;
  feePerDay: number;
  fee234e: number;
  isCapped: boolean;
  penalty271hApplicable: boolean;
  explanation: string;
} {
  const feePerDay = options?.feePerDay ?? 200;
  if (!dueDateStr) {
    return {
      isLate: false,
      daysLate: 0,
      feePerDay,
      fee234e: 0,
      isCapped: false,
      penalty271hApplicable: false,
      explanation: 'No due date defined',
    };
  }

  const effectiveFiledDate = filedDateStr || todayISO();
  const daysDiff = diff(effectiveFiledDate, dueDateStr);

  if (daysDiff <= 0) {
    return {
      isLate: false,
      daysLate: 0,
      feePerDay,
      fee234e: 0,
      isCapped: false,
      penalty271hApplicable: false,
      explanation: 'Filed on or before statutory due date',
    };
  }

  const rawFee = daysDiff * feePerDay;
  const isCapped = taxAmount > 0 && rawFee > taxAmount;
  const fee234e = taxAmount > 0 ? Math.min(rawFee, taxAmount) : rawFee;
  const penalty271hApplicable = daysDiff > 365;
  const actTag = options?.is2025 ? '2025 Act Late Fee' : 'Sec 234E';

  return {
    isLate: true,
    daysLate: daysDiff,
    feePerDay,
    fee234e,
    isCapped,
    penalty271hApplicable,
    explanation: `Delayed by ${daysDiff} day(s) beyond statutory due date ${fmtD(dueDateStr)}. ${actTag} @ Rs. ${feePerDay}/day${isCapped ? ' (Capped at TDS amount)' : ''}`,
  };
}

/**
 * Validates TAN format in real-time
 */
export const validateTan = (tan: string | undefined): { isValid: boolean; message: string } => {
  if (!tan) return { isValid: false, message: 'TAN is required' };
  const trimmed = tan.trim().toUpperCase();
  if (trimmed.length !== 10) {
    return { isValid: false, message: `TAN must be 10 characters (currently ${trimmed.length})` };
  }
  const isOk = /^[A-Z]{4}\d{5}[A-Z]$/.test(trimmed);
  if (!isOk) {
    return {
      isValid: false,
      message: 'Invalid TAN format. Must be 4 letters, 5 digits, 1 letter (e.g. MUMB12345E)',
    };
  }
  return { isValid: true, message: 'Valid TAN format' };
};

export interface DateValidationResult {
  hasErrors: boolean;
  hasWarnings: boolean;
  messages: string[];
}

/**
 * Validates dates in real-time across the filing timeline
 */
export function validateFilingDates(params: {
  dueDate: string;
  prepDate: string;
  filedDate: string;
  deductionDate?: string;
  challanDate?: string;
}): DateValidationResult {
  const messages: string[] = [];
  let hasErrors = false;
  let hasWarnings = false;

  const today = todayISO();
  const isIso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

  if (params.prepDate && !isIso(params.prepDate)) {
    messages.push('Preparation date is not a valid date format');
    hasErrors = true;
  }
  if (params.filedDate && !isIso(params.filedDate)) {
    messages.push('Filing date is not a valid date format');
    hasErrors = true;
  }
  if (params.dueDate && !isIso(params.dueDate)) {
    messages.push('Due date is not a valid date format');
    hasErrors = true;
  }

  // Prepared vs Filed
  if (params.prepDate && params.filedDate && params.filedDate < params.prepDate) {
    messages.push(`Filing date (${fmtD(params.filedDate)}) cannot be earlier than preparation date (${fmtD(params.prepDate)})`);
    hasErrors = true;
  }

  // Future filing
  if (params.filedDate && params.filedDate > today) {
    messages.push(`Filing date (${fmtD(params.filedDate)}) cannot be in the future`);
    hasErrors = true;
  }

  // Challan vs Deduction
  if (params.deductionDate && params.challanDate && params.challanDate < params.deductionDate) {
    messages.push(`Challan deposit date (${fmtD(params.challanDate)}) cannot precede deduction date (${fmtD(params.deductionDate)})`);
    hasWarnings = true;
  }

  return { hasErrors, hasWarnings, messages };
}

export const DKEYS: (keyof Deductor)[] = [
  'code', 'short', 'name', 'tan', 'pan', 'email', 'address',
  'accName', 'accPhone', 'rpName', 'rpDesig', 'rpPhone', 'rpPan',
  'rpEmail', 'rpAddress', 'eUser', 'ePwd', 'tUser', 'tPwd',
  'entityType', 'gstin', 'cin', 'msmeTag'
];

export const normDed = (d: Partial<Deductor>): Deductor => {
  const o: Record<string, string> = {};
  DKEYS.forEach((k) => {
    o[k] = d && d[k] != null ? String(d[k]) : '';
  });
  return o as unknown as Deductor;
};

export const CURRENT_APP_VERSION = '4.2.0';

export const defaultSuiteVersions = (): Record<UpdateSuiteScope, string> => ({
  'GST Suite': '4.2.0',
  'Income Tax & ITR Suite': '4.2.0',
  'TDS/TCS Suite': '4.2.0',
  'Accounting & Bank Reconciliation Suite': '4.2.0',
  'Common Utilities & Maintenance Suite': '4.2.0',
  'Centralized Master Data': '4.2.0',
});

export const defaultUpdatePolicy = (): UpdateSettingsPolicy => ({
  autoCheckUpdates: true,
  autoDownloadUpdates: false,
  autoInstallNonStatutory: false,
  autoApplyVerifiedStatutory: false,
  requireApprovalTaxRates: true,
  requireApprovalSectionCodes: true,
  requireApprovalAccountingRules: true,
  requireApprovalDbChanges: true,
  requireApprovalMajorUpdates: true,
  monitoringFrequency: 'Daily',
  trustedUpdateServerUrl: 'https://updates.taxmasterpro.local/v1',
});

export const defaultAppSettings = (fy: string) => ({
  activeFy: fy,
  activeTy: tyOf(fy),
  dueDateAlertThresholdDays: 15 as const,
  dscExpiryAlertDays: [30, 15, 7, 3],
  emailReminderSignature: 'Regards,\nTax Compliance Team',
  emailAlertsEnabled: true,
  smtpConfigured: false,
  defaultRetentionYears: 8,
  autoBackupBeforeRestore: true,
  pdfHeaderSubtitle: 'TAXMASTER PRO · Statutory Compliance Dossier',
  pdfIncludeSignatureBlock: true,
  sec234eDailyFee: 200,
  interest201RateMonthly: 1.5,
  portalTimeoutSec: 6,
  updatePolicy: defaultUpdatePolicy(),
});

export function buildBaselineStatutoryRuleVersions(): StatutoryRuleVersion[] {
  return [
    {
      id: 'rule-1961-194c',
      act: 'Income-tax Act, 1961',
      rule: 'Rule 30 / Rule 31A',
      section: '194C',
      form: 'Form 26Q',
      notification: 'CBDT Circular 24/2024',
      circular: 'XVII-B Contractors',
      statutoryRate: '1% (Ind/HUF) · 2% (Others)',
      dueDate: '31-Jul / 31-Oct / 31-Jan / 31-May',
      validationRule: 'Single ₹30,000 / Aggregate ₹1,00,000',
      effectiveDate: '1962-04-01',
      fy: '2025-26',
      ay: '2026-27',
      ty: 'N/A',
      sourceWebsite: 'https://www.incometaxindia.gov.in/',
      sourceDocument: 'Income-tax Act, 1961 Chapter XVII-B',
      updateVersion: '4.2.0',
      verificationStatus: 'Historical Archive',
      suite: 'TDS/TCS Suite',
    },
    {
      id: 'rule-2025-394c',
      act: 'Income-tax Act, 2025',
      rule: 'IT Rules 2025 Schedule IV',
      section: '394C',
      form: 'Form 140 (26Q)',
      notification: 'DTC Sec 394C Commencement Notification',
      circular: 'Chapter XIV-B Contractual Payments',
      statutoryRate: '1% (Ind/HUF) · 2% (Others) · 20% (No PAN)',
      dueDate: '31-Jul / 31-Oct / 31-Jan / 31-May',
      validationRule: 'Prohibits mixing 194C & 394C in TY 2026-27+',
      effectiveDate: '2026-04-01',
      fy: '2026-27',
      ay: '2027-28',
      ty: '2026-27',
      sourceWebsite: 'https://www.incometax.gov.in/',
      sourceDocument: 'Income-tax Act, 2025 Section 394C',
      updateVersion: '4.2.0',
      verificationStatus: 'Verified',
      suite: 'TDS/TCS Suite',
    },
    {
      id: 'rule-2025-394j',
      act: 'Income-tax Act, 2025',
      rule: 'IT Rules 2025',
      section: '394J(a) / 394J(b)',
      form: 'Form 140 (26Q)',
      notification: 'CBDT Notification 2025/Sec-394J',
      circular: 'FTS (2%) & Professional Fees (10%)',
      statutoryRate: '2% (Technical) · 10% (Professional)',
      dueDate: 'Quarterly Form 140',
      validationRule: 'Threshold ₹30,000 (Exempt Director Fees)',
      effectiveDate: '2026-04-01',
      fy: '2026-27',
      ay: '2027-28',
      ty: '2026-27',
      sourceWebsite: 'https://www.incometaxindia.gov.in/',
      sourceDocument: 'CBDT Technical/Professional Guidelines',
      updateVersion: '4.2.0',
      verificationStatus: 'Verified',
      suite: 'Income Tax & ITR Suite',
    },
    {
      id: 'rule-gst-16-2aa',
      act: 'CGST Act, 2017',
      rule: 'CGST Rule 36(4) & 88D',
      section: 'Sec 16(2)(aa) / 37 / 39',
      form: 'GSTR-1 / GSTR-2B / GSTR-3B',
      notification: 'CBIC Notification 20/2024-CT',
      circular: 'GSTR-2B Auto-Drafted ITC Match',
      statutoryRate: '5% / 12% / 18% / 28%',
      dueDate: '11th (GSTR-1) · 20th (GSTR-3B)',
      validationRule: 'IMS / GSTR-2B strict ITC ceiling check',
      effectiveDate: '2024-11-01',
      fy: '2026-27',
      ay: '2027-28',
      ty: '2026-27',
      sourceWebsite: 'https://www.gst.gov.in/',
      sourceDocument: 'GSTN Advisory & CBIC Schema v3',
      updateVersion: '4.2.0',
      verificationStatus: 'Verified',
      suite: 'GST Suite',
    },
    {
      id: 'rule-acct-icai-msme',
      act: 'ICAI Accounting Standards & RBI Guidelines',
      rule: 'AS 1 / Ind AS 107 / Sec 43B(h)',
      section: 'Schedule III & MSME Disclosure',
      form: 'Bank Recon & Trial Balance',
      notification: 'ICAI Guidance Note 2025 & RBI Master Direction',
      circular: '15/45-Day MSME Payable & Bank Ageing',
      statutoryRate: 'MSME Interest @ 3x RBI Bank Rate',
      dueDate: 'Continuous / Monthly Close',
      validationRule: 'Separate Micro/Small enterprise overdue ageing',
      effectiveDate: '2025-04-01',
      fy: '2026-27',
      ay: '2027-28',
      ty: '2026-27',
      sourceWebsite: 'https://www.icai.org/',
      sourceDocument: 'ICAI Financial Reporting & RBI Recon Guidelines',
      updateVersion: '4.2.0',
      verificationStatus: 'Verified',
      suite: 'Accounting & Bank Reconciliation Suite',
    },
    {
      id: 'rule-mca-v3-roc',
      act: 'Companies Act, 2013',
      rule: 'Companies (Filing) Rules, 2014',
      section: 'Sec 92 / 137 / 139',
      form: 'AOC-4 / MGT-7 / ADT-1 / MSME-1',
      notification: 'MCA V3 Portal Filing Advisory',
      circular: 'XBRL & Half-Yearly MSME Return',
      statutoryRate: 'Additional Fee ₹100/day on Delay',
      dueDate: '30d / 60d from AGM · 30-Apr / 31-Oct',
      validationRule: 'Mandatory SRN & DSC Class 3 validation',
      effectiveDate: '2025-07-01',
      fy: '2026-27',
      ay: '2027-28',
      ty: '2026-27',
      sourceWebsite: 'https://www.mca.gov.in/',
      sourceDocument: 'MCA V3 Technical Release Notes',
      updateVersion: '4.2.0',
      verificationStatus: 'Verified',
      suite: 'Common Utilities & Maintenance Suite',
    },
  ];
}

export function buildDefaultStatutoryChecklists(): StatutoryChecklistTask[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'chk-gst-1',
      returnCategory: 'GST',
      returnSubType: 'GSTR-1',
      title: 'Reconcile Outward Supplies (B2B/B2C/Exports) with Sales Register',
      description: 'Verify HSN summary, debit/credit notes, and e-Invoice IRN alignment before GSTR-1 lock.',
      priority: 'High',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-gst-2',
      returnCategory: 'GST',
      returnSubType: 'GSTR-2B / 3B',
      title: 'Match ITC against Auto-Drafted GSTR-2B (Sec 16(2)(aa))',
      description: 'Flag missing supplier invoices, blocked Sec 17(5) credits, and Rule 37 180-day overdue creditors.',
      priority: 'High',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-gst-3',
      returnCategory: 'GST',
      returnSubType: 'GSTR-3B',
      title: 'Verify PMT-06 Cash Ledger & Offset Electronic Credit Ledger',
      description: 'Confirm IGST-first utilization sequence and RCM tax discharge prior to GSTR-3B submission.',
      priority: 'Medium',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-it-1',
      returnCategory: 'IT',
      returnSubType: 'AIS / 26AS',
      title: 'Reconcile AIS, TIS & Form 26AS Credits with Books',
      description: 'Match SFT interest, dividend, securities, and high-value transactions against client Trial Balance.',
      priority: 'High',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-it-2',
      returnCategory: 'IT',
      returnSubType: 'ITR-1..7 / ITR-U',
      title: 'Compare Old vs New Regime (Sec 115BAC / IT Act 2025) & 234A/B/C',
      description: 'Confirm optimal regime selection, Chapter VI-A proofs, and Advance Tax / Self-Assessment challan CIN.',
      priority: 'High',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-it-3',
      returnCategory: 'IT',
      returnSubType: 'Form 3CD',
      title: 'Verify Clause 43B(h) MSME Creditors & Audit Applicability',
      description: 'Confirm micro/small enterprise 15/45-day payment compliance and statutory audit thresholds.',
      priority: 'Medium',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-tds-1',
      returnCategory: 'TDS',
      returnSubType: '24Q / 26Q / 27Q',
      title: 'Validate Deductee PANs & Active Act Section Codes (1961 / 2025)',
      description: 'Confirm valid 10-char PAN (20% higher rate check) and no mixing of FY 1961 vs TY 2025 sections.',
      priority: 'High',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-tds-2',
      returnCategory: 'TDS',
      returnSubType: 'Challan 281',
      title: 'Reconcile Challan BSR Code, Deposit Date & Sec 201(1A) Interest',
      description: 'Confirm OLTAS/CSI challan balance covers all mapped deductee deductions plus late fee u/s 234E.',
      priority: 'High',
      completed: false,
      updatedAt: now,
    },
    {
      id: 'chk-tds-3',
      returnCategory: 'TDS',
      returnSubType: 'FVU / 27A',
      title: 'Run Structural TXT Check & Process Final FVU via Protean Utility',
      description: 'Export NSDL caret-delimited TXT, run external Java FVU, and archive signed Form 27A receipt.',
      priority: 'Medium',
      completed: false,
      updatedAt: now,
    },
  ];
}

export const blankState = (): AppState => {
  const fy = curFY();
  return {
    schemaVersion: 5,
    firm: {
      name: '',
      tagline: 'Chartered Accountants',
      address: '',
      email: '',
      phone: '',
      frn: '',
      web: '',
      logo: '',
    },
    signer: {
      name: '',
      designation: '',
      regLabel: 'Membership / Registration No.',
      regNo: '',
      place: '',
      sigImg: '',
      showImg: true,
      showDsc: true,
      dsc: {
        holder: '',
        cls: 'Class 3',
        provider: '',
        serial: '',
        issuer: '',
        from: '',
        to: '',
      },
    },
    clients: [],
    clientGroups: [],
    clientPortalCredentials: [],
    clientChangeApprovals: [],
    clientSyncLogs: [],
    centralDocuments: [],
    documentAuditLogs: [],
    deductors: [],
    records: [],
    documents: [],
    reconItems: [],
    notices: [],
    auditLogs: [],
    gstReturns: [],
    gstRegistrations: [],
    gstBranches: [],
    gstParties: [],
    hsnSacMaster: [],
    gstChallans: [],
    gstNotices: [],
    gstImports: [],
    gstRecon: [],
    itrFilings: [],
    canonicalItrReturns: {},
    itrGapRegister: [],
    uploadedOfficialSchemas: {},
    taxComputations: [],
    itImports: [],
    documentIntelligenceRecords: [],
    documentBatches: [],
    documentErrorLogs: [],
    documentReconciliations: [],
    clientDocumentRequests: [],
    lossCarryForwards: [],
    itChallans280: [],
    itNotices: [],
    tdsCertificates: [],
    fvuRecords: [],
    tdsInvoices: [],
    tdsInvoiceDeductees: [],
    tdsInvoiceStatutoryMaster: [],
    tdsInvoiceStatutoryUpdates: [],
    ldcCertificates: [],
    unifiedChallans: [],
    challanAuditLogs: [],
    statutoryFormSchemas: [],
    form141Schedules: [],
    form142VdaEntries: [],
    tracesConsolidatedFiles: [],
    justificationReports: [],
    masterTaxReconciliationRuns: [],
    masterReconTransfers: [],
    officialPortalConfigs: [],
    dueDateCalendar: [],
    portalLogs: [],
    portalCredentials: [],
    aaConsents: [],
    customBanks: [],
    importHistory: [],
    auditClauses: [],
    msmeEntries: [],
    udinRegister: [],
    rocFilings: [],
    dscTokens: [],
    feeInvoices: [],
    clientComms: [],
    complianceTasks: [],
    complianceChecklists: buildDefaultStatutoryChecklists(),
    accountGroups: [],
    ledgerAccounts: [],
    costCentres: [],
    accountingVouchers: [],
    accountingImports: [],
    fixedAssets: [],
    proformaRecords: [],
    auditWorkpapers: [],
    payrollEmployees: [],
    payrollRuns: [],
    payrollDepartments: defaultPayrollDepartments(),
    payrollDesignations: defaultPayrollDesignations(),
    payrollOnboardingList: [],
    payrollResignations: [],
    payrollEmployeeDocs: [],
    payrollAssets: [],
    payrollAnnouncements: [],
    authLoginEvents: [],
    activeAuthSessions: [],
    failedLoginAttempts: [],
    userActivityAudit: [],
    payrollPolicyConfig: defaultPayrollPolicyConfig(),
    payrollAttendanceRecords: [],
    payrollHolidays: defaultPayrollHolidays(fy),
    payrollBiometricDevices: [],
    payrollLeaveTypes: defaultPayrollLeaveTypes(),
    payrollLeaveRequests: [],
    payrollLeaveBalances: [],
    payrollCompOffs: [],
    payrollStatutoryChallans: [],
    payrollBankBatches: [],
    payrollFnfSettlements: [],
    payrollMonthLocks: [],
    payrollTasks: [],
    payrollAppraisals: [],
    gstEInvoices: [],
    bankAccounts: [],
    bankStatementLines: [],
    bankImportBatches: [],
    bankUploadMetas: [],
    bankReconciliationSnapshots: [],
    clientLedgerMappingRules: [],
    drCrMappings: [],
    invoiceVoucherProposals: [],
    accountingAuditFindings: [],
    inventoryStockItems: [],
    accountingCompletionMetas: [],
    accountingEntries: [],
    tdsControlItems: [],
    globalForeignIncomes: [],
    residentialAssessments: [],
    ftcComputations: [],
    tpTransactions: [],
    companyTaxRecords: [],
    corporateDisallowances: [],
    boardResolutions: [],
    statutoryRegisters: [],
    statutoryRuleVersions: buildBaselineStatutoryRuleVersions(),
    updateHistory: [],
    suiteVersions: defaultSuiteVersions(),
    appVersion: CURRENT_APP_VERSION,
    appUsers: [],
    appSettings: defaultAppSettings(fy),
    backupHistory: [],
    errorLogs: [],
    noteTemplates: [...FILING_NOTE_TEMPLATES],
    governanceRoles: [],
    dashboardConfigs: {},
    dashboardTemplates: [...DEFAULT_DASHBOARD_TEMPLATES],
    dashboardConfigVersions: [],
    governanceAuditLogs: [],
    governancePolicy: defaultGovernanceSecurityPolicy(),
    ui: {
      fy,
      ty: tyOf(fy),
      yearMode: 'fy',
      suite: 'welcome',
      tab: 'home',
      gstTab: 'dashboard',
      itTab: 'dashboard',
      tdsSubView: 'welcome',
      accountingTab: 'dashboard',
      bankingTab: 'dashboard',
      proformaTab: 'catalog',
      auditTab: 'dashboard',
      payrollTab: 'dashboard',
      misTab: 'dashboard',
      globalTaxTab: 'residency',
      companyTaxTab: 'dashboard',
      utilTab: 'welcome',
      updateTab: 'overview',
      theme: 'light',
      qtab: curQ(),
      client: '',
      form: 'all',
      status: '',
      search: '',
      dsearch: '',
      showPw: false,
    },
  };
};

export function mkRec(o: Partial<FilingRecord>): FilingRecord {
  const fy = o.fy || curFY();
  const q = o.q || 'Q1';
  const r: FilingRecord = {
    id: o.id || uid(),
    code: o.code || '',
    fy,
    q,
    form: o.form || '140 (26Q)',
    due: o.due || tdsDue(q, parseInt(fy, 10), o.form || '140 (26Q)') || '',
    dueCustom: !!o.dueCustom,
    status: o.status || 'Not Started',
    prep: o.prep || '',
    filed: o.filed || '',
    ack: o.ack || '',
    remarks: o.remarks || '',
    notes: o.notes || '',
    x: o.x || {},
    challans: Array.isArray(o.challans) ? o.challans : [],
    deductees: Array.isArray(o.deductees) ? o.deductees : [],
  };
  return r;
}

export interface BuildRecurringQuarterOptions {
  template: FilingRecord;
  targetQuarters: QuarterKey[];
  targetForms?: string[];
  existingRecords: FilingRecord[];
  skipDuplicates?: boolean;
  resetSubmissionFields?: boolean;
  carrySectionAndAmounts?: boolean;
  includeRemarks?: boolean;
}

export interface BuildRecurringQuarterResult {
  created: FilingRecord[];
  skipped: Array<{ q: QuarterKey; form: string; reason: string }>;
}

/**
 * Clones a source TDS/TCS filing template across multiple quarters (and optionally forms)
 * for a deductor, recalculating statutory Rule 31A / 31AA due dates and guarding duplicates.
 */
export function buildRecurringQuarterFilings(
  opts: BuildRecurringQuarterOptions
): BuildRecurringQuarterResult {
  const {
    template,
    targetQuarters,
    targetForms,
    existingRecords,
    skipDuplicates = true,
    resetSubmissionFields = true,
    carrySectionAndAmounts = true,
    includeRemarks = false,
  } = opts;

  const formsToClone =
    targetForms && targetForms.length > 0 ? targetForms : [template.form || '140 (26Q)'];
  const quartersToClone = QK.filter((q) => targetQuarters.includes(q));
  const fy0 = parseInt(template.fy, 10) || parseInt(curFY(), 10) || 2026;

  const created: FilingRecord[] = [];
  const skipped: Array<{ q: QuarterKey; form: string; reason: string }> = [];

  for (const formStr of formsToClone) {
    for (const q of quartersToClone) {
      const duplicateExists = existingRecords.some(
        (r) =>
          r.code === template.code &&
          r.fy === template.fy &&
          r.q === q &&
          r.form === formStr
      );

      if (skipDuplicates && duplicateExists) {
        skipped.push({ q, form: formStr, reason: 'Already exists in FY register' });
        continue;
      }

      const sourceX = { ...(template.x || {}) };
      if (resetSubmissionFields) {
        sourceX.token = '';
        sourceX.fee = '';
        sourceX.challanNo = '';
        sourceX.depDate = '';
        sourceX.dedDate = '';
        sourceX.challanDelay = '0';
        sourceX.challanInt = '0';
        sourceX.filingDelay = '0';
        sourceX.lateFee234e = '0';
      }
      if (!carrySectionAndAmounts) {
        sourceX.secCode = '';
        sourceX.secRate = '';
        sourceX.amt = '';
      }

      const cloned = mkRec({
        id: `rec-${uid()}-${q.toLowerCase()}`,
        code: template.code,
        fy: template.fy,
        q,
        form: formStr,
        due: tdsDue(q, fy0, formStr),
        dueCustom: false,
        status: resetSubmissionFields ? 'Not Started' : template.status || 'Not Started',
        prep: resetSubmissionFields ? '' : template.prep || '',
        filed: resetSubmissionFields ? '' : template.filed || '',
        ack: resetSubmissionFields ? '' : template.ack || '',
        remarks: includeRemarks ? template.remarks || '' : '',
        notes: includeRemarks ? template.notes || '' : '',
        x: sourceX,
        challans: [],
        deductees: [],
      });

      created.push(cloned);
    }
  }

  return { created, skipped };
}

/**
 * Locates the most recently filed TDS/TCS return for a deductor, ordered by
 * actual filing date (desc), then FY (desc), then quarter Q4..Q1 (desc), then prep date.
 */
export function findMostRecentFiledReturn(
  deductorCode: string,
  existingRecords: FilingRecord[],
  options?: { excludeId?: string; preferredForm?: string }
): FilingRecord | null {
  const cleanCode = String(deductorCode || '').trim();
  if (!cleanCode) return null;

  const filedCandidates = (existingRecords || []).filter(
    (r) =>
      r.code === cleanCode &&
      r.status === 'Filed' &&
      (!options?.excludeId || r.id !== options.excludeId)
  );
  if (filedCandidates.length === 0) return null;

  const qOrder: Record<QuarterKey, number> = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
  const normPref = options?.preferredForm ? normalizeTdsFormName(options.preferredForm) : '';

  const sorted = [...filedCandidates].sort((a, b) => {
    const filedCmp = (b.filed || '').localeCompare(a.filed || '');
    if (filedCmp !== 0) return filedCmp;

    const fyCmp = (parseInt(b.fy, 10) || 0) - (parseInt(a.fy, 10) || 0);
    if (fyCmp !== 0) return fyCmp;

    const qCmp = (qOrder[b.q] || 0) - (qOrder[a.q] || 0);
    if (qCmp !== 0) return qCmp;

    const prepCmp = (b.prep || '').localeCompare(a.prep || '');
    if (prepCmp !== 0) return prepCmp;

    if (normPref) {
      const aMatch = normalizeTdsFormName(a.form) === normPref ? 1 : 0;
      const bMatch = normalizeTdsFormName(b.form) === normPref ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
    }
    return 0;
  });

  return sorted[0] || null;
}

export interface SmartAutoFillPayload {
  branchName: string;
  branchCode: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  bsrCode: string;
  stmt: string;
  secCode: string;
  secRate: string;
  cnt: string;
  amt: string;
}

/**
 * Extracts non-period-specific branch, contact, BSR, section, and volume defaults
 * from a deductor's most recently filed return (with deductor master fallback for missing contacts),
 * mapping section codes cleanly to the active statutory regime (IT Act 1961 vs 2025).
 */
export function buildSmartAutoFillPayload(opts: {
  sourceRecord: FilingRecord;
  deductor?: Deductor;
  targetFy: string;
  targetForm?: string;
  yearMode?: 'fy' | 'ty';
}): SmartAutoFillPayload {
  const { sourceRecord, deductor, targetFy, targetForm, yearMode = 'fy' } = opts;
  const sx = sourceRecord.x || {};
  const targetIs2025 = is2025Act(targetFy, yearMode);
  const effectiveForm = targetForm || sourceRecord.form || '140 (26Q)';
  const regimeSections = getSectionsForRegime(effectiveForm, targetIs2025);

  const mappedCode = sx.secCode ? mapSectionByRegime(sx.secCode, targetIs2025) : '';
  const matchedSec = regimeSections.find((s) => s.code === mappedCode) || regimeSections[0];

  return {
    branchName: (sx.branchName || deductor?.address || '').trim(),
    branchCode: (sx.branchCode || '').trim(),
    contactPerson: (sx.contactPerson || deductor?.rpName || deductor?.accName || '').trim(),
    contactPhone: (sx.contactPhone || deductor?.rpPhone || deductor?.accPhone || '').trim(),
    contactEmail: (sx.contactEmail || deductor?.rpEmail || deductor?.email || '').trim(),
    bsrCode: (sx.bsrCode || '').trim(),
    stmt: (sx.stmt || 'Regular').trim(),
    secCode: matchedSec ? matchedSec.code : mappedCode || sx.secCode || '',
    secRate: matchedSec && sx.secCode && matchedSec.code !== sx.secCode
      ? matchedSec.defaultRate
      : sx.secRate || matchedSec?.defaultRate || '',
    cnt: (sx.cnt || '').trim(),
    amt: (sx.amt || '').trim(),
  };
}

export interface DeductorMasterAutoFillPayload {
  deductorAddress: string;
  branchName: string;
  branchCode: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  stmt: string;
  due: string;
  secCode: string;
  secRate: string;
}

export interface DeductorMasterValidationResult {
  hasSelection: boolean;
  isComplete: boolean;
  missingFields: string[];
}

/**
 * Validates whether a Deductor Master record contains required contact & statutory
 * master fields before auto-filling a quarterly TDS/TCS return.
 */
export function validateDeductorMasterCompleteness(
  deductor?: Partial<Deductor> | null
): DeductorMasterValidationResult {
  if (!deductor || !String(deductor.code || '').trim()) {
    return { hasSelection: false, isComplete: false, missingFields: [] };
  }
  const missingFields: string[] = [];
  if (!(deductor.rpName || deductor.accName || '').trim()) {
    missingFields.push('Contact Person');
  }
  if (!(deductor.rpEmail || deductor.email || '').trim()) {
    missingFields.push('Contact Email');
  }
  if (!(deductor.rpPhone || deductor.accPhone || '').trim()) {
    missingFields.push('Mobile Number');
  }
  if (!(deductor.address || '').trim()) {
    missingFields.push('Deductor Address');
  }
  if (!(deductor.tan || '').trim()) {
    missingFields.push('TAN');
  }
  return {
    hasSelection: true,
    isComplete: missingFields.length === 0,
    missingFields,
  };
}

/**
 * Populates common filing fields (deductor contact details and basic return headers)
 * directly from saved Deductor Master data and the active statutory regime (1961 vs 2025 Act),
 * working even when the deductor has zero prior filed returns.
 */
export function buildDeductorMasterAutoFillPayload(opts: {
  deductor: Deductor;
  targetFy: string;
  targetQuarter: QuarterKey;
  targetForm: string;
  yearMode?: 'fy' | 'ty';
  currentExtra?: Record<string, string | undefined>;
  resolvedDueDate?: string;
}): DeductorMasterAutoFillPayload {
  const {
    deductor,
    targetFy,
    targetQuarter,
    targetForm,
    yearMode = 'fy',
    currentExtra = {},
    resolvedDueDate,
  } = opts;
  const targetIs2025 = is2025Act(targetFy, yearMode);
  const effectiveForm = targetForm || '140 (26Q)';
  const regimeSections = getSectionsForRegime(effectiveForm, targetIs2025);

  const curSecCode = (currentExtra.secCode || '').trim();
  const mappedCode = curSecCode ? mapSectionByRegime(curSecCode, targetIs2025) : '';
  const matchedSec = regimeSections.find((s) => s.code === mappedCode) || regimeSections[0];
  const fy0 = parseInt(targetFy, 10) || 2026;
  const computedDue = (resolvedDueDate || '').trim() || tdsDue(targetQuarter, fy0, effectiveForm);

  return {
    deductorAddress: (deductor.address || '').trim(),
    branchName: (deductor.address || deductor.short || deductor.name || '').trim(),
    branchCode: (currentExtra.branchCode || deductor.code || '').trim(),
    contactPerson: (deductor.rpName || deductor.accName || deductor.short || deductor.name || '').trim(),
    contactPhone: (deductor.rpPhone || deductor.accPhone || '').trim(),
    contactEmail: (deductor.rpEmail || deductor.email || '').trim(),
    stmt: (currentExtra.stmt || 'Regular').trim(),
    due: computedDue,
    secCode: matchedSec ? matchedSec.code : mappedCode || curSecCode,
    secRate:
      matchedSec && curSecCode && matchedSec.code !== curSecCode
        ? matchedSec.defaultRate
        : (currentExtra.secRate || matchedSec?.defaultRate || '').trim(),
  };
}

export interface SaveWithRecurringScheduleResult {
  recordsToSave: FilingRecord[];
  skippedQuarters: Array<{ q: QuarterKey; form: string; reason: string }>;
  scheduledCount: number;
}

/**
 * Coordinates saving a newly created filing record together with the rest of the
 * four quarters (Q1-Q4) of the same FY when the Recurring Rule toggle is active.
 */
export function buildSaveWithRecurringSchedule(opts: {
  primaryRecord: FilingRecord;
  recurringEnabled: boolean;
  isNew: boolean;
  existingRecords: FilingRecord[];
}): SaveWithRecurringScheduleResult {
  const { primaryRecord, recurringEnabled, isNew, existingRecords } = opts;
  if (!isNew || !recurringEnabled) {
    return {
      recordsToSave: [primaryRecord],
      skippedQuarters: [],
      scheduledCount: 0,
    };
  }

  const remainingQuarters = QK.filter((q) => q !== primaryRecord.q);
  const generated = buildRecurringQuarterFilings({
    template: primaryRecord,
    targetQuarters: remainingQuarters,
    targetForms: [primaryRecord.form || '140 (26Q)'],
    existingRecords,
    skipDuplicates: true,
    resetSubmissionFields: true,
    carrySectionAndAmounts: true,
    includeRemarks: false,
  });

  const qOrder: Record<QuarterKey, number> = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
  const recordsToSave = [primaryRecord, ...generated.created].sort(
    (a, b) => (qOrder[a.q] || 0) - (qOrder[b.q] || 0)
  );

  return {
    recordsToSave,
    skippedQuarters: generated.skipped,
    scheduledCount: generated.created.length,
  };
}

export interface FindFilingConflictsResult {
  hasConflict: boolean;
  exactMatch: FilingRecord | null;
  allMatches: FilingRecord[];
}

/**
 * Detects existing TDS/TCS filing records that share the same deductor code,
 * FY/TY, quarter, and normalized form name while excluding the current record id.
 */
export function findConflictingFilings(
  candidate: Pick<FilingRecord, 'id' | 'code' | 'fy' | 'q' | 'form'>,
  existingRecords: FilingRecord[]
): FindFilingConflictsResult {
  if (!candidate.code || !candidate.fy || !candidate.q || !candidate.form) {
    return { hasConflict: false, exactMatch: null, allMatches: [] };
  }
  const targetForm = normalizeTdsFormName(candidate.form);
  const matches = (existingRecords || []).filter(
    (r) =>
      r.id !== candidate.id &&
      r.code === candidate.code &&
      r.fy === candidate.fy &&
      r.q === candidate.q &&
      normalizeTdsFormName(r.form) === targetForm
  );
  return {
    hasConflict: matches.length > 0,
    exactMatch: matches[0] || null,
    allMatches: matches,
  };
}

export function convertAny(j: any): Partial<AppState> | null {
  if (!j || typeof j !== 'object') return null;
  if (Array.isArray(j.deductors) && Array.isArray(j.records)) {
    return {
      ...j,
      schemaVersion: typeof j.schemaVersion === 'number' ? j.schemaVersion : 5,
      clients: Array.isArray(j.clients) ? j.clients : [],
      clientGroups: Array.isArray(j.clientGroups) ? j.clientGroups : [],
      clientPortalCredentials: Array.isArray(j.clientPortalCredentials) ? j.clientPortalCredentials : [],
      clientChangeApprovals: Array.isArray(j.clientChangeApprovals) ? j.clientChangeApprovals : [],
      clientSyncLogs: Array.isArray(j.clientSyncLogs) ? j.clientSyncLogs : [],
      centralDocuments: Array.isArray(j.centralDocuments) ? j.centralDocuments : [],
      documentAuditLogs: Array.isArray(j.documentAuditLogs) ? j.documentAuditLogs : [],
      deductors: j.deductors.map(normDed),
      records: j.records.map((r: any) => mkRec(r)),
      documents: Array.isArray(j.documents) ? j.documents : [],
      reconItems: Array.isArray(j.reconItems) ? j.reconItems : [],
      notices: Array.isArray(j.notices) ? j.notices : [],
      auditLogs: Array.isArray(j.auditLogs) ? j.auditLogs : [],
      gstReturns: Array.isArray(j.gstReturns) ? j.gstReturns : [],
      gstRegistrations: Array.isArray(j.gstRegistrations) ? j.gstRegistrations : [],
      gstBranches: Array.isArray(j.gstBranches) ? j.gstBranches : [],
      gstParties: Array.isArray(j.gstParties) ? j.gstParties : [],
      hsnSacMaster: Array.isArray(j.hsnSacMaster) ? j.hsnSacMaster : [],
      gstChallans: Array.isArray(j.gstChallans) ? j.gstChallans : [],
      gstNotices: Array.isArray(j.gstNotices) ? j.gstNotices : [],
      gstImports: Array.isArray(j.gstImports) ? j.gstImports : [],
      gstRecon: Array.isArray(j.gstRecon) ? j.gstRecon : [],
      itrFilings: Array.isArray(j.itrFilings) ? j.itrFilings : [],
      canonicalItrReturns:
        j.canonicalItrReturns && typeof j.canonicalItrReturns === 'object' && !Array.isArray(j.canonicalItrReturns)
          ? j.canonicalItrReturns
          : {},
      itrGapRegister: Array.isArray(j.itrGapRegister) ? j.itrGapRegister : [],
      uploadedOfficialSchemas:
        j.uploadedOfficialSchemas && typeof j.uploadedOfficialSchemas === 'object'
          ? j.uploadedOfficialSchemas
          : {},
      taxComputations: Array.isArray(j.taxComputations) ? j.taxComputations : [],
      itImports: Array.isArray(j.itImports) ? j.itImports : [],
      lossCarryForwards: Array.isArray(j.lossCarryForwards) ? j.lossCarryForwards : [],
      itChallans280: Array.isArray(j.itChallans280) ? j.itChallans280 : [],
      itNotices: Array.isArray(j.itNotices) ? j.itNotices : [],
      tdsCertificates: Array.isArray(j.tdsCertificates) ? j.tdsCertificates : [],
      fvuRecords: Array.isArray(j.fvuRecords) ? j.fvuRecords : [],
      tdsInvoices: Array.isArray(j.tdsInvoices) ? j.tdsInvoices : [],
      tdsInvoiceDeductees: Array.isArray(j.tdsInvoiceDeductees) ? j.tdsInvoiceDeductees : [],
      tdsInvoiceStatutoryMaster: Array.isArray(j.tdsInvoiceStatutoryMaster) ? j.tdsInvoiceStatutoryMaster : [],
      tdsInvoiceStatutoryUpdates: Array.isArray(j.tdsInvoiceStatutoryUpdates) ? j.tdsInvoiceStatutoryUpdates : [],
      ldcCertificates: Array.isArray(j.ldcCertificates) ? j.ldcCertificates : [],
      unifiedChallans: Array.isArray(j.unifiedChallans) ? j.unifiedChallans : [],
      challanAuditLogs: Array.isArray(j.challanAuditLogs) ? j.challanAuditLogs : [],
      statutoryFormSchemas: Array.isArray(j.statutoryFormSchemas) ? j.statutoryFormSchemas : [],
      form141Schedules: Array.isArray(j.form141Schedules) ? j.form141Schedules : [],
      form142VdaEntries: Array.isArray(j.form142VdaEntries) ? j.form142VdaEntries : [],
      tracesConsolidatedFiles: Array.isArray(j.tracesConsolidatedFiles) ? j.tracesConsolidatedFiles : [],
      justificationReports: Array.isArray(j.justificationReports) ? j.justificationReports : [],
      masterTaxReconciliationRuns: Array.isArray(j.masterTaxReconciliationRuns) ? j.masterTaxReconciliationRuns : [],
      masterReconTransfers: Array.isArray(j.masterReconTransfers) ? j.masterReconTransfers : [],
      officialPortalConfigs: Array.isArray(j.officialPortalConfigs) ? j.officialPortalConfigs : [],
      dueDateCalendar: Array.isArray(j.dueDateCalendar) ? j.dueDateCalendar : [],
      portalLogs: Array.isArray(j.portalLogs) ? j.portalLogs : [],
      portalCredentials: Array.isArray(j.portalCredentials) ? j.portalCredentials : [],
      aaConsents: Array.isArray(j.aaConsents) ? j.aaConsents : [],
      customBanks: Array.isArray(j.customBanks) ? j.customBanks : [],
      importHistory: Array.isArray(j.importHistory) ? j.importHistory : [],
      auditClauses: Array.isArray(j.auditClauses) ? j.auditClauses : [],
      msmeEntries: Array.isArray(j.msmeEntries) ? j.msmeEntries : [],
      udinRegister: Array.isArray(j.udinRegister) ? j.udinRegister : [],
      rocFilings: Array.isArray(j.rocFilings) ? j.rocFilings : [],
      dscTokens: Array.isArray(j.dscTokens) ? j.dscTokens : [],
      feeInvoices: Array.isArray(j.feeInvoices) ? j.feeInvoices : [],
      clientComms: Array.isArray(j.clientComms) ? j.clientComms : [],
      complianceTasks: Array.isArray(j.complianceTasks) ? j.complianceTasks : [],
      complianceChecklists: Array.isArray(j.complianceChecklists) ? j.complianceChecklists : undefined,
      accountGroups: Array.isArray(j.accountGroups) ? j.accountGroups : [],
      ledgerAccounts: Array.isArray(j.ledgerAccounts) ? j.ledgerAccounts : [],
      costCentres: Array.isArray(j.costCentres) ? j.costCentres : [],
      accountingVouchers: Array.isArray(j.accountingVouchers) ? j.accountingVouchers : [],
      accountingImports: Array.isArray(j.accountingImports) ? j.accountingImports : [],
      fixedAssets: Array.isArray(j.fixedAssets) ? j.fixedAssets : [],
      proformaRecords: Array.isArray(j.proformaRecords)
        ? j.proformaRecords.map((r: any) => ({
            ...r,
            applicableAct:
              r?.applicableAct === '2025' || r?.actVersion === '2025_ACT' || r?.governingAct === 'ACT_2025'
                ? '2025'
                : '1961',
          }))
        : [],
      auditWorkpapers: Array.isArray(j.auditWorkpapers) ? j.auditWorkpapers : [],
      payrollEmployees: Array.isArray(j.payrollEmployees) ? j.payrollEmployees : [],
      payrollRuns: Array.isArray(j.payrollRuns) ? j.payrollRuns : [],
      gstEInvoices: Array.isArray(j.gstEInvoices) ? j.gstEInvoices : [],
      bankAccounts: Array.isArray(j.bankAccounts) ? j.bankAccounts : [],
      bankStatementLines: Array.isArray(j.bankStatementLines) ? j.bankStatementLines : [],
      bankImportBatches: Array.isArray(j.bankImportBatches) ? j.bankImportBatches : [],
      accountingEntries: Array.isArray(j.accountingEntries) ? j.accountingEntries : [],
      tdsControlItems: Array.isArray(j.tdsControlItems) ? j.tdsControlItems : [],
      globalForeignIncomes: Array.isArray(j.globalForeignIncomes) ? j.globalForeignIncomes : [],
      residentialAssessments: Array.isArray(j.residentialAssessments) ? j.residentialAssessments : [],
      ftcComputations: Array.isArray(j.ftcComputations) ? j.ftcComputations : [],
      tpTransactions: Array.isArray(j.tpTransactions) ? j.tpTransactions : [],
      companyTaxRecords: Array.isArray(j.companyTaxRecords) ? j.companyTaxRecords : [],
      corporateDisallowances: Array.isArray(j.corporateDisallowances) ? j.corporateDisallowances : [],
      boardResolutions: Array.isArray(j.boardResolutions) ? j.boardResolutions : [],
      statutoryRegisters: Array.isArray(j.statutoryRegisters) ? j.statutoryRegisters : [],
      statutoryRuleVersions: Array.isArray(j.statutoryRuleVersions) ? j.statutoryRuleVersions : undefined,
      updateHistory: Array.isArray(j.updateHistory) ? j.updateHistory : [],
      suiteVersions: j.suiteVersions && typeof j.suiteVersions === 'object' ? j.suiteVersions : undefined,
      appVersion: typeof j.appVersion === 'string' ? j.appVersion : undefined,
      appUsers: Array.isArray(j.appUsers) ? j.appUsers : undefined,
      appSettings: j.appSettings && typeof j.appSettings === 'object' ? j.appSettings : undefined,
      backupHistory: Array.isArray(j.backupHistory) ? j.backupHistory : [],
      errorLogs: Array.isArray(j.errorLogs) ? j.errorLogs : [],
      noteTemplates: Array.isArray(j.noteTemplates) ? j.noteTemplates : undefined,
      documentIntelligenceRecords: Array.isArray(j.documentIntelligenceRecords) ? j.documentIntelligenceRecords : [],
      documentBatches: Array.isArray(j.documentBatches) ? j.documentBatches : [],
      documentErrorLogs: Array.isArray(j.documentErrorLogs) ? j.documentErrorLogs : [],
      documentReconciliations: Array.isArray(j.documentReconciliations) ? j.documentReconciliations : [],
      clientDocumentRequests: Array.isArray(j.clientDocumentRequests) ? j.clientDocumentRequests : [],
      firm: j.firm,
      signer: j.signer,
    };
  }
  if (Array.isArray(j.deductors) && Array.isArray(j.filings)) {
    const rec: FilingRecord[] = [];
    j.filings.forEach((f: any) =>
      (f.q || []).forEach((x: any, k: number) => {
        if (!(x.form || x.ack || x.date || x.status)) return;
        rec.push(
          mkRec({
            code: f.code,
            fy: f.fy,
            q: QK[k],
            form: x.form || '',
            status: x.status || 'Not Started',
            filed: x.date || '',
            ack: x.ack || '',
          })
        );
      })
    );
    return {
      deductors: j.deductors.map(normDed),
      records: rec,
      firm: j.firm,
      signer: j.signer,
    };
  }
  if (Array.isArray(j.clients) && Array.isArray(j.records)) {
    const map: Record<string, string> = {};
    const ded = j.clients.map((c: any, i: number) => {
      const code = 'D' + pad3(i + 1);
      map[c.id] = code;
      return normDed({
        code,
        short: c.short,
        name: c.name,
        tan: c.tan,
        pan: c.pan,
      });
    });
    const rec = j.records
      .filter((r: any) => r.cat === 'tds' && map[r.clientId])
      .map((r: any) =>
        mkRec({
          code: map[r.clientId],
          fy: r.fy,
          q: r.q,
          form: r.form,
          due: r.due,
          dueCustom: r.dueCustom,
          status: r.status,
          prep: r.prep,
          filed: r.filed,
          ack: r.ack,
          remarks: r.remarks,
          x: r.x,
        })
      );
    return {
      deductors: ded,
      records: rec,
      firm: j.firm,
      signer: j.signer,
    };
  }
  return null;
}

export function hydrateAppState(raw: any): AppState {
  const b = blankState();
  if (!raw || typeof raw !== 'object') return b;
  // Spread raw first so ALL newly introduced & upgrade collections (Document Intelligence,
  // Client Completeness, Canonical ITR, Accounting Workbench, Cloud Sync, Practice Ops, etc.)
  // are preserved 100% without silent field drops.
  return migrateGovernanceState({
    ...b,
    ...raw,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 5,
    firm: Object.assign({}, b.firm, raw.firm || {}),
    signer: Object.assign({}, b.signer, raw.signer || {}, {
      dsc: Object.assign({}, b.signer.dsc, (raw.signer || {}).dsc || {}),
    }),
    clients: Array.isArray(raw.clients) ? raw.clients : [],
    clientGroups: Array.isArray(raw.clientGroups) ? raw.clientGroups : [],
    clientPortalCredentials: Array.isArray(raw.clientPortalCredentials) ? raw.clientPortalCredentials : [],
    clientChangeApprovals: Array.isArray(raw.clientChangeApprovals) ? raw.clientChangeApprovals : [],
    clientSyncLogs: Array.isArray(raw.clientSyncLogs) ? raw.clientSyncLogs : [],
    centralDocuments: Array.isArray(raw.centralDocuments) ? raw.centralDocuments : [],
    documentAuditLogs: Array.isArray(raw.documentAuditLogs) ? raw.documentAuditLogs : [],
    documentCustomFolders: Array.isArray(raw.documentCustomFolders) ? raw.documentCustomFolders : [],
    documentIntelligenceRecords: Array.isArray(raw.documentIntelligenceRecords) ? raw.documentIntelligenceRecords : [],
    documentBatches: Array.isArray(raw.documentBatches) ? raw.documentBatches : [],
    documentErrorLogs: Array.isArray(raw.documentErrorLogs) ? raw.documentErrorLogs : [],
    documentReconciliations: Array.isArray(raw.documentReconciliations) ? raw.documentReconciliations : [],
    clientDocumentRequests: Array.isArray(raw.clientDocumentRequests) ? raw.clientDocumentRequests : [],
    deductors: Array.isArray(raw.deductors) ? raw.deductors.map(normDed) : [],
    records: Array.isArray(raw.records) ? raw.records.map((r: any) => mkRec(r)) : [],
    documents: Array.isArray(raw.documents) ? raw.documents : [],
    reconItems: Array.isArray(raw.reconItems) ? raw.reconItems : [],
    notices: Array.isArray(raw.notices) ? raw.notices : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    gstReturns: Array.isArray(raw.gstReturns) ? raw.gstReturns : [],
    gstRegistrations: Array.isArray(raw.gstRegistrations) ? raw.gstRegistrations : [],
    gstBranches: Array.isArray(raw.gstBranches) ? raw.gstBranches : [],
    gstParties: Array.isArray(raw.gstParties) ? raw.gstParties : [],
    hsnSacMaster: Array.isArray(raw.hsnSacMaster) ? raw.hsnSacMaster : [],
    gstChallans: Array.isArray(raw.gstChallans) ? raw.gstChallans : [],
    gstNotices: Array.isArray(raw.gstNotices) ? raw.gstNotices : [],
    gstImports: Array.isArray(raw.gstImports) ? raw.gstImports : [],
    gstRecon: Array.isArray(raw.gstRecon) ? raw.gstRecon : [],
    itrFilings: Array.isArray(raw.itrFilings) ? raw.itrFilings : [],
    canonicalItrReturns:
      raw.canonicalItrReturns && typeof raw.canonicalItrReturns === 'object' && !Array.isArray(raw.canonicalItrReturns)
        ? raw.canonicalItrReturns
        : {},
    itrGapRegister: Array.isArray(raw.itrGapRegister) ? raw.itrGapRegister : [],
    uploadedOfficialSchemas:
      raw.uploadedOfficialSchemas && typeof raw.uploadedOfficialSchemas === 'object' && !Array.isArray(raw.uploadedOfficialSchemas)
        ? raw.uploadedOfficialSchemas
        : {},
    taxComputations: Array.isArray(raw.taxComputations) ? raw.taxComputations : [],
    itImports: Array.isArray(raw.itImports) ? raw.itImports : [],
    lossCarryForwards: Array.isArray(raw.lossCarryForwards) ? raw.lossCarryForwards : [],
    itChallans280: Array.isArray(raw.itChallans280) ? raw.itChallans280 : [],
    itNotices: Array.isArray(raw.itNotices) ? raw.itNotices : [],
    tdsCertificates: Array.isArray(raw.tdsCertificates) ? raw.tdsCertificates : [],
    fvuRecords: Array.isArray(raw.fvuRecords) ? raw.fvuRecords : [],
    tdsInvoices: Array.isArray(raw.tdsInvoices) ? raw.tdsInvoices : [],
    tdsInvoiceDeductees: Array.isArray(raw.tdsInvoiceDeductees) ? raw.tdsInvoiceDeductees : [],
    tdsInvoiceStatutoryMaster: Array.isArray(raw.tdsInvoiceStatutoryMaster) ? raw.tdsInvoiceStatutoryMaster : [],
    tdsInvoiceStatutoryUpdates: Array.isArray(raw.tdsInvoiceStatutoryUpdates) ? raw.tdsInvoiceStatutoryUpdates : [],
    ldcCertificates: Array.isArray(raw.ldcCertificates) ? raw.ldcCertificates : [],
    unifiedChallans: Array.isArray(raw.unifiedChallans) ? raw.unifiedChallans : [],
    challanAuditLogs: Array.isArray(raw.challanAuditLogs) ? raw.challanAuditLogs : [],
    statutoryFormSchemas: Array.isArray(raw.statutoryFormSchemas) ? raw.statutoryFormSchemas : [],
    form141Schedules: Array.isArray(raw.form141Schedules) ? raw.form141Schedules : [],
    form142VdaEntries: Array.isArray(raw.form142VdaEntries) ? raw.form142VdaEntries : [],
    tracesConsolidatedFiles: Array.isArray(raw.tracesConsolidatedFiles) ? raw.tracesConsolidatedFiles : [],
    justificationReports: Array.isArray(raw.justificationReports) ? raw.justificationReports : [],
    masterTaxReconciliationRuns: Array.isArray(raw.masterTaxReconciliationRuns) ? raw.masterTaxReconciliationRuns : [],
    masterReconTransfers: Array.isArray(raw.masterReconTransfers) ? raw.masterReconTransfers : [],
    officialPortalConfigs: Array.isArray(raw.officialPortalConfigs) ? raw.officialPortalConfigs : [],
    dueDateCalendar: Array.isArray(raw.dueDateCalendar) ? raw.dueDateCalendar : [],
    portalLogs: Array.isArray(raw.portalLogs) ? raw.portalLogs : [],
    portalCredentials: Array.isArray(raw.portalCredentials) ? raw.portalCredentials : [],
    aaConsents: Array.isArray(raw.aaConsents) ? raw.aaConsents : [],
    customBanks: Array.isArray(raw.customBanks) ? raw.customBanks : [],
    importHistory: Array.isArray(raw.importHistory) ? raw.importHistory : [],
    auditClauses: Array.isArray(raw.auditClauses) ? raw.auditClauses : [],
    msmeEntries: Array.isArray(raw.msmeEntries) ? raw.msmeEntries : [],
    udinRegister: Array.isArray(raw.udinRegister) ? raw.udinRegister : [],
    rocFilings: Array.isArray(raw.rocFilings) ? raw.rocFilings : [],
    dscTokens: Array.isArray(raw.dscTokens) ? raw.dscTokens : [],
    feeInvoices: Array.isArray(raw.feeInvoices) ? raw.feeInvoices : [],
    clientComms: Array.isArray(raw.clientComms) ? raw.clientComms : [],
    complianceTasks: Array.isArray(raw.complianceTasks) ? raw.complianceTasks : [],
    complianceChecklists: Array.isArray(raw.complianceChecklists)
      ? raw.complianceChecklists
      : b.complianceChecklists,
    accountGroups: Array.isArray(raw.accountGroups) ? raw.accountGroups : [],
    ledgerAccounts: Array.isArray(raw.ledgerAccounts) ? raw.ledgerAccounts : [],
    costCentres: Array.isArray(raw.costCentres) ? raw.costCentres : [],
    accountingVouchers: Array.isArray(raw.accountingVouchers) ? raw.accountingVouchers : [],
    accountingImports: Array.isArray(raw.accountingImports) ? raw.accountingImports : [],
    fixedAssets: Array.isArray(raw.fixedAssets) ? raw.fixedAssets : [],
    proformaRecords: Array.isArray(raw.proformaRecords)
      ? raw.proformaRecords.map((r: any) => ({
          ...r,
          applicableAct:
            r?.applicableAct === '2025' || r?.actVersion === '2025_ACT' || r?.governingAct === 'ACT_2025'
              ? '2025'
              : '1961',
        }))
      : [],
    auditWorkpapers: Array.isArray(raw.auditWorkpapers) ? raw.auditWorkpapers : [],
    payrollEmployees: Array.isArray(raw.payrollEmployees) ? raw.payrollEmployees : [],
    payrollRuns: Array.isArray(raw.payrollRuns) ? raw.payrollRuns : [],
    gstEInvoices: Array.isArray(raw.gstEInvoices) ? raw.gstEInvoices : [],
    gstRegisters: Array.isArray(raw.gstRegisters) ? raw.gstRegisters : [],
    gstLedgers: Array.isArray(raw.gstLedgers) ? raw.gstLedgers : [],
    itrWorkbenches: raw.itrWorkbenches && typeof raw.itrWorkbenches === 'object' ? raw.itrWorkbenches : {},
    bankAccounts: Array.isArray(raw.bankAccounts) ? raw.bankAccounts : [],
    bankStatementLines: Array.isArray(raw.bankStatementLines) ? raw.bankStatementLines : [],
    bankImportBatches: Array.isArray(raw.bankImportBatches) ? raw.bankImportBatches : [],
    bankUploadMetas: Array.isArray(raw.bankUploadMetas) ? raw.bankUploadMetas : [],
    bankReconciliationSnapshots: Array.isArray(raw.bankReconciliationSnapshots) ? raw.bankReconciliationSnapshots : [],
    clientLedgerMappingRules: Array.isArray(raw.clientLedgerMappingRules) ? raw.clientLedgerMappingRules : [],
    drCrMappings: Array.isArray(raw.drCrMappings) ? raw.drCrMappings : [],
    invoiceVoucherProposals: Array.isArray(raw.invoiceVoucherProposals) ? raw.invoiceVoucherProposals : [],
    accountingAuditFindings: Array.isArray(raw.accountingAuditFindings) ? raw.accountingAuditFindings : [],
    inventoryStockItems: Array.isArray(raw.inventoryStockItems) ? raw.inventoryStockItems : [],
    accountingCompletionMetas: Array.isArray(raw.accountingCompletionMetas) ? raw.accountingCompletionMetas : [],
    accountingEntries: Array.isArray(raw.accountingEntries) ? raw.accountingEntries : [],
    tdsControlItems: Array.isArray(raw.tdsControlItems) ? raw.tdsControlItems : [],
    globalForeignIncomes: Array.isArray(raw.globalForeignIncomes) ? raw.globalForeignIncomes : [],
    residentialAssessments: Array.isArray(raw.residentialAssessments) ? raw.residentialAssessments : [],
    ftcComputations: Array.isArray(raw.ftcComputations) ? raw.ftcComputations : [],
    tpTransactions: Array.isArray(raw.tpTransactions) ? raw.tpTransactions : [],
    companyTaxRecords: Array.isArray(raw.companyTaxRecords) ? raw.companyTaxRecords : [],
    corporateDisallowances: Array.isArray(raw.corporateDisallowances) ? raw.corporateDisallowances : [],
    boardResolutions: Array.isArray(raw.boardResolutions) ? raw.boardResolutions : [],
    statutoryRegisters: Array.isArray(raw.statutoryRegisters) ? raw.statutoryRegisters : [],
    payrollDepartments:
      Array.isArray(raw.payrollDepartments) && raw.payrollDepartments.length > 0
        ? raw.payrollDepartments
        : b.payrollDepartments,
    payrollDesignations:
      Array.isArray(raw.payrollDesignations) && raw.payrollDesignations.length > 0
        ? raw.payrollDesignations
        : b.payrollDesignations,
    payrollOnboardingList: Array.isArray(raw.payrollOnboardingList) ? raw.payrollOnboardingList : [],
    payrollResignations: Array.isArray(raw.payrollResignations) ? raw.payrollResignations : [],
    payrollEmployeeDocs: Array.isArray(raw.payrollEmployeeDocs) ? raw.payrollEmployeeDocs : [],
    payrollAssets: Array.isArray(raw.payrollAssets) ? raw.payrollAssets : [],
    payrollAnnouncements: Array.isArray(raw.payrollAnnouncements) ? raw.payrollAnnouncements : [],
    authLoginEvents: Array.isArray(raw.authLoginEvents) ? raw.authLoginEvents : [],
    activeAuthSessions: Array.isArray(raw.activeAuthSessions) ? raw.activeAuthSessions : [],
    failedLoginAttempts: Array.isArray(raw.failedLoginAttempts) ? raw.failedLoginAttempts : [],
    userActivityAudit: Array.isArray(raw.userActivityAudit) ? raw.userActivityAudit : [],
    payrollPolicyConfig: Object.assign({}, b.payrollPolicyConfig, raw.payrollPolicyConfig || {}),
    payrollAttendanceRecords: Array.isArray(raw.payrollAttendanceRecords) ? raw.payrollAttendanceRecords : [],
    payrollHolidays:
      Array.isArray(raw.payrollHolidays) && raw.payrollHolidays.length > 0
        ? raw.payrollHolidays
        : b.payrollHolidays,
    payrollBiometricDevices: Array.isArray(raw.payrollBiometricDevices) ? raw.payrollBiometricDevices : [],
    payrollLeaveTypes:
      Array.isArray(raw.payrollLeaveTypes) && raw.payrollLeaveTypes.length > 0
        ? raw.payrollLeaveTypes
        : b.payrollLeaveTypes,
    payrollLeaveRequests: Array.isArray(raw.payrollLeaveRequests) ? raw.payrollLeaveRequests : [],
    payrollLeaveBalances: Array.isArray(raw.payrollLeaveBalances) ? raw.payrollLeaveBalances : [],
    payrollCompOffs: Array.isArray(raw.payrollCompOffs) ? raw.payrollCompOffs : [],
    payrollStatutoryChallans: Array.isArray(raw.payrollStatutoryChallans) ? raw.payrollStatutoryChallans : [],
    payrollBankBatches: Array.isArray(raw.payrollBankBatches) ? raw.payrollBankBatches : [],
    payrollFnfSettlements: Array.isArray(raw.payrollFnfSettlements) ? raw.payrollFnfSettlements : [],
    payrollMonthLocks: Array.isArray(raw.payrollMonthLocks) ? raw.payrollMonthLocks : [],
    payrollTasks: Array.isArray(raw.payrollTasks) ? raw.payrollTasks : [],
    payrollAppraisals: Array.isArray(raw.payrollAppraisals) ? raw.payrollAppraisals : [],
    statutoryRuleVersions:
      Array.isArray(raw.statutoryRuleVersions) && raw.statutoryRuleVersions.length > 0
        ? raw.statutoryRuleVersions
        : b.statutoryRuleVersions,
    updateHistory: Array.isArray(raw.updateHistory) ? raw.updateHistory : [],
    suiteVersions: Object.assign({}, defaultSuiteVersions(), raw.suiteVersions || {}),
    appVersion: typeof raw.appVersion === 'string' && raw.appVersion ? raw.appVersion : b.appVersion,
    appUsers:
      Array.isArray(raw.appUsers) && raw.appUsers.length > 0
        ? raw.appUsers.map((u: any, idx: number) => {
            const cat = normalizeRoleCategory(u.roleCategory || u.role);
            const isLegacyPrivAdmin = u.role === 'Super Admin' || u.role === 'Admin';
            const baseSuites = isLegacyPrivAdmin ? createFullSuiteAccess() : createEmptySuiteAccess();
            return {
              ...u,
              roleCategory: u.role === 'Super Admin' ? 'Super Admin' : cat,
              canLogin: u.canLogin !== undefined ? Boolean(u.canLogin) : true,
              permissionDuration: u.permissionDuration === 'Temporary' ? 'Temporary' : 'Permanent',
              username: u.username || (u.email ? String(u.email).split('@')[0] : `user${idx + 1}`),
              password: u.password && u.password !== '[VAULT_PROTECTED]' ? u.password : '••••••••',
              lockTimeoutMinutes: typeof u.lockTimeoutMinutes === 'number' ? u.lockTimeoutMinutes : 20,
              suiteAccess: {
                ...baseSuites,
                ...(u.suiteAccess || {}),
              },
              allowedMenus: {
                ...(u.allowedMenus || {}),
                payroll:
                  Array.isArray(u.allowedMenus?.payroll) && u.allowedMenus.payroll.length > 0
                    ? u.allowedMenus.payroll
                    : getDefaultPayrollAllowedMenus(cat),
              },
              actionPermissions: Object.assign(
                {},
                getDefaultActionPermissions(cat),
                u.actionPermissions || {}
              ),
              clientPermissions: Object.assign(
                {},
                getDefaultClientPermissions(cat),
                u.clientPermissions || {}
              ),
            };
          })
        : b.appUsers,
    governanceRoles: Array.isArray(raw.governanceRoles) ? raw.governanceRoles : [],
    dashboardConfigs:
      raw.dashboardConfigs && typeof raw.dashboardConfigs === 'object' && !Array.isArray(raw.dashboardConfigs)
        ? raw.dashboardConfigs
        : {},
    dashboardTemplates:
      Array.isArray(raw.dashboardTemplates) && raw.dashboardTemplates.length > 0
        ? raw.dashboardTemplates
        : [...DEFAULT_DASHBOARD_TEMPLATES],
    dashboardConfigVersions: Array.isArray(raw.dashboardConfigVersions) ? raw.dashboardConfigVersions : [],
    governanceAuditLogs: Array.isArray(raw.governanceAuditLogs) ? raw.governanceAuditLogs : [],
    governancePolicy: Object.assign({}, defaultGovernanceSecurityPolicy(), raw.governancePolicy || {}),
    appSettings: Object.assign({}, b.appSettings, raw.appSettings || {}, {
      updatePolicy: Object.assign(
        {},
        defaultUpdatePolicy(),
        raw.appSettings?.updatePolicy || {}
      ),
    }),
    backupHistory: Array.isArray(raw.backupHistory) ? raw.backupHistory : [],
    errorLogs: Array.isArray(raw.errorLogs) ? raw.errorLogs : [],
    noteTemplates: Array.isArray(raw.noteTemplates) && raw.noteTemplates.length > 0 ? raw.noteTemplates : b.noteTemplates,
    ui: {
      ...b.ui,
      ...(raw.ui || {}),
      gstTab: raw.ui?.gstTab === 'welcome' ? 'dashboard' : raw.ui?.gstTab || 'dashboard',
      itTab: raw.ui?.itTab === 'welcome' ? 'dashboard' : raw.ui?.itTab || 'dashboard',
      accountingTab: raw.ui?.accountingTab || 'dashboard',
      bankingTab: raw.ui?.bankingTab || 'dashboard',
      proformaTab: raw.ui?.proformaTab || 'catalog',
      auditTab: raw.ui?.auditTab || 'dashboard',
      payrollTab: raw.ui?.payrollTab || 'dashboard',
      misTab: raw.ui?.misTab || 'dashboard',
      globalTaxTab: raw.ui?.globalTaxTab || 'residency',
      companyTaxTab: raw.ui?.companyTaxTab || 'dashboard',
      updateTab: raw.ui?.updateTab || 'overview',
      theme: raw.ui?.theme === 'dark' ? 'dark' : 'light',
    },
  });
}

export function hasMeaningfulAppState(st: any): boolean {
  if (!st || typeof st !== 'object') return false;
  return Boolean(
    (st.clients && st.clients.length > 0) ||
      (st.deductors && st.deductors.length > 0) ||
      (st.records && st.records.length > 0) ||
      (st.centralDocuments && st.centralDocuments.length > 0) ||
      (st.documents && st.documents.length > 0) ||
      (st.documentIntelligenceRecords && st.documentIntelligenceRecords.length > 0) ||
      (st.documentBatches && st.documentBatches.length > 0) ||
      (st.clientDocumentRequests && st.clientDocumentRequests.length > 0) ||
      (st.gstReturns && st.gstReturns.length > 0) ||
      (st.gstRegisters && st.gstRegisters.length > 0) ||
      (st.gstImports && st.gstImports.length > 0) ||
      (st.itrFilings && st.itrFilings.length > 0) ||
      (st.taxComputations && st.taxComputations.length > 0) ||
      (st.itImports && st.itImports.length > 0) ||
      (st.accountingVouchers && st.accountingVouchers.length > 0) ||
      (st.accountingEntries && st.accountingEntries.length > 0) ||
      (st.bankAccounts && st.bankAccounts.length > 0) ||
      (st.bankStatementLines && st.bankStatementLines.length > 0) ||
      (st.bankReconciliationSnapshots && st.bankReconciliationSnapshots.length > 0) ||
      (st.clientLedgerMappingRules && st.clientLedgerMappingRules.length > 0) ||
      (st.drCrMappings && st.drCrMappings.length > 0) ||
      (st.invoiceVoucherProposals && st.invoiceVoucherProposals.length > 0) ||
      (st.inventoryStockItems && st.inventoryStockItems.length > 0) ||
      (st.payrollEmployees && st.payrollEmployees.length > 0) ||
      (st.auditWorkpapers && st.auditWorkpapers.length > 0) ||
      (st.auditClauses && st.auditClauses.length > 0) ||
      (st.companyTaxRecords && st.companyTaxRecords.length > 0) ||
      (st.tdsInvoices && st.tdsInvoices.length > 0) ||
      (st.unifiedChallans && st.unifiedChallans.length > 0) ||
      (st.ldcCertificates && st.ldcCertificates.length > 0) ||
      (st.fvuRecords && st.fvuRecords.length > 0) ||
      (st.canonicalItrReturns && Object.keys(st.canonicalItrReturns).length > 0)
  );
}

const DURABLE_IDB_NAME = 'TaxMasterProDurableDB';
const DURABLE_IDB_STORE = 'snapshots';

export function saveDurableIndexedDbMirror(state: AppState): void {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(DURABLE_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DURABLE_IDB_STORE)) {
        db.createObjectStore(DURABLE_IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const db = req.result;
        const tx = db.transaction(DURABLE_IDB_STORE, 'readwrite');
        tx.objectStore(DURABLE_IDB_STORE).put(
          {
            savedAt: new Date().toISOString(),
            state,
          },
          'latest'
        );
      } catch {
        // ignore IndexedDB transaction error
      }
    };
  } catch {
    // ignore IndexedDB open error
  }
}

export function loadDurableIndexedDbMirror(): Promise<AppState | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DURABLE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DURABLE_IDB_STORE)) {
          db.createObjectStore(DURABLE_IDB_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(DURABLE_IDB_STORE, 'readonly');
          const getReq = tx.objectStore(DURABLE_IDB_STORE).get('latest');
          getReq.onerror = () => resolve(null);
          getReq.onsuccess = () => {
            const payload = getReq.result?.state;
            resolve(payload && typeof payload === 'object' ? hydrateAppState(payload) : null);
          };
        } catch {
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

function unionRecordsByKey<T>(
  primary: T[] | undefined,
  secondary: T[] | undefined,
  getKey: (item: T) => string
): T[] {
  const map = new Map<string, T>();
  for (const item of primary || []) {
    const k = getKey(item);
    if (k) map.set(k, item);
  }
  for (const item of secondary || []) {
    const k = getKey(item);
    if (k && !map.has(k)) {
      map.set(k, item);
    }
  }
  return Array.from(map.values());
}

/**
 * Non-destructive union recovery merge used after app upgrades, container restarts,
 * or empty-server bootstrap so user-uploaded documents & created clients survive cleanly.
 */
export function mergeStatesNonDestructively(
  serverStateRaw: Partial<AppState> | null | undefined,
  localStateRaw: Partial<AppState> | null | undefined,
  options?: { allowedClientCodes?: Set<string> | 'ALL' }
): AppState {
  const s = hydrateAppState(serverStateRaw || {});
  const l = hydrateAppState(localStateRaw || {});
  const scopeFilter = <T extends Record<string, any>>(arr: T[] | undefined): T[] => {
    if (!options?.allowedClientCodes || options.allowedClientCodes === 'ALL') {
      return arr || [];
    }
    const allowed = options.allowedClientCodes;
    return (arr || []).filter((item) => {
      const code = String(item?.code || item?.clientCode || '').trim().toUpperCase();
      return Boolean(code && allowed.has(code));
    });
  };

  const serverHas = hasMeaningfulAppState(s);
  const localClients = scopeFilter(l.clients);

  return hydrateAppState({
    ...s,
    firm: s.firm?.name ? s.firm : l.firm,
    signer: s.signer?.name ? s.signer : l.signer,
    clients: unionRecordsByKey(s.clients, localClients, (c) => String(c.code || c.clientId || '').toUpperCase()),
    deductors: unionRecordsByKey(s.deductors, scopeFilter(l.deductors), (d) => String(d.code || d.tan || d.pan || '').toUpperCase()),
    records: unionRecordsByKey(s.records, scopeFilter(l.records), (r) => r.id),
    centralDocuments: unionRecordsByKey(s.centralDocuments, scopeFilter(l.centralDocuments), (d) => d.id),
    documents: unionRecordsByKey(s.documents, scopeFilter(l.documents), (d) => d.id),
    documentIntelligenceRecords: unionRecordsByKey(
      s.documentIntelligenceRecords,
      scopeFilter(l.documentIntelligenceRecords),
      (d) => d.docId
    ),
    documentBatches: unionRecordsByKey(s.documentBatches, l.documentBatches, (b) => b.batchId),
    documentErrorLogs: unionRecordsByKey(s.documentErrorLogs, l.documentErrorLogs, (e) => e.id),
    documentReconciliations: unionRecordsByKey(
      s.documentReconciliations,
      scopeFilter(l.documentReconciliations),
      (r) => r.id
    ),
    clientDocumentRequests: unionRecordsByKey(
      s.clientDocumentRequests,
      scopeFilter(l.clientDocumentRequests),
      (r) => r.id
    ),
    gstReturns: unionRecordsByKey(s.gstReturns, scopeFilter(l.gstReturns), (r) => r.id),
    gstRegistrations: unionRecordsByKey(s.gstRegistrations, scopeFilter(l.gstRegistrations), (r) => r.id),
    gstRegisters: unionRecordsByKey(s.gstRegisters, scopeFilter(l.gstRegisters), (r) => r.id),
    gstImports: unionRecordsByKey(s.gstImports, scopeFilter(l.gstImports), (r) => r.id),
    gstRecon: unionRecordsByKey(s.gstRecon, scopeFilter(l.gstRecon), (r) => r.id),
    itrFilings: unionRecordsByKey(s.itrFilings, scopeFilter(l.itrFilings), (r) => r.id),
    taxComputations: unionRecordsByKey(s.taxComputations, scopeFilter(l.taxComputations), (r) => r.id),
    itImports: unionRecordsByKey(s.itImports, scopeFilter(l.itImports), (r) => r.id),
    itChallans280: unionRecordsByKey(s.itChallans280, scopeFilter(l.itChallans280), (r) => r.id),
    lossCarryForwards: unionRecordsByKey(s.lossCarryForwards, scopeFilter(l.lossCarryForwards), (r) => r.id),
    accountingVouchers: unionRecordsByKey(s.accountingVouchers, scopeFilter(l.accountingVouchers), (r) => r.id),
    accountingEntries: unionRecordsByKey(s.accountingEntries, scopeFilter(l.accountingEntries), (r) => r.id),
    bankAccounts: unionRecordsByKey(s.bankAccounts, scopeFilter(l.bankAccounts), (r) => r.id),
    bankStatementLines: unionRecordsByKey(s.bankStatementLines, scopeFilter(l.bankStatementLines), (r) => r.id),
    bankImportBatches: unionRecordsByKey(s.bankImportBatches, scopeFilter(l.bankImportBatches), (r) => r.id),
    bankUploadMetas: unionRecordsByKey(s.bankUploadMetas, scopeFilter(l.bankUploadMetas), (r) => r.id),
    bankReconciliationSnapshots: unionRecordsByKey(s.bankReconciliationSnapshots, scopeFilter(l.bankReconciliationSnapshots), (r) => r.id),
    clientLedgerMappingRules: unionRecordsByKey(s.clientLedgerMappingRules, scopeFilter(l.clientLedgerMappingRules), (r) => r.id),
    drCrMappings: unionRecordsByKey(s.drCrMappings, scopeFilter(l.drCrMappings), (r) => r.id),
    invoiceVoucherProposals: unionRecordsByKey(s.invoiceVoucherProposals, scopeFilter(l.invoiceVoucherProposals), (r) => r.id),
    accountingAuditFindings: unionRecordsByKey(s.accountingAuditFindings, scopeFilter(l.accountingAuditFindings), (r) => r.id),
    inventoryStockItems: unionRecordsByKey(s.inventoryStockItems, scopeFilter(l.inventoryStockItems), (r) => r.id),
    accountingCompletionMetas: unionRecordsByKey(s.accountingCompletionMetas, scopeFilter(l.accountingCompletionMetas), (r) => r.id),
    tdsInvoices: unionRecordsByKey(s.tdsInvoices, scopeFilter(l.tdsInvoices), (r) => r.id),
    unifiedChallans: unionRecordsByKey(s.unifiedChallans, scopeFilter(l.unifiedChallans), (r) => r.id),
    ldcCertificates: unionRecordsByKey(s.ldcCertificates, scopeFilter(l.ldcCertificates), (r) => r.id),
    payrollEmployees: unionRecordsByKey(s.payrollEmployees, scopeFilter(l.payrollEmployees), (r) => r.id),
    auditWorkpapers: unionRecordsByKey(s.auditWorkpapers, scopeFilter(l.auditWorkpapers), (r) => r.id),
    companyTaxRecords: unionRecordsByKey(s.companyTaxRecords, scopeFilter(l.companyTaxRecords), (r) => r.id),
    canonicalItrReturns:
      Object.keys(s.canonicalItrReturns || {}).length > 0 || !serverHas
        ? { ...(l.canonicalItrReturns || {}), ...(s.canonicalItrReturns || {}) }
        : s.canonicalItrReturns,
    appUsers:
      Array.isArray(s.appUsers) && s.appUsers.length > 0 ? s.appUsers : l.appUsers,
  });
}

export function loadStoredState(): AppState {
  const b = blankState();
  try {
    for (const key of [
      LOCAL_STORAGE_KEY,
      'tds_compliance_persistent_mirror',
      'tds_compliance_state_backup',
    ]) {
      const rawText = localStorage.getItem(key);
      if (!rawText) continue;
      const parsed = JSON.parse(rawText);
      if (parsed && hasMeaningfulAppState(parsed)) {
        return hydrateAppState(parsed);
      }
      if (key === LOCAL_STORAGE_KEY && parsed) {
        // Check if persistent mirror/backup has data while primary key was overwritten empty
        const backupText =
          localStorage.getItem('tds_compliance_persistent_mirror') ||
          localStorage.getItem('tds_compliance_state_backup');
        if (backupText) {
          const backupParsed = JSON.parse(backupText);
          if (backupParsed && hasMeaningfulAppState(backupParsed)) {
            return hydrateAppState(backupParsed);
          }
        }
        return hydrateAppState(parsed);
      }
    }
    for (const k of ['tanRegisterV2', 'filingModuleV1']) {
      const o = localStorage.getItem(k);
      if (o) {
        const c = convertAny(JSON.parse(o));
        if (c && c.deductors) {
          b.deductors = c.deductors;
          b.records = c.records || [];
          if (c.firm) Object.assign(b.firm, c.firm);
          if (c.signer)
            Object.assign(b.signer, c.signer, {
              dsc: Object.assign(b.signer.dsc, (c.signer || {}).dsc),
            });
          return b;
        }
      }
    }
  } catch (e) {
    console.error('Failed to load state from localStorage', e);
  }
  return b;
}

export function buildCompactLocalCachePayload(state: AppState): string {
  const buildFvu = (rowLimit: number, maxRaw: number) =>
    (state.fvuRecords || []).map((f) => {
      const list = f.parsedDeductees || [];
      const capped = list.length > rowLimit ? list.slice(0, rowLimit) : list;
      return {
        ...f,
        rawText:
          f.rawText && f.rawText.length > maxRaw
            ? f.rawText.slice(0, maxRaw)
            : f.rawText,
        parsedDeductees: capped.map((d) => ({
          ...d,
          sourceTrace: undefined,
        })),
      };
    });

  let payload = JSON.stringify({ ...state, fvuRecords: buildFvu(1000, 50_000) });
  if (payload.length > 3_500_000) {
    payload = JSON.stringify({ ...state, fvuRecords: buildFvu(250, 16_000) });
  }
  if (payload.length > 4_000_000) {
    payload = JSON.stringify({ ...state, fvuRecords: buildFvu(0, 0) });
  }
  return payload;
}

export function saveState(state: AppState): boolean {
  saveDurableIndexedDbMirror(state);
  try {
    const raw = JSON.stringify(state);
    const hasMeaningful = hasMeaningfulAppState(state);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, raw);
      if (raw.length < 1_500_000) {
        localStorage.setItem('tds_compliance_persistent_mirror', raw);
        if (hasMeaningful) {
          localStorage.setItem('tds_compliance_state_backup', raw);
        }
      }
      return true;
    } catch {
      // Fallback for 10,000+ record datasets exceeding ~5MB localStorage budget:
      // full data remains intact in IndexedDB durable mirror & server persistence (/api/tds/state).
      const compact = buildCompactLocalCachePayload(state);
      try {
        localStorage.removeItem('tds_compliance_persistent_mirror');
        localStorage.removeItem('tds_compliance_state_backup');
        localStorage.setItem(LOCAL_STORAGE_KEY, compact);
        return true;
      } catch {
        return false;
      }
    }
  } catch (e) {
    console.error('Save failed:', e);
    return false;
  }
}

export const nextCode = (deductors: Deductor[]): string => {
  let n = 0;
  deductors.forEach((d) => {
    const m = /^D(\d+)$/.exec(d.code);
    if (m) n = Math.max(n, +m[1]);
  });
  return 'D' + pad3(n + 1);
};

export const dLabel = (d: Deductor): string =>
  `${d.code} – ${d.name || d.tan || 'Unnamed'}${d.tan && d.name ? ` (${d.tan})` : ''}`;

export function timelinessBadge(r: FilingRecord): {
  type: 'ontime' | 'late' | 'overdue' | 'due' | 'na' | 'none';
  text: string;
} {
  if (r.status === 'Not Applicable') return { type: 'na', text: '–' };
  if (!r.due) return { type: 'none', text: '' };
  if (r.status === 'Filed' && r.filed) {
    const d = diff(r.filed, r.due);
    return d > 0
      ? { type: 'late', text: `Late ${d} d` }
      : { type: 'ontime', text: 'On time' };
  }
  if (isOpen(r)) {
    const t = diff(todayISO(), r.due);
    if (t > 0) return { type: 'overdue', text: `Overdue ${t} d` };
    if (t >= -7) return { type: 'due', text: `Due in ${-t} d` };
    return { type: 'due', text: `Due in ${-t} d` };
  }
  return { type: 'none', text: '' };
}

export const keyDet = (r: FilingRecord): string => {
  const fm = formOf(r.form);
  return XF_FIELDS.map(([k, l, t]) => {
    const v = (r.x || {})[k];
    if (!v) return '';
    const lab = xLabel(k, l, fm).replace(/\s*\(.*\)/, '');
    if (k === 'secCode') {
      const dual = getDualActSectionCodes(String(v));
      return dual.sec1961 === '—' ? '' : `${lab}: 1961: ${dual.sec1961} / 2025: ${dual.sec2025}`;
    }
    return `${lab}: ${t === 'money' ? money(v) : v}`;
  })
    .filter(Boolean)
    .join(' · ');
};

export const serialDate = (s: string | undefined): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m
    ? Math.round(
        (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 864e5
      )
    : null;
};

export const isoFrom = (v: any): string => {
  if (v === '' || v == null) return '';
  if (typeof v === 'number') {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5)
      .toISOString()
      .slice(0, 10);
  }
  if (v instanceof Date) {
    return new Date(v.getTime() + 432e5).toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const p = Date.parse(s + ' UTC');
  return isNaN(p) ? '' : new Date(p).toISOString().slice(0, 10);
};

export const dcell = (s: string | undefined): any => {
  const n = serialDate(s);
  return n == null ? '' : { t: 'n', v: n, z: 'dd-mmm-yyyy' };
};

/* Excel Export */
export function exportToExcel(state: AppState) {
  const wb = XLSX.utils.book_new();

  // 1. Deductor_Info
  const dh = [
    'Sr No', 'Code No', 'Short Name', 'Deductor / Client Name', 'TAN', 'PAN',
    'TAN Format', 'Email', 'Address', 'Accountant Name', 'Phone', 'Name',
    'Phone', 'PAN', 'Email Id', 'Address', 'User ID', 'Password', 'User ID',
    'Password', 'Designation', 'Entity Type', 'GSTIN', 'CIN / LLPIN', 'MSME / Udyam'
  ];
  const dg = [
    'Deductor Details', '', '', '', '', '', 'Check', 'Deductor Contact', '',
    'Accountant', '', 'Responsible Person', '', '', '', '',
    'Income Tax e-Filing Login', '', 'TRACES Login', '', 'Responsible Person',
    'Additional Statutory Profile', '', '', ''
  ];
  const da: any[][] = [
    ['Deductor Information, Accountant, Responsible Person & Portal Login Details'],
    ['Exported from TDS Compliance Manager – ' + new Date().toLocaleString()],
    dg,
    dh,
  ];

  state.deductors.forEach((d, i) => {
    da.push([
      i + 1, d.code, d.short, d.name, d.tan, d.pan,
      d.tan ? (okTan(d.tan) ? 'OK' : 'Check') : '',
      d.email, d.address, d.accName, d.accPhone, d.rpName, d.rpPhone, d.rpPan,
      d.rpEmail, d.rpAddress, d.eUser, d.ePwd, d.tUser, d.tPwd, d.rpDesig,
      d.entityType || '', d.gstin || '', d.cin || '', d.msmeTag || ''
    ]);
  });
  const w1 = XLSX.utils.aoa_to_sheet(da);
  w1['!cols'] = [
    6, 8, 13, 30, 13, 13, 9, 26, 36, 22, 15, 22, 15, 13, 26, 36, 16, 14, 16, 14, 20, 24, 18, 22, 18
  ].map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, w1, 'Deductor_Info');

  // 2. Filing_Info
  const fh = ['Sr No', 'Financial Year', 'Code No (select)', 'Deductor Name', 'TAN', 'Short Name'];
  QK.forEach(() =>
    fh.push('Form', 'Acknowledgment (Receipt) No', 'Date of Filing', 'Status')
  );
  const fg = ['Period & Deductor', '', '', '', '', ''];
  QK.forEach((q) => fg.push(qInfo(q, 2026).name, '', '', ''));

  const fa: any[][] = [
    ['Quarterly Filing Information – TDS / TCS Returns (by Financial Year)'],
    ['First return of each quarter is shown here; the complete list is in the Filing_Records sheet.'],
    fg,
    fh,
  ];

  const keys = Array.from(
    new Set(state.records.map((r) => `${r.fy}|${r.code}`))
  ).sort();

  keys.forEach((k, i) => {
    const [fy, code] = k.split('|');
    const d = state.deductors.find((x) => x.code === code) || ({} as Deductor);
    const row: any[] = [i + 1, fy, code, d.name || '', d.tan || '', d.short || ''];
    QK.forEach((q) => {
      const r = state.records
        .filter((x) => x.fy === fy && x.code === code && x.q === q)
        .sort((x, y) => formIdx(x.form) - formIdx(y.form))[0];
      row.push(
        r ? r.form : '',
        r ? String(r.ack || '') : '',
        r ? dcell(r.filed) : '',
        r ? r.status : ''
      );
    });
    fa.push(row);
  });
  const w2 = XLSX.utils.aoa_to_sheet(fa);
  w2['!cols'] = [6, 11, 12, 32, 13, 12]
    .concat(QK.flatMap(() => [11, 26, 13, 12]))
    .map((w) => ({ wch: w }));

  // ensure ack numbers are strings
  Object.keys(w2).forEach((a) => {
    if (a[0] === '!') return;
    const c = XLSX.utils.decode_cell(a);
    if (c.r >= 4) {
      const k = c.c - 6;
      if (k >= 0 && k < 16 && k % 4 === 1 && w2[a].v !== '') {
        w2[a].t = 's';
        w2[a].v = String(w2[a].v);
        w2[a].z = '@';
      }
    }
  });
  XLSX.utils.book_append_sheet(wb, w2, 'Filing_Info');

  // 3. Filing_Records
  const rh = [
    'Code No', 'Deductor Name', 'TAN', 'Financial Year', 'Assessment Year',
    'Quarter', 'Form', 'Due Date', 'Status', 'Prepared On', 'Filed On',
    'Acknowledgement No', 'Statement Type', 'Token No', 'No. of Deductees',
    'Tax Deducted / Collected', 'Tax Deposited', 'Late Fee / Interest', 'Remarks',
    'Notes'
  ];
  const ra: any[][] = [rh];
  state.records
    .slice()
    .sort(
      (a, b) =>
        a.fy.localeCompare(b.fy) ||
        QK.indexOf(a.q) - QK.indexOf(b.q) ||
        formIdx(a.form) - formIdx(b.form) ||
        a.code.localeCompare(b.code)
    )
    .forEach((r) => {
      const d = state.deductors.find((x) => x.code === r.code) || ({} as Deductor);
      const x = r.x || {};
      ra.push([
        r.code, d.name || '', d.tan || '', r.fy, ayOf(r.fy), r.q, r.form,
        dcell(r.due), r.status, dcell(r.prep), dcell(r.filed), String(r.ack || ''),
        x.stmt || '', x.token || '', x.cnt || '', x.amt || '', x.dep || '',
        x.fee || '', r.remarks || '', r.notes || ''
      ]);
    });
  const w3 = XLSX.utils.aoa_to_sheet(ra);
  w3['!cols'] = [
    8, 30, 13, 10, 10, 7, 12, 13, 14, 13, 13, 24, 12, 16, 12, 14, 14, 12, 35, 35
  ].map((w) => ({ wch: w }));

  Object.keys(w3).forEach((a) => {
    if (a[0] === '!') return;
    const c = XLSX.utils.decode_cell(a);
    if (c.c === 11 && c.r > 0 && w3[a].v !== '') {
      w3[a].t = 's';
      w3[a].v = String(w3[a].v);
      w3[a].z = '@';
    }
  });
  XLSX.utils.book_append_sheet(wb, w3, 'Filing_Records');

  // 4. Docs_Vault (Additional Required Data Documents)
  const docRows: any[][] = [[
    'Deductor Code', 'Deductor Name', 'FY', 'Quarter', 'Form', 'Document Category',
    'Document Title', 'Ref / BSR / Token No', 'Document Date', 'File Name', 'Status', 'Remarks'
  ]];
  (state.documents || []).forEach((doc) => {
    const d = state.deductors.find((x) => x.code === doc.code) || ({} as Deductor);
    docRows.push([
      doc.code, d.name || '', doc.fy, doc.q, doc.form, doc.category,
      doc.title, doc.refNo, dcell(doc.docDate), doc.fileName || '', doc.status, doc.remarks || ''
    ]);
  });
  const w4 = XLSX.utils.aoa_to_sheet(docRows);
  w4['!cols'] = [12, 28, 10, 10, 12, 24, 28, 22, 13, 24, 15, 30].map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, w4, 'Docs_Vault');

  // 5. TDS_26AS_Recon
  const reconRows: any[][] = [[
    'Deductor Code', 'Deductor Name', 'FY', 'Quarter', 'Party / Deductee Name',
    'PAN', 'Section', 'Invoice / Ref', 'Books Gross', '26AS Gross',
    'Books TDS', '26AS TDS', 'Variance (Books - 26AS)', 'Reconciliation Status', 'Action / Remarks'
  ]];
  (state.reconItems || []).forEach((rec) => {
    const d = state.deductors.find((x) => x.code === rec.code) || ({} as Deductor);
    reconRows.push([
      rec.code, d.name || '', rec.fy, rec.q, rec.partyName, rec.pan,
      rec.section, rec.invoiceRef, rec.booksGross, rec.tracesGross,
      rec.booksTds, rec.tracesTds, rec.booksTds - rec.tracesTds,
      rec.status, [rec.actionTaken, rec.remarks].filter(Boolean).join(' · ')
    ]);
  });
  const w5 = XLSX.utils.aoa_to_sheet(reconRows);
  w5['!cols'] = [12, 28, 10, 9, 26, 13, 10, 16, 14, 14, 14, 14, 18, 22, 32].map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, w5, 'TDS_26AS_Recon');

  // 6. Notices_Demands
  const noticeRows: any[][] = [[
    'Deductor Code', 'Deductor Name', 'FY', 'Quarter', 'Form', 'Notice / Default Type',
    'DIN / Communication Ref', 'Issue Date', 'Due Date', 'Demand (INR)',
    'Paid / Adjusted (INR)', 'Balance Due (INR)', 'Status', 'Remarks / Reply Notes'
  ]];
  (state.notices || []).forEach((n) => {
    const d = state.deductors.find((x) => x.code === n.code) || ({} as Deductor);
    noticeRows.push([
      n.code, d.name || '', n.fy, n.q, n.form, n.noticeType, n.dinOrRef,
      dcell(n.issueDate), dcell(n.dueDate), n.demandAmount, n.paidAmount,
      Math.max(0, n.demandAmount - n.paidAmount), n.status, n.remarks || ''
    ]);
  });
  const w6 = XLSX.utils.aoa_to_sheet(noticeRows);
  w6['!cols'] = [12, 28, 10, 9, 12, 26, 22, 13, 13, 14, 16, 16, 14, 34].map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, w6, 'Notices_Demands');

  // 7. GST_Returns & 2B Recon
  const gstRows: any[][] = [[
    'Client Code', 'GSTIN', 'FY', 'Period', 'Return Type', 'Due Date', 'Filed Date', 'ARN',
    'Taxable Value', 'Output Tax', 'ITC Claimed', 'Cash Paid', 'Status', 'Remarks'
  ]];
  (state.gstReturns || []).forEach((g) => {
    gstRows.push([
      g.code, g.gstin, g.fy, g.period, g.returnType, dcell(g.dueDate), dcell(g.filedDate),
      g.arn, g.taxableValue, g.outputTax, g.itcClaimed, g.cashPaid, g.status, g.remarks || ''
    ]);
  });
  const w7 = XLSX.utils.aoa_to_sheet(gstRows);
  XLSX.utils.book_append_sheet(wb, w7, 'GST_Returns');

  // 8. ITR_Filings
  const itrRows: any[][] = [[
    'Client Code', 'PAN', 'FY', 'ITR Form', 'Regime', 'Audit u/s 44AB', 'Total Income',
    'Tax Payable', 'TDS/Adv Paid', 'Due Date', 'Filed Date', 'Ack No', 'e-Verify', 'Status', 'Remarks'
  ]];
  (state.itrFilings || []).forEach((it) => {
    itrRows.push([
      it.code, it.pan, it.fy, it.itrForm, it.regime, it.auditRequired ? 'Yes' : 'No',
      it.totalIncome, it.taxPayable, it.tdsAdvancePaid, dcell(it.dueDate), dcell(it.filedDate),
      it.ackNo, it.eVerifyStatus, it.status, it.remarks || ''
    ]);
  });
  const w8 = XLSX.utils.aoa_to_sheet(itrRows);
  XLSX.utils.book_append_sheet(wb, w8, 'ITR_Filings');

  // 9. Audit_3CD_MSME
  const msmeRows: any[][] = [[
    'Client Code', 'FY', 'Vendor Name', 'Udyam No', 'Type', 'Written Agreement',
    'Invoice No', 'Invoice Date', 'Due Date (43B(h))', 'Payment Date', 'Amount (INR)', 'Remarks'
  ]];
  (state.msmeEntries || []).forEach((m) => {
    msmeRows.push([
      m.code, m.fy, m.vendorName, m.udyamNo, m.enterpriseType, m.writtenAgreement ? 'Yes' : 'No',
      m.invoiceNo, dcell(m.invoiceDate), dcell(m.dueDate), dcell(m.paymentDate), m.amount, m.remarks || ''
    ]);
  });
  const w9 = XLSX.utils.aoa_to_sheet(msmeRows);
  XLSX.utils.book_append_sheet(wb, w9, 'MSME_43Bh');

  // 10. ROC_DSC_Billing
  const rocRows: any[][] = [[
    'Client Code', 'CIN / LLPIN', 'FY', 'ROC Form', 'Due Date', 'Filed Date', 'SRN', 'Fee Paid', 'Status', 'Remarks'
  ]];
  (state.rocFilings || []).forEach((rc) => {
    rocRows.push([
      rc.code, rc.cinOrLlpin, rc.fy, rc.form, dcell(rc.dueDate), dcell(rc.filedDate),
      rc.srn, rc.feePaid, rc.status, rc.remarks || ''
    ]);
  });
  const w10 = XLSX.utils.aoa_to_sheet(rocRows);
  XLSX.utils.book_append_sheet(wb, w10, 'ROC_Filings');

  // 11. Client_Master
  const cmRows: any[][] = [[
    'Client ID', 'Code', 'Legal Name', 'Trade Name', 'PAN', 'TAN', 'GSTIN',
    'Constitution', 'Category', 'State', 'PIN', 'Contact Person', 'Mobile', 'Email',
    'GST Suite', 'ITR Suite', 'TDS Suite', 'Active'
  ]];
  (state.clients || []).forEach((cl) => {
    cmRows.push([
      cl.clientId, cl.code, cl.name, cl.tradeName, cl.pan, cl.tan, cl.gstin,
      cl.constitution, cl.category, cl.state, cl.pinCode, cl.contactPerson, cl.mobile, cl.email,
      cl.suitesActive?.gst ? 'Yes' : 'No',
      cl.suitesActive?.incometax ? 'Yes' : 'No',
      cl.suitesActive?.tds ? 'Yes' : 'No',
      cl.active ? 'Active' : 'Inactive',
    ]);
  });
  const w11 = XLSX.utils.aoa_to_sheet(cmRows);
  XLSX.utils.book_append_sheet(wb, w11, 'Client_Master');

  // 12. TDS_Certificates
  const certRows: any[][] = [[
    'Client Code', 'FY', 'Quarter', 'Certificate Type', 'Deductee PAN', 'Deductee Name',
    'Section Code', 'Amount Paid', 'TDS Amount', 'Certificate No', 'Issue Date', 'Status', 'Remarks'
  ]];
  (state.tdsCertificates || []).forEach((ct) => {
    certRows.push([
      ct.code, ct.fy, ct.q, ct.certType, ct.deducteePan, ct.deducteeName,
      ct.sectionCode, ct.amountPaid, ct.tdsAmount, ct.certificateNo, dcell(ct.issueDate), ct.status, ct.remarks || ''
    ]);
  });
  const w12 = XLSX.utils.aoa_to_sheet(certRows);
  XLSX.utils.book_append_sheet(wb, w12, 'TDS_Certificates');

  XLSX.writeFile(wb, 'TAXMASTER_PRO_Compliance_Export.xlsx');
}

/* Excel Parser */
export function parseExcelFile(
  data: Uint8Array
): { ds: Deductor[]; rs: FilingRecord[] } {
  const wb = XLSX.read(data, { type: 'array' });
  const grid = (n: string) =>
    wb.Sheets[n]
      ? (XLSX.utils.sheet_to_json(wb.Sheets[n], {
          header: 1,
          raw: true,
          defval: '',
        }) as any[][])
      : null;

  const D = grid('Deductor_Info');
  const R = grid('Filing_Records');
  const Fg = grid('Filing_Info');

  if (!D && !R && !Fg) {
    throw new Error(
      "No 'Deductor_Info', 'Filing_Records', or 'Filing_Info' sheet found in this file."
    );
  }

  const s = (v: any) =>
    v == null ? '' : typeof v === 'number' ? String(v) : String(v).trim();

  const ds: Deductor[] = [];
  const rs: FilingRecord[] = [];

  if (D) {
    const h = D.findIndex((r) => s(r[1]) === 'Code No');
    if (h >= 0) {
      D.slice(h + 1).forEach((r) => {
        if (!s(r[3]) && !s(r[4])) return;
        ds.push(
          normDed({
            code: s(r[1]),
            short: s(r[2]),
            name: s(r[3]),
            tan: s(r[4]).toUpperCase(),
            pan: s(r[5]).toUpperCase(),
            email: s(r[7]),
            address: s(r[8]),
            accName: s(r[9]),
            accPhone: s(r[10]),
            rpName: s(r[11]),
            rpPhone: s(r[12]),
            rpPan: s(r[13]).toUpperCase(),
            rpEmail: s(r[14]),
            rpAddress: s(r[15]),
            eUser: s(r[16]),
            ePwd: s(r[17]),
            tUser: s(r[18]),
            tPwd: s(r[19]),
            rpDesig: s(r[20]),
            entityType: s(r[21]),
            gstin: s(r[22]).toUpperCase(),
            cin: s(r[23]).toUpperCase(),
            msmeTag: s(r[24]).toUpperCase(),
          })
        );
      });
    }
  }

  if (R && R.length > 1) {
    const h = R.findIndex((r) => s(r[0]) === 'Code No');
    if (h >= 0) {
      const H = R[h].map(s);
      const ix = (n: string) => H.indexOf(n);
      R.slice(h + 1).forEach((r) => {
        const code = s(r[ix('Code No')]);
        const fy = s(r[ix('Financial Year')]);
        const q = s(r[ix('Quarter')]) as QuarterKey;
        if (!code || !fy || !QK.includes(q)) return;
        rs.push(
          mkRec({
            code,
            fy,
            q,
            form: s(r[ix('Form')]),
            due: isoFrom(r[ix('Due Date')]),
            status: (s(r[ix('Status')]) || 'Not Started') as any,
            prep: isoFrom(r[ix('Prepared On')]),
            filed: isoFrom(r[ix('Filed On')]),
            ack: s(r[ix('Acknowledgement No')]),
            remarks: s(r[ix('Remarks')]),
            notes: s(r[ix('Notes')]),
            x: {
              stmt: s(r[ix('Statement Type')]),
              token: s(r[ix('Token No')]),
              cnt: s(r[ix('No. of Deductees')]),
              amt: s(r[ix('Tax Deducted / Collected')]),
              dep: s(r[ix('Tax Deposited')]),
              fee: s(r[ix('Late Fee / Interest')]),
            },
          })
        );
      });
    }
  } else if (Fg) {
    const h = Fg.findIndex((r) => s(r[1]) === 'Financial Year');
    if (h >= 0) {
      Fg.slice(h + 1).forEach((r) => {
        const fy = s(r[1]);
        const code = s(r[2]);
        if (!fy || !code) return;
        QK.forEach((q, k) => {
          const b = 6 + k * 4;
          const form = s(r[b]);
          const ack = s(r[b + 1]);
          const dt = isoFrom(r[b + 2]);
          const st = s(r[b + 3]);
          if (!(form || ack || dt || st)) return;
          rs.push(
            mkRec({
              code,
              fy,
              q,
              form,
              status: (st || 'Not Started') as any,
              filed: dt,
              ack,
            })
          );
        });
      });
    }
  }

  return { ds, rs };
}
