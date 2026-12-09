/**
 * Centralized Statutory Applicability Engine Service (`src/utils/statutory.ts`)
 * Evaluates transaction `date`, `entityType`, and `natureOfTransaction` (plus
 * global FY/TY workspace state) against a deterministic statutory date lookup table
 * to return the governing Income-tax Act framework flag ('1961-Act' vs '2025-Act').
 */

import { StatutoryActId, TaxpayerEntityType } from './statutoryTaxEngine';
import { ayOf } from './tds';

export const ACT_2025_COMMENCEMENT_ISO = '2026-04-01';

export enum ActFramework {
  ACT_1961 = '1961',
  ACT_2025 = '2025',
}

export type StatutoryFrameworkFlag = '1961-Act' | '2025-Act';

export interface StatutoryDateLookupEntry {
  bandId: string;
  effectiveFrom: string;
  effectiveTo: string;
  periodLabel: string;
  actFramework: ActFramework;
  frameworkFlag: StatutoryFrameworkFlag;
  governingAct: StatutoryActId;
  frameworkCode: 'IT_ACT_1961' | 'IT_ACT_2025';
  statuteTitle: string;
  rulesTitle: string;
  assessmentSystem: string;
  summary: string;
}

/**
 * Deterministic lookup table mapping transaction date windows to
 * either the Income-tax Act, 1961 ('1961-Act') or Income-tax Act, 2025 ('2025-Act').
 */
export const STATUTORY_ACT_DATE_LOOKUP_TABLE: StatutoryDateLookupEntry[] = [
  {
    bandId: 'BAND_1961_HISTORICAL',
    effectiveFrom: '1962-04-01',
    effectiveTo: '2024-03-31',
    periodLabel: 'FY 2023-24 & Prior (AY 2024-25 & Earlier)',
    actFramework: ActFramework.ACT_1961,
    frameworkFlag: '1961-Act',
    governingAct: 'ACT_1961',
    frameworkCode: 'IT_ACT_1961',
    statuteTitle: 'Income-tax Act, 1961',
    rulesTitle: 'Income-tax Rules, 1962 (Historical Assessment Periods)',
    assessmentSystem: 'FY / AY Dual Nomenclature',
    summary: 'Legacy previous-year transactions governed strictly by Income-tax Act, 1961.',
  },
  {
    bandId: 'BAND_1961_FY2024_25',
    effectiveFrom: '2024-04-01',
    effectiveTo: '2025-03-31',
    periodLabel: 'FY 2024-25 (AY 2025-26)',
    actFramework: ActFramework.ACT_1961,
    frameworkFlag: '1961-Act',
    governingAct: 'ACT_1961',
    frameworkCode: 'IT_ACT_1961',
    statuteTitle: 'Income-tax Act, 1961',
    rulesTitle: 'Income-tax Rules, 1962 (Finance (No. 2) Act, 2024)',
    assessmentSystem: 'FY 2024-25 / AY 2025-26',
    summary: 'Updated 20% STCG & 12.5% LTCG post-23-Jul-2024 transfer rules under 1961 Act.',
  },
  {
    bandId: 'BAND_1961_FY2025_26',
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    periodLabel: 'FY 2025-26 (AY 2026-27)',
    actFramework: ActFramework.ACT_1961,
    frameworkFlag: '1961-Act',
    governingAct: 'ACT_1961',
    frameworkCode: 'IT_ACT_1961',
    statuteTitle: 'Income-tax Act, 1961',
    rulesTitle: 'Income-tax Rules, 1962 (as amended by Finance Act, 2025)',
    assessmentSystem: 'Final Transition FY 2025-26 / AY 2026-27',
    summary: 'Final full Financial Year governed by the 1961 Act (incl. ₹12L 87A rebate & Sec 194T).',
  },
  {
    bandId: 'BAND_2025_TY2026_27',
    effectiveFrom: '2026-04-01',
    effectiveTo: '2027-03-31',
    periodLabel: 'Tax Year 2026-27',
    actFramework: ActFramework.ACT_2025,
    frameworkFlag: '2025-Act',
    governingAct: 'ACT_2025',
    frameworkCode: 'IT_ACT_2025',
    statuteTitle: 'Income-tax Act, 2025',
    rulesTitle: 'Income-tax Rules, 2026 (Unified Tax Year & Clause Mapping)',
    assessmentSystem: 'Unified Tax Year (Clause 3)',
    summary: 'Commencement of Income-tax Act, 2025 with unified Tax Year & Clause numbering.',
  },
  {
    bandId: 'BAND_2025_FUTURE',
    effectiveFrom: '2027-04-01',
    effectiveTo: '2099-03-31',
    periodLabel: 'Tax Year 2027-28 & Onwards',
    actFramework: ActFramework.ACT_2025,
    frameworkFlag: '2025-Act',
    governingAct: 'ACT_2025',
    frameworkCode: 'IT_ACT_2025',
    statuteTitle: 'Income-tax Act, 2025',
    rulesTitle: 'Income-tax Rules, 2026 (Ongoing Unified Tax Years)',
    assessmentSystem: 'Unified Tax Year (Clause 3)',
    summary: 'Subsequent Tax Years continuing under Income-tax Act, 2025 statutory clauses.',
  },
];

export type ComplianceTransactionNature =
  | 'Original Return / Regular Computation'
  | 'Salary / Payroll Payment & Form 24Q'
  | 'Non-Salary Vendor / Contract / Professional TDS'
  | 'Partner Remuneration / Interest (194T)'
  | 'TCS Collection & Form 27EQ'
  | 'Capital Gains Transfer (Shares / Immovable Property)'
  | 'Tax Audit u/s 44AB / Clause 63'
  | 'Trust / NPO Application & Audit (10B/10BB)'
  | 'MSME 43B(h) / Clause 37(g) Payable Check'
  | 'Revised / Belated Return'
  | 'Updated Return (ITR-U)'
  | 'Reassessment / Sec 148 Proceeding'
  | 'Appellate / CIT(A) / ITAT Proceeding';

export const COMPLIANCE_TRANSACTION_NATURES: ComplianceTransactionNature[] = [
  'Original Return / Regular Computation',
  'Salary / Payroll Payment & Form 24Q',
  'Non-Salary Vendor / Contract / Professional TDS',
  'Partner Remuneration / Interest (194T)',
  'TCS Collection & Form 27EQ',
  'Capital Gains Transfer (Shares / Immovable Property)',
  'Tax Audit u/s 44AB / Clause 63',
  'Trust / NPO Application & Audit (10B/10BB)',
  'MSME 43B(h) / Clause 37(g) Payable Check',
  'Revised / Belated Return',
  'Updated Return (ITR-U)',
  'Reassessment / Sec 148 Proceeding',
  'Appellate / CIT(A) / ITAT Proceeding',
];

export const STATUTORY_ENTITY_TYPES: TaxpayerEntityType[] = [
  'Individual (<60)',
  'Senior Citizen (60-80)',
  'Super Senior (80+)',
  'HUF',
  'Non-Resident',
  'Partnership Firm',
  'LLP',
  'Domestic Company (Regular)',
  'Domestic Company (115BAA / 22%)',
  'Foreign Company (35%)',
  'Trust / Institution (Sec 11/12AB)',
];

export interface StatutoryEvaluationInput {
  date?: string;
  transactionDate?: string;
  paymentDate?: string;
  filingDate?: string;
  fy?: string;
  ty?: string;
  yearMode?: 'fy' | 'ty';
  entityType?: TaxpayerEntityType | string;
  natureOfTransaction?: ComplianceTransactionNature | string;
  nature?: ComplianceTransactionNature | string;
}

export interface StatutoryApplicabilityResult {
  actFramework: ActFramework;
  applicableAct: '1961' | '2025';
  frameworkFlag: StatutoryFrameworkFlag;
  governingAct: StatutoryActId;
  versionKey: 'ACT_1961' | 'ACT_2025';
  proformaVersionKey: '1961_ACT' | '2025_ACT';
  proformaVersionTag: string;
  actTitle: string;
  rulesTitle: string;
  yearLabel: string;
  effectiveWindow: string;
  evaluatedOnDate: string;
  lookupBand: StatutoryDateLookupEntry;
  decisionBasis: 'DATE_CUTOFF' | 'SAVINGS_CLAUSE' | 'PERIOD_SELECTOR';
  legalBasis: string;
  sectionMappingSummary: string;
  taxRuleHighlight: string;
  applicableForms: string[];
  complianceFlags: string[];
  periodMismatchWarning: string | null;
}

function normalizeDateIso(value?: string): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  return trimmed;
}

export function lookupStatutoryActByDate(dateIso: string): StatutoryDateLookupEntry {
  const normalized = normalizeDateIso(dateIso) || '2026-03-31';
  const matched = STATUTORY_ACT_DATE_LOOKUP_TABLE.find(
    (band) => normalized >= band.effectiveFrom && normalized <= band.effectiveTo
  );
  if (matched) return matched;
  return normalized >= ACT_2025_COMMENCEMENT_ISO
    ? STATUTORY_ACT_DATE_LOOKUP_TABLE[STATUTORY_ACT_DATE_LOOKUP_TABLE.length - 1]
    : STATUTORY_ACT_DATE_LOOKUP_TABLE[0];
}

function deriveIndianTaxPeriodFromIso(iso: string): {
  fy: string;
  ty: string;
  startYear: number;
} {
  const year = parseInt(iso.slice(0, 4), 10);
  const month = parseInt(iso.slice(5, 7), 10);
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  const label = `${startYear}-${endShort}`;
  return { fy: label, ty: label, startYear };
}

function normalizeEntityLabel(raw?: string): TaxpayerEntityType {
  const s = (raw || '').toLowerCase();
  if (s.includes('trust') || s.includes('npo') || s.includes('society') || s.includes('section 8')) {
    return 'Trust / Institution (Sec 11/12AB)';
  }
  if (s.includes('foreign')) return 'Foreign Company (35%)';
  if (s.includes('115baa')) return 'Domestic Company (115BAA / 22%)';
  if (s.includes('company') || s.includes('private') || s.includes('public') || s.includes('corporate')) {
    return 'Domestic Company (Regular)';
  }
  if (s.includes('llp')) return 'LLP';
  if (s.includes('firm') || s.includes('partner')) return 'Partnership Firm';
  if (s.includes('non-resident') || s.includes('nri')) return 'Non-Resident';
  if (s.includes('huf')) return 'HUF';
  if (s.includes('super senior') || s.includes('80+')) return 'Super Senior (80+)';
  if (s.includes('senior')) return 'Senior Citizen (60-80)';
  return 'Individual (<60)';
}

function resolveNatureProvisions(
  act: StatutoryActId,
  entity: TaxpayerEntityType,
  nature: string
): {
  sectionMappingSummary: string;
  taxRuleHighlight: string;
  applicableForms: string[];
  complianceFlags: string[];
} {
  const is2025 = act === 'ACT_2025';
  const flags: string[] = [];
  const forms: string[] = [];

  if (entity === 'Non-Resident') {
    flags.push('Non-Resident rule: Sec 87A / Cl. 156 rebate unavailable; verify DTAA & Form 10F/15CA/15CB.');
  } else if (entity === 'Partnership Firm' || entity === 'LLP') {
    flags.push(
      is2025
        ? 'Firm/LLP: Apply Cl. 35(e) partner remuneration slab & Cl. 393 (194T equiv.) 10% TDS above ₹20,000; check 18.5% AMT.'
        : 'Firm/LLP: Apply Sec 40(b) remuneration ceiling (90% on first ₹6L) & Sec 194T 10% TDS above ₹20,000; check 18.5% AMT u/s 115JC.'
    );
  } else if (entity === 'Domestic Company (115BAA / 22%)') {
    flags.push(
      is2025
        ? 'Concessional Corporate Regime (Cl. 200): Effective 25.168% (22% + 10% sur. + 4% HEC); MAT exempt.'
        : 'Sec 115BAA Corporate Regime: Effective 25.168% (22% + 10% sur. + 4% HEC); exempt from Sec 115JB MAT.'
    );
  } else if (entity === 'Domestic Company (Regular)') {
    flags.push(
      is2025
        ? 'Regular Corporate Rate + 15% MAT under Cl. 206 on Book Profit.'
        : 'Regular Corporate Rate (25%/30%) + 15% MAT u/s 115JB on Book Profit.'
    );
  } else if (entity === 'Foreign Company (35%)') {
    flags.push('Foreign Company baseline tax rate 35% + applicable 2%/5% surcharge + 4% HEC.');
  } else if (entity === 'Trust / Institution (Sec 11/12AB)') {
    flags.push(
      is2025
        ? 'Registered NPO Code (Cl. 332–355): Minimum 85% charitable application on actual payment basis; audit report 1 month prior to return.'
        : 'Charitable Trust Code (Sec 11/12AB): Minimum 85% application on actual payment basis; Form 10B/10BB due 1 month before ITR-7.'
    );
  }

  if (nature.includes('Salary') || nature.includes('24Q')) {
    forms.push(is2025 ? '2026 Rules Salary TDS Return (24Q Equiv.)' : 'Form 24Q (Q1–Q4)', 'Form 16 Part A & B');
    return {
      sectionMappingSummary: is2025
        ? 'Clause 15–19 (Salaries) & Clause 392 (Payroll Withholding)'
        : 'Sec 15–17 (Salaries) & Sec 192 (Monthly Average Tax TDS)',
      taxRuleHighlight: 'Standard Deduction ₹75,000 (Default New Regime) / ₹50,000 (Old Regime); ₹12L Sec 87A / Cl. 156 rebate threshold.',
      applicableForms: forms,
      complianceFlags: [
        ...flags,
        'Verify EPF/ESI employee contribution deposit on or before due date u/s 36(1)(va) / Cl. 32 to avoid permanent disallowance.',
      ],
    };
  }

  if (nature.includes('Partner Remuneration') || nature.includes('194T')) {
    forms.push(is2025 ? 'Quarterly Withholding Statement (Cl. 393)' : 'Form 26Q (Sec 194T)', 'Partner Capital & Current A/c');
    return {
      sectionMappingSummary: is2025
        ? 'Clause 35(e) (Allowable Partner Remuneration) & Clause 393 Table (Partner TDS)'
        : 'Sec 40(b) (Partner Remuneration Limit) & Sec 194T (10% TDS > ₹20,000)',
      taxRuleHighlight: '10% TDS triggers when aggregate partner salary, bonus, commission, or interest exceeds ₹20,000 in the financial/tax year.',
      applicableForms: forms,
      complianceFlags: flags,
    };
  }

  if (nature.includes('Non-Salary Vendor') || nature.includes('TDS')) {
    forms.push(
      entity === 'Non-Resident' ? 'Form 27Q & 15CA/15CB' : is2025 ? 'Quarterly TDS Schedule (Cl. 393)' : 'Form 26Q / Challan 281',
      'Form 16A'
    );
    return {
      sectionMappingSummary: is2025
        ? 'Clause 393 Consolidated Non-Salary TDS Tables & Clause 35(a) (30% Disallowance)'
        : 'Sec 194C/194J/194I/194H/194Q/195 & Sec 40(a)(ia) Disallowance',
      taxRuleHighlight: 'Deposit by 7th of succeeding month (30-Apr for March); 20% higher rate u/s 206AA if PAN missing/inoperative.',
      applicableForms: forms,
      complianceFlags: [
        ...flags,
        'Late deduction attracts 1% p.m. interest; deducted-not-deposited attracts 1.5% p.m. interest + Sec 40(a)(ia) disallowance.',
      ],
    };
  }

  if (nature.includes('TCS') || nature.includes('27EQ')) {
    forms.push(is2025 ? 'Quarterly TCS Schedule (Cl. 394)' : 'Form 27EQ', 'Form 27D');
    return {
      sectionMappingSummary: is2025
        ? 'Clause 394 Consolidated TCS Collection Tables'
        : 'Sec 206C(1)/(1F)/(1G)/(1H) TCS Provisions',
      taxRuleHighlight: 'Verify buyer PAN & remittance threshold (LRS/Overseas Tour 206C(1G), Motor Vehicle > ₹10L 206C(1F)).',
      applicableForms: forms,
      complianceFlags: flags,
    };
  }

  if (nature.includes('Capital Gains')) {
    forms.push(
      entity.includes('Company') ? 'ITR-6 Schedule CG' : entity.includes('Firm') || entity === 'LLP' ? 'ITR-5 Schedule CG' : 'ITR-2 / ITR-3 Schedule CG',
      'Form 26QB / 16B (Property > ₹50L)'
    );
    return {
      sectionMappingSummary: is2025
        ? 'Clause 67–86 & Clauses 196–198 (STCG 20%, LTCG 12.5%, Reinvestment Cl. 82–86)'
        : 'Sec 45–55 & Sec 111A (20%), 112A (12.5% > ₹1.25L), 112 (12.5%), Sec 54/54EC/54F',
      taxRuleHighlight: 'Transfers on/after 23-Jul-2024 taxed at 20% STCG (111A) and 12.5% LTCG (without indexation; grandfathering for pre-23-Jul-2024 property).',
      applicableForms: forms,
      complianceFlags: [
        ...flags,
        'Sec 87A / Cl. 156 rebate is NOT available against special-rate LTCG (112A) or STCG (111A) where restricted.',
      ],
    };
  }

  if (nature.includes('Tax Audit')) {
    forms.push(is2025 ? 'IT Rules 2026 Audit Report (Cl. 63 Equiv.)' : 'Form 3CA/3CB & Form 3CD', 'ICAI UDIN Mandatory');
    return {
      sectionMappingSummary: is2025
        ? 'Clause 63 (Tax Audit Turnover/Cash Limits & Audit Clauses)'
        : 'Sec 44AB (₹1 Cr / ₹10 Cr Digital) & Form 3CD Clauses 1–44',
      taxRuleHighlight: 'Clause 22 (MSME 43B(h)), Clause 26 (43B Statutory Dues), Clause 34 (TDS Recon) & Clause 44 (GST Expenditure Breakup) reconciled.',
      applicableForms: forms,
      complianceFlags: [
        ...flags,
        'ICAI UDIN must be generated within 60 days of signing the Tax Audit Report.',
      ],
    };
  }

  if (nature.includes('Trust') || nature.includes('10B')) {
    forms.push(is2025 ? 'NPO Audit Report (Rules 2026)' : 'Form 10B / Form 10BB', 'ITR-7', 'Form 10 / 9A / 10BD');
    return {
      sectionMappingSummary: is2025
        ? 'Clauses 332–355 (Registered Non-Profit Organisations Code)'
        : 'Sec 11, 12AB, 13, 115BBC & Rule 17B (Form 10B / 10BB)',
      taxRuleHighlight: 'Mandatory 85% application strictly on ACTUAL PAYMENT basis; Corpus donations require Sec 11(5) / Cl. 350 specified investment modes.',
      applicableForms: forms,
      complianceFlags: flags,
    };
  }

  if (nature.includes('MSME') || nature.includes('43B(h)')) {
    forms.push(is2025 ? 'Cl. 37(g) MSME Ageing Schedule' : 'Form 3CD Clause 22 & 26 Working', 'Udyam Verification Sheet');
    return {
      sectionMappingSummary: is2025
        ? 'Clause 37(g) (Disallowance of Overdue Micro/Small Enterprise Payables)'
        : 'Sec 43B(h) r/w MSMED Act Sec 15 (15/45-Day Payment Cutoff)',
      taxRuleHighlight: 'Amounts overdue beyond 15 days (no written agreement) or 45 days (written agreement) on year-end disallowed until year of actual payment.',
      applicableForms: forms,
      complianceFlags: [
        ...flags,
        'Applies strictly to Micro & Small registered suppliers (Udyam verified); Medium enterprises & pure traders are excluded.',
      ],
    };
  }

  if (nature.includes('ITR-U') || nature.includes('Updated Return')) {
    forms.push('ITR-U (48-Month Window)', 'Challan 280 (Sec 140B / Cl. 267)');
    return {
      sectionMappingSummary: is2025
        ? 'Clause 263(8) & Clause 267 (Updated Return within 48 Months)'
        : 'Sec 139(8A) & Sec 140B Additional Tax (25% / 50% / 60% / 70%)',
      taxRuleHighlight: 'Additional tax: 25% (0–12m), 50% (12–24m), 60% (24–36m), 70% (36–48m from end of relevant AY/TY).',
      applicableForms: forms,
      complianceFlags: [
        ...flags,
        'Cannot be filed to claim a refund, increase loss, or reduce original tax liability.',
      ],
    };
  }

  if (nature.includes('Reassessment') || nature.includes('Appellate')) {
    forms.push('Form 35 (CIT(A)) / Form 36 (ITAT)', 'Sec 148A(b) / 148 Reply Pack');
    return {
      sectionMappingSummary:
        'Repeal & Savings Clause — Income-tax Act, 1961 (Sec 147, 148, 148A, 151, 246A, 250, 253)',
      taxRuleHighlight:
        'All pre-01-Apr-2026 assessment years in reassessment, rectification (Sec 154), or appeal continue strictly under 1961 Act section numbering.',
      applicableForms: forms,
      complianceFlags: [
        ...flags,
        'Maintain 1961 Act citations and limitation checks even when submissions occur in 2026 or later.',
      ],
    };
  }

  const defaultItr =
    entity.startsWith('Domestic Company') || entity.startsWith('Foreign Company')
      ? 'ITR-6'
      : entity === 'Partnership Firm' || entity === 'LLP'
      ? 'ITR-5'
      : entity === 'Trust / Institution (Sec 11/12AB)'
      ? 'ITR-7'
      : 'ITR-1 / ITR-2 / ITR-3 / ITR-4';
  forms.push(is2025 ? `${defaultItr} (Rules 2026 Format)` : `${defaultItr} (Rule 12 / 1962 Format)`, 'AIS / TIS / 26AS Recon');
  return {
    sectionMappingSummary: is2025
      ? 'Clauses 13–95 (5 Heads) · Chapter VIII Deductions · Clause 202 (Default Regime) · Clause 263 (Returns)'
      : 'Sec 14–59 (5 Heads) · Chapter VI-A · Sec 115BAC(1A) · Sec 139(1)/(4)/(5)',
    taxRuleHighlight:
      '0–4L Nil, 4–8L 5%, 8–12L 10%, 12–16L 15%, 16–20L 20%, 20–24L 25%, >24L 30% + ₹60,000 rebate up to ₹12L normal income (Ind/HUF New Regime).',
    applicableForms: forms,
    complianceFlags: flags,
  };
}

export class StatutoryApplicabilityEngine {
  public readonly dateLookupTable = STATUTORY_ACT_DATE_LOOKUP_TABLE;

  /**
   * Evaluates `date` (or `transactionDate`/`paymentDate`), `entityType`,
   * `natureOfTransaction` (or `nature`), and global `fy`/`ty`/`yearMode`
   * against the lookup table to determine the governing Income-tax Act framework flag.
   */
  public evaluate(input: StatutoryEvaluationInput): StatutoryApplicabilityResult {
    const entity = normalizeEntityLabel(input.entityType);
    const nature = (input.natureOfTransaction ||
      input.nature ||
      'Original Return / Regular Computation') as string;
    const txDate = normalizeDateIso(input.date || input.transactionDate);
    const payDate = normalizeDateIso(input.paymentDate);
    const filingDate = normalizeDateIso(input.filingDate);

    const eventDate = txDate || payDate || null;

    const uiPeriodRaw =
      input.yearMode === 'ty' && input.ty && input.ty !== 'N/A'
        ? input.ty
        : input.fy ||
          (eventDate ? deriveIndianTaxPeriodFromIso(eventDate).fy : '2025-26');
    const uiStartYear = parseInt(uiPeriodRaw.slice(0, 4), 10) || 2025;

    const isSavingsProceeding =
      nature.includes('Reassessment') ||
      nature.includes('Sec 148') ||
      nature.includes('Appellate') ||
      nature.includes('CIT(A)') ||
      nature.includes('ITAT');

    let governingAct: StatutoryActId;
    let decisionBasis: StatutoryApplicabilityResult['decisionBasis'];
    let yearLabel: string;
    let effectiveWindow: string;
    let legalBasis: string;
    let periodMismatchWarning: string | null = null;
    let lookupBand: StatutoryDateLookupEntry;

    if (isSavingsProceeding && uiStartYear <= 2025) {
      governingAct = 'ACT_1961';
      decisionBasis = 'SAVINGS_CLAUSE';
      lookupBand = STATUTORY_ACT_DATE_LOOKUP_TABLE[2];
      yearLabel = `FY ${input.fy || uiPeriodRaw} · AY ${ayOf(input.fy || uiPeriodRaw)}`;
      effectiveWindow = 'Pre-01-Apr-2026 Proceedings (Saved under 1961 Act)';
      legalBasis =
        'Reassessment / Appellate proceedings relating to FY 2025-26 (AY 2026-27) or earlier years remain strictly governed by the Income-tax Act, 1961 under the Repeal & Savings Clause, regardless of hearing or filing date.';
    } else if (eventDate) {
      const derived = deriveIndianTaxPeriodFromIso(eventDate);
      lookupBand = lookupStatutoryActByDate(eventDate);
      governingAct = lookupBand.governingAct;
      decisionBasis = 'DATE_CUTOFF';

      if (governingAct === 'ACT_2025') {
        yearLabel = `Tax Year ${derived.ty}`;
        effectiveWindow = lookupBand.periodLabel;
        legalBasis = `Date lookup matched ${lookupBand.bandId} (${eventDate} >= 2026-04-01). Under Clause 3 of the Income-tax Act, 2025, Tax Year ${derived.ty} transactions and withholding are governed by the 2025 Act & Rules, 2026.`;
        if (uiStartYear <= 2025 && input.yearMode !== 'ty') {
          periodMismatchWarning = `Selected workspace period is FY ${input.fy} (1961-Act), while transaction date ${eventDate} maps to Tax Year ${derived.ty} (2025-Act).`;
        }
      } else {
        yearLabel = `FY ${derived.fy} · AY ${ayOf(derived.fy)}`;
        effectiveWindow = lookupBand.periodLabel;
        legalBasis = `Date lookup matched ${lookupBand.bandId} (${eventDate} <= 2026-03-31). Income-tax Act, 1961 & Rules, 1962 apply${
          filingDate && filingDate >= ACT_2025_COMMENCEMENT_ISO
            ? `, even though filing occurs on ${filingDate} after 01-Apr-2026.`
            : '.'
        }`;
        if (uiStartYear >= 2026 || input.yearMode === 'ty') {
          periodMismatchWarning = `Selected workspace period is Tax Year ${uiPeriodRaw} (2025-Act), while transaction date ${eventDate} maps to FY ${derived.fy} (1961-Act).`;
        }
      }
    } else {
      decisionBasis = 'PERIOD_SELECTOR';
      if (input.yearMode === 'ty' || uiStartYear >= 2026) {
        const refIso = uiStartYear >= 2027 ? '2027-04-01' : '2026-04-01';
        lookupBand = lookupStatutoryActByDate(refIso);
        governingAct = 'ACT_2025';
        const tyStr = input.ty && input.ty !== 'N/A' ? input.ty : input.fy || '2026-27';
        yearLabel = `Tax Year ${tyStr}`;
        effectiveWindow = '01-Apr-2026 onwards (Tax Year 2026-27+)';
        legalBasis = `Selected period (${yearLabel}) commences on/after 01-Apr-2026. Unified Tax Year provisions of the Income-tax Act, 2025 & Rules, 2026 apply.`;
      } else {
        const fyStr = input.fy || '2025-26';
        const refIso = uiStartYear === 2024 ? '2024-07-23' : uiStartYear < 2024 ? '2024-03-31' : '2026-03-31';
        lookupBand = lookupStatutoryActByDate(refIso);
        governingAct = 'ACT_1961';
        yearLabel = `FY ${fyStr} · AY ${ayOf(fyStr)}`;
        effectiveWindow = 'Up to 31-Mar-2026 (FY 2025-26 / AY 2026-27 & prior)';
        legalBasis = `Selected Financial Year ${fyStr} (AY ${ayOf(fyStr)}) concludes on or before 31-Mar-2026 and is strictly governed by the Income-tax Act, 1961 & Rules, 1962${
          filingDate && filingDate >= ACT_2025_COMMENCEMENT_ISO
            ? ` (returns filed on ${filingDate} remain under the 1961 Act).`
            : '.'
        }`;
      }
    }

    const mapped = resolveNatureProvisions(governingAct, entity, nature);
    const is2025 = governingAct === 'ACT_2025';
    const actFramework = is2025 ? ActFramework.ACT_2025 : ActFramework.ACT_1961;
    const frameworkFlag: StatutoryFrameworkFlag = is2025 ? '2025-Act' : '1961-Act';

    return {
      actFramework,
      applicableAct: actFramework,
      frameworkFlag,
      governingAct,
      versionKey: governingAct,
      proformaVersionKey: is2025 ? '2025_ACT' : '1961_ACT',
      proformaVersionTag: is2025 ? '2025-Act (Rules 2026)' : '1961-Act (Rules 1962)',
      actTitle: is2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961',
      rulesTitle: is2025
        ? 'Income-tax Rules, 2026 (Unified Tax Year & Clause Mapping)'
        : 'Income-tax Rules, 1962 (as amended by Finance Act 2025)',
      yearLabel,
      effectiveWindow,
      evaluatedOnDate: eventDate || filingDate || (is2025 ? '2026-04-01' : '2026-03-31'),
      lookupBand,
      decisionBasis,
      legalBasis,
      sectionMappingSummary: mapped.sectionMappingSummary,
      taxRuleHighlight: mapped.taxRuleHighlight,
      applicableForms: mapped.applicableForms,
      complianceFlags: mapped.complianceFlags,
      periodMismatchWarning,
    };
  }

  /**
   * Direct resolver accepting `(date, entityType, natureOfTransaction)` or an input object
   * and returning the `ActFramework` enum (`'1961'` | `'2025'`).
   */
  public resolveActFramework(
    dateOrInput: string | StatutoryEvaluationInput,
    entityType?: TaxpayerEntityType | string,
    natureOfTransaction?: ComplianceTransactionNature | string
  ): ActFramework {
    if (typeof dateOrInput === 'string') {
      return this.evaluate({
        date: dateOrInput,
        entityType,
        natureOfTransaction,
      }).actFramework;
    }
    return this.evaluate(dateOrInput).actFramework;
  }

  public getActFramework(
    dateOrInput: string | StatutoryEvaluationInput,
    entityType?: TaxpayerEntityType | string,
    natureOfTransaction?: ComplianceTransactionNature | string
  ): ActFramework {
    return this.resolveActFramework(dateOrInput, entityType, natureOfTransaction);
  }

  public evaluateBatch(items: StatutoryEvaluationInput[]): {
    total: number;
    act1961Count: number;
    act2025Count: number;
    results: StatutoryApplicabilityResult[];
  } {
    const results = items.map((item) => this.evaluate(item));
    const act1961Count = results.filter((r) => r.actFramework === ActFramework.ACT_1961).length;
    const act2025Count = results.filter((r) => r.actFramework === ActFramework.ACT_2025).length;
    return {
      total: results.length,
      act1961Count,
      act2025Count,
      results,
    };
  }
}

export const statutoryApplicabilityEngine = new StatutoryApplicabilityEngine();

export function evaluateStatutoryApplicability(
  input: StatutoryEvaluationInput
): StatutoryApplicabilityResult {
  return statutoryApplicabilityEngine.evaluate(input);
}

export function resolveActFramework(
  dateOrInput: string | StatutoryEvaluationInput,
  entityType?: TaxpayerEntityType | string,
  natureOfTransaction?: ComplianceTransactionNature | string
): ActFramework {
  return statutoryApplicabilityEngine.resolveActFramework(
    dateOrInput,
    entityType,
    natureOfTransaction
  );
}
