/**
 * Dual Statutory Taxation Engine & Legal Applicability Resolver
 * Supports:
 *  - Engine A: Income-tax Act, 1961 & Income-tax Rules, 1962 (FY 2025-26 / AY 2026-27 and earlier)
 *  - Engine B: Income-tax Act, 2025 & Income-tax Rules, 2026 (Tax Year 2026-27 onwards)
 */

import { HeadOfIncomeSchedules, ItrFormType } from '../types';
import {
  computeHeadOfIncomeTotals,
  computeOldVsNewTax,
  HeadComputationBreakdown,
  TaxComparisonResult,
} from './practiceSuites';
import { ayOf } from './tds';

export type StatutoryActId = 'ACT_1961' | 'ACT_2025';

export type TaxpayerEntityType =
  | 'Individual (<60)'
  | 'Senior Citizen (60-80)'
  | 'Super Senior (80+)'
  | 'HUF'
  | 'Non-Resident'
  | 'Partnership Firm'
  | 'LLP'
  | 'Domestic Company (Regular)'
  | 'Domestic Company (115BAA / 22%)'
  | 'Foreign Company (35%)'
  | 'Trust / Institution (Sec 11/12AB)';

export type ProceedingNature =
  | 'Original Return / Regular Computation'
  | 'TDS / TCS Deduction & Deposit'
  | 'Revised / Belated Return'
  | 'Updated Return (ITR-U)'
  | 'Reassessment / Sec 148 Proceeding'
  | 'Appellate / CIT(A) / ITAT Proceeding';

export interface ApplicabilityInput {
  fy: string;
  yearMode?: 'fy' | 'ty';
  ty?: string;
  transactionDate?: string;
  paymentDate?: string;
  filingDate?: string;
  proceedingNature?: ProceedingNature;
}

export interface ApplicabilityResolution {
  governingAct: StatutoryActId;
  actTitle: string;
  rulesTitle: string;
  yearLabel: string;
  effectiveWindow: string;
  legalBasis: string;
  transitionalNotes: string[];
  recommendedFormNote: string;
}

export interface ProvisionMappingEntry {
  id: string;
  category:
    | 'Salary'
    | 'House Property'
    | 'Business & Profession'
    | 'Capital Gains'
    | 'Other Sources'
    | 'Deductions & Exemptions'
    | 'Tax Regimes & Entity'
    | 'Returns & Filing'
    | 'TDS / TCS'
    | 'Audit & Assessment';
  section1961: string;
  section2025: string;
  subject: string;
  effectiveDate: string;
  applicabilityRule: string;
  keyDifference2025: string;
  cbdtReference: string;
}

export const STATUTORY_PROVISION_MAP: ProvisionMappingEntry[] = [
  {
    id: 'prov-year-concept',
    category: 'Tax Regimes & Entity',
    section1961: 'Sec 2(9) & Sec 3 (Previous Year / AY)',
    section2025: 'Clause 3 (Unified Tax Year Concept)',
    subject: 'Financial Year vs Assessment Year vs Unified Tax Year',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: 'Income up to 31-Mar-2026 (FY 2025-26) assessed in AY 2026-27 under 1961 Act; 01-Apr-2026 onwards governed as Tax Year 2026-27 under 2025 Act.',
    keyDifference2025: 'Abolishes dual Previous Year / Assessment Year distinction; introduces single "Tax Year" (Apr–Mar).',
    cbdtReference: 'Income-tax Act, 2025 · Sec 3 & Savings Clause',
  },
  {
    id: 'prov-sal-scope',
    category: 'Salary',
    section1961: 'Sec 15, 16(ia)/(ii)/(iii), 17',
    section2025: 'Clause 15, 16, 17, 19 (Salaries & Standard Deduction)',
    subject: 'Salary Chargeability, Perquisites & Standard Deduction (Rs. 75,000 / Rs. 50,000)',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: 'Applicable to Salaries earned/accrued/received in India; Std Ded Rs. 75k New / Rs. 50k Old.',
    keyDifference2025: 'Consolidates gratuity, leave encashment, VRS, and retrenchment exemptions into unified Schedule tables.',
    cbdtReference: 'Finance Act 2025 / IT Act 2025 Sch. II–III',
  },
  {
    id: 'prov-hp-comp',
    category: 'House Property',
    section1961: 'Sec 22, 23, 24(a), 24(b), 25A',
    section2025: 'Clause 20, 21, 22 (Income from House Property)',
    subject: 'Annual Value, 30% Standard Deduction & Housing Loan Interest Cap',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: '24(a) 30% deduction after municipal taxes; 24(b) Rs. 2L cap on self-occupied (Old Regime); Sec 71(3A) Rs. 2L inter-head loss set-off cap.',
    keyDifference2025: 'Clarifies residential letting income strictly chargeable under House Property (not Business) and standardizes two self-occupied properties relief.',
    cbdtReference: 'Finance (No. 2) Act 2024 / IT Act 2025 Cl. 20–22',
  },
  {
    id: 'prov-pgbp-43bh',
    category: 'Business & Profession',
    section1961: 'Sec 43B(h) (MSMED Act 15/45-Day Rule)',
    section2025: 'Clause 37(g) (Certain Deductions on Actual Payment)',
    subject: 'Disallowance of Delayed Payables to Micro & Small Enterprises',
    effectiveDate: '01-Apr-2024 / Cont. 2026',
    applicabilityRule: 'Sums payable to MSE suppliers beyond 15 days (no written agreement) or 45 days (with agreement) allowed only in year of actual payment.',
    keyDifference2025: 'Retained verbatim in 2025 Act; Form 3CD Clause 22 & Clause 26 reporting remains mandatory.',
    cbdtReference: 'ICAI Form 3CD Guidance Note & MSMED Sec 15',
  },
  {
    id: 'prov-pgbp-44ad',
    category: 'Business & Profession',
    section1961: 'Sec 44AD, 44ADA, 44AE (Presumptive Income)',
    section2025: 'Clause 58 (Presumptive Taxation Scheme)',
    subject: 'Presumptive Business (Rs. 3 Cr), Profession (Rs. 75L) & Goods Carriage',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: '44AD 6% digital / 8% cash up to Rs. 3 Cr (if cash receipts <= 5%); 44ADA 50% up to Rs. 75L; 44AE per vehicle month.',
    keyDifference2025: 'All presumptive business/profession tables consolidated into one structured statutory table.',
    cbdtReference: 'Finance Act 2023–2025 · Rule 12 / IT Rules 2026',
  },
  {
    id: 'prov-pgbp-40b',
    category: 'Business & Profession',
    section1961: 'Sec 40(b) (Partner Remuneration & Interest)',
    section2025: 'Clause 35(e) (Firm / LLP Partner Remuneration Ceiling)',
    subject: 'Allowable Remuneration to Working Partners',
    effectiveDate: '01-Apr-2025 (AY 2025-26+)',
    applicabilityRule: 'Higher of Rs. 3,00,000 or 90% on first Rs. 6,00,000 of book profit, plus 60% on balance book profit.',
    keyDifference2025: 'Aligned with mandatory Sec 194T TDS @ 10% on partner remuneration/interest above Rs. 20,000.',
    cbdtReference: 'Finance (No. 2) Act 2024 & Sec 194T',
  },
  {
    id: 'prov-pgbp-32',
    category: 'Business & Profession',
    section1961: 'Sec 32 & Rule 5 (Block of Assets Depreciation)',
    section2025: 'Clause 33 (Depreciation Allowance)',
    subject: 'WDV Block Depreciation & Additional Depreciation',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: 'Half-rate if asset put to use < 180 days in acquisition year; Form 3CD Clause 18 block reconciliation.',
    keyDifference2025: 'Preserves block of assets concept and prescribed depreciation percentage tables.',
    cbdtReference: 'IT Rules 1962 Appendix I / IT Rules 2026',
  },
  {
    id: 'prov-cg-rates',
    category: 'Capital Gains',
    section1961: 'Sec 2(42A), 111A, 112, 112A, 48',
    section2025: 'Clause 67, 196, 197, 198 (Capital Gains Rates & Holding)',
    subject: 'STCG 20% (111A), LTCG 12.5% (112A > Rs. 1.25L & 112)',
    effectiveDate: '23-Jul-2024 / Cont. 2026',
    applicabilityRule: '12m listed / 24m unlisted & immovable; STCG 111A @ 20%; LTCG 112A @ 12.5% above Rs. 1.25L; Pre-23-Jul-2024 property grandfathering option (20% w/ index vs 12.5% w/o index) for Resident Ind/HUF.',
    keyDifference2025: 'Removes indexation for transfers on/after 23-Jul-2024 while retaining grandfathering option for resident individuals/HUFs.',
    cbdtReference: 'Finance (No. 2) Act 2024 & IT Act 2025 Cl. 196–198',
  },
  {
    id: 'prov-cg-54',
    category: 'Capital Gains',
    section1961: 'Sec 54, 54EC, 54F (Reinvestment Exemptions)',
    section2025: 'Clause 82, 85, 86 (Capital Gains Exemptions)',
    subject: 'Residential House & Specified Bonds Exemption (Rs. 10 Cr / Rs. 50L Cap)',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: 'Sec 54 / 54F exemption capped at Rs. 10 Crore investment; Sec 54EC bonds capped at Rs. 50 Lakh within 6 months.',
    keyDifference2025: 'Retains CGAS deposit timeline before Sec 139(1) due date.',
    cbdtReference: 'ICAI Capital Gains Guidance Note',
  },
  {
    id: 'prov-os-buyback',
    category: 'Other Sources',
    section1961: 'Sec 2(22)(f), 46A & 56(2) (Share Buyback & Deemed Dividend)',
    section2025: 'Clause 2(40)(f) & Clause 92',
    subject: 'Share Buyback Taxed as Dividend + Cost Allowed as Capital Loss',
    effectiveDate: '01-Oct-2024 / Cont. 2026',
    applicabilityRule: 'Entire buyback consideration taxed as Dividend u/s 2(22)(f) without expense deduction; acquisition cost treated as Capital Loss.',
    keyDifference2025: 'Uniformly applied across domestic share buybacks under 2025 Act.',
    cbdtReference: 'Finance (No. 2) Act 2024 & Sec 194 TDS',
  },
  {
    id: 'prov-os-vda',
    category: 'Other Sources',
    section1961: 'Sec 115BBH (VDA) & Sec 115BBJ (Online Gaming) & Sec 57(iia)',
    section2025: 'Clause 194 & Clause 93 (Special 30% & Family Pension)',
    subject: 'Virtual Digital Assets (30%), Online Gaming (30%), Family Pension (Rs. 25k)',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: 'VDA & Online Gaming taxed at flat 30% without loss set-off or 87A rebate; Family Pension deduction 1/3rd up to Rs. 25,000.',
    keyDifference2025: 'Unreported VDA gains added to undisclosed income scope.',
    cbdtReference: 'Finance Act 2022–2025',
  },
  {
    id: 'prov-ded-via',
    category: 'Deductions & Exemptions',
    section1961: 'Chapter VI-A (80C, 80CCD(1B)/(2), 80D, 80E, 80G, 80TTA/TTB)',
    section2025: 'Clause 123–154 (Chapter VIII Deductions)',
    subject: 'Savings, Health Insurance, NPS Employer 14%, Donations & Interest',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: '80CCD(2) Employer NPS up to 14% allowable in BOTH Old & New Regime; remaining 80C/80D/80G/80E/80TT restricted to Old Regime.',
    keyDifference2025: 'Reorganized cleanly under Chapter VIII of IT Act 2025.',
    cbdtReference: 'Finance (No. 2) Act 2024 / IT Act 2025 Ch. VIII',
  },
  {
    id: 'prov-new-regime',
    category: 'Tax Regimes & Entity',
    section1961: 'Sec 115BAC(1A) & Sec 87A (Finance Act 2025)',
    section2025: 'Clause 202 & Clause 156 (Default New Tax Regime)',
    subject: '0–4L Nil to >24L 30% Slabs + Rs. 12 Lakh Sec 87A Rebate (Rs. 60,000)',
    effectiveDate: 'FY 2025-26 / AY 2026-27 & TY 2026-27+',
    applicabilityRule: 'Default regime for Ind/HUF/AOP/BOI; Rs. 60,000 rebate up to Rs. 12L normal taxable income + marginal relief; excludes special-rate CG/VDA.',
    keyDifference2025: 'Becomes foundational baseline rate table in IT Act 2025.',
    cbdtReference: 'Finance Act 2025 & CBDT Circular on 87A Exclusion',
  },
  {
    id: 'prov-corp-mat',
    category: 'Tax Regimes & Entity',
    section1961: 'Sec 115BAA (22%), 115BAB (15%), 115JB (MAT 15%), Foreign Co. 35%',
    section2025: 'Clause 200, 201, 206 (Corporate & MAT Engine)',
    subject: 'Domestic & Foreign Company Rates & Minimum Alternate Tax',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: '115BAA domestic co. 22% + 10% surcharge + 4% HEC (25.168%, MAT exempt); regular domestic co. subject to 15% MAT on book profit; Foreign co. 35%.',
    keyDifference2025: 'Simplifies corporate concessional regime clauses with full continuity.',
    cbdtReference: 'Finance (No. 2) Act 2024 · IT Act 2025 Cl. 200–206',
  },
  {
    id: 'prov-trust-11',
    category: 'Tax Regimes & Entity',
    section1961: 'Sec 11, 12AB, 13, 10(23C), 115BBC, 115TD',
    section2025: 'Clause 332–355 (Non-Profit Organisations Code)',
    subject: 'Charitable Trusts 85% Application, Form 10 Accumulation & 10B/10BB Audit',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: '10(23C) merged into 11/12AB code; 85% application on actual payment; 5/10 year renewal validity; Form 10B/10BB audit 1 month prior to ITR-7 due date.',
    keyDifference2025: 'Unifies all charitable/religious trust exemptions into a single dedicated "Registered Non-Profit Organisations" chapter.',
    cbdtReference: 'Finance Act 2025 (10-Yr Small Trust Renewal) · IT Act 2025',
  },
  {
    id: 'prov-ret-139',
    category: 'Returns & Filing',
    section1961: 'Sec 139(1), 139(4), 139(5), 139(8A) & Sec 140B',
    section2025: 'Clause 263 & Clause 267 (Return & Updated Return 48 Months)',
    subject: 'Original, Belated, Revised & ITR-U Updated Return (25%/50%/60%/70%)',
    effectiveDate: '01-Apr-2025 / Cont. 2026',
    applicabilityRule: 'ITR-U allowed within 48 months from end of AY/TY with Sec 140B additional tax (25% 0-12m, 50% 12-24m, 60% 24-36m, 70% 36-48m).',
    keyDifference2025: 'Preserves 48-month ITR-U window and e-verification timelines under notified 2026 forms.',
    cbdtReference: 'Finance Act 2025 & CBDT Rule 12AC',
  },
  {
    id: 'prov-tds-consol',
    category: 'TDS / TCS',
    section1961: 'Sec 192–206C (194C, 194J, 194H, 194I, 194T, 194Q, 206C)',
    section2025: 'Clause 392 (Salary), 393 (Non-Salary TDS Tables), 394 (TCS)',
    subject: 'Consolidated TDS & TCS Deduction Matrix + Quarterly Returns',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: 'Payments up to 31-Mar-2026 governed by 1961 sections (24Q/26Q/27Q/27EQ); payments from 01-Apr-2026 governed by Clauses 392/393/394 & notified quarterly forms.',
    keyDifference2025: 'Replaces 30+ scattered TDS sections with 3 clean tabular clauses + rationalized Finance Act 2025 thresholds.',
    cbdtReference: 'Finance Act 2025 & IT Act 2025 Cl. 392–394',
  },
  {
    id: 'prov-audit-44ab',
    category: 'Audit & Assessment',
    section1961: 'Sec 44AB (Form 3CA/3CB-3CD), Sec 143(1), 143(2), 148, 234A/B/C',
    section2025: 'Clause 63 (Tax Audit), Cl. 270–282 (Assessment), Cl. 423–425 (Interest)',
    subject: 'Tax Audit Thresholds (Rs. 1 Cr / 10 Cr), ICAI UDIN & Assessment Orders',
    effectiveDate: '01-Apr-2026',
    applicabilityRule: 'Proceedings initiated under 1961 Act for earlier AYs continue under 1961 savings clauses; TY 2026-27 audits follow Cl. 63 & notified 2026 audit schema.',
    keyDifference2025: 'Maintains ICAI UDIN verification and Sec 234A/B/C 1% monthly interest math.',
    cbdtReference: 'ICAI Guidance Note on Tax Audit u/s 44AB',
  },
];

/**
 * Mandatory Legal Transition Mechanism:
 * Determines strictly whether Income-tax Act, 1961 or Income-tax Act, 2025 applies.
 */
export function determineGoverningTaxAct(input: ApplicabilityInput): ApplicabilityResolution {
  const startYear = parseInt((input.fy || '2025-26').slice(0, 4), 10) || 2025;
  const txYear = input.transactionDate ? parseInt(input.transactionDate.slice(0, 4), 10) : null;
  const txMonth = input.transactionDate ? parseInt(input.transactionDate.slice(5, 7), 10) : null;
  const payYear = input.paymentDate ? parseInt(input.paymentDate.slice(0, 4), 10) : null;
  const payMonth = input.paymentDate ? parseInt(input.paymentDate.slice(5, 7), 10) : null;

  const isLegacyProceeding =
    input.proceedingNature === 'Reassessment / Sec 148 Proceeding' ||
    input.proceedingNature === 'Appellate / CIT(A) / ITAT Proceeding';

  const dateFallsIn2026OrLater = (y: number | null, m: number | null) =>
    y !== null && m !== null ? y > 2026 || (y === 2026 && m >= 4) : false;

  const hasDateOverrideTo2025Act =
    dateFallsIn2026OrLater(txYear, txMonth) || dateFallsIn2026OrLater(payYear, payMonth);

  const isTyMode = input.yearMode === 'ty';
  const resolved2025 =
    !isLegacyProceeding && (startYear >= 2026 || isTyMode || (startYear >= 2026 && hasDateOverrideTo2025Act));

  // If user selected FY 2025-26 (AY 2026-27) -> strictly 1961 Act even if filing happens in July 2026!
  const ayLabel = ayOf(input.fy || '2025-26');
  if (startYear <= 2025 && !isTyMode && !hasDateOverrideTo2025Act) {
    return {
      governingAct: 'ACT_1961',
      actTitle: 'Income-tax Act, 1961',
      rulesTitle: 'Income-tax Rules, 1962 (as amended by Finance Act 2025)',
      yearLabel: `FY ${input.fy} · AY ${ayLabel}`,
      effectiveWindow: '01-Apr-2025 to 31-Mar-2026 (and prior AYs)',
      legalBasis:
        'Income earned during FY 2025-26 is assessed in AY 2026-27 strictly under the Income-tax Act, 1961 & Rules, 1962.',
      transitionalNotes: [
        'Filing a return in July–Dec 2026 for FY 2025-26 / AY 2026-27 still remains governed by Income-tax Act, 1961.',
        'Finance Act 2025 slabs (0-4L Nil to >24L 30%) & Rs. 12L Sec 87A rebate apply for AY 2026-27.',
        'All Form 3CD / 10B / ITR-1..7 schemas follow notified AY 2026-27 formats.',
      ],
      recommendedFormNote: 'Use notified AY 2026-27 ITR-1 to ITR-7 / ITR-U schemas.',
    };
  }

  if (isLegacyProceeding && startYear <= 2025) {
    return {
      governingAct: 'ACT_1961',
      actTitle: 'Income-tax Act, 1961 (Transitional Savings Clause)',
      rulesTitle: 'Income-tax Rules, 1962',
      yearLabel: `FY ${input.fy} · AY ${ayLabel}`,
      effectiveWindow: 'Pre-01-Apr-2026 Assessment / Appeal Proceedings',
      legalBasis:
        'Reassessment & Appellate proceedings for FY 2025-26 (AY 2026-27) & earlier years continue under the 1961 Act via repeal & savings clause.',
      transitionalNotes: [
        'Use 1961 Act section references (Sec 147/148/148A/250) in notices & replies.',
        'Carried-forward losses & MAT/AMT credits transition cleanly into Tax Year 2026-27.',
      ],
      recommendedFormNote: 'Follow 1961 Act appellate/reassessment notice rules.',
    };
  }

  if (resolved2025) {
    const tyDisplay = input.ty && input.ty !== 'N/A' ? input.ty : input.fy;
    return {
      governingAct: 'ACT_2025',
      actTitle: 'Income-tax Act, 2025',
      rulesTitle: 'Income-tax Rules, 2026 (with Transitional Savings Rules)',
      yearLabel: `Tax Year ${tyDisplay}`,
      effectiveWindow: '01-Apr-2026 onwards (Tax Year 2026-27+)',
      legalBasis:
        'Income earned / transactions occurring in Tax Year 2026-27 (01-Apr-2026 onwards) are governed by the Income-tax Act, 2025 & Rules, 2026.',
      transitionalNotes: [
        'Replaces Previous Year & Assessment Year duality with the unified Tax Year.',
        'Brought-forward losses, unabsorbed depreciation, WDV asset blocks & MAT/TDS credits carry over smoothly via transitional rules.',
        'Section numbering switches to 2025 Act Clauses (e.g., Cl. 202 Regime, Cl. 392–394 TDS/TCS, Cl. 263 Returns).',
      ],
      recommendedFormNote: 'Use Income-tax Rules, 2026 notified return & clause references (verified in Cross-Act Map).',
    };
  }

  return {
    governingAct: 'ACT_1961',
    actTitle: 'Income-tax Act, 1961',
    rulesTitle: 'Income-tax Rules, 1962',
    yearLabel: `FY ${input.fy} · AY ${ayLabel}`,
    effectiveWindow: 'Up to 31-Mar-2026',
    legalBasis: 'Transaction date & Financial Year fall within the 1961 Act regime.',
    transitionalNotes: [
      'Standard 1961 Act computation and notified ITR-1..7 schedules apply.',
    ],
    recommendedFormNote: 'Use notified 1961 Act ITR forms & schemas.',
  };
}

export interface AdvanceTaxScheduleRow {
  installment: string;
  dueDate: string;
  cumulativePct: number;
  cumulativeRequired: number;
  statusNote: string;
}

export interface StatutoryEntityTaxResult {
  entityType: TaxpayerEntityType;
  act: StatutoryActId;
  breakdown: HeadComputationBreakdown;
  comparison: TaxComparisonResult;
  taxableIncome: number;
  activeRegimeTax: number;
  surchargeApplied: number;
  cessApplied: number;
  matOrAmtTax: number;
  trustExemptApplied: number;
  trustTaxableShortfall: number;
  advanceTaxSchedule: AdvanceTaxScheduleRow[];
  recommendedItr: ItrFormType;
  icaiComplianceNotes: string[];
}

const round288 = (n: number): number => Math.round(n / 10) * 10;

export function computeEntityStatutoryTax(params: {
  entityType: TaxpayerEntityType;
  act: StatutoryActId;
  preferredRegime: 'New' | 'Old';
  headSchedules: HeadOfIncomeSchedules;
  deductions80C?: number;
  deductions80D?: number;
  deductionsOther?: number;
  matBookProfit?: number;
  amtAdjustedIncome?: number;
  trustVoluntaryReceipts?: number;
  trustApplicationAmount?: number;
  trustForm10Accumulation?: number;
  trustAnonymous115Bbc?: number;
  fy?: string;
}): StatutoryEntityTaxResult {
  const fyStart = parseInt((params.fy || '2025-26').slice(0, 4), 10) || 2025;
  const legacyCat:
    | 'Individual (<60)'
    | 'Senior Citizen (60-80)'
    | 'Super Senior (80+)'
    | 'Firm / LLP'
    | 'Domestic Company' =
    params.entityType === 'Senior Citizen (60-80)'
      ? 'Senior Citizen (60-80)'
      : params.entityType === 'Super Senior (80+)'
      ? 'Super Senior (80+)'
      : params.entityType === 'Partnership Firm' || params.entityType === 'LLP'
      ? 'Firm / LLP'
      : params.entityType.startsWith('Domestic Company') || params.entityType.startsWith('Foreign Company')
      ? 'Domestic Company'
      : 'Individual (<60)';

  const breakdown = computeHeadOfIncomeTotals(params.headSchedules, legacyCat);
  const salaryNet = breakdown.salaryNet;
  const hpNet = breakdown.hpNet;
  const pgbpNet = breakdown.pgbpComputedNet;
  const cgNet = breakdown.cgNet;
  const osNet = breakdown.osNet;

  const ded80C = params.deductions80C ?? breakdown.deductions80C;
  const ded80D = params.deductions80D ?? breakdown.deductions80D;
  const dedOther = params.deductionsOther ?? breakdown.deductionsOther;

  let comparison = computeOldVsNewTax({
    category: legacyCat,
    salaryIncome: salaryNet,
    housePropertyIncome: hpNet,
    businessIncome: pgbpNet,
    capitalGains: cgNet,
    otherSources: osNet,
    deductions80C: ded80C,
    deductions80D: ded80D,
    deductionsOther: dedOther,
    headSchedules: params.headSchedules,
  });

  const notes: string[] = [...(comparison.icaiNotes || [])];
  let matOrAmtTax = 0;
  let trustExemptApplied = 0;
  let trustTaxableShortfall = 0;
  let recommendedItr: ItrFormType = 'ITR-1';

  // Non-Resident adjustments: No Sec 87A Rebate & Basic Exemption Rs. 2.5L (Old) / 4L (New 115BAC)
  if (params.entityType === 'Non-Resident') {
    const oldAfterReb = Math.max(0, (comparison.oldBaseTax || comparison.oldSlabTax));
    const newAfterReb = Math.max(0, (comparison.newBaseTax || comparison.newSlabTax));
    const oldSur = comparison.oldSurcharge || 0;
    const newSur = comparison.newSurcharge || 0;
    const oldCess = Math.round((oldAfterReb + oldSur) * 0.04);
    const newCess = Math.round((newAfterReb + newSur) * 0.04);
    const oldTotal = round288(oldAfterReb + oldSur + oldCess);
    const newTotal = round288(newAfterReb + newSur + newCess);
    comparison = {
      ...comparison,
      oldRebate87A: 0,
      newRebate87A: 0,
      oldCess,
      newCess,
      oldTotalTax: oldTotal,
      newTotalTax: newTotal,
      recommended: newTotal <= oldTotal ? 'New' : 'Old',
      savings: Math.abs(oldTotal - newTotal),
    };
    notes.push('Non-Resident Rule: Sec 87A Rebate is strictly NOT available to Non-Residents.');
    recommendedItr = pgbpNet > 0 ? 'ITR-3' : 'ITR-2';
  } else if (params.entityType === 'HUF') {
    notes.push('HUF Rule: Salary head is N/A for HUF; eligible for Old vs 115BAC New Regime comparison.');
    recommendedItr = pgbpNet > 0 ? 'ITR-3' : 'ITR-2';
  } else if (params.entityType === 'Partnership Firm' || params.entityType === 'LLP') {
    const adjTotalInc = Math.max(0, params.amtAdjustedIncome || comparison.newTaxableIncome);
    const amtTaxRaw = adjTotalInc > 2000000 ? Math.round(adjTotalInc * 0.185 * 1.04) : 0;
    matOrAmtTax = amtTaxRaw > comparison.newTotalTax ? amtTaxRaw : 0;
    if (matOrAmtTax > 0) {
      notes.push(`Schedule AMT (${params.act === 'ACT_2025' ? 'Cl. 206' : 'Sec 115JC'}): 18.5% AMT applies as it exceeds normal 30% tax.`);
    }
    recommendedItr = 'ITR-5';
  } else if (params.entityType === 'Foreign Company (35%)') {
    const taxable = comparison.newTaxableIncome;
    const base = Math.round(taxable * 0.35);
    const sur = taxable > 100000000 ? Math.round(base * 0.05) : taxable > 10000000 ? Math.round(base * 0.02) : 0;
    const cess = Math.round((base + sur) * 0.04);
    const tot = round288(base + sur + cess);
    comparison = {
      ...comparison,
      oldBaseTax: base,
      newBaseTax: base,
      oldSurcharge: sur,
      newSurcharge: sur,
      oldCess: cess,
      newCess: cess,
      oldTotalTax: tot,
      newTotalTax: tot,
      recommended: 'New',
      savings: 0,
    };
    notes.push('Foreign Company Rate: Reduced from 40% to 35% (Finance (No. 2) Act 2024 / IT Act 2025) + 2%/5% surcharge.');
    recommendedItr = 'ITR-6';
  } else if (params.entityType.startsWith('Domestic Company')) {
    const matBase = Math.max(0, Math.round(params.matBookProfit || 0));
    if (params.entityType === 'Domestic Company (Regular)' && matBase > 0) {
      const matCalc = Math.round(matBase * 0.15 * (matBase > 100000000 ? 1.12 : matBase > 10000000 ? 1.07 : 1) * 1.04);
      if (matCalc > comparison.oldTotalTax) {
        matOrAmtTax = matCalc;
        notes.push(`MAT (${params.act === 'ACT_2025' ? 'Cl. 206' : 'Sec 115JB'}): 15% of Book Profit exceeds regular tax; MAT Credit generated.`);
      }
    } else if (params.entityType === 'Domestic Company (115BAA / 22%)') {
      notes.push('Sec 115BAA (22% + 10% Surcharge + 4% HEC = 25.168%): Exempt from MAT u/s 115JB.');
    }
    recommendedItr = 'ITR-6';
  } else if (params.entityType === 'Trust / Institution (Sec 11/12AB)') {
    const receipts = Math.max(0, Math.round(params.trustVoluntaryReceipts || comparison.grossTotalIncome));
    const min85Req = Math.round(receipts * 0.85);
    const applied = Math.max(0, Math.round(params.trustApplicationAmount || 0));
    const form10Acc = Math.max(0, Math.round(params.trustForm10Accumulation || 0));
    const anon115bbc = Math.max(0, Math.round(params.trustAnonymous115Bbc || 0));
    trustExemptApplied = Math.min(receipts, Math.round(receipts * 0.15) + applied + form10Acc);
    trustTaxableShortfall = Math.max(0, min85Req - applied - form10Acc);
    const anonTax = Math.round(anon115bbc * 0.3 * 1.04);
    const shortfallTax = trustTaxableShortfall > 0 ? Math.round(trustTaxableShortfall * 0.3 * 1.04) : 0;
    const totalTrustTax = round288(anonTax + shortfallTax);
    comparison = {
      ...comparison,
      grossTotalIncome: receipts,
      oldTaxableIncome: trustTaxableShortfall + anon115bbc,
      newTaxableIncome: trustTaxableShortfall + anon115bbc,
      oldTotalTax: totalTrustTax,
      newTotalTax: totalTrustTax,
      recommended: 'New',
      savings: 0,
    };
    notes.push(
      `Trust Exemption Engine: Mandatory 85% application = Rs. ${min85Req.toLocaleString('en-IN')}; Form 10B/10BB required 1 month prior to ITR-7 due date.`
    );
    recommendedItr = 'ITR-7';
  } else {
    // Individual
    if (pgbpNet > 0) {
      recommendedItr = params.headSchedules.pgbp?.mode !== 'Regular Books' ? 'ITR-4' : 'ITR-3';
    } else if (cgNet > 0 || Math.abs(hpNet) > 0 && (params.headSchedules.houseProperty?.propertyType === 'Both')) {
      recommendedItr = 'ITR-2';
    } else if (comparison.grossTotalIncome > 5000000) {
      recommendedItr = 'ITR-2';
    } else {
      recommendedItr = 'ITR-1';
    }
  }

  let baseSelectedTax =
    params.entityType === 'Domestic Company (Regular)'
      ? comparison.oldTotalTax
      : params.entityType === 'Domestic Company (115BAA / 22%)'
      ? comparison.newTotalTax
      : params.preferredRegime === 'Old'
      ? comparison.oldTotalTax
      : comparison.newTotalTax;

  if (matOrAmtTax > baseSelectedTax) {
    baseSelectedTax = matOrAmtTax;
  }

  const advApplicable = baseSelectedTax >= 10000;
  const advanceTaxSchedule: AdvanceTaxScheduleRow[] = [
    {
      installment: '1st Installment (Up to 15%)',
      dueDate: `15-Jun-${fyStart}`,
      cumulativePct: 15,
      cumulativeRequired: advApplicable ? Math.round(baseSelectedTax * 0.15) : 0,
      statusNote: advApplicable ? 'Minimum 12% threshold for 234C safe harbour' : 'Below Rs. 10,000 threshold',
    },
    {
      installment: '2nd Installment (Up to 45%)',
      dueDate: `15-Sep-${fyStart}`,
      cumulativePct: 45,
      cumulativeRequired: advApplicable ? Math.round(baseSelectedTax * 0.45) : 0,
      statusNote: advApplicable ? 'Minimum 36% threshold for 234C safe harbour' : 'Below Rs. 10,000 threshold',
    },
    {
      installment: '3rd Installment (Up to 75%)',
      dueDate: `15-Dec-${fyStart}`,
      cumulativePct: 75,
      cumulativeRequired: advApplicable ? Math.round(baseSelectedTax * 0.75) : 0,
      statusNote: advApplicable ? 'Cumulative 75% payable' : 'Below Rs. 10,000 threshold',
    },
    {
      installment: '4th Installment / Presumptive 100%',
      dueDate: `15-Mar-${fyStart + 1}`,
      cumulativePct: 100,
      cumulativeRequired: advApplicable ? baseSelectedTax : 0,
      statusNote: 'Full 100% (44AD/44ADA pays 100% in single Mar 15 installment)',
    },
  ];

  notes.push(
    params.act === 'ACT_2025'
      ? 'Engine B Active: Income-tax Act, 2025 & Rules, 2026 clauses applied.'
      : 'Engine A Active: Income-tax Act, 1961 & Rules, 1962 provisions applied.'
  );

  const selectedTaxableIncome =
    params.entityType === 'Domestic Company (Regular)'
      ? comparison.oldTaxableIncome
      : params.entityType === 'Domestic Company (115BAA / 22%)'
      ? comparison.newTaxableIncome
      : params.preferredRegime === 'Old'
      ? comparison.oldTaxableIncome
      : comparison.newTaxableIncome;

  return {
    entityType: params.entityType,
    act: params.act,
    breakdown,
    comparison,
    taxableIncome: selectedTaxableIncome,
    activeRegimeTax: baseSelectedTax,
    surchargeApplied: params.preferredRegime === 'Old' ? comparison.oldSurcharge || 0 : comparison.newSurcharge || 0,
    cessApplied: params.preferredRegime === 'Old' ? comparison.oldCess : comparison.newCess,
    matOrAmtTax,
    trustExemptApplied,
    trustTaxableShortfall,
    advanceTaxSchedule,
    recommendedItr,
    icaiComplianceNotes: notes,
  };
}
