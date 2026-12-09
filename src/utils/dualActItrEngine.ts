/**
 * Dual-Act Income Tax Return Engine (Strict Separation: Income-tax Act, 1961 vs Income-tax Act, 2025)
 *
 * Design rules:
 * - Never merges 1961 Act and 2025 Act returns into one generic form.
 * - Evaluates strict form eligibility gates for ITR-1..ITR-7 and ITR-U per governing Act.
 * - Resolves governing Act from FY / TY / Transaction / Filing dates & Proceeding Nature,
 *   while allowing an audited Manual Override with conflict warning & immutable audit entry.
 * - Flags transitional / awaiting-CBDT-notification 2025 Act portal schemas transparently.
 */

import {
  ActOverrideAuditEntry,
  ClientMaster,
  Deductor,
  HeadOfIncomeSchedules,
  ItrFilingRecord,
  ItrFormType,
  ItrFormWorkbenchState,
  ItrReturnVersionSnapshot,
  ItrVersionFilingType,
} from '../types';
import {
  computeHeadOfIncomeTotals,
  computeSec140BAdditionalTax,
  createDefaultHeadSchedules,
  ITR_FORM_TYPES,
} from './practiceSuites';
import {
  computeEntityStatutoryTax,
  determineGoverningTaxAct,
  ProceedingNature,
  StatutoryActId,
  TaxpayerEntityType,
} from './statutoryTaxEngine';
import { ayOf, todayISO, uid } from './tds';

export interface ActSpecificFormSpec {
  form: ItrFormType;
  act: StatutoryActId;
  title: string;
  subtitle: string;
  ruleCitation: string;
  sectionRefs: string;
  eligibilitySummary: string;
  notificationStatus: string;
  requiredDocs: string[];
  supportedFilingTypes: ItrVersionFilingType[];
}

export const ITR_1961_FORM_SPECS: Record<ItrFormType, ActSpecificFormSpec> = {
  'ITR-1': {
    form: 'ITR-1',
    act: 'ACT_1961',
    title: 'ITR-1 (SAHAJ) — Income-tax Act, 1961',
    subtitle: 'Resident Individual · Total Income <= Rs. 50L · Salary + 1 House Property + OS + 112A <= Rs. 1.25L',
    ruleCitation: 'Rule 12(1)(a), Income-tax Rules, 1962',
    sectionRefs: 'Sec 139(1) · Sec 16(ia) · Sec 24 · Sec 57(iia) · Sec 115BAC(1A) · Sec 87A',
    eligibilitySummary:
      'Strictly for Resident (ROR) Individuals with Total Income <= Rs. 50 Lakh, <= 1 House Property, no PGBP income, no Foreign Assets (Schedule FA), and LTCG u/s 112A <= Rs. 1.25 Lakh.',
    notificationStatus: 'Notified CBDT Schema & Rules, 1962',
    requiredDocs: ['Form 16 (Part A & B)', 'AIS / TIS & Form 26AS', 'Home Loan Interest Certificate u/s 24(b)', 'Chapter VI-A Proof (if Old Regime)'],
    supportedFilingTypes: ['Original 139(1)', 'Revised 139(5)', 'Belated 139(4)', 'Rectification 154', 'Reassessment 148'],
  },
  'ITR-2': {
    form: 'ITR-2',
    act: 'ACT_1961',
    title: 'ITR-2 — Income-tax Act, 1961',
    subtitle: 'Individuals & HUFs without PGBP · Capital Gains · Multiple HP · Foreign Assets · VDA 115BBH',
    ruleCitation: 'Rule 12(1)(b), Income-tax Rules, 1962',
    sectionRefs: 'Sec 45–55 · Sec 111A/112A/112 · Sec 115BBH · Sec 2(22)(f) · Sch. FA & AL (> Rs. 1 Cr)',
    eligibilitySummary:
      'For Individuals and HUFs not carrying on Business/Profession. Covers Capital Gains (20% STCG 111A / 12.5% LTCG 112A/112), multiple house properties, Non-Residents, VDA/Gaming, and Schedule FA.',
    notificationStatus: 'Notified CBDT Schema & Rules, 1962',
    requiredDocs: ['Broker Capital Gains Statement & 112A ISIN Breakup', 'AIS / TIS & Form 26AS', 'Foreign Asset / ESOP Statement (Sch. FA)', 'Bank & Interest Certificates'],
    supportedFilingTypes: ['Original 139(1)', 'Revised 139(5)', 'Belated 139(4)', 'Rectification 154', 'Reassessment 148'],
  },
  'ITR-3': {
    form: 'ITR-3',
    act: 'ACT_1961',
    title: 'ITR-3 — Income-tax Act, 1961',
    subtitle: 'Proprietary Business / Profession · Full P&L / BS · Sec 43B(h) MSME · Sec 44AB Audit',
    ruleCitation: 'Rule 12(1)(c), Income-tax Rules, 1962',
    sectionRefs: 'Sec 28–44DB · Sec 32 Dep · Sec 43B(h) MSME · Sec 44AB (3CB-3CD) · Form 10-IEA',
    eligibilitySummary:
      'For Individuals and HUFs having income under Business or Profession (or partner remuneration/interest from Firm) not opting for 44AD/44ADA presumptive return.',
    notificationStatus: 'Notified CBDT Schema & Rules, 1962',
    requiredDocs: ['Audited Balance Sheet & P&L A/c', 'Form 3CB-3CD with ICAI UDIN (if 44AB applies)', 'MSME 43B(h) Vendor Ageing Working', 'Form 10-IEA Ack (if opting Old Regime)'],
    supportedFilingTypes: ['Original 139(1)', 'Revised 139(5)', 'Belated 139(4)', 'Rectification 154', 'Reassessment 148'],
  },
  'ITR-4': {
    form: 'ITR-4',
    act: 'ACT_1961',
    title: 'ITR-4 (SUGAM) — Income-tax Act, 1961',
    subtitle: 'Presumptive Business / Profession · Sec 44AD (<= Rs. 3 Cr) · 44ADA (<= Rs. 75L) · 44AE',
    ruleCitation: 'Rule 12(1)(ca), Income-tax Rules, 1962',
    sectionRefs: 'Sec 44AD (6%/8%) · Sec 44ADA (50%) · Sec 44AE · Sec 112A (<= Rs. 1.25L) · Total Income <= Rs. 50L',
    eligibilitySummary:
      'Strictly for Resident Individuals, HUFs, and Firms (other than LLPs) with Total Income <= Rs. 50L opting u/s 44AD (turnover <= Rs. 3 Cr if cash <= 5%), 44ADA (<= Rs. 75L), or 44AE.',
    notificationStatus: 'Notified CBDT Schema & Rules, 1962',
    requiredDocs: ['Bank Passbook / Digital vs Cash Turnover Summary', 'AIS / TIS & Form 26AS', 'RC Copies (if Sec 44AE vehicles)', 'Form 10-IEA (if opting Old Regime)'],
    supportedFilingTypes: ['Original 139(1)', 'Revised 139(5)', 'Belated 139(4)', 'Rectification 154', 'Reassessment 148'],
  },
  'ITR-5': {
    form: 'ITR-5',
    act: 'ACT_1961',
    title: 'ITR-5 — Income-tax Act, 1961',
    subtitle: 'Partnership Firms, LLPs, AOPs, BOIs · Revised Sec 40(b) · Sec 194T · Sec 115JC AMT',
    ruleCitation: 'Rule 12(1)(e), Income-tax Rules, 1962',
    sectionRefs: 'Sec 40(b) Partner Remuneration · Sec 194T · Sec 43B(h) · Sec 115JC AMT (18.5%) · Flat 30%',
    eligibilitySummary:
      'Exclusively for Partnership Firms, LLPs, AOPs, BOIs, Co-operative Societies, Artificial Juridical Persons, and Business Trusts.',
    notificationStatus: 'Notified CBDT Schema & Rules, 1962',
    requiredDocs: ['Partnership Deed / LLP Agreement (Sec 40(b) Authorisation)', 'Balance Sheet, P&L & Partner Capital Accounts', 'Form 3CB-3CD UDIN & Form 29C (if AMT applies)', 'Form 26Q Sec 194T Recon'],
    supportedFilingTypes: ['Original 139(1)', 'Revised 139(5)', 'Belated 139(4)', 'Rectification 154', 'Reassessment 148'],
  },
  'ITR-6': {
    form: 'ITR-6',
    act: 'ACT_1961',
    title: 'ITR-6 — Income-tax Act, 1961',
    subtitle: 'Domestic & Foreign Companies · Schedule III · Sec 115BAA (22%) · Sec 115JB MAT (15%)',
    ruleCitation: 'Rule 12(1)(f), Income-tax Rules, 1962',
    sectionRefs: 'Sec 115BAA / 115BAB · Sec 115JB MAT (Form 29B) · Sec 43B(h) MSME · ICDS I-X · Form 3CA-3CD',
    eligibilitySummary:
      'Exclusively for Companies registered under the Companies Act (Domestic & Foreign) other than Companies claiming exemption u/s 11.',
    notificationStatus: 'Notified CBDT Schema & Rules, 1962',
    requiredDocs: ['Schedule III Audited Financials & Independent Auditor Report', 'Form 3CA-3CD & ICAI UDIN', 'Form 29B (if MAT u/s 115JB)', 'Form 10-IC Ack (if 115BAA 22% opted)'],
    supportedFilingTypes: ['Original 139(1)', 'Revised 139(5)', 'Belated 139(4)', 'Rectification 154', 'Reassessment 148'],
  },
  'ITR-7': {
    form: 'ITR-7',
    act: 'ACT_1961',
    title: 'ITR-7 — Income-tax Act, 1961',
    subtitle: 'Charitable Trusts, Sec 12AB NPOs, Political Parties & Research Assns u/s 139(4A)-(4D)',
    ruleCitation: 'Rule 12(1)(g), Income-tax Rules, 1962',
    sectionRefs: 'Sec 11 & 12AB · 85% Actual Payment Application · Form 10B / 10BB · Form 10 (Sec 11(2)) · Sec 115BBC',
    eligibilitySummary:
      'For Charitable/Religious Trusts, Sec 10(23C) Institutions, Political Parties, and Scientific Research Associations filing u/s 139(4A)-(4D).',
    notificationStatus: 'Notified CBDT Schema & Rules, 1962',
    requiredDocs: ['Sec 12AB Registration Order (Form 10AC)', 'Form 10B / 10BB Audit Report (Filed 1 month prior)', 'Form 10BD Donation Statement', 'Form 10 (if accumulating u/s 11(2))'],
    supportedFilingTypes: ['Original 139(1)', 'Revised 139(5)', 'Belated 139(4)', 'Rectification 154', 'Reassessment 148'],
  },
  'ITR-U': {
    form: 'ITR-U',
    act: 'ACT_1961',
    title: 'ITR-U (Updated Return u/s 139(8A)) — Income-tax Act, 1961',
    subtitle: '48-Month Extended Window · Sec 140B Additional Tax (25% / 50% / 60% / 70%)',
    ruleCitation: 'Rule 12AC, Income-tax Rules, 1962 · Sec 139(8A) & Sec 140B',
    sectionRefs: 'Sec 139(8A) · Sec 140B Additional Tax · Challan 280 Pre-Payment Mandatory',
    eligibilitySummary:
      'For filing an Updated Return within 48 months from end of relevant AY where additional tax & interest are paid before filing (cannot reduce tax or claim refund/loss).',
    notificationStatus: 'Notified CBDT Schema & Rule 12AC (Finance Act 2025 48m Window)',
    requiredDocs: ['Original ITR Ack (if filed)', 'Part B-ATI Computation Sheet', 'Challan 280 Proof (Tax + 234A/B/C + Sec 140B Additional Tax)', 'Updated AIS / 26AS Reconciliation'],
    supportedFilingTypes: ['Updated 139(8A)'],
  },
};

export const ITR_2025_FORM_SPECS: Record<ItrFormType, ActSpecificFormSpec> = {
  'ITR-1': {
    form: 'ITR-1',
    act: 'ACT_2025',
    title: 'ITR-1 Equivalent (Salaried Resident Simple Return) — Income-tax Act, 2025',
    subtitle: 'Unified Tax Year · Clause 15–19 Salaries · Clause 20–22 (1 HP) · Clause 202 Default Slabs · Clause 156 Rebate',
    ruleCitation: 'Income-tax Rules, 2026 (Clause 263)',
    sectionRefs: 'Cl. 3 (Tax Year) · Cl. 15–19 · Cl. 20–22 · Cl. 92–95 · Cl. 202 & Cl. 156',
    eligibilitySummary:
      'Resident Individual with Unified Tax Year Income <= Rs. 50L from Salaries, <= 1 House Property, Other Sources & LTCG Cl. 198 <= Rs. 1.25L.',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['TDS Wage Certificate (Cl. 392)', 'Annual Tax Statement (AIS/TIS Equiv.)', 'Housing Loan Interest Certificate (Cl. 22)', 'Tax Year Chapter VIII Proof (if opting out of Cl. 202)'],
    supportedFilingTypes: ['Tax Year Return 263'],
  },
  'ITR-2': {
    form: 'ITR-2',
    act: 'ACT_2025',
    title: 'ITR-2 Equivalent (Individuals & HUFs Non-Business) — Income-tax Act, 2025',
    subtitle: 'Clause 67–86 Capital Gains · Clause 196–198 Special Rates · Clause 194 VDA · Foreign Assets',
    ruleCitation: 'Income-tax Rules, 2026 (Clause 263)',
    sectionRefs: 'Cl. 67–86 (CG) · Cl. 196–198 (20%/12.5%) · Cl. 194 (VDA 30%) · Cl. 2(40)(f) Buyback',
    eligibilitySummary:
      'Individuals & HUFs without Business/Profession income under Unified Tax Year 2026-27+ having Capital Gains, >1 HP, VDA, or Foreign Assets.',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['Capital Gains & Holding Period Schedule (Cl. 67–86)', 'Annual Tax Statement', 'Foreign Asset Declaration', 'VDA & Gaming Transaction Log (Cl. 194–195)'],
    supportedFilingTypes: ['Tax Year Return 263'],
  },
  'ITR-3': {
    form: 'ITR-3',
    act: 'ACT_2025',
    title: 'ITR-3 Equivalent (Proprietary Business & Profession) — Income-tax Act, 2025',
    subtitle: 'Clauses 26–66 PGBP · Clause 33 Depreciation · Clause 37(g) MSME · Clause 63 Tax Audit',
    ruleCitation: 'Income-tax Rules, 2026 (Clause 263 & Clause 63)',
    sectionRefs: 'Cl. 26–66 (PGBP) · Cl. 33 (Dep) · Cl. 37(g) MSME 15/45-Day · Cl. 63 (Audit) · Cl. 202 Opt-Out',
    eligibilitySummary:
      'Individuals & HUFs with Proprietary Business/Profession under IT Act, 2025 reporting P&L, Balance Sheet, Clause 37(g) MSME compliance & Clause 63 Audit.',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['Audited Financial Statements', 'Clause 63 Audit Report & UDIN', 'Clause 37(g) MSME Vendor Settlement Schedule', 'Cl. 202 Opt-Out Ack (if Old Regime elected)'],
    supportedFilingTypes: ['Tax Year Return 263'],
  },
  'ITR-4': {
    form: 'ITR-4',
    act: 'ACT_2025',
    title: 'ITR-4 Equivalent (Presumptive Business / Profession) — Income-tax Act, 2025',
    subtitle: 'Clause 58 Presumptive Table (Rs. 3 Cr / Rs. 75L / Heavy & Light Carriage)',
    ruleCitation: 'Income-tax Rules, 2026 (Clause 58 & Clause 263)',
    sectionRefs: 'Cl. 58 (Presumptive Income) · Cl. 198 (LTCG <= Rs. 1.25L) · Cl. 202 Default Regime',
    eligibilitySummary:
      'Resident Individuals, HUFs & Firms (non-LLP) opting for Clause 58 unified presumptive table with Tax Year Total Income <= Rs. 50L.',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['Bank/Digital vs Cash Gross Receipts Breakup (<= 5% cash)', 'Annual Tax Statement', 'Goods Carriage Fleet Register (if applicable)'],
    supportedFilingTypes: ['Tax Year Return 263'],
  },
  'ITR-5': {
    form: 'ITR-5',
    act: 'ACT_2025',
    title: 'ITR-5 Equivalent (Firms, LLPs, AOPs & Societies) — Income-tax Act, 2025',
    subtitle: 'Clause 35(e) Partner Remuneration · Clause 393 Partner TDS · Clause 206 AMT',
    ruleCitation: 'Income-tax Rules, 2026 (Clause 263)',
    sectionRefs: 'Cl. 35(e) (Rs. 3L / 90% on 6L / 60%) · Cl. 37(g) MSME · Cl. 393 Partner TDS · Cl. 206 AMT',
    eligibilitySummary:
      'Partnership Firms, LLPs, AOPs, BOIs & Co-operative Societies for Tax Year 2026-27 onwards under IT Act, 2025.',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['Deed / LLP Agreement', 'Financial Statements & Partner Capital Accounts', 'Clause 63 Audit Report & AMT Report', 'Clause 393 Partner TDS Reconciliation'],
    supportedFilingTypes: ['Tax Year Return 263'],
  },
  'ITR-6': {
    form: 'ITR-6',
    act: 'ACT_2025',
    title: 'ITR-6 Equivalent (Corporate Return) — Income-tax Act, 2025',
    subtitle: 'Clause 200 Concessional 22% · Clause 206 MAT (15%) · Foreign Co. 35% · Clause 37(g) MSME',
    ruleCitation: 'Income-tax Rules, 2026 (Clause 263)',
    sectionRefs: 'Cl. 200–201 (Concessional Corporate) · Cl. 206 (MAT 15%) · Cl. 37(g) MSME · Cl. 63 Audit',
    eligibilitySummary:
      'Domestic & Foreign Companies other than Registered NPOs for Tax Year 2026-27 onwards under Income-tax Act, 2025.',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['Schedule III Audited Financials', 'Clause 63 Audit Report & ICAI UDIN', 'Clause 206 MAT Working (if Regular Regime)', 'Concessional Election Ref (Cl. 200)'],
    supportedFilingTypes: ['Tax Year Return 263'],
  },
  'ITR-7': {
    form: 'ITR-7',
    act: 'ACT_2025',
    title: 'ITR-7 Equivalent (Registered NPO Code) — Income-tax Act, 2025',
    subtitle: 'Clauses 332–355 Unified Non-Profit Organisations Code · 85% Application · Specified Modes Cl. 350',
    ruleCitation: 'Income-tax Rules, 2026 (Clauses 332–355)',
    sectionRefs: 'Cl. 332–355 (NPO Registration, 85% Application, Accumulation, Commercial Restriction & Anonymous Tax)',
    eligibilitySummary:
      'Registered Non-Profit Organisations (NPOs), Trusts, Educational/Medical Institutions & Political Parties governed by Clauses 332–355.',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['NPO Registration Certificate (Cl. 332)', 'NPO Audit Report (1 month prior to return)', '85% Actual Payment Application Schedule', 'Donation Statement & Specified Investments Cl. 350'],
    supportedFilingTypes: ['Tax Year Return 263'],
  },
  'ITR-U': {
    form: 'ITR-U',
    act: 'ACT_2025',
    title: 'ITR-U Equivalent (Updated Return Cl. 263(8)) — Income-tax Act, 2025',
    subtitle: '48-Month Window · Clause 267 Additional Tax (25% / 50% / 60% / 70%)',
    ruleCitation: 'Income-tax Rules, 2026 (Clause 263(8) & Clause 267)',
    sectionRefs: 'Cl. 263(8) (Updated Return) · Cl. 267 (Graduated Additional Tax)',
    eligibilitySummary:
      'Updated Tax Year return within 48 months from end of relevant Tax Year along with pre-paid Clause 267 Additional Tax (25%/50%/60%/70%).',
    notificationStatus: 'Enacted Act Clauses · Official Portal JSON Schema Transitional / Subject to CBDT Rules, 2026 Notification',
    requiredDocs: ['Original Tax Year Ack (if filed)', 'Clause 267 Additional Tax Computation', 'Tax Challan Pre-Payment Receipt', 'Annual Tax Statement Reconciliation'],
    supportedFilingTypes: ['Updated 139(8A)'],
  },
};

export interface EligibilityGateResult {
  eligible: boolean;
  blockingReasons: string[];
  warnings: string[];
  recommendedForm: ItrFormType;
}

/**
 * Enforces strict form eligibility rules per form & Act so users cannot prepare
 * an invalid return form silently.
 */
export function evaluateItrEligibility(params: {
  form: ItrFormType;
  act: StatutoryActId;
  entityCategory?: string;
  residentialStatus?: 'ROR' | 'RNOR' | 'NR';
  totalIncome: number;
  housePropertiesCount?: number;
  pgbpIncome: number;
  pgbpTurnover?: number;
  pgbpCashReceipts?: number;
  ltcg112AGross?: number;
  otherCapitalGains?: number;
  scheduleFaValue?: number;
  vdaIncome?: number;
  netPayableOrRefund?: number;
  prevYearTax?: number;
}): EligibilityGateResult {
  const blockingReasons: string[] = [];
  const warnings: string[] = [];
  const entityLower = (params.entityCategory || 'Individual').toLowerCase();
  const isCompany = entityLower.includes('company') || entityLower.includes('corporate');
  const isFirmOrLlp = entityLower.includes('firm') || entityLower.includes('llp');
  const isLlp = entityLower.includes('llp');
  const isTrust = entityLower.includes('trust') || entityLower.includes('npo') || entityLower.includes('society');
  const isHuf = entityLower.includes('huf');

  const hasPgbp = Math.abs(params.pgbpIncome || 0) > 0;
  const hasOtherCg = Math.abs(params.otherCapitalGains || 0) > 0;
  const hasVda = (params.vdaIncome || 0) > 0;
  const hasFa = (params.scheduleFaValue || 0) > 0;
  const ltcg112a = params.ltcg112AGross || 0;
  const hpCount = params.housePropertiesCount || 1;
  const cashRatio =
    (params.pgbpTurnover || 0) > 0 ? ((params.pgbpCashReceipts || 0) / (params.pgbpTurnover || 1)) * 100 : 0;

  let recommendedForm: ItrFormType = params.form;
  if (isCompany) recommendedForm = 'ITR-6';
  else if (isTrust) recommendedForm = 'ITR-7';
  else if (isFirmOrLlp) recommendedForm = 'ITR-5';
  else if (hasPgbp) {
    recommendedForm =
      !isLlp &&
      params.residentialStatus !== 'NR' &&
      params.totalIncome <= 5000000 &&
      (params.pgbpTurnover || 0) <= (cashRatio <= 5 ? 30000000 : 20000000) &&
      !hasOtherCg &&
      !hasFa
        ? 'ITR-4'
        : 'ITR-3';
  } else if (
    params.totalIncome > 5000000 ||
    params.residentialStatus === 'NR' ||
    isHuf ||
    hpCount > 1 ||
    hasOtherCg ||
    ltcg112a > 125000 ||
    hasFa ||
    hasVda
  ) {
    recommendedForm = 'ITR-2';
  } else {
    recommendedForm = 'ITR-1';
  }

  if (params.form === 'ITR-1') {
    if (isCompany || isFirmOrLlp || isTrust || isHuf) {
      blockingReasons.push('ITR-1 (Sahaj) is restricted strictly to Resident Individuals (ROR).');
    }
    if (params.residentialStatus && params.residentialStatus !== 'ROR') {
      blockingReasons.push(`ITR-1 cannot be filed by ${params.residentialStatus} taxpayers; use ITR-2.`);
    }
    if (params.totalIncome > 5000000) {
      blockingReasons.push('Total Income exceeds Rs. 50,00,000 ceiling for ITR-1 (shift to ITR-2).');
    }
    if (hasPgbp) {
      blockingReasons.push('Business / Profession (PGBP) income is not permitted in ITR-1 (use ITR-3 or ITR-4).');
    }
    if (hpCount > 1) {
      blockingReasons.push('More than one House Property is not permitted in ITR-1 (use ITR-2).');
    }
    if (hasOtherCg || ltcg112a > 125000) {
      blockingReasons.push('Capital Gains (other than Sec 112A <= Rs. 1.25L) cannot be reported in ITR-1.');
    }
    if (hasFa) {
      blockingReasons.push('Foreign Assets / Schedule FA disclosure bars ITR-1.');
    }
    if (hasVda) {
      blockingReasons.push('Virtual Digital Asset (VDA / Crypto) income cannot be reported in ITR-1 (use ITR-2).');
    }
  } else if (params.form === 'ITR-2') {
    if (isCompany || isFirmOrLlp || isTrust) {
      blockingReasons.push(`ITR-2 applies only to Individuals / HUFs (entity is ${params.entityCategory}).`);
    }
    if (hasPgbp) {
      blockingReasons.push('Assessee has Business / Profession income — ITR-2 is barred; file ITR-3 or ITR-4.');
    }
  } else if (params.form === 'ITR-3') {
    if (isCompany || isFirmOrLlp || isTrust) {
      blockingReasons.push(`ITR-3 applies only to Individuals / HUFs (entity is ${params.entityCategory}).`);
    }
  } else if (params.form === 'ITR-4') {
    if (isCompany || isTrust || isLlp) {
      blockingReasons.push('ITR-4 (Sugam) is NOT available to Companies, LLPs, or Charitable Trusts.');
    }
    if (params.residentialStatus && params.residentialStatus === 'NR') {
      blockingReasons.push('Non-Residents cannot opt for Presumptive ITR-4.');
    }
    if (params.totalIncome > 5000000) {
      blockingReasons.push('Total Income exceeds Rs. 50,00,000 ceiling for ITR-4 (shift to ITR-3 / ITR-5).');
    }
    if (hasOtherCg || ltcg112a > 125000 || hpCount > 1 || hasFa || hasVda) {
      blockingReasons.push('ITR-4 prohibits multiple house properties, VDA, Foreign Assets, or Capital Gains beyond Sec 112A <= Rs. 1.25L.');
    }
    if ((params.pgbpTurnover || 0) > (cashRatio <= 5 ? 30000000 : 20000000)) {
      blockingReasons.push('Turnover exceeds Sec 44AD / Clause 58 presumptive ceiling (Rs. 2 Cr / Rs. 3 Cr digital).');
    }
  } else if (params.form === 'ITR-5') {
    if (isCompany || isTrust || (!isFirmOrLlp && !entityLower.includes('aop') && !entityLower.includes('boi'))) {
      warnings.push('ITR-5 is designated for Partnership Firms, LLPs, AOPs, BOIs & Co-operative Societies.');
    }
  } else if (params.form === 'ITR-6') {
    if (!isCompany) {
      blockingReasons.push(`ITR-6 is exclusively for Corporate entities (selected client category: ${params.entityCategory || 'Non-Corporate'}).`);
    }
  } else if (params.form === 'ITR-7') {
    if (!isTrust) {
      warnings.push('ITR-7 applies to Sec 11/12AB Trusts (Cl. 332–355 NPOs), Political Parties & Exempt Institutions.');
    }
  } else if (params.form === 'ITR-U') {
    if ((params.netPayableOrRefund || 0) < 0) {
      blockingReasons.push('ITR-U cannot be filed to claim a refund or reduce original tax liability.');
    }
    if (params.totalIncome < 0) {
      blockingReasons.push('ITR-U cannot be filed as a loss return.');
    }
    recommendedForm = 'ITR-U';
  }

  return {
    eligible: blockingReasons.length === 0,
    blockingReasons,
    warnings,
    recommendedForm,
  };
}

export interface DualActContextResolution {
  autoAct: StatutoryActId;
  effectiveAct: StatutoryActId;
  isManualOverride: boolean;
  overrideReason: string;
  conflictWarning: string | null;
  autoReason: string;
  periodDisplay: string;
}

/**
 * Resolves governing Act from period/date/proceeding AND supports an audited Manual Override
 * with conflict validation warnings.
 */
export function resolveItrDualActContext(params: {
  fy: string;
  yearMode?: 'fy' | 'ty';
  ty?: string;
  transactionDate?: string;
  filingDate?: string;
  proceedingNature?: ProceedingNature;
  manualOverrideAct?: StatutoryActId | null;
  overrideReason?: string;
}): DualActContextResolution {
  const autoRes = determineGoverningTaxAct({
    fy: params.fy,
    yearMode: params.yearMode,
    ty: params.ty,
    transactionDate: params.transactionDate,
    filingDate: params.filingDate,
    proceedingNature: params.proceedingNature,
  });

  const isManualOverride = Boolean(params.manualOverrideAct && params.manualOverrideAct !== autoRes.governingAct);
  const effectiveAct = params.manualOverrideAct || autoRes.governingAct;
  let conflictWarning: string | null = null;

  if (isManualOverride) {
    if (effectiveAct === 'ACT_2025' && parseInt(params.fy.slice(0, 4), 10) <= 2025) {
      conflictWarning = `Statutory Conflict Warning: Selected period FY ${params.fy} (AY ${ayOf(params.fy)}) ended on or before 31-Mar-2026 and is legally governed by Income-tax Act, 1961. Overriding to 2025 Act requires documented supervisory justification.`;
    } else if (effectiveAct === 'ACT_1961' && parseInt(params.fy.slice(0, 4), 10) >= 2026) {
      conflictWarning = `Statutory Conflict Warning: Tax Year ${params.fy} commences on/after 01-Apr-2026 and is governed by Income-tax Act, 2025. Overriding to 1961 Act is valid only for special transitional/savings scenarios.`;
    }
  }

  return {
    autoAct: autoRes.governingAct,
    effectiveAct,
    isManualOverride,
    overrideReason: (params.overrideReason || '').trim(),
    conflictWarning,
    autoReason: autoRes.legalBasis,
    periodDisplay:
      effectiveAct === 'ACT_2025'
        ? `Tax Year ${params.ty && params.ty !== 'N/A' ? params.ty : params.fy}`
        : `FY ${params.fy} · AY ${ayOf(params.fy)}`,
  };
}

export function createActOverrideAuditRecord(params: {
  actor: string;
  clientCode: string;
  fy: string;
  ty: string;
  autoAct: StatutoryActId;
  overrideAct: StatutoryActId | null;
  proceedingType: string;
  reason: string;
}): ActOverrideAuditEntry {
  return {
    id: `actov-${uid()}`,
    timestamp: new Date().toISOString(),
    actor: params.actor,
    clientCode: params.clientCode,
    fy: params.fy,
    ty: params.ty,
    autoAct: params.autoAct === 'ACT_2025' ? '2025' : '1961',
    overrideAct: params.overrideAct ? (params.overrideAct === 'ACT_2025' ? '2025' : '1961') : null,
    proceedingType: params.proceedingType,
    reason: params.reason,
  };
}

export interface ActValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  checklistPassed: number;
  checklistTotal: number;
}

export function validateActSpecificReturn(params: {
  act: StatutoryActId;
  form: ItrFormType;
  wb: ItrFormWorkbenchState;
  client?: ClientMaster | Deductor;
  eligibility: EligibilityGateResult;
  grossTotalIncome: number;
  taxableIncome: number;
  totalTaxLiability: number;
  netPayableOrRefund: number;
}): ActValidationReport {
  const errors: string[] = [...params.eligibility.blockingReasons];
  const warnings: string[] = [...params.eligibility.warnings];
  const { wb, form, act } = params;
  const pan = (params.client?.pan || '').toUpperCase();

  if (!pan || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
    errors.push(`Valid 10-character PAN is required (${pan || 'Missing'}).`);
  }
  if (!wb.bankIfsc || wb.bankIfsc.length < 11) {
    warnings.push('Bank Account IFSC (11-char) should be verified for refund / validation.');
  }
  if (form === 'ITR-3' && wb.taxRegime === 'Old' && !wb.form10IeaAck) {
    errors.push(
      act === 'ACT_2025'
        ? 'Business assessee opting out of Clause 202 default regime must furnish opt-out acknowledgment reference.'
        : 'Business assessee opting for Old Regime must file Form 10-IEA before Sec 139(1) due date (enter Ack No).'
    );
  }
  if (wb.auditFlag44AB && (!wb.auditUdin || wb.auditUdin.trim().length < 12)) {
    errors.push('Tax Audit is marked Applicable — valid 18-character ICAI UDIN is mandatory.');
  }
  if (form === 'ITR-6' && (!wb.companyCin || wb.companyCin.trim().length < 10)) {
    warnings.push('21-character MCA CIN should be entered in Part A – General for Corporate ITR-6.');
  }
  if (form === 'ITR-7' && !wb.trust12AbUrn) {
    errors.push(
      act === 'ACT_2025'
        ? 'ITR-7 NPO Return requires valid Registration URN under Clauses 332–355.'
        : 'ITR-7 Trust Return requires valid Sec 12AB / 10(23C) 16-char Registration URN.'
    );
  }
  if (form === 'ITR-U' && (!wb.itrUOriginalAck && (wb.prevYearTax || 0) > 0)) {
    warnings.push('Provide Original Return Ack No if an earlier return was filed for this year.');
  }
  if (act === 'ACT_2025') {
    warnings.push(
      'Income-tax Act, 2025 Rules & Portal Utility: Clauses follow enacted IT Act, 2025; final e-Filing JSON utility fields remain subject to CBDT IT Rules, 2026 final notification.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    checklistTotal: 5,
    checklistPassed:
      (pan && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan) ? 1 : 0) +
      (params.eligibility.eligible ? 1 : 0) +
      (!wb.auditFlag44AB || Boolean(wb.auditUdin && wb.auditUdin.length >= 12) ? 1 : 0) +
      (wb.bankIfsc && wb.bankIfsc.length >= 11 ? 1 : 0) +
      (params.taxableIncome >= 0 && params.totalTaxLiability >= 0 ? 1 : 0),
  };
}

export function buildActSpecificItrJson(params: {
  act: StatutoryActId;
  form: ItrFormType;
  fy: string;
  wb: ItrFormWorkbenchState;
  client?: ClientMaster | Deductor;
  filingType: ItrVersionFilingType;
  taxSummary: {
    entityType: TaxpayerEntityType;
    grossTotalIncome: number;
    taxableIncome: number;
    totalTaxLiability: number;
    creditsPaid: number;
    additionalTax140B: number;
    netPayableOrRefund: number;
  };
  validation: ActValidationReport;
}) {
  const is2025 = params.act === 'ACT_2025';
  const spec = is2025 ? ITR_2025_FORM_SPECS[params.form] : ITR_1961_FORM_SPECS[params.form];

  return {
    GoverningFramework: {
      ActCode: params.act,
      ActName: is2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961',
      RulesCitation: spec.ruleCitation,
      NotificationStatus: spec.notificationStatus,
      YearType: is2025 ? 'Unified Tax Year (Clause 3)' : 'Financial Year / Assessment Year',
      FinancialOrTaxYear: params.fy,
      AssessmentYear: is2025 ? null : ayOf(params.fy),
      TaxYear: is2025 ? params.fy : null,
    },
    ReturnHeader: {
      Form: params.form,
      FormTitle: spec.title,
      FilingType: params.filingType,
      FilingSection: params.wb.filingSection,
      ClientCode: params.wb.code,
      AssesseeName: params.client?.name || params.wb.code,
      PAN: (params.client?.pan || '').toUpperCase(),
      EntityType: params.taxSummary.entityType,
      ResidentialStatus: params.wb.residentialStatus,
      Regime: params.wb.taxRegime,
      Form10IEA_Or_OptOutRef: params.wb.form10IeaAck || null,
      GeneratedOn: todayISO(),
    },
    Schedules: {
      HeadSchedules: params.wb.headSchedules,
      Audit44AB_Or_Cl63: params.wb.auditFlag44AB
        ? { Form: params.wb.auditFormType, UDIN: params.wb.auditUdin }
        : null,
      CompanyCIN: params.form === 'ITR-6' ? params.wb.companyCin : undefined,
      TrustRegistrationURN: params.form === 'ITR-7' ? params.wb.trust12AbUrn : undefined,
      UpdatedReturnDetails:
        params.form === 'ITR-U'
          ? {
              OriginalAck: params.wb.itrUOriginalAck,
              Window: params.wb.itrUWindow,
              Reason: params.wb.itrUReason,
              AdditionalTax: params.taxSummary.additionalTax140B,
            }
          : undefined,
    },
    ComputationPartB: {
      GrossTotalIncome: params.taxSummary.grossTotalIncome,
      TotalTaxableIncome: params.taxSummary.taxableIncome,
      TotalTaxLiability: params.taxSummary.totalTaxLiability,
      AdditionalTax140B_Or_Cl267: params.taxSummary.additionalTax140B,
      TaxCreditsClaimed: {
        TDS: params.wb.tdsCreditClaimed,
        TCS: params.wb.tcsCreditClaimed,
        AdvanceTax: params.wb.advanceTaxPaid,
        SelfAssessmentTax: params.wb.selfAssessmentPaid,
        TotalCredits: params.taxSummary.creditsPaid,
      },
      NetTaxPayable: Math.max(0, params.taxSummary.netPayableOrRefund),
      RefundDue: Math.max(0, -params.taxSummary.netPayableOrRefund),
    },
    ValidationCheck: params.validation,
  };
}

export function createReturnVersionSnapshot(params: {
  act: StatutoryActId;
  form: ItrFormType;
  filingType: ItrVersionFilingType;
  wb: ItrFormWorkbenchState;
  totalIncome: number;
  totalTax: number;
  netPayableOrRefund: number;
  ackNo?: string;
  filedDate?: string;
  notes?: string;
  existingVersions?: ItrReturnVersionSnapshot[];
}): ItrReturnVersionSnapshot {
  const countForTuple = (params.existingVersions || []).filter(
    (v) =>
      v.code === params.wb.code &&
      v.fy === params.wb.fy &&
      v.formType === params.form &&
      v.actVersion === params.act
  ).length;

  return {
    id: `itrv-${uid()}`,
    versionLabel: `v${countForTuple + 1} · ${params.filingType}`,
    filingType: params.filingType,
    actVersion: params.act,
    formType: params.form,
    code: params.wb.code,
    fy: params.wb.fy,
    ayOrTy: params.act === 'ACT_2025' ? `TY ${params.wb.fy}` : `AY ${ayOf(params.wb.fy)}`,
    regime: params.wb.taxRegime,
    totalIncome: params.totalIncome,
    totalTax: params.totalTax,
    netPayableOrRefund: params.netPayableOrRefund,
    ackNo: params.ackNo,
    filedDate: params.filedDate,
    timestamp: new Date().toISOString(),
    notes: params.notes,
    workbenchSnapshot: JSON.parse(JSON.stringify(params.wb)),
  };
}

export function computeDualActReturnSummary(params: {
  act: StatutoryActId;
  form: ItrFormType;
  wb: ItrFormWorkbenchState;
  fy: string;
}) {
  const entityMap: Record<ItrFormType, TaxpayerEntityType> = {
    'ITR-1': params.wb.residentialStatus === 'NR' ? 'Non-Resident' : 'Individual (<60)',
    'ITR-2': params.wb.residentialStatus === 'NR' ? 'Non-Resident' : 'Individual (<60)',
    'ITR-3': params.wb.residentialStatus === 'NR' ? 'Non-Resident' : 'Individual (<60)',
    'ITR-4': 'Individual (<60)',
    'ITR-5': 'Partnership Firm',
    'ITR-6':
      params.wb.companySubType === 'Foreign Company (35%)'
        ? 'Foreign Company (35%)'
        : params.wb.companySubType === 'Domestic Regular'
        ? 'Domestic Company (Regular)'
        : 'Domestic Company (115BAA / 22%)',
    'ITR-7': 'Trust / Institution (Sec 11/12AB)',
    'ITR-U': 'Individual (<60)',
  };

  const entityType = entityMap[params.form];
  const schedules = createDefaultHeadSchedules(params.wb.headSchedules);
  const headTotals = computeHeadOfIncomeTotals(schedules, entityType.includes('Company') ? 'Domestic Company' : entityType === 'Partnership Firm' ? 'Firm / LLP' : 'Individual (<60)');

  const statutory = computeEntityStatutoryTax({
    entityType,
    act: params.act,
    preferredRegime: params.wb.taxRegime,
    headSchedules: schedules,
    matBookProfit: params.wb.mat115JbBookProfit || 0,
    trustVoluntaryReceipts: params.wb.trustReceiptsVoluntary || 0,
    trustApplicationAmount: params.wb.trustApplication85Pct || 0,
    trustAnonymous115Bbc: params.wb.trustAnonymous115Bbc || 0,
    fy: params.fy,
  });

  const creditsPaid =
    (params.wb.tdsCreditClaimed || 0) +
    (params.wb.tcsCreditClaimed || 0) +
    (params.wb.advanceTaxPaid || 0) +
    (params.wb.selfAssessmentPaid || 0);

  const additionalTax140B =
    params.form === 'ITR-U'
      ? computeSec140BAdditionalTax(
          Math.max(0, statutory.activeRegimeTax - creditsPaid),
          params.wb.itrUWindow || '0-12m (25%)'
        ).additionalTax
      : 0;

  const grossTotalIncome =
    headTotals.salaryNet +
    headTotals.hpNet +
    headTotals.pgbpComputedNet +
    headTotals.cgNet +
    headTotals.osNet;

  const netPayableOrRefund = statutory.activeRegimeTax + additionalTax140B - creditsPaid;

  return {
    entityType,
    headTotals,
    statutory,
    creditsPaid,
    additionalTax140B,
    grossTotalIncome,
    netPayableOrRefund,
  };
}
