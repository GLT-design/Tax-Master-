/**
 * Additional Practice Suite Constants, Tax Computation Engine (1961 & 2025 Regimes) & Statutory Templates
 */

import {
  GstReturnType,
  GstReturnStatus,
  Gst2bMatchStatus,
  ItrFormType,
  ItrFilingRecord,
  ItrFilingStatus,
  AuditClauseStatus,
  HeadOfIncomeSchedules,
  RocFormType,
  TaxComputationRecord,
} from '../types';

export const GST_RETURN_TYPES: GstReturnType[] = [
  'GSTR-1',
  'GSTR-1A',
  'GSTR-2A',
  'GSTR-2B',
  'GSTR-3B',
  'GSTR-4',
  'GSTR-5',
  'GSTR-5A',
  'GSTR-6',
  'GSTR-7',
  'GSTR-8',
  'GSTR-9',
  'GSTR-9C',
  'GSTR-10',
  'GSTR-11',
  'CMP-08',
  'ITC-04',
];

export const GST_FORM_DESCRIPTIONS: Record<GstReturnType, string> = {
  'GSTR-1': 'Statement of Outward Supplies (Monthly / QRMP)',
  'GSTR-1A': 'Optional Amendment to GSTR-1 prior to GSTR-3B',
  'GSTR-2A': 'Dynamic Auto-populated Inward Supplies View',
  'GSTR-2B': 'Static Auto-drafted ITC Statement (Rule 36(4) / Sec 16(2)(aa))',
  'GSTR-3B': 'Monthly / Quarterly Summary Return & Tax Payment',
  'GSTR-4': 'Annual Return for Composition Taxpayers',
  'GSTR-5': 'Return for Non-Resident Taxable Person',
  'GSTR-5A': 'Return for OIDAR Service Providers',
  'GSTR-6': 'Return for Input Service Distributor (ISD)',
  'GSTR-7': 'Return for GST TDS Deductors (Sec 51)',
  'GSTR-8': 'Statement for E-Commerce Operators TCS (Sec 52)',
  'GSTR-9': 'Annual Return for Regular Taxpayers',
  'GSTR-9C': 'Annual Reconciliation Statement & Certification',
  'GSTR-10': 'Final Return upon Cancellation of Registration',
  'GSTR-11': 'Statement of Inward Supplies by UIN Holders',
  'CMP-08': 'Quarterly Statement-cum-Challan for Composition Dealers',
  'ITC-04': 'Job Work Goods Dispatched / Received Statement',
};

export const GST_RETURN_STATUSES: GstReturnStatus[] = [
  'Not Started',
  'Data Pending',
  'Prepared',
  'Filed',
  'Nil Filed',
];

export const GST_2B_STATUSES: Gst2bMatchStatus[] = [
  'Matched',
  'Missing in GSTR-2B',
  'Amount Mismatch',
  'Ineligible Sec 17(5)',
  'Only in GSTR-2B',
];

export const ITR_FORM_TYPES: ItrFormType[] = [
  'ITR-1',
  'ITR-2',
  'ITR-3',
  'ITR-4',
  'ITR-5',
  'ITR-6',
  'ITR-7',
  'ITR-U',
];

export const ITR_FORM_DESCRIPTIONS: Record<ItrFormType, string> = {
  'ITR-1': 'Sahaj · Resident Individuals (Salary, 1 HP, Other Sources <= Rs. 50L)',
  'ITR-2': 'Individuals / HUF with Capital Gains, >1 HP, Foreign Assets (No PGBP)',
  'ITR-3': 'Individuals / HUF having Income from Business or Profession (PGBP)',
  'ITR-4': 'Sugam · Presumptive Business/Profession u/s 44AD / 44ADA / 44AE',
  'ITR-5': 'Partnership Firms, LLPs, AOPs, BOIs, Co-op Societies',
  'ITR-6': 'Companies other than those claiming Sec 11 Exemption',
  'ITR-7': 'Trusts, Political Parties, Scientific Research & Charitable Institutions',
  'ITR-U': 'Updated Return u/s 139(8A) / IT Act 2025 Equivalent (within 24/48 months)',
};

export const ITR_FILING_STATUSES: ItrFilingStatus[] = [
  'Not Started',
  'Computation Ready',
  'Filed (Pending e-Verify)',
  'e-Verified',
  'Processed u/s 143(1)',
  'Defective u/s 139(9)',
];

export const AUDIT_CLAUSE_STATUSES: AuditClauseStatus[] = [
  'Verified',
  'Observation Noted',
  'Pending Working Paper',
  'Not Applicable',
];

export const ROC_FORM_TYPES: RocFormType[] = [
  'AOC-4',
  'MGT-7 / 7A',
  'ADT-1',
  'DIR-3 KYC',
  'DPT-3',
  'MSME-1',
  'LLP Form 8',
  'LLP Form 11',
];

/**
 * Key ICAI Form 3CD Clauses checklist for quick generation per client/FY
 */
export const STANDARD_3CD_CLAUSES: Array<{ clauseNo: string; title: string }> = [
  { clauseNo: 'Clause 1', title: 'Name of the Assessee' },
  { clauseNo: 'Clause 2', title: 'Address of the Assessee' },
  { clauseNo: 'Clause 3', title: 'Permanent Account Number (PAN) or Aadhaar Number' },
  { clauseNo: 'Clause 4', title: 'Indirect Tax Registration Numbers (GSTIN, Excise, Service Tax, etc.)' },
  { clauseNo: 'Clause 5', title: 'Status of the Assessee (Individual / Firm / LLP / Company / etc.)' },
  { clauseNo: 'Clause 6', title: 'Previous Year (01-Apr to 31-Mar)' },
  { clauseNo: 'Clause 7', title: 'Assessment Year' },
  { clauseNo: 'Clause 8', title: 'Relevant Clause of Sec 44AB under which Audit has been conducted & Opted Regime (8a)' },
  { clauseNo: 'Clause 9', title: 'Partners / Members Names, Profit-Sharing Ratios & Changes therein (9a/9b)' },
  { clauseNo: 'Clause 10', title: 'Nature of Business / Profession & NIC Sector Codes (10a/10b)' },
  { clauseNo: 'Clause 11', title: 'Books of Account Prescribed, Maintained, Computerized & Examined u/s 44AA (11a–11c)' },
  { clauseNo: 'Clause 12', title: 'Presumptive Income u/s 44AD / 44ADA / 44AE / 44BB / 44BBB included in P&L' },
  { clauseNo: 'Clause 13', title: 'Method of Accounting (Sec 145), Changes & ICDS I–X Adjustments & Disclosures' },
  { clauseNo: 'Clause 14', title: 'Method of Valuation of Closing Stock & Sec 145A Inclusive Tax Deviation Impact' },
  { clauseNo: 'Clause 15', title: 'Capital Asset Converted into Stock-in-Trade u/s 45(2)' },
  { clauseNo: 'Clause 16', title: 'Amounts Not Credited to Profit & Loss Account (Sec 28, Proforma, Escalation, Capital Receipts)' },
  { clauseNo: 'Clause 17', title: 'Transfer of Land or Building below Stamp Duty Value u/s 43CA / 50C' },
  { clauseNo: 'Clause 18', title: 'Particulars of Depreciation Allowable u/s 32 (Block-wise WDV, <180d & 32(1)(iia))' },
  { clauseNo: 'Clause 19', title: 'Amounts Admissible u/s 32AC / 32AD / 33AB / 35 / 35AD / 35D / 35DD' },
  { clauseNo: 'Clause 20', title: 'Employee Bonus/Commission u/s 36(1)(ii) & PF/ESI Due Date Deposit Check u/s 36(1)(va)' },
  { clauseNo: 'Clause 21', title: 'Capital, Personal, CSR (21a), 40(a) TDS Defaults (21b), 40(b) Partner (21c), 40A(3) Cash & Sec 14A' },
  { clauseNo: 'Clause 22', title: 'Interest Inadmissible u/s 23 MSMED Act & Micro/Small Creditor Delays u/s 43B(h)' },
  { clauseNo: 'Clause 23', title: 'Particulars of Payments to Specified Related Persons u/s 40A(2)(b)' },
  { clauseNo: 'Clause 24', title: 'Amounts Deemed to be Profits & Gains u/s 32AC / 33AB / 33ABA / 33AC' },
  { clauseNo: 'Clause 25', title: 'Any Amount of Profit Chargeable to Tax u/s 41 (Liability Write-Back / Remission)' },
  { clauseNo: 'Clause 26', title: 'Sums Allowable Only on Actual Payment u/s 43B(a)–(h) before Sec 139(1) Due Date' },
  { clauseNo: 'Clause 27', title: 'Central Value Added Tax / GST ITC Availed/Utilised & Prior Period Income / Expenditure' },
  { clauseNo: 'Clause 28', title: 'Receipt of Shares without/inadequate Consideration u/s 56(2)(viia) (Firm/Closely-Held Co.)' },
  { clauseNo: 'Clause 29', title: 'Consideration for Issue of Shares exceeding FMV (56(2)(viib)), Forfeited Advance (ix) & Gifts (x)' },
  { clauseNo: 'Clause 30', title: 'Hundi Borrowing/Repayment (69D), Primary/Secondary TP Adj (92CE), Sec 94B & GAAR (96)' },
  { clauseNo: 'Clause 31', title: 'Loans/Deposits/Specified Sums >= ₹20,000 u/s 269SS / 269T & Cash Receipts >= ₹2L u/s 269ST' },
  { clauseNo: 'Clause 32', title: 'Brought Forward Loss / Unabsorbed Depreciation, Sec 79 Change & Speculation Losses' },
  { clauseNo: 'Clause 33', title: 'Chapter VI-A & Sec 10A/10AA Deductions Claimed (80G, 80JJAA, 80IBA, etc.)' },
  { clauseNo: 'Clause 34', title: 'TDS / TCS Compliance (incl. Sec 194T), Quarterly Return Dates & 201(1A) / 234E Interest' },
  { clauseNo: 'Clause 35', title: 'Quantitative Details of Principal Items Traded / Manufactured & Yield / Shortage' },
  { clauseNo: 'Clause 36', title: 'Deemed Dividend u/s 2(22)(e) (Cl. 36A) & Buyback Consideration u/s 2(22)(f) (Cl. 36B)' },
  { clauseNo: 'Clause 37', title: 'Cost Audit Report carried out u/s 148 of Companies Act & Disqualifications' },
  { clauseNo: 'Clause 38', title: 'Excise / CENVAT Audit carried out under Sec 72A of Central Excise Act' },
  { clauseNo: 'Clause 39', title: 'Service / Indirect Tax Valuation Audit under Sec 72A of Finance Act' },
  { clauseNo: 'Clause 40', title: 'Accounting Ratios: Total Turnover, GP/Turnover, NP/Turnover & Stock-in-Trade/Turnover' },
  { clauseNo: 'Clause 41', title: 'Details of Demand Raised or Refund Issued under Tax Laws other than Income Tax Act' },
  { clauseNo: 'Clause 42', title: 'Statement of Financial Transaction (Form 61 / 61A / 61B) Furnishing Details' },
  { clauseNo: 'Clause 43', title: 'Country-by-Country Report (Form 3CEAD) Furnishing Details u/s 286(2)' },
  { clauseNo: 'Clause 44', title: 'Break-up of Total Expenditure into GST-Registered (Composition/Other) & Unregistered Entities' },
];

export interface TaxComparisonResult {
  grossTotalIncome: number;
  oldDeductionsTotal: number;
  oldStandardDeduction?: number;
  oldChapVIA?: number;
  newStandardDeduction: number;
  oldTaxableIncome: number;
  newTaxableIncome: number;
  oldBaseTax?: number;
  newBaseTax?: number;
  oldNormalSlabTax?: number;
  newNormalSlabTax?: number;
  oldSpecialRateTax?: number;
  newSpecialRateTax?: number;
  ltcg112AExemptionApplied?: number;
  oldSurcharge?: number;
  newSurcharge?: number;
  oldSlabTax: number;
  newSlabTax: number;
  oldRebate87A: number;
  newRebate87A: number;
  oldCess: number;
  newCess: number;
  oldTotalTax: number;
  newTotalTax: number;
  recommended: 'New' | 'Old';
  savings: number;
  icaiNotes?: string[];
}

const round288 = (n: number): number => Math.round(n / 10) * 10;

export interface HeadComputationBreakdown {
  salaryGross: number;
  salaryExempt10: number;
  salarySec16Other: number;
  salaryNet: number;
  salaryEmployerNps80CCD2: number;
  hpGrossRent: number;
  hpMunicipalTax: number;
  hpNav: number;
  hpStdDed24a: number;
  hpInterest24bAllowed: number;
  hpNet: number;
  hpLossCarryForward: number;
  pgbpGross: number;
  pgbpMsme43BhDisallowance: number;
  pgbpPartnerRemun40b: number;
  pgbpComputedNet: number;
  cgGross: number;
  cgExempt54: number;
  cgNet: number;
  stcg111ATaxable: number;
  ltcg112AGross: number;
  ltcg112ATaxableAbove125k: number;
  ltcgOtherTaxable: number;
  cgPreJuly2024Option: '12.5%_no_index' | '20%_with_index';
  osGross: number;
  osFamilyPensionDed57iia: number;
  osBuybackDeemedDividend: number;
  osVdaAndGamingTaxable: number;
  osNet: number;
  bfLossesTotal: number;
  lossesSetOffApplied: number;
  lossesCarryForward: number;
  deductions80C: number;
  deductions80D: number;
  deductionsOther: number;
  chapViaItemizedTotal: number;
}

export function computeSec140BAdditionalTax(
  taxPlusInterestPayable: number,
  window?: ItrFilingRecord['itrUWindow'] | string
): { ratePct: number; additionalTax: number } {
  const base = Math.max(0, Math.round(taxPlusInterestPayable || 0));
  if (!window) return { ratePct: 25, additionalTax: Math.round(base * 0.25) };
  if (window.includes('70%')) return { ratePct: 70, additionalTax: Math.round(base * 0.7) };
  if (window.includes('60%')) return { ratePct: 60, additionalTax: Math.round(base * 0.6) };
  if (window.includes('50%')) return { ratePct: 50, additionalTax: Math.round(base * 0.5) };
  return { ratePct: 25, additionalTax: Math.round(base * 0.25) };
}

export function createDefaultHeadSchedules(partial?: HeadOfIncomeSchedules): HeadOfIncomeSchedules {
  return {
    salary: {
      basicAndAllowances: partial?.salary?.basicAndAllowances || 0,
      perquisitesAndProfits: partial?.salary?.perquisitesAndProfits || 0,
      exemptAllowancesSec10: partial?.salary?.exemptAllowancesSec10 || 0,
      entertainmentAllowance16ii: partial?.salary?.entertainmentAllowance16ii || 0,
      professionalTax16iii: partial?.salary?.professionalTax16iii || 0,
      gratuityLeaveExempt10: partial?.salary?.gratuityLeaveExempt10 || 0,
      employerNps80CCD2: partial?.salary?.employerNps80CCD2 || 0,
    },
    houseProperty: {
      propertyType: partial?.houseProperty?.propertyType || 'Self-Occupied',
      grossRentReceived: partial?.houseProperty?.grossRentReceived || 0,
      municipalTaxesPaid: partial?.houseProperty?.municipalTaxesPaid || 0,
      interestBorrowedCapital24b: partial?.houseProperty?.interestBorrowedCapital24b || 0,
      arrearsRentReceived: partial?.houseProperty?.arrearsRentReceived || 0,
      preConstructionInt24b: partial?.houseProperty?.preConstructionInt24b || 0,
    },
    pgbp: {
      mode: partial?.pgbp?.mode || 'Regular Books',
      grossTurnoverOrReceipts: partial?.pgbp?.grossTurnoverOrReceipts || 0,
      digitalReceipts: partial?.pgbp?.digitalReceipts || 0,
      cashReceipts: partial?.pgbp?.cashReceipts || 0,
      netProfitAsPerBooks: partial?.pgbp?.netProfitAsPerBooks || 0,
      disallowancesSec37_40a_43Bh: partial?.pgbp?.disallowancesSec37_40a_43Bh || 0,
      msme43BhDisallowance: partial?.pgbp?.msme43BhDisallowance || 0,
      partnerRemun40b: partial?.pgbp?.partnerRemun40b || 0,
      sec44aePresumptive: partial?.pgbp?.sec44aePresumptive || 0,
      depreciationSec32: partial?.pgbp?.depreciationSec32 || 0,
    },
    capitalGains: {
      stcg111A: partial?.capitalGains?.stcg111A || 0,
      stcgOthers: partial?.capitalGains?.stcgOthers || 0,
      ltcg112A: partial?.capitalGains?.ltcg112A || 0,
      ltcgOthers: partial?.capitalGains?.ltcgOthers || 0,
      exemptionsSec54_54F: partial?.capitalGains?.exemptionsSec54_54F || 0,
      sec54EC_bonds: partial?.capitalGains?.sec54EC_bonds || 0,
      cgPreJuly2024PropertyChoice: partial?.capitalGains?.cgPreJuly2024PropertyChoice || '12.5%_no_index',
      unlistedBuybackLoss2_22_f: partial?.capitalGains?.unlistedBuybackLoss2_22_f || 0,
    },
    otherSources: {
      savingsInterest: partial?.otherSources?.savingsInterest || 0,
      fdAndBondsInterest: partial?.otherSources?.fdAndBondsInterest || 0,
      dividendIncome: partial?.otherSources?.dividendIncome || 0,
      buybackDeemedDividend2_22_f: partial?.otherSources?.buybackDeemedDividend2_22_f || 0,
      familyPensionGross: partial?.otherSources?.familyPensionGross || 0,
      winnings115BB: partial?.otherSources?.winnings115BB || 0,
      vdaCrypto115BBH: partial?.otherSources?.vdaCrypto115BBH || 0,
      onlineGaming115BBJ: partial?.otherSources?.onlineGaming115BBJ || 0,
      gifts56_2_x: partial?.otherSources?.gifts56_2_x || 0,
      otherMiscIncome: partial?.otherSources?.otherMiscIncome || 0,
    },
    lossesSetOff: {
      bfHousePropertyLoss: partial?.lossesSetOff?.bfHousePropertyLoss || 0,
      bfBusinessLoss: partial?.lossesSetOff?.bfBusinessLoss || 0,
      bfStcl: partial?.lossesSetOff?.bfStcl || 0,
      bfLtcl: partial?.lossesSetOff?.bfLtcl || 0,
      currentYrSetOffApplied: partial?.lossesSetOff?.currentYrSetOffApplied || 0,
    },
    chapVIA: {
      sec80C: partial?.chapVIA?.sec80C || 0,
      sec80CCD1B: partial?.chapVIA?.sec80CCD1B || 0,
      sec80CCD2: partial?.chapVIA?.sec80CCD2 || 0,
      sec80D: partial?.chapVIA?.sec80D || 0,
      sec80E: partial?.chapVIA?.sec80E || 0,
      sec80G: partial?.chapVIA?.sec80G || 0,
      sec80TTA_TTB: partial?.chapVIA?.sec80TTA_TTB || 0,
      otherVia: partial?.chapVIA?.otherVia || 0,
    },
  };
}

/**
 * Computes net taxable income per statutory Head of Income (Salaries, House Property, PGBP,
 * Capital Gains, Other Sources), Loss Set-Off w/ Sec 71(3A) Rs. 2L HP cap, and itemized Chapter VI-A
 * reflecting Finance (No. 2) Act 2024, Finance Act 2025 & ICAI Guidance Notes.
 */
export function computeHeadOfIncomeTotals(
  rawSchedules: HeadOfIncomeSchedules | undefined,
  category: TaxComputationRecord['category']
): HeadComputationBreakdown {
  const s = createDefaultHeadSchedules(rawSchedules);

  // 1. Salaries (Sec 15-17; Std Ded 16(ia) Rs. 75k New / Rs. 50k Old applied inside computeOldVsNewTax)
  const sal = s.salary!;
  const salaryGross = Math.round((sal.basicAndAllowances || 0) + (sal.perquisitesAndProfits || 0));
  const salaryExempt10 = Math.min(
    salaryGross,
    Math.max(0, Math.round((sal.exemptAllowancesSec10 || 0) + (sal.gratuityLeaveExempt10 || 0)))
  );
  const salarySec16Other = Math.max(
    0,
    Math.round((sal.entertainmentAllowance16ii || 0) + (sal.professionalTax16iii || 0))
  );
  const salaryNet = Math.max(0, salaryGross - salaryExempt10 - salarySec16Other);
  const salaryEmployerNps80CCD2 = Math.max(0, Math.round(sal.employerNps80CCD2 || 0));

  // 2. House Property (Sec 22-25A & Sec 71(3A) Rs. 2,00,000 inter-head loss set-off cap)
  const hp = s.houseProperty!;
  const hpGrossRent =
    hp.propertyType === 'Self-Occupied'
      ? 0
      : Math.max(0, Math.round((hp.grossRentReceived || 0) + (hp.arrearsRentReceived || 0)));
  const hpMunicipalTax =
    hp.propertyType === 'Self-Occupied'
      ? 0
      : Math.min(hpGrossRent, Math.max(0, Math.round(hp.municipalTaxesPaid || 0)));
  const hpNav = Math.max(0, hpGrossRent - hpMunicipalTax);
  const hpStdDed24a = hp.propertyType === 'Self-Occupied' ? 0 : Math.round(hpNav * 0.3);
  const rawInt24b = Math.max(
    0,
    Math.round((hp.interestBorrowedCapital24b || 0) + (hp.preConstructionInt24b || 0))
  );
  const hpInterest24bAllowed =
    hp.propertyType === 'Self-Occupied' ? Math.min(200000, rawInt24b) : rawInt24b;
  const rawHpNet = hpNav - hpStdDed24a - hpInterest24bAllowed;
  const hpNet = rawHpNet < -200000 ? -200000 : rawHpNet;
  const hpLossCarryForward = rawHpNet < -200000 ? Math.abs(rawHpNet + 200000) : 0;

  // 3. PGBP (Regular incl. 43B(h) MSME & 40(b) Partner Remun vs Presumptive 44AD/44ADA/44AE)
  const bp = s.pgbp!;
  const pgbpGross = Math.max(0, Math.round(bp.grossTurnoverOrReceipts || 0));
  const pgbpMsme43BhDisallowance = Math.max(0, Math.round(bp.msme43BhDisallowance || 0));
  const pgbpPartnerRemun40b = Math.max(0, Math.round(bp.partnerRemun40b || 0));
  let pgbpComputedNet = 0;
  if (bp.mode === 'Presumptive 44AD (6%/8%)') {
    const digital = Math.min(pgbpGross, Math.max(0, Math.round(bp.digitalReceipts || 0)));
    const cash = Math.max(0, pgbpGross - digital);
    const presumptiveFloor = Math.round(digital * 0.06 + cash * 0.08);
    pgbpComputedNet = Math.max(presumptiveFloor, Math.round(bp.netProfitAsPerBooks || 0));
  } else if (bp.mode === 'Presumptive 44ADA (50%)') {
    const presumptiveFloor = Math.round(pgbpGross * 0.5);
    pgbpComputedNet = Math.max(presumptiveFloor, Math.round(bp.netProfitAsPerBooks || 0));
  } else if (bp.mode === 'Presumptive 44AE (Goods Carriage)') {
    pgbpComputedNet = Math.max(
      Math.round(bp.sec44aePresumptive || 0),
      Math.round(bp.netProfitAsPerBooks || 0)
    );
  } else {
    pgbpComputedNet = Math.round(
      (bp.netProfitAsPerBooks || 0) +
        (bp.disallowancesSec37_40a_43Bh || 0) +
        pgbpMsme43BhDisallowance -
        (bp.depreciationSec32 || 0) -
        (category === 'Firm / LLP' ? pgbpPartnerRemun40b : 0)
    );
  }

  // 4. Capital Gains (Finance (No. 2) Act 2024: 111A @ 20%, 112A @ 12.5% above Rs. 1.25L, 112 @ 12.5%/20%)
  const cg = s.capitalGains!;
  const stcg111AGross = Math.max(0, Math.round(cg.stcg111A || 0));
  const stcgOthersGross = Math.max(0, Math.round(cg.stcgOthers || 0));
  const ltcg112AGross = Math.max(0, Math.round(cg.ltcg112A || 0));
  const ltcgOthersGross = Math.max(0, Math.round(cg.ltcgOthers || 0));
  const cgGross = stcg111AGross + stcgOthersGross + ltcg112AGross + ltcgOthersGross;
  const totalSec54Exempt = Math.max(
    0,
    Math.round((cg.exemptionsSec54_54F || 0) + Math.min(5000000, cg.sec54EC_bonds || 0))
  );
  // Buyback capital loss post 01-Oct-2024 u/s 46A/2(22)(f) adjusts first against other CG
  const buybackCapLoss = Math.max(0, Math.round(cg.unlistedBuybackLoss2_22_f || 0));
  const cgExempt54 = Math.min(Math.max(0, cgGross), totalSec54Exempt);
  const cgNet = Math.max(0, cgGross - cgExempt54 - Math.min(Math.max(0, cgGross - cgExempt54), buybackCapLoss));
  // Pro-rata attribution for special-rate buckets after Sec 54/54EC exemption
  const totalLtcgGross = ltcg112AGross + ltcgOthersGross;
  const ltcgRemaining = Math.max(0, totalLtcgGross - Math.min(totalLtcgGross, cgExempt54));
  const ltcg112AAfter54 =
    totalLtcgGross > 0 ? Math.round((ltcg112AGross / totalLtcgGross) * ltcgRemaining) : 0;
  const ltcgOtherTaxable = Math.max(0, ltcgRemaining - ltcg112AAfter54);
  const ltcg112ATaxableAbove125k = Math.max(0, ltcg112AAfter54 - 125000);
  const stcg111ATaxable = stcg111AGross;

  // 5. Other Sources (Sec 56-57 incl. 57(iia) Family Pension Rs. 25,000, Buyback 2(22)(f), VDA 115BBH, Gaming 115BBJ)
  const os = s.otherSources!;
  const fpGross = Math.max(0, Math.round(os.familyPensionGross || 0));
  const osFamilyPensionDed57iia = fpGross > 0 ? Math.min(25000, Math.round(fpGross / 3)) : 0;
  const osBuybackDeemedDividend = Math.max(0, Math.round(os.buybackDeemedDividend2_22_f || 0));
  const osVdaAndGamingTaxable = Math.max(
    0,
    Math.round((os.vdaCrypto115BBH || 0) + (os.onlineGaming115BBJ || 0) + (os.winnings115BB || 0))
  );
  const osGross = Math.round(
    (os.savingsInterest || 0) +
      (os.fdAndBondsInterest || 0) +
      (os.dividendIncome || 0) +
      osBuybackDeemedDividend +
      fpGross +
      osVdaAndGamingTaxable +
      (os.gifts56_2_x || 0) +
      (os.otherMiscIncome || 0)
  );
  const osNet = Math.max(0, osGross - osFamilyPensionDed57iia);

  // 6. Brought-Forward Loss Set-Off & Carry-Forward
  const ls = s.lossesSetOff!;
  const bfLossesTotal = Math.max(
    0,
    Math.round((ls.bfHousePropertyLoss || 0) + (ls.bfBusinessLoss || 0) + (ls.bfStcl || 0) + (ls.bfLtcl || 0))
  );
  const preLossIncome = Math.max(0, salaryNet + hpNet + pgbpComputedNet + cgNet + osNet);
  const lossesSetOffApplied = Math.min(
    preLossIncome,
    Math.max(0, Math.round(ls.currentYrSetOffApplied || 0))
  );
  const lossesCarryForward = Math.max(0, bfLossesTotal - lossesSetOffApplied) + hpLossCarryForward;

  // 7. Itemized Chapter VI-A Deductions
  const ch = s.chapVIA!;
  const isSenior = category === 'Senior Citizen (60-80)' || category === 'Super Senior (80+)';
  const deductions80C = Math.min(150000, Math.max(0, Math.round(ch.sec80C || 0)));
  const deductions80D = Math.min(isSenior ? 100000 : 50000, Math.max(0, Math.round(ch.sec80D || 0)));
  const cap80CCD1B = Math.min(50000, Math.max(0, Math.round(ch.sec80CCD1B || 0)));
  const effective80CCD2 = Math.max(ch.sec80CCD2 || 0, salaryEmployerNps80CCD2);
  const cap80TT = Math.min(isSenior ? 50000 : 10000, Math.max(0, Math.round(ch.sec80TTA_TTB || 0)));
  const deductionsOther = Math.max(
    0,
    Math.round(cap80CCD1B + effective80CCD2 + (ch.sec80E || 0) + (ch.sec80G || 0) + cap80TT + (ch.otherVia || 0))
  );

  return {
    salaryGross,
    salaryExempt10,
    salarySec16Other,
    salaryNet,
    salaryEmployerNps80CCD2,
    hpGrossRent,
    hpMunicipalTax,
    hpNav,
    hpStdDed24a,
    hpInterest24bAllowed,
    hpNet,
    hpLossCarryForward,
    pgbpGross,
    pgbpMsme43BhDisallowance,
    pgbpPartnerRemun40b,
    pgbpComputedNet,
    cgGross,
    cgExempt54,
    cgNet,
    stcg111ATaxable,
    ltcg112AGross,
    ltcg112ATaxableAbove125k,
    ltcgOtherTaxable,
    cgPreJuly2024Option: cg.cgPreJuly2024PropertyChoice || '12.5%_no_index',
    osGross,
    osFamilyPensionDed57iia,
    osBuybackDeemedDividend,
    osVdaAndGamingTaxable,
    osNet,
    bfLossesTotal,
    lossesSetOffApplied,
    lossesCarryForward,
    deductions80C,
    deductions80D,
    deductionsOther,
    chapViaItemizedTotal: deductions80C + deductions80D + deductionsOther,
  };
}

/**
 * Computes Old Regime vs New Regime (u/s 115BAC / Finance Act 2025 slabs & IT Act 2025 compatibility)
 * with ICAI-aligned Sec 288A/288B rounding, Special-Rate Taxation (111A 20%, 112A 12.5% > Rs. 1.25L,
 * 112 12.5%/20%, VDA 115BBH/115BBJ 30%), Sec 87A special-rate exclusion & marginal relief, surcharge & 4% Cess.
 */
export function computeOldVsNewTax(params: {
  category: 'Individual (<60)' | 'Senior Citizen (60-80)' | 'Super Senior (80+)' | 'Firm / LLP' | 'Domestic Company';
  salaryIncome: number;
  housePropertyIncome: number;
  businessIncome: number;
  capitalGains: number;
  otherSources: number;
  deductions80C: number;
  deductions80D: number;
  deductionsOther: number;
  headSchedules?: HeadOfIncomeSchedules;
}): TaxComparisonResult {
  const gross = Math.round(
    (params.salaryIncome || 0) +
      (params.housePropertyIncome || 0) +
      (params.businessIncome || 0) +
      (params.capitalGains || 0) +
      (params.otherSources || 0)
  );

  const bd = params.headSchedules ? computeHeadOfIncomeTotals(params.headSchedules, params.category) : undefined;
  const stcg111A = bd ? Math.min(Math.max(0, params.capitalGains), bd.stcg111ATaxable) : 0;
  const ltcg112AGross = bd ? bd.ltcg112AGross : 0;
  const ltcg112ATaxable = bd ? bd.ltcg112ATaxableAbove125k : 0;
  const ltcg112AExempt = Math.min(ltcg112AGross, 125000);
  const ltcgOther = bd ? bd.ltcgOtherTaxable : 0;
  const vdaAndGaming = bd ? bd.osVdaAndGamingTaxable : 0;
  const ltcgOtherRate = bd?.cgPreJuly2024Option === '20%_with_index' ? 0.2 : 0.125;

  const specialTaxRaw = Math.round(
    stcg111A * 0.2 + ltcg112ATaxable * 0.125 + ltcgOther * ltcgOtherRate + vdaAndGaming * 0.3
  );
  // Total special-rate income included inside gross
  const totalSpecialIncome = stcg111A + ltcg112AGross + ltcgOther + vdaAndGaming;

  const icaiNotes: string[] = [];
  if (stcg111A > 0) icaiNotes.push('STCG u/s 111A taxed at 20% (Finance (No. 2) Act 2024).');
  if (ltcg112AGross > 0) icaiNotes.push('LTCG u/s 112A: Rs. 1,25,000 exemption applied; balance taxed at 12.5%.');
  if (ltcgOther > 0) icaiNotes.push(`LTCG Others u/s 112 computed at ${ltcgOtherRate === 0.2 ? '20% (pre-23-Jul-2024 indexed option)' : '12.5% (without indexation)'}.`);
  if (vdaAndGaming > 0) icaiNotes.push('VDA u/s 115BBH & Winnings u/s 115BB/115BBJ taxed at flat 30% without Ch. VI-A/87A relief.');

  // Corporate / Firm Flat Rate handling
  if (params.category === 'Firm / LLP') {
    const taxable = Math.max(0, round288(gross));
    const normalTaxable = Math.max(0, taxable - totalSpecialIncome);
    const normalSlab = Math.round(normalTaxable * 0.3);
    const baseTax = normalSlab + specialTaxRaw;
    const surcharge = taxable > 10000000 ? Math.round(baseTax * 0.12) : 0;
    const cess = Math.round((baseTax + surcharge) * 0.04);
    const total = round288(baseTax + surcharge + cess);
    if (bd && bd.pgbpPartnerRemun40b > 0) {
      icaiNotes.push('Sec 40(b) Partner Remuneration ceiling (Finance (No. 2) Act 2024): Rs. 3,00,000 or 90% on first Rs. 6L book profit, 60% on balance.');
    }
    return {
      grossTotalIncome: gross,
      oldDeductionsTotal: 0,
      oldStandardDeduction: 0,
      oldChapVIA: 0,
      newStandardDeduction: 0,
      oldTaxableIncome: taxable,
      newTaxableIncome: taxable,
      oldBaseTax: baseTax,
      newBaseTax: baseTax,
      oldNormalSlabTax: normalSlab,
      newNormalSlabTax: normalSlab,
      oldSpecialRateTax: specialTaxRaw,
      newSpecialRateTax: specialTaxRaw,
      ltcg112AExemptionApplied: ltcg112AExempt,
      oldSurcharge: surcharge,
      newSurcharge: surcharge,
      oldSlabTax: baseTax + surcharge,
      newSlabTax: baseTax + surcharge,
      oldRebate87A: 0,
      newRebate87A: 0,
      oldCess: cess,
      newCess: cess,
      oldTotalTax: total,
      newTotalTax: total,
      recommended: 'New',
      savings: 0,
      icaiNotes,
    };
  }

  if (params.category === 'Domestic Company') {
    const taxable = Math.max(0, round288(gross));
    const normalTaxable = Math.max(0, taxable - totalSpecialIncome);
    const oldNormalSlab = Math.round(normalTaxable * 0.25);
    const newNormalSlab = Math.round(normalTaxable * 0.22); // Sec 115BAA
    const oldSlab = oldNormalSlab + specialTaxRaw;
    const newSlab = newNormalSlab + specialTaxRaw;
    const newSurcharge = Math.round(newSlab * 0.1); // 10% mandatory surcharge under 115BAA
    const oldSurcharge =
      taxable > 100000000
        ? Math.round(oldSlab * 0.12)
        : taxable > 10000000
        ? Math.round(oldSlab * 0.07)
        : 0;
    const oldCess = Math.round((oldSlab + oldSurcharge) * 0.04);
    const newCess = Math.round((newSlab + newSurcharge) * 0.04);
    const oldTot = round288(oldSlab + oldSurcharge + oldCess);
    const newTot = round288(newSlab + newSurcharge + newCess);
    return {
      grossTotalIncome: gross,
      oldDeductionsTotal: 0,
      oldStandardDeduction: 0,
      oldChapVIA: 0,
      newStandardDeduction: 0,
      oldTaxableIncome: taxable,
      newTaxableIncome: taxable,
      oldBaseTax: oldSlab,
      newBaseTax: newSlab,
      oldNormalSlabTax: oldNormalSlab,
      newNormalSlabTax: newNormalSlab,
      oldSpecialRateTax: specialTaxRaw,
      newSpecialRateTax: specialTaxRaw,
      ltcg112AExemptionApplied: ltcg112AExempt,
      oldSurcharge,
      newSurcharge,
      oldSlabTax: oldSlab + oldSurcharge,
      newSlabTax: newSlab + newSurcharge,
      oldRebate87A: 0,
      newRebate87A: 0,
      oldCess,
      newCess,
      oldTotalTax: oldTot,
      newTotalTax: newTot,
      recommended: newTot <= oldTot ? 'New' : 'Old',
      savings: Math.abs(oldTot - newTot),
      icaiNotes,
    };
  }

  // Individuals / HUF / Senior Citizens
  const oldStdDed = params.salaryIncome > 0 ? Math.min(50000, params.salaryIncome) : 0;
  const newStdDed = params.salaryIncome > 0 ? Math.min(75000, params.salaryIncome) : 0;
  // Sec 80CCD(2) Employer NPS up to 14% is allowable under 115BAC New Regime as well
  const employerNps80CCD2 = bd?.salaryEmployerNps80CCD2 || 0;

  const cap80D = params.category === 'Individual (<60)' ? 50000 : 100000;
  const ch6a =
    Math.min(150000, params.deductions80C || 0) +
    Math.min(cap80D, params.deductions80D || 0) +
    (params.deductionsOther || 0);

  const oldTaxable = Math.max(0, round288(gross - oldStdDed - ch6a));
  const newTaxable = Math.max(0, round288(gross - newStdDed - employerNps80CCD2));

  // Separate Normal Taxable Income vs Special Rate Income
  const oldNormalTaxable = Math.max(0, oldTaxable - totalSpecialIncome);
  const newNormalTaxable = Math.max(0, newTaxable - totalSpecialIncome);

  // Old Regime Slabs on normal income
  let basicExemption = 250000;
  if (params.category === 'Senior Citizen (60-80)') basicExemption = 300000;
  if (params.category === 'Super Senior (80+)') basicExemption = 500000;

  let oldNormalSlabTax = 0;
  if (oldNormalTaxable > basicExemption) {
    if (basicExemption < 500000) {
      oldNormalSlabTax += Math.max(0, Math.min(oldNormalTaxable, 500000) - basicExemption) * 0.05;
    }
    oldNormalSlabTax += Math.max(0, Math.min(oldNormalTaxable, 1000000) - 500000) * 0.2;
    oldNormalSlabTax += Math.max(0, oldNormalTaxable - 1000000) * 0.3;
  }
  oldNormalSlabTax = Math.round(oldNormalSlabTax);
  const oldBaseTax = oldNormalSlabTax + specialTaxRaw;
  // Sec 87A Rebate (Old Regime): Rs. 12,500 up to Rs. 5L total income; LTCG 112A & VDA 115BBH/115BBJ excluded from 87A rebate
  const oldEligibleForRebateTax = oldNormalSlabTax + Math.round(stcg111A * 0.2 + ltcgOther * ltcgOtherRate);
  const oldRebate = oldTaxable <= 500000 ? Math.min(oldEligibleForRebateTax, 12500) : 0;
  const oldAfterRebate = Math.max(0, oldBaseTax - oldRebate);
  const oldSurchargeRate =
    oldTaxable > 50000000
      ? 0.37
      : oldTaxable > 20000000
      ? 0.25
      : oldTaxable > 10000000
      ? 0.15
      : oldTaxable > 5000000
      ? 0.1
      : 0;
  const oldSurcharge = Math.round(oldAfterRebate * oldSurchargeRate);
  const oldCess = Math.round((oldAfterRebate + oldSurcharge) * 0.04);
  const oldTotalTax = round288(oldAfterRebate + oldSurcharge + oldCess);

  // New Regime (115BAC Finance Act 2025 Slabs: 0-4L Nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, >24L 30%)
  let newNormalSlabTax = 0;
  if (newNormalTaxable > 400000) {
    newNormalSlabTax += Math.max(0, Math.min(newNormalTaxable, 800000) - 400000) * 0.05;
    newNormalSlabTax += Math.max(0, Math.min(newNormalTaxable, 1200000) - 800000) * 0.1;
    newNormalSlabTax += Math.max(0, Math.min(newNormalTaxable, 1600000) - 1200000) * 0.15;
    newNormalSlabTax += Math.max(0, Math.min(newNormalTaxable, 2000000) - 1600000) * 0.2;
    newNormalSlabTax += Math.max(0, Math.min(newNormalTaxable, 2400000) - 2000000) * 0.25;
    newNormalSlabTax += Math.max(0, newNormalTaxable - 2400000) * 0.3;
  }
  newNormalSlabTax = Math.round(newNormalSlabTax);
  const newBaseTax = newNormalSlabTax + specialTaxRaw;
  // Finance Act 2025 / ICAI Clarification: Sec 87A rebate (up to Rs. 60,000 when normal taxable <= Rs. 12L)
  // applies ONLY to normal slab tax; special-rate incomes (111A, 112A, 112, 115BBH, 115BBJ) cannot claim 87A rebate.
  let newNormalRebate = newNormalTaxable <= 1200000 ? Math.min(newNormalSlabTax, 60000) : 0;
  let newNormalAfterRebate = Math.max(0, newNormalSlabTax - newNormalRebate);
  if (newNormalTaxable > 1200000 && newNormalAfterRebate > newNormalTaxable - 1200000) {
    newNormalRebate = Math.max(0, newNormalSlabTax - (newNormalTaxable - 1200000));
    newNormalAfterRebate = newNormalTaxable - 1200000;
  }
  const newRebate = newNormalRebate;
  const newAfterRebate = newNormalAfterRebate + specialTaxRaw;
  const newSurchargeRate =
    newTaxable > 20000000 ? 0.25 : newTaxable > 10000000 ? 0.15 : newTaxable > 5000000 ? 0.1 : 0;
  const newSurcharge = Math.round(newAfterRebate * newSurchargeRate);
  const newCess = Math.round((newAfterRebate + newSurcharge) * 0.04);
  const newTotalTax = round288(newAfterRebate + newSurcharge + newCess);

  if (totalSpecialIncome > 0 && (newNormalTaxable <= 1200000 || oldTaxable <= 500000)) {
    icaiNotes.push('Sec 87A rebate restricted to normal slab tax (special-rate CG/VDA excluded per ICAI & Finance Act 2025).');
  }
  if (employerNps80CCD2 > 0) {
    icaiNotes.push(`Employer NPS contribution u/s 80CCD(2) (Rs. ${employerNps80CCD2.toLocaleString('en-IN')}) allowed under both Old & 115BAC New Regimes.`);
  }

  return {
    grossTotalIncome: gross,
    oldDeductionsTotal: oldStdDed + ch6a,
    oldStandardDeduction: oldStdDed,
    oldChapVIA: ch6a,
    newStandardDeduction: newStdDed,
    oldTaxableIncome: oldTaxable,
    newTaxableIncome: newTaxable,
    oldBaseTax,
    newBaseTax,
    oldNormalSlabTax,
    newNormalSlabTax,
    oldSpecialRateTax: specialTaxRaw,
    newSpecialRateTax: specialTaxRaw,
    ltcg112AExemptionApplied: ltcg112AExempt,
    oldSurcharge,
    newSurcharge,
    oldSlabTax: oldAfterRebate + oldSurcharge,
    newSlabTax: newAfterRebate + newSurcharge,
    oldRebate87A: oldRebate,
    newRebate87A: newRebate,
    oldCess,
    newCess,
    oldTotalTax,
    newTotalTax,
    recommended: newTotalTax <= oldTotalTax ? 'New' : 'Old',
    savings: Math.abs(oldTotalTax - newTotalTax),
    icaiNotes,
  };
}

export interface ItInterest234Result {
  assessedTaxShortfall: number;
  interest234A: number;
  interest234B: number;
  interest234C: number;
  totalInterest: number;
  netPayableOrRefund: number; // positive = payable, negative = refund
  explanation: string[];
}

/**
 * Computes statutory Interest u/s 234A (late filing), 234B (advance tax <90% of assessed tax),
 * and 234C (deferment of advance tax instalments) for Income Tax Returns (1961 & 2025 Acts).
 */
export function computeItInterest234ABC(params: {
  totalTaxLiability: number;
  tdsAndTcsCredits: number;
  advanceTaxPaid: number;
  selfAssessmentTaxPaid?: number;
  monthsDelayInFiling?: number;
  monthsFromAprilToPayment?: number;
  is2025Act?: boolean;
}): ItInterest234Result {
  const assessedTax = Math.max(0, (params.totalTaxLiability || 0) - (params.tdsAndTcsCredits || 0));
  const advPaid = params.advanceTaxPaid || 0;
  const satPaid = params.selfAssessmentTaxPaid || 0;
  const shortfallAfterCredits = Math.max(0, assessedTax - advPaid - satPaid);
  const explanation: string[] = [];

  // 234A: 1% per month on tax unpaid after TDS + Advance Tax on filing delay
  const delayMonthsA = Math.max(0, Math.round(params.monthsDelayInFiling || 0));
  const interest234A = delayMonthsA > 0 ? Math.round(shortfallAfterCredits * 0.01 * delayMonthsA) : 0;
  if (interest234A > 0) {
    explanation.push(`Sec 234A (${delayMonthsA} mo @ 1%/mo on Rs. ${shortfallAfterCredits.toLocaleString('en-IN')}): Rs. ${interest234A.toLocaleString('en-IN')}`);
  }

  // 234B: 1% per month from 1st April of AY if Advance Tax < 90% of Assessed Tax and Assessed Tax >= 10,000
  let interest234B = 0;
  const monthsB = Math.max(0, Math.round(params.monthsFromAprilToPayment ?? 4));
  if (assessedTax >= 10000 && advPaid < assessedTax * 0.9 && monthsB > 0) {
    const baseB = Math.max(0, assessedTax - advPaid);
    interest234B = Math.round(baseB * 0.01 * monthsB);
    explanation.push(`Sec 234B (Adv Tax < 90% of Assessed Rs. ${assessedTax.toLocaleString('en-IN')}; ${monthsB} mo @ 1%): Rs. ${interest234B.toLocaleString('en-IN')}`);
  }

  // 234C: Deferment of advance tax instalments when assessed tax >= 10,000 and advance tax shortfall exists
  let interest234C = 0;
  if (assessedTax >= 10000 && advPaid < assessedTax) {
    // Simplified transparent shortfall calculation assuming proportional instalments across Q1/Q2/Q3 (15%/45%/75%) & Q4 (100%)
    const q4Shortfall = Math.max(0, assessedTax - advPaid);
    interest234C = Math.round(q4Shortfall * 0.01);
    explanation.push(`Sec 234C (Deferment 1% on Q4 instalment shortfall Rs. ${q4Shortfall.toLocaleString('en-IN')}): Rs. ${interest234C.toLocaleString('en-IN')}`);
  }

  const totalInterest = interest234A + interest234B + interest234C;
  const netBeforeInterest = (params.totalTaxLiability || 0) - (params.tdsAndTcsCredits || 0) - advPaid - satPaid;
  const netPayableOrRefund = Math.round(netBeforeInterest + totalInterest);
  explanation.push(
    params.is2025Act
      ? 'Computed under corresponding Interest provisions of Income-tax Act, 2025 (1% per month).'
      : 'Computed under Sections 234A, 234B & 234C of Income-tax Act, 1961.'
  );

  return {
    assessedTaxShortfall: shortfallAfterCredits,
    interest234A,
    interest234B,
    interest234C,
    totalInterest,
    netPayableOrRefund,
    explanation,
  };
}

/**
 * Adds N days to an ISO YYYY-MM-DD date string
 */
export function addDaysISO(isoDate: string, days: number): string {
  if (!isoDate) return '';
  const ts = Date.parse(isoDate + 'T00:00:00Z');
  if (isNaN(ts)) return '';
  return new Date(ts + days * 864e5).toISOString().slice(0, 10);
}
