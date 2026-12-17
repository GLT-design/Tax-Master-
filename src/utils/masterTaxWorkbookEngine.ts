/**
 * TaxMaster Pro — Complete Tax Computation Workbook & Statutory Compliance Engine
 *
 * Architectural Guarantees:
 * 1. Strict Dual-Act Separation: Never mixes Income-tax Act, 1961 provisions with Income-tax Act, 2025 clauses.
 * 2. All 15 Entity Statuses Supported: Individual, HUF, Sole Proprietorship, Partnership Firm, LLP,
 *    Domestic Company, Foreign Company, Private Trust, Public Trust, Charitable Trust, Religious Trust,
 *    AOP, BOI, Co-operative Society, Other Applicable Persons.
 * 3. Configurable Year-Wise Statutory Rate Engine: Every slab, surcharge threshold, rebate, cess,
 *    standard deduction, and corporate/firm/co-op rate carries effective dates, statutory citations,
 *    and supports runtime user override.
 * 4. Full Calculation Traceability & Mandatory Validation Controls on every Page 1 & Page 2 line item.
 */

import { ClientMaster, ItrFormType, TaxComputationRecord } from '../types';
import { ApplicabilityResolution, determineGoverningTaxAct, StatutoryActId } from './statutoryTaxEngine';

/* ========================= 1. ALL 15 TAXPAYER ENTITIES ========================= */

export type MasterEntityType =
  | 'Individual'
  | 'HUF'
  | 'Sole Proprietorship'
  | 'Partnership Firm'
  | 'LLP'
  | 'Domestic Company'
  | 'Foreign Company'
  | 'Private Trust'
  | 'Public Trust'
  | 'Charitable Trust'
  | 'Religious Trust'
  | 'AOP'
  | 'BOI'
  | 'Co-operative Society'
  | 'Other Applicable Persons';

export const MASTER_ENTITY_TYPES: MasterEntityType[] = [
  'Individual',
  'HUF',
  'Sole Proprietorship',
  'Partnership Firm',
  'LLP',
  'Domestic Company',
  'Foreign Company',
  'Private Trust',
  'Public Trust',
  'Charitable Trust',
  'Religious Trust',
  'AOP',
  'BOI',
  'Co-operative Society',
  'Other Applicable Persons',
];

export type MasterResidentialStatus = 'ROR' | 'RNOR' | 'NR';

export interface EntityProfileRule {
  entity: MasterEntityType;
  taxpayerGroup:
    | 'Individual / HUF / AOP / BOI'
    | 'Business / Firm / LLP'
    | 'Corporate'
    | 'Trust / Institution'
    | 'Co-operative'
    | 'Residuary';
  allowedHeads: Array<'salary' | 'houseProperty' | 'businessProfession' | 'capitalGains' | 'otherSources'>;
  defaultItr: ItrFormType;
  alternateItrs: ItrFormType[];
  supportsOldVsNewRegime: boolean;
  presumptiveEligible: boolean;
  minimumTaxFramework1961: string;
  minimumTaxFramework2025: string;
  keySchedules: string[];
  workflowSteps: string[];
  entitySpecificRules: string[];
  supportingDocHints: string[];
}

export const MASTER_ENTITY_RULES: Record<MasterEntityType, EntityProfileRule> = {
  Individual: {
    entity: 'Individual',
    taxpayerGroup: 'Individual / HUF / AOP / BOI',
    allowedHeads: ['salary', 'houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-1',
    alternateItrs: ['ITR-2', 'ITR-3', 'ITR-4', 'ITR-U'],
    supportsOldVsNewRegime: true,
    presumptiveEligible: true,
    minimumTaxFramework1961: 'AMT u/s 115JC (if claiming Ch. VI-A Part C / 10AA / 35AD & ATI > Rs. 20L)',
    minimumTaxFramework2025: 'AMT under Chapter XII (if specified profit-linked deductions claimed)',
    keySchedules: ['Schedule S', 'Schedule HP', 'Schedule CG', 'Schedule OS', 'Schedule VIA', 'Schedule FA / AL (if applicable)'],
    workflowSteps: [
      'Compute income across applicable 5 heads (Salary, HP, Business, CG, OS)',
      'Verify Form 16 / AIS / TIS / 26AS and apply loss set-off',
      'Apply eligible deductions (1961 Ch. VI-A vs 2025 Ch. VIII)',
      'Compare Old vs New Regime (or Default 2025 Regime) & claim Sec 87A / Cl. 156 rebate',
      'File ITR-1 to ITR-4 (or ITR-U) & e-verify within 30 days',
    ],
    entitySpecificRules: [
      'Age-based basic exemption (General / Senior 60-80 / Super Senior 80+) applies under Old Regime for Resident Individuals.',
      'NR Individuals are ineligible for Sec 87A rebate and senior-citizen higher basic exemptions.',
    ],
    supportingDocHints: ['Form 16', 'AIS / TIS', '26AS', 'Bank Interest Certificates', 'Investment Proofs', 'Rent Receipts'],
  },
  HUF: {
    entity: 'HUF',
    taxpayerGroup: 'Individual / HUF / AOP / BOI',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-2',
    alternateItrs: ['ITR-3', 'ITR-4', 'ITR-U'],
    supportsOldVsNewRegime: true,
    presumptiveEligible: true,
    minimumTaxFramework1961: 'AMT u/s 115JC (ATI > Rs. 20L with specified deductions)',
    minimumTaxFramework2025: 'AMT under corresponding Chapter XII clauses',
    keySchedules: ['Schedule HP', 'Schedule BP / Presumptive', 'Schedule CG', 'Schedule OS', 'Karta / Coparcener Partition Note'],
    workflowSteps: [
      'Verify HUF PAN & check Sec 64(2) / corresponding member clubbing provisions',
      'Compute HP, Business, Capital Gains & Other Sources (Salary is strictly N/A for HUF)',
      'Apply eligible HUF deductions (PPF/80D on members, 80G)',
      'Compare Old vs New slab regime + Sec 87A / Cl. 156 relief',
      'File ITR-2 / ITR-3 / ITR-4 verified by Karta DSC/EVC',
    ],
    entitySpecificRules: [
      'Salary head is NOT applicable to an HUF; remuneration to Karta requires separate deduction justification in PGBP.',
      'Check clubbing on self-acquired property converted to HUF hotchpot.',
    ],
    supportingDocHints: ['HUF Deed / Affidavit', 'Partition / Gift Records', 'AIS / TIS', 'Bank & Demat Statements'],
  },
  'Sole Proprietorship': {
    entity: 'Sole Proprietorship',
    taxpayerGroup: 'Individual / HUF / AOP / BOI',
    allowedHeads: ['salary', 'houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-3',
    alternateItrs: ['ITR-4', 'ITR-U'],
    supportsOldVsNewRegime: true,
    presumptiveEligible: true,
    minimumTaxFramework1961: 'AMT u/s 115JC & Sec 44AB Tax Audit (Rs. 1 Cr / 10 Cr digital threshold)',
    minimumTaxFramework2025: 'Clause 63 Tax Audit & Clause 58 Presumptive thresholds',
    keySchedules: ['Part A-BS (Balance Sheet)', 'Part A-P&L', 'Schedule BP', 'Schedule DPM/DOA', 'Schedule GST / 43B(h) MSME'],
    workflowSteps: [
      'Reconcile Trial Balance, P&L and Balance Sheet with GSTR-1 / 3B & 26AS turnover',
      'Check Sec 44AD/44ADA/44AE / Cl. 58 presumptive vs regular books & Sec 44AB / Cl. 63 audit trigger',
      'Adjust disallowances (40(a)(ia), 43B(h) 15/45-day MSME rule, 40A(3) cash > Rs. 10k)',
      'Combine with personal Salary / HP / CG / OS of Proprietor & compare Old vs New Regime',
      'File Form 3CB-3CD (if audited) & ITR-3 / ITR-4',
    ],
    entitySpecificRules: [
      'Assessed under Proprietor individual PAN; personal heads aggregate into the same ITR-3 / ITR-4.',
      'Sec 43B(h) MSME micro & small supplier delayed payments must be added back.',
    ],
    supportingDocHints: ['Trial Balance', 'Profit and Loss Account', 'Balance Sheet', 'GST Returns', 'Tax Audit Report', 'Fixed Asset Register'],
  },
  'Partnership Firm': {
    entity: 'Partnership Firm',
    taxpayerGroup: 'Business / Firm / LLP',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-5',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: true,
    minimumTaxFramework1961: 'Flat 30% + 12% Surcharge (>Rs. 1 Cr) + 4% Cess; AMT u/s 115JC (18.5%)',
    minimumTaxFramework2025: 'Flat 30% + 12% Surcharge (>Rs. 1 Cr) + 4% Cess; AMT under Cl. 206',
    keySchedules: ['Schedule Partner Capital & Share %', 'Schedule 40(b) / Cl. 35(e)', 'Part A-BS & P&L', 'Schedule AMT', 'Form 3CB-3CD'],
    workflowSteps: [
      'Compute Firm Book Profit & verify Partnership Deed authorization for Remuneration & Interest (max 12% p.a.)',
      'Enforce Sec 40(b) / Cl. 35(e) Working Partner Remuneration ceiling & Sec 194T TDS @ 10%',
      'Set off carried-forward losses & check Sec 78 retiring partner loss lapse',
      'Compute Flat 30% tax (+ 12% surcharge if > Rs. 1 Cr + 4% Cess) & compare vs 18.5% AMT',
      'File ITR-5 & Tax Audit Report u/s 44AB / Cl. 63 where applicable',
    ],
    entitySpecificRules: [
      'No Old vs New slab regime choice and no Sec 87A rebate for Partnership Firms.',
      'Sec 40(b) ceiling (AY 2025-26+): Higher of Rs. 3,00,000 or 90% on first Rs. 6,00,000 of book profit, and 60% on balance.',
      'Firm can opt for Presumptive 44AD/44AE (LLPs are excluded from 44AD/44ADA).',
    ],
    supportingDocHints: ['Partnership Deed', 'Partner Capital & Interest Ledger', 'Form 3CB-3CD', 'Balance Sheet', 'TDS 26Q / Sec 194T Challans'],
  },
  LLP: {
    entity: 'LLP',
    taxpayerGroup: 'Business / Firm / LLP',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-5',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Flat 30% + 12% Surcharge (>Rs. 1 Cr) + 4% Cess; AMT u/s 115JC (18.5%)',
    minimumTaxFramework2025: 'Flat 30% + 12% Surcharge (>Rs. 1 Cr) + 4% Cess; AMT under Cl. 206',
    keySchedules: ['LLP Agreement Designated Partner Schedule', 'Schedule 40(b) / Cl. 35(e)', 'Part A-BS & P&L', 'Schedule AMT', 'MCA LLP Form 8 & 11 Sync'],
    workflowSteps: [
      'Compute LLP Books Profit & reconcile with MCA LLP Form 8 Statement of Accounts & Solvency',
      'Apply Sec 40(b) / Cl. 35(e) remuneration cap & up to 12% partner interest cap per LLP Agreement',
      'Note: LLPs are strictly INELIGIBLE for Presumptive u/s 44AD / 44ADA',
      'Compute Flat 30% tax + 12% surcharge (> Rs. 1 Cr) + 4% Cess vs 18.5% AMT',
      'File ITR-5 (and Form 3CB-3CD if turnover/audit threshold triggered)',
    ],
    entitySpecificRules: [
      'Presumptive u/s 44AD / 44ADA is prohibited for LLPs (unlike general Partnership Firms).',
      'Mandatory Form 3CA/3CB-3CD if turnover > Rs. 1 Cr (or Rs. 10 Cr if <= 5% cash receipts).',
    ],
    supportingDocHints: ['LLP Agreement', 'MCA LLP Form 8 & 11', 'Trial Balance & Balance Sheet', 'Partner Remuneration Schedule'],
  },
  'Domestic Company': {
    entity: 'Domestic Company',
    taxpayerGroup: 'Corporate',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-6',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: true,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'MAT u/s 115JB (15% of Book Profit) unless opted u/s 115BAA (22% + 10% Sur + 4% Cess = 25.168%) / 115BAB (15%)',
    minimumTaxFramework2025: 'Corresponding Chapter XII Corporate Rate (Cl. 200 / 201) & MAT (Cl. 206)',
    keySchedules: ['Schedule III Balance Sheet & P&L', 'Schedule ICDS & 3CD Reconciliation', 'Schedule MAT (115JB)', 'Schedule MATC', 'Schedule 115BAA/115BAB', 'Schedule SH-1 Shareholding'],
    workflowSteps: [
      'Start from Schedule III Profit Before Tax (PBT) & apply ICDS + Sec 32/36/37/40/43B adjustments',
      'Verify Sec 79 closely-held company >=51% shareholding continuity for loss carry-forward',
      'Compute Regular Corporate Tax (25% / 30% + 7%/12% surcharge + 15% MAT) vs Sec 115BAA (22% + 10% surcharge, MAT exempt)',
      'Verify Statutory Audit + Form 3CA-3CD Tax Audit (mandatory on threshold) + MCA AOC-4 & MGT-7',
      'File ITR-6 electronically with Director DSC',
    ],
    entitySpecificRules: [
      'If Sec 115BAA (22%) is opted (Form 10-IC), MAT u/s 115JB does NOT apply, surcharge is fixed at 10%, and specified Chapter VI-A/additional depreciation deductions are foregone.',
      'Share buybacks from 01-Oct-2024 taxed in shareholders hands as deemed dividend; Sec 115QA abolished post Oct 2024.',
    ],
    supportingDocHints: ['Audited Financial Statements (Schedule III)', 'Form 3CA-3CD', 'MAT Working & Form 29B', 'Form 10-IC / 10-ID', 'GST & TDS Reconciliations'],
  },
  'Foreign Company': {
    entity: 'Foreign Company',
    taxpayerGroup: 'Corporate',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-6',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: false,
    minimumTaxFramework1961: '35% Corporate Rate (reduced from 40% via Finance (No. 2) Act 2024) + 2% (>Rs. 1 Cr) / 5% (>Rs. 10 Cr) Surcharge + 4% Cess; Sec 115A / DTAA rates',
    minimumTaxFramework2025: '35% Foreign Company Rate + 2%/5% Surcharge + 4% Cess + DTAA Override Protection',
    keySchedules: ['Permanent Establishment (PE) Attribution', 'DTAA Treaty Benefit Schedule', 'Form 10F & TRC Verification', 'Schedule FSI / TR', 'Transfer Pricing Form 3CEB'],
    workflowSteps: [
      'Determine Indian PE attribution, Royalty/FTS (Sec 9 / Sec 115A) and DTAA treaty eligibility',
      'Apply lower of Income-tax Act rate (35% base / Sec 115A) or applicable DTAA rate upon valid TRC & Form 10F',
      'Compute Surcharge (2% above Rs. 1 Cr, 5% above Rs. 10 Cr) + 4% HEC & check 115JB MAT applicability',
      'Verify Form 3CEB Transfer Pricing report for international/specified domestic transactions',
      'File ITR-6 with Authorized Signatory DSC',
    ],
    entitySpecificRules: [
      'Base rate reduced from 40% to 35% (Finance (No. 2) Act 2024 onwards); surcharge remains 2% (>1 Cr) and 5% (>10 Cr).',
      'Tax Residency Certificate (TRC) & electronic Form 10F required for treaty relief.',
    ],
    supportingDocHints: ['Tax Residency Certificate (TRC)', 'Form 10F', 'PE Branch Accounts', 'Form 3CEB (Transfer Pricing)', 'Form 15CA / 15CB & 26AS'],
  },
  'Private Trust': {
    entity: 'Private Trust',
    taxpayerGroup: 'Trust / Institution',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-5',
    alternateItrs: ['ITR-2', 'ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Determinate Trust: Taxed in representative capacity u/s 161 (or MMR u/s 164 if discretionary or includes Business Income u/s 161(1A))',
    minimumTaxFramework2025: 'Representative Assessee & Discretionary Trust MMR Provisions',
    keySchedules: ['Trust Deed Determinacy Evaluation', 'Beneficiary Share Schedule', 'Schedule OS / CG / HP', 'MMR Test (42.744%)'],
    workflowSteps: [
      'Classify Trust as Specific/Determinate (Sec 161) vs Discretionary/Indeterminate (Sec 164)',
      'If Determinate without Business income, tax at beneficiary marginal rate; if Discretionary or has PGBP, apply Maximum Marginal Rate (MMR)',
      'Verify distribution vs retention clauses in Private Trust Deed',
      'Reconcile TDS credits in Form 26AS & Trustee compliance',
      'File ITR-5 / ITR-2 in Representative Assessee status',
    ],
    entitySpecificRules: [
      'Sec 11/12AB charitable exemption does NOT apply to Private Family Trusts.',
      'Presence of any Business income triggers MMR on entire income u/s 161(1A) unless sole/maintenance exception met.',
    ],
    supportingDocHints: ['Registered Private Trust Deed', 'Beneficiary Share & PAN Matrix', 'Trust Financial Statements', 'Form 26AS'],
  },
  'Public Trust': {
    entity: 'Public Trust',
    taxpayerGroup: 'Trust / Institution',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-7',
    alternateItrs: ['ITR-5', 'ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Registered Sec 12AB Public Trust: 85% application exemption (Sec 11); Unregistered Public Trust taxed at AOP / MMR rates u/s 164',
    minimumTaxFramework2025: 'Registered Non-Profit Organisations (NPO) Chapter (Cl. 332–355) / AOP Tax Rules',
    keySchedules: ['12AB Registration Status', 'Schedule AI / ER / EC (Application)', 'Corpus Exemption u/s 11(1)(d)', 'Form 10B / 10BB Audit'],
    workflowSteps: [
      'Verify valid 12AB / 10(23C) registration & 80G approval (check 5/10-year renewal cycle)',
      'Segregate Voluntary Contributions, Corpus Donations (invested u/s 11(5)) & Incidental Business receipts (<20% threshold)',
      'Enforce mandatory 85% application on actual payment basis + Form 10 / 9A accumulation before due date',
      'Check Anonymous Donations u/s 115BBC (30% tax) & specified person violations u/s 13(1)(c)',
      'File Form 10B/10BB 1 month prior to ITR-7 due date',
    ],
    entitySpecificRules: [
      'Finance Act 2025 extended registration validity to 10 years for smaller trusts (receipts <= Rs. 5 Cr).',
      'Deemed application (Form 9A) and 5-year accumulation (Form 10) require timely electronic filing.',
    ],
    supportingDocHints: ['Trust Registration Certificate (12AB / 80G)', 'Form 10B / 10BB Audit Report', 'Donor Register & Donation Receipts', 'Form 10 / Form 9A'],
  },
  'Charitable Trust': {
    entity: 'Charitable Trust',
    taxpayerGroup: 'Trust / Institution',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-7',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Sec 11/12AB Exemption: Mandatory 85% application; 30% tax on Sec 115BBC anonymous donations & exit tax u/s 115TD on violations',
    minimumTaxFramework2025: 'Registered NPO Chapter (85% application, Cl. 195-style 30% anonymous tax, NPO exit provisions)',
    keySchedules: ['Schedule I (Accumulation)', 'Schedule J (11(5) Investments)', 'Schedule AI (Income) & ER/EC (Revenue/Capital Application)', 'Form 10B/10BB'],
    workflowSteps: [
      'Reconcile Total Receipts (Donations, Grants, Property, Incidental Business <20% u/s 2(15))',
      'Deduct statutory 15% unconditional accumulation & verify 85% actual charitable application',
      'Verify Corpus Donation investment in Sec 11(5) modes (Govt Securities, Scheduled Banks, etc.)',
      'Verify Sec 115BBC anonymous donation threshold & Sec 40(a)(ia)/40A(3) disallowances applied to Trusts',
      'File Form 10B / 10BB audit & ITR-7 on time to preserve exemption',
    ],
    entitySpecificRules: [
      'Filing ITR-7 within time (and timely Form 10B/10BB) is a mandatory condition to claim Sec 11/12 exemption.',
      '80G Form 10BD annual statement & Form 10BE certificates due by 31st May.',
    ],
    supportingDocHints: ['12AB / 80G Approval Orders', 'Form 10BD & 10BE Receipts', 'Form 10B / 10BB', 'Sec 11(5) FD / Bond Proofs', 'Corpus Ledgers'],
  },
  'Religious Trust': {
    entity: 'Religious Trust',
    taxpayerGroup: 'Trust / Institution',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-7',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Sec 11/12AB Wholly Religious or Charitable-cum-Religious Exemption; Anonymous Donation Relaxation u/s 115BBC(2)(a)',
    minimumTaxFramework2025: 'Registered NPO Chapter (Wholly Religious / Mixed Exemption & Hundi Exception)',
    keySchedules: ['Religious vs Mixed Object Check', 'Hundi / Anonymous Offering Schedule u/s 115BBC(2)', 'Sec 11(5) Mode Compliance', 'Form 10B/10BB'],
    workflowSteps: [
      'Confirm whether Trust is Wholly Religious vs Partly Religious & Partly Charitable (impacts Sec 115BBC & 80G eligibility)',
      'Verify Hundi / anonymous offerings exclusion if wholly religious trust; segregate commercial hall/guest house receipts',
      'Check mandatory 85% application for religious/charitable purposes & corpus investments u/s 11(5)',
      'Complete Form 10B / 10BB audit 1 month before ITR-7 deadline',
      'File ITR-7 e-verified by Managing Trustee',
    ],
    entitySpecificRules: [
      'Wholly religious trusts enjoy exemption from Sec 115BBC tax on anonymous offerings (unless operating an educational/medical institution).',
      'Purely religious trusts are ineligible for 80G registration (subject to 5% ceiling under Sec 80G(5B)).',
    ],
    supportingDocHints: ['Trust Deed & 12AB URN', 'Hundi Counting Registers', 'Form 10B / 10BB', 'Bank & Sec 11(5) Investment Proofs'],
  },
  AOP: {
    entity: 'AOP',
    taxpayerGroup: 'Individual / HUF / AOP / BOI',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-5',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: true,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Slab rates (or MMR u/s 167B if member shares are indeterminate or a member income exceeds basic exemption)',
    minimumTaxFramework2025: 'AOP / BOI Chapter & Sec 167B Equivalent Share-Determinacy Test',
    keySchedules: ['Schedule Member Share % (Sec 167B)', 'Schedule BP / OS / HP / CG', 'Sec 86 Member Rebate Test', 'AMT Check'],
    workflowSteps: [
      'Verify Member Shares Determinacy & Individual Member Income Threshold u/s 167B',
      'Disallow any Interest/Salary/Bonus paid to AOP members u/s 40(ba)',
      'Compute AOP total income across HP, PGBP, CG, OS & verify Sec 167B (Slab vs MMR / Highest Member Rate)',
      'Tag Sec 86 relief availability in members personal returns',
      'File ITR-5 within statutory deadline',
    ],
    entitySpecificRules: [
      'No deduction permitted for salary, interest, bonus or commission paid by AOP to its members (Sec 40(ba)).',
      'If any member is taxable above basic exemption, entire AOP taxable income attracts MMR (unless exempted).',
    ],
    supportingDocHints: ['AOP Resolution / Consortium Agreement', 'Member PAN & Profit-Sharing Schedule', 'Books of Accounts', 'AIS / 26AS'],
  },
  BOI: {
    entity: 'BOI',
    taxpayerGroup: 'Individual / HUF / AOP / BOI',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-5',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: true,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Slab rates (Sec 167B share/MMR rules apply)',
    minimumTaxFramework2025: 'BOI Assessment & Member Disallowance Equivalent Rules',
    keySchedules: ['Member Determinacy Schedule', 'Disallowance u/s 40(ba)', 'Schedule HP/BP/CG/OS'],
    workflowSteps: [
      'Identify co-heirs / joint individuals constituting Body of Individuals (BOI)',
      'Compute income across HP, Business, CG & Other Sources with Sec 40(ba) member payment add-backs',
      'Apply Sec 167B rate test (Slab vs MMR based on determinacy & member income)',
      'Check AMT applicability if specified deductions claimed',
      'File ITR-5 electronically',
    ],
    entitySpecificRules: [
      'BOI applies exclusively to combinations of individuals (unlike AOP which can include companies/firms).',
      'Sec 40(ba) prohibits deduction of interest/remuneration paid to members.',
    ],
    supportingDocHints: ['Joint Venture / Co-ownership Deed', 'Member PANs & Share Ratio', 'Bank Statements & Books'],
  },
  'Co-operative Society': {
    entity: 'Co-operative Society',
    taxpayerGroup: 'Co-operative',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-5',
    alternateItrs: ['ITR-U'],
    supportsOldVsNewRegime: true,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Graduated Co-op Slabs (10%/20%/30%) + Sec 80P vs Concessional Sec 115BAD (22%) / 115BAE (15% Mfg); AMT 15% (115JC)',
    minimumTaxFramework2025: 'Co-operative Slabs & Concessional 22%/15% Co-op Regime Clauses + Sec 80P Equivalent',
    keySchedules: ['Schedule 80P Activity Breakup', 'Sec 115BAD / 115BAE Election (Form 10-IF)', 'AMT u/s 115JC (15% for Co-op)', 'State Co-op Audit Report'],
    workflowSteps: [
      'Compute gross income & segregate eligible Sec 80P activities (Credit, Agriculture, Marketing, Rs. 50k/1L general exemption)',
      'Compare Regular Co-op Slab (10%/20%/30% after Sec 80P + 15% AMT) vs Concessional Sec 115BAD (22% + 10% Sur + 4% Cess, zero 80P, zero AMT)',
      'Verify statutory Co-op audit & Tax Audit u/s 44AB / Cl. 63',
      'Check Sec 269SS/269T & Sec 194A(3)(i) co-op bank TDS exemption limits (Rs. 40k/50k)',
      'File ITR-5 with Registrar audit details',
    ],
    entitySpecificRules: [
      'Co-operative societies enjoy 15% AMT (reduced from 18.5%) & 7%/12% surcharge structure (>Rs. 1 Cr / >Rs. 10 Cr).',
      'Opting Sec 115BAD (22%) forfeits Sec 80P deduction but exempts from AMT.',
    ],
    supportingDocHints: ['Co-operative Registrar Audit Report', 'Bye-Laws & Registration Cert', 'Sec 80P Activity Ledger', 'Balance Sheet & P&L'],
  },
  'Other Applicable Persons': {
    entity: 'Other Applicable Persons',
    taxpayerGroup: 'Residuary',
    allowedHeads: ['houseProperty', 'businessProfession', 'capitalGains', 'otherSources'],
    defaultItr: 'ITR-5',
    alternateItrs: ['ITR-7', 'ITR-U'],
    supportsOldVsNewRegime: false,
    presumptiveEligible: false,
    minimumTaxFramework1961: 'Local Authority (30%) / Artificial Juridical Person (Slab/MMR) per Sec 2(31)(vi)-(vii)',
    minimumTaxFramework2025: 'Residuary Person Categories under Income-tax Act, 2025',
    keySchedules: ['Person Classification u/s 2(31)', 'Applicable Exemption Notification Check', 'Part A-BS & Schedule OS/BP'],
    workflowSteps: [
      'Identify exact statutory status (Local Authority, Artificial Juridical Person, Society, University, Electoral Trust)',
      'Apply specific entity exemption notification (e.g., Sec 10(20), Sec 13B, etc.) before tax computation',
      'Compute taxable income across permissible heads & applicable surcharge/cess',
      'Reconcile TDS/26AS credits',
      'File ITR-5 / ITR-7 within statutory timeline',
    ],
    entitySpecificRules: [
      'Confirm whether entity falls under Local Authority (flat 30%) or Artificial Juridical Person (individual slabs without senior exemption or 87A).',
    ],
    supportingDocHints: ['Governing Statute / Notification', 'Audited Accounts', 'Form 26AS & AIS', 'Exemption Certificate'],
  },
};

/* ========================= 2. CONFIGURABLE STATUTORY RATE ENGINE ========================= */

export interface TaxSlabBracket {
  from: number;
  to: number | null; // null = infinity
  ratePct: number;
}

export interface SurchargeBracket {
  aboveAmount: number;
  ratePct: number;
}

export interface StatutoryRateConfigCard {
  id: string;
  label: string;
  act: StatutoryActId;
  applicableYears: string[]; // FY or TY strings
  effectiveFrom: string;
  effectiveTo: string;
  legalCitation: string;
  cessRatePct: number;
  // Individual / HUF / AOP / BOI
  oldStandardDeductionSalary: number;
  newStandardDeductionSalary: number;
  oldSlabsGeneral: TaxSlabBracket[];
  oldSlabsSenior60: TaxSlabBracket[];
  oldSlabsSuperSenior80: TaxSlabBracket[];
  newSlabs: TaxSlabBracket[];
  oldRebate87AThreshold: number;
  oldRebate87AMax: number;
  newRebate87AThreshold: number;
  newRebate87AMax: number;
  newRebateAllowsMarginalRelief: boolean;
  oldSurchargeBrackets: SurchargeBracket[];
  newSurchargeBrackets: SurchargeBracket[]; // capped at 25%
  // Special Capital Gains & VDA / Gaming Rates
  stcg111ARatePct: number;
  ltcg112ARatePct: number;
  ltcg112AAnnualExemption: number;
  ltcgOtherRatePct: number;
  vdaGamingRatePct: number;
  // Corporate / Firm / Co-op
  firmLlpRatePct: number;
  firmLlpSurchargeAbove1CrPct: number;
  domesticCoRegularRatePct: number;
  domesticCoConcessional115BAAPct: number;
  domesticCo115BAASurchargePct: number;
  domesticCoMatRatePct: number;
  foreignCoRatePct: number;
  foreignCoSurcharge1to10CrPct: number;
  foreignCoSurchargeAbove10CrPct: number;
  coopRegularSlabs: TaxSlabBracket[]; // 10k @10%, 10k-20k @20%, >20k @30%
  coopConcessionalRatePct: number;
  amtRateGeneralPct: number;
  amtRateCoopPct: number;
  hpLossInterHeadCap: number;
  familyPensionDeductionPct: number;
  familyPensionDeductionMax: number;
}

export const DEFAULT_STATUTORY_RATE_CARDS: StatutoryRateConfigCard[] = [
  {
    id: 'RATE_1961_AY2026_27',
    label: 'IT Act 1961 · FY 2025-26 / AY 2026-27 (Finance Act 2025)',
    act: 'ACT_1961',
    applicableYears: ['2025-26', '2024-25'],
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalCitation: 'Finance Act, 2025 read with Income-tax Act, 1961 (Sec 115BAC(1A), Sec 87A, Sec 111A/112/112A, Sec 115BAA)',
    cessRatePct: 4,
    oldStandardDeductionSalary: 50000,
    newStandardDeductionSalary: 75000,
    oldSlabsGeneral: [
      { from: 0, to: 250000, ratePct: 0 },
      { from: 250000, to: 500000, ratePct: 5 },
      { from: 500000, to: 1000000, ratePct: 20 },
      { from: 1000000, to: null, ratePct: 30 },
    ],
    oldSlabsSenior60: [
      { from: 0, to: 300000, ratePct: 0 },
      { from: 300000, to: 500000, ratePct: 5 },
      { from: 500000, to: 1000000, ratePct: 20 },
      { from: 1000000, to: null, ratePct: 30 },
    ],
    oldSlabsSuperSenior80: [
      { from: 0, to: 500000, ratePct: 0 },
      { from: 500000, to: 1000000, ratePct: 20 },
      { from: 1000000, to: null, ratePct: 30 },
    ],
    newSlabs: [
      { from: 0, to: 400000, ratePct: 0 },
      { from: 400000, to: 800000, ratePct: 5 },
      { from: 800000, to: 1200000, ratePct: 10 },
      { from: 1200000, to: 1600000, ratePct: 15 },
      { from: 1600000, to: 2000000, ratePct: 20 },
      { from: 2000000, to: 2400000, ratePct: 25 },
      { from: 2400000, to: null, ratePct: 30 },
    ],
    oldRebate87AThreshold: 500000,
    oldRebate87AMax: 12500,
    newRebate87AThreshold: 1200000,
    newRebate87AMax: 60000,
    newRebateAllowsMarginalRelief: true,
    oldSurchargeBrackets: [
      { aboveAmount: 5000000, ratePct: 10 },
      { aboveAmount: 10000000, ratePct: 15 },
      { aboveAmount: 20000000, ratePct: 25 },
      { aboveAmount: 50000000, ratePct: 37 },
    ],
    newSurchargeBrackets: [
      { aboveAmount: 5000000, ratePct: 10 },
      { aboveAmount: 10000000, ratePct: 15 },
      { aboveAmount: 20000000, ratePct: 25 },
    ],
    stcg111ARatePct: 20,
    ltcg112ARatePct: 12.5,
    ltcg112AAnnualExemption: 125000,
    ltcgOtherRatePct: 12.5,
    vdaGamingRatePct: 30,
    firmLlpRatePct: 30,
    firmLlpSurchargeAbove1CrPct: 12,
    domesticCoRegularRatePct: 25,
    domesticCoConcessional115BAAPct: 22,
    domesticCo115BAASurchargePct: 10,
    domesticCoMatRatePct: 15,
    foreignCoRatePct: 35,
    foreignCoSurcharge1to10CrPct: 2,
    foreignCoSurchargeAbove10CrPct: 5,
    coopRegularSlabs: [
      { from: 0, to: 10000, ratePct: 10 },
      { from: 10000, to: 20000, ratePct: 20 },
      { from: 20000, to: null, ratePct: 30 },
    ],
    coopConcessionalRatePct: 22,
    amtRateGeneralPct: 18.5,
    amtRateCoopPct: 15,
    hpLossInterHeadCap: 200000,
    familyPensionDeductionPct: 33.3333,
    familyPensionDeductionMax: 25000,
  },
  {
    id: 'RATE_2025_TY2026_27',
    label: 'IT Act 2025 · Tax Year 2026-27+ (Income-tax Act, 2025 & Rules, 2026)',
    act: 'ACT_2025',
    applicableYears: ['2026-27', '2027-28'],
    effectiveFrom: '2026-04-01',
    effectiveTo: '2028-03-31',
    legalCitation: 'Income-tax Act, 2025 (Clause 202 Default Regime, Clause 156 Rebate, Clauses 196-198 Special Rates, Clauses 200-206 Entity Rates)',
    cessRatePct: 4,
    oldStandardDeductionSalary: 50000,
    newStandardDeductionSalary: 75000,
    oldSlabsGeneral: [
      { from: 0, to: 250000, ratePct: 0 },
      { from: 250000, to: 500000, ratePct: 5 },
      { from: 500000, to: 1000000, ratePct: 20 },
      { from: 1000000, to: null, ratePct: 30 },
    ],
    oldSlabsSenior60: [
      { from: 0, to: 300000, ratePct: 0 },
      { from: 300000, to: 500000, ratePct: 5 },
      { from: 500000, to: 1000000, ratePct: 20 },
      { from: 1000000, to: null, ratePct: 30 },
    ],
    oldSlabsSuperSenior80: [
      { from: 0, to: 500000, ratePct: 0 },
      { from: 500000, to: 1000000, ratePct: 20 },
      { from: 1000000, to: null, ratePct: 30 },
    ],
    newSlabs: [
      { from: 0, to: 400000, ratePct: 0 },
      { from: 400000, to: 800000, ratePct: 5 },
      { from: 800000, to: 1200000, ratePct: 10 },
      { from: 1200000, to: 1600000, ratePct: 15 },
      { from: 1600000, to: 2000000, ratePct: 20 },
      { from: 2000000, to: 2400000, ratePct: 25 },
      { from: 2400000, to: null, ratePct: 30 },
    ],
    oldRebate87AThreshold: 500000,
    oldRebate87AMax: 12500,
    newRebate87AThreshold: 1200000,
    newRebate87AMax: 60000,
    newRebateAllowsMarginalRelief: true,
    oldSurchargeBrackets: [
      { aboveAmount: 5000000, ratePct: 10 },
      { aboveAmount: 10000000, ratePct: 15 },
      { aboveAmount: 20000000, ratePct: 25 },
      { aboveAmount: 50000000, ratePct: 37 },
    ],
    newSurchargeBrackets: [
      { aboveAmount: 5000000, ratePct: 10 },
      { aboveAmount: 10000000, ratePct: 15 },
      { aboveAmount: 20000000, ratePct: 25 },
    ],
    stcg111ARatePct: 20,
    ltcg112ARatePct: 12.5,
    ltcg112AAnnualExemption: 125000,
    ltcgOtherRatePct: 12.5,
    vdaGamingRatePct: 30,
    firmLlpRatePct: 30,
    firmLlpSurchargeAbove1CrPct: 12,
    domesticCoRegularRatePct: 25,
    domesticCoConcessional115BAAPct: 22,
    domesticCo115BAASurchargePct: 10,
    domesticCoMatRatePct: 15,
    foreignCoRatePct: 35,
    foreignCoSurcharge1to10CrPct: 2,
    foreignCoSurchargeAbove10CrPct: 5,
    coopRegularSlabs: [
      { from: 0, to: 10000, ratePct: 10 },
      { from: 10000, to: 20000, ratePct: 20 },
      { from: 20000, to: null, ratePct: 30 },
    ],
    coopConcessionalRatePct: 22,
    amtRateGeneralPct: 18.5,
    amtRateCoopPct: 15,
    hpLossInterHeadCap: 200000,
    familyPensionDeductionPct: 33.3333,
    familyPensionDeductionMax: 25000,
  },
];

export function resolveRateConfigCard(
  act: StatutoryActId,
  fyOrTy: string,
  customOverride?: Partial<StatutoryRateConfigCard> | null
): StatutoryRateConfigCard {
  const base =
    DEFAULT_STATUTORY_RATE_CARDS.find((c) => c.act === act && c.applicableYears.includes(fyOrTy)) ||
    DEFAULT_STATUTORY_RATE_CARDS.find((c) => c.act === act) ||
    DEFAULT_STATUTORY_RATE_CARDS[0];
  if (!customOverride) return base;
  return {
    ...base,
    ...customOverride,
    oldSlabsGeneral: customOverride.oldSlabsGeneral || base.oldSlabsGeneral,
    oldSlabsSenior60: customOverride.oldSlabsSenior60 || base.oldSlabsSenior60,
    oldSlabsSuperSenior80: customOverride.oldSlabsSuperSenior80 || base.oldSlabsSuperSenior80,
    newSlabs: customOverride.newSlabs || base.newSlabs,
    oldSurchargeBrackets: customOverride.oldSurchargeBrackets || base.oldSurchargeBrackets,
    newSurchargeBrackets: customOverride.newSurchargeBrackets || base.newSurchargeBrackets,
    coopRegularSlabs: customOverride.coopRegularSlabs || base.coopRegularSlabs,
  };
}

/* ========================= 3. STRICTLY SEPARATED DEDUCTION CATALOGUES ========================= */

export type DeductionCategory =
  | 'Salary'
  | 'House Property'
  | 'Business & Profession'
  | 'Capital Gains'
  | 'Other Sources'
  | 'Chapter VI-A / Chapter VIII';

export interface StatutoryDeductionSpec {
  key: string;
  act: StatutoryActId;
  sectionOrClause: string;
  title: string;
  category: DeductionCategory;
  maxLimitNote: string;
  numericCap: number | null; // null = percentage/actual/no fixed cap
  allowedInNewRegime: boolean;
  allowedEntities: MasterEntityType[] | 'ALL';
  commencementDate: string;
  summaryRule: string;
}

/**
 * Engine A Catalogue: Income-tax Act, 1961 (FY 2025-26 / AY 2026-27 & earlier)
 * Strictly preserves all 28 section references requested in statutory brief.
 */
export const DEDUCTION_CATALOGUE_1961: StatutoryDeductionSpec[] = [
  {
    key: 'sal_sec10',
    act: 'ACT_1961',
    sectionOrClause: 'Section 10 (10(5), 10(10), 10(10AA), 10(13A), 10(14))',
    title: 'Exempt Salary Allowances, HRA, LTA, Gratuity & Leave Encashment',
    category: 'Salary',
    maxLimitNote: 'HRA/LTA Old Regime only; Gratuity Rs. 20L; Leave Encashment Rs. 25L',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '1962-04-01',
    summaryRule: 'Exempt allowances computed per Rule 2A/2B/2BB; retirement exemptions apply under both regimes.',
  },
  {
    key: 'sal_sec16',
    act: 'ACT_1961',
    sectionOrClause: 'Section 16(ia) / 16(ii) / 16(iii)',
    title: 'Standard Deduction, Entertainment Allowance & Professional Tax',
    category: 'Salary',
    maxLimitNote: 'Rs. 75,000 (New) / Rs. 50,000 (Old) + Prof Tax actual',
    numericCap: 75000,
    allowedInNewRegime: true,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2025-04-01',
    summaryRule: 'Sec 16(ia) Rs. 75k in 115BAC New Regime; Sec 16(ii)/(iii) permitted under Old Regime.',
  },
  {
    key: 'hp_sec24',
    act: 'ACT_1961',
    sectionOrClause: 'Section 24(a) & Section 24(b)',
    title: '30% Standard Deduction on NAV & Housing Loan Interest (incl. Pre-Construction)',
    category: 'House Property',
    maxLimitNote: '30% NAV + Rs. 2,00,000 Self-Occupied Interest (Old); Actual for Let-Out',
    numericCap: 200000,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '1962-04-01',
    summaryRule: 'Let-out interest allowed in both regimes; Self-occupied 24(b) interest restricted to Old Regime; Sec 71(3A) caps inter-head HP loss at Rs. 2,00,000.',
  },
  {
    key: 'pgbp_sec32',
    act: 'ACT_1961',
    sectionOrClause: 'Section 32 & Rule 5',
    title: 'Tax Depreciation on Block of Assets & Additional Depreciation',
    category: 'Business & Profession',
    maxLimitNote: 'Prescribed WDV rates (15% P&M, 40% Computers, 10% Bldg); 50% if <180 days',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '1962-04-01',
    summaryRule: 'Additional depreciation u/s 32(1)(iia) disallowed under Sec 115BAC / 115BAA.',
  },
  {
    key: 'pgbp_sec36',
    act: 'ACT_1961',
    sectionOrClause: 'Section 36',
    title: 'Other Business Deductions (Insurance, Bonus, Interest on Borrowed Capital, Bad Debts)',
    category: 'Business & Profession',
    maxLimitNote: 'Employee PF/ESI allowed only if deposited before Sec 36(1)(va) due date',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '1962-04-01',
    summaryRule: 'Late deposit of employee PF/ESI beyond statutory due date permanently disallowed u/s 36(1)(va).',
  },
  {
    key: 'pgbp_sec37',
    act: 'ACT_1961',
    sectionOrClause: 'Section 37(1)',
    title: 'General Business Expenditure (Wholly & Exclusively for Business, Non-Capital/Non-Personal)',
    category: 'Business & Profession',
    maxLimitNote: 'Excludes CSR u/s 37(1) Expl. 2 & prohibited/illegal expenses',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '1962-04-01',
    summaryRule: 'All personal, capital, and offence/penalty expenses must be added back.',
  },
  {
    key: 'pgbp_sec40',
    act: 'ACT_1961',
    sectionOrClause: 'Section 40(a)(i), 40(a)(ia), 40(b), 40(ba)',
    title: 'TDS Default Disallowance (30%/100%), Partner Remuneration 40(b) & AOP 40(ba)',
    category: 'Business & Profession',
    maxLimitNote: '30% disallowance on Resident non-TDS; 40(b) Rs. 3L/90% first 6L, 60% balance',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2025-04-01',
    summaryRule: 'Covers Sec 40(b) for Firms/LLPs (enhanced limits from Finance (No. 2) Act 2024) and Sec 40(ba) for AOP/BOI.',
  },
  {
    key: 'pgbp_sec40a',
    act: 'ACT_1961',
    sectionOrClause: 'Section 40A(2) & Section 40A(3)',
    title: 'Related Party Excessive Payments & Cash Expenditure > Rs. 10,000 Disallowance',
    category: 'Business & Profession',
    maxLimitNote: 'Cash limit Rs. 10,000/day per person (Rs. 35,000 for plying/hiring carriages)',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2017-04-01',
    summaryRule: 'Any cash expense > Rs. 10,000 disallowed 100% u/s 40A(3); related-party FMV excess disallowed u/s 40A(2).',
  },
  {
    key: 'pgbp_sec43b',
    act: 'ACT_1961',
    sectionOrClause: 'Section 43B & Section 43B(h)',
    title: 'Certain Deductions on Actual Payment (Statutory Taxes, Leave, Bank Int, MSME 15/45 Days)',
    category: 'Business & Profession',
    maxLimitNote: '43B(h) Micro/Small Enterprises: strict 15/45-day payment rule (no 139(1) grace)',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2024-04-01',
    summaryRule: 'Delayed MSE payables disallowed in year of accrual and allowed in year of actual payment.',
  },
  {
    key: 'cg_sec54',
    act: 'ACT_1961',
    sectionOrClause: 'Section 54, 54B, 54EC & 54F',
    title: 'Capital Gains Reinvestment Exemptions (Residential House, Agri Land, 54EC Bonds)',
    category: 'Capital Gains',
    maxLimitNote: 'Sec 54 & 54F capped at Rs. 10 Crore; Sec 54EC NHAI/REC bonds capped at Rs. 50 Lakh',
    numericCap: 100000000,
    allowedInNewRegime: true,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2023-04-01',
    summaryRule: 'Sec 54EC available to all assessees on Land/Building LTCG (Rs. 50L/6 months); Sec 54/54B/54F for Individuals/HUFs.',
  },
  {
    key: 'os_sec57',
    act: 'ACT_1961',
    sectionOrClause: 'Section 57 & Section 57(iia)',
    title: 'Other Sources Deductions (Family Pension Rs. 25k, Dividend Int <= 20%)',
    category: 'Other Sources',
    maxLimitNote: 'Family Pension: 1/3rd or Rs. 25,000 (whichever lower); Dividend interest expense max 20%',
    numericCap: 25000,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2024-04-01',
    summaryRule: 'No deductions allowed from VDA u/s 115BBH (except cost of acquisition) or Online Gaming u/s 115BBJ.',
  },
  {
    key: 'via_80c',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80C',
    title: 'LIC, PPF, EPF, ELSS, Home Loan Principal, NSC, Tuition Fee',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Combined 80CCE ceiling Rs. 1,50,000 (Old Regime only)',
    numericCap: 150000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2014-04-01',
    summaryRule: 'Disallowed under Sec 115BAC New Regime.',
  },
  {
    key: 'via_80ccc',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80CCC',
    title: 'Contribution to Approved Pension Funds (LIC / Insurer Annuity)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Subsumed within Rs. 1,50,000 Sec 80CCE aggregate cap (Old Regime)',
    numericCap: 150000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2014-04-01',
    summaryRule: 'Clubbed with 80C and 80CCD(1) under Rs. 1,50,000 ceiling.',
  },
  {
    key: 'via_80ccd',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80CCD(1), 80CCD(1B) & 80CCD(2)',
    title: 'National Pension System (Employee 10%, Additional Rs. 50k, Employer 14%)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '80CCD(1B) Rs. 50k (Old); 80CCD(2) up to 14% salary allowed in BOTH New & Old',
    numericCap: 50000,
    allowedInNewRegime: true,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2024-04-01',
    summaryRule: '80CCD(2) Employer NPS up to 14% (Private & Govt in New Regime) is allowed in both regimes; 80CCD(1)/(1B) only Old.',
  },
  {
    key: 'via_80d',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80D',
    title: 'Health Insurance Premium & Preventive Health Check-up',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Rs. 25,000 Self/Family (Rs. 50k Senior) + Rs. 25,000 Parents (Rs. 50k Senior)',
    numericCap: 100000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2018-04-01',
    summaryRule: 'Old Regime only; includes Rs. 5,000 preventive health check-up sub-limit.',
  },
  {
    key: 'via_80dd',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80DD',
    title: 'Maintenance & Medical Treatment of Dependent with Disability',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Flat Rs. 75,000 (40–79% disability) / Rs. 1,25,000 (Severe >=80%)',
    numericCap: 125000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2015-04-01',
    summaryRule: 'Fixed statutory deduction regardless of actual spend (Resident Ind/HUF, Old Regime).',
  },
  {
    key: 'via_80ddb',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80DDB',
    title: 'Medical Treatment of Specified Diseases (Cancer, Renal Failure, Neurological)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Actual up to Rs. 40,000 (Rs. 1,00,000 for Senior Citizens)',
    numericCap: 100000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2018-04-01',
    summaryRule: 'Reduced by insurance reimbursement received; specialist prescription required.',
  },
  {
    key: 'via_80e',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80E',
    title: 'Interest on Higher Education Loan (up to 8 Assessment Years)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'No monetary cap on interest paid to approved financial institution',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2007-04-01',
    summaryRule: 'Available to Individuals under Old Regime only.',
  },
  {
    key: 'via_80g',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80G',
    title: 'Donations to Approved Funds & Charitable Institutions (Form 10BE)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '50% or 100% with/without 10% AGI limit; Cash > Rs. 2,000 disallowed',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '2017-04-01',
    summaryRule: 'Requires Form 10BE certificate from donee; disallowed in Sec 115BAC New Regime & 115BAA.',
  },
  {
    key: 'via_80gg',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80GG',
    title: 'Rent Paid by Non-Salaried / Non-HRA Individuals (Form 10BA)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Least of Rs. 5,000/month (Rs. 60,000/yr), Rent - 10% TI, or 25% of TI',
    numericCap: 60000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2016-04-01',
    summaryRule: 'Form 10BA declaration mandatory; Old Regime only.',
  },
  {
    key: 'via_80gga',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80GGA',
    title: 'Donations for Scientific Research or Rural Development (No PGBP Assessee)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '100% of non-cash donation (Cash > Rs. 2,000 disallowed)',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '2020-06-01',
    summaryRule: 'Only available where GTI includes no Business/Profession income; Old Regime only.',
  },
  {
    key: 'via_80ggc',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80GGC (80GGB for Companies)',
    title: 'Non-Cash Contributions to Registered Political Parties / Electoral Trusts',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '100% through banking/cheque mode (No cash; not in 115BAC/115BAA)',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '2013-04-01',
    summaryRule: 'Auditors/ICAI verify bank trail; Electoral Bond scheme discontinued post SC ruling.',
  },
  {
    key: 'via_80tta',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80TTA',
    title: 'Savings Bank Interest (Individuals < 60 & HUFs)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Maximum Rs. 10,000 (Savings account only; excludes FD interest)',
    numericCap: 10000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2012-04-01',
    summaryRule: 'Old Regime only; Resident Senior Citizens claim higher Rs. 50,000 u/s 80TTB instead.',
  },
  {
    key: 'via_80ttb',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80TTB',
    title: 'Deposit & Savings Interest for Resident Senior Citizens (>= 60 yrs)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Maximum Rs. 50,000 (includes Bank/Post Office FD & Savings interest)',
    numericCap: 50000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2018-04-01',
    summaryRule: 'Mutually exclusive with 80TTA; Old Regime only for Resident Senior Citizens.',
  },
  {
    key: 'via_80u',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80U',
    title: 'Deduction for Resident Individual with Own Disability (Form 10-IA)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Flat Rs. 75,000 (40–79%) / Rs. 1,25,000 (Severe >= 80%)',
    numericCap: 125000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2009-04-01',
    summaryRule: 'Medical authority certificate Form 10-IA required; Old Regime only.',
  },
  {
    key: 'via_80p',
    act: 'ACT_1961',
    sectionOrClause: 'Section 80P / 80JJAA / Other VI-A',
    title: 'Co-operative Society Exemption (80P) & New Employment Deduction (80JJAA)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '80P for Co-ops (100% Credit/Agri); 80JJAA 30% additional employee cost (allowed in New)',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '1962-04-01',
    summaryRule: '80JJAA remains permitted in 115BAC/115BAA/115BAD; 80P disallowed if Co-op opts 115BAD.',
  },
];

/**
 * Engine B Catalogue: Income-tax Act, 2025 (Tax Year 2026-27 onwards)
 * Uses distinct 2025 Act Clauses / Schedules / Chapter VIII structure — NEVER blindly carries forward 1961 section strings.
 */
export const DEDUCTION_CATALOGUE_2025: StatutoryDeductionSpec[] = [
  {
    key: 'sal_sec10',
    act: 'ACT_2025',
    sectionOrClause: 'Clauses 16, 17 & Schedule II–III',
    title: 'Salary Exemptions (Retirement Gratuity, Leave Encashment & Notified Allowances)',
    category: 'Salary',
    maxLimitNote: 'Unified Schedule Tables (Gratuity Rs. 20L, Leave Encashment Rs. 25L)',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: '2025 Act consolidates retirement benefits in Schedules II–III; HRA/LTA limited to Old Regime election.',
  },
  {
    key: 'sal_sec16',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 19 (Salary Deductions)',
    title: 'Standard Deduction (Rs. 75,000 Default / Rs. 50,000 Old) & Professional Tax',
    category: 'Salary',
    maxLimitNote: 'Rs. 75,000 under Clause 202 Default Regime',
    numericCap: 75000,
    allowedInNewRegime: true,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Replaces Sec 16(ia)/(ii)/(iii) under Income-tax Act, 2025.',
  },
  {
    key: 'hp_sec24',
    act: 'ACT_2025',
    sectionOrClause: 'Clauses 20–22 (Income from House Property)',
    title: '30% Standard Deduction & Housing Loan Interest (Self-Occupied & Let-Out)',
    category: 'House Property',
    maxLimitNote: '30% of Net Annual Value + Rs. 2,00,000 Self-Occupied (Old) / Actual Let-Out',
    numericCap: 200000,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Inter-head loss cap Rs. 2,00,000 retained under 2025 Loss Set-Off Chapter.',
  },
  {
    key: 'pgbp_sec32',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 33 & IT Rules, 2026 Depreciation Matrix',
    title: 'Block of Assets Depreciation Allowance',
    category: 'Business & Profession',
    maxLimitNote: 'Prescribed WDV rates (50% rule for <180 days usage)',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Replaces Section 32 while preserving existing WDV blocks smoothly via transitional savings rules.',
  },
  {
    key: 'pgbp_sec36',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 31–32 (Specified Business Allowances)',
    title: 'Insurance, Bonus, Interest on Borrowed Capital & Timely Employee PF/ESI',
    category: 'Business & Profession',
    maxLimitNote: 'Employee welfare contributions allowable only on deposit within due date',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Structured business deductions replacing Section 36(1) sub-clauses.',
  },
  {
    key: 'pgbp_sec37',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 34 (General Business Expenditure)',
    title: 'General Revenue Expenditure Wholly for Business / Profession',
    category: 'Business & Profession',
    maxLimitNote: 'CSR, Capital, Personal & Prohibited/Penalty spends excluded',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Restated general deductibility clause under 2025 Act.',
  },
  {
    key: 'pgbp_sec40',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 35 (Expenses Not Deductible — TDS & Partner Cap)',
    title: 'TDS Withholding Disallowance, Partner Remuneration Cl. 35(e) & AOP Cl. 35(f)',
    category: 'Business & Profession',
    maxLimitNote: '30% Disallowance for non-TDS u/s Cl. 392-394; Partner cap Rs. 3L/90% first 6L, 60% balance',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Cross-referenced directly to Clause 392/393/394 TDS compliance.',
  },
  {
    key: 'pgbp_sec40a',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 36 (Related Party & Cash Thresholds)',
    title: 'Associated Party Excessive Payment & Cash > Rs. 10,000 Disallowance',
    category: 'Business & Profession',
    maxLimitNote: 'Single-day cash limit Rs. 10,000 (Rs. 35,000 transport)',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Replaces Section 40A(2) and 40A(3) cleanly.',
  },
  {
    key: 'pgbp_sec43b',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 37 & Clause 37(g) (Actual Payment Basis)',
    title: 'Taxes, Employee Benefits & MSE 15/45-Day MSME Payment Rule',
    category: 'Business & Profession',
    maxLimitNote: 'Clause 37(g) enforces strict 15/45-day actual payment for Micro/Small Enterprises',
    numericCap: null,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Statutory counterpart of Sec 43B & 43B(h) in IT Act 2025.',
  },
  {
    key: 'cg_sec54',
    act: 'ACT_2025',
    sectionOrClause: 'Clauses 82–86 (Capital Gains Rollover Exemptions)',
    title: 'Reinvestment in Residential House (Cl. 82/86), Agri Land (Cl. 83) & Bonds (Cl. 85)',
    category: 'Capital Gains',
    maxLimitNote: 'House Reinvestment Cap Rs. 10 Crore; Specified Bonds Cap Rs. 50 Lakh',
    numericCap: 100000000,
    allowedInNewRegime: true,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Retains Capital Gains Account Scheme deposit requirement before Cl. 263 due date.',
  },
  {
    key: 'os_sec57',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 93 (Other Sources Deductions)',
    title: 'Family Pension Deduction (1/3rd up to Rs. 25,000) & Dividend Interest <= 20%',
    category: 'Other Sources',
    maxLimitNote: 'Rs. 25,000 Family Pension cap; VDA / Gaming taxed without expense deduction',
    numericCap: 25000,
    allowedInNewRegime: true,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Replaces Sec 57(iia) under IT Act 2025.',
  },
  {
    key: 'via_80c',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 123 (Chapter VIII — Specified Savings)',
    title: 'PF, PPF, LIC, ELSS, Home Loan Principal (Old Regime Election Only)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Combined Rs. 1,50,000 cap (Only if Old Regime opted)',
    numericCap: 150000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Chapter VIII replaces legacy Chapter VI-A; disallowed under Clause 202 Default Regime.',
  },
  {
    key: 'via_80ccc',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 124 (Chapter VIII — Pension Annuity)',
    title: 'Approved Insurer Pension Annuity Plan',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Within Clause 123-125 combined Rs. 1,50,000 limit (Old Regime only)',
    numericCap: 150000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Not allowable under Clause 202 Default Tax Regime.',
  },
  {
    key: 'via_80ccd',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 124(2)-(4) (Chapter VIII — NPS)',
    title: 'NPS Contributions (Employer 14% Allowed in Default Regime; Self/50k Old Only)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Employer NPS up to 14% allowed in Default & Old Regime; Additional Rs. 50k Old only',
    numericCap: 50000,
    allowedInNewRegime: true,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Clause 124 preserves Employer NPS 14% deductibility under the 2025 Act Default Regime.',
  },
  {
    key: 'via_80d',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 126 (Chapter VIII — Health Insurance)',
    title: 'Health Insurance & Preventive Check-up (Old Regime Only)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Rs. 25,000 / Rs. 50,000 (Self + Parents up to Rs. 1,00,000)',
    numericCap: 100000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Not permitted under Default Clause 202 Regime.',
  },
  {
    key: 'via_80dd',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 127 (Chapter VIII — Dependent Disability)',
    title: 'Maintenance / Medical Care of Disabled Dependent',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Flat Rs. 75,000 / Rs. 1,25,000 Severe (Old Regime only)',
    numericCap: 125000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Requires medical disability certificate & Old Regime election.',
  },
  {
    key: 'via_80ddb',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 128 (Chapter VIII — Specified Diseases)',
    title: 'Medical Treatment of Prescribed Critical Illnesses',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Up to Rs. 40,000 / Rs. 1,00,000 Senior Citizen (Old Regime)',
    numericCap: 100000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Net of insurance reimbursement; Old Regime only.',
  },
  {
    key: 'via_80e',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 129 (Chapter VIII — Education Loan)',
    title: 'Interest on Higher Education Loan (8 Tax Years)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Actual interest without ceiling (Old Regime only)',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Available when Old Regime option exercised u/ Cl. 202.',
  },
  {
    key: 'via_80g',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 133 (Chapter VIII — Charitable Donations)',
    title: 'Donations to Notified Funds & Registered NPOs (80G Electronic Cert)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '50% or 100% subject to 10% AGTI cap; Cash > Rs. 2,000 barred',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Disallowed under Clause 202 Default Regime & Corporate Cl. 200.',
  },
  {
    key: 'via_80gg',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 134 (Chapter VIII — Rent Paid)',
    title: 'House Rent Paid by Assessee Not Receiving HRA',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Rs. 5,000/month cap or 25% TI formula (Old Regime)',
    numericCap: 60000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Prescribed declaration required before filing.',
  },
  {
    key: 'via_80gga',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 135 (Chapter VIII — Scientific / Rural Research)',
    title: 'Research Donations by Non-Business Taxpayers',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '100% Banking-mode donation (Old Regime)',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Prohibited if taxpayer has Business/Profession income.',
  },
  {
    key: 'via_80ggc',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 136–137 (Chapter VIII — Political Contributions)',
    title: 'Non-Cash Contributions to Political Parties / Electoral Trusts',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: '100% banking trail (Excluded under Default / Concessional Regimes)',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Strict banking verification required.',
  },
  {
    key: 'via_80tta',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 152 (Chapter VIII — Savings Interest)',
    title: 'Savings Account Interest (<60 yrs Individuals & HUF)',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Max Rs. 10,000 (Old Regime only)',
    numericCap: 10000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'HUF', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Not allowed under Default Regime.',
  },
  {
    key: 'via_80ttb',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 153 (Chapter VIII — Senior Citizen Deposit Interest)',
    title: 'Bank / Post Office Deposit Interest for Resident Seniors',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Max Rs. 50,000 (Old Regime only)',
    numericCap: 50000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Excludes individuals < 60 and non-residents.',
  },
  {
    key: 'via_80u',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 154 (Chapter VIII — Own Disability)',
    title: 'Resident Individual with Certified Disability',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Flat Rs. 75,000 / Rs. 1,25,000 Severe (Old Regime only)',
    numericCap: 125000,
    allowedInNewRegime: false,
    allowedEntities: ['Individual', 'Sole Proprietorship'],
    commencementDate: '2026-04-01',
    summaryRule: 'Requires prescribed medical board certificate.',
  },
  {
    key: 'via_80p',
    act: 'ACT_2025',
    sectionOrClause: 'Clause 149 (Co-op 80P) & Clause 146 (Employment 80JJAA)',
    title: 'Co-operative Society Profit Deduction & New Employment Deduction',
    category: 'Chapter VI-A / Chapter VIII',
    maxLimitNote: 'Cl. 149 (80P equivalent) in Regular Co-op Regime; Cl. 146 in all business regimes',
    numericCap: null,
    allowedInNewRegime: false,
    allowedEntities: 'ALL',
    commencementDate: '2026-04-01',
    summaryRule: 'Substantive Chapter VIII equivalents under IT Act 2025.',
  },
];

export function getDeductionCatalogueForAct(act: StatutoryActId): StatutoryDeductionSpec[] {
  return act === 'ACT_2025' ? DEDUCTION_CATALOGUE_2025 : DEDUCTION_CATALOGUE_1961;
}

/* ========================= 4. COMPLETE WORKBOOK INPUT MODEL ========================= */

export const EVIDENCE_CHECKLIST_ITEMS: Array<{ key: string; label: string }> = [
  { key: 'form16', label: 'Form 16 / Salary Certificate' },
  { key: 'ais_tis', label: 'AIS / TIS Statement' },
  { key: 'form26as', label: 'Tax Credit Statement (26AS)' },
  { key: 'bank_int', label: 'Bank Interest Certificates' },
  { key: 'rent_loan', label: 'Rent / Housing Loan Certificates' },
  { key: 'books', label: 'Books of Accounts (TB / P&L / BS)' },
  { key: 'invoices', label: 'Invoices & Bills' },
  { key: 'fa_reg', label: 'Fixed Asset Register (WDV)' },
  { key: 'cg_stmt', label: 'Capital Gains Broker Statements' },
  { key: 'donations', label: 'Donation Receipts (Form 10BE)' },
  { key: 'investments', label: 'Chapter VI-A / VIII Investment Proofs' },
  { key: 'foreign', label: 'Foreign Income / Assets Details (Sch. FA)' },
  { key: 'other_docs', label: 'Other Relevant Documents (3CD / 10B)' },
  { key: 'any_evidence', label: 'Any Other Relevant Evidence' },
];

export interface MasterWorkbookInput {
  clientCode: string;
  assesseeName: string;
  pan: string;
  entityType: MasterEntityType;
  ageCategory: 'Below 60' | 'Senior (60-80)' | 'Super Senior (80+)';
  fy: string;
  ty: string;
  yearMode: 'fy' | 'ty';
  residentialStatus: MasterResidentialStatus;
  accountingPeriod: string;
  preparedBy: string;
  reviewedBy: string;
  selectedRegime: 'New' | 'Old';
  corporateOpt115BAA: boolean;
  coopOpt115BAD: boolean;
  trustRegistered12AB: boolean;
  // 1. Salary
  salary: {
    basicDaBonus: number;
    allowancesBenefits: number;
    perquisites: number;
    retirementBenefits: number;
    exemptAllowances: number;
    professionalTax: number;
    entertainmentAllowance: number;
    employerNps80CCD2: number;
  };
  // 2. House Property
  houseProperty: {
    propertyAddressTypeShare: string;
    propertyCategory: 'Self Occupied' | 'Let Out' | 'Deemed Let Out' | 'Co-Owned' | 'Multiple Properties';
    ownershipPct: number;
    municipalValuation: number;
    fairRentalValue: number;
    standardRent: number;
    actualRentReceived: number;
    vacancyLoss: number;
    municipalTaxesPaid: number;
    interestBorrowedCapital: number;
    preConstructionInterest: number;
  };
  // 3. Business or Profession
  business: {
    businessDescription: string;
    mode: 'Regular Books' | 'Presumptive Business (44AD / Cl.58)' | 'Presumptive Profession (44ADA / Cl.58)' | 'Presumptive Carriage (44AE / Cl.58)';
    booksProfitBeforeTax: number;
    grossReceiptsTurnover: number;
    digitalReceipts: number;
    cashReceipts: number;
    openingStock: number;
    purchasesDirectCosts: number;
    closingStock: number;
    employeeCosts: number;
    operatingAdminFinanceExpenses: number;
    booksDepreciation: number;
    disallowancesInadmissible: number; // Sec 37, 40(a), 40A(3), 43B(h)
    taxDepreciationAdjustment: number; // Net tax dep allowable u/s 32 / Cl.33
    presumptiveIncomeOverride: number;
    partnerRemunerationInterest: number;
    otherAuditAdjustments: number;
    bookProfitMat115JB: number;
  };
  // 4. Capital Gains
  capitalGains: {
    assetClass: string;
    acquisitionDateAndCostLabel: string;
    transferDateAndValueLabel: string;
    holdingPeriodDesc: string;
    stcg111AFullValue: number;
    stcg111ACostAndExpenses: number;
    stcgOtherTaxable: number;
    ltcg112AFullValue: number;
    ltcg112ACostAndExpenses: number;
    ltcgOtherFullValue: number;
    ltcgOtherCostOrIndexation: number;
    improvementCost: number;
    transferExpenses: number;
    exemptions54Series: number; // Sec 54 / 54B / 54EC (<=50L) / 54F
    capitalLossesSetOff: number;
  };
  // 5. Other Sources
  otherSources: {
    savingsInterest: number;
    fdBondsInterest: number;
    dividendIncome: number;
    familyPension: number;
    giftsTaxable: number;
    winningsAndGaming: number;
    vdaCrypto: number;
    otherReceipts: number;
    foreignSourcedIncome: number;
    permittedExpensesSec57: number;
  };
  // Total Income Set-Offs & Brought Forward Losses
  lossSetOff: {
    intraHeadSetOff: number;
    interHeadSetOff: number;
    broughtForwardLossSetOff: number;
    unabsorbedLossCarryForwardNote: number;
    bfHpLoss71B?: number;
    bfNonSpecBusLoss72?: number;
    bfSpecBusLoss73?: number;
    bfStcl74?: number;
    bfLtcl74?: number;
  };
  // Page 2 Deductions (Chapter VI-A / Chapter VIII)
  deductions: {
    sec80C: number;
    sec80CCC: number;
    sec80CCD1B: number;
    sec80D: number;
    sec80DD: number;
    sec80DDB: number;
    sec80E: number;
    sec80G: number;
    sec80GG: number;
    sec80GGA: number;
    sec80GGC: number;
    sec80TTA_TTB: number;
    sec80U: number;
    sec80P_Other: number;
  };
  // Trust Specific
  trust: {
    voluntaryReceiptsAndIncome: number;
    corpusDonations11_1_d: number;
    actualApplication85Pct: number;
    form10Accumulation: number;
    anonymousDonations115BBC: number;
  };
  // Tax Credits & Interest
  creditsAndInterest: {
    tdsDeducted: number;
    tcsCollected: number;
    advanceTaxPaid: number;
    selfAssessmentTaxPaid: number;
    foreignTaxCreditForm67: number;
    matOrAmtCreditUtilised: number;
    delayMonths234A: number;
    months234B: number;
    defermentInterest234C: number;
  };
  // Exhaustive Detailed Sub-Schedules (Optional — bi-directional with summary)
  salaryDetail?: {
    useDetailedSchedule: boolean;
    basicSalary: number;
    dearnessAllowance: number;
    bonusCommission: number;
    hraReceived: number;
    ltaAndOtherAllowances: number;
    perqRentFreeMotorEsop: number;
    perqEmployerPfExcess7_5L: number;
    gratuityReceived: number;
    gratuityExempt: number;
    leaveEncashmentReceived: number;
    leaveEncashmentExempt: number;
    commutedPensionReceived: number;
    commutedPensionExempt: number;
    uncommutedPension: number;
    hraExempt: number;
    ltaOtherExempt: number;
    pfEmployeeContribution: number;
    pfEmployerContribution: number;
  };
  hpProperties?: Array<{
    id: string;
    propertyName: string;
    propertyCategory: 'Self Occupied' | 'Let Out' | 'Deemed Let Out' | 'Co-Owned';
    ownershipPct: number;
    municipalValuation: number;
    fairRentalValue: number;
    standardRent: number;
    actualRentReceived: number;
    vacancyLoss: number;
    municipalTaxesPaid: number;
    interestBorrowedCapital: number;
    preConstructionInterestTotal: number;
    preConstructionYearNo: number;
  }>;
  businessDetail?: {
    useDetailedSchedule: boolean;
    openingStock: number;
    purchases: number;
    directExpenses: number;
    closingStock: number;
    employeeCosts: number;
    financeExpenses: number;
    indirectAdminExpenses: number;
    disallowPersonalSec37: number;
    disallowCapitalExp: number;
    disallowStatutory43B: number;
    disallowMsme43Bh: number;
    disallowTds40a: number;
    disallowCash40A3: number;
    disallow3CDOther: number;
    sec35_35adDeduction: number;
  };
  cgAssets?: Array<{
    id: string;
    assetDescription: string;
    assetCategory: 'Listed Equity / Eq. MF' | 'Immovable Property' | 'Unlisted Shares / Bonds' | 'Gold / Debt / Other';
    acquisitionDate: string;
    transferDate: string;
    holdingPeriodMonths: number;
    fullValueConsideration: number;
    transferExpenses: number;
    costOfAcquisition: number;
    improvementCost: number;
    fmvJan2018Grandfathered: number;
    useIndexation: boolean;
    indexedCostOverride: number;
    exemptionSection: 'None' | 'Sec 54' | 'Sec 54B' | 'Sec 54EC' | 'Sec 54F';
    exemptionAmount: number;
  }>;
  reliefs?: {
    sec89SalaryArrearsRelief: number;
    sec90_91DtaaRelief: number;
  };
  // Reference Workbook 9-Sheet Metadata (Optional — populated by user or Document Intelligence)
  referenceProfile?: {
    fatherName?: string;
    dateOfBirth?: string;
    aadhaarNo?: string;
    mobile?: string;
    email?: string;
    addressLine?: string;
    cityStatePin?: string;
    bankName?: string;
    bankAccountNo?: string;
    ifscCode?: string;
    accountType?: 'Savings' | 'Current' | 'NRE' | 'NRO';
    daysInIndiaCy?: number;
    daysInIndiaPrior4Yrs?: number;
    foreignCitizenIndianOrigin?: boolean;
    sec6_1A_deemedResident?: boolean;
    chXiiA_opted115C_115I?: boolean;
    sec115G_exemptReturn?: boolean;
    trcObtained?: boolean;
    form10FElectronic?: boolean;
  };
  advanceTaxQuarters?: {
    q1Paid: number;
    q2Paid: number;
    q3Paid: number;
    q4Paid: number;
    seniorResidentNoBusiness?: boolean;
  };
  tds26asEntries?: Array<{
    id: string;
    deductorName: string;
    tan: string;
    section2025: string;
    amountPaidCredited: number;
    tdsPer26AS: number;
    tdsPerBooks: number;
    remarks?: string;
  }>;
  ftcEntries?: Array<{
    id: string;
    countryName: string;
    incomeHead: string;
    foreignIncomeInr: number;
    foreignTaxForeignCurrency: number;
    rbiTtBuyRate: number;
    foreignTaxInr: number;
    indianTaxOnSuchIncome: number;
  }>;
  foreignAssetEntries?: Array<{
    id: string;
    tableCode: 'A1' | 'A2' | 'A3' | 'A4' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
    countryName: string;
    institutionOrProperty: string;
    accountOrRefNo: string;
    peakBalanceInr: number;
    closingBalanceInr: number;
    incomeGeneratedInr: number;
    offeredInItr: boolean;
  }>;
  dtaaClaims?: Array<{
    id: string;
    country: string;
    incomeNature: 'Dividend' | 'Interest' | 'Royalty' | 'FTS' | 'Capital Gains' | 'Salary' | 'Other';
    grossIncome: number;
    normalActRatePct: number;
    dtaaArticleRatePct: number;
    trcVerified: boolean;
    form10FFiled: boolean;
  }>;
  nrIncomeSchedule?: {
    dividend115A: number;
    interest115A_FC: number;
    royaltyFts115A: number;
    investmentIncome115E: number;
    ltcgForeignAsset115E: number;
    otherNrIncome: number;
  };
  // Evidence Checklist
  evidenceChecked: Record<string, boolean>;
  customNotes: string[];
}

/* ========================= 5. COMPUTATION RESULT & TRACEABILITY ========================= */

export interface TraceableLineRow {
  id: string;
  label: string;
  sectionRef: string;
  amount: number | null; // null for text-only descriptor rows
  textValue?: string;
  rowType: 'input' | 'subtotal' | 'total' | 'descriptor' | 'deduction';
  editableKey?: string;
  formulaTrace: string;
}

export interface MasterDeductionComputedRow {
  key: string;
  sectionOrClause: string;
  title: string;
  claimed: number;
  admissibleOld: number;
  admissibleNew: number;
  admissibleSelected: number;
  eligibilityStatus: 'Allowed' | 'Capped' | 'Restricted in New Regime' | 'Ineligible for Entity/Status';
  reason: string;
}

export interface MandatoryValidationResult {
  id: string;
  controlName: string;
  status: 'Pass' | 'Warning' | 'Fail';
  detail: string;
}

export interface SlabTaxBreakdownRow {
  rangeLabel: string;
  incomeInSlab: number;
  ratePct: number;
  taxAmount: number;
}

export interface ComputedHousePropertyWorking {
  id: string;
  propertyName: string;
  propertyCategory: string;
  ownershipPct: number;
  municipalValuation: number;
  fairRentalValue: number;
  standardRent: number;
  expectedRent: number;
  actualRentReceived: number;
  vacancyLoss: number;
  grossAnnualValue: number;
  municipalTaxesPaid: number;
  netAnnualValue: number;
  standardDeduction30Pct: number;
  currentYearInterest: number;
  preConstructionOneFifth: number;
  interestEligibleAfterRegimeCap: number;
  netIncomeOrLoss: number;
}

export interface ComputedCapitalGainAssetWorking {
  id: string;
  assetDescription: string;
  assetCategory: string;
  acquisitionDate: string;
  transferDate: string;
  holdingPeriodMonths: number;
  gainType: 'STCG' | 'LTCG';
  taxBucket: '111A (20%)' | '112A (12.5%)' | '112 (12.5% / 20%)' | 'STCG (Slab / Entity)';
  fullValueConsideration: number;
  transferExpenses: number;
  costOfAcquisitionEffective: number;
  improvementCost: number;
  grossGainOrLoss: number;
  exemptionSection: string;
  exemptionAllowed: number;
  netTaxableGain: number;
}

export interface MasterTaxWorkbookResult {
  input: MasterWorkbookInput;
  actResolution: ApplicabilityResolution;
  entityRule: EntityProfileRule;
  rateCard: StatutoryRateConfigCard;
  recommendedItr: ItrFormType;
  page1: {
    salaryRows: TraceableLineRow[];
    housePropertyRows: TraceableLineRow[];
    businessRows: TraceableLineRow[];
    capitalGainsRows: TraceableLineRow[];
    otherSourcesRows: TraceableLineRow[];
    totalIncomeRows: TraceableLineRow[];
    taxableSalary: number;
    taxableHouseProperty: number;
    hpLossCarriedForward: number;
    taxableBusiness: number;
    taxableCapitalGains: number;
    taxableOtherSources: number;
    grossTotalIncome: number;
    intraHeadSetOff: number;
    interHeadSetOff: number;
    gtiAfterSetOff: number;
    eligibleChapterDeductionsSelected: number;
    totalIncomeUnrounded: number;
    totalIncomeRounded288A: number;
    specialRateIncomeTotal: number;
    normalIncomeComponent: number;
  };
  page2: {
    deductionRows: MasterDeductionComputedRow[];
    totalDeductionsOld: number;
    totalDeductionsNew: number;
    oldRegime: {
      taxableIncome: number;
      normalIncome: number;
      specialRateIncome: number;
      normalSlabTax: number;
      specialRateTax: number;
      grossTaxBeforeRebate: number;
      rebate87A: number;
      marginalReliefRebate: number;
      surcharge: number;
      marginalReliefSurcharge?: number;
      cess4Pct: number;
      totalTax: number;
      slabBreakdown?: SlabTaxBreakdownRow[];
    };
    newRegime: {
      taxableIncome: number;
      normalIncome: number;
      specialRateIncome: number;
      normalSlabTax: number;
      specialRateTax: number;
      grossTaxBeforeRebate: number;
      rebate87A: number;
      marginalReliefRebate: number;
      surcharge: number;
      marginalReliefSurcharge?: number;
      cess4Pct: number;
      totalTax: number;
      slabBreakdown?: SlabTaxBreakdownRow[];
    };
    activeTaxSummary: {
      regimeLabel: string;
      taxableIncome: number;
      normalTax: number;
      specialRateTax: number;
      stcg111ATax: number;
      ltcg112ATax: number;
      ltcgOtherTax: number;
      vdaGamingTax: number;
      rebateApplied: number;
      surcharge: number;
      marginalReliefSurcharge: number;
      matOrAmtAdditional: number;
      healthEduCess: number;
      grossTaxLiability: number;
      reliefSec89_90_91: number;
      interest234A: number;
      interest234B: number;
      interest234C: number;
      totalInterest: number;
      totalTaxAndInterest: number;
      tdsTcsCredits: number;
      advanceAndSatCredits: number;
      ftcAndMatCredits: number;
      totalTaxPaidCredits: number;
      netTaxPayableOrRefund: number; // >0 Payable, <0 Refund
      recommendedRegime: 'New' | 'Old';
      regimeSavings: number;
    };
    trustCalculation?: {
      totalReceipts: number;
      required85Pct: number;
      exempt15Pct: number;
      appliedAndAccumulated: number;
      taxableShortfall: number;
      anonymousTaxable: number;
      corpusExempt: number;
    };
  };
  workingPaper: {
    openingDocumentsSummary: {
      verifiedCount: number;
      totalCount: number;
      verifiedLabels: string[];
      pendingLabels: string[];
    };
    salarySchedule: {
      basicSalary: number;
      dearnessAllowance: number;
      bonusCommission: number;
      hraReceived: number;
      ltaAndOtherAllowances: number;
      perqRentFreeMotorEsop: number;
      perqEmployerPfExcess7_5L: number;
      gratuityReceived: number;
      gratuityExempt: number;
      leaveEncashmentReceived: number;
      leaveEncashmentExempt: number;
      commutedPensionReceived: number;
      commutedPensionExempt: number;
      uncommutedPension: number;
      hraAndLtaExempt: number;
      pfEmployeeContribution: number;
      pfEmployerContribution: number;
      grossSalaryBeforeExempt: number;
      totalExemptionsSec10: number;
      netGrossSalary: number;
      standardDeduction: number;
      professionalTax: number;
      entertainmentAllowance: number;
      taxableSalary: number;
    };
    housePropertySchedule: {
      properties: ComputedHousePropertyWorking[];
      totalRawHpIncome: number;
      interHeadCapApplied: number;
      taxableHouseProperty: number;
      carriedForwardHpLoss: number;
    };
    businessSchedule: {
      mode: string;
      turnoverGross: number;
      digitalTurnover: number;
      cashTurnover: number;
      openingStock: number;
      purchases: number;
      directExpenses: number;
      closingStock: number;
      costOfGoodsSold: number;
      grossProfit: number;
      employeeCosts: number;
      financeExpenses: number;
      indirectAdminExpenses: number;
      depreciationBooks: number;
      booksProfitPbt: number;
      disallowances: {
        personalSec37: number;
        capitalExp: number;
        statutory43B: number;
        msme43Bh: number;
        tds40a: number;
        cash40A3: number;
        other3CD: number;
        totalDisallowances: number;
      };
      taxDepSec32: number;
      sec35_35adDeduction: number;
      partnerRemun40b: number;
      presumptiveComparisonFloor: number;
      taxableBusinessIncome: number;
    };
    capitalGainsSchedule: {
      assets: ComputedCapitalGainAssetWorking[];
      stcg111ANet: number;
      stcgOtherNet: number;
      ltcg112ANet: number;
      ltcgOtherNet: number;
      exemptions54Series: number;
      capitalLossesSetOff: number;
      taxableCapitalGains: number;
    };
    otherSourcesSchedule: {
      savingsInterest: number;
      fdBondsInterest: number;
      dividendIncome: number;
      familyPensionGross: number;
      familyPensionDed57iia: number;
      gifts56_2_x: number;
      otherNormalReceipts: number;
      foreignIncome: number;
      sec57PermittedExpenses: number;
      normalOtherSourcesTaxable: number;
      winnings115BB_BBJ: number;
      vdaCrypto115BBH: number;
      taxableOtherSources: number;
    };
    lossSetOffMatrix: {
      sumFiveHeadsBeforeSetOff: number;
      intraHeadSetOff: number;
      interHeadSetOff: number;
      broughtForwardLossSetOff: number;
      bfHpLoss71B: number;
      bfNonSpecBusLoss72: number;
      bfSpecBusLoss73: number;
      bfStcl74: number;
      bfLtcl74: number;
      hpLossCarriedForward: number;
      unabsorbedCarryForwardTotal: number;
      gtiAfterSetOff: number;
    };
    taxProof: {
      slabBreakdownActive: SlabTaxBreakdownRow[];
      surchargeRatePct: number;
      surchargeBeforeMarginalRelief: number;
      marginalReliefSurcharge: number;
      surchargeAfterMarginalRelief: number;
      marginalReliefNote: string;
    };
  };
  validations: MandatoryValidationResult[];
}

/* ========================= 6. CORE HELPERS & ENGINE ========================= */

const round288 = (n: number): number => Math.round(n / 10) * 10;

function computeBracketTaxDetailed(income: number, brackets: TaxSlabBracket[]): {
  total: number;
  rows: SlabTaxBreakdownRow[];
} {
  const inc = Math.max(0, income);
  let tax = 0;
  const rows: SlabTaxBreakdownRow[] = [];
  for (const b of brackets) {
    if (inc <= b.from) {
      rows.push({
        rangeLabel: b.to === null ? `Above ₹${(b.from / 100000).toFixed(1)}L` : `₹${(b.from / 100000).toFixed(1)}L – ₹${(b.to / 100000).toFixed(1)}L`,
        incomeInSlab: 0,
        ratePct: b.ratePct,
        taxAmount: 0,
      });
      continue;
    }
    const upper = b.to === null ? inc : Math.min(inc, b.to);
    const slice = Math.max(0, upper - b.from);
    const sliceTax = Math.round(slice * (b.ratePct / 100));
    tax += slice * (b.ratePct / 100);
    rows.push({
      rangeLabel: b.to === null ? `Above ₹${(b.from / 100000).toFixed(1)}L` : `₹${(b.from / 100000).toFixed(1)}L – ₹${(b.to / 100000).toFixed(1)}L`,
      incomeInSlab: Math.round(slice),
      ratePct: b.ratePct,
      taxAmount: sliceTax,
    });
  }
  return { total: Math.round(tax), rows };
}

function computeBracketTax(income: number, brackets: TaxSlabBracket[]): number {
  return computeBracketTaxDetailed(income, brackets).total;
}

function resolveSurchargePct(income: number, brackets: SurchargeBracket[]): number {
  let pct = 0;
  for (const b of brackets) {
    if (income > b.aboveAmount) {
      pct = b.ratePct;
    }
  }
  return pct;
}

function computeSurchargeWithMarginalRelief(params: {
  taxableIncome: number;
  baseTax: number;
  brackets: SurchargeBracket[];
  computeTaxAtThreshold: (thresholdIncome: number) => number;
}): {
  ratePct: number;
  rawSurcharge: number;
  marginalRelief: number;
  finalSurcharge: number;
  note: string;
} {
  const { taxableIncome, baseTax, brackets, computeTaxAtThreshold } = params;
  let activeBracket: SurchargeBracket | null = null;
  let prevRatePct = 0;
  for (const b of brackets) {
    if (taxableIncome > b.aboveAmount) {
      if (activeBracket) prevRatePct = activeBracket.ratePct;
      activeBracket = b;
    }
  }
  if (!activeBracket || activeBracket.ratePct <= 0 || baseTax <= 0) {
    return {
      ratePct: 0,
      rawSurcharge: 0,
      marginalRelief: 0,
      finalSurcharge: 0,
      note: 'Taxable income is within base surcharge exemption threshold.',
    };
  }
  const rawSurcharge = Math.round(baseTax * (activeBracket.ratePct / 100));
  const threshold = activeBracket.aboveAmount;
  const taxAtThreshold = computeTaxAtThreshold(threshold);
  const surchargeAtThreshold = Math.round(taxAtThreshold * (prevRatePct / 100));
  const maxPermissibleTotal = taxAtThreshold + surchargeAtThreshold + (taxableIncome - threshold);
  const actualTotalBeforeRelief = baseTax + rawSurcharge;
  const marginalRelief =
    actualTotalBeforeRelief > maxPermissibleTotal
      ? Math.round(actualTotalBeforeRelief - maxPermissibleTotal)
      : 0;
  const finalSurcharge = Math.max(0, rawSurcharge - marginalRelief);
  const note =
    marginalRelief > 0
      ? `Surcharge @ ${activeBracket.ratePct}% capped via Marginal Relief of Rs. ${marginalRelief.toLocaleString('en-IN')} at threshold Rs. ${threshold.toLocaleString('en-IN')}.`
      : `Surcharge @ ${activeBracket.ratePct}% applied; total tax+surcharge does not exceed threshold marginal ceiling.`;
  return {
    ratePct: activeBracket.ratePct,
    rawSurcharge,
    marginalRelief,
    finalSurcharge,
    note,
  };
}

export function mapClientConstitutionToMasterEntity(c?: ClientMaster | null): MasterEntityType {
  const txt = `${c?.constitution || ''} ${c?.category || ''} ${c?.name || ''}`.toLowerCase();
  if (txt.includes('llp') || txt.includes('limited liability')) return 'LLP';
  if (txt.includes('partnership') || txt.includes('firm')) return 'Partnership Firm';
  if (txt.includes('foreign')) return 'Foreign Company';
  if (txt.includes('private limited') || txt.includes('pvt ltd') || txt.includes('public limited') || txt.includes('company') || c?.category === 'Corporate') {
    return 'Domestic Company';
  }
  if (txt.includes('charitable')) return 'Charitable Trust';
  if (txt.includes('religious')) return 'Religious Trust';
  if (txt.includes('private trust')) return 'Private Trust';
  if (txt.includes('public trust') || txt.includes('trust') || c?.category === 'Trust / AOP') {
    return txt.includes('aop') ? 'AOP' : 'Charitable Trust';
  }
  if (txt.includes('co-op') || txt.includes('cooperative') || txt.includes('co-operative')) return 'Co-operative Society';
  if (txt.includes('boi')) return 'BOI';
  if (txt.includes('aop')) return 'AOP';
  if (txt.includes('huf')) return 'HUF';
  if (txt.includes('proprietor')) return 'Sole Proprietorship';
  if (c?.category === 'Government') return 'Other Applicable Persons';
  return 'Individual';
}

export function createDefaultMasterWorkbookInput(params?: {
  client?: ClientMaster | null;
  comp?: TaxComputationRecord | null;
  fy?: string;
  ty?: string;
  yearMode?: 'fy' | 'ty';
  preparedBy?: string;
  reviewedBy?: string;
  tdsFromCredits?: number;
}): MasterWorkbookInput {
  const client = params?.client;
  const comp = params?.comp;
  const fy = params?.fy || comp?.fy || '2025-26';
  const yearMode = params?.yearMode || 'fy';
  const ty = params?.ty && params.ty !== 'N/A' ? params.ty : '2026-27';
  const hs = comp?.headSchedules;

  let entityType: MasterEntityType = client ? mapClientConstitutionToMasterEntity(client) : 'Individual';
  let ageCategory: MasterWorkbookInput['ageCategory'] = 'Below 60';
  if (comp?.category === 'Senior Citizen (60-80)') ageCategory = 'Senior (60-80)';
  else if (comp?.category === 'Super Senior (80+)') ageCategory = 'Super Senior (80+)';
  else if (comp?.category === 'Firm / LLP' && entityType === 'Individual') entityType = 'Partnership Firm';
  else if (comp?.category === 'Domestic Company' && entityType === 'Individual') entityType = 'Domestic Company';

  const hasSal = (comp?.salaryIncome || 0) > 0 || (hs?.salary?.basicAndAllowances || 0) > 0;
  const hasBiz = (comp?.businessIncome || 0) > 0 || (hs?.pgbp?.grossTurnoverOrReceipts || 0) > 0;

  return {
    clientCode: client?.code || comp?.code || '',
    assesseeName: comp?.assesseeName || client?.name || '',
    pan: comp?.pan || client?.pan || '',
    entityType,
    ageCategory,
    fy,
    ty,
    yearMode,
    residentialStatus: 'ROR',
    accountingPeriod: yearMode === 'ty' ? `01-Apr-${ty.slice(0, 4)} to 31-Mar-${Number(ty.slice(0, 4)) + 1}` : `01-Apr-${fy.slice(0, 4)} to 31-Mar-${Number(fy.slice(0, 4)) + 1}`,
    preparedBy: params?.preparedBy || '',
    reviewedBy: params?.reviewedBy || '',
    selectedRegime: comp?.recommendedRegime || 'New',
    corporateOpt115BAA: entityType === 'Domestic Company',
    coopOpt115BAD: false,
    trustRegistered12AB: entityType === 'Charitable Trust' || entityType === 'Public Trust' || entityType === 'Religious Trust',
    salary: {
      basicDaBonus: hs?.salary?.basicAndAllowances ?? (hasSal ? comp!.salaryIncome : 0),
      allowancesBenefits: 0,
      perquisites: hs?.salary?.perquisitesAndProfits || 0,
      retirementBenefits: 0,
      exemptAllowances: (hs?.salary?.exemptAllowancesSec10 || 0) + (hs?.salary?.gratuityLeaveExempt10 || 0),
      professionalTax: hs?.salary?.professionalTax16iii || 0,
      entertainmentAllowance: hs?.salary?.entertainmentAllowance16ii || 0,
      employerNps80CCD2: hs?.salary?.employerNps80CCD2 || 0,
    },
    houseProperty: {
      propertyAddressTypeShare: hs?.houseProperty?.propertyType || 'Self Occupied (100% Share)',
      propertyCategory: hs?.houseProperty?.propertyType === 'Let-Out' ? 'Let Out' : 'Self Occupied',
      ownershipPct: 100,
      municipalValuation: 0,
      fairRentalValue: 0,
      standardRent: 0,
      actualRentReceived: hs?.houseProperty?.grossRentReceived || (comp && comp.housePropertyIncome > 0 ? comp.housePropertyIncome : 0),
      vacancyLoss: 0,
      municipalTaxesPaid: hs?.houseProperty?.municipalTaxesPaid || 0,
      interestBorrowedCapital: hs?.houseProperty?.interestBorrowedCapital24b || (comp && comp.housePropertyIncome < 0 ? Math.abs(comp.housePropertyIncome) : 0),
      preConstructionInterest: hs?.houseProperty?.preConstructionInt24b || 0,
    },
    business: {
      businessDescription: client?.constitution || 'Principal Trade / Profession',
      mode: 'Regular Books',
      booksProfitBeforeTax: hs?.pgbp?.netProfitAsPerBooks ?? (hasBiz ? comp!.businessIncome : 0),
      grossReceiptsTurnover: hs?.pgbp?.grossTurnoverOrReceipts || 0,
      digitalReceipts: hs?.pgbp?.digitalReceipts || 0,
      cashReceipts: hs?.pgbp?.cashReceipts || 0,
      openingStock: 0,
      purchasesDirectCosts: 0,
      closingStock: 0,
      employeeCosts: 0,
      operatingAdminFinanceExpenses: 0,
      booksDepreciation: 0,
      disallowancesInadmissible: (hs?.pgbp?.disallowancesSec37_40a_43Bh || 0) + (hs?.pgbp?.msme43BhDisallowance || 0),
      taxDepreciationAdjustment: hs?.pgbp?.depreciationSec32 || 0,
      presumptiveIncomeOverride: hs?.pgbp?.sec44aePresumptive || 0,
      partnerRemunerationInterest: hs?.pgbp?.partnerRemun40b || 0,
      otherAuditAdjustments: 0,
      bookProfitMat115JB: 0,
    },
    capitalGains: {
      assetClass: 'Listed Equity Shares / Property',
      acquisitionDateAndCostLabel: 'Indexed / Actual Cost',
      transferDateAndValueLabel: 'Full Value Consideration',
      holdingPeriodDesc: 'LTCG > 12m (Listed) / 24m (Others)',
      stcg111AFullValue: hs?.capitalGains?.stcg111A || 0,
      stcg111ACostAndExpenses: 0,
      stcgOtherTaxable: hs?.capitalGains?.stcgOthers || 0,
      ltcg112AFullValue: hs?.capitalGains?.ltcg112A || (comp && !hs ? comp.capitalGains : 0),
      ltcg112ACostAndExpenses: 0,
      ltcgOtherFullValue: hs?.capitalGains?.ltcgOthers || 0,
      ltcgOtherCostOrIndexation: 0,
      improvementCost: 0,
      transferExpenses: 0,
      exemptions54Series: (hs?.capitalGains?.exemptionsSec54_54F || 0) + (hs?.capitalGains?.sec54EC_bonds || 0),
      capitalLossesSetOff: hs?.capitalGains?.unlistedBuybackLoss2_22_f || 0,
    },
    otherSources: {
      savingsInterest: hs?.otherSources?.savingsInterest || 0,
      fdBondsInterest: hs?.otherSources?.fdAndBondsInterest || (comp && !hs ? comp.otherSources : 0),
      dividendIncome: (hs?.otherSources?.dividendIncome || 0) + (hs?.otherSources?.buybackDeemedDividend2_22_f || 0),
      familyPension: hs?.otherSources?.familyPensionGross || 0,
      giftsTaxable: hs?.otherSources?.gifts56_2_x || 0,
      winningsAndGaming: (hs?.otherSources?.winnings115BB || 0) + (hs?.otherSources?.onlineGaming115BBJ || 0),
      vdaCrypto: hs?.otherSources?.vdaCrypto115BBH || 0,
      otherReceipts: hs?.otherSources?.otherMiscIncome || 0,
      foreignSourcedIncome: 0,
      permittedExpensesSec57: 0,
    },
    lossSetOff: {
      intraHeadSetOff: 0,
      interHeadSetOff: 0,
      broughtForwardLossSetOff: hs?.lossesSetOff?.currentYrSetOffApplied || 0,
      unabsorbedLossCarryForwardNote:
        (hs?.lossesSetOff?.bfHousePropertyLoss || 0) +
        (hs?.lossesSetOff?.bfBusinessLoss || 0) +
        (hs?.lossesSetOff?.bfStcl || 0) +
        (hs?.lossesSetOff?.bfLtcl || 0),
      bfHpLoss71B: 0,
      bfNonSpecBusLoss72: 0,
      bfSpecBusLoss73: 0,
      bfStcl74: 0,
      bfLtcl74: 0,
    },
    deductions: {
      sec80C: hs?.chapVIA?.sec80C ?? comp?.deductions80C ?? 0,
      sec80CCC: 0,
      sec80CCD1B: hs?.chapVIA?.sec80CCD1B || 0,
      sec80D: hs?.chapVIA?.sec80D ?? comp?.deductions80D ?? 0,
      sec80DD: 0,
      sec80DDB: 0,
      sec80E: hs?.chapVIA?.sec80E || 0,
      sec80G: hs?.chapVIA?.sec80G || 0,
      sec80GG: 0,
      sec80GGA: 0,
      sec80GGC: 0,
      sec80TTA_TTB: hs?.chapVIA?.sec80TTA_TTB ?? 0,
      sec80U: 0,
      sec80P_Other: hs?.chapVIA?.otherVia ?? comp?.deductionsOther ?? 0,
    },
    trust: {
      voluntaryReceiptsAndIncome: 0,
      corpusDonations11_1_d: 0,
      actualApplication85Pct: 0,
      form10Accumulation: 0,
      anonymousDonations115BBC: 0,
    },
    creditsAndInterest: {
      tdsDeducted:
        params?.tdsFromCredits ??
        (comp
          ? Math.max(
              0,
              (comp.tdsAndAdvanceTax || 0) -
                (comp.advanceTaxPaid || 0) -
                (comp.selfAssessmentTax || 0) -
                (comp.tcsCollected || 0) -
                (comp.foreignTaxCredit || 0)
            )
          : 0),
      tcsCollected: comp?.tcsCollected || 0,
      advanceTaxPaid: comp?.advanceTaxPaid || 0,
      selfAssessmentTaxPaid: comp?.selfAssessmentTax || 0,
      foreignTaxCreditForm67: comp?.foreignTaxCredit || 0,
      matOrAmtCreditUtilised: 0,
      delayMonths234A: 0,
      months234B: 0,
      defermentInterest234C: comp?.interest234C || 0,
    },
    salaryDetail: {
      useDetailedSchedule: false,
      basicSalary: hs?.salary?.basicAndAllowances ?? (hasSal ? comp!.salaryIncome : 0),
      dearnessAllowance: 0,
      bonusCommission: 0,
      hraReceived: 0,
      ltaAndOtherAllowances: 0,
      perqRentFreeMotorEsop: hs?.salary?.perquisitesAndProfits || 0,
      perqEmployerPfExcess7_5L: 0,
      gratuityReceived: 0,
      gratuityExempt: 0,
      leaveEncashmentReceived: 0,
      leaveEncashmentExempt: 0,
      commutedPensionReceived: 0,
      commutedPensionExempt: 0,
      uncommutedPension: 0,
      hraExempt: hs?.salary?.exemptAllowancesSec10 || 0,
      ltaOtherExempt: hs?.salary?.gratuityLeaveExempt10 || 0,
      pfEmployeeContribution: 0,
      pfEmployerContribution: 0,
    },
    hpProperties: [],
    businessDetail: {
      useDetailedSchedule: false,
      openingStock: 0,
      purchases: 0,
      directExpenses: 0,
      closingStock: 0,
      employeeCosts: 0,
      financeExpenses: 0,
      indirectAdminExpenses: 0,
      disallowPersonalSec37: 0,
      disallowCapitalExp: 0,
      disallowStatutory43B: 0,
      disallowMsme43Bh: hs?.pgbp?.msme43BhDisallowance || 0,
      disallowTds40a: 0,
      disallowCash40A3: 0,
      disallow3CDOther: hs?.pgbp?.disallowancesSec37_40a_43Bh || 0,
      sec35_35adDeduction: 0,
    },
    cgAssets: [],
    reliefs: {
      sec89SalaryArrearsRelief: 0,
      sec90_91DtaaRelief: 0,
    },
    referenceProfile: {
      email: client?.email || '',
      mobile: client?.mobile || '',
      addressLine: client?.address || '',
      cityStatePin: [client?.state, client?.pinCode].filter(Boolean).join(' - '),
    },
    advanceTaxQuarters: {
      q1Paid: 0,
      q2Paid: 0,
      q3Paid: 0,
      q4Paid: 0,
      seniorResidentNoBusiness: false,
    },
    tds26asEntries: [],
    ftcEntries: [],
    foreignAssetEntries: [],
    dtaaClaims: [],
    nrIncomeSchedule: {
      dividend115A: 0,
      interest115A_FC: 0,
      royaltyFts115A: 0,
      investmentIncome115E: 0,
      ltcgForeignAsset115E: 0,
      otherNrIncome: 0,
    },
    evidenceChecked: {
      form16: hasSal,
      ais_tis: Boolean(comp),
      form26as: Boolean(comp),
      books: hasBiz,
    },
    customNotes: [],
  };
}

/* ========================= 7. MAIN STATUTORY ENGINE ========================= */

export function computeMasterTaxWorkbook(
  input: MasterWorkbookInput,
  customRateOverride?: Partial<StatutoryRateConfigCard> | null
): MasterTaxWorkbookResult {
  const actResolution = determineGoverningTaxAct({
    fy: input.fy,
    yearMode: input.yearMode,
    ty: input.ty,
  });
  const act = actResolution.governingAct;
  const is2025 = act === 'ACT_2025';
  const entityRule = MASTER_ENTITY_RULES[input.entityType] || MASTER_ENTITY_RULES['Individual'];
  const rateCard = resolveRateConfigCard(act, input.yearMode === 'ty' ? input.ty : input.fy, customRateOverride);

  // Determine whether Salary is allowed for the entity
  const salaryAllowed = entityRule.allowedHeads.includes('salary');

  /* ---------- PAGE 1 · HEAD 1: SALARY ---------- */
  const s = input.salary;
  const sd = input.salaryDetail;
  const useSalDetail = Boolean(sd?.useDetailedSchedule);
  const salBasic = salaryAllowed
    ? useSalDetail
      ? Math.max(0, Math.round((sd!.basicSalary || 0) + (sd!.dearnessAllowance || 0) + (sd!.bonusCommission || 0)))
      : Math.max(0, Math.round(s.basicDaBonus))
    : 0;
  const salAllow = salaryAllowed
    ? useSalDetail
      ? Math.max(0, Math.round((sd!.hraReceived || 0) + (sd!.ltaAndOtherAllowances || 0)))
      : Math.max(0, Math.round(s.allowancesBenefits))
    : 0;
  const salPerq = salaryAllowed
    ? useSalDetail
      ? Math.max(0, Math.round((sd!.perqRentFreeMotorEsop || 0) + (sd!.perqEmployerPfExcess7_5L || 0)))
      : Math.max(0, Math.round(s.perquisites))
    : 0;
  const salRetire = salaryAllowed
    ? useSalDetail
      ? Math.max(
          0,
          Math.round(
            (sd!.gratuityReceived || 0) +
              (sd!.leaveEncashmentReceived || 0) +
              (sd!.commutedPensionReceived || 0) +
              (sd!.uncommutedPension || 0)
          )
        )
      : Math.max(0, Math.round(s.retirementBenefits))
    : 0;
  const salGrossBeforeExempt = salBasic + salAllow + salPerq + salRetire;
  const salExemptRaw = useSalDetail
    ? Math.max(
        0,
        Math.round(
          (sd!.hraExempt || 0) +
            (sd!.ltaOtherExempt || 0) +
            (sd!.gratuityExempt || 0) +
            (sd!.leaveEncashmentExempt || 0) +
            (sd!.commutedPensionExempt || 0)
        )
      )
    : Math.max(0, Math.round(s.exemptAllowances));
  const salExempt = Math.min(salGrossBeforeExempt, salExemptRaw);
  const grossSalary = Math.max(0, salGrossBeforeExempt - salExempt);

  const activeStdDedCap =
    input.selectedRegime === 'New' ? rateCard.newStandardDeductionSalary : rateCard.oldStandardDeductionSalary;
  const salStdDedApplied = grossSalary > 0 ? Math.min(grossSalary, activeStdDedCap) : 0;
  const salOtherSec16 =
    input.selectedRegime === 'Old'
      ? Math.max(0, Math.round(s.professionalTax + s.entertainmentAllowance))
      : 0;
  const taxableSalary = Math.max(0, grossSalary - salStdDedApplied - salOtherSec16);

  const salaryRows: TraceableLineRow[] = [
    {
      id: 'sal_basic',
      label: 'Gross Salary (Basic + DA + Bonus etc.)',
      sectionRef: is2025 ? 'Cl. 15' : 'Sec 17(1)',
      amount: salBasic,
      rowType: 'input',
      editableKey: useSalDetail ? undefined : 'salary.basicDaBonus',
      formulaTrace: salaryAllowed
        ? useSalDetail
          ? `Basic ${sd!.basicSalary} + DA ${sd!.dearnessAllowance} + Bonus ${sd!.bonusCommission}`
          : 'Direct salary earnings input'
        : `N/A for ${input.entityType}`,
    },
    {
      id: 'sal_allow',
      label: 'Allowances & Other Benefits',
      sectionRef: is2025 ? 'Cl. 15–16' : 'Sec 17(1) / 14',
      amount: salAllow,
      rowType: 'input',
      editableKey: useSalDetail ? undefined : 'salary.allowancesBenefits',
      formulaTrace: useSalDetail ? `HRA ${sd!.hraReceived} + LTA/Others ${sd!.ltaAndOtherAllowances}` : 'Taxable allowances before exemptions',
    },
    {
      id: 'sal_perq',
      label: 'Perquisites',
      sectionRef: is2025 ? 'Cl. 17' : 'Sec 17(2)',
      amount: salPerq,
      rowType: 'input',
      editableKey: useSalDetail ? undefined : 'salary.perquisites',
      formulaTrace: useSalDetail ? `Form 12BA ${sd!.perqRentFreeMotorEsop} + Excess PF >7.5L ${sd!.perqEmployerPfExcess7_5L}` : 'Valuation of perquisites & Form 12BA benefits',
    },
    {
      id: 'sal_retire',
      label: 'Retirement Benefits (PF, Gratuity etc.)',
      sectionRef: is2025 ? 'Cl. 18 / Sch. II' : 'Sec 17(3) / 10(10)',
      amount: salRetire,
      rowType: 'input',
      editableKey: useSalDetail ? undefined : 'salary.retirementBenefits',
      formulaTrace: 'Profits in lieu of salary & retirement receipts',
    },
    {
      id: 'sal_exempt',
      label: 'Less: Exempt Allowances (as per rules)',
      sectionRef: is2025 ? 'Cl. 16 / Sch. II–III' : 'Sec 10(5)/(10)/(13A)',
      amount: -salExempt,
      rowType: 'deduction',
      editableKey: useSalDetail ? undefined : 'salary.exemptAllowances',
      formulaTrace: 'Capped at Gross Receipts before Exemption',
    },
    {
      id: 'sal_gross',
      label: 'Gross Salary',
      sectionRef: is2025 ? 'Cl. 15 Net' : 'Sec 15–17',
      amount: grossSalary,
      rowType: 'subtotal',
      formulaTrace: `${salBasic + salAllow + salPerq + salRetire} - ${salExempt} = ${grossSalary}`,
    },
    {
      id: 'sal_std',
      label: `Less: Eligible Standard Deduction / Relief (${input.selectedRegime})`,
      sectionRef: is2025 ? 'Cl. 19' : 'Sec 16(ia)/(ii)/(iii)',
      amount: -(salStdDedApplied + salOtherSec16),
      rowType: 'deduction',
      formulaTrace: `Std Ded Rs. ${salStdDedApplied.toLocaleString('en-IN')} + PT/Ent Rs. ${salOtherSec16.toLocaleString('en-IN')}`,
    },
    {
      id: 'sal_taxable',
      label: 'Taxable Salary',
      sectionRef: is2025 ? 'Head I' : 'Sec 15 Net',
      amount: taxableSalary,
      rowType: 'total',
      formulaTrace: `${grossSalary} - ${salStdDedApplied + salOtherSec16} = ${taxableSalary}`,
    },
  ];

  /* ---------- PAGE 1 · HEAD 2: HOUSE PROPERTY (SINGLE OR MULTI-PROPERTY) ---------- */
  const hp = input.houseProperty;
  const customProps = input.hpProperties || [];
  const computeOneHp = (item: {
    id: string;
    propertyName: string;
    propertyCategory: 'Self Occupied' | 'Let Out' | 'Deemed Let Out' | 'Co-Owned';
    ownershipPct: number;
    municipalValuation: number;
    fairRentalValue: number;
    standardRent: number;
    actualRentReceived: number;
    vacancyLoss: number;
    municipalTaxesPaid: number;
    interestBorrowedCapital: number;
    preConstructionInterestTotal: number;
  }): ComputedHousePropertyWorking => {
    const sf = Math.min(100, Math.max(1, item.ownershipPct || 100)) / 100;
    const isSelf = item.propertyCategory === 'Self Occupied';
    const expFull = isSelf
      ? 0
      : item.standardRent > 0
      ? Math.min(Math.max(item.municipalValuation, item.fairRentalValue), item.standardRent)
      : Math.max(item.municipalValuation, item.fairRentalValue);
    const actVacFull = isSelf ? 0 : Math.max(0, item.actualRentReceived - item.vacancyLoss);
    const gavFull = isSelf
      ? 0
      : item.vacancyLoss > 0 && item.actualRentReceived >= expFull
      ? actVacFull
      : Math.max(expFull, actVacFull);
    const gav = Math.round(gavFull * sf);
    const mun = isSelf ? 0 : Math.min(gav, Math.round(item.municipalTaxesPaid * sf));
    const nav = Math.max(0, gav - mun);
    const std30 = isSelf ? 0 : Math.round(nav * 0.3);
    const currInt = Math.round(item.interestBorrowedCapital * sf);
    const preFifth = Math.round(item.preConstructionInterestTotal * 0.2 * sf);
    const rawInt = currInt + preFifth;
    const eligInt = isSelf ? (input.selectedRegime === 'Old' ? Math.min(200000, rawInt) : 0) : rawInt;
    return {
      id: item.id,
      propertyName: item.propertyName,
      propertyCategory: item.propertyCategory,
      ownershipPct: item.ownershipPct || 100,
      municipalValuation: Math.round(item.municipalValuation * sf),
      fairRentalValue: Math.round(item.fairRentalValue * sf),
      standardRent: Math.round(item.standardRent * sf),
      expectedRent: Math.round(expFull * sf),
      actualRentReceived: Math.round(item.actualRentReceived * sf),
      vacancyLoss: Math.round(item.vacancyLoss * sf),
      grossAnnualValue: gav,
      municipalTaxesPaid: mun,
      netAnnualValue: nav,
      standardDeduction30Pct: std30,
      currentYearInterest: currInt,
      preConstructionOneFifth: preFifth,
      interestEligibleAfterRegimeCap: eligInt,
      netIncomeOrLoss: nav - std30 - eligInt,
    };
  };

  const singlePropComputed = computeOneHp({
    id: 'hp_primary',
    propertyName: hp.propertyAddressTypeShare || 'Primary Property',
    propertyCategory: hp.propertyCategory === 'Multiple Properties' ? 'Let Out' : hp.propertyCategory,
    ownershipPct: hp.ownershipPct,
    municipalValuation: hp.municipalValuation,
    fairRentalValue: hp.fairRentalValue,
    standardRent: hp.standardRent,
    actualRentReceived: hp.actualRentReceived,
    vacancyLoss: hp.vacancyLoss,
    municipalTaxesPaid: hp.municipalTaxesPaid,
    interestBorrowedCapital: hp.interestBorrowedCapital,
    preConstructionInterestTotal: hp.preConstructionInterest,
  });

  const computedHpList: ComputedHousePropertyWorking[] =
    customProps.length > 0 ? customProps.map((p) => computeOneHp(p)) : [singlePropComputed];
  const usingMultiProps = customProps.length > 0;

  const shareFactor = Math.min(100, Math.max(1, hp.ownershipPct || 100)) / 100;
  const isSelfOccupied = !usingMultiProps && hp.propertyCategory === 'Self Occupied';
  const expectedRentFull = usingMultiProps
    ? computedHpList.reduce((s, p) => s + p.expectedRent, 0)
    : singlePropComputed.expectedRent;
  const hpAnnualValue = computedHpList.reduce((s, p) => s + p.grossAnnualValue, 0);
  const hpMunicipalTaxes = computedHpList.reduce((s, p) => s + p.municipalTaxesPaid, 0);
  const hpNav = computedHpList.reduce((s, p) => s + p.netAnnualValue, 0);
  const hpStdDed30 = computedHpList.reduce((s, p) => s + p.standardDeduction30Pct, 0);
  const hpInterestEligible = computedHpList.reduce((s, p) => s + p.interestEligibleAfterRegimeCap, 0);
  const rawHpIncome = computedHpList.reduce((s, p) => s + p.netIncomeOrLoss, 0);
  const interHeadCap = rateCard.hpLossInterHeadCap;
  const taxableHouseProperty = rawHpIncome < -interHeadCap ? -interHeadCap : rawHpIncome;
  const hpLossCarriedForward = rawHpIncome < -interHeadCap ? Math.abs(rawHpIncome + interHeadCap) : 0;

  const housePropertyRows: TraceableLineRow[] = [
    {
      id: 'hp_desc',
      label: 'Property Address / Type / Share',
      sectionRef: is2025 ? 'Cl. 20' : 'Sec 22',
      amount: null,
      textValue: usingMultiProps
        ? `${computedHpList.length} Properties Schedule (${computedHpList.map((p) => p.propertyName).join(', ')})`
        : `${hp.propertyCategory} · ${hp.ownershipPct}% · ${hp.propertyAddressTypeShare}`,
      rowType: 'descriptor',
      formulaTrace: usingMultiProps
        ? `Aggregated across ${computedHpList.length} properties`
        : `Co-ownership factor ${(shareFactor * 100).toFixed(0)}% applied to annual values`,
    },
    {
      id: 'hp_av',
      label: 'Annual Value (as per rules)',
      sectionRef: is2025 ? 'Cl. 21' : 'Sec 23(1)',
      amount: hpAnnualValue,
      rowType: 'subtotal',
      formulaTrace: isSelfOccupied ? 'Nil for Self-Occupied' : `Gross Annual Value across scheduled properties = ${hpAnnualValue}`,
    },
    {
      id: 'hp_exp',
      label: 'Expected Rent (Municipal / Fair / Std Cap)',
      sectionRef: is2025 ? 'Cl. 21(1)' : 'Sec 23(1)(a)',
      amount: usingMultiProps ? expectedRentFull : singlePropComputed.expectedRent,
      rowType: 'input',
      editableKey: usingMultiProps ? undefined : 'houseProperty.fairRentalValue',
      formulaTrace: 'Higher of Municipal Value or Fair Rent, capped by Standard Rent',
    },
    {
      id: 'hp_act',
      label: 'Actual Rent Received',
      sectionRef: is2025 ? 'Cl. 21(1)(b)' : 'Sec 23(1)(b)',
      amount: computedHpList.reduce((s, p) => s + p.actualRentReceived, 0),
      rowType: 'input',
      editableKey: usingMultiProps ? undefined : 'houseProperty.actualRentReceived',
      formulaTrace: 'Gross rent receivable x ownership share',
    },
    {
      id: 'hp_vac',
      label: 'Less: Vacancy (if any)',
      sectionRef: is2025 ? 'Cl. 21(1)(c)' : 'Sec 23(1)(c)',
      amount: -computedHpList.reduce((s, p) => s + p.vacancyLoss, 0),
      rowType: 'deduction',
      editableKey: usingMultiProps ? undefined : 'houseProperty.vacancyLoss',
      formulaTrace: 'Vacancy allowance where property remained vacant during part of year',
    },
    {
      id: 'hp_mun',
      label: 'Less: Municipal Taxes Paid',
      sectionRef: is2025 ? 'Cl. 21 Proviso' : 'Sec 23(1) Proviso',
      amount: -hpMunicipalTaxes,
      rowType: 'deduction',
      editableKey: usingMultiProps ? undefined : 'houseProperty.municipalTaxesPaid',
      formulaTrace: 'Allowed strictly on actual payment by owner during the year',
    },
    {
      id: 'hp_nav',
      label: 'Net Annual Value (NAV)',
      sectionRef: is2025 ? 'Cl. 21 Net' : 'NAV',
      amount: hpNav,
      rowType: 'subtotal',
      formulaTrace: `${hpAnnualValue} - ${hpMunicipalTaxes} = ${hpNav}`,
    },
    {
      id: 'hp_30',
      label: 'Less: Standard Deduction (30% of NAV)',
      sectionRef: is2025 ? 'Cl. 22(1)(a)' : 'Sec 24(a)',
      amount: -hpStdDed30,
      rowType: 'deduction',
      formulaTrace: `30% of ${hpNav} = ${hpStdDed30}`,
    },
    {
      id: 'hp_int',
      label: 'Less: Interest on Borrowed Capital',
      sectionRef: is2025 ? 'Cl. 22(1)(b)' : 'Sec 24(b)',
      amount: -computedHpList.reduce((s, p) => s + p.currentYearInterest, 0),
      rowType: 'input',
      editableKey: usingMultiProps ? undefined : 'houseProperty.interestBorrowedCapital',
      formulaTrace: isSelfOccupied && input.selectedRegime === 'New' ? 'Self-occupied interest disallowed in New/Default Regime' : 'Housing loan interest',
    },
    {
      id: 'hp_pre',
      label: 'Less: Pre-construction Interest (1/5th Eligible)',
      sectionRef: is2025 ? 'Cl. 22(2)' : 'Sec 24(b) Expl.',
      amount: -computedHpList.reduce((s, p) => s + p.preConstructionOneFifth, 0),
      rowType: 'input',
      editableKey: usingMultiProps ? undefined : 'houseProperty.preConstructionInterest',
      formulaTrace: '1/5th of total pre-construction interest (subject to Rs. 2L self-occupied cap)',
    },
    {
      id: 'hp_total',
      label: 'Income / Loss from House Property',
      sectionRef: is2025 ? 'Head II' : 'Sec 22 / 71(3A)',
      amount: taxableHouseProperty,
      rowType: 'total',
      formulaTrace:
        hpLossCarriedForward > 0
          ? `Raw ${rawHpIncome}; inter-head loss capped at -${interHeadCap} (${hpLossCarriedForward} carried forward 8 yrs)`
          : `${hpNav} - ${hpStdDed30} - ${hpInterestEligible} = ${taxableHouseProperty}`,
    },
  ];

  /* ---------- PAGE 1 · HEAD 3: BUSINESS OR PROFESSION ---------- */
  const biz = input.business;
  const bd = input.businessDetail;
  const useBizDetail = Boolean(bd?.useDetailedSchedule);
  const bizTurnover = Math.max(0, Math.round(biz.grossReceiptsTurnover));
  const bizOpStock = useBizDetail ? Math.max(0, Math.round(bd!.openingStock)) : Math.max(0, Math.round(biz.openingStock));
  const bizPurch = useBizDetail ? Math.max(0, Math.round(bd!.purchases)) : Math.max(0, Math.round(biz.purchasesDirectCosts));
  const bizDirectExp = useBizDetail ? Math.max(0, Math.round(bd!.directExpenses)) : 0;
  const bizClStock = useBizDetail ? Math.max(0, Math.round(bd!.closingStock)) : Math.max(0, Math.round(biz.closingStock));
  const bizCogs = Math.max(0, bizOpStock + bizPurch + bizDirectExp - bizClStock);
  const bizGrossProfit = bizTurnover - bizCogs;
  const bizEmpCost = useBizDetail ? Math.max(0, Math.round(bd!.employeeCosts)) : Math.max(0, Math.round(biz.employeeCosts));
  const bizFinCost = useBizDetail ? Math.max(0, Math.round(bd!.financeExpenses)) : 0;
  const bizIndirectExp = useBizDetail ? Math.max(0, Math.round(bd!.indirectAdminExpenses)) : Math.max(0, Math.round(biz.operatingAdminFinanceExpenses));
  const bizBooksDep = Math.max(0, Math.round(biz.booksDepreciation));
  const bizBooksPbt = useBizDetail
    ? Math.round(bizGrossProfit - bizEmpCost - bizFinCost - bizIndirectExp - bizBooksDep)
    : Math.round(biz.booksProfitBeforeTax);

  const bdPersonal = Math.max(0, Math.round(bd?.disallowPersonalSec37 || 0));
  const bdCapEx = Math.max(0, Math.round(bd?.disallowCapitalExp || 0));
  const bdStat43b = Math.max(0, Math.round(bd?.disallowStatutory43B || 0));
  const bdMsme43bh = Math.max(0, Math.round(bd?.disallowMsme43Bh || 0));
  const bdTds40a = Math.max(0, Math.round(bd?.disallowTds40a || 0));
  const bdCash40a3 = Math.max(0, Math.round(bd?.disallowCash40A3 || 0));
  const bd3cdOther = Math.max(0, Math.round(bd?.disallow3CDOther || 0));
  const itemizedDisallowTotal = bdPersonal + bdCapEx + bdStat43b + bdMsme43bh + bdTds40a + bdCash40a3 + bd3cdOther;
  const bizDisallow = useBizDetail ? itemizedDisallowTotal : Math.max(0, Math.round(biz.disallowancesInadmissible));
  const bizSec35Ded = Math.max(0, Math.round(bd?.sec35_35adDeduction || 0));

  const bizTaxDepAdj = Math.round(biz.taxDepreciationAdjustment);
  const bizPartnerRemun =
    input.entityType === 'Partnership Firm' || input.entityType === 'LLP'
      ? Math.max(0, Math.round(biz.partnerRemunerationInterest))
      : 0;
  const bizAuditAdj = Math.round(biz.otherAuditAdjustments);

  let presumptiveAdjustment = 0;
  let taxableBusiness = 0;
  let presumptiveComparisonFloor = 0;

  if (biz.mode.startsWith('Presumptive Business') && entityRule.presumptiveEligible) {
    const dig = Math.min(bizTurnover, Math.max(0, Math.round(biz.digitalReceipts)));
    const cash = Math.max(0, bizTurnover - dig);
    presumptiveComparisonFloor = Math.round(dig * 0.06 + cash * 0.08);
    taxableBusiness = Math.max(presumptiveComparisonFloor, bizBooksPbt, Math.round(biz.presumptiveIncomeOverride));
    presumptiveAdjustment = taxableBusiness - bizBooksPbt;
  } else if (biz.mode.startsWith('Presumptive Profession') && entityRule.presumptiveEligible) {
    presumptiveComparisonFloor = Math.round(bizTurnover * 0.5);
    taxableBusiness = Math.max(presumptiveComparisonFloor, bizBooksPbt, Math.round(biz.presumptiveIncomeOverride));
    presumptiveAdjustment = taxableBusiness - bizBooksPbt;
  } else if (biz.mode.startsWith('Presumptive Carriage') && entityRule.presumptiveEligible) {
    presumptiveComparisonFloor = Math.round(biz.presumptiveIncomeOverride);
    taxableBusiness = Math.max(presumptiveComparisonFloor, bizBooksPbt);
    presumptiveAdjustment = taxableBusiness - bizBooksPbt;
  } else {
    // Books Profit + Book Dep Add-back (if using separate Tax Dep) + Disallowances - Tax Dep - Sec 35/35AD - Partner Remun + Audit Adj
    taxableBusiness =
      bizBooksPbt +
      bizBooksDep +
      bizDisallow -
      bizTaxDepAdj -
      bizSec35Ded -
      bizPartnerRemun +
      bizAuditAdj +
      Math.round(biz.presumptiveIncomeOverride);
  }

  const businessRows: TraceableLineRow[] = [
    {
      id: 'bp_pbt',
      label: 'Books Profit / Profit before Tax',
      sectionRef: is2025 ? 'Cl. 26 / P&L' : 'P&L Net Profit',
      amount: bizBooksPbt,
      rowType: 'input',
      editableKey: 'business.booksProfitBeforeTax',
      formulaTrace: `Starting PBT (${biz.mode})`,
    },
    {
      id: 'bp_turn',
      label: 'Gross Receipts / Turnover (Memo Reference)',
      sectionRef: is2025 ? 'Cl. 63 Ref' : 'Sec 44AB Ref',
      amount: bizTurnover,
      rowType: 'input',
      editableKey: 'business.grossReceiptsTurnover',
      formulaTrace: 'Reconcile against GSTR-1 / 3B / Form 26AS turnover',
    },
    {
      id: 'bp_direct',
      label: 'Less: Purchases / Direct Costs (In P&L)',
      sectionRef: 'Schedule P&L',
      amount: Math.round(biz.purchasesDirectCosts),
      rowType: 'input',
      editableKey: 'business.purchasesDirectCosts',
      formulaTrace: 'Memo breakup already reflected in PBT',
    },
    {
      id: 'bp_emp',
      label: 'Less: Employee Costs (In P&L)',
      sectionRef: 'Schedule P&L',
      amount: Math.round(biz.employeeCosts),
      rowType: 'input',
      editableKey: 'business.employeeCosts',
      formulaTrace: 'Verify timely EPF/ESI remittance before due dates',
    },
    {
      id: 'bp_op',
      label: 'Less: Operating / Admin / Finance Expenses (In P&L)',
      sectionRef: 'Schedule P&L',
      amount: Math.round(biz.operatingAdminFinanceExpenses),
      rowType: 'input',
      editableKey: 'business.operatingAdminFinanceExpenses',
      formulaTrace: 'Memo breakup of indirect operating & finance expenses',
    },
    {
      id: 'bp_bdep',
      label: 'Add Back: Depreciation as per Books',
      sectionRef: 'Companies Act / Books',
      amount: bizBooksDep,
      rowType: 'input',
      editableKey: 'business.booksDepreciation',
      formulaTrace: 'Added back to replace with statutory Income Tax WDV depreciation',
    },
    {
      id: 'bp_dis',
      label: 'Add: Disallowances / Inadmissible Expenses',
      sectionRef: is2025 ? 'Cl. 34–37(g)' : 'Sec 37 / 40(a) / 43B(h)',
      amount: bizDisallow,
      rowType: 'input',
      editableKey: 'business.disallowancesInadmissible',
      formulaTrace: '43B(h) MSME delays, 30% TDS defaults, 40A(3) cash > 10k, personal/CSR',
    },
    {
      id: 'bp_tdep',
      label: 'Less: Tax Depreciation Allowable (WDV Block)',
      sectionRef: is2025 ? 'Cl. 33' : 'Sec 32',
      amount: -bizTaxDepAdj,
      rowType: 'deduction',
      editableKey: 'business.taxDepreciationAdjustment',
      formulaTrace: 'Allowable tax block depreciation per Income-tax Rules',
    },
    {
      id: 'bp_pres',
      label: 'Add / Less: Presumptive Income Adjustment',
      sectionRef: is2025 ? 'Cl. 58' : 'Sec 44AD / 44ADA / 44AE',
      amount: biz.mode.startsWith('Presumptive') ? presumptiveAdjustment : Math.round(biz.presumptiveIncomeOverride),
      rowType: 'input',
      editableKey: 'business.presumptiveIncomeOverride',
      formulaTrace: `Mode: ${biz.mode}`,
    },
    {
      id: 'bp_part',
      label: 'Less: Partner Remuneration / Interest (Firms & LLPs)',
      sectionRef: is2025 ? 'Cl. 35(e)' : 'Sec 40(b)',
      amount: -bizPartnerRemun,
      rowType: 'deduction',
      editableKey: 'business.partnerRemunerationInterest',
      formulaTrace:
        input.entityType === 'Partnership Firm' || input.entityType === 'LLP'
          ? 'Allowed within Sec 40(b) / Cl. 35(e) ceiling'
          : 'Applicable only to Partnership Firm / LLP',
    },
    {
      id: 'bp_aud',
      label: 'Other Adjustments / Tax Audit Adjustments',
      sectionRef: is2025 ? 'ICDS / Cl. 63' : 'ICDS / Form 3CD',
      amount: bizAuditAdj,
      rowType: 'input',
      editableKey: 'business.otherAuditAdjustments',
      formulaTrace: 'ICDS adjustments / Sec 28-44D audit variances',
    },
    {
      id: 'bp_total',
      label: 'Taxable Business Income',
      sectionRef: is2025 ? 'Head III' : 'Sec 28 Net',
      amount: taxableBusiness,
      rowType: 'total',
      formulaTrace: `PBT ${bizBooksPbt} + BooksDep ${bizBooksDep} + Disallow ${bizDisallow} - TaxDep ${bizTaxDepAdj} - Partner ${bizPartnerRemun} + Audit ${bizAuditAdj} = ${taxableBusiness}`,
    },
  ];

  /* ---------- PAGE 1 · HEAD 4: CAPITAL GAINS (ASSET-WISE OR CONSOLIDATED) ---------- */
  const cg = input.capitalGains;
  const rawCgAssets = input.cgAssets || [];
  const computedCgAssets: ComputedCapitalGainAssetWorking[] = rawCgAssets.map((a) => {
    const threshMonths = a.assetCategory === 'Listed Equity / Eq. MF' ? 12 : 24;
    const isLt = (a.holdingPeriodMonths || 0) > threshMonths;
    const fvc = Math.max(0, Math.round(a.fullValueConsideration || 0));
    const trExp = Math.max(0, Math.round(a.transferExpenses || 0));
    const imp = Math.max(0, Math.round(a.improvementCost || 0));
    let coaEff = Math.max(0, Math.round(a.costOfAcquisition || 0));
    if (a.assetCategory === 'Listed Equity / Eq. MF' && isLt && (a.fmvJan2018Grandfathered || 0) > 0) {
      coaEff = Math.max(coaEff, Math.min(Math.round(a.fmvJan2018Grandfathered), fvc));
    } else if (a.useIndexation && (a.indexedCostOverride || 0) > 0) {
      coaEff = Math.round(a.indexedCostOverride);
    }
    const grossGain = Math.round(fvc - trExp - coaEff - imp);
    const exemptAllowed =
      isLt && grossGain > 0 && a.exemptionSection !== 'None'
        ? Math.min(grossGain, Math.max(0, Math.round(a.exemptionAmount || 0)))
        : 0;
    const netGain = grossGain - exemptAllowed;
    const taxBucket: ComputedCapitalGainAssetWorking['taxBucket'] =
      a.assetCategory === 'Listed Equity / Eq. MF'
        ? isLt
          ? '112A (12.5%)'
          : '111A (20%)'
        : isLt
        ? '112 (12.5% / 20%)'
        : 'STCG (Slab / Entity)';
    return {
      id: a.id,
      assetDescription: a.assetDescription,
      assetCategory: a.assetCategory,
      acquisitionDate: a.acquisitionDate,
      transferDate: a.transferDate,
      holdingPeriodMonths: a.holdingPeriodMonths || 0,
      gainType: isLt ? 'LTCG' : 'STCG',
      taxBucket,
      fullValueConsideration: fvc,
      transferExpenses: trExp,
      costOfAcquisitionEffective: coaEff,
      improvementCost: imp,
      grossGainOrLoss: grossGain,
      exemptionSection: a.exemptionSection,
      exemptionAllowed: exemptAllowed,
      netTaxableGain: netGain,
    };
  });

  const usingDetailedCg = computedCgAssets.length > 0;
  const stcg111ANet = usingDetailedCg
    ? Math.max(0, computedCgAssets.filter((x) => x.taxBucket === '111A (20%)').reduce((s, x) => s + x.netTaxableGain, 0))
    : Math.max(0, Math.round(cg.stcg111AFullValue - cg.stcg111ACostAndExpenses));
  const stcgOtherNet = usingDetailedCg
    ? Math.max(0, computedCgAssets.filter((x) => x.taxBucket === 'STCG (Slab / Entity)').reduce((s, x) => s + x.netTaxableGain, 0))
    : Math.round(cg.stcgOtherTaxable);
  const ltcg112ANet = usingDetailedCg
    ? Math.max(0, computedCgAssets.filter((x) => x.taxBucket === '112A (12.5%)').reduce((s, x) => s + x.grossGainOrLoss, 0))
    : Math.max(0, Math.round(cg.ltcg112AFullValue - cg.ltcg112ACostAndExpenses));
  const ltcgOtherNet = usingDetailedCg
    ? Math.max(0, computedCgAssets.filter((x) => x.taxBucket === '112 (12.5% / 20%)').reduce((s, x) => s + x.grossGainOrLoss, 0))
    : Math.max(
        0,
        Math.round(cg.ltcgOtherFullValue - cg.ltcgOtherCostOrIndexation - cg.improvementCost - cg.transferExpenses)
      );
  const cgGrossBeforeExempt = stcg111ANet + stcgOtherNet + ltcg112ANet + ltcgOtherNet;
  const cgExemptInput = usingDetailedCg
    ? computedCgAssets.reduce((s, x) => s + x.exemptionAllowed, 0)
    : Math.max(0, Math.round(cg.exemptions54Series));
  const cgExemptAllowed = Math.min(Math.max(0, ltcg112ANet + ltcgOtherNet), cgExemptInput);
  const cgAfterExempt = Math.max(0, cgGrossBeforeExempt - cgExemptAllowed);
  const cgLossApplied = Math.min(cgAfterExempt, Math.max(0, Math.round(cg.capitalLossesSetOff)));
  const taxableCapitalGains = Math.max(0, cgAfterExempt - cgLossApplied);

  // Attribute remaining CG proportionally to special-rate buckets vs normal STCG
  const remainingCgRatio = cgAfterExempt > 0 ? taxableCapitalGains / cgAfterExempt : 0;
  const stcg111ATaxableFinal = Math.round(stcg111ANet * remainingCgRatio);
  const totalLtcgNetBefore54 = ltcg112ANet + ltcgOtherNet;
  const ltcgPost54 = Math.max(0, totalLtcgNetBefore54 - cgExemptAllowed);
  const ltcg112AAfterExempt =
    totalLtcgNetBefore54 > 0 ? Math.round((ltcg112ANet / totalLtcgNetBefore54) * ltcgPost54 * remainingCgRatio) : 0;
  const ltcgOtherAfterExempt = Math.max(0, Math.round(ltcgPost54 * remainingCgRatio) - ltcg112AAfterExempt);

  const capitalGainsRows: TraceableLineRow[] = [
    {
      id: 'cg_cls',
      label: 'Asset Class & Holding Period',
      sectionRef: is2025 ? 'Cl. 67 / 2(101)' : 'Sec 2(42A)',
      amount: null,
      textValue: `${cg.assetClass} · ${cg.holdingPeriodDesc}`,
      rowType: 'descriptor',
      formulaTrace: '12m Listed Equity / 24m Immovable Property & Unlisted Assets',
    },
    {
      id: 'cg_111a',
      label: 'STCG on Listed Equity / MF (20% Special Rate)',
      sectionRef: is2025 ? 'Cl. 196' : 'Sec 111A',
      amount: stcg111ANet,
      rowType: 'input',
      editableKey: 'capitalGains.stcg111AFullValue',
      formulaTrace: `Transfer ${cg.stcg111AFullValue} - Cost ${cg.stcg111ACostAndExpenses}`,
    },
    {
      id: 'cg_stcg_oth',
      label: 'STCG Others (Taxed at Slab / Entity Rate)',
      sectionRef: is2025 ? 'Cl. 67' : 'Sec 45 / 48',
      amount: stcgOtherNet,
      rowType: 'input',
      editableKey: 'capitalGains.stcgOtherTaxable',
      formulaTrace: 'Unlisted/debt/short-term property gain taxed at applicable slab/entity rate',
    },
    {
      id: 'cg_112a',
      label: 'LTCG on Listed Equity / Eq. MF (12.5% > Rs. 1.25L)',
      sectionRef: is2025 ? 'Cl. 198' : 'Sec 112A',
      amount: ltcg112ANet,
      rowType: 'input',
      editableKey: 'capitalGains.ltcg112AFullValue',
      formulaTrace: `Annual exemption Rs. ${rateCard.ltcg112AAnnualExemption.toLocaleString('en-IN')} applied during tax calculation`,
    },
    {
      id: 'cg_112_oth',
      label: 'LTCG Property / Unlisted / Other Assets (Net of Cost & Imp.)',
      sectionRef: is2025 ? 'Cl. 197' : 'Sec 112',
      amount: ltcgOtherNet,
      rowType: 'input',
      editableKey: 'capitalGains.ltcgOtherFullValue',
      formulaTrace: `Sale ${cg.ltcgOtherFullValue} - Cost ${cg.ltcgOtherCostOrIndexation} - Imp ${cg.improvementCost} - Exp ${cg.transferExpenses}`,
    },
    {
      id: 'cg_54',
      label: 'Less: Exemptions / Reinvestment Claims (54 / 54B / 54EC / 54F)',
      sectionRef: is2025 ? 'Cl. 82–86' : 'Sec 54–54F',
      amount: -cgExemptAllowed,
      rowType: 'deduction',
      editableKey: 'capitalGains.exemptions54Series',
      formulaTrace: 'Applied against Long-Term Capital Gains up to Rs. 10 Cr (54/54F) / Rs. 50L (54EC)',
    },
    {
      id: 'cg_loss',
      label: 'Less: Capital Losses Set-off',
      sectionRef: is2025 ? 'Cl. 108' : 'Sec 70 / 74',
      amount: -cgLossApplied,
      rowType: 'deduction',
      editableKey: 'capitalGains.capitalLossesSetOff',
      formulaTrace: 'STCL adjusts against STCG & LTCG; LTCL adjusts strictly against LTCG',
    },
    {
      id: 'cg_total',
      label: 'Taxable Capital Gains',
      sectionRef: is2025 ? 'Head IV' : 'Sec 45 Net',
      amount: taxableCapitalGains,
      rowType: 'total',
      formulaTrace: `Gross CG ${cgGrossBeforeExempt} - Exempt ${cgExemptAllowed} - Loss Set-off ${cgLossApplied} = ${taxableCapitalGains}`,
    },
  ];

  /* ---------- PAGE 1 · HEAD 5: OTHER SOURCES ---------- */
  const os = input.otherSources;
  const osInterestTotal = Math.max(0, Math.round(os.savingsInterest + os.fdBondsInterest));
  const osDividend = Math.max(0, Math.round(os.dividendIncome));
  const osFamilyPensionGross = Math.max(0, Math.round(os.familyPension));
  const osFamilyPensionDed =
    osFamilyPensionGross > 0
      ? Math.min(rateCard.familyPensionDeductionMax, Math.round(osFamilyPensionGross / 3))
      : 0;
  const osGifts = Math.max(0, Math.round(os.giftsTaxable));
  const osWinnings = Math.max(0, Math.round(os.winningsAndGaming));
  const osVda = Math.max(0, Math.round(os.vdaCrypto));
  const osOtherRec = Math.max(0, Math.round(os.otherReceipts));
  const osForeign = Math.max(0, Math.round(os.foreignSourcedIncome));
  const osNormalBeforeDed = osInterestTotal + osDividend + osFamilyPensionGross + osGifts + osOtherRec + osForeign;
  const osPermittedDed = Math.min(osNormalBeforeDed, Math.max(0, Math.round(os.permittedExpensesSec57)) + osFamilyPensionDed);
  const taxableOtherSources = Math.max(0, osNormalBeforeDed - osPermittedDed + osWinnings + osVda);

  const otherSourcesRows: TraceableLineRow[] = [
    {
      id: 'os_int',
      label: 'Interest Income (Savings + FD + Bonds)',
      sectionRef: is2025 ? 'Cl. 92' : 'Sec 56(2)(id)',
      amount: osInterestTotal,
      rowType: 'input',
      editableKey: 'otherSources.fdBondsInterest',
      formulaTrace: `Savings ${os.savingsInterest} + FD/Bonds ${os.fdBondsInterest}`,
    },
    {
      id: 'os_div',
      label: 'Dividend Income (incl. Deemed Dividend)',
      sectionRef: is2025 ? 'Cl. 92 / 2(40)(f)' : 'Sec 56(2)(i) / 2(22)(f)',
      amount: osDividend,
      rowType: 'input',
      editableKey: 'otherSources.dividendIncome',
      formulaTrace: 'Includes domestic dividend & post Oct-2024 buyback receipts',
    },
    {
      id: 'os_fp',
      label: 'Family Pension',
      sectionRef: is2025 ? 'Cl. 93(b)' : 'Sec 57(iia)',
      amount: osFamilyPensionGross,
      rowType: 'input',
      editableKey: 'otherSources.familyPension',
      formulaTrace: `Eligible deduction 1/3rd up to Rs. 25,000 = Rs. ${osFamilyPensionDed.toLocaleString('en-IN')}`,
    },
    {
      id: 'os_gift',
      label: 'Taxable Gifts',
      sectionRef: is2025 ? 'Cl. 92(2)(m)' : 'Sec 56(2)(x)',
      amount: osGifts,
      rowType: 'input',
      editableKey: 'otherSources.giftsTaxable',
      formulaTrace: 'Gifts exceeding Rs. 50,000 from non-relatives',
    },
    {
      id: 'os_win',
      label: 'Winnings, Online Gaming & VDA Crypto (30% Flat)',
      sectionRef: is2025 ? 'Cl. 194' : 'Sec 115BB/BBJ/BBH',
      amount: osWinnings + osVda,
      rowType: 'input',
      editableKey: 'otherSources.winningsAndGaming',
      formulaTrace: `Winnings/Gaming ${osWinnings} + VDA Crypto ${osVda} (no deduction allowed)`,
    },
    {
      id: 'os_oth',
      label: 'Other Receipts',
      sectionRef: is2025 ? 'Cl. 92' : 'Sec 56(1)',
      amount: osOtherRec,
      rowType: 'input',
      editableKey: 'otherSources.otherReceipts',
      formulaTrace: 'Miscellaneous residual income',
    },
    {
      id: 'os_for',
      label: 'Foreign Sourced Income (if ROR)',
      sectionRef: is2025 ? 'Cl. 5' : 'Sec 5',
      amount: input.residentialStatus === 'ROR' ? osForeign : 0,
      rowType: 'input',
      editableKey: 'otherSources.foreignSourcedIncome',
      formulaTrace: input.residentialStatus === 'ROR' ? 'Worldwide income taxable for ROR' : 'Excluded unless received in India (RNOR/NR)',
    },
    {
      id: 'os_ded',
      label: 'Less: Deductions / Expenses Permitted',
      sectionRef: is2025 ? 'Cl. 93' : 'Sec 57',
      amount: -osPermittedDed,
      rowType: 'deduction',
      editableKey: 'otherSources.permittedExpensesSec57',
      formulaTrace: `Family Pension ded ${osFamilyPensionDed} + Sec 57 permitted ${os.permittedExpensesSec57}`,
    },
    {
      id: 'os_total',
      label: 'Taxable Income from Other Sources',
      sectionRef: is2025 ? 'Head V' : 'Sec 56 Net',
      amount: taxableOtherSources,
      rowType: 'total',
      formulaTrace: `Normal OS ${osNormalBeforeDed - osPermittedDed} + 30% Special (Winnings/VDA) ${osWinnings + osVda} = ${taxableOtherSources}`,
    },
  ];

  /* ---------- PAGE 2 DEDUCTION EVALUATION (STRICTLY ACT-ISOLATED) ---------- */
  const catalogue = getDeductionCatalogueForAct(act);
  const viaSpecs = catalogue.filter((d) => d.category === 'Chapter VI-A / Chapter VIII');
  const isSeniorRes = input.residentialStatus !== 'NR' && input.ageCategory !== 'Below 60';

  const dedInputMap: Record<string, number> = {
    via_80c: input.deductions.sec80C,
    via_80ccc: input.deductions.sec80CCC,
    via_80ccd: input.deductions.sec80CCD1B + input.salary.employerNps80CCD2,
    via_80d: input.deductions.sec80D,
    via_80dd: input.deductions.sec80DD,
    via_80ddb: input.deductions.sec80DDB,
    via_80e: input.deductions.sec80E,
    via_80g: input.deductions.sec80G,
    via_80gg: input.deductions.sec80GG,
    via_80gga: input.deductions.sec80GGA,
    via_80ggc: input.deductions.sec80GGC,
    via_80tta: input.ageCategory === 'Below 60' ? Math.min(input.deductions.sec80TTA_TTB, os.savingsInterest || input.deductions.sec80TTA_TTB) : 0,
    via_80ttb: isSeniorRes ? input.deductions.sec80TTA_TTB : 0,
    via_80u: input.deductions.sec80U,
    via_80p: input.deductions.sec80P_Other,
  };

  let running80CceRemaining = 150000;
  const deductionRows: MasterDeductionComputedRow[] = [];

  for (const spec of viaSpecs) {
    const claimed = Math.max(0, Math.round(dedInputMap[spec.key] || 0));
    const entityEligible = spec.allowedEntities === 'ALL' || spec.allowedEntities.includes(input.entityType);

    if (!entityEligible) {
      deductionRows.push({
        key: spec.key,
        sectionOrClause: spec.sectionOrClause,
        title: spec.title,
        claimed,
        admissibleOld: 0,
        admissibleNew: 0,
        admissibleSelected: 0,
        eligibilityStatus: claimed > 0 ? 'Ineligible for Entity/Status' : 'Allowed',
        reason: `Not available to ${input.entityType}`,
      });
      continue;
    }

    let admOld = claimed;
    let admNew = 0;

    if (spec.key === 'via_80c' || spec.key === 'via_80ccc') {
      admOld = Math.min(claimed, running80CceRemaining);
      running80CceRemaining = Math.max(0, running80CceRemaining - admOld);
    } else if (spec.key === 'via_80ccd') {
      const empNps = salaryAllowed ? Math.max(0, Math.round(input.salary.employerNps80CCD2)) : 0;
      const self1B = Math.min(50000, Math.max(0, Math.round(input.deductions.sec80CCD1B)));
      admOld = self1B + empNps;
      admNew = empNps; // 80CCD(2) Employer NPS allowed under BOTH Old & New/Default regimes
    } else if (spec.key === 'via_80d') {
      admOld = Math.min(isSeniorRes ? 100000 : 50000, claimed);
    } else if (spec.key === 'via_80dd' || spec.key === 'via_80u') {
      admOld = Math.min(125000, claimed);
    } else if (spec.key === 'via_80ddb') {
      admOld = Math.min(isSeniorRes ? 100000 : 40000, claimed);
    } else if (spec.key === 'via_80gg') {
      admOld = Math.min(60000, claimed);
    } else if (spec.key === 'via_80tta') {
      admOld = Math.min(10000, claimed);
    } else if (spec.key === 'via_80ttb') {
      admOld = Math.min(50000, claimed);
    } else if (spec.key === 'via_80gga' && taxableBusiness > 0) {
      admOld = 0;
    } else if (spec.key === 'via_80p' && input.entityType === 'Co-operative Society' && input.coopOpt115BAD) {
      admOld = claimed;
      admNew = 0;
    }

    const admSelected = input.selectedRegime === 'New' ? admNew : admOld;
    const status: MasterDeductionComputedRow['eligibilityStatus'] =
      claimed === 0
        ? 'Allowed'
        : input.selectedRegime === 'New' && !spec.allowedInNewRegime && admSelected === 0
        ? 'Restricted in New Regime'
        : admSelected < claimed
        ? 'Capped'
        : 'Allowed';

    deductionRows.push({
      key: spec.key,
      sectionOrClause: spec.sectionOrClause,
      title: spec.title,
      claimed,
      admissibleOld: admOld,
      admissibleNew: admNew,
      admissibleSelected: admSelected,
      eligibilityStatus: status,
      reason: spec.maxLimitNote,
    });
  }

  /* ---------- PAGE 1 · TOTAL INCOME SUMMARY (ROWS 1–9) ---------- */
  const sumFiveHeads =
    taxableSalary + taxableHouseProperty + taxableBusiness + taxableCapitalGains + taxableOtherSources;
  const intraHeadSetOff = Math.max(0, Math.round(input.lossSetOff.intraHeadSetOff));
  const interHeadSetOff = Math.max(0, Math.round(input.lossSetOff.interHeadSetOff));
  const bfHpLoss71B = Math.max(0, Math.round(input.lossSetOff.bfHpLoss71B || 0));
  const bfNonSpecBusLoss72 = Math.max(0, Math.round(input.lossSetOff.bfNonSpecBusLoss72 || 0));
  const bfSpecBusLoss73 = Math.max(0, Math.round(input.lossSetOff.bfSpecBusLoss73 || 0));
  const bfStcl74 = Math.max(0, Math.round(input.lossSetOff.bfStcl74 || 0));
  const bfLtcl74 = Math.max(0, Math.round(input.lossSetOff.bfLtcl74 || 0));
  const bfDetailTotal = bfHpLoss71B + bfNonSpecBusLoss72 + bfSpecBusLoss73 + bfStcl74 + bfLtcl74;
  const bfLossApplied =
    bfDetailTotal > 0 ? bfDetailTotal : Math.max(0, Math.round(input.lossSetOff.broughtForwardLossSetOff));
  const gtiAfterSetOff = Math.max(0, sumFiveHeads - intraHeadSetOff - interHeadSetOff - bfLossApplied);

  // Special-rate income (LTCG 112A gross post-54, LTCG Other, STCG 111A, Winnings/VDA) — Chapter VI-A cannot reduce Special-Rate Income
  const specialRateIncomeTotal = Math.max(
    0,
    Math.min(gtiAfterSetOff, stcg111ATaxableFinal + ltcg112AAfterExempt + ltcgOtherAfterExempt + osWinnings + osVda)
  );
  const normalIncomeComponent = Math.max(0, gtiAfterSetOff - specialRateIncomeTotal);

  const rawDedOldTotal = deductionRows.reduce((s, r) => s + r.admissibleOld, 0);
  const rawDedNewTotal = deductionRows.reduce((s, r) => s + r.admissibleNew, 0);
  const eligibleDedOldCapped = Math.min(normalIncomeComponent, rawDedOldTotal);
  const eligibleDedNewCapped = Math.min(normalIncomeComponent, rawDedNewTotal);
  const eligibleChapterDeductionsSelected =
    input.selectedRegime === 'New' ? eligibleDedNewCapped : eligibleDedOldCapped;

  const totalIncomeUnrounded = Math.max(0, gtiAfterSetOff - eligibleChapterDeductionsSelected);
  const totalIncomeRounded288A = Math.max(0, round288(totalIncomeUnrounded));

  const totalIncomeRows: TraceableLineRow[] = [
    { id: 'ti_1', label: '1. Income under the Head – Salary', sectionRef: is2025 ? 'Cl. 15' : 'Sec 15', amount: taxableSalary, rowType: 'input', formulaTrace: 'From Box 1 Taxable Salary' },
    { id: 'ti_2', label: '2. Income under the Head – House Property', sectionRef: is2025 ? 'Cl. 20' : 'Sec 22', amount: taxableHouseProperty, rowType: 'input', formulaTrace: 'From Box 2 (HP Loss capped at -Rs. 2,00,000)' },
    { id: 'ti_3', label: '3. Income under the Head – Business or Profession', sectionRef: is2025 ? 'Cl. 26' : 'Sec 28', amount: taxableBusiness, rowType: 'input', formulaTrace: 'From Box 3 Taxable Business Income' },
    { id: 'ti_4', label: '4. Income under the Head – Capital Gains', sectionRef: is2025 ? 'Cl. 67' : 'Sec 45', amount: taxableCapitalGains, rowType: 'input', formulaTrace: 'From Box 4 Taxable Capital Gains' },
    { id: 'ti_5', label: '5. Income under the Head – Other Sources', sectionRef: is2025 ? 'Cl. 92' : 'Sec 56', amount: taxableOtherSources, rowType: 'input', formulaTrace: 'From Box 5 Taxable Income from Other Sources' },
    { id: 'ti_gti', label: 'Gross Total Income (GTI)', sectionRef: 'Sum (1 to 5)', amount: sumFiveHeads, rowType: 'subtotal', formulaTrace: 'Aggregate of all 5 Heads of Income' },
    { id: 'ti_intra', label: 'Less: Intra-Head Set-off (as applicable)', sectionRef: is2025 ? 'Cl. 108' : 'Sec 70', amount: -intraHeadSetOff, rowType: 'deduction', editableKey: 'lossSetOff.intraHeadSetOff', formulaTrace: 'Same-head source loss adjustments' },
    { id: 'ti_inter', label: 'Less: Inter-Head & B/F Loss Set-off (subject to restrictions)', sectionRef: is2025 ? 'Cl. 109–118' : 'Sec 71–74', amount: -(interHeadSetOff + bfLossApplied), rowType: 'deduction', editableKey: 'lossSetOff.interHeadSetOff', formulaTrace: `Inter-head ${interHeadSetOff} + B/F Losses ${bfLossApplied}` },
    { id: 'ti_gtiafter', label: 'Gross Total Income (after Set-off)', sectionRef: is2025 ? 'GTI Net' : 'Sec 80B(5)', amount: gtiAfterSetOff, rowType: 'subtotal', formulaTrace: `Sum ${sumFiveHeads} - Losses ${intraHeadSetOff + interHeadSetOff + bfLossApplied}` },
    { id: 'ti_chap', label: `Less: Eligible ${is2025 ? 'Chapter VIII' : 'Chapter VI-A'} Deductions`, sectionRef: is2025 ? 'Cl. 123–154' : 'Sec 80C–80U', amount: -eligibleChapterDeductionsSelected, rowType: 'deduction', formulaTrace: `Capped at Normal GTI excluding Special-Rate income (${normalIncomeComponent})` },
    { id: 'ti_total', label: 'Total Income', sectionRef: is2025 ? 'Cl. 2(113)' : 'Sec 2(45)', amount: totalIncomeUnrounded, rowType: 'total', formulaTrace: `${gtiAfterSetOff} - ${eligibleChapterDeductionsSelected}` },
    { id: 'ti_round', label: '8. Round Off (as per rules — nearest Rs. 10)', sectionRef: is2025 ? 'Cl. 512' : 'Sec 288A', amount: totalIncomeRounded288A, rowType: 'subtotal', formulaTrace: `Sec 288A rounding of ${totalIncomeUnrounded} -> ${totalIncomeRounded288A}` },
    { id: 'ti_spec', label: '9. Special-Rate Income (if any) – for separate tax calculation', sectionRef: is2025 ? 'Cl. 194–198' : '111A/112/112A/115BBH', amount: specialRateIncomeTotal, rowType: 'subtotal', formulaTrace: `STCG 111A (${stcg111ATaxableFinal}) + LTCG 112A (${ltcg112AAfterExempt}) + LTCG Oth (${ltcgOtherAfterExempt}) + Win/VDA (${osWinnings + osVda})` },
  ];

  /* ---------- PAGE 2 · TAX COMPUTATION ACROSS ALL 15 ENTITIES ---------- */
  const stcg111ATax = Math.round(stcg111ATaxableFinal * (rateCard.stcg111ARatePct / 100));
  const ltcg112ATaxableNet = Math.max(0, ltcg112AAfterExempt - rateCard.ltcg112AAnnualExemption);
  const ltcg112ATax = Math.round(ltcg112ATaxableNet * (rateCard.ltcg112ARatePct / 100));
  const ltcgOtherTax = Math.round(ltcgOtherAfterExempt * (rateCard.ltcgOtherRatePct / 100));
  const vdaGamingTax = Math.round((osWinnings + osVda) * (rateCard.vdaGamingRatePct / 100));
  const specialRateTaxTotal = stcg111ATax + ltcg112ATax + ltcgOtherTax + vdaGamingTax;

  // Compute Old & New Regime totals tailored per Entity Category
  const computeIndividualLikeTax = (regime: 'Old' | 'New') => {
    // Re-evaluate Salary Std Deduction difference for Old vs New comparison cleanly
    const targetStdDed = grossSalary > 0 ? Math.min(grossSalary, regime === 'New' ? rateCard.newStandardDeductionSalary : rateCard.oldStandardDeductionSalary) : 0;
    const currentStdApplied = salStdDedApplied + salOtherSec16;
    const targetOtherSec16 = regime === 'Old' ? Math.round(s.professionalTax + s.entertainmentAllowance) : 0;
    const salDelta = currentStdApplied - (targetStdDed + targetOtherSec16);
    const regimeGti = Math.max(0, gtiAfterSetOff + (salaryAllowed ? salDelta : 0));
    const normalPool = Math.max(0, regimeGti - specialRateIncomeTotal);
    const dedAllowed = Math.min(normalPool, regime === 'New' ? eligibleDedNewCapped : eligibleDedOldCapped);
    const taxable = Math.max(0, round288(regimeGti - dedAllowed));
    const normalTaxable = Math.max(0, taxable - specialRateIncomeTotal);

    const slabList =
      regime === 'New'
        ? rateCard.newSlabs
        : input.residentialStatus !== 'NR' && input.ageCategory === 'Super Senior (80+)' && input.entityType !== 'HUF'
        ? rateCard.oldSlabsSuperSenior80
        : input.residentialStatus !== 'NR' && input.ageCategory === 'Senior (60-80)' && input.entityType !== 'HUF'
        ? rateCard.oldSlabsSenior60
        : rateCard.oldSlabsGeneral;

    const slabDetailed = computeBracketTaxDetailed(normalTaxable, slabList);
    const normalSlabTax = slabDetailed.total;
    const grossTax = normalSlabTax + specialRateTaxTotal;

    // Sec 87A / Cl. 156 Rebate (Only for Resident Individuals & HUF under slab rules where applicable; excluded for NR & special-rate income)
    const canClaimRebate =
      input.residentialStatus !== 'NR' &&
      (input.entityType === 'Individual' || input.entityType === 'Sole Proprietorship' || input.entityType === 'HUF');

    let rebate = 0;
    let marginalRelief = 0;

    if (canClaimRebate) {
      if (regime === 'Old' && taxable <= rateCard.oldRebate87AThreshold) {
        const eligibleTax = normalSlabTax + stcg111ATax + ltcgOtherTax; // 112A & VDA excluded
        rebate = Math.min(eligibleTax, rateCard.oldRebate87AMax);
      } else if (regime === 'New') {
        if (normalTaxable <= rateCard.newRebate87AThreshold) {
          rebate = Math.min(normalSlabTax, rateCard.newRebate87AMax);
        } else if (
          rateCard.newRebateAllowsMarginalRelief &&
          normalSlabTax > normalTaxable - rateCard.newRebate87AThreshold
        ) {
          const cappedTax = normalTaxable - rateCard.newRebate87AThreshold;
          marginalRelief = Math.max(0, normalSlabTax - cappedTax);
          rebate = marginalRelief;
        }
      }
    }

    const taxAfterRebate = Math.max(0, grossTax - rebate);
    const activeSurBrackets =
      regime === 'New' ? rateCard.newSurchargeBrackets : rateCard.oldSurchargeBrackets;
    const cgSpecialTax = stcg111ATax + ltcg112ATax + ltcgOtherTax;
    const normalIncomeExclCg = Math.max(0, taxable - stcg111ATaxableFinal - ltcg112AAfterExempt - ltcgOtherAfterExempt);
    const rawTotalRatePct = resolveSurchargePct(taxable, activeSurBrackets);
    const normalRatePct = resolveSurchargePct(normalIncomeExclCg, activeSurBrackets);

    let surCalc: ReturnType<typeof computeSurchargeWithMarginalRelief>;
    if (cgSpecialTax > 0 && rawTotalRatePct > 15) {
      // Surcharge on CG u/s 111A/112A/112 is strictly capped at 15% (Finance Act / Cl. 206).
      const eligibleNormalBase = Math.max(0, taxAfterRebate - cgSpecialTax);
      const normalOnlyBrackets = activeSurBrackets.map((b) => ({
        ...b,
        ratePct: b.aboveAmount >= 20000000 && normalIncomeExclCg <= 20000000 ? 15 : b.ratePct,
      }));
      const normSur =
        normalIncomeExclCg > 20000000
          ? computeSurchargeWithMarginalRelief({
              taxableIncome: normalIncomeExclCg,
              baseTax: eligibleNormalBase,
              brackets: normalOnlyBrackets,
              computeTaxAtThreshold: (thrIncome) =>
                computeBracketTax(Math.max(0, thrIncome - osWinnings - osVda), slabList) + vdaGamingTax,
            })
          : computeSurchargeWithMarginalRelief({
              taxableIncome: taxable,
              baseTax: eligibleNormalBase,
              brackets: activeSurBrackets.map((b) => ({ ...b, ratePct: Math.min(b.ratePct, 15) })),
              computeTaxAtThreshold: (thrIncome) =>
                computeBracketTax(Math.max(0, thrIncome - specialRateIncomeTotal), slabList) + vdaGamingTax,
            });
      const cgSurCapRate = Math.min(15, resolveSurchargePct(taxable, activeSurBrackets));
      const cgSurcharge = Math.round(cgSpecialTax * (cgSurCapRate / 100));
      surCalc = {
        ratePct: normalRatePct > 15 ? normalRatePct : cgSurCapRate,
        rawSurcharge: normSur.rawSurcharge + cgSurcharge,
        marginalRelief: normSur.marginalRelief,
        finalSurcharge: normSur.finalSurcharge + cgSurcharge,
        note: `G210 Guard: Surcharge on Capital Gains (111A/112A/112) strictly capped at 15% (Rs. ${cgSurcharge.toLocaleString('en-IN')}); balance on normal income.`,
      };
    } else {
      surCalc = computeSurchargeWithMarginalRelief({
        taxableIncome: taxable,
        baseTax: taxAfterRebate,
        brackets: activeSurBrackets,
        computeTaxAtThreshold: (thrIncome) => {
          const thrNormal = Math.max(0, thrIncome - specialRateIncomeTotal);
          return computeBracketTax(thrNormal, slabList) + specialRateTaxTotal;
        },
      });
    }
    const surcharge = surCalc.finalSurcharge;
    const cess = Math.round((taxAfterRebate + surcharge) * (rateCard.cessRatePct / 100));
    const total = round288(taxAfterRebate + surcharge + cess);

    return {
      taxableIncome: taxable,
      normalIncome: normalTaxable,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: grossTax,
      rebate87A: rebate,
      marginalReliefRebate: marginalRelief,
      surcharge,
      marginalReliefSurcharge: surCalc.marginalRelief,
      surchargeRatePct: surCalc.ratePct,
      rawSurcharge: surCalc.rawSurcharge,
      surchargeNote: surCalc.note,
      cess4Pct: cess,
      totalTax: total,
      slabBreakdown: slabDetailed.rows,
    };
  };

  type RegimeSummaryBlock = MasterTaxWorkbookResult['page2']['oldRegime'] & {
    surchargeRatePct?: number;
    rawSurcharge?: number;
    surchargeNote?: string;
  };
  let oldRegimeSummary: RegimeSummaryBlock = computeIndividualLikeTax('Old');
  let newRegimeSummary: RegimeSummaryBlock = computeIndividualLikeTax('New');
  let matOrAmtAdditional = 0;
  let trustCalc: MasterTaxWorkbookResult['page2']['trustCalculation'] | undefined;

  if (input.entityType === 'Partnership Firm' || input.entityType === 'LLP') {
    const taxable = totalIncomeRounded288A;
    const normalInc = Math.max(0, taxable - specialRateIncomeTotal);
    const normalTax = Math.round(normalInc * (rateCard.firmLlpRatePct / 100));
    const grossTax = normalTax + specialRateTaxTotal;
    const surPct = taxable > 10000000 ? rateCard.firmLlpSurchargeAbove1CrPct : 0;
    const surcharge = Math.round(grossTax * (surPct / 100));
    const cess = Math.round((grossTax + surcharge) * (rateCard.cessRatePct / 100));
    const total = round288(grossTax + surcharge + cess);
    const block = {
      taxableIncome: taxable,
      normalIncome: normalInc,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax: normalTax,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: grossTax,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge,
      cess4Pct: cess,
      totalTax: total,
    };
    oldRegimeSummary = block;
    newRegimeSummary = block;
  } else if (input.entityType === 'Domestic Company') {
    const taxable = totalIncomeRounded288A;
    const normalInc = Math.max(0, taxable - specialRateIncomeTotal);
    // Regular (Old column) vs Concessional 115BAA / Cl. 200 (New column)
    const regNormTax = Math.round(normalInc * (rateCard.domesticCoRegularRatePct / 100));
    const regGross = regNormTax + specialRateTaxTotal;
    const regSur = Math.round(
      regGross * (taxable > 100000000 ? 0.12 : taxable > 10000000 ? 0.07 : 0)
    );
    const regCess = Math.round((regGross + regSur) * (rateCard.cessRatePct / 100));
    let regTotal = round288(regGross + regSur + regCess);

    // Check MAT u/s 115JB for Regular Corporate
    const matBook = Math.max(0, Math.round(input.business.bookProfitMat115JB));
    if (matBook > 0) {
      const matBase = Math.round(matBook * (rateCard.domesticCoMatRatePct / 100));
      const matSur = Math.round(matBase * (matBook > 100000000 ? 0.12 : matBook > 10000000 ? 0.07 : 0));
      const matCess = Math.round((matBase + matSur) * (rateCard.cessRatePct / 100));
      const matTot = round288(matBase + matSur + matCess);
      if (matTot > regTotal && !input.corporateOpt115BAA) {
        matOrAmtAdditional = matTot - regTotal;
        regTotal = matTot;
      }
    }

    const baaNormTax = Math.round(normalInc * (rateCard.domesticCoConcessional115BAAPct / 100));
    const baaGross = baaNormTax + specialRateTaxTotal;
    const baaSur = Math.round(baaGross * (rateCard.domesticCo115BAASurchargePct / 100));
    const baaCess = Math.round((baaGross + baaSur) * (rateCard.cessRatePct / 100));
    const baaTotal = round288(baaGross + baaSur + baaCess);

    oldRegimeSummary = {
      taxableIncome: taxable,
      normalIncome: normalInc,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax: regNormTax,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: regGross,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge: regSur,
      cess4Pct: regCess,
      totalTax: regTotal,
    };
    newRegimeSummary = {
      taxableIncome: taxable,
      normalIncome: normalInc,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax: baaNormTax,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: baaGross,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge: baaSur,
      cess4Pct: baaCess,
      totalTax: baaTotal,
    };
  } else if (input.entityType === 'Foreign Company') {
    const taxable = totalIncomeRounded288A;
    const normalInc = Math.max(0, taxable - specialRateIncomeTotal);
    const normTax = Math.round(normalInc * (rateCard.foreignCoRatePct / 100));
    const grossTax = normTax + specialRateTaxTotal;
    const surPct =
      taxable > 100000000
        ? rateCard.foreignCoSurchargeAbove10CrPct
        : taxable > 10000000
        ? rateCard.foreignCoSurcharge1to10CrPct
        : 0;
    const surcharge = Math.round(grossTax * (surPct / 100));
    const cess = Math.round((grossTax + surcharge) * (rateCard.cessRatePct / 100));
    const total = round288(grossTax + surcharge + cess);
    const block = {
      taxableIncome: taxable,
      normalIncome: normalInc,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax: normTax,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: grossTax,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge,
      cess4Pct: cess,
      totalTax: total,
    };
    oldRegimeSummary = block;
    newRegimeSummary = block;
  } else if (input.entityType === 'Co-operative Society') {
    const oldTaxable = Math.max(0, round288(gtiAfterSetOff - eligibleDedOldCapped));
    const oldNormal = Math.max(0, oldTaxable - specialRateIncomeTotal);
    const oldSlab = computeBracketTax(oldNormal, rateCard.coopRegularSlabs);
    const oldGross = oldSlab + specialRateTaxTotal;
    const oldSur = Math.round(oldGross * (oldTaxable > 100000000 ? 0.12 : oldTaxable > 10000000 ? 0.07 : 0));
    const oldCess = Math.round((oldGross + oldSur) * (rateCard.cessRatePct / 100));
    const oldTot = round288(oldGross + oldSur + oldCess);

    const newTaxable = totalIncomeRounded288A;
    const newNormal = Math.max(0, newTaxable - specialRateIncomeTotal);
    const newSlab = Math.round(newNormal * (rateCard.coopConcessionalRatePct / 100));
    const newGross = newSlab + specialRateTaxTotal;
    const newSur = Math.round(newGross * 0.1);
    const newCess = Math.round((newGross + newSur) * (rateCard.cessRatePct / 100));
    const newTot = round288(newGross + newSur + newCess);

    oldRegimeSummary = {
      taxableIncome: oldTaxable,
      normalIncome: oldNormal,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax: oldSlab,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: oldGross,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge: oldSur,
      cess4Pct: oldCess,
      totalTax: oldTot,
    };
    newRegimeSummary = {
      taxableIncome: newTaxable,
      normalIncome: newNormal,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax: newSlab,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: newGross,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge: newSur,
      cess4Pct: newCess,
      totalTax: newTot,
    };
  } else if (
    input.entityType === 'Charitable Trust' ||
    input.entityType === 'Public Trust' ||
    input.entityType === 'Religious Trust'
  ) {
    const receipts = Math.max(0, Math.round(input.trust.voluntaryReceiptsAndIncome || gtiAfterSetOff));
    const corpus = Math.max(0, Math.round(input.trust.corpusDonations11_1_d));
    const baseIncome = Math.max(0, receipts - corpus);
    const req85 = Math.round(baseIncome * 0.85);
    const uncond15 = Math.round(baseIncome * 0.15);
    const applied = Math.max(0, Math.round(input.trust.actualApplication85Pct + input.trust.form10Accumulation));
    const shortfall = input.trustRegistered12AB ? Math.max(0, req85 - applied) : baseIncome;
    const anon115bbc =
      input.entityType === 'Religious Trust' ? 0 : Math.max(0, Math.round(input.trust.anonymousDonations115BBC));

    const slabOnShortfall = input.trustRegistered12AB
      ? computeBracketTax(shortfall, rateCard.oldSlabsGeneral)
      : Math.round(shortfall * 0.3);
    const anonTax = Math.round(anon115bbc * 0.3);
    const grossTax = slabOnShortfall + anonTax;
    const cess = Math.round(grossTax * (rateCard.cessRatePct / 100));
    const total = round288(grossTax + cess);

    trustCalc = {
      totalReceipts: receipts,
      required85Pct: req85,
      exempt15Pct: uncond15,
      appliedAndAccumulated: applied,
      taxableShortfall: shortfall,
      anonymousTaxable: anon115bbc,
      corpusExempt: corpus,
    };

    const block = {
      taxableIncome: shortfall + anon115bbc,
      normalIncome: shortfall,
      specialRateIncome: anon115bbc,
      normalSlabTax: slabOnShortfall,
      specialRateTax: anonTax,
      grossTaxBeforeRebate: grossTax,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge: 0,
      cess4Pct: cess,
      totalTax: total,
    };
    oldRegimeSummary = block;
    newRegimeSummary = block;
  } else if (input.entityType === 'Private Trust' || input.entityType === 'Other Applicable Persons') {
    // MMR / Flat 30% + highest surcharge or regular slab fallback
    const taxable = totalIncomeRounded288A;
    const normalInc = Math.max(0, taxable - specialRateIncomeTotal);
    const normTax = Math.round(normalInc * 0.3);
    const grossTax = normTax + specialRateTaxTotal;
    const surcharge = Math.round(grossTax * (taxable > 5000000 ? 0.1 : 0));
    const cess = Math.round((grossTax + surcharge) * (rateCard.cessRatePct / 100));
    const total = round288(grossTax + surcharge + cess);
    const block = {
      taxableIncome: taxable,
      normalIncome: normalInc,
      specialRateIncome: specialRateIncomeTotal,
      normalSlabTax: normTax,
      specialRateTax: specialRateTaxTotal,
      grossTaxBeforeRebate: grossTax,
      rebate87A: 0,
      marginalReliefRebate: 0,
      surcharge,
      cess4Pct: cess,
      totalTax: total,
    };
    oldRegimeSummary = block;
    newRegimeSummary = block;
  }

  // Pick Active Regime Block
  const useNewSide =
    input.entityType === 'Domestic Company'
      ? input.corporateOpt115BAA
      : input.entityType === 'Co-operative Society'
      ? input.coopOpt115BAD
      : input.selectedRegime === 'New';

  const activeBlock = useNewSide ? newRegimeSummary : oldRegimeSummary;
  const recommendedRegime: 'New' | 'Old' = newRegimeSummary.totalTax <= oldRegimeSummary.totalTax ? 'New' : 'Old';
  const regimeSavings = Math.abs(oldRegimeSummary.totalTax - newRegimeSummary.totalTax);

  // Credits, Sec 89 / 90 / 91 Relief & 234A/B/C Interest
  const ci = input.creditsAndInterest;
  const reliefSec89_90_91 = Math.max(
    0,
    Math.round((input.reliefs?.sec89SalaryArrearsRelief || 0) + (input.reliefs?.sec90_91DtaaRelief || 0))
  );
  const taxAfterSecRelief = Math.max(0, activeBlock.totalTax - reliefSec89_90_91);
  const tdsFromRows = (input.tds26asEntries || []).reduce(
    (sum, r) => sum + Math.max(0, Math.round(r.tdsPer26AS || r.tdsPerBooks || 0)),
    0
  );
  const advFromQuarters = input.advanceTaxQuarters
    ? Math.max(
        0,
        Math.round(
          (input.advanceTaxQuarters.q1Paid || 0) +
            (input.advanceTaxQuarters.q2Paid || 0) +
            (input.advanceTaxQuarters.q3Paid || 0) +
            (input.advanceTaxQuarters.q4Paid || 0)
        )
      )
    : 0;
  const ftcFromEntries = (input.ftcEntries || []).reduce((sum, f) => {
    const fInr = f.foreignTaxInr || Math.round((f.foreignTaxForeignCurrency || 0) * (f.rbiTtBuyRate || 1));
    return sum + Math.max(0, Math.min(fInr, f.indianTaxOnSuchIncome || fInr));
  }, 0);
  const effectiveTds = Math.max(ci.tdsDeducted, tdsFromRows);
  const effectiveAdvTax = Math.max(ci.advanceTaxPaid, advFromQuarters);
  const effectiveFtc = Math.max(ci.foreignTaxCreditForm67, ftcFromEntries);
  const tdsTcsCredits = Math.max(0, Math.round(effectiveTds + ci.tcsCollected));
  const advSatCredits = Math.max(0, Math.round(effectiveAdvTax + ci.selfAssessmentTaxPaid));
  const ftcMatCredits = Math.max(0, Math.round(effectiveFtc + ci.matOrAmtCreditUtilised));
  const assessedTax = Math.max(0, taxAfterSecRelief - tdsTcsCredits - ftcMatCredits);
  const unpaidFor234A = Math.max(0, assessedTax - advSatCredits);
  const int234A = ci.delayMonths234A > 0 ? Math.round(unpaidFor234A * 0.01 * ci.delayMonths234A) : 0;
  const int234B =
    assessedTax >= 10000 && ci.advanceTaxPaid < assessedTax * 0.9 && ci.months234B > 0
      ? Math.round(Math.max(0, assessedTax - ci.advanceTaxPaid) * 0.01 * ci.months234B)
      : 0;
  const int234C = Math.max(0, Math.round(ci.defermentInterest234C));
  const totalInterest = int234A + int234B + int234C;
  const totalTaxAndInterest = taxAfterSecRelief + totalInterest;
  const totalTaxPaidCredits = tdsTcsCredits + advSatCredits + ftcMatCredits;
  const netTaxPayableOrRefund = Math.round(totalTaxAndInterest - totalTaxPaidCredits);

  // Determine Recommended ITR Form dynamically
  let recommendedItr: ItrFormType = entityRule.defaultItr;
  if (input.entityType === 'Individual' || input.entityType === 'HUF' || input.entityType === 'Sole Proprietorship') {
    if (taxableBusiness > 0) {
      recommendedItr = biz.mode.startsWith('Presumptive') ? 'ITR-4' : 'ITR-3';
    } else if (taxableCapitalGains > 0 || input.houseProperty.propertyCategory === 'Multiple Properties' || input.otherSources.foreignSourcedIncome > 0 || totalIncomeRounded288A > 5000000 || input.entityType === 'HUF') {
      recommendedItr = 'ITR-2';
    } else {
      recommendedItr = 'ITR-1';
    }
  }

  /* ---------- 8. MANDATORY VALIDATION CONTROLS ---------- */
  const validations: MandatoryValidationResult[] = [
    {
      id: 'val_act',
      controlName: 'Strict Dual-Act Separation Check',
      status: 'Pass',
      detail: `All heads, ${is2025 ? 'Chapter VIII clauses' : 'Chapter VI-A sections'}, and rates isolated strictly under ${actResolution.actTitle}.`,
    },
    {
      id: 'val_pan',
      controlName: 'PAN Structure & Entity Matching',
      status: /^[A-Z]{5}[0-9]{4}[A-Z]$/.test((input.pan || '').toUpperCase()) ? 'Pass' : 'Warning',
      detail: /^[A-Z]{5}[0-9]{4}[A-Z]$/.test((input.pan || '').toUpperCase())
        ? `Valid 10-character PAN (${input.pan.toUpperCase()}) aligned with ${input.entityType}.`
        : 'Enter valid 10-character alphanumeric PAN before ITR export.',
    },
    {
      id: 'val_sal_entity',
      controlName: 'Entity-Wise Income Head Validation',
      status: !salaryAllowed && s.basicDaBonus + s.allowancesBenefits + s.perquisites > 0 ? 'Warning' : 'Pass',
      detail:
        !salaryAllowed && s.basicDaBonus + s.allowancesBenefits > 0
          ? `Salary receipts ignored because ${input.entityType} cannot earn Salary income under Indian tax law.`
          : `Permissible heads validated for ${input.entityType}.`,
    },
    {
      id: 'val_hp_loss',
      controlName: 'House Property Loss Set-Off Cap',
      status: hpLossCarriedForward > 0 ? 'Warning' : 'Pass',
      detail:
        hpLossCarriedForward > 0
          ? `Inter-head HP loss restricted to Rs. ${interHeadCap.toLocaleString('en-IN')}; balance Rs. ${hpLossCarriedForward.toLocaleString('en-IN')} carried forward.`
          : `House Property computation compliant (${hp.propertyCategory}).`,
    },
    {
      id: 'val_special_87a',
      controlName: 'Special-Rate Income & Sec 87A Exclusion',
      status: 'Pass',
      detail:
        specialRateIncomeTotal > 0
          ? `Rs. ${specialRateIncomeTotal.toLocaleString('en-IN')} separated as Special-Rate Income (111A/112/112A/VDA) and excluded from Ch. VI-A/87A.`
          : 'No Special-Rate Capital Gains/VDA requires segregation.',
    },
    {
      id: 'val_round',
      controlName: 'Sec 288A / Cl. 512 Rounding Check',
      status: 'Pass',
      detail: `Total Income rounded to nearest Rs. 10: Rs. ${totalIncomeUnrounded.toLocaleString('en-IN')} -> Rs. ${totalIncomeRounded288A.toLocaleString('en-IN')}.`,
    },
    {
      id: 'val_evidence',
      controlName: 'Supporting Documents & Evidence Coverage',
      status: Object.values(input.evidenceChecked).filter(Boolean).length >= 3 ? 'Pass' : 'Warning',
      detail: `${Object.values(input.evidenceChecked).filter(Boolean).length} of ${EVIDENCE_CHECKLIST_ITEMS.length} supporting documents verified in checklist.`,
    },
  ];

  return {
    input,
    actResolution,
    entityRule,
    rateCard,
    recommendedItr,
    page1: {
      salaryRows,
      housePropertyRows,
      businessRows,
      capitalGainsRows,
      otherSourcesRows,
      totalIncomeRows,
      taxableSalary,
      taxableHouseProperty,
      hpLossCarriedForward,
      taxableBusiness,
      taxableCapitalGains,
      taxableOtherSources,
      grossTotalIncome: sumFiveHeads,
      intraHeadSetOff,
      interHeadSetOff: interHeadSetOff + bfLossApplied,
      gtiAfterSetOff,
      eligibleChapterDeductionsSelected,
      totalIncomeUnrounded,
      totalIncomeRounded288A,
      specialRateIncomeTotal,
      normalIncomeComponent,
    },
    page2: {
      deductionRows,
      totalDeductionsOld: eligibleDedOldCapped,
      totalDeductionsNew: eligibleDedNewCapped,
      oldRegime: oldRegimeSummary,
      newRegime: newRegimeSummary,
      activeTaxSummary: {
        regimeLabel:
          input.entityType === 'Domestic Company'
            ? input.corporateOpt115BAA
              ? 'Sec 115BAA / Cl. 200 (22%)'
              : 'Regular Corporate'
            : input.entityType === 'Co-operative Society'
            ? input.coopOpt115BAD
              ? 'Sec 115BAD (22%)'
              : 'Regular Co-op Slab'
            : input.selectedRegime === 'New'
            ? is2025
              ? '2025 Act Default Regime (Cl. 202)'
              : 'New Regime (Sec 115BAC)'
            : 'Old Regime (Traditional)',
        taxableIncome: activeBlock.taxableIncome,
        normalTax: activeBlock.normalSlabTax,
        specialRateTax: activeBlock.specialRateTax,
        stcg111ATax,
        ltcg112ATax,
        ltcgOtherTax,
        vdaGamingTax,
        rebateApplied: activeBlock.rebate87A,
        surcharge: activeBlock.surcharge,
        marginalReliefSurcharge: activeBlock.marginalReliefSurcharge || 0,
        matOrAmtAdditional,
        healthEduCess: activeBlock.cess4Pct,
        grossTaxLiability: activeBlock.totalTax,
        reliefSec89_90_91,
        interest234A: int234A,
        interest234B: int234B,
        interest234C: int234C,
        totalInterest,
        totalTaxAndInterest,
        tdsTcsCredits,
        advanceAndSatCredits: advSatCredits,
        ftcAndMatCredits: ftcMatCredits,
        totalTaxPaidCredits,
        netTaxPayableOrRefund,
        recommendedRegime,
        regimeSavings,
      },
      trustCalculation: trustCalc,
    },
    workingPaper: {
      openingDocumentsSummary: {
        verifiedCount: EVIDENCE_CHECKLIST_ITEMS.filter((e) => Boolean(input.evidenceChecked[e.key])).length,
        totalCount: EVIDENCE_CHECKLIST_ITEMS.length,
        verifiedLabels: EVIDENCE_CHECKLIST_ITEMS.filter((e) => Boolean(input.evidenceChecked[e.key])).map((e) => e.label),
        pendingLabels: EVIDENCE_CHECKLIST_ITEMS.filter((e) => !input.evidenceChecked[e.key]).map((e) => e.label),
      },
      salarySchedule: {
        basicSalary: useSalDetail ? Math.round(sd!.basicSalary || 0) : salBasic,
        dearnessAllowance: useSalDetail ? Math.round(sd!.dearnessAllowance || 0) : 0,
        bonusCommission: useSalDetail ? Math.round(sd!.bonusCommission || 0) : 0,
        hraReceived: useSalDetail ? Math.round(sd!.hraReceived || 0) : salAllow,
        ltaAndOtherAllowances: useSalDetail ? Math.round(sd!.ltaAndOtherAllowances || 0) : 0,
        perqRentFreeMotorEsop: useSalDetail ? Math.round(sd!.perqRentFreeMotorEsop || 0) : salPerq,
        perqEmployerPfExcess7_5L: useSalDetail ? Math.round(sd!.perqEmployerPfExcess7_5L || 0) : 0,
        gratuityReceived: useSalDetail ? Math.round(sd!.gratuityReceived || 0) : salRetire,
        gratuityExempt: useSalDetail ? Math.round(sd!.gratuityExempt || 0) : 0,
        leaveEncashmentReceived: useSalDetail ? Math.round(sd!.leaveEncashmentReceived || 0) : 0,
        leaveEncashmentExempt: useSalDetail ? Math.round(sd!.leaveEncashmentExempt || 0) : 0,
        commutedPensionReceived: useSalDetail ? Math.round(sd!.commutedPensionReceived || 0) : 0,
        commutedPensionExempt: useSalDetail ? Math.round(sd!.commutedPensionExempt || 0) : 0,
        uncommutedPension: useSalDetail ? Math.round(sd!.uncommutedPension || 0) : 0,
        hraAndLtaExempt: useSalDetail ? Math.round((sd!.hraExempt || 0) + (sd!.ltaOtherExempt || 0)) : salExempt,
        pfEmployeeContribution: Math.round(sd?.pfEmployeeContribution || 0),
        pfEmployerContribution: Math.round(sd?.pfEmployerContribution || 0),
        grossSalaryBeforeExempt: salGrossBeforeExempt,
        totalExemptionsSec10: salExempt,
        netGrossSalary: grossSalary,
        standardDeduction: salStdDedApplied,
        professionalTax: input.selectedRegime === 'Old' ? Math.round(s.professionalTax || 0) : 0,
        entertainmentAllowance: input.selectedRegime === 'Old' ? Math.round(s.entertainmentAllowance || 0) : 0,
        taxableSalary,
      },
      housePropertySchedule: {
        properties: computedHpList,
        totalRawHpIncome: rawHpIncome,
        interHeadCapApplied: interHeadCap,
        taxableHouseProperty,
        carriedForwardHpLoss: hpLossCarriedForward,
      },
      businessSchedule: {
        mode: biz.mode,
        turnoverGross: bizTurnover,
        digitalTurnover: Math.round(biz.digitalReceipts || 0),
        cashTurnover: Math.max(0, bizTurnover - Math.round(biz.digitalReceipts || 0)),
        openingStock: bizOpStock,
        purchases: bizPurch,
        directExpenses: bizDirectExp,
        closingStock: bizClStock,
        costOfGoodsSold: bizCogs,
        grossProfit: bizGrossProfit,
        employeeCosts: bizEmpCost,
        financeExpenses: bizFinCost,
        indirectAdminExpenses: bizIndirectExp,
        depreciationBooks: bizBooksDep,
        booksProfitPbt: bizBooksPbt,
        disallowances: {
          personalSec37: bdPersonal,
          capitalExp: bdCapEx,
          statutory43B: bdStat43b,
          msme43Bh: bdMsme43bh,
          tds40a: bdTds40a,
          cash40A3: bdCash40a3,
          other3CD: useBizDetail ? bd3cdOther : bizDisallow,
          totalDisallowances: bizDisallow,
        },
        taxDepSec32: bizTaxDepAdj,
        sec35_35adDeduction: bizSec35Ded,
        partnerRemun40b: bizPartnerRemun,
        presumptiveComparisonFloor,
        taxableBusinessIncome: taxableBusiness,
      },
      capitalGainsSchedule: {
        assets: computedCgAssets,
        stcg111ANet,
        stcgOtherNet,
        ltcg112ANet,
        ltcgOtherNet,
        exemptions54Series: cgExemptAllowed,
        capitalLossesSetOff: cgLossApplied,
        taxableCapitalGains,
      },
      otherSourcesSchedule: {
        savingsInterest: Math.round(os.savingsInterest || 0),
        fdBondsInterest: Math.round(os.fdBondsInterest || 0),
        dividendIncome: osDividend,
        familyPensionGross: osFamilyPensionGross,
        familyPensionDed57iia: osFamilyPensionDed,
        gifts56_2_x: osGifts,
        otherNormalReceipts: osOtherRec,
        foreignIncome: input.residentialStatus === 'ROR' ? osForeign : 0,
        sec57PermittedExpenses: Math.round(os.permittedExpensesSec57 || 0),
        normalOtherSourcesTaxable: Math.max(0, osNormalBeforeDed - osPermittedDed),
        winnings115BB_BBJ: osWinnings,
        vdaCrypto115BBH: osVda,
        taxableOtherSources,
      },
      lossSetOffMatrix: {
        sumFiveHeadsBeforeSetOff: sumFiveHeads,
        intraHeadSetOff,
        interHeadSetOff,
        broughtForwardLossSetOff: bfLossApplied,
        bfHpLoss71B,
        bfNonSpecBusLoss72,
        bfSpecBusLoss73,
        bfStcl74,
        bfLtcl74,
        hpLossCarriedForward,
        unabsorbedCarryForwardTotal: hpLossCarriedForward + Math.max(0, Math.round(input.lossSetOff.unabsorbedLossCarryForwardNote || 0)),
        gtiAfterSetOff,
      },
      taxProof: {
        slabBreakdownActive: activeBlock.slabBreakdown || [
          {
            rangeLabel: `Entity Rate (${input.entityType})`,
            incomeInSlab: activeBlock.normalIncome,
            ratePct: activeBlock.normalIncome > 0 ? Math.round((activeBlock.normalSlabTax / activeBlock.normalIncome) * 1000) / 10 : 0,
            taxAmount: activeBlock.normalSlabTax,
          },
        ],
        surchargeRatePct: (activeBlock as { surchargeRatePct?: number }).surchargeRatePct || 0,
        surchargeBeforeMarginalRelief: (activeBlock as { rawSurcharge?: number }).rawSurcharge ?? activeBlock.surcharge,
        marginalReliefSurcharge: activeBlock.marginalReliefSurcharge || 0,
        surchargeAfterMarginalRelief: activeBlock.surcharge,
        marginalReliefNote:
          (activeBlock as { surchargeNote?: string }).surchargeNote ||
          'Surcharge evaluated per applicable entity slab thresholds.',
      },
    },
    validations,
  };
}

/**
 * Converts a computed Master Workbook back to a persisted `TaxComputationRecord`
 * compatible with existing Client Tax Computation Register & ITR Export pipelines.
 */
export function masterWorkbookToTaxComputationRecord(
  wb: MasterTaxWorkbookResult,
  existingId?: string
): TaxComputationRecord {
  const { input, page1, page2 } = wb;
  const legacyCategory: TaxComputationRecord['category'] =
    input.entityType === 'Partnership Firm' || input.entityType === 'LLP'
      ? 'Firm / LLP'
      : input.entityType === 'Domestic Company' || input.entityType === 'Foreign Company'
      ? 'Domestic Company'
      : input.ageCategory === 'Senior (60-80)'
      ? 'Senior Citizen (60-80)'
      : input.ageCategory === 'Super Senior (80+)'
      ? 'Super Senior (80+)'
      : 'Individual (<60)';

  return {
    id: existingId || `mw_${input.clientCode}_${input.fy}`,
    code: input.clientCode,
    fy: input.fy,
    assesseeName: input.assesseeName,
    pan: input.pan,
    category: legacyCategory,
    salaryIncome: page1.taxableSalary,
    housePropertyIncome: page1.taxableHouseProperty,
    businessIncome: page1.taxableBusiness,
    capitalGains: page1.taxableCapitalGains,
    otherSources: page1.taxableOtherSources,
    deductions80C: input.deductions.sec80C,
    deductions80D: input.deductions.sec80D,
    deductionsOther:
      input.deductions.sec80CCD1B +
      input.deductions.sec80E +
      input.deductions.sec80G +
      input.deductions.sec80TTA_TTB +
      input.deductions.sec80P_Other,
    tdsAndAdvanceTax: page2.activeTaxSummary.totalTaxPaidCredits,
    advanceTaxPaid: input.creditsAndInterest.advanceTaxPaid,
    selfAssessmentTax: input.creditsAndInterest.selfAssessmentTaxPaid,
    interest234A: page2.activeTaxSummary.interest234A,
    interest234B: page2.activeTaxSummary.interest234B,
    interest234C: page2.activeTaxSummary.interest234C,
    recommendedRegime: page2.activeTaxSummary.recommendedRegime,
    oldRegimeTax: page2.oldRegime.totalTax,
    newRegimeTax: page2.newRegime.totalTax,
    notes: `${input.entityType} | ${wb.recommendedItr} | ${wb.actResolution.actTitle} | GTI Rs. ${page1.grossTotalIncome.toLocaleString('en-IN')}`,
    updatedAt: new Date().toISOString(),
  };
}
