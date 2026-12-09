import { ProformaCategoryCode, ProformaRowItem } from '../types';
import { StatutoryActId } from '../utils/statutoryTaxEngine';

export type ProformaActScope =
  | 'DUAL_VERSIONED'
  | 'ACT_1961_ONLY'
  | 'ACT_2025_ONLY'
  | 'CROSS_STATUTE';

export interface ProformaActVersionSpec {
  versionTag: string;
  actId: 'ACT_1961' | 'ACT_2025';
  actLabel: string;
  templateSubtitle: string;
  applicableRules: string;
  effectiveWindow: string;
  statutoryCitations: string[];
  calculationRules: string;
  validationRules: string;
  linkedSchedules: string[];
  defaultRows: Array<Omit<ProformaRowItem, 'id'>>;
}

export interface ProformaTemplateSpec {
  templateId: string;
  category: ProformaCategoryCode;
  categoryName: string;
  templateName: string;
  governingAct: 'ACT_1961' | 'ACT_2025' | 'GST_LAW' | 'ICAI_SA' | 'COMPANIES_ACT';
  actScope: ProformaActScope;
  applicableRules: string;
  entityTypes: string[];
  effectiveDate: string;
  classification: 'Prescribed' | 'Illustrative' | 'Internal';
  calculationRules: string;
  validationRules: string;
  linkedSchedules: string[];
  defaultRows: Array<Omit<ProformaRowItem, 'id'>>;
  versions?: {
    ACT_1961?: ProformaActVersionSpec;
    ACT_2025?: ProformaActVersionSpec;
  };
}

export interface ResolvedProformaVersion {
  versionKey: 'ACT_1961' | 'ACT_2025' | 'CROSS_STATUTE';
  actVersion: '1961_ACT' | '2025_ACT' | 'UNIFIED';
  versionTag: string;
  actLabel: string;
  applicableRules: string;
  effectiveWindow: string;
  statutoryCitations: string[];
  calculationRules: string;
  validationRules: string;
  linkedSchedules: string[];
  defaultRows: Array<Omit<ProformaRowItem, 'id'>>;
  supports1961: boolean;
  supports2025: boolean;
  isExactStatutoryMatch: boolean;
}

export function resolveProformaTemplateVersion(
  spec: ProformaTemplateSpec,
  preferredAct: StatutoryActId
): ResolvedProformaVersion {
  const has1961 = Boolean(spec.versions?.ACT_1961) || spec.actScope === 'ACT_1961_ONLY';
  const has2025 = Boolean(spec.versions?.ACT_2025) || spec.actScope === 'ACT_2025_ONLY';

  if (spec.versions) {
    const picked =
      preferredAct === 'ACT_2025'
        ? spec.versions.ACT_2025 || spec.versions.ACT_1961
        : spec.versions.ACT_1961 || spec.versions.ACT_2025;

    if (picked) {
      const exactMatch =
        spec.actScope === 'DUAL_VERSIONED' ||
        (preferredAct === 'ACT_1961' && picked.actId === 'ACT_1961') ||
        (preferredAct === 'ACT_2025' && picked.actId === 'ACT_2025');
      return {
        versionKey: picked.actId,
        actVersion: picked.actId === 'ACT_2025' ? '2025_ACT' : '1961_ACT',
        versionTag: picked.versionTag,
        actLabel: picked.actLabel,
        applicableRules: picked.applicableRules,
        effectiveWindow: picked.effectiveWindow,
        statutoryCitations: picked.statutoryCitations,
        calculationRules: picked.calculationRules,
        validationRules: picked.validationRules,
        linkedSchedules: picked.linkedSchedules,
        defaultRows: picked.defaultRows,
        supports1961: has1961,
        supports2025: has2025,
        isExactStatutoryMatch: exactMatch,
      };
    }
  }

  if (spec.actScope === 'ACT_1961_ONLY') {
    return {
      versionKey: 'ACT_1961',
      actVersion: '1961_ACT',
      versionTag: 'v1961 (Rules 1962)',
      actLabel: 'Income-tax Act, 1961 (Exclusive / Savings Regime)',
      applicableRules: spec.applicableRules,
      effectiveWindow: 'Up to 31-Mar-2026 & Pre-2026 Savings Proceedings',
      statutoryCitations: [spec.applicableRules],
      calculationRules: spec.calculationRules,
      validationRules: spec.validationRules,
      linkedSchedules: spec.linkedSchedules,
      defaultRows: spec.defaultRows,
      supports1961: true,
      supports2025: false,
      isExactStatutoryMatch: preferredAct === 'ACT_1961',
    };
  }

  if (spec.actScope === 'ACT_2025_ONLY') {
    return {
      versionKey: 'ACT_2025',
      actVersion: '2025_ACT',
      versionTag: 'v2025 (Rules 2026)',
      actLabel: 'Income-tax Act, 2025 (Unified Tax Year)',
      applicableRules: spec.applicableRules,
      effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
      statutoryCitations: [spec.applicableRules],
      calculationRules: spec.calculationRules,
      validationRules: spec.validationRules,
      linkedSchedules: spec.linkedSchedules,
      defaultRows: spec.defaultRows,
      supports1961: false,
      supports2025: true,
      isExactStatutoryMatch: preferredAct === 'ACT_2025',
    };
  }

  return {
    versionKey: 'CROSS_STATUTE',
    actVersion: 'UNIFIED',
    versionTag:
      spec.governingAct === 'GST_LAW'
        ? 'CGST/IGST Unified'
        : spec.governingAct === 'COMPANIES_ACT'
        ? 'MCA / Sch III'
        : 'ICAI Standards',
    actLabel:
      spec.governingAct === 'GST_LAW'
        ? 'GST Law (CGST/IGST Act & Rules)'
        : spec.governingAct === 'COMPANIES_ACT'
        ? 'Companies Act, 2013 & LLP Act, 2008'
        : 'ICAI Accounting & Auditing Standards',
    applicableRules: spec.applicableRules,
    effectiveWindow: 'Continuous Cross-Period Applicability',
    statutoryCitations: [spec.applicableRules],
    calculationRules: spec.calculationRules,
    validationRules: spec.validationRules,
    linkedSchedules: spec.linkedSchedules,
    defaultRows: spec.defaultRows,
    supports1961: true,
    supports2025: true,
    isExactStatutoryMatch: true,
  };
}

export const PROFORMA_CATEGORIES: Array<{
  code: ProformaCategoryCode;
  name: string;
  shortLabel: string;
}> = [
  { code: 'A', name: 'A. Accounting Proformas (Books & Registers)', shortLabel: 'A · Accounting Books' },
  { code: 'B', name: 'B. Financial Statement & Schedule Proformas', shortLabel: 'B · Fin Statements' },
  { code: 'C', name: 'C. Income Tax Proformas (Dual Act 1961 & 2025)', shortLabel: 'C · Income Tax' },
  { code: 'D', name: 'D. ITR Forms & Statutory Return Schedules', shortLabel: 'D · ITR Schedules' },
  { code: 'E', name: 'E. GST Return & Register Proformas', shortLabel: 'E · GST Forms' },
  { code: 'F', name: 'F. TDS / TCS & Withholding Proformas', shortLabel: 'F · TDS / TCS' },
  { code: 'G', name: 'G. Tax Audit Proformas (3CD 1961 & Cl. 63 2025)', shortLabel: 'G · Tax Audit' },
  { code: 'H', name: 'H. Statutory Audit Working Papers (ICAI SA)', shortLabel: 'H · Statutory Audit' },
  { code: 'I', name: 'I. Bank Audit Working Papers (LFAR / IRAC)', shortLabel: 'I · Bank Audit' },
  { code: 'J', name: 'J. Payroll & Employee Statutory Proformas', shortLabel: 'J · Payroll' },
  { code: 'K', name: 'K. Trust & NPO Proformas (10B/10BB & NPO Code)', shortLabel: 'K · Trust & NPO' },
  { code: 'L', name: 'L. Company & LLP Statutory Registers', shortLabel: 'L · ROC / LLP' },
  { code: 'M', name: 'M. MIS, Ratios & Dual-Act Comparative Pack', shortLabel: 'M · MIS & Ratios' },
];

export const PROFORMA_CATALOG: ProformaTemplateSpec[] = [
  // A. ACCOUNTING PROFORMAS
  {
    templateId: 'PRF-A01',
    category: 'A',
    categoryName: 'A. Accounting Proformas (Books & Registers)',
    templateName: 'General Ledger & Sub-Ledger Control Summary',
    governingAct: 'ICAI_SA',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'ICAI Accounting Standards & Schedule III COA',
    entityTypes: ['Company', 'LLP', 'Partnership Firm', 'Proprietorship', 'Trust / NPO'],
    effectiveDate: '2025-04-01',
    classification: 'Internal',
    calculationRules: 'Closing Balance = Opening + Period Debits - Period Credits.',
    validationRules: 'Sum of all Ledger Closing Debits must equal Closing Credits.',
    linkedSchedules: ['Trial Balance', 'General Ledger Register'],
    defaultRows: [
      { slNo: 1, particulars: 'Shareholders Funds / Capital Accounts', scheduleRef: 'Sch-1', cyAmount: 2500000, pyAmount: 2200000, taxActRef: 'Sch III / Books', remarks: 'Verified with MOA/Deed' },
      { slNo: 2, particulars: 'Property, Plant & Equipment (Gross less Acc. Dep)', scheduleRef: 'Sch-2', cyAmount: 1850000, pyAmount: 1620000, taxActRef: 'Sec 32 / Cl. 33', remarks: 'Cross-checked with FAR' },
      { slNo: 3, particulars: 'Sundry Debtors & Trade Receivables', scheduleRef: 'Sch-3', cyAmount: 1120000, pyAmount: 940000, taxActRef: 'Ageing <180d', remarks: 'External confirmations on file' },
      { slNo: 4, particulars: 'Sundry Creditors & MSME Payables', scheduleRef: 'Sch-4', cyAmount: 680000, pyAmount: 590000, taxActRef: '43B(h) / Cl. 37(g)', remarks: '15/45 day MSMED check' },
    ],
  },
  {
    templateId: 'PRF-A02',
    category: 'A',
    categoryName: 'A. Accounting Proformas (Books & Registers)',
    templateName: 'Cash Book, Petty Cash & Bank Book Control Sheet',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Sec 40A(3)/269ST ↔ 2025 Cl. 36 Cash Limit (₹10,000)',
    entityTypes: ['All Entities'],
    effectiveDate: '2025-04-01',
    classification: 'Internal',
    calculationRules: 'Closing Cash/Bank = Opening + Receipts - Payments.',
    validationRules: 'No single-day cash expense > ₹10,000; Cash cannot turn negative.',
    linkedSchedules: ['Cash Flow Statement', 'BRS Schedule'],
    defaultRows: [
      { slNo: 1, particulars: 'Cash-in-Hand (Main Imprest Vault)', scheduleRef: 'CB-01', cyAmount: 145000, pyAmount: 112000, taxActRef: 'Sec 40A(3)', remarks: 'Physically verified on 31-Mar' },
      { slNo: 2, particulars: 'Petty Cash Float (Branch Operations)', scheduleRef: 'PCB-01', cyAmount: 25000, pyAmount: 20000, taxActRef: 'Voucher < ₹10k', remarks: 'All vouchers < ₹10,000' },
      { slNo: 3, particulars: 'Current Bank Book Balance (Scheduled Banks)', scheduleRef: 'BB-01', cyAmount: 1960000, pyAmount: 1540000, taxActRef: 'Matched to BRS', remarks: 'Linked to Banking Suite' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 40A(3) / 269ST)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 & Rules, 1962',
        templateSubtitle: 'Cash Disallowance u/s 40A(3) & Cash Receipt Cap u/s 269ST',
        applicableRules: 'Sec 40A(3), Sec 40A(3A), Rule 6DD Exceptions & Sec 269SS/269T/269ST',
        effectiveWindow: 'FY 2025-26 (AY 2026-27) & Prior Years',
        statutoryCitations: ['Sec 40A(3)', 'Rule 6DD', 'Sec 269ST', 'Form 3CD Cl. 21(d)/31'],
        calculationRules: 'Closing Cash/Bank = Opening + Receipts - Payments; single-day cash payment > ₹10,000 disallowed u/s 40A(3).',
        validationRules: 'Check Rule 6DD exemptions & Sec 269ST ₹2 Lakh aggregate cash receipt threshold.',
        linkedSchedules: ['Cash Flow Statement', '3CD Clause 21(d) & 31', 'BRS Schedule'],
        defaultRows: [
          { slNo: 1, particulars: 'Cash-in-Hand (Main Imprest Vault)', scheduleRef: 'CB-01', cyAmount: 145000, pyAmount: 112000, taxActRef: 'Sec 40A(3) / Rule 6DD', remarks: 'Verified 31-Mar-2026' },
          { slNo: 2, particulars: 'Petty Cash Float (Single-Day < ₹10,000 Check)', scheduleRef: 'PCB-01', cyAmount: 25000, pyAmount: 20000, taxActRef: '3CD Cl. 21(d)', remarks: 'Zero 40A(3) breach' },
          { slNo: 3, particulars: 'Cash Receipts Checked for ₹2L Limit u/s 269ST', scheduleRef: 'CR-269ST', cyAmount: 185000, pyAmount: 160000, taxActRef: 'Sec 269ST', remarks: 'Within ₹2,00,000 cap' },
          { slNo: 4, particulars: 'Current Bank Book Balance (Scheduled Banks)', scheduleRef: 'BB-01', cyAmount: 1960000, pyAmount: 1540000, taxActRef: 'BRS Matched', remarks: 'Banking Suite linked' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Clause 36 / Cash Mode)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 & Rules, 2026',
        templateSubtitle: 'Cash Payment Disallowance under Clause 36 & Prescribed Mode Controls',
        applicableRules: 'IT Act 2025 Clause 36 (Cash > ₹10,000 Disallowance) & Electronic Mode Prescriptions',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
        statutoryCitations: ['Clause 36(1)', 'IT Rules 2026 Mode Exceptions', 'Clause 185–187 Cash Loan/Receipt'],
        calculationRules: 'Closing Cash/Bank = Opening + Receipts - Payments; non-electronic cash payments > ₹10,000 disallowed under Clause 36.',
        validationRules: 'Cross-validate UPI/NEFT/RTGS trail; flag cash payments > ₹10,000 outside Rules 2026 exceptions.',
        linkedSchedules: ['Cash Flow Statement', 'Cl. 63 Audit Cash Register', 'BRS Schedule'],
        defaultRows: [
          { slNo: 1, particulars: 'Cash-in-Hand Opening Rollover (TY 2026-27)', scheduleRef: 'CB-TY26', cyAmount: 152000, pyAmount: 145000, taxActRef: 'Clause 36(1)', remarks: 'TY opening verified' },
          { slNo: 2, particulars: 'Petty Cash Expenses (< ₹10,000 Per Day Cap)', scheduleRef: 'PCB-TY26', cyAmount: 28000, pyAmount: 25000, taxActRef: 'Clause 36(1) / Rules 2026', remarks: 'Compliant w/ e-mode rule' },
          { slNo: 3, particulars: 'High-Value Cash Receipts Compliance Check', scheduleRef: 'CR-CL187', cyAmount: 190000, pyAmount: 185000, taxActRef: 'IT Act 2025 Cl. 187', remarks: 'No breach >= ₹2L' },
          { slNo: 4, particulars: 'Scheduled Bank & Digital Wallet Clearing Balance', scheduleRef: 'BB-TY26', cyAmount: 2140000, pyAmount: 1960000, taxActRef: 'BRS Matched', remarks: 'RTGS/UPI reconciled' },
        ],
      },
    },
  },
  {
    templateId: 'PRF-A03',
    category: 'A',
    categoryName: 'A. Accounting Proformas (Books & Registers)',
    templateName: 'Day Books Summary (Sales, Purchase, Journal, Debit & Credit Notes)',
    governingAct: 'GST_LAW',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'CGST Rules 56 (Books of Accounts) & IT Audit Books Verification',
    entityTypes: ['Company', 'LLP', 'Firm', 'Proprietorship'],
    effectiveDate: '2025-04-01',
    classification: 'Internal',
    calculationRules: 'Net Taxable Turnover = Sales Register - Credit Notes + Debit Notes.',
    validationRules: 'Must reconcile 100% with GSTR-1 Table 4–9 and GSTR-3B Table 3.1.',
    linkedSchedules: ['GST Sales Register', 'Purchase Register', 'P&L Turnover'],
    defaultRows: [
      { slNo: 1, particulars: 'Gross Sales Day Book (B2B + B2C + Exports)', scheduleRef: 'SB-01', cyAmount: 14250000, pyAmount: 11800000, taxActRef: 'GSTR-1 / 3B', remarks: 'Reconciled' },
      { slNo: 2, particulars: 'Less: Credit Notes Issued (Returns / Discounts)', scheduleRef: 'CN-01', cyAmount: 320000, pyAmount: 210000, taxActRef: 'CGST Sec 34', remarks: 'Before 30-Nov cutoff' },
      { slNo: 3, particulars: 'Purchase Day Book (Taxable Goods & Services)', scheduleRef: 'PB-01', cyAmount: 8450000, pyAmount: 7100000, taxActRef: 'GSTR-2B Recon', remarks: 'ITC eligibility verified' },
      { slNo: 4, particulars: 'Debit Notes & Purchase Price Adjustments', scheduleRef: 'DN-01', cyAmount: 145000, pyAmount: 95000, taxActRef: 'CGST Sec 34', remarks: 'Matched in 2B' },
    ],
  },

  // B. FINANCIAL STATEMENT PROFORMAS
  {
    templateId: 'PRF-B01',
    category: 'B',
    categoryName: 'B. Financial Statement & Schedule Proformas',
    templateName: 'Schedule III Balance Sheet & Statement of Profit & Loss (Companies)',
    governingAct: 'COMPANIES_ACT',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'Companies Act 2013 Division I (AS) / Division II (Ind AS)',
    entityTypes: ['Private Limited Company', 'Public Limited Company', 'Section 8'],
    effectiveDate: '2021-04-01',
    classification: 'Prescribed',
    calculationRules: 'Total Assets = Equity + Non-Current Liabilities + Current Liabilities.',
    validationRules: 'Includes Ageing for Trade Receivables/Payables, Ratios, Benami & Crypto Disclosures.',
    linkedSchedules: ['Notes 1–28', 'Deferred Tax Working', 'AOC-4'],
    defaultRows: [
      { slNo: 1, particulars: 'I. Equity Share Capital & Reserves/Surplus', scheduleRef: 'Note-1/2', cyAmount: 5200000, pyAmount: 4400000, taxActRef: 'Sch III Pt I', remarks: 'Shareholding >5% disclosed' },
      { slNo: 2, particulars: 'II. Non-Current Borrowings & Deferred Tax Liab.', scheduleRef: 'Note-3/4', cyAmount: 1800000, pyAmount: 2100000, taxActRef: 'AS-22 / Ind AS 12', remarks: 'Security & Charge reg.' },
      { slNo: 3, particulars: 'III. Current Liabilities (Trade Payables & Provisions)', scheduleRef: 'Note-5/6', cyAmount: 1350000, pyAmount: 1120000, taxActRef: 'MSME Discl.', remarks: 'Due/Undue ageing attached' },
      { slNo: 4, particulars: 'IV. Non-Current Assets (PPE, CWIP & Investments)', scheduleRef: 'Note-7/8', cyAmount: 4950000, pyAmount: 4520000, taxActRef: 'Sch II Dep', remarks: 'Title deeds in Co. name' },
      { slNo: 5, particulars: 'V. Current Assets (Inventory, Debtors, Cash & Bank)', scheduleRef: 'Note-9/11', cyAmount: 3400000, pyAmount: 3100000, taxActRef: 'AS-2 / BRS', remarks: 'Matches Balance Sheet total' },
    ],
  },
  {
    templateId: 'PRF-B02',
    category: 'B',
    categoryName: 'B. Financial Statement & Schedule Proformas',
    templateName: 'ICAI Non-Corporate Financial Statements (Firm / LLP / Proprietorship)',
    governingAct: 'ICAI_SA',
    actScope: 'DUAL_VERSIONED',
    applicableRules: 'ICAI Guidance Note on Non-Corporate Financial Statements & Partner Cap (40(b) / Cl. 35(e))',
    entityTypes: ['LLP', 'Partnership Firm', 'Proprietorship'],
    effectiveDate: '2024-04-01',
    classification: 'Prescribed',
    calculationRules: 'Partners Capital + Current A/c = Opening + Share of Profit + Int. + Remun. - Drawings.',
    validationRules: 'Partner Remuneration & Interest capped per statutory slab; 10% partner TDS > ₹20k.',
    linkedSchedules: ['Partners Capital A/c', 'Partners Current A/c', 'ITR-3/5 BS'],
    defaultRows: [
      { slNo: 1, particulars: 'Partners Fixed Capital Contribution', scheduleRef: 'Sch-A1', cyAmount: 2000000, pyAmount: 2000000, taxActRef: 'LLP / Firm Deed', remarks: 'Verified with Deed' },
      { slNo: 2, particulars: 'Partners Current Account (Int., Remun. & Profit Share less Drawings)', scheduleRef: 'Sch-A2', cyAmount: 1480000, pyAmount: 1050000, taxActRef: '40(b) & 194T', remarks: '10% TDS 194T > ₹20k' },
      { slNo: 3, particulars: 'Trading Gross Profit & Net Business Profit', scheduleRef: 'P&L', cyAmount: 960000, pyAmount: 820000, taxActRef: 'Sec 28–44', remarks: 'Transfers to ITR-5/3' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 40(b) + Sec 194T)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 (ICAI Non-Corp GN)',
        templateSubtitle: 'Partners Remuneration u/s 40(b) & TDS u/s 194T',
        applicableRules: 'ICAI Non-Corporate GN + IT Act 1961 Sec 40(b) Revised Slab & Sec 194T',
        effectiveWindow: 'FY 2025-26 (AY 2026-27)',
        statutoryCitations: ['Sec 40(b)', 'Sec 194T (10%)', 'ITR-3 / ITR-5 BS & P&L'],
        calculationRules: 'Allowable Remuneration = Higher of ₹3L or 90% on first ₹6L book profit + 60% on balance; Interest max 12% p.a.',
        validationRules: 'Verify 10% TDS deduction u/s 194T on partner remuneration/interest > ₹20,000 in FY 2025-26.',
        linkedSchedules: ['Partners Capital A/c', 'Form 26Q (194T)', 'ITR-5 Balance Sheet'],
        defaultRows: [
          { slNo: 1, particulars: 'Partners Fixed Capital Contribution (Deed Verified)', scheduleRef: 'Sch-A1', cyAmount: 2000000, pyAmount: 2000000, taxActRef: 'Partnership / LLP Deed', remarks: 'Signed deed on record' },
          { slNo: 2, particulars: 'Partner Remuneration & Interest Allowable u/s 40(b)', scheduleRef: 'Sch-40b', cyAmount: 780000, pyAmount: 660000, taxActRef: 'Sec 40(b) & 194T', remarks: '10% TDS deducted in 26Q' },
          { slNo: 3, particulars: 'Net Business Profit (Transferred to Partners Current A/c)', scheduleRef: 'P&L-Net', cyAmount: 960000, pyAmount: 820000, taxActRef: 'Sec 28–44AD', remarks: 'ITR-5 Sch BP matched' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Cl. 35(e) + Cl. 393)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 (ICAI Non-Corp GN)',
        templateSubtitle: 'Partners Remuneration under Clause 35(e) & Withholding under Clause 393',
        applicableRules: 'ICAI Non-Corporate GN + IT Act 2025 Clause 35(e) & Clause 393 Table',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
        statutoryCitations: ['Clause 35(e)', 'Clause 393 (Partner TDS)', 'Rules 2026 ITR-5 Equiv.'],
        calculationRules: 'Allowable Working Partner Remuneration follows Clause 35(e) ceiling (90% first ₹6L / 60% balance) & 12% interest cap.',
        validationRules: 'Verify 10% quarterly TDS on aggregate partner remuneration/interest > ₹20,000 under Clause 393.',
        linkedSchedules: ['Partners Capital A/c', 'Cl. 393 TDS Register', 'TY 2026-27 ITR-5'],
        defaultRows: [
          { slNo: 1, particulars: 'Partners Fixed Capital Opening Balance (TY 2026-27)', scheduleRef: 'Sch-A1', cyAmount: 2250000, pyAmount: 2000000, taxActRef: 'LLP / Firm Deed', remarks: 'TY opening rolled over' },
          { slNo: 2, particulars: 'Partner Remuneration & Interest Allowable (Cl. 35(e))', scheduleRef: 'Sch-35e', cyAmount: 840000, pyAmount: 780000, taxActRef: 'Cl. 35(e) & Cl. 393', remarks: '10% TDS under Cl. 393' },
          { slNo: 3, particulars: 'Net Taxable Firm Income (30% Rate + Cl. 206 AMT Check)', scheduleRef: 'P&L-TY', cyAmount: 1080000, pyAmount: 960000, taxActRef: 'Cl. 26–63', remarks: 'Partner share exempt Cl. 11' },
        ],
      },
    },
  },
  {
    templateId: 'PRF-B03',
    category: 'B',
    categoryName: 'B. Financial Statement & Schedule Proformas',
    templateName: 'Fixed Assets Register & Dual Depreciation Schedule (Book vs IT Act)',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Sec 32 / Rule 5 Block WDV ↔ 2025 Clause 33 / Rules 2026 Block WDV',
    entityTypes: ['All Entities'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'IT Block Dep = (Op WDV + Add >=180d - Sale)*Rate + (Add <180d)*Rate*50%.',
    validationRules: 'Difference between Book Dep and Tax Dep feeds Deferred Tax Asset/Liability (AS-22).',
    linkedSchedules: ['Accounting Asset Tab', 'Tax Audit Asset Block', 'ITR Sch DPM/DOA'],
    defaultRows: [
      { slNo: 1, particulars: 'Plant & Machinery Block (15% IT WDV)', scheduleRef: 'Block-15%', cyAmount: 1450000, pyAmount: 1620000, taxActRef: 'Sec 32 / Cl. 33', remarks: 'Half-rate checked for Oct–Mar' },
      { slNo: 2, particulars: 'Computers & Software Block (40% IT WDV)', scheduleRef: 'Block-40%', cyAmount: 240000, pyAmount: 310000, taxActRef: 'Sec 32 / Cl. 33', remarks: 'ERP licenses included' },
      { slNo: 3, particulars: 'Deferred Tax Timing Difference (Book WDV - Tax WDV)', scheduleRef: 'AS-22', cyAmount: 185000, pyAmount: 140000, taxActRef: 'DTL / DTA @ 25.17%', remarks: 'Posted to P&L Tax Exp' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 32 & Rule 5)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 · Sec 32 Block Depreciation',
        templateSubtitle: 'Rule 5 Appendix I Block Schedule & Form 3CD Clause 18 Alignment',
        applicableRules: 'IT Act 1961 Sec 32, Sec 43(6) WDV, Rule 5 Appendix I & 3CD Clause 18',
        effectiveWindow: 'FY 2025-26 (AY 2026-27) & Prior Years',
        statutoryCitations: ['Sec 32(1)', 'Sec 43(6) Block WDV', 'Rule 5 Appendix I', 'Form 3CD Cl. 18'],
        calculationRules: '1961 Block Dep = (Op WDV + Add >=180d - Sale Proceeds)*Rate + (Add <180d)*Rate*50%.',
        validationRules: 'Reconciles strictly to Form 3CD Clause 18 and ITR Schedule DPM / DOA; feeds AS-22 DTA/DTL.',
        linkedSchedules: ['Accounting Fixed Assets', 'Form 3CD Clause 18', 'ITR Sch DPM/DOA'],
        defaultRows: [
          { slNo: 1, particulars: 'Plant & Machinery Block (15% WDV u/s 32)', scheduleRef: 'DPM-15%', cyAmount: 1450000, pyAmount: 1620000, taxActRef: 'Sec 32(1)(ii)', remarks: 'Put to use <180d @ 7.5%' },
          { slNo: 2, particulars: 'Computers & Software Block (40% WDV u/s 32)', scheduleRef: 'DPM-40%', cyAmount: 240000, pyAmount: 310000, taxActRef: 'Rule 5 App I', remarks: '3CD Cl. 18 matched' },
          { slNo: 3, particulars: 'Closing WDV Carried Forward to Tax Year 2026-27', scheduleRef: 'WDV-CF', cyAmount: 1690000, pyAmount: 1930000, taxActRef: 'Sec 43(6) Bridge', remarks: 'Transfers to 2025 Act Op. WDV' },
          { slNo: 4, particulars: 'Deferred Tax Timing Difference (Books vs 1961 Tax WDV)', scheduleRef: 'AS-22', cyAmount: 185000, pyAmount: 140000, taxActRef: 'DTL / DTA @ 25.17%', remarks: 'Posted to P&L Tax Exp' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Clause 33 & Rules 2026)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 · Clause 33 Depreciation',
        templateSubtitle: 'Transitional Opening WDV Rollover from FY 2025-26 & Clause 33 Allowance',
        applicableRules: 'IT Act 2025 Clause 33 (Depreciation Allowance), Rules 2026 Tables & Transitional Savings Rule',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
        statutoryCitations: ['Clause 33', 'Clause 41 WDV Continuity', 'IT Rules 2026 Asset Tables'],
        calculationRules: 'TY 2026-27 Opening WDV = Closing WDV as on 31-Mar-2026 u/s 43(6); Half-rate (<180d) rule retained under Clause 33.',
        validationRules: 'Zero break in Block Opening WDV continuity between 1961 Act Closing WDV and 2025 Act Opening WDV.',
        linkedSchedules: ['Accounting Fixed Assets', 'Cl. 63 Audit Block', '2025 Act Transitional WDV'],
        defaultRows: [
          { slNo: 1, particulars: 'Plant & Machinery Block — Rolled Over Op. WDV + TY Add. (15%)', scheduleRef: 'CL33-15%', cyAmount: 1680000, pyAmount: 1450000, taxActRef: 'Clause 33 / Cl. 41', remarks: '1961 Closing WDV rolled over' },
          { slNo: 2, particulars: 'Computers & Software Block (40% Rules 2026)', scheduleRef: 'CL33-40%', cyAmount: 295000, pyAmount: 240000, taxActRef: 'Rules 2026 Table', remarks: 'ERP SaaS capitalized checked' },
          { slNo: 3, particulars: 'Unabsorbed Depreciation Brought Forward (Transitional Continuity)', scheduleRef: 'UBD-TY26', cyAmount: 0, pyAmount: 0, taxActRef: 'Clause 33(4)', remarks: 'Indefinite carry-forward' },
          { slNo: 4, particulars: 'Deferred Tax Timing Difference (Books vs Clause 33 WDV)', scheduleRef: 'AS-22', cyAmount: 198000, pyAmount: 185000, taxActRef: 'DTL / DTA', remarks: 'Schedule III Note updated' },
        ],
      },
    },
  },
  {
    templateId: 'PRF-B04',
    category: 'B',
    categoryName: 'B. Financial Statement & Schedule Proformas',
    templateName: 'Detailed Balance Sheet Schedules (Loans, Debtors, Creditors, Stock, BRS, Provisions, RPT)',
    governingAct: 'ICAI_SA',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'ICAI AS-18 RPT, AS-2 Stock Valuation, AS-29 Provisions & Contingencies',
    entityTypes: ['All Entities'],
    effectiveDate: '2025-04-01',
    classification: 'Illustrative',
    calculationRules: 'Reconciles sub-schedules directly to main Balance Sheet line items.',
    validationRules: 'Closing Stock valued at lower of Cost or NRV; Contingent Liabilities excluded from Balance Sheet total.',
    linkedSchedules: ['Sundry Debtors/Creditors', 'Closing Stock', 'Loan & Interest Schedule', 'RPT Note'],
    defaultRows: [
      { slNo: 1, particulars: 'Secured & Unsecured Loans + Accrued Interest', scheduleRef: 'Sch-L1', cyAmount: 1200000, pyAmount: 1450000, taxActRef: '194A / Cl. 393', remarks: 'Bank NOC/Sanction matched' },
      { slNo: 2, particulars: 'Closing Stock Valuation (FIFO / Weighted Avg, Excl. GST ITC)', scheduleRef: 'Sch-S1', cyAmount: 980000, pyAmount: 840000, taxActRef: 'Sec 145A / Cl. 142', remarks: 'Physical stock sheet signed' },
      { slNo: 3, particulars: 'Outstanding Expenses, Prepaid Expenses & Advances Recoverable', scheduleRef: 'Sch-O1', cyAmount: 215000, pyAmount: 175000, taxActRef: 'Accrual Basis', remarks: 'TDS deducted on year-end prov.' },
      { slNo: 4, particulars: 'Investments (Quoted/Unquoted) & Contingent Liabilities Note', scheduleRef: 'Sch-I1', cyAmount: 450000, pyAmount: 450000, taxActRef: 'Sec 186 / AS-29', remarks: 'Pending litigations disclosed' },
      { slNo: 5, particulars: 'Related Party Transactions (Key Managerial & Associate Entities)', scheduleRef: 'Note-RPT', cyAmount: 620000, pyAmount: 540000, taxActRef: '40A(2)(b) / AS-18', remarks: 'Arm-length pricing noted' },
    ],
  },

  // C. INCOME TAX PROFORMAS (1961 & 2025 EXPLICIT VERSIONS + DEDICATED SCHEDULES)
  {
    templateId: 'PRF-C01',
    category: 'C',
    categoryName: 'C. Income Tax Proformas (Dual Act 1961 & 2025)',
    templateName: 'Comprehensive 5-Head Statement of Total Income & Tax (Old vs New Regime)',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Act Sec 14–115BAC(1A) ↔ 2025 Act Clauses 13–202',
    entityTypes: ['Individual', 'HUF', 'Firm', 'Company'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'GTI = Salary + HP + PGBP + CG + OS; TI = GTI - Eligible Deductions; Tax + Surcharge + 4% HEC.',
    validationRules: '₹60,000 rebate capped at ₹12L normal taxable income; Non-Residents excluded from rebate.',
    linkedSchedules: ['Tax Computation Engine', 'AIS / 26AS Recon', 'Advance Tax'],
    defaultRows: [
      { slNo: 1, particulars: '1. Income from Salaries (Net of Std Ded ₹75k / ₹50k)', scheduleRef: 'Head-Sal', cyAmount: 1200000, pyAmount: 1080000, taxActRef: 'Sec 15-17', remarks: 'Matches Form 16 Part B' },
      { slNo: 2, particulars: '2. Income from House Property', scheduleRef: 'Head-HP', cyAmount: 180000, pyAmount: 165000, taxActRef: 'Sec 22-25', remarks: 'Municipal tax receipt checked' },
      { slNo: 3, particulars: '3. Profits & Gains of Business/Profession', scheduleRef: 'Head-PGBP', cyAmount: 1450000, pyAmount: 1290000, taxActRef: 'Sec 28-44', remarks: '3CD disallowances added' },
      { slNo: 4, particulars: '4. Capital Gains (STCG 111A @20% & LTCG 112A/112 @12.5%)', scheduleRef: 'Head-CG', cyAmount: 320000, pyAmount: 150000, taxActRef: 'Sec 45-55', remarks: 'Post 23-Jul-2024 rates' },
      { slNo: 5, particulars: '5. Income from Other Sources', scheduleRef: 'Head-OS', cyAmount: 95000, pyAmount: 82000, taxActRef: 'Sec 56-59', remarks: 'Matched with AIS/TIS' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (FY/AY Dual-Year)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 & Rules, 1962',
        templateSubtitle: 'Sec 14–115BAC(1A) Total Income Working (FY 2025-26 / AY 2026-27 & Prior)',
        applicableRules: 'IT Act 1961 Sec 14–59, Chapter VI-A, Sec 115BAC(1A) & Sec 87A (Finance Act 2025 Slabs)',
        effectiveWindow: 'FY 2025-26 (AY 2026-27) & Prior Assessment Years',
        statutoryCitations: ['Sec 15–17 Salary', 'Sec 22–25 HP', 'Sec 28–44 PGBP', 'Sec 45–55 CG', 'Sec 115BAC(1A) & 87A'],
        calculationRules: 'GTI = Sum of 5 Heads; TI = GTI - Ch. VI-A; Finance Act 2025 slabs (0–4L Nil to >24L 30%) + ₹60,000 Sec 87A rebate <= ₹12L.',
        validationRules: 'Returns filed in July–Dec 2026 for FY 2025-26 remain strictly under 1961 Act; Form 10-IEA needed to opt out to Old Regime with business income.',
        linkedSchedules: ['ITR-1..7 Schedule B-TI', 'AIS / 26AS Recon', 'Advance Tax u/s 208–211'],
        defaultRows: [
          { slNo: 1, particulars: '1. Income from Salaries (Net of Sec 16(ia) Std Ded ₹75k New / ₹50k Old)', scheduleRef: 'Sec 15-17', cyAmount: 1200000, pyAmount: 1080000, taxActRef: 'Sec 15–17', remarks: 'Form 16 Part B matched' },
          { slNo: 2, particulars: '2. Income from House Property (Net of 30% u/s 24(a) & 24(b))', scheduleRef: 'Sec 22-25', cyAmount: 180000, pyAmount: 165000, taxActRef: 'Sec 22–25', remarks: '71(3A) ₹2L loss cap' },
          { slNo: 3, particulars: '3. Business / Profession Income (after Sec 32, 40(a), 43B(h))', scheduleRef: 'Sec 28-44', cyAmount: 1450000, pyAmount: 1290000, taxActRef: 'Sec 28–44AD', remarks: '3CD adjustments added' },
          { slNo: 4, particulars: '4. Capital Gains (STCG 111A @20% & LTCG 112A/112 @12.5%)', scheduleRef: 'Sec 45-55', cyAmount: 320000, pyAmount: 150000, taxActRef: 'Sec 111A / 112A', remarks: 'Excluded from 87A rebate' },
          { slNo: 5, particulars: '5. Income from Other Sources (Dividend, Interest, Buyback 2(22)(f))', scheduleRef: 'Sec 56-59', cyAmount: 95000, pyAmount: 82000, taxActRef: 'Sec 56–59', remarks: 'AIS / TIS reconciled' },
          { slNo: 6, particulars: '6. Less: Chapter VI-A Deductions (80CCD(2) 14% / Old 80C/80D)', scheduleRef: 'Ch. VI-A', cyAmount: 150000, pyAmount: 125000, taxActRef: 'Sec 80C–80U', remarks: '80CCD(2) valid in New Reg.' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Unified Tax Year)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 & Rules, 2026',
        templateSubtitle: 'Clauses 13–95 Five Heads, Chapter VIII Deductions & Clause 202 Default Regime',
        applicableRules: 'IT Act 2025 Clauses 13–95, Chapter VIII (Cl. 123–154), Clause 202 Default Slabs & Clause 156 Rebate',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
        statutoryCitations: ['Cl. 15–19 Salary', 'Cl. 20–22 HP', 'Cl. 26–64 PGBP', 'Cl. 67–86 CG', 'Cl. 202 & 156'],
        calculationRules: 'Unified Tax Year GTI = Sum of 5 Heads (Cl. 13); TI = GTI - Ch. VIII; Baseline Default Slabs (Cl. 202) + ₹60,000 rebate <= ₹12L (Cl. 156).',
        validationRules: 'Single Tax Year eliminates PY/AY confusion; Transitional opening losses & MAT credits carried forward seamlessly.',
        linkedSchedules: ['Rules 2026 Schedule TI', 'AIS / TIS Recon', 'Advance Tax Schedule'],
        defaultRows: [
          { slNo: 1, particulars: '1. Income from Salaries (Cl. 15–19, Std Ded ₹75,000 Default)', scheduleRef: 'Cl. 15-19', cyAmount: 1320000, pyAmount: 1200000, taxActRef: 'Clause 15–19', remarks: 'Cl. 392 payroll aligned' },
          { slNo: 2, particulars: '2. Income from House Property (Cl. 20–22 Residential Rule)', scheduleRef: 'Cl. 20-22', cyAmount: 195000, pyAmount: 180000, taxActRef: 'Clause 20–22', remarks: 'Two self-occupied relief' },
          { slNo: 3, particulars: '3. Business / Profession (Cl. 26–64 incl. Cl. 33 Dep & Cl. 37(g))', scheduleRef: 'Cl. 26-64', cyAmount: 1620000, pyAmount: 1450000, taxActRef: 'Clause 26–64', remarks: 'Cl. 63 Audit reconciled' },
          { slNo: 4, particulars: '4. Capital Gains (Cl. 67–86; STCG 20% Cl. 196 & LTCG 12.5% Cl. 197–198)', scheduleRef: 'Cl. 67-86', cyAmount: 350000, pyAmount: 320000, taxActRef: 'Cl. 196–198', remarks: '₹1.25L LTCG exemption' },
          { slNo: 5, particulars: '5. Income from Other Sources (Cl. 92–95 incl. 2(40)(f) Buyback)', scheduleRef: 'Cl. 92-95', cyAmount: 110000, pyAmount: 95000, taxActRef: 'Clause 92–95', remarks: 'Family pension ₹25k' },
          { slNo: 6, particulars: '6. Less: Chapter VIII Deductions (Employer NPS Cl. 124 / Old Opt-in)', scheduleRef: 'Ch. VIII', cyAmount: 165000, pyAmount: 150000, taxActRef: 'Cl. 123–154', remarks: '14% NPS in Default Reg.' },
        ],
      },
    },
  },
  {
    templateId: 'PRF-C02',
    category: 'C',
    categoryName: 'C. Income Tax Proformas (Dual Act 1961 & 2025)',
    templateName: 'Disallowances (40(a), 43B(h) MSME, 37) & MAT / AMT Proforma',
    governingAct: 'ACT_2025',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Sec 40(a)(ia)/43B(h)/115JB/115JC ↔ 2025 Cl. 35/37(g)/206',
    entityTypes: ['Company', 'LLP', 'Firm', 'Tax Audit Assessee'],
    effectiveDate: '2026-04-01',
    classification: 'Prescribed',
    calculationRules: '30% Disallowance on non-TDS; 100% Disallowance on overdue Micro & Small payables.',
    validationRules: 'MAT @ 15% of Book Profit (N/A for 22% Concessional Companies); AMT @ 18.5% > ₹20L.',
    linkedSchedules: ['Tax Audit MSME/TDS Cl.', 'ITR-6 Sch MAT', 'ITR-5 Sch AMT'],
    defaultRows: [
      { slNo: 1, particulars: '30% Disallowance on Resident Expenses without TDS', scheduleRef: '40(a)(ia)', cyAmount: 90000, pyAmount: 45000, taxActRef: 'Sec 40(a) / Cl. 35', remarks: 'Verified with 26Q Q1-Q4' },
      { slNo: 2, particulars: 'MSME Creditors Unpaid beyond 15/45 Days as on 31-Mar', scheduleRef: '43B(h)', cyAmount: 125000, pyAmount: 80000, taxActRef: 'Sec 43B(h) / Cl. 37(g)', remarks: 'Allowed next year on payment' },
      { slNo: 3, particulars: 'MAT / AMT Credit Carried Forward & Set-off Check', scheduleRef: 'MAT/AMT', cyAmount: 210000, pyAmount: 210000, taxActRef: '115JAA / Cl. 206', remarks: '15-yr carry forward window' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 40(a) / 43B(h) / 115JB)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 & Rules, 1962',
        templateSubtitle: '3CD Clause 21/22/26 Disallowances & MAT u/s 115JB / AMT u/s 115JC',
        applicableRules: 'IT Act 1961 Sec 40(a)(ia), Sec 43B(a)–(h), Sec 115JB (15% MAT) & Sec 115JC (18.5% AMT)',
        effectiveWindow: 'FY 2025-26 (AY 2026-27) & Prior Years',
        statutoryCitations: ['Sec 40(a)(ia) 30%', 'Sec 43B(h) MSME', 'Sec 36(1)(va) EPF/ESI', 'Sec 115JB / 115JC'],
        calculationRules: 'Add back 30% of resident payments lacking TDS u/s 40(a)(ia), 100% of overdue Micro/Small payables u/s 43B(h), and delayed employee PF/ESI u/s 36(1)(va).',
        validationRules: 'MAT u/s 115JB inapplicable to companies opting u/s 115BAA/115BAB; Form 29B/29C certified.',
        linkedSchedules: ['3CD Clauses 21, 22 & 26', 'Form 29B (MAT)', 'ITR-5/6 Sch BP'],
        defaultRows: [
          { slNo: 1, particulars: '30% Disallowance on Resident Expenses without TDS u/s 40(a)(ia)', scheduleRef: '3CD-21(b)', cyAmount: 90000, pyAmount: 45000, taxActRef: 'Sec 40(a)(ia)', remarks: '26Q Q1–Q4 matched' },
          { slNo: 2, particulars: 'Overdue Micro & Small Enterprise Payables (>15/45d) u/s 43B(h)', scheduleRef: '3CD-22/26', cyAmount: 125000, pyAmount: 80000, taxActRef: 'Sec 43B(h)', remarks: 'Udyam Reg verified' },
          { slNo: 3, particulars: 'Delayed Employee PF/ESI Contribution Disallowed u/s 36(1)(va)', scheduleRef: '3CD-20(b)', cyAmount: 18500, pyAmount: 0, taxActRef: 'Sec 36(1)(va)', remarks: 'Checkmate Services rule' },
          { slNo: 4, particulars: 'MAT / AMT Credit C/F to Tax Year 2026-27 (Sec 115JAA / 115JD)', scheduleRef: '29B/29C', cyAmount: 210000, pyAmount: 210000, taxActRef: 'Sec 115JAA / 115JD', remarks: '15-AY rollover valid' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Cl. 35 / Cl. 37(g) / Cl. 206)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 & Rules, 2026',
        templateSubtitle: 'Clause 35 TDS Disallowance, Clause 37(g) MSME Cutoff & Clause 206 MAT/AMT',
        applicableRules: 'IT Act 2025 Clause 35(a) (30% TDS), Clause 37(g) (MSME 15/45-Day), Clause 32 & Clause 206 MAT/AMT',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
        statutoryCitations: ['Clause 35(a)', 'Clause 37(g) MSME', 'Clause 32(1)(b) PF/ESI', 'Clause 206 MAT/AMT'],
        calculationRules: '30% Disallowance u/Cl. 35(a) if Cl. 393 TDS defaulted; 100% Disallowance u/Cl. 37(g) for unpaid Micro/Small dues as on 31-Mar-2027.',
        validationRules: 'MAT/AMT transitional credit from 1961 Act Sec 115JAA/115JD permitted under Clause 206 savings provisions.',
        linkedSchedules: ['Cl. 63 Audit Disallowances', 'Rules 2026 MAT/AMT Cert.', '1961 Credit Rollover'],
        defaultRows: [
          { slNo: 1, particulars: '30% Disallowance for Non-Deduction / Late Deposit of Cl. 393 TDS', scheduleRef: 'Cl.35(a)', cyAmount: 60000, pyAmount: 90000, taxActRef: 'Clause 35(a)', remarks: 'Reclaimed upon TY deposit' },
          { slNo: 2, particulars: 'MSME Overdue Creditors Disallowed / Prior Reversal u/Cl. 37(g)', scheduleRef: 'Cl.37(g)', cyAmount: 95000, pyAmount: 125000, taxActRef: 'Clause 37(g)', remarks: 'PY ₹1.25L allowed on pay' },
          { slNo: 3, particulars: 'Employee PF / ESI Statutory Deposit Compliance (Cl. 32)', scheduleRef: 'Cl.32', cyAmount: 0, pyAmount: 18500, taxActRef: 'Clause 32', remarks: '100% timely in TY 26-27' },
          { slNo: 4, particulars: 'Transitional MAT / AMT Credit Utilized under Clause 206', scheduleRef: 'Cl.206', cyAmount: 165000, pyAmount: 210000, taxActRef: 'Clause 206', remarks: '₹45k set off in TY 26-27' },
        ],
      },
    },
  },
  {
    templateId: 'PRF-C03',
    category: 'C',
    categoryName: 'C. Income Tax Proformas (Dual Act 1961 & 2025)',
    templateName: '1961-Act Reassessment (Sec 148/148A), Sec 154 & Appellate (CIT(A)/ITAT) Legacy Pack',
    governingAct: 'ACT_1961',
    actScope: 'ACT_1961_ONLY',
    applicableRules: 'Income-tax Act, 1961 Repeal & Savings Clause (Sec 147–151, 154, 246A, 250, 253)',
    entityTypes: ['All Entities with Pre-2026 Assessment Proceedings'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Tracks original returned income, 148A show-cause additions, pre-deposit (20%), and disputed tax.',
    validationRules: 'Strictly governed by 1961 Act limitation & section numbering even if heard/disposed in 2026 or later.',
    linkedSchedules: ['Form 35 Appeal', 'Form 36 ITAT', '26AS/154 Demand Recon'],
    defaultRows: [
      { slNo: 1, particulars: 'Income Originally Assessed / Processed u/s 143(1) or 143(3)', scheduleRef: '1961-Orig', cyAmount: 2250000, pyAmount: 2250000, taxActRef: 'Sec 143(1)/(3)', remarks: 'AY 2023-24 / AY 2024-25' },
      { slNo: 2, particulars: 'Alleged Escaped Income in Sec 148A(b) Notice / Addition', scheduleRef: 'Sec-148A', cyAmount: 850000, pyAmount: 0, taxActRef: 'Sec 148 / 149 Limit', remarks: 'Sanction u/s 151 checked' },
      { slNo: 3, particulars: '20% Stay Pre-Deposit Paid Pending CIT(A) Form 35 Disposal', scheduleRef: 'Sec-220(6)', cyAmount: 62000, pyAmount: 0, taxActRef: 'Form 35 / CBDT Inst.', remarks: 'Challan 280 attached' },
    ],
  },
  {
    templateId: 'PRF-C04',
    category: 'C',
    categoryName: 'C. Income Tax Proformas (Dual Act 1961 & 2025)',
    templateName: '2025-Act Unified Tax Year Transitional Rollover (Losses, WDV & MAT/TDS Credits)',
    governingAct: 'ACT_2025',
    actScope: 'ACT_2025_ONLY',
    applicableRules: 'Income-tax Act, 2025 Transitional Savings & Opening Balance Rules, 2026',
    entityTypes: ['All Entities Transitioning from FY 2025-26 to TY 2026-27'],
    effectiveDate: '2026-04-01',
    classification: 'Prescribed',
    calculationRules: 'TY 2026-27 Opening Carried-Forward Pools = Closing Assessed Pools as on 31-Mar-2026.',
    validationRules: 'Reconciles 1961 Act AY 2026-27 Schedule CFL/UD/MATC line-by-line into 2025 Act opening balances.',
    linkedSchedules: ['AY 2026-27 Return CFL', 'Clause 33 Opening WDV', 'Clause 206 Credit Pool'],
    defaultRows: [
      { slNo: 1, particulars: 'Brought-Forward Business & Capital Losses (8-Year Window Preserved)', scheduleRef: 'TR-Loss', cyAmount: 420000, pyAmount: 420000, taxActRef: '2025 Transitional Cl.', remarks: 'From AY 2026-27 Sch CFL' },
      { slNo: 2, particulars: 'Unabsorbed Depreciation Pool Rolled Over (Indefinite Window)', scheduleRef: 'TR-UBD', cyAmount: 185000, pyAmount: 185000, taxActRef: 'Clause 33(4)', remarks: 'Reconciled w/ Sec 32(2)' },
      { slNo: 3, particulars: 'Carried-Forward MAT / AMT Credit & Unclaimed TDS Credit', scheduleRef: 'TR-Credit', cyAmount: 265000, pyAmount: 265000, taxActRef: 'Clause 206 & 392', remarks: '26AS / AIS verified' },
    ],
  },

  // D. ITR FORMS & SCHEDULES
  {
    templateId: 'PRF-D01',
    category: 'D',
    categoryName: 'D. ITR Forms & Statutory Return Schedules',
    templateName: 'ITR-1 to ITR-7 & ITR-U Form Selection & Pre-Filing Checklist Proforma',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Rule 12 (ITR-1..7) ↔ 2025 Rules 2026 Return Schema (Clause 263 / 267)',
    entityTypes: ['Individual', 'HUF', 'Firm', 'LLP', 'Company', 'Trust'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Matches taxpayer status & income sources to exact statutory return form & audit timelines.',
    validationRules: 'UDIN required for audited returns; ITR-U within 48 months carries 25%–70% additional tax.',
    linkedSchedules: ['ITR Forms Workbench', 'Pre-filled JSON'],
    defaultRows: [
      { slNo: 1, particulars: 'Total Income Declared in Return Workbench', scheduleRef: 'Part B-TI', cyAmount: 1850000, pyAmount: 1620000, taxActRef: 'Sec 139(1) / Cl. 263', remarks: 'Cross-checked w/ TIS' },
      { slNo: 2, particulars: 'TDS + TCS + Advance Tax + Self-Assessment Credits', scheduleRef: 'Sch TDS/IT', cyAmount: 295000, pyAmount: 245000, taxActRef: '26AS & Challan 280', remarks: 'BSR & CIN verified' },
      { slNo: 3, particulars: 'Net Refund Receivable / Tax Payable (incl. Interest)', scheduleRef: 'Part B-TTI', cyAmount: 18400, pyAmount: 0, taxActRef: 'Sec 140A / Cl. 266', remarks: 'Bank A/c pre-validated' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Rule 12 ITR-1..7 & ITR-U)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 · Rule 12 Return Forms',
        templateSubtitle: 'Sec 139(1)/(4)/(5)/(8A) Filing Control for AY 2026-27 & Earlier',
        applicableRules: 'IT Rules 1962 Rule 12 (ITR-1 to ITR-7), Sec 139(8A) ITR-U & Sec 140B',
        effectiveWindow: 'FY 2025-26 (AY 2026-27) & Prior AYs (even when filed Jul–Dec 2026)',
        statutoryCitations: ['Rule 12 ITR-1..7', 'Sec 139(1)/(4)/(5)', 'Sec 139(8A) ITR-U (48m)', 'Form 10-IEA'],
        calculationRules: 'Part B-TI & Part B-TTI reconciliation; Sec 234A/B/C interest + Sec 234F late fee (₹1k / ₹5k) + Sec 140B (25%–70% for ITR-U).',
        validationRules: 'Form 10-IEA required prior to 139(1) due date for business Old Regime; e-verify within 30 days.',
        linkedSchedules: ['AY 2026-27 ITR Workbench', 'AIS / TIS JSON', 'Sec 140B ITR-U Calc'],
        defaultRows: [
          { slNo: 1, particulars: 'Total Income Declared u/s 139(1) (AY 2026-27 Schedule Part B-TI)', scheduleRef: 'Part B-TI', cyAmount: 1850000, pyAmount: 1620000, taxActRef: 'Sec 139(1) / Rule 12', remarks: 'AIS/TIS matched' },
          { slNo: 2, particulars: 'TDS + TCS + Advance Tax + Self-Assessment Credits', scheduleRef: 'Sch TDS/IT', cyAmount: 295000, pyAmount: 245000, taxActRef: 'Form 26AS / 280', remarks: 'BSR & CIN matched' },
          { slNo: 3, particulars: 'Net Refund / Tax Payable (incl. 234A/B/C & 234F)', scheduleRef: 'Part B-TTI', cyAmount: 18400, pyAmount: 0, taxActRef: 'Sec 140A / 234ABC', remarks: '30-day e-verification' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Rules 2026 Cl. 263 / 267)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 · Rules 2026 Return Schema',
        templateSubtitle: 'Clause 263 Unified Tax Year Return & Clause 267 Updated Return (48 Months)',
        applicableRules: 'IT Act 2025 Clause 263 (Original/Belated/Revised), Clause 267 (ITR-U) & IT Rules 2026 Forms',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27 Returns)',
        statutoryCitations: ['Clause 263(1)–(8)', 'Clause 266 Self-Assessment', 'Clause 267 ITR-U', 'Clause 423–425 Interest'],
        calculationRules: 'Unified Tax Year return schedule; Clause 423–425 interest (1% p.m.) & Clause 267 additional tax (25%/50%/60%/70%).',
        validationRules: 'Single Tax Year tag replaces PY/AY dual fields; pre-filled AIS/26AS validation before JSON upload.',
        linkedSchedules: ['TY 2026-27 Return Workbench', 'Clause 267 Updated Return', 'AIS Recon'],
        defaultRows: [
          { slNo: 1, particulars: 'Unified Tax Year Total Income (Clause 263 Return Schedule)', scheduleRef: 'TY-TI', cyAmount: 2040000, pyAmount: 1850000, taxActRef: 'Clause 263(1)', remarks: 'Rules 2026 Schema' },
          { slNo: 2, particulars: 'Tax Credits (Cl. 392/393/394 TDS/TCS + Advance Tax)', scheduleRef: 'TY-Credits', cyAmount: 332000, pyAmount: 295000, taxActRef: 'Cl. 266 / 392–394', remarks: 'Auto-matched TIS' },
          { slNo: 3, particulars: 'Net Tax Payable / Refund (incl. Cl. 423–425 Interest)', scheduleRef: 'TY-TTI', cyAmount: 21500, pyAmount: 18400, taxActRef: 'Cl. 266 / 423–425', remarks: 'Validated bank A/c' },
        ],
      },
    },
  },

  // E. GST RETURNS & FORMS
  {
    templateId: 'PRF-E01',
    category: 'E',
    categoryName: 'E. GST Return & Register Proformas',
    templateName: 'GSTR-1 / 3B vs Books & GSTR-2B ITC Reconciliation Working Proforma',
    governingAct: 'GST_LAW',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'CGST Act Sec 16, 17(5), 37, 39 & Rule 36(4), 88A',
    entityTypes: ['GST Registered Regular Taxpayers'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Eligible ITC = GSTR-2B ITC - Blocked 17(5) - Rule 42/43 Reversals.',
    validationRules: 'Rule 88A strict offset order: IGST Credit exhausted first before CGST/SGST.',
    linkedSchedules: ['GSTR-1', 'GSTR-3B', 'GSTR-2B Recon', 'Electronic Ledgers'],
    defaultRows: [
      { slNo: 1, particulars: 'Total Output Taxable Value & Tax Liability (Incl. RCM)', scheduleRef: '3B-3.1', cyAmount: 2150000, pyAmount: 1890000, taxActRef: 'Sec 37 / Sec 9(3)', remarks: 'Matches Sales Register' },
      { slNo: 2, particulars: 'Eligible Input Tax Credit Matched with GSTR-2B', scheduleRef: '3B-4(A)', cyAmount: 1640000, pyAmount: 1410000, taxActRef: 'Sec 16(2)(aa)', remarks: '180-day payment checked' },
      { slNo: 3, particulars: 'Ineligible / Blocked Credit Reversed u/s 17(5)', scheduleRef: '3B-4(B)', cyAmount: 65000, pyAmount: 42000, taxActRef: 'Sec 17(5) / IT Cost', remarks: 'Added to business cost' },
      { slNo: 4, particulars: 'Net Cash Paid via Electronic Cash Ledger (PMT-06)', scheduleRef: '3B-6.1', cyAmount: 445000, pyAmount: 438000, taxActRef: 'Rule 88A', remarks: 'CPIN verified' },
    ],
  },
  {
    templateId: 'PRF-E02',
    category: 'E',
    categoryName: 'E. GST Return & Register Proformas',
    templateName: 'GSTR-9 / 9C Annual Reconciliation & E-Invoice / E-Way Bill Control Proforma',
    governingAct: 'GST_LAW',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'Sec 44 / Rule 80(3) (Turnover > ₹5 Cr) & Rule 48(4) E-Invoicing',
    entityTypes: ['Regular GST Taxpayers > ₹2 Cr / ₹5 Cr'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Audited Financial Turnover - Unbilled/Exempt/Other Adjustments = GSTR-9 Taxable Turnover.',
    validationRules: 'All B2B invoices above E-Invoice AATO threshold must carry valid 64-char IRN.',
    linkedSchedules: ['GSTR-9', 'GSTR-9C', 'E-Invoice Register'],
    defaultRows: [
      { slNo: 1, particulars: 'Turnover as per Audited Financial Statements', scheduleRef: '9C-5A', cyAmount: 58400000, pyAmount: 51200000, taxActRef: 'Sec 44', remarks: 'Matches Trial Balance' },
      { slNo: 2, particulars: 'Taxable Turnover Declared in GSTR-1 / 3B / 9', scheduleRef: '9C-5Q', cyAmount: 58400000, pyAmount: 51200000, taxActRef: 'Table 5R Zero Diff', remarks: 'Nil unreconciled gap' },
      { slNo: 3, particulars: 'E-Invoice (IRN) & E-Way Bill Matched Value', scheduleRef: 'IRN-Log', cyAmount: 49200000, pyAmount: 43100000, taxActRef: 'Rule 48(4)/138', remarks: 'Zero missing IRNs' },
    ],
  },

  // F. TDS / TCS PROFORMAS
  {
    templateId: 'PRF-F01',
    category: 'F',
    categoryName: 'F. TDS / TCS & Withholding Proformas',
    templateName: 'Quarterly TDS / TCS Return Control & GL Reconciliation (24Q/26Q/27Q/27EQ)',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Sec 192–206C / Rules 31A ↔ 2025 Clauses 392–394 / Rules 2026',
    entityTypes: ['All Deductors / Collectors'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Total Expense Subject to TDS * Rate = TDS Deducted = Challan 281 Deposited.',
    validationRules: 'Challan BSR + Date + Serial must match OLTAS/TRACES; Non-PAN deductees attract 20%.',
    linkedSchedules: ['FVU Parser Recon', 'Challan 281', 'Form 16/16A/27D'],
    defaultRows: [
      { slNo: 1, particulars: 'Salary TDS Deducted & Deposited (24Q / Cl. 392)', scheduleRef: '24Q-Q1..Q4', cyAmount: 485000, pyAmount: 410000, taxActRef: 'Sec 192 / Cl. 392', remarks: 'Annexure II filed in Q4' },
      { slNo: 2, particulars: 'Resident Non-Salary TDS (26Q / Cl. 393)', scheduleRef: '26Q-Q1..Q4', cyAmount: 720000, pyAmount: 650000, taxActRef: 'Sec 194* / Cl. 393', remarks: 'Partner 194T checked' },
      { slNo: 3, particulars: 'Non-Resident TDS & TCS Collected (27Q/27EQ)', scheduleRef: '27Q/27EQ', cyAmount: 165000, pyAmount: 130000, taxActRef: 'Sec 195/206C / Cl. 394', remarks: 'DTAA / 15CB on record' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 192–206C · Rules 31A)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 · Ch. XVII-B & XVII-BB',
        templateSubtitle: 'Quarterly Statements 24Q / 26Q / 27Q / 27EQ up to Q4 FY 2025-26',
        applicableRules: 'IT Act 1961 Sec 192, 194A/C/H/I/J/Q/T, 195, 206AA/206C & Rules 31A–31AA',
        effectiveWindow: 'Deductions/Collections up to 31-Mar-2026 (Q1–Q4 FY 2025-26)',
        statutoryCitations: ['Sec 192 (24Q)', 'Sec 194C/J/I/H/T (26Q)', 'Sec 195 (27Q)', 'Sec 206C (27EQ)'],
        calculationRules: 'GL Expense * Rate u/s 192–206C = Challan 281; 20% higher TDS u/s 206AA if PAN missing/inoperative.',
        validationRules: 'Due dates: Q1 31-Jul, Q2 31-Oct, Q3 31-Jan, Q4 31-May-2026; late fee u/s 234E ₹200/day.',
        linkedSchedules: ['FVU / RPU Return Recon', 'Challan 281', 'Form 16 / 16A / 27D'],
        defaultRows: [
          { slNo: 1, particulars: 'Form 24Q Salary TDS u/s 192 (Q1–Q4 + Ann II)', scheduleRef: '24Q-192', cyAmount: 485000, pyAmount: 410000, taxActRef: 'Sec 192', remarks: 'Sec 192B slab checked' },
          { slNo: 2, particulars: 'Form 26Q Non-Salary TDS (194C, 194J, 194I, 194H, 194T)', scheduleRef: '26Q-194*', cyAmount: 720000, pyAmount: 650000, taxActRef: 'Sec 194C/J/I/T', remarks: '194T 10% partner TDS' },
          { slNo: 3, particulars: 'Form 27Q Non-Resident TDS (195) & 27EQ TCS (206C)', scheduleRef: '27Q/27EQ', cyAmount: 165000, pyAmount: 130000, taxActRef: 'Sec 195 / 206C', remarks: '15CA/15CB filed' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Clauses 392–394 · Rules 2026)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 · Clauses 392–394 Tabular Code',
        templateSubtitle: 'Consolidated Payroll (Cl. 392), Non-Salary (Cl. 393) & TCS (Cl. 394) Returns',
        applicableRules: 'IT Act 2025 Clauses 392 (Salary), 393 (Tabular Non-Salary TDS), 394 (TCS) & Rules 2026',
        effectiveWindow: 'Payments/Credits on or after 01-Apr-2026 (Tax Year 2026-27+)',
        statutoryCitations: ['Clause 392 Salary', 'Clause 393 Tables', 'Clause 394 TCS', 'Clause 427 Fee'],
        calculationRules: 'Consolidated Tabular Rates under Clauses 392–394 replace scattered sections; Finance Act 2025 rationalized limits apply.',
        validationRules: 'All credits/payments >= 01-Apr-2026 must cite Clause 392/393/394 codes in TY 2026-27 quarterly returns.',
        linkedSchedules: ['TY 2026-27 TDS Workbench', 'Challan 281', 'Certificates Rules 2026'],
        defaultRows: [
          { slNo: 1, particulars: 'Quarterly Salary TDS Statement under Clause 392 (TY 26-27)', scheduleRef: 'CL392-Sal', cyAmount: 530000, pyAmount: 485000, taxActRef: 'Clause 392', remarks: 'Default Cl. 202 slabs' },
          { slNo: 2, particulars: 'Consolidated Resident Non-Salary TDS (Clause 393 Tables)', scheduleRef: 'CL393-Res', cyAmount: 790000, pyAmount: 720000, taxActRef: 'Clause 393', remarks: 'Contract/Prof/Rent/Partner' },
          { slNo: 3, particulars: 'Non-Resident TDS (Cl. 393) & TCS Collection (Clause 394)', scheduleRef: 'CL393/394', cyAmount: 185000, pyAmount: 165000, taxActRef: 'Clause 393 / 394', remarks: 'LRS & Scrap verified' },
        ],
      },
    },
  },

  // G. TAX AUDIT PROFORMAS
  {
    templateId: 'PRF-G01',
    category: 'G',
    categoryName: 'G. Tax Audit Proformas (3CD 1961 & Cl. 63 2025)',
    templateName: 'Tax Audit Working Paper — Key Clauses (Depreciation, MSME, 43B, TDS, GST Exp.)',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Sec 44AB (Form 3CA/3CB-3CD) ↔ 2025 Clause 63 (Rules 2026 Tax Audit Report)',
    entityTypes: ['Entities Subject to Tax Audit'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Total expenditure & disallowance schedules reconcile 100% with P&L, 24Q/26Q & GST 3B.',
    validationRules: 'Mandatory ICAI UDIN generation within 60 days; Audit due date 30-Sep (31-Oct TP).',
    linkedSchedules: ['Tax Audit Suite', 'GST 3B Registers', 'MSME 43B(h)', 'UDIN Register'],
    defaultRows: [
      { slNo: 1, particulars: 'Depreciation Allowable under IT Act', scheduleRef: 'Cl.18', cyAmount: 425000, pyAmount: 480000, taxActRef: 'Sec 32 / Cl. 33', remarks: 'Matches Block WDV chart' },
      { slNo: 2, particulars: 'MSME Interest & Principal Overdue', scheduleRef: 'Cl.22', cyAmount: 125000, pyAmount: 80000, taxActRef: '43B(h) / Cl. 37(g)', remarks: 'Udyam certificates verified' },
      { slNo: 3, particulars: 'Statutory Dues (GST, PF, ESI, Bonus)', scheduleRef: 'Cl.26', cyAmount: 340000, pyAmount: 295000, taxActRef: 'Sec 43B / Cl. 37', remarks: 'Paid before return due date' },
      { slNo: 4, particulars: 'Payments Subject to TDS vs Tax Deducted', scheduleRef: 'Cl.34', cyAmount: 8450000, pyAmount: 7600000, taxActRef: 'Ch. XVII-B / Cl. 393', remarks: 'Zero short-deduction default' },
      { slNo: 5, particulars: 'Breakup of Total Expenditure (GST Reg vs Unreg)', scheduleRef: 'Cl.44', cyAmount: 11200000, pyAmount: 9800000, taxActRef: 'ICAI Cl. 44 Format', remarks: 'Reconciled with P&L' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 44AB · Form 3CA/3CB-3CD)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 · Sec 44AB & Form 3CD',
        templateSubtitle: 'Form 3CA/3CB-3CD Clauses 18, 21, 22, 26, 34 & 44 (AY 2026-27 & Prior)',
        applicableRules: 'IT Act 1961 Sec 44AB (₹1 Cr / ₹10 Cr Digital), Rule 6G & Form 3CA/3CB/3CD',
        effectiveWindow: 'FY 2025-26 (AY 2026-27, Audited by Sep/Oct 2026) & Earlier Years',
        statutoryCitations: ['Sec 44AB', 'Form 3CA / 3CB', 'Form 3CD Cl. 1–44', 'ICAI 3CD Guidance Note'],
        calculationRules: 'Form 3CD Cl. 44 expenditure breakup sums to P&L debits; Cl. 34 reconciles exactly with 24Q/26Q/27Q.',
        validationRules: 'Due date 30-Sep-2026 for FY 2025-26 remains strictly governed by 1961 Act Sec 44AB; UDIN compulsory.',
        linkedSchedules: ['Form 3CD Clauses 1–44', 'TDS Recon Cl. 34', 'GST Exp. Cl. 44'],
        defaultRows: [
          { slNo: 1, particulars: '3CD Clause 18 — Depreciation Allowable u/s 32', scheduleRef: '3CD-Cl.18', cyAmount: 425000, pyAmount: 480000, taxActRef: 'Sec 32', remarks: 'Block WDV matched' },
          { slNo: 2, particulars: '3CD Clause 22 — MSME Overdue u/s 43B(h) & Sec 23 Int.', scheduleRef: '3CD-Cl.22', cyAmount: 125000, pyAmount: 80000, taxActRef: 'Sec 43B(h)', remarks: 'Udyam verified' },
          { slNo: 3, particulars: '3CD Clause 26 — Statutory Dues u/s 43B(a)–(g)', scheduleRef: '3CD-Cl.26', cyAmount: 340000, pyAmount: 295000, taxActRef: 'Sec 43B', remarks: 'Paid before 139(1)' },
          { slNo: 4, particulars: '3CD Clause 34 — Total TDS Expense vs Tax Deducted', scheduleRef: '3CD-Cl.34', cyAmount: 8450000, pyAmount: 7600000, taxActRef: 'Ch. XVII-B', remarks: '26Q/24Q matched' },
          { slNo: 5, particulars: '3CD Clause 44 — GST Registered vs Unregistered Exp.', scheduleRef: '3CD-Cl.44', cyAmount: 11200000, pyAmount: 9800000, taxActRef: 'ICAI Cl. 44', remarks: 'P&L + Capex tied' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Clause 63 · Rules 2026 Audit)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 · Clause 63 Tax Audit',
        templateSubtitle: 'Tax Year 2026-27 Statutory Audit Schedule under Clause 63 & Rules 2026',
        applicableRules: 'IT Act 2025 Clause 63 (Tax Audit Thresholds) & Income-tax Rules, 2026 Audit Form',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+ Audits)',
        statutoryCitations: ['Clause 63', 'Clause 33 Dep', 'Clause 37(g) MSME', 'Clause 393 TDS Recon'],
        calculationRules: 'Maps Tax Year 2026-27 depreciation (Cl. 33), MSME dues (Cl. 37(g)), and withholding compliance (Cl. 392–394) to Rules 2026 audit disclosures.',
        validationRules: 'Audit signed under Clause 63 requires UDIN within 60 days and alignment with Tax Year return.',
        linkedSchedules: ['Clause 63 Audit Pack', 'Clause 393 Recon', 'Rules 2026 GST Exp.'],
        defaultRows: [
          { slNo: 1, particulars: 'Clause 33 — Tax Depreciation Allowance (TY 2026-27)', scheduleRef: 'Cl.63-Dep', cyAmount: 462000, pyAmount: 425000, taxActRef: 'Clause 33', remarks: 'Transitional Op WDV' },
          { slNo: 2, particulars: 'Clause 37(g) — MSME Micro/Small 15/45d Overdue Check', scheduleRef: 'Cl.63-MSME', cyAmount: 95000, pyAmount: 125000, taxActRef: 'Clause 37(g)', remarks: 'Udyam verified' },
          { slNo: 3, particulars: 'Clause 37(a)–(f) — GST, PF, ESI & Cess Actual Payment', scheduleRef: 'Cl.63-Dues', cyAmount: 365000, pyAmount: 340000, taxActRef: 'Clause 37', remarks: 'Paid before Cl. 263 due' },
          { slNo: 4, particulars: 'Clause 392/393 — Total Withholding Compliance Schedule', scheduleRef: 'Cl.63-TDS', cyAmount: 9120000, pyAmount: 8450000, taxActRef: 'Cl. 392–394', remarks: 'TY returns matched' },
          { slNo: 5, particulars: 'GST Registered vs Exempt vs Unregistered Expenditure', scheduleRef: 'Cl.63-GST', cyAmount: 12450000, pyAmount: 11200000, taxActRef: 'Rules 2026', remarks: 'GSTR-2B reconciled' },
        ],
      },
    },
  },

  // H. STATUTORY AUDIT WORKING PAPERS
  {
    templateId: 'PRF-H01',
    category: 'H',
    categoryName: 'H. Statutory Audit Working Papers (ICAI SA)',
    templateName: 'Audit Planning, Materiality, Risk & Management Representation File (SA 230/315/320/580)',
    governingAct: 'ICAI_SA',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'ICAI Standards on Auditing (SA 200, 210, 230, 300, 315, 320, 500, 580, 700)',
    entityTypes: ['Statutory Audit Engagements'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Overall Materiality = Benchmark (0.5%-1% Turnover or 5% PBT); Performance Materiality = 75%.',
    validationRules: 'Signed Engagement Letter (SA 210), MRL (SA 580) & UDIN (SA 700) compulsory before sign-off.',
    linkedSchedules: ['Audit Suite (23 Working Areas)', 'UDIN Register'],
    defaultRows: [
      { slNo: 1, particulars: 'Overall Engagement Materiality (5% of Normalized PBT)', scheduleRef: 'SA-320', cyAmount: 150000, pyAmount: 125000, taxActRef: 'ICAI SA 320', remarks: 'Approved by Engagement Partner' },
      { slNo: 2, particulars: 'Performance Materiality (75% of Overall Materiality)', scheduleRef: 'SA-320-PM', cyAmount: 112500, pyAmount: 93750, taxActRef: 'ICAI SA 320', remarks: 'Used for sampling threshold' },
      { slNo: 3, particulars: 'Clearly Trivial / Audit Misstatement Posting Threshold (5%)', scheduleRef: 'SA-450', cyAmount: 7500, pyAmount: 6250, taxActRef: 'ICAI SA 450', remarks: 'Unadjusted errors logged' },
    ],
  },

  // I. BANK AUDIT WORKING PAPERS
  {
    templateId: 'PRF-I01',
    category: 'I',
    categoryName: 'I. Bank Audit Working Papers (LFAR / IRAC)',
    templateName: 'Bank Branch Statutory Audit — LFAR, IRAC / NPA & Cash/Treasury Verification',
    governingAct: 'ICAI_SA',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'RBI Master Circular on IRAC Norms & ICAI Guidance Note on Audit of Banks (LFAR)',
    entityTypes: ['Nationalized / Scheduled Bank Branches'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'NPA Provisions: Sub-standard 15%/25%; Doubtful (D1 25%, D2 40%, D3 100%); Loss 100%.',
    validationRules: '90-day overdue / CC out-of-order check + MOC (Memorandum of Changes) summary.',
    linkedSchedules: ['Audit Suite Bank/Cash/Loan Areas', 'LFAR Checklist'],
    defaultRows: [
      { slNo: 1, particulars: 'Standard Advances Portfolio (0–90 Days / Performing)', scheduleRef: 'LFAR-Adv1', cyAmount: 450000000, pyAmount: 410000000, taxActRef: 'RBI IRAC 0.40% Prov', remarks: 'Stock statements verified' },
      { slNo: 2, particulars: 'Sub-Standard & Doubtful Advances Identified for NPA Reclassification', scheduleRef: 'LFAR-NPA', cyAmount: 12500000, pyAmount: 9800000, taxActRef: 'MOC Suggested', remarks: '90+ DPD accounts flagged' },
      { slNo: 3, particulars: 'Physical Vault Cash & ATM Cash Balance Verified on 31-Mar', scheduleRef: 'LFAR-Cash', cyAmount: 6400000, pyAmount: 5900000, taxActRef: 'Vault Retention Cap', remarks: 'Joint custody verified' },
    ],
  },

  // J. PAYROLL & EMPLOYEE STATUTORY
  {
    templateId: 'PRF-J01',
    category: 'J',
    categoryName: 'J. Payroll & Employee Statutory Proformas',
    templateName: 'Monthly Salary Register, EPF/ESI/PT & Salary TDS Withholding Sheet',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Sec 192 / 36(1)(va) ↔ 2025 Cl. 392 / Cl. 32, EPF Act 1952 & ESIC Act 1948',
    entityTypes: ['Employers / Payroll Units'],
    effectiveDate: '2025-04-01',
    classification: 'Internal',
    calculationRules: 'Net Pay = Gross Salary - EPF (12%) - ESI (0.75%) - PT - Monthly Pro-rata TDS.',
    validationRules: 'EPF & ESI deposit due by 15th of following month (strict disallowance if delayed).',
    linkedSchedules: ['Payroll Suite', 'Form 24Q / Cl. 392', 'Form 16 Part B'],
    defaultRows: [
      { slNo: 1, particulars: 'Total Monthly Gross Payroll Cost (Basic + HRA + Allowances)', scheduleRef: 'PAY-Gross', cyAmount: 1450000, pyAmount: 1280000, taxActRef: 'Sec 192 / Cl. 392', remarks: 'Reconciles to P&L Salaries' },
      { slNo: 2, particulars: 'Employee EPF (12%) + ESI (0.75%) + PT Deducted', scheduleRef: 'PAY-Stat', cyAmount: 124500, pyAmount: 112000, taxActRef: 'Sec 36(1)(va) / Cl. 32', remarks: 'Deposited before 15th' },
      { slNo: 3, particulars: 'Monthly Payroll TDS Deducted', scheduleRef: 'PAY-TDS', cyAmount: 96500, pyAmount: 84000, taxActRef: '24Q / Cl. 392', remarks: 'Avg tax rate applied' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 192 · 115BAC(1A))',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 · Sec 192 Payroll',
        templateSubtitle: 'Monthly Salary Register & Form 24Q Deduction u/s 192 (FY 2025-26)',
        applicableRules: 'IT Act 1961 Sec 192, Sec 115BAC(1A) ₹75k Std Ded, Sec 87A ₹12L & Sec 36(1)(va) PF/ESI',
        effectiveWindow: 'Salary paid/credited up to 31-Mar-2026',
        statutoryCitations: ['Sec 192(1)/(1B)', 'Sec 16(ia) ₹75,000', 'Sec 36(1)(va)', 'Form 24Q / 16'],
        calculationRules: 'Deduct monthly average tax after Sec 16(ia) ₹75,000 standard deduction (New) or ₹50,000 + HRA/80C declarations (Old).',
        validationRules: 'Employee PF/ESI deposited before 15th of following month to prevent Sec 36(1)(va) disallowance.',
        linkedSchedules: ['Payroll Suite', 'Form 24Q', 'Form 16 Part A & B'],
        defaultRows: [
          { slNo: 1, particulars: 'Gross Monthly Payroll (Basic, HRA, Special Allowance)', scheduleRef: 'PAY-192', cyAmount: 1450000, pyAmount: 1280000, taxActRef: 'Sec 15–17', remarks: 'P&L Salaries matched' },
          { slNo: 2, particulars: 'Employee EPF (12%) + ESIC (0.75%) + PT Statutory Dues', scheduleRef: 'PAY-36va', cyAmount: 124500, pyAmount: 112000, taxActRef: 'Sec 36(1)(va)', remarks: 'ECR/ESIC on time' },
          { slNo: 3, particulars: 'Monthly TDS u/s 192 (Reported in Form 24Q)', scheduleRef: 'PAY-24Q', cyAmount: 96500, pyAmount: 84000, taxActRef: 'Sec 192 / 281', remarks: '₹12L 87A rebate applied' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Clause 392 · Clause 202)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 · Clause 392 Payroll',
        templateSubtitle: 'Unified Tax Year 2026-27 Monthly Payroll & Clause 392 Deduction',
        applicableRules: 'IT Act 2025 Clause 392 (Salary TDS), Clause 19 Std Ded ₹75k, Clause 202 Default Regime & Cl. 32 PF/ESI',
        effectiveWindow: 'Salary paid/credited from 01-Apr-2026 (Tax Year 2026-27+)',
        statutoryCitations: ['Clause 392', 'Clause 19(1) ₹75,000', 'Clause 32(1)(b)', 'Rules 2026 Form 16 Equiv.'],
        calculationRules: 'Apply Clause 202 default slabs unless employee opts into Old Regime deduction declaration in April; deduct pro-rata monthly TDS u/Cl. 392.',
        validationRules: 'Verify Employer NPS (up to 14%) exemption under Chapter VIII & timely PF/ESI compliance under Clause 32.',
        linkedSchedules: ['Payroll Suite', 'Clause 392 Return', 'Rules 2026 Salary Cert.'],
        defaultRows: [
          { slNo: 1, particulars: 'Gross Monthly Payroll (TY 2026-27 Clause 15–19)', scheduleRef: 'CL392-Pay', cyAmount: 1580000, pyAmount: 1450000, taxActRef: 'Clause 15–19', remarks: 'Payroll GL tied' },
          { slNo: 2, particulars: 'Employee EPF (12%) + ESIC (0.75%) + PT Dues (Cl. 32)', scheduleRef: 'CL32-PF', cyAmount: 135000, pyAmount: 124500, taxActRef: 'Clause 32', remarks: 'Zero late deposit' },
          { slNo: 3, particulars: 'Monthly Salary TDS Deducted u/Clause 392', scheduleRef: 'CL392-TDS', cyAmount: 108000, pyAmount: 96500, taxActRef: 'Clause 392 / 281', remarks: 'Default Cl. 202 applied' },
        ],
      },
    },
  },

  // K. TRUST & NPO PROFORMAS
  {
    templateId: 'PRF-K01',
    category: 'K',
    categoryName: 'K. Trust & NPO Proformas (10B/10BB & NPO Code)',
    templateName: 'Charitable Trust / Registered NPO 85% Application, Corpus & Audit Proforma',
    governingAct: 'ACT_1961',
    actScope: 'DUAL_VERSIONED',
    applicableRules: '1961 Sec 11/12AB/10B ↔ 2025 Clauses 332–355 (Registered NPO Code)',
    entityTypes: ['Trust / Society / Section 8 NPO'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Min Application = 85% of (Voluntary + Other Income excl. Corpus).',
    validationRules: 'Application allowed strictly on ACTUAL PAYMENT basis; audit report 1 month prior to ITR-7.',
    linkedSchedules: ['ITR-7 Workbench', 'Income & Expenditure A/c', 'Receipts & Payments'],
    defaultRows: [
      { slNo: 1, particulars: 'Gross Voluntary Contributions & Charitable Receipts (Excl. Corpus)', scheduleRef: 'Trust-Inc', cyAmount: 4200000, pyAmount: 3800000, taxActRef: 'Sec 11(1)(a) / Cl. 341', remarks: '10BD Donor Report filed' },
      { slNo: 2, particulars: 'Less: 15% Statutory General Accumulation Permissible', scheduleRef: 'Trust-15%', cyAmount: 630000, pyAmount: 570000, taxActRef: '15% Exempt', remarks: 'Unconditional 15% cap' },
      { slNo: 3, particulars: 'Charitable Revenue & Capital Application (Actual Payment Basis)', scheduleRef: 'Trust-App', cyAmount: 3620000, pyAmount: 3280000, taxActRef: 'Actual Payment', remarks: 'Exceeds 85% threshold' },
      { slNo: 4, particulars: 'Corpus Donations Received & Invested in Specified Modes', scheduleRef: 'Trust-Corp', cyAmount: 500000, pyAmount: 250000, taxActRef: 'Sec 11(5) / Cl. 350', remarks: 'Maintained in separate FD' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (Sec 11/12AB · Form 10B/10BB)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 · Sec 11, 12AB & Form 10B/10BB',
        templateSubtitle: '85% Actual Payment Application, Form 10/9A & 10BD Donor Statement',
        applicableRules: 'IT Act 1961 Sec 11, 12AB (5/10-Yr Renewal), Sec 13, 115BBC & Rule 17B (Form 10B/10BB)',
        effectiveWindow: 'FY 2025-26 (AY 2026-27) & Prior Years',
        statutoryCitations: ['Sec 11(1)(a)/(d)', 'Sec 12AB', 'Sec 115BBC (30%)', 'Form 10B / 10BB / 10BD'],
        calculationRules: 'Mandatory 85% application on actual payment basis (Explanation to Sec 11); Form 10 accumulation max 5 years; Anonymous > 5% / ₹1L taxed @ 30% u/s 115BBC.',
        validationRules: 'Form 10B/10BB due 1 month before ITR-7 due date (30-Sep / 31-Oct); 10BD filed by 31-May.',
        linkedSchedules: ['ITR-7 Workbench', 'Form 10B / 10BB', 'Form 10BD Donor Log'],
        defaultRows: [
          { slNo: 1, particulars: 'Gross Voluntary Contributions & Income u/s 11 (Excl. Corpus)', scheduleRef: '10B-Inc', cyAmount: 4200000, pyAmount: 3800000, taxActRef: 'Sec 11(1)(a)', remarks: '10BD filed by 31-May' },
          { slNo: 2, particulars: 'Less: 15% General Unconditional Accumulation', scheduleRef: '10B-15%', cyAmount: 630000, pyAmount: 570000, taxActRef: 'Sec 11(1)(a)', remarks: 'Within statutory cap' },
          { slNo: 3, particulars: 'Actual-Payment Revenue & Capital Application (Excl. Sec 40a)', scheduleRef: '10B-App', cyAmount: 3620000, pyAmount: 3280000, taxActRef: 'Expl. to Sec 11', remarks: '86.2% >= 85% min' },
          { slNo: 4, particulars: 'Corpus Donations Invested u/s 11(5) Modes + Anonymous 115BBC Check', scheduleRef: '10B-Corp', cyAmount: 500000, pyAmount: 250000, taxActRef: 'Sec 11(1)(d)/11(5)', remarks: 'Zero 115BBC breach' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Cl. 332–355 NPO Code)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 · Registered NPO Code (Cl. 332–355)',
        templateSubtitle: 'Unified Non-Profit Organisations Chapter Consolidating Sec 11 & Sec 10(23C)',
        applicableRules: 'IT Act 2025 Clauses 332–355 (Unified Registered NPO Code, 85% Application & Specified Modes)',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
        statutoryCitations: ['Clauses 332–340 Reg.', 'Clauses 341–346 Application', 'Clause 350 Modes', 'Rules 2026 NPO Audit'],
        calculationRules: 'Consolidates erstwhile Sec 11 & Sec 10(23C) into single Registered NPO computation; 85% actual-payment application & 15% retention retained.',
        validationRules: 'Verify 10-year small-NPO renewal validity (receipts <= ₹5 Cr) & Clause 350 specified investment modes.',
        linkedSchedules: ['TY 2026-27 NPO Return', 'Rules 2026 Audit Report', 'Donor Statement'],
        defaultRows: [
          { slNo: 1, particulars: 'Regular Income of Registered NPO (Cl. 335–341, Excl. Corpus)', scheduleRef: 'NPO-Inc', cyAmount: 4550000, pyAmount: 4200000, taxActRef: 'Clause 335–341', remarks: 'Unified NPO code' },
          { slNo: 2, particulars: 'Less: 15% General Accumulation (Cl. 341)', scheduleRef: 'NPO-15%', cyAmount: 682500, pyAmount: 630000, taxActRef: 'Clause 341', remarks: 'Exempt retention' },
          { slNo: 3, particulars: 'Charitable Application on Actual Payment Basis (Cl. 342)', scheduleRef: 'NPO-App', cyAmount: 3920000, pyAmount: 3620000, taxActRef: 'Clause 342', remarks: '86.1% applied' },
          { slNo: 4, particulars: 'Corpus Fund Earmarked & Invested per Clause 350 Modes', scheduleRef: 'NPO-Corp', cyAmount: 600000, pyAmount: 500000, taxActRef: 'Clause 350', remarks: 'Separate bank/FD' },
        ],
      },
    },
  },

  // L. COMPANY & LLP COMPLIANCE PROFORMAS
  {
    templateId: 'PRF-L01',
    category: 'L',
    categoryName: 'L. Company & LLP Statutory Registers',
    templateName: 'MCA / ROC Annual Filing Control (AOC-4, MGT-7/7A, LLP Form 8 & Form 11, DPT-3)',
    governingAct: 'COMPANIES_ACT',
    actScope: 'CROSS_STATUTE',
    applicableRules: 'Companies Act 2013 & LLP Act 2008 Statutory Registers & MCA V3 Filings',
    entityTypes: ['Private/Public Company', 'LLP'],
    effectiveDate: '2025-04-01',
    classification: 'Prescribed',
    calculationRules: 'Tracks paid-up capital, turnover & statutory AGM/AOC-4/MGT-7 due timelines.',
    validationRules: 'LLP Form 11 due 30-May; Form 8 due 30-Oct; Co. AOC-4 within 30 days of AGM.',
    linkedSchedules: ['Practice Ops ROC Filings', 'Statutory Due Date Calendar'],
    defaultRows: [
      { slNo: 1, particulars: 'Paid-Up Share Capital / Designated Partners Contribution', scheduleRef: 'MCA-Cap', cyAmount: 1000000, pyAmount: 1000000, taxActRef: 'PAS-3 / SH-7', remarks: 'Register of Members updated' },
      { slNo: 2, particulars: 'Outstanding Exempted Deposits / Loans Verified for Form DPT-3', scheduleRef: 'DPT-3', cyAmount: 1200000, pyAmount: 1450000, taxActRef: 'Sec 73 / 30-Jun Due', remarks: 'Matches Balance Sheet Debt' },
      { slNo: 3, particulars: 'Audit & Annual Return Statutory Fee / Stamp Benchmark', scheduleRef: 'AOC4-MGT7', cyAmount: 2400, pyAmount: 2400, taxActRef: 'MCA Fee Rules', remarks: 'SRN documented' },
    ],
  },

  // M. MIS & FINANCIAL ANALYSIS
  {
    templateId: 'PRF-M01',
    category: 'M',
    categoryName: 'M. MIS, Ratios & Dual-Act Comparative Pack',
    templateName: 'Executive Financial Ratios, Effective Tax Rate & 1961 vs 2025 Act Variance Sheet',
    governingAct: 'ACT_2025',
    actScope: 'DUAL_VERSIONED',
    applicableRules: 'ICAI Schedule III Mandatory Ratios + Dual IT Act (1961 vs 2025) Impact Benchmark',
    entityTypes: ['All Entities'],
    effectiveDate: '2026-04-01',
    classification: 'Internal',
    calculationRules: 'Current Ratio = CA/CL; ROE = PAT/Net Worth; Effective Tax Rate = Total Tax / PBT.',
    validationRules: 'Must explain variance >25% vs prior year per Schedule III Amendment.',
    linkedSchedules: ['MIS Suite Dashboard', 'Accounting Statements', 'Income Tax Engine'],
    defaultRows: [
      { slNo: 1, particulars: 'Revenue from Operations (Scale Benchmark)', scheduleRef: 'MIS-Rev', cyAmount: 14250000, pyAmount: 11800000, taxActRef: 'Growth +20.8%', remarks: 'Confirmed with GST 3B' },
      { slNo: 2, particulars: 'EBITDA / Operating Profit Before Tax & Depreciation', scheduleRef: 'MIS-EB', cyAmount: 2840000, pyAmount: 2290000, taxActRef: 'Margin 19.9%', remarks: 'Expense control positive' },
      { slNo: 3, particulars: 'Current Tax Provision (1961 Act vs 2025 Act Benchmark)', scheduleRef: 'MIS-Tax', cyAmount: 645000, pyAmount: 540000, taxActRef: 'ETR 25.17%', remarks: 'Dual-Act parity verified' },
    ],
    versions: {
      ACT_1961: {
        versionTag: 'v1961 (FY 2025-26 Benchmark)',
        actId: 'ACT_1961',
        actLabel: 'Income-tax Act, 1961 Benchmark MIS',
        templateSubtitle: 'FY 2025-26 Ratios, Sec 115BAA/115BAC Effective Tax Rate & 43B Impact',
        applicableRules: 'ICAI Sch III Analytical Ratios + IT Act 1961 Effective Tax Rate Analysis',
        effectiveWindow: 'FY 2025-26 (AY 2026-27)',
        statutoryCitations: ['Sch III Ratios', 'Sec 115BAC / 115BAA ETR', 'Sec 43B(h) Working Cap'],
        calculationRules: 'Compare Book PBT to Taxable Income under 1961 Act; flag deferred tax impact of Sec 32 vs Sch II.',
        validationRules: 'Explain all Sch III ratio variances exceeding 25% YoY.',
        linkedSchedules: ['MIS Suite Dashboard', 'Income Tax Suite', 'P&L / Balance Sheet'],
        defaultRows: [
          { slNo: 1, particulars: 'Revenue from Operations (FY 2025-26 Audited)', scheduleRef: 'MIS-Rev', cyAmount: 14250000, pyAmount: 11800000, taxActRef: 'GSTR-9C Tied', remarks: '+20.8% growth' },
          { slNo: 2, particulars: 'Operating EBITDA Before Depreciation & Interest', scheduleRef: 'MIS-EB', cyAmount: 2840000, pyAmount: 2290000, taxActRef: '19.9% Margin', remarks: 'Improved cost ratio' },
          { slNo: 3, particulars: 'Current Tax Provision under 1961 Act (115BAA / 115BAC)', scheduleRef: 'MIS-1961', cyAmount: 590000, pyAmount: 540000, taxActRef: 'ETR 24.8%', remarks: 'AY 2026-27 Estimate' },
        ],
      },
      ACT_2025: {
        versionTag: 'v2025 (Tax Year 2026-27 Forecast)',
        actId: 'ACT_2025',
        actLabel: 'Income-tax Act, 2025 Benchmark MIS',
        templateSubtitle: 'Tax Year 2026-27 Ratios, Clause 200/202 ETR & Transitional Credit Utilization',
        applicableRules: 'ICAI Sch III Ratios + IT Act 2025 Clause 200/202 Tax Impact & Transitional Forecast',
        effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
        statutoryCitations: ['Sch III Ratios', 'Clause 200/202 ETR', 'Clause 206 MAT Credit Drawdown'],
        calculationRules: 'Project Tax Year 2026-27 tax outflow under Clauses 200/202 factoring carried-forward 1961 losses/WDV.',
        validationRules: 'Ensure Advance Tax schedule (Jun/Sep/Dec/Mar) covers >= 90% of projected liability.',
        linkedSchedules: ['MIS Suite Dashboard', 'TY 2026-27 Advance Tax', 'Transitional Pool'],
        defaultRows: [
          { slNo: 1, particulars: 'Projected Revenue from Operations (Tax Year 2026-27)', scheduleRef: 'MIS-Rev', cyAmount: 16400000, pyAmount: 14250000, taxActRef: '+15.1% Target', remarks: 'Q1–Q4 Run Rate' },
          { slNo: 2, particulars: 'Projected EBITDA Before Clause 33 Depreciation', scheduleRef: 'MIS-EB', cyAmount: 3310000, pyAmount: 2840000, taxActRef: 'Margin 20.2%', remarks: 'Expense control positive' },
          { slNo: 3, particulars: 'Projected Tax Outflow under 2025 Act (Cl. 200/202)', scheduleRef: 'MIS-2025', cyAmount: 645000, pyAmount: 590000, taxActRef: 'ETR 25.17%', remarks: 'Advance tax scheduled' },
        ],
      },
    },
  },
];
