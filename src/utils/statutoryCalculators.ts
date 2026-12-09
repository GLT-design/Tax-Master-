// Pure statutory calculation engines for FY 2026-27 TDS Chart, Firm/LLP Advance Tax,
// Sec 44AB(a) 5% Cash Transaction Test, and Partnership Firm Tax Audit Suite.

export interface TdsChartSectionRow {
  id: string;
  group: 'Salary' | 'Resident' | 'NonResident' | 'AnyPerson';
  sec2025: string;
  sec1961: string;
  nature: string;
  threshold: string;
  rateLabel: string;
  rateNumeric: number; // default numeric % for quick surcharge calculation
  nonPanRateNote: string;
  notes?: string;
}

export const TDS_CHART_FY26_27_SECTIONS: TdsChartSectionRow[] = [
  // Salary
  {
    id: '392-1-6',
    group: 'Salary',
    sec2025: '392(1)-(6)',
    sec1961: '192',
    nature: 'Salary Payments',
    threshold: 'Basic Exemption Limit',
    rateLabel: 'Normal Slab Rate (Default 115BAC / Old)',
    rateNumeric: 10,
    nonPanRateNote: 'Higher of applicable slab or 20% (Sec 397(1)(b))',
    notes: 'Employer adjusts Sec 192(2B) other income/losses reported with proof.',
  },
  {
    id: '392-7',
    group: 'Salary',
    sec2025: '392(7)',
    sec1961: '192A',
    nature: 'Premature Taxable EPF Withdrawal (<5 yrs continuous service)',
    threshold: '₹50,000',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: 'Maximum Marginal Rate (MMR ~30%+) if PAN not furnished',
  },
  // Resident 393(1)
  {
    id: '393-1-1-i',
    group: 'Resident',
    sec2025: '393(1)(1)(i)',
    sec1961: '194D',
    nature: 'Insurance Commission',
    threshold: '₹20,000 p.a.',
    rateLabel: '10% (Dom. Co.) / 5% (Others — Ind/HUF/Firm)',
    rateNumeric: 5,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-1-ii',
    group: 'Resident',
    sec2025: '393(1)(1)(ii)',
    sec1961: '194H',
    nature: 'Commission or Brokerage (not being insurance)',
    threshold: '₹20,000 p.a.',
    rateLabel: '2%',
    rateNumeric: 2,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-2-i',
    group: 'Resident',
    sec2025: '393(1)(2)(i)',
    sec1961: '194-IB',
    nature: 'Rent of Immovable Property by Individual/HUF (non-audit)',
    threshold: '₹50,000 per month / part of month',
    rateLabel: '2%',
    rateNumeric: 2,
    nonPanRateNote: '20% (capped at last month rent payable)',
  },
  {
    id: '393-1-2-ii',
    group: 'Resident',
    sec2025: '393(1)(2)(ii)',
    sec1961: '194-I',
    nature: 'Rent (Land/Building/Furniture vs Plant/Machinery)',
    threshold: '₹50,000 per month',
    rateLabel: '10% (Land/Building) / 2% (Plant & Machinery)',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-3-i',
    group: 'Resident',
    sec2025: '393(1)(3)(i)',
    sec1961: '194-IA',
    nature: 'Transfer of Immovable Property (other than rural agri land)',
    threshold: '₹50,00,000 (Higher of Consideration or SDV)',
    rateLabel: '1%',
    rateNumeric: 1,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-3-ii',
    group: 'Resident',
    sec2025: '393(1)(3)(ii)',
    sec1961: '194-IC',
    nature: 'Monetary Consideration under Joint Development Agreement (JDA)',
    threshold: 'No Threshold',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-3-iii',
    group: 'Resident',
    sec2025: '393(1)(3)(iii)',
    sec1961: '194LA',
    nature: 'Compulsory Acquisition Compensation (other than agri land)',
    threshold: '₹5,00,000 p.a.',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-4-i',
    group: 'Resident',
    sec2025: '393(1)(4)(i)',
    sec1961: '194K',
    nature: 'Income from Mutual Fund Units / Specified Units',
    threshold: '₹10,000 p.a.',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-4-ii',
    group: 'Resident',
    sec2025: '393(1)(4)(ii)-(iv)',
    sec1961: '194LBA / LBB / LBC',
    nature: 'Business Trust / Investment Fund / Securitisation Trust Income',
    threshold: 'No Threshold',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-5-i',
    group: 'Resident',
    sec2025: '393(1)(5)(i)',
    sec1961: '193',
    nature: 'Interest on Securities',
    threshold: '₹10,000 p.a.',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-5-ii',
    group: 'Resident',
    sec2025: '393(1)(5)(ii)',
    sec1961: '194A (Bank)',
    nature: 'Interest by Bank / Co-operative Bank / Post Office',
    threshold: '₹1,00,000 (Senior Citizen) / ₹50,000 (Others)',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-5-iii',
    group: 'Resident',
    sec2025: '393(1)(5)(iii)',
    sec1961: '194A (Other)',
    nature: 'Interest other than on Securities (NBFC / Trade / Firm)',
    threshold: '₹10,000 p.a.',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-6-i',
    group: 'Resident',
    sec2025: '393(1)(6)(i)',
    sec1961: '194C',
    nature: 'Payment to Contractors & Sub-Contractors',
    threshold: '₹30,000 single / ₹1,00,000 aggregate p.a.',
    rateLabel: '1% (Individual/HUF) / 2% (Others)',
    rateNumeric: 2,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-6-ii',
    group: 'Resident',
    sec2025: '393(1)(6)(ii)',
    sec1961: '194M',
    nature: 'Contract / Commission / Professional Fees by Individual/HUF (non-audit)',
    threshold: '₹50,00,000 p.a.',
    rateLabel: '2%',
    rateNumeric: 2,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-6-iii',
    group: 'Resident',
    sec2025: '393(1)(6)(iii)',
    sec1961: '194J',
    nature: 'Professional / Technical Services / Royalty / Director Fees',
    threshold: '₹50,000 p.a. per limb',
    rateLabel: '2% (FTS / Call Centre / Film Royalty) / 10% (Other Prof. / Director)',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-7',
    group: 'Resident',
    sec2025: '393(1)(7)',
    sec1961: '194',
    nature: 'Dividends by Domestic Company',
    threshold: '₹10,000 p.a. (non-cash nil threshold)',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-8-i',
    group: 'Resident',
    sec2025: '393(1)(8)(i)',
    sec1961: '194DA',
    nature: 'Life Insurance Policy Maturity Proceeds (Taxable sum)',
    threshold: '₹1,00,000 aggregate p.a.',
    rateLabel: '2%',
    rateNumeric: 2,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-8-ii',
    group: 'Resident',
    sec2025: '393(1)(8)(ii)',
    sec1961: '194Q',
    nature: 'Purchase of Goods (Buyer turnover > ₹10 Cr in preceding PY)',
    threshold: '₹50,00,000 p.a. per seller',
    rateLabel: '0.1% on excess over ₹50L',
    rateNumeric: 0.1,
    nonPanRateNote: '5% under Sec 397(1)(b) (special override)',
  },
  {
    id: '393-1-8-iv',
    group: 'Resident',
    sec2025: '393(1)(8)(iv)',
    sec1961: '194R',
    nature: 'Business Benefit or Perquisite',
    threshold: '₹20,000 p.a.',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-1-8-v',
    group: 'Resident',
    sec2025: '393(1)(8)(v)',
    sec1961: '194O',
    nature: 'E-Commerce Operator Payment to Participant',
    threshold: '₹5,00,000 (Ind/HUF with PAN); Nil others',
    rateLabel: '0.1%',
    rateNumeric: 0.1,
    nonPanRateNote: '5% under Sec 397(1)(b) (special override)',
  },
  {
    id: '393-1-8-vi',
    group: 'Resident',
    sec2025: '393(1)(8)(vi)',
    sec1961: '194S',
    nature: 'Transfer of Virtual Digital Asset (VDA / Crypto)',
    threshold: '₹50,000 (Specified Person) / ₹10,000 (Others)',
    rateLabel: '1%',
    rateNumeric: 1,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  // Non-Resident 393(2)
  {
    id: '393-2-1',
    group: 'NonResident',
    sec2025: '393(2)(1)-(2)',
    sec1961: '194E / 194LB',
    nature: 'Non-Resident Sportsperson / Entertainer (194E) or Infra Bond Int. (194LB)',
    threshold: 'No Threshold',
    rateLabel: '20% (194E) / 5% (194LB) + Surcharge & 4% Cess',
    rateNumeric: 20,
    nonPanRateNote: '20% or DTAA beneficial rate if TRC+Form 10F filed',
  },
  {
    id: '393-2-3',
    group: 'NonResident',
    sec2025: '393(2)(3)-(5)',
    sec1961: '194LC / 194LD',
    nature: 'Foreign Currency ECB / Rupee Denominated Bond / G-Sec Interest',
    threshold: 'No Threshold',
    rateLabel: '4% / 9% / 5% (as applicable) + Surcharge & 4% Cess',
    rateNumeric: 5,
    nonPanRateNote: '20% if PAN absent (subject to Rule 37BC relaxation)',
  },
  {
    id: '393-2-6',
    group: 'NonResident',
    sec2025: '393(2)(6)-(11)',
    sec1961: '196A / 196B / 196C',
    nature: 'NR Mutual Fund / GDR / Overseas Financial Org Units & LTCG',
    threshold: 'No Threshold',
    rateLabel: '20% (196A) / 10%-12.5% (196B/196C) + Surcharge & 4% Cess',
    rateNumeric: 20,
    nonPanRateNote: 'DTAA beneficial rate available with valid TRC + Form 10F',
  },
  {
    id: '393-2-12',
    group: 'NonResident',
    sec2025: '393(2)(12)-(14)',
    sec1961: '196D',
    nature: 'FII / FPI Securities Income & Capital Gains',
    threshold: 'No Threshold',
    rateLabel: '20% (Income) / 10% (IFSC) + Surcharge (10%/15% cap) & 4% Cess',
    rateNumeric: 20,
    nonPanRateNote: 'DTAA relief applicable on interest/dividends',
  },
  {
    id: '393-2-17',
    group: 'NonResident',
    sec2025: '393(2)(17)',
    sec1961: '195 (Residual)',
    nature: 'Any Other Sum Chargeable to Non-Resident / Foreign Company',
    threshold: 'No Threshold',
    rateLabel: '35% (Foreign Company) / 30% (Other NR) / 12.5% LTCG / 20% STCG 111A + SC + Cess',
    rateNumeric: 35,
    nonPanRateNote: 'DTAA rate (if lower & TRC + Form 10F + No PE cert provided)',
  },
  // Any Person 393(3)
  {
    id: '393-3-1',
    group: 'AnyPerson',
    sec2025: '393(3)(1)-(3)',
    sec1961: '194B / 194BA / 194BB',
    nature: 'Winnings from Lottery, Crossword, Online Games & Horse Races',
    threshold: '₹10,000 single (194B/BB) / Net Winnings (194BA)',
    rateLabel: '30%',
    rateNumeric: 30,
    nonPanRateNote: '30% (20% floor overridden by 30% base rate)',
  },
  {
    id: '393-3-4',
    group: 'AnyPerson',
    sec2025: '393(3)(4)',
    sec1961: '194G',
    nature: 'Commission on Sale of Lottery Tickets',
    threshold: '₹20,000 p.a.',
    rateLabel: '2%',
    rateNumeric: 2,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-3-5',
    group: 'AnyPerson',
    sec2025: '393(3)(5)',
    sec1961: '194N',
    nature: 'Cash Withdrawal from Bank / Co-op Society / Post Office',
    threshold: '₹1 Cr (₹3 Cr for Co-op Society); ₹20L if 3-yr ITR non-filer',
    rateLabel: '2% (or 5% above ₹1 Cr for 3-yr non-filer)',
    rateNumeric: 2,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-3-6',
    group: 'AnyPerson',
    sec2025: '393(3)(6)',
    sec1961: '194EE',
    nature: 'Payments out of National Savings Scheme (NSS)',
    threshold: '₹2,500 p.a.',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
  {
    id: '393-3-7',
    group: 'AnyPerson',
    sec2025: '393(3)(7)',
    sec1961: '194T',
    nature: 'Partner Salary / Remuneration / Commission / Bonus / Interest by Firm',
    threshold: '₹20,000 aggregate p.a.',
    rateLabel: '10%',
    rateNumeric: 10,
    nonPanRateNote: '20% under Sec 397(1)(b)',
  },
];

export type SurchargeEntityCategory =
  | 'ForeignCompany'
  | 'CooperativeSociety'
  | 'FirmLlpLocalAuthority'
  | 'AopCompaniesOnly'
  | 'IndividualHufAopBoi'
  | 'Sec196DFii';

export interface TdsSurchargeCalcInput {
  amount: number;
  baseRatePct: number;
  entityCategory: SurchargeEntityCategory;
  isDefault115Bac?: boolean; // caps surcharge at 25% for Individual/HUF
  isSpecialIncome111a112Div?: boolean; // caps surcharge at 15%
  hasPan: boolean;
  is194Qor194O?: boolean;
  applySurchargeAndCess: boolean; // False for domestic resident non-salary Sec 393(1)/(3); True for Salary & NR Sec 393(2)
}

export interface TdsSurchargeCalcResult {
  effectiveBaseRatePct: number;
  baseTds: number;
  surchargeRatePct: number;
  surchargeAmount: number;
  cessRatePct: number;
  cessAmount: number;
  totalTdsPayable: number;
  effectiveCombinedRatePct: number;
}

export function getSurchargeRatePctFy2627(
  amount: number,
  category: SurchargeEntityCategory,
  opts?: { isDefault115Bac?: boolean; isSpecialIncome111a112Div?: boolean }
): number {
  const amt = Math.max(0, amount);
  switch (category) {
    case 'ForeignCompany':
      if (amt > 10_00_00_000) return 5;
      if (amt > 1_00_00_000) return 2;
      return 0;
    case 'CooperativeSociety':
      if (amt > 10_00_00_000) return 12;
      if (amt > 1_00_00_000) return 7;
      return 0;
    case 'FirmLlpLocalAuthority':
      return amt > 1_00_00_000 ? 12 : 0;
    case 'AopCompaniesOnly':
      if (amt > 1_00_00_000) return 15;
      if (amt > 50_00_000) return 10;
      return 0;
    case 'Sec196DFii':
      if (amt > 1_00_00_000) return 15;
      if (amt > 50_00_000) return 10;
      return 0;
    case 'IndividualHufAopBoi': {
      let sc = 0;
      if (amt > 5_00_00_000) sc = 37;
      else if (amt > 2_00_00_000) sc = 25;
      else if (amt > 1_00_00_000) sc = 15;
      else if (amt > 50_00_000) sc = 10;
      if (opts?.isDefault115Bac && sc > 25) sc = 25;
      if (opts?.isSpecialIncome111a112Div && sc > 15) sc = 15;
      return sc;
    }
    default:
      return 0;
  }
}

export function computeTdsWithSurchargeAndCess(input: TdsSurchargeCalcInput): TdsSurchargeCalcResult {
  const amount = Math.max(0, Number(input.amount) || 0);
  const nonPanFloor = input.is194Qor194O ? 5 : 20;
  const effectiveBaseRatePct = input.hasPan
    ? Math.max(0, Number(input.baseRatePct) || 0)
    : Math.max(Number(input.baseRatePct) || 0, nonPanFloor);

  const baseTds = Math.round((amount * effectiveBaseRatePct) / 100);
  const surchargeRatePct = input.applySurchargeAndCess
    ? getSurchargeRatePctFy2627(amount, input.entityCategory, {
        isDefault115Bac: input.isDefault115Bac,
        isSpecialIncome111a112Div: input.isSpecialIncome111a112Div,
      })
    : 0;
  const surchargeAmount = Math.round((baseTds * surchargeRatePct) / 100);
  const cessRatePct = input.applySurchargeAndCess ? 4 : 0;
  const cessAmount = Math.round(((baseTds + surchargeAmount) * cessRatePct) / 100);
  const totalTdsPayable = baseTds + surchargeAmount + cessAmount;
  const effectiveCombinedRatePct = amount > 0 ? Number(((totalTdsPayable / amount) * 100).toFixed(3)) : 0;

  return {
    effectiveBaseRatePct,
    baseTds,
    surchargeRatePct,
    surchargeAmount,
    cessRatePct,
    cessAmount,
    totalTdsPayable,
    effectiveCombinedRatePct,
  };
}

// ---------------------------------------------------------------------------
// 2. FIRM / LLP ADVANCE TAX CALCULATOR FY 2026-27 (AY 2027-28)
// ---------------------------------------------------------------------------

export interface FirmLlpAdvanceTaxInput {
  businessIncomeBeforeRemuneration: number;
  partnerRemunerationAndInterestDisallowed: number;
  allowableSec40bRemuneration: number;
  housePropertyIncome: number;
  stcg111A: number;
  stcgNormal: number;
  ltcg112A: number;
  ltcgNormal: number;
  otherSourcesIncome: number;
  chapterViADeductions: number; // 80G / 80JJAA / etc.
  amtAdjustments80JjaaOrSec10AA: number; // for Adjusted Total Income u/s 115JC
  tdsCredit: number;
  tcsCredit: number;
  q1Paid: number; // up to 15 Jun 2026
  q2Paid: number; // up to 15 Sep 2026
  q3Paid: number; // up to 15 Dec 2026
  q4Paid: number; // up to 15 Mar 2027
  includeMarginalRelief: boolean;
  months234B: number; // typically 3..12 months from Apr 1, 2027
}

export interface FirmLlpAdvanceTaxInstallmentRow {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  dueDate: string;
  cumulativePct: number;
  cumulativeRequired: number;
  cumulativePaid: number;
  shortfall: number;
  months234C: number;
  interest234C: number;
  marginalPaymentNeeded: number;
}

export interface FirmLlpAdvanceTaxResult {
  netBusinessIncome: number;
  grossTotalIncome: number;
  taxableIncomeBeforeRound: number;
  roundedTotalIncome288A: number;
  normalIncome: number;
  taxOnNormal30Pct: number;
  taxOn111A20Pct: number;
  taxOn112A125Pct: number;
  taxOnLtcgNormal125Pct: number;
  basicIncomeTax: number;
  surchargeRaw: number;
  marginalRelief: number;
  surchargeNet: number;
  taxPlusSurcharge: number;
  cess4Pct: number;
  regularTaxLiability: number;
  adjustedTotalIncome: number;
  amtBase185Pct: number;
  amtSurcharge: number;
  amtCess: number;
  amtLiability: number;
  amtCreditGenerated: number;
  grossTaxPayable: number;
  netTdsTcsCredit: number;
  assessedAdvanceTaxLiability: number;
  sec208ThresholdMet: boolean; // >= ₹10,000
  sec234BThreshold90Pct: number;
  totalAdvanceTaxPaid: number;
  shortfallFor234B: number;
  sec234BTriggered: boolean;
  interest234B: number;
  installments: FirmLlpAdvanceTaxInstallmentRow[];
  totalInterest234C: number;
  totalInterest234BC: number;
  balanceTaxAndInterestPayable: number;
}

export function roundSec288A(val: number): number {
  return Math.max(0, Math.round(val / 10) * 10);
}

export function computeFirmLlpAdvanceTaxFy2627(input: FirmLlpAdvanceTaxInput): FirmLlpAdvanceTaxResult {
  const netBusinessIncome = Math.max(
    0,
    (Number(input.businessIncomeBeforeRemuneration) || 0) +
      (Number(input.partnerRemunerationAndInterestDisallowed) || 0) -
      (Number(input.allowableSec40bRemuneration) || 0)
  );
  const grossTotalIncome =
    netBusinessIncome +
    (Number(input.housePropertyIncome) || 0) +
    (Number(input.stcg111A) || 0) +
    (Number(input.stcgNormal) || 0) +
    (Number(input.ltcg112A) || 0) +
    (Number(input.ltcgNormal) || 0) +
    (Number(input.otherSourcesIncome) || 0);

  // Deductions u/Ch VI-A cannot reduce LTCG/STCG 111A
  const nonSpecialGti = Math.max(0, grossTotalIncome - (Number(input.stcg111A) || 0) - (Number(input.ltcg112A) || 0) - (Number(input.ltcgNormal) || 0));
  const allowableChVia = Math.min(nonSpecialGti, Math.max(0, Number(input.chapterViADeductions) || 0));
  const taxableIncomeBeforeRound = Math.max(0, grossTotalIncome - allowableChVia);
  const roundedTotalIncome288A = roundSec288A(taxableIncomeBeforeRound);

  const stcg111A = Math.max(0, Number(input.stcg111A) || 0);
  const ltcg112A = Math.max(0, Number(input.ltcg112A) || 0);
  const ltcgNormal = Math.max(0, Number(input.ltcgNormal) || 0);
  const normalIncome = Math.max(0, roundedTotalIncome288A - stcg111A - ltcg112A - ltcgNormal);

  const taxOnNormal30Pct = Math.round(normalIncome * 0.30);
  const taxOn111A20Pct = Math.round(stcg111A * 0.20); // Post-23 Jul 2024 rate 20%
  const taxOn112A125Pct = Math.round(Math.max(0, ltcg112A - 125000) * 0.125);
  const taxOnLtcgNormal125Pct = Math.round(ltcgNormal * 0.125);
  const basicIncomeTax = taxOnNormal30Pct + taxOn111A20Pct + taxOn112A125Pct + taxOnLtcgNormal125Pct;

  const surchargeRaw = roundedTotalIncome288A > 1_00_00_000 ? Math.round(basicIncomeTax * 0.12) : 0;
  let marginalRelief = 0;
  if (input.includeMarginalRelief && roundedTotalIncome288A > 1_00_00_000) {
    // Tax at exactly ₹1 Cr
    const ratioAt1Cr = Math.min(1, 1_00_00_000 / Math.max(1, roundedTotalIncome288A));
    const taxAt1Cr = Math.round(basicIncomeTax * ratioAt1Cr);
    const maxPayableCap = taxAt1Cr + (roundedTotalIncome288A - 1_00_00_000);
    if (basicIncomeTax + surchargeRaw > maxPayableCap) {
      marginalRelief = Math.max(0, basicIncomeTax + surchargeRaw - maxPayableCap);
    }
  }
  const surchargeNet = Math.max(0, surchargeRaw - marginalRelief);
  const taxPlusSurcharge = basicIncomeTax + surchargeNet;
  const cess4Pct = Math.round(taxPlusSurcharge * 0.04);
  const regularTaxLiability = taxPlusSurcharge + cess4Pct;

  // AMT u/s 115JC
  const adjustedTotalIncome = roundSec288A(roundedTotalIncome288A + Math.max(0, Number(input.amtAdjustments80JjaaOrSec10AA) || 0));
  const amtBase185Pct = Math.round(adjustedTotalIncome * 0.185);
  const amtSurcharge = adjustedTotalIncome > 1_00_00_000 ? Math.round(amtBase185Pct * 0.12) : 0;
  const amtCess = Math.round((amtBase185Pct + amtSurcharge) * 0.04);
  const amtLiability = amtBase185Pct + amtSurcharge + amtCess;
  const amtCreditGenerated = Math.max(0, amtLiability - regularTaxLiability);
  const grossTaxPayable = Math.max(regularTaxLiability, amtLiability);

  const netTdsTcsCredit = Math.max(0, Number(input.tdsCredit) || 0) + Math.max(0, Number(input.tcsCredit) || 0);
  const assessedAdvanceTaxLiability = Math.max(0, grossTaxPayable - netTdsTcsCredit);
  const sec208ThresholdMet = assessedAdvanceTaxLiability >= 10000;

  const q1 = Math.max(0, Number(input.q1Paid) || 0);
  const q2 = Math.max(0, Number(input.q2Paid) || 0);
  const q3 = Math.max(0, Number(input.q3Paid) || 0);
  const q4 = Math.max(0, Number(input.q4Paid) || 0);

  const scheduleDefs: Array<{ quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'; dueDate: string; pct: number; paidCum: number; months: number; gracePct?: number }> = [
    { quarter: 'Q1', dueDate: '15 Jun 2026', pct: 0.15, paidCum: q1, months: 3, gracePct: 0.12 },
    { quarter: 'Q2', dueDate: '15 Sep 2026', pct: 0.45, paidCum: q1 + q2, months: 3, gracePct: 0.36 },
    { quarter: 'Q3', dueDate: '15 Dec 2026', pct: 0.75, paidCum: q1 + q2 + q3, months: 3 },
    { quarter: 'Q4', dueDate: '15 Mar 2027', pct: 1.0, paidCum: q1 + q2 + q3 + q4, months: 1 },
  ];

  const installments: FirmLlpAdvanceTaxInstallmentRow[] = scheduleDefs.map((s) => {
    const cumulativeRequired = Math.round(assessedAdvanceTaxLiability * s.pct);
    const rawShortfall = Math.max(0, cumulativeRequired - s.paidCum);
    const graceMet = s.gracePct !== undefined && s.paidCum >= assessedAdvanceTaxLiability * s.gracePct;
    const shortfallForInterest = !sec208ThresholdMet || graceMet ? 0 : Math.floor(rawShortfall / 100) * 100;
    const interest234C = Math.round(shortfallForInterest * 0.01 * s.months);
    const marginalPaymentNeeded = Math.max(0, cumulativeRequired - s.paidCum);
    return {
      quarter: s.quarter,
      dueDate: s.dueDate,
      cumulativePct: Math.round(s.pct * 100),
      cumulativeRequired,
      cumulativePaid: s.paidCum,
      shortfall: rawShortfall,
      months234C: s.months,
      interest234C,
      marginalPaymentNeeded,
    };
  });

  const totalAdvanceTaxPaid = q1 + q2 + q3 + q4;
  const sec234BThreshold90Pct = Math.round(assessedAdvanceTaxLiability * 0.9);
  const sec234BTriggered = sec208ThresholdMet && totalAdvanceTaxPaid < sec234BThreshold90Pct;
  const shortfallFor234B = sec234BTriggered ? Math.floor(Math.max(0, assessedAdvanceTaxLiability - totalAdvanceTaxPaid) / 100) * 100 : 0;
  const months234B = Math.max(0, Math.min(24, Number(input.months234B) || 0));
  const interest234B = sec234BTriggered ? Math.round(shortfallFor234B * 0.01 * months234B) : 0;
  const totalInterest234C = installments.reduce((sum, r) => sum + r.interest234C, 0);
  const totalInterest234BC = interest234B + totalInterest234C;
  const balanceTaxAndInterestPayable = Math.max(0, assessedAdvanceTaxLiability - totalAdvanceTaxPaid) + totalInterest234BC;

  return {
    netBusinessIncome,
    grossTotalIncome,
    taxableIncomeBeforeRound,
    roundedTotalIncome288A,
    normalIncome,
    taxOnNormal30Pct,
    taxOn111A20Pct,
    taxOn112A125Pct,
    taxOnLtcgNormal125Pct,
    basicIncomeTax,
    surchargeRaw,
    marginalRelief,
    surchargeNet,
    taxPlusSurcharge,
    cess4Pct,
    regularTaxLiability,
    adjustedTotalIncome,
    amtBase185Pct,
    amtSurcharge,
    amtCess,
    amtLiability,
    amtCreditGenerated,
    grossTaxPayable,
    netTdsTcsCredit,
    assessedAdvanceTaxLiability,
    sec208ThresholdMet,
    sec234BThreshold90Pct,
    totalAdvanceTaxPaid,
    shortfallFor234B,
    sec234BTriggered,
    interest234B,
    installments,
    totalInterest234C,
    totalInterest234BC,
    balanceTaxAndInterestPayable,
  };
}

// ---------------------------------------------------------------------------
// 3. SEC 44AB(a) PROVISO 5% CASH TRANSACTION TEST
// ---------------------------------------------------------------------------

export interface CashTestLineItem {
  id: string;
  label: string;
  cashAmount: number;
  nonCashAmount: number;
}

export interface Sec44AbCashTestInput {
  turnover: number;
  thresholdPct: number; // default 5
  receipts: CashTestLineItem[];
  payments: CashTestLineItem[];
}

export interface Sec44AbCashTestResult {
  cashReceipts: number;
  nonCashReceipts: number;
  totalReceipts: number;
  cashReceiptsPct: number;
  cashPayments: number;
  nonCashPayments: number;
  totalPayments: number;
  cashPaymentsPct: number;
  condition1Pass: boolean;
  condition2Pass: boolean;
  bothConditionsPass: boolean;
  applicableLimitRupees: number; // 10 Cr or 1 Cr
  auditRequired: boolean;
  verdictLabel: string;
  penalty271BMax: number; // Min(0.5% of turnover, 150000)
}

export function computeSec44Ab5PctCashTest(input: Sec44AbCashTestInput): Sec44AbCashTestResult {
  const thresholdPct = Math.max(0.1, Number(input.thresholdPct) || 5);
  const cashReceipts = input.receipts.reduce((s, r) => s + Math.max(0, Number(r.cashAmount) || 0), 0);
  const nonCashReceipts = input.receipts.reduce((s, r) => s + Math.max(0, Number(r.nonCashAmount) || 0), 0);
  const totalReceipts = cashReceipts + nonCashReceipts;
  const cashReceiptsPct = totalReceipts > 0 ? Number(((cashReceipts / totalReceipts) * 100).toFixed(2)) : 0;

  const cashPayments = input.payments.reduce((s, p) => s + Math.max(0, Number(p.cashAmount) || 0), 0);
  const nonCashPayments = input.payments.reduce((s, p) => s + Math.max(0, Number(p.nonCashAmount) || 0), 0);
  const totalPayments = cashPayments + nonCashPayments;
  const cashPaymentsPct = totalPayments > 0 ? Number(((cashPayments / totalPayments) * 100).toFixed(2)) : 0;

  const condition1Pass = cashReceiptsPct <= thresholdPct;
  const condition2Pass = cashPaymentsPct <= thresholdPct;
  const bothConditionsPass = condition1Pass && condition2Pass;

  const applicableLimitRupees = bothConditionsPass ? 10_00_00_000 : 1_00_00_000;
  const turnover = Math.max(0, Number(input.turnover) || 0);
  const auditRequired = turnover > applicableLimitRupees;

  let verdictLabel = '';
  if (turnover > 10_00_00_000) {
    verdictLabel = 'TAX AUDIT MANDATORY — Turnover exceeds ₹10 Crore maximum threshold regardless of cash %';
  } else if (bothConditionsPass) {
    verdictLabel =
      turnover <= 10_00_00_000
        ? 'EXEMPT UNDER SEC 44AB(a) PROVISO — Enhanced ₹10 Cr Limit Applies (Cash Receipts & Payments ≤ threshold)'
        : 'TAX AUDIT MANDATORY — Turnover exceeds ₹10 Cr';
  } else {
    verdictLabel =
      turnover > 1_00_00_000
        ? 'TAX AUDIT MANDATORY — Cash Test Failed (Standard ₹1 Cr Limit Applies & Turnover > ₹1 Cr)'
        : 'TAX AUDIT NOT TRIGGERED — Cash Test Failed, however Turnover ≤ ₹1 Cr';
  }

  const penalty271BMax = auditRequired ? Math.min(150000, Math.round(turnover * 0.005)) : 0;

  return {
    cashReceipts,
    nonCashReceipts,
    totalReceipts,
    cashReceiptsPct,
    cashPayments,
    nonCashPayments,
    totalPayments,
    cashPaymentsPct,
    condition1Pass,
    condition2Pass,
    bothConditionsPass,
    applicableLimitRupees,
    auditRequired,
    verdictLabel,
    penalty271BMax,
  };
}

// ---------------------------------------------------------------------------
// 4. PARTNERSHIP FIRM TAX AUDIT SUITE CALCULATORS (SHEETS 11 - 15)
// ---------------------------------------------------------------------------

export interface FirmPartnerInput {
  id: string;
  name: string;
  workingPartner: boolean;
  sharePct: number;
  openingCapital: number;
  capitalAdded: number;
  drawings: number;
  interestPaidAmount: number;
  remunerationPaidAmount: number;
}

export interface FirmAssetBlockInput {
  id: string;
  blockName: string;
  ratePct: number;
  eligibleForAddlDep32iia: boolean;
  openingWdv: number;
  additionsGt180Days: number;
  additionsLt180Days: number;
  deletions: number;
}

export interface FirmMsmeVendorInput {
  id: string;
  vendorName: string;
  msmeCategory: 'Micro' | 'Small' | 'Medium' | 'Non-MSME';
  writtenAgreement: boolean;
  invoiceDate: string;
  dueDate: string;
  paymentDate: string; // empty if unpaid as of 31 Mar
  amount: number;
}

export interface FirmAuditCalculatorsInput {
  netProfitPerPnl: number;
  addBackRemunerationDebited: number;
  addBackInterestAbove12OrUnauth: number;
  addBackTaxProvisionOrDisallowed: number;
  lessIncomeTaxableOtherHeads: number; // HP, CG, OS
  lessBroughtForwardDep: number;
  totalInterestPaidToPartners: number;
  eligibleCapitalBaseFor12Pct: number;
  authorizedByDeed: boolean;
  actualRemunerationDebited: number;
  turnover: number;
  digitalReceiptsPct: number;
  cashPaymentsPct: number;
  optedOut44AdWithin5Yrs: boolean;
  assetBlocks: FirmAssetBlockInput[];
  msmeVendors: FirmMsmeVendorInput[];
  auditYearEndDate?: string; // e.g., '2026-03-31'
}

export function computePartnershipFirmAuditCalculators(input: FirmAuditCalculatorsInput) {
  // Sheet 11: Sec 40(b) Explanation 3 Book Profit
  const interestPaid = Math.max(0, Number(input.totalInterestPaidToPartners) || 0);
  const maxInterest12Pct = Math.round(Math.max(0, Number(input.eligibleCapitalBaseFor12Pct) || 0) * 0.12);
  const disallowedPartnerInterest = input.authorizedByDeed ? Math.max(0, interestPaid - maxInterest12Pct) : interestPaid;

  const bookProfit =
    (Number(input.netProfitPerPnl) || 0) +
    (Number(input.addBackRemunerationDebited) || 0) +
    (Number(input.addBackInterestAbove12OrUnauth) || disallowedPartnerInterest) +
    (Number(input.addBackTaxProvisionOrDisallowed) || 0) -
    (Number(input.lessIncomeTaxableOtherHeads) || 0) -
    (Number(input.lessBroughtForwardDep) || 0);

  // Finance Act 2024 (effective AY 2025-26 onwards): On first ₹6,00,000 or loss -> MAX(₹3,00,000, 90% of first ₹6L), Balance 60%
  const slab1Limit =
    bookProfit <= 0 ? 300000 : Math.max(300000, Math.round(Math.min(bookProfit, 600000) * 0.9));
  const slab2Limit = bookProfit > 600000 ? Math.round((bookProfit - 600000) * 0.6) : 0;
  const maxAllowableRemuneration = input.authorizedByDeed ? slab1Limit + slab2Limit : 0;
  const actualRem = Math.max(0, Number(input.actualRemunerationDebited) || 0);
  const allowableRemuneration = Math.min(actualRem, maxAllowableRemuneration);
  const disallowedRemuneration = Math.max(0, actualRem - allowableRemuneration);

  // Sheet 12: Sec 32 Depreciation + 20% Additional Dep u/s 32(1)(iia)
  const assetSchedule = input.assetBlocks.map((b) => {
    const netFullEligible = Math.max(0, b.openingWdv + b.additionsGt180Days - b.deletions);
    const normalDepFull = Math.round((netFullEligible * b.ratePct) / 100);
    const normalDepHalf = Math.round((b.additionsLt180Days * b.ratePct) / 200);
    const addlDepFull = b.eligibleForAddlDep32iia ? Math.round(b.additionsGt180Days * 0.2) : 0;
    const addlDepHalf = b.eligibleForAddlDep32iia ? Math.round(b.additionsLt180Days * 0.1) : 0;
    const totalDepreciation = normalDepFull + normalDepHalf + addlDepFull + addlDepHalf;
    const closingWdv = Math.max(0, b.openingWdv + b.additionsGt180Days + b.additionsLt180Days - b.deletions - totalDepreciation);
    return {
      ...b,
      normalDepFull,
      normalDepHalf,
      addlDepFull,
      addlDepHalf,
      totalDepreciation,
      closingWdv,
    };
  });
  const totalSec32Depreciation = assetSchedule.reduce((s, r) => s + r.totalDepreciation, 0);

  // Sheet 13: Sec 43B(h) MSME Overdue Disallowance Tracker
  const yearEnd = input.auditYearEndDate || '2026-03-31';
  const msmeAnalyzed = input.msmeVendors.map((v) => {
    const isMicroOrSmall = v.msmeCategory === 'Micro' || v.msmeCategory === 'Small';
    const maxDays = v.writtenAgreement ? 45 : 15;
    const invDate = new Date(v.invoiceDate);
    const statutoryDue = isNaN(invDate.getTime())
      ? v.dueDate
      : new Date(invDate.getTime() + maxDays * 86400000).toISOString().slice(0, 10);
    const unpaidAtYearEnd = !v.paymentDate || v.paymentDate > yearEnd;
    const paidBeyondTime = Boolean(v.paymentDate && v.paymentDate > statutoryDue && v.paymentDate > yearEnd);
    const disallowedAmount = isMicroOrSmall && (unpaidAtYearEnd && statutoryDue <= yearEnd || paidBeyondTime) ? v.amount : 0;
    return {
      ...v,
      maxDays,
      statutoryDue,
      disallowedAmount,
      status: !isMicroOrSmall
        ? 'Not Covered (Sec 43B(h) applies to Micro & Small only)'
        : disallowedAmount > 0
        ? 'DISALLOWED u/s 43B(h)'
        : 'Allowable',
    };
  });
  const total43bhDisallowance = msmeAnalyzed.reduce((s, r) => s + r.disallowedAmount, 0);

  // Sheet 14: Firm Tax Summary (30% + 12% > ₹1Cr + 4% Cess)
  const taxableFirmIncome = Math.max(
    0,
    bookProfit - allowableRemuneration + total43bhDisallowance
  );
  const firmBasicTax30 = Math.round(taxableFirmIncome * 0.3);
  const firmSurcharge12 = taxableFirmIncome > 1_00_00_000 ? Math.round(firmBasicTax30 * 0.12) : 0;
  const firmCess4 = Math.round((firmBasicTax30 + firmSurcharge12) * 0.04);
  const firmTotalTax = firmBasicTax30 + firmSurcharge12 + firmCess4;

  // Sheet 15: Sec 44AB & Sec 44AD Applicability
  const turnover = Math.max(0, Number(input.turnover) || 0);
  const digitalPct = Math.max(0, Math.min(100, Number(input.digitalReceiptsPct) || 0));
  const cashReceiptsPct = 100 - digitalPct;
  const cashPaymentsPct = Math.max(0, Math.min(100, Number(input.cashPaymentsPct) || 0));
  const qualifies10CrProviso = cashReceiptsPct <= 5 && cashPaymentsPct <= 5;
  const auditLimit44AB = qualifies10CrProviso ? 10_00_00_000 : 1_00_00_000;
  const adLimit = cashReceiptsPct <= 5 ? 3_00_00_000 : 2_00_00_000;
  const presumptiveProfit44AD =
    Math.round((turnover * (digitalPct / 100)) * 0.06) + Math.round((turnover * (cashReceiptsPct / 100)) * 0.08);
  const sec44abRequired = turnover > auditLimit44AB || (input.optedOut44AdWithin5Yrs && bookProfit < presumptiveProfit44AD);

  return {
    disallowedPartnerInterest,
    maxInterest12Pct,
    bookProfit,
    slab1Limit,
    slab2Limit,
    maxAllowableRemuneration,
    allowableRemuneration,
    disallowedRemuneration,
    assetSchedule,
    totalSec32Depreciation,
    msmeAnalyzed,
    total43bhDisallowance,
    taxableFirmIncome,
    firmBasicTax30,
    firmSurcharge12,
    firmCess4,
    firmTotalTax,
    qualifies10CrProviso,
    auditLimit44AB,
    adLimit,
    presumptiveProfit44AD,
    sec44abRequired,
  };
}
