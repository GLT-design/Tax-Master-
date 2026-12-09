import jsPDF from 'jspdf';
import {
  ClientMaster,
  Deductor,
  HeadOfIncomeSchedules,
  ItImportedRecord,
  ItrFilingRecord,
  ItrFormType,
  TaxComputationRecord,
} from '../types';
import {
  computeHeadOfIncomeTotals,
  computeOldVsNewTax,
  createDefaultHeadSchedules,
  HeadComputationBreakdown,
  TaxComparisonResult,
} from './practiceSuites';
import { ItrFormWorkbenchState } from '../types';
import { ayOf, fmtD, is2025Act, todayISO } from './tds';

export interface ItrFormMeta {
  form: ItrFormType;
  officialTitle: string;
  eligibility: string;
  keySchedules: string[];
  statutorySection: string;
  icaiUpdates: string[];
}

export const ITR_FORM_METADATA: Record<ItrFormType, ItrFormMeta> = {
  'ITR-1': {
    form: 'ITR-1',
    officialTitle: 'ITR-1 (SAHAJ) — Indian Income Tax Return',
    eligibility: 'For Resident Individuals having Total Income up to Rs. 50 Lakh from Salaries, One House Property, Other Sources (incl. LTCG u/s 112A <= Rs. 1.25L notified eligibility) & Agricultural Income up to Rs. 5,000.',
    keySchedules: ['Part A – General Information', 'Schedule S (Salaries · Sec 16(ia) Rs. 75k New / Rs. 50k Old)', 'Schedule HP (One House Property · Sec 24(a)/(b))', 'Schedule OS (57(iia) Family Pension Rs. 25k)', 'Schedule LTCG 112A (up to Rs. 1.25L)', 'Schedule VI-A & Employer NPS 80CCD(2) 14%', 'Part B-TI & Part B-TTI (115BAC 0-24L & Rs. 12L 87A)', 'Verification'],
    statutorySection: 'Rule 12(1)(a) · Sec 139(1)',
    icaiUpdates: [
      'Salaries: Sec 16(ia) Std Deduction Rs. 75,000 (115BAC New) / Rs. 50,000 (Old); Employer NPS u/s 80CCD(2) up to 14% in New Regime.',
      'House Property: Sec 24(b) Rs. 2L interest cap in Old Regime (Nil for Self-Occupied in New Regime); Let-out residential letting strictly under HP.',
      'Other Sources: Family Pension deduction u/s 57(iia) enhanced to Rs. 25,000 (1/3rd) under 115BAC; LTCG u/s 112A up to Rs. 1.25L notified for Sahaj.',
      'Finance Act 2025 115BAC: 0-4L Nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, >24L 30% + 87A Rs. 60k rebate up to Rs. 12L.',
    ],
  },
  'ITR-2': {
    form: 'ITR-2',
    officialTitle: 'ITR-2 — Return of Income (Individuals / HUFs without PGBP)',
    eligibility: 'For Individuals & HUFs not having PGBP Income (covers Capital Gains u/s 111A/112A/112, >1 House Property, Buyback Deemed Dividend u/s 2(22)(f), VDA 115BBH, Foreign Assets / ESOPs).',
    keySchedules: ['Part A – General Information', 'Schedule S & HP (Multiple Properties + Sec 71(3A) Rs. 2L Cap)', 'Schedule CG (STCG 111A @ 20% · LTCG 112A/112 @ 12.5%)', 'Schedule 112A & Buyback u/s 2(22)(f)', 'Schedule VDA (Sec 115BBH @ 30%) & 115BBJ Gaming', 'Schedule AL (Threshold Rs. 1 Cr) & FA', 'Schedule VI-A & Part B-TI / TTI (87A Special Rate Exclusion)', 'Verification'],
    statutorySection: 'Rule 12(1)(b) · Sec 139(1)',
    icaiUpdates: [
      'Capital Gains (Finance (No. 2) Act 2024): Holding period 12m (listed) / 24m (others); STCG 111A @ 20%; LTCG 112A & 112 @ 12.5%; 112A exemption Rs. 1,25,000.',
      'Immovable Property: Resident Ind/HUF pre-23-Jul-2024 land/building option between 12.5% (no indexation) vs 20% (with indexation); Sec 54F Rs. 10 Cr cap.',
      'Other Sources & VDA: Buyback proceeds w.e.f. 01-Oct-2024 taxed as Deemed Dividend u/s 2(22)(f) with cost as capital loss; VDA u/s 115BBH & Gaming u/s 115BBJ @ 30%.',
      'ICAI 87A Rule: Sec 87A rebate (Rs. 60k New / Rs. 12.5k Old) applies only on normal slab tax, excluding special-rate CG (111A/112A) & VDA.',
    ],
  },
  'ITR-3': {
    form: 'ITR-3',
    officialTitle: 'ITR-3 — Return for Individuals / HUFs having Business or Profession',
    eligibility: 'For Individuals & HUFs carrying on Proprietary Business or Profession (includes Balance Sheet, P&L A/c, MSME Sec 43B(h) Disallowance, Sec 44AB Tax Audit, Form 3CD UDIN & Special-Rate CG).',
    keySchedules: ['Part A – General & Form 10-IEA Opt-Out Ack', 'Part A – BS & P&L', 'Schedule BP (incl. MSME Sec 43B(h) 15/45-day Disallowance)', 'Schedule DPM / DOA / DEP (Sec 32)', 'Schedule CG (111A 20% / 112A 12.5% > Rs. 1.25L) & Schedule VDA', 'Schedule BFLA / CFL (Sec 71(3A) Rs. 2L HP & Sec 72 Bus Loss)', 'Audit u/s 44AB (3CB-3CD UDIN) & Verification'],
    statutorySection: 'Rule 12(1)(c) · Sec 139(1) / 44AB',
    icaiUpdates: [
      'PGBP Sec 43B(h): Unpaid payables to Micro/Small enterprises beyond 15/45 days under MSMED Act disallowed in computation & reported in Form 3CD Cl. 22/26.',
      'Tax Audit u/s 44AB: Rs. 1 Cr turnover threshold (Rs. 10 Cr if cash receipts & payments <= 5%); Mandatory 18-digit ICAI UDIN within 60 days.',
      'Regime Election: Business assessee opting into Old Regime must file Form 10-IEA on or before Sec 139(1) due date.',
      'All 5 Heads: Full integration of Salaries (16(ia) Rs. 75k), HP (24/71(3A)), PGBP (43B(h)/32/40(a)), CG (20%/12.5% + Rs. 1.25L) & OS (115BBH/57(iia)).',
    ],
  },
  'ITR-4': {
    form: 'ITR-4',
    officialTitle: 'ITR-4 (SUGAM) — Presumptive Business / Profession Return',
    eligibility: 'For Resident Individuals, HUFs & Firms (other than LLP) opting for Presumptive Taxation u/s 44AD (turnover <= Rs. 3 Cr), 44ADA (receipts <= Rs. 75L) or 44AE (Goods Carriage) + LTCG 112A up to Rs. 1.25L.',
    keySchedules: ['Part A – General Information & 10-IEA', 'Schedule BP (44AD Rs. 3 Cr @ 6%/8% · 44ADA Rs. 75L @ 50% · 44AE)', 'Gross Digital vs Cash Receipts Disclosure (<= 5% cash)', 'Schedule HP (1 Property) & OS (57(iia) Rs. 25k)', 'Schedule 112A (<= Rs. 1.25L) & VI-A', 'Part B-TI & Part B-TTI', 'Verification'],
    statutorySection: 'Rule 12(1)(ca) · Sec 44AD / 44ADA / 44AE',
    icaiUpdates: [
      'Presumptive Limits Enhanced: Sec 44AD Rs. 3 Cr & Sec 44ADA Rs. 75 Lakh where aggregate cash receipts do not exceed 5% of total turnover/gross receipts.',
      'Presumptive Floors: Sec 44AD 6% (digital/bank) & 8% (cash/other); Sec 44ADA 50% for notified professions; Sec 44AE heavy/light vehicle monthly norm.',
      'Sec 112A LTCG: Sugam extended to allow reporting of LTCG u/s 112A up to Rs. 1,25,000 exemption limit without shifting to ITR-3.',
      'Advance Tax: Presumptive 44AD/44ADA assessees pay 100% Advance Tax in single installment by 15th March.',
    ],
  },
  'ITR-5': {
    form: 'ITR-5',
    officialTitle: 'ITR-5 — Return for Firms, LLPs, AOPs, BOIs & Co-op Societies',
    eligibility: 'For Partnership Firms, LLPs, AOPs, BOIs, Co-operative Societies & Business Trusts (includes revised Partner Remuneration u/s 40(b), MSME 43B(h) & AMT u/s 115JC).',
    keySchedules: ['Part A – General & Partners / Members Share Ratio', 'Part A – BS & P&L', 'Schedule BP (43B(h) MSME & Revised Sec 40(b) Remuneration)', 'Schedule CG (111A 20% / 112A & 112 12.5%)', 'Schedule AMT / AMTC (Sec 115JC)', 'Part B-TI & TTI (30% + Surcharge + 4% Cess)', 'Tax Audit 44AB & Verification'],
    statutorySection: 'Rule 12(1)(e) · Sec 139(1) / 40(b)',
    icaiUpdates: [
      'Sec 40(b) Partner Remuneration (Finance (No. 2) Act 2024): Limit raised to Rs. 3,00,000 or 90% on first Rs. 6,00,000 of book profit, and 60% on balance book profit.',
      'Sec 194T Partner TDS Reminder: Payments > Rs. 20,000 by firm to partners towards salary/remuneration/commission/interest subject to 10% TDS u/s 194T.',
      'PGBP 43B(h) & CG: Full MSME 15/45-day disallowance audit + 20% STCG 111A / 12.5% LTCG 112/112A rates.',
      'Flat Rate Tax: 30% on normal taxable income + 12% surcharge (> Rs. 1 Cr) + 4% HEC.',
    ],
  },
  'ITR-6': {
    form: 'ITR-6',
    officialTitle: 'ITR-6 — Corporate Income Tax Return (Companies)',
    eligibility: 'For Domestic & Foreign Companies other than Sec 11 Trusts (includes Schedule III Financial Statements, MSME 43B(h), ICDS disclosures, MAT u/s 115JB, Buyback 2(22)(f) & Sec 115BAA 22% regime).',
    keySchedules: ['Part A – General (CIN, Beneficial Ownership, Shareholding)', 'Schedule III Balance Sheet & P&L', 'Schedule BP (MSME 43B(h) & ICDS I-X)', 'Schedule DPM/DEP & Sec 35 Scientific Research', 'Schedule MAT (115JB) / Sec 115BAA (22% + 10% Sur + 4% HEC)', 'Schedule CG & Buyback u/s 2(22)(f) / Sec 194', 'Form 3CA/3CD Audit & Verification'],
    statutorySection: 'Rule 12(1)(f) · Sec 115BAA / 115JB',
    icaiUpdates: [
      'Corporate Tax Rates: Domestic Co. u/s 115BAA @ 22% + 10% mandatory surcharge + 4% HEC (25.168%); Foreign Co. rate reduced from 40% to 35% (Finance (No. 2) Act 2024).',
      'Share Buyback (w.e.f. 01-Oct-2024): Abolished Sec 115QA buyback tax; proceeds taxed in shareholders hands u/s 2(22)(f) w/ TDS u/s 194.',
      'PGBP Sec 43B(h) & ICDS: Mandatory Schedule III MSME ageing disclosure & Form 3CA/3CD Clause 22/26 reconciliation + ICAI UDIN.',
      'Capital Gains: STCG 111A @ 20%, LTCG 112A @ 12.5% (> Rs. 1.25L), LTCG 112 @ 12.5%.',
    ],
  },
  'ITR-7': {
    form: 'ITR-7',
    officialTitle: 'ITR-7 — Return for Charitable Trusts, Institutions & Political Parties',
    eligibility: 'For Charitable / Religious Trusts u/s 11/12AB, Sec 10(23C) Institutions, Political Parties & Research Associations furnishing returns u/s 139(4A)-(4D) with Form 10B / 10BB.',
    keySchedules: ['Part A – General & 12AB / 10(23C) Registration Renewal (5/10 Yrs)', 'Schedule AI (Aggregate Voluntary & Non-Corpus Receipts)', 'Schedule ER & EC (85% Revenue / Capital Application)', 'Schedule I & Form 10 (Sec 11(2) Accumulation)', 'Schedule VC & Corpus u/s 11(1)(d)', 'Form 10B / 10BB Audit Report & Verification'],
    statutorySection: 'Rule 12(1)(g) · Sec 139(4A)-(4D)',
    icaiUpdates: [
      'Merger of Regimes (Finance (No. 2) Act 2024): Sec 10(23C) exemption regime progressively merged into Sec 11/12AB Trust framework; Condonation powers for delay in Form 10A/10AB.',
      'Application Limit: At least 85% income application strictly on actual payment basis (Explanation to Sec 11); inter-charity donations restricted to 85% eligibility.',
      'Audit Reports: Form 10B (income > Rs. 5 Cr / foreign contribution) or Form 10BB must be e-filed & verified via ICAI UDIN at least 1 month before ITR-7 due date.',
      'Anonymous Donations u/s 115BBC & Accreted Income u/s 115TD tracked separately.',
    ],
  },
  'ITR-U': {
    form: 'ITR-U',
    officialTitle: 'ITR-U — Updated Income Tax Return u/s 139(8A)',
    eligibility: 'Updated Return filed within 48 months (extended from 24 months by Finance Act 2025) from end of relevant Assessment Year along with Additional Tax u/s 140B (25% / 50% / 60% / 70%).',
    keySchedules: ['Part A – General (139(8A) Reason & Original Ack Reference)', '5-Head Updated Income Recalculation (S / HP / BP / CG / OS)', 'Part B-ATI (Computation of Updated Income & Tax u/s 140B)', 'Sec 140B Window: 0-12m (25%) · 12-24m (50%) · 24-36m (60%) · 36-48m (70%)', 'Challan 280 Payment (Tax + Int + Additional Tax) BEFORE Filing', 'Verification'],
    statutorySection: 'Sec 139(8A) & Sec 140B · Rule 12AC',
    icaiUpdates: [
      'Extended Window (Finance Act 2025): ITR-U filing window doubled from 24 months to 48 months from end of the relevant Assessment Year.',
      'Graduated Sec 140B Additional Tax: 25% (0-12 months), 50% (12-24 months), 60% (24-36 months), and 70% (36-48 months) on aggregate of additional tax + interest.',
      'Statutory Restrictions: Cannot be filed if it results in loss return, lowers tax liability, or increases refund; blocked if u/s 148A show-cause/search/survey initiated.',
      'Mandatory Pre-Payment: Proof of Challan 280 paying Tax + 234A/B/C Interest + Sec 140B Additional Tax must be furnished before submission.',
    ],
  },
};

export interface ItrExportPayload {
  formType: ItrFormType;
  meta: ItrFormMeta;
  fy: string;
  ay: string;
  actLabel: string;
  isAct2025: boolean;
  firmName: string;
  generatedDate: string;
  assesseeName: string;
  clientCode: string;
  pan: string;
  constitution: string;
  category: TaxComputationRecord['category'];
  dobOrDoi: string;
  aadhaarOrCin: string;
  address: string;
  mobile: string;
  email: string;
  wardCircle: string;
  regimeLabel: string;
  auditRequired: boolean;
  filingSection: string;
  filedDate: string;
  ackNo: string;
  status: string;
  eVerifyStatus: string;
  salaryIncome: number;
  housePropertyIncome: number;
  businessIncome: number;
  capitalGains: number;
  otherSources: number;
  deductions80C: number;
  deductions80D: number;
  deductionsOther: number;
  interest234A: number;
  interest234B: number;
  interest234C: number;
  itrUWindow?: string;
  additionalTax140B: number;
  tdsAndAdvanceTax: number;
  advanceTaxPaid: number;
  selfAssessmentTax: number;
  comparison: TaxComparisonResult;
  netPayableOrRefund: number;
  tdsSchedule: Array<{
    deductorName: string;
    tan: string;
    section: string;
    grossAmount: number;
    tdsAmount: number;
    source: string;
  }>;
  bankAccounts: Array<{
    bankName: string;
    ifsc: string;
    accountNo: string;
    accountType?: string;
  }>;
  headSchedules?: HeadOfIncomeSchedules;
  headBreakdown?: HeadComputationBreakdown;
  remarks: string;
}

export function buildItrFormPayload(params: {
  formType: ItrFormType;
  fy: string;
  yearMode?: 'fy' | 'ty';
  ty?: string;
  firmName?: string;
  client?: ClientMaster | Deductor;
  itr?: ItrFilingRecord;
  comp?: TaxComputationRecord;
  importLog?: ItImportedRecord;
  workbench?: ItrFormWorkbenchState;
}): ItrExportPayload {
  const { formType, fy, yearMode, ty, firmName = 'TAXMASTER PRO', client, itr, comp, importLog, workbench } = params;
  const cm = client as ClientMaster | undefined;
  const ded = client as Deductor | undefined;
  const pi = importLog?.parsedDetails?.personalInfo;
  const act2025 = yearMode === 'ty' ? is2025Act(ty || fy, 'ty') : is2025Act(fy, 'fy');

  const category: TaxComputationRecord['category'] =
    comp?.category ||
    (formType === 'ITR-5'
      ? 'Firm / LLP'
      : formType === 'ITR-6'
      ? 'Domestic Company'
      : 'Individual (<60)');

  const salaryIncome =
    comp?.salaryIncome ??
    itr?.headSummary?.salary ??
    importLog?.parsedDetails?.incomeBreakdown?.salary ??
    0;
  const housePropertyIncome =
    comp?.housePropertyIncome ??
    itr?.headSummary?.houseProperty ??
    importLog?.parsedDetails?.incomeBreakdown?.houseProperty ??
    0;
  const businessIncome =
    comp?.businessIncome ??
    itr?.headSummary?.pgbp ??
    importLog?.parsedDetails?.incomeBreakdown?.businessProfession ??
    0;
  const capitalGains =
    comp?.capitalGains ??
    itr?.headSummary?.capitalGains ??
    importLog?.parsedDetails?.incomeBreakdown?.capitalGains ??
    0;
  const otherSources =
    comp?.otherSources ??
    itr?.headSummary?.otherSources ??
    importLog?.parsedDetails?.incomeBreakdown?.otherSources ??
    0;

  const deductions80C = comp?.deductions80C ?? importLog?.parsedDetails?.deductionsBreakdown?.sec80C ?? 0;
  const deductions80D = comp?.deductions80D ?? importLog?.parsedDetails?.deductionsBreakdown?.sec80D ?? 0;
  const deductionsOther =
    comp?.deductionsOther ??
    ((importLog?.parsedDetails?.deductionsBreakdown?.sec80CCD || 0) +
      (importLog?.parsedDetails?.deductionsBreakdown?.sec80G || 0) +
      (importLog?.parsedDetails?.deductionsBreakdown?.otherChapVIA || 0) +
      (itr?.headSummary?.chapVIA || 0));

  const resolvedHeadSchedules = workbench?.headSchedules || itr?.headSchedules || comp?.headSchedules;

  // Synthesize detailed 5-head schedules from summary figures if explicit schedules are absent
  const synthesizedHeadSchedules: HeadOfIncomeSchedules = resolvedHeadSchedules
    ? createDefaultHeadSchedules(resolvedHeadSchedules)
    : createDefaultHeadSchedules({
        salary: {
          basicAndAllowances: salaryIncome,
          perquisitesAndProfits: 0,
          exemptAllowancesSec10: 0,
          entertainmentAllowance16ii: 0,
          professionalTax16iii: 0,
          gratuityLeaveExempt10: 0,
          employerNps80CCD2: 0,
        },
        houseProperty: {
          propertyType: housePropertyIncome !== 0 ? 'Let-Out' : 'Self-Occupied',
          grossRentReceived: housePropertyIncome > 0 ? Math.round(housePropertyIncome / 0.7) : 0,
          municipalTaxesPaid: 0,
          interestBorrowedCapital24b: housePropertyIncome < 0 ? Math.abs(housePropertyIncome) : 0,
          arrearsRentReceived: 0,
          preConstructionInt24b: 0,
        },
        pgbp: {
          mode: formType === 'ITR-4' ? 'Presumptive 44AD (6%/8%)' : 'Regular Books',
          grossTurnoverOrReceipts: businessIncome,
          digitalReceipts: businessIncome,
          cashReceipts: 0,
          netProfitAsPerBooks: businessIncome,
          disallowancesSec37_40a_43Bh: 0,
          msme43BhDisallowance: 0,
          partnerRemun40b: 0,
          sec44aePresumptive: 0,
          depreciationSec32: 0,
        },
        capitalGains: {
          stcg111A: 0,
          stcgOthers: 0,
          ltcg112A: 0,
          ltcgOthers: capitalGains,
          exemptionsSec54_54F: 0,
          sec54EC_bonds: 0,
          cgPreJuly2024PropertyChoice: '12.5%_no_index',
          unlistedBuybackLoss2_22_f: 0,
        },
        otherSources: {
          savingsInterest: 0,
          fdAndBondsInterest: otherSources,
          dividendIncome: 0,
          buybackDeemedDividend2_22_f: 0,
          familyPensionGross: 0,
          winnings115BB: 0,
          vdaCrypto115BBH: 0,
          onlineGaming115BBJ: 0,
          gifts56_2_x: 0,
          otherMiscIncome: 0,
        },
        lossesSetOff: {
          bfHousePropertyLoss: 0,
          bfBusinessLoss: 0,
          bfStcl: 0,
          bfLtcl: 0,
          currentYrSetOffApplied: 0,
        },
        chapVIA: {
          sec80C: deductions80C,
          sec80CCD1B: 0,
          sec80CCD2: 0,
          sec80D: deductions80D,
          sec80E: 0,
          sec80G: 0,
          sec80TTA_TTB: 0,
          otherVia: deductionsOther,
        },
      });

  const computedHeadBd = computeHeadOfIncomeTotals(synthesizedHeadSchedules, category);
  const effSalary = workbench ? computedHeadBd.salaryNet : salaryIncome || computedHeadBd.salaryNet;
  const effHp = workbench ? computedHeadBd.hpNet : housePropertyIncome || computedHeadBd.hpNet;
  const effBiz = workbench ? computedHeadBd.pgbpComputedNet : businessIncome || computedHeadBd.pgbpComputedNet;
  const effCg = workbench ? computedHeadBd.cgNet : capitalGains || computedHeadBd.cgNet;
  const effOs = workbench ? computedHeadBd.osNet : otherSources || computedHeadBd.osNet;
  const eff80C = workbench ? computedHeadBd.deductions80C : deductions80C || computedHeadBd.deductions80C;
  const eff80D = workbench ? computedHeadBd.deductions80D : deductions80D || computedHeadBd.deductions80D;
  const effOtherVia = workbench ? computedHeadBd.deductionsOther : deductionsOther || computedHeadBd.deductionsOther;

  const comparison = computeOldVsNewTax({
    category,
    salaryIncome: effSalary,
    housePropertyIncome: effHp,
    businessIncome: effBiz,
    capitalGains: effCg,
    otherSources: effOs,
    deductions80C: eff80C,
    deductions80D: eff80D,
    deductionsOther: effOtherVia,
    headSchedules: synthesizedHeadSchedules,
  });

  const interest234A = comp?.interest234A || 0;
  const interest234B = comp?.interest234B || 0;
  const interest234C = comp?.interest234C || 0;
  const totalInt = interest234A + interest234B + interest234C;
  const tdsAndAdvanceTax =
    (workbench
      ? (workbench.tdsCreditClaimed || 0) +
        (workbench.tcsCreditClaimed || 0) +
        (workbench.advanceTaxPaid || 0) +
        (workbench.selfAssessmentPaid || 0)
      : 0) ||
    comp?.tdsAndAdvanceTax ||
    itr?.tdsAdvancePaid ||
    importLog?.parsedDetails?.taxSummary?.tdsAndAdvanceTax ||
    0;
  const advanceTaxPaid =
    workbench?.advanceTaxPaid || comp?.advanceTaxPaid || importLog?.parsedDetails?.taxSummary?.advanceTaxPaid || 0;
  const selfAssessmentTax =
    workbench?.selfAssessmentPaid || comp?.selfAssessmentTax || importLog?.parsedDetails?.taxSummary?.selfAssessmentTax || 0;

  const isOldRegime = workbench
    ? workbench.taxRegime === 'Old'
    : itr?.regime === 'Old Regime' || (!itr && comparison.recommended === 'Old');
  const activeTax = isOldRegime ? comparison.oldTotalTax : comparison.newTotalTax;
  const additionalTax140B =
    itr?.additionalTax140B ||
    (formType === 'ITR-U'
      ? Math.round(Math.max(0, activeTax + totalInt - tdsAndAdvanceTax) * 0.25)
      : 0);
  const netPayableOrRefund = activeTax + totalInt + additionalTax140B - tdsAndAdvanceTax;

  const addr =
    pi?.address ||
    [cm?.address, cm?.state, cm?.pinCode].filter(Boolean).join(', ') ||
    ded?.address ||
    '—';

  return {
    formType,
    meta: ITR_FORM_METADATA[formType],
    fy,
    ay: ayOf(fy),
    actLabel: act2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961',
    isAct2025: act2025,
    firmName,
    generatedDate: todayISO(),
    assesseeName: pi?.assesseeName || comp?.assesseeName || cm?.name || ded?.name || 'Blank Statutory Template',
    clientCode: cm?.code || ded?.code || itr?.code || comp?.code || 'TEMPLATE',
    pan: (pi?.pan || itr?.pan || comp?.pan || cm?.pan || ded?.pan || '').toUpperCase() || '—',
    constitution: pi?.constitution || cm?.constitution || ded?.entityType || category,
    category,
    dobOrDoi: pi?.dobOrDoi || cm?.dateOfIncorporation || '—',
    aadhaarOrCin: pi?.aadhaar || cm?.cin || '—',
    address: addr,
    mobile: pi?.mobile || cm?.mobile || ded?.rpPhone || '—',
    email: pi?.email || cm?.email || ded?.email || '—',
    wardCircle: pi?.wardCircle || cm?.itWardCircle || '—',
    regimeLabel: itr?.regime || (comparison.recommended === 'New' ? 'New Regime (115BAC)' : 'Old Regime'),
    auditRequired: Boolean(itr?.auditRequired || formType === 'ITR-6' || (formType === 'ITR-3' && businessIncome > 10000000)),
    filingSection:
      itr?.filingSection ||
      (formType === 'ITR-U' ? '139(8A) Updated Return' : pi?.filingSection || '139(1) On or before due date'),
    filedDate: itr?.filedDate ? fmtD(itr.filedDate) : 'Draft / Pre-Filing',
    ackNo: itr?.ackNo || 'Pending Filing',
    status: itr?.status || 'Computation Ready',
    eVerifyStatus: itr?.eVerifyStatus || 'Pending',
    salaryIncome: effSalary,
    housePropertyIncome: effHp,
    businessIncome: effBiz,
    capitalGains: effCg,
    otherSources: effOs,
    deductions80C: eff80C,
    deductions80D: eff80D,
    deductionsOther: effOtherVia,
    interest234A,
    interest234B,
    interest234C,
    itrUWindow: itr?.itrUWindow,
    additionalTax140B,
    tdsAndAdvanceTax,
    advanceTaxPaid,
    selfAssessmentTax,
    comparison,
    netPayableOrRefund,
    tdsSchedule: importLog?.parsedDetails?.tdsSchedule || [],
    bankAccounts: importLog?.parsedDetails?.bankAccounts || [],
    headSchedules: synthesizedHeadSchedules,
    headBreakdown: computedHeadBd,
    remarks: itr?.remarks || comp?.notes || '',
  };
}

const fmtInr = (n: number) => `Rs. ${Math.round(n || 0).toLocaleString('en-IN')}`;
const esc = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export interface PartBTiDetailedRow {
  rowType: 'group' | 'item' | 'subtotal' | 'deduction' | 'total' | 'net';
  label: string;
  citation?: string;
  oldVal: string;
  newVal: string;
}

/**
 * Builds complete, statutory-cited 5-Head PART B-TI & PART B-TTI Computation Rows
 * across ALL ITRs (ITR-1..7 & ITR-U) and BOTH Acts (Income-tax Act, 1961 & Income-tax Act, 2025).
 */
export function buildDetailedPartBTiRows(p: ItrExportPayload): PartBTiDetailedRow[] {
  const hs = createDefaultHeadSchedules(p.headSchedules);
  const hb = p.headBreakdown || computeHeadOfIncomeTotals(hs, p.category);
  const c25 = p.isAct2025;
  const cit = (s1961: string, c2025: string) => (c25 ? c2025 : s1961);

  const salGross = hb.salaryGross || p.salaryIncome || 0;
  const salExempt = hb.salaryExempt10 || 0;
  const salSec16Other = hb.salarySec16Other || 0;
  const salNet = p.salaryIncome || hb.salaryNet || 0;
  const oldStdDed = p.comparison.oldStandardDeduction || 0;
  const newStdDed = p.comparison.newStandardDeduction || 0;

  const hpPropType = hs.houseProperty?.propertyType || 'Self-Occupied';
  const hpIntRaw = hb.hpInterest24bAllowed || 0;
  const hpIntNew = hpPropType === 'Self-Occupied' ? 0 : hpIntRaw;

  const bpDisallow = (hs.pgbp?.disallowancesSec37_40a_43Bh || 0) + (hb.pgbpMsme43BhDisallowance || 0);
  const bpDepAndRemun =
    (hs.pgbp?.depreciationSec32 || 0) + (p.category === 'Firm / LLP' ? hb.pgbpPartnerRemun40b || 0 : 0);

  const cgStcgOther = hs.capitalGains?.stcgOthers || 0;
  const cgBuybackLoss = hs.capitalGains?.unlistedBuybackLoss2_22_f || 0;
  const cgLtcgOption =
    hb.cgPreJuly2024Option === '20%_with_index' ? '20% w/ Index' : '12.5% No Index';

  const osNormalMisc =
    (hs.otherSources?.savingsInterest || 0) +
    (hs.otherSources?.fdAndBondsInterest || 0) +
    (hs.otherSources?.dividendIncome || 0) +
    (hs.otherSources?.gifts56_2_x || 0) +
    (hs.otherSources?.otherMiscIncome || 0);
  const fpGross = hs.otherSources?.familyPensionGross || 0;
  const fpDedOld = fpGross > 0 ? Math.min(15000, Math.round(fpGross / 3)) : 0;
  const fpDedNew = hb.osFamilyPensionDed57iia || 0;

  const agg5Heads =
    p.salaryIncome + p.housePropertyIncome + p.businessIncome + p.capitalGains + p.otherSources;

  const employerNps80CCD2 = Math.max(hb.salaryEmployerNps80CCD2 || 0, hs.chapVIA?.sec80CCD2 || 0);
  const chap80c1b = Math.min(150000, p.deductions80C || 0) + Math.min(50000, hs.chapVIA?.sec80CCD1B || 0);
  const totalOldChapVia = p.comparison.oldChapVIA || 0;
  const old80dAndOther = Math.max(0, totalOldChapVia - chap80c1b - employerNps80CCD2);

  const totalInterest = p.interest234A + p.interest234B + p.interest234C;
  const addl140B = p.formType === 'ITR-U' || (p.additionalTax140B || 0) > 0 ? p.additionalTax140B || 0 : 0;
  const oldNet = p.comparison.oldTotalTax + totalInterest + addl140B - p.tdsAndAdvanceTax;
  const newNet = p.comparison.newTotalTax + totalInterest + addl140B - p.tdsAndAdvanceTax;

  const rows: PartBTiDetailedRow[] = [
    // HEAD 1: SALARIES
    {
      rowType: 'group',
      label: 'HEAD 1 — INCOME FROM SALARIES (SCHEDULE S)',
      citation: cit('Sec 15–17', 'Cl. 15–19'),
      oldVal: 'Old Regime',
      newVal: '115BAC / New',
    },
    {
      rowType: 'item',
      label: '1(a). Gross Salary, Allowances, Bonus & Perquisites',
      citation: cit('Sec 17(1)-(3)', 'Cl. 17'),
      oldVal: fmtInr(salGross),
      newVal: fmtInr(salGross),
    },
    {
      rowType: 'deduction',
      label: '1(b). Less: Exempt Allowances (HRA, LTA, Gratuity & Leave Encashment)',
      citation: cit('Sec 10(5)/(10)/(10AA)/(13A)', 'Cl. 11 / Sch. II'),
      oldVal: `- ${fmtInr(salExempt)}`,
      newVal: `- ${fmtInr(salExempt)}`,
    },
    {
      rowType: 'deduction',
      label: '1(c). Less: Entertainment Allowance & Professional Tax',
      citation: cit('Sec 16(ii) & 16(iii)', 'Cl. 19(b)-(c)'),
      oldVal: `- ${fmtInr(salSec16Other)}`,
      newVal: 'Rs. 0 (Ineligible)',
    },
    {
      rowType: 'subtotal',
      label: '1. Net Income under Head "Salaries" (before Sec 16(ia) Std Ded)',
      citation: cit('Sec 15–17 Total', 'Cl. 15–19 Total'),
      oldVal: fmtInr(salNet),
      newVal: fmtInr(salNet),
    },

    // HEAD 2: HOUSE PROPERTY
    {
      rowType: 'group',
      label: `HEAD 2 — INCOME FROM HOUSE PROPERTY (SCHEDULE HP · ${hpPropType.toUpperCase()})`,
      citation: cit('Sec 22–25A', 'Cl. 20–24'),
      oldVal: '',
      newVal: '',
    },
    {
      rowType: 'item',
      label: '2(a). Gross Annual Value / Rent & Arrears minus Municipal Taxes = NAV',
      citation: cit('Sec 23 / 25A', 'Cl. 21 / 24'),
      oldVal: fmtInr(hb.hpNav),
      newVal: fmtInr(hb.hpNav),
    },
    {
      rowType: 'deduction',
      label: '2(b). Less: 30% Statutory Standard Deduction on NAV',
      citation: cit('Sec 24(a)', 'Cl. 22(1)(a)'),
      oldVal: `- ${fmtInr(hb.hpStdDed24a)}`,
      newVal: `- ${fmtInr(hb.hpStdDed24a)}`,
    },
    {
      rowType: 'deduction',
      label: `2(c). Less: Interest on Borrowed Capital (${hpPropType === 'Self-Occupied' ? 'Self-Occ: Old <= Rs. 2L, New Nil' : 'Let-Out'})`,
      citation: cit('Sec 24(b)', 'Cl. 22(1)(b)'),
      oldVal: `- ${fmtInr(hpIntRaw)}`,
      newVal: hpPropType === 'Self-Occupied' ? 'Rs. 0 (115BAC)' : `- ${fmtInr(hpIntNew)}`,
    },
    {
      rowType: 'subtotal',
      label: `2. Net Income / (Loss) from House Property${hb.hpLossCarryForward > 0 ? ` (Loss C/F: ${fmtInr(hb.hpLossCarryForward)})` : ''}`,
      citation: cit('Sec 22–24 / 71(3A) Rs. 2L Cap', 'Cl. 20–22 / 109'),
      oldVal: fmtInr(p.housePropertyIncome),
      newVal: fmtInr(p.housePropertyIncome),
    },

    // HEAD 3: BUSINESS OR PROFESSION (PGBP)
    {
      rowType: 'group',
      label: `HEAD 3 — PROFITS & GAINS OF BUSINESS OR PROFESSION (SCHEDULE BP · ${hs.pgbp?.mode || 'Regular Books'})`,
      citation: cit('Sec 28–44DB', 'Cl. 26–66'),
      oldVal: '',
      newVal: '',
    },
    {
      rowType: 'item',
      label: '3(a). Gross Turnover / Presumptive Receipts & Book Net Profit',
      citation: cit('Sec 28 / 44AD / 44ADA / 44AE', 'Cl. 26 / 58'),
      oldVal: `${fmtInr(hb.pgbpGross)} TO`,
      newVal: fmtInr(hs.pgbp?.netProfitAsPerBooks || p.businessIncome),
    },
    {
      rowType: 'item',
      label: `3(b). Add: Inadmissible Items (Sec 37/40(a)/43B & MSME 43B(h): ${fmtInr(hb.pgbpMsme43BhDisallowance)})`,
      citation: cit('Sec 37 / 40(a) / 43B(h)', 'Cl. 34 / 37(g)'),
      oldVal: `+ ${fmtInr(bpDisallow)}`,
      newVal: `+ ${fmtInr(bpDisallow)}`,
    },
    {
      rowType: 'deduction',
      label: `3(c). Less: Depreciation & Partner Remuneration (40(b): ${fmtInr(hb.pgbpPartnerRemun40b)})`,
      citation: cit('Sec 32 & 40(b)', 'Cl. 33 & 35(e)'),
      oldVal: `- ${fmtInr(bpDepAndRemun)}`,
      newVal: `- ${fmtInr(bpDepAndRemun)}`,
    },
    {
      rowType: 'subtotal',
      label:
        p.formType === 'ITR-7'
          ? '3. Net PGBP / Trust Taxable Surplus (after Sec 11/12AB 85% Application)'
          : '3. Net Taxable Profits & Gains of Business / Profession',
      citation: cit(p.formType === 'ITR-7' ? 'Sec 11 / 12AB / 28' : 'Sec 28–44DB Total', p.formType === 'ITR-7' ? 'Cl. 332–345' : 'Cl. 26–66 Total'),
      oldVal: fmtInr(p.businessIncome),
      newVal: fmtInr(p.businessIncome),
    },

    // HEAD 4: CAPITAL GAINS
    {
      rowType: 'group',
      label: 'HEAD 4 — CAPITAL GAINS (SCHEDULE CG · FINANCE (NO. 2) ACT 2024 RATES)',
      citation: cit('Sec 45–55A', 'Cl. 67–86'),
      oldVal: '',
      newVal: '',
    },
    {
      rowType: 'item',
      label: '4(a). STCG Equity/MF @ 20% (111A) & Normal Slab STCG',
      citation: cit('Sec 111A / 48', 'Cl. 196 / 72'),
      oldVal: `${fmtInr(hb.stcg111ATaxable)} + ${fmtInr(cgStcgOther)}`,
      newVal: `${fmtInr(hb.stcg111ATaxable)} + ${fmtInr(cgStcgOther)}`,
    },
    {
      rowType: 'item',
      label: `4(b). LTCG Listed Equity/MF @ 12.5% (Gross ${fmtInr(hb.ltcg112AGross)} · Exempt Rs. 1,25,000)`,
      citation: cit('Sec 112A', 'Cl. 198'),
      oldVal: fmtInr(hb.ltcg112ATaxableAbove125k),
      newVal: fmtInr(hb.ltcg112ATaxableAbove125k),
    },
    {
      rowType: 'item',
      label: `4(c). LTCG Other Assets / Property (${cgLtcgOption})`,
      citation: cit('Sec 112', 'Cl. 197'),
      oldVal: fmtInr(hb.ltcgOtherTaxable),
      newVal: fmtInr(hb.ltcgOtherTaxable),
    },
    {
      rowType: 'deduction',
      label: '4(d). Less: Rollover Exemptions (54 / 54F Rs. 10Cr Cap / 54EC Rs. 50L / 46A Buyback Loss)',
      citation: cit('Sec 54 / 54F / 54EC', 'Cl. 82–86'),
      oldVal: `- ${fmtInr(hb.cgExempt54 + cgBuybackLoss)}`,
      newVal: `- ${fmtInr(hb.cgExempt54 + cgBuybackLoss)}`,
    },
    {
      rowType: 'subtotal',
      label: '4. Net Taxable Income under Head "Capital Gains"',
      citation: cit('Sec 45–55A Total', 'Cl. 67–86 Total'),
      oldVal: fmtInr(p.capitalGains),
      newVal: fmtInr(p.capitalGains),
    },

    // HEAD 5: OTHER SOURCES
    {
      rowType: 'group',
      label: 'HEAD 5 — INCOME FROM OTHER SOURCES (SCHEDULE OS)',
      citation: cit('Sec 56–59', 'Cl. 92–95'),
      oldVal: '',
      newVal: '',
    },
    {
      rowType: 'item',
      label: '5(a). Bank/FD Interest, Dividends, Gifts & Buyback Deemed Dividend',
      citation: cit('Sec 56(2) & 2(22)(f)', 'Cl. 92 & 2(40)(f)'),
      oldVal: fmtInr(osNormalMisc + hb.osBuybackDeemedDividend),
      newVal: fmtInr(osNormalMisc + hb.osBuybackDeemedDividend),
    },
    {
      rowType: 'item',
      label: '5(b). Family Pension Net of Deduction (1/3rd up to Rs. 15k Old / Rs. 25k New)',
      citation: cit('Sec 57(iia)', 'Cl. 93(1)(b)'),
      oldVal: fmtInr(Math.max(0, fpGross - fpDedOld)),
      newVal: fmtInr(Math.max(0, fpGross - fpDedNew)),
    },
    {
      rowType: 'item',
      label: '5(c). Special-Rate VDA Crypto / Online Gaming / Winnings (@ 30% Flat)',
      citation: cit('Sec 115BBH / 115BBJ / 115BB', 'Cl. 194–195'),
      oldVal: fmtInr(hb.osVdaAndGamingTaxable),
      newVal: fmtInr(hb.osVdaAndGamingTaxable),
    },
    {
      rowType: 'subtotal',
      label: '5. Net Taxable Income under Head "Other Sources"',
      citation: cit('Sec 56–59 Total', 'Cl. 92–95 Total'),
      oldVal: fmtInr(p.otherSources),
      newVal: fmtInr(p.otherSources),
    },

    // AGGREGATION & PART B-TI
    {
      rowType: 'group',
      label: 'PART B-TI — AGGREGATION, LOSS SET-OFF & CHAPTER VI-A DEDUCTIONS',
      citation: cit('Sec 70–80U', 'Cl. 108–155'),
      oldVal: '',
      newVal: '',
    },
    {
      rowType: 'item',
      label: 'Aggregate of 5 Heads of Income (Before Loss Adjustment)',
      citation: cit('1 + 2 + 3 + 4 + 5', '5-Head Sum'),
      oldVal: fmtInr(agg5Heads),
      newVal: fmtInr(agg5Heads),
    },
    {
      rowType: 'deduction',
      label: `Less: B/F & Current-Yr Loss Set-Off (${fmtInr(hb.bfLossesTotal)} B/F · C/F: ${fmtInr(hb.lossesCarryForward)})`,
      citation: cit('Sch. CYLA / BFLA / CFL', 'Cl. 108–116'),
      oldVal: `- ${fmtInr(hb.lossesSetOffApplied)}`,
      newVal: `- ${fmtInr(hb.lossesSetOffApplied)}`,
    },
    {
      rowType: 'total',
      label: 'Gross Total Income (GTI)',
      citation: cit('Sec 80B(5)', 'Cl. 122'),
      oldVal: fmtInr(p.comparison.grossTotalIncome),
      newVal: fmtInr(p.comparison.grossTotalIncome),
    },
    {
      rowType: 'deduction',
      label: 'Less: Salary Standard Deduction (Old Rs. 50,000 / New Rs. 75,000)',
      citation: cit('Sec 16(ia)', 'Cl. 19(a)'),
      oldVal: `- ${fmtInr(oldStdDed)}`,
      newVal: `- ${fmtInr(newStdDed)}`,
    },
    {
      rowType: 'deduction',
      label: `Less: Chapter VI-A — Sec 80C (${fmtInr(p.deductions80C)}) & 80CCD(1B)`,
      citation: cit('Sec 80C / 80CCD(1B)', 'Ch. VIII'),
      oldVal: `- ${fmtInr(chap80c1b)}`,
      newVal: 'Rs. 0 (Ineligible)',
    },
    {
      rowType: 'deduction',
      label: `Less: Chapter VI-A — 80D (${fmtInr(p.deductions80D)}) & 80E/80G/80TTA-B`,
      citation: cit('Sec 80D–80U', 'Ch. VIII'),
      oldVal: `- ${fmtInr(old80dAndOther)}`,
      newVal: 'Rs. 0 (Ineligible)',
    },
    {
      rowType: 'deduction',
      label: 'Less: Employer NPS Contribution (Allowed in BOTH Regimes up to 14%)',
      citation: cit('Sec 80CCD(2)', 'Cl. 124'),
      oldVal: `- ${fmtInr(employerNps80CCD2)}`,
      newVal: `- ${fmtInr(employerNps80CCD2)}`,
    },
    {
      rowType: 'total',
      label: 'Total Taxable Income (Rounded off in Multiples of Rs. 10)',
      citation: cit('Sec 288A', 'Cl. 288A'),
      oldVal: fmtInr(p.comparison.oldTaxableIncome),
      newVal: fmtInr(p.comparison.newTaxableIncome),
    },

    // PART B-TTI: COMPUTATION OF TAX LIABILITY
    {
      rowType: 'group',
      label: 'PART B-TTI — COMPUTATION OF TAX LIABILITY ON TOTAL INCOME',
      citation: cit('Sec 115BAC / Rates', 'Cl. 202 / Rates'),
      oldVal: '',
      newVal: '',
    },
    {
      rowType: 'item',
      label: 'Tax on Normal Income at Applicable Slab / Firm / Corporate Rates',
      citation: cit('Slab / 115BAA / 30%', 'Cl. 202 / 200'),
      oldVal: fmtInr(p.comparison.oldNormalSlabTax ?? p.comparison.oldBaseTax ?? p.comparison.oldSlabTax),
      newVal: fmtInr(p.comparison.newNormalSlabTax ?? p.comparison.newBaseTax ?? p.comparison.newSlabTax),
    },
    {
      rowType: 'item',
      label: 'Tax on Special-Rate Income (111A @ 20% · 112A/112 @ 12.5% · VDA/Gaming @ 30%)',
      citation: cit('Sec 111A/112/112A/115BBH', 'Cl. 194–198'),
      oldVal: fmtInr(p.comparison.oldSpecialRateTax || 0),
      newVal: fmtInr(p.comparison.newSpecialRateTax || 0),
    },
    {
      rowType: 'deduction',
      label: 'Less: Tax Rebate (Normal Slab Tax Only · incl. Marginal Relief)',
      citation: cit('Sec 87A', 'Cl. 156'),
      oldVal: `- ${fmtInr(p.comparison.oldRebate87A)}`,
      newVal: `- ${fmtInr(p.comparison.newRebate87A)}`,
    },
    {
      rowType: 'item',
      label: 'Add: Applicable Surcharge on Income-tax',
      citation: cit('First Schedule', 'First Schedule'),
      oldVal: fmtInr(p.comparison.oldSurcharge || 0),
      newVal: fmtInr(p.comparison.newSurcharge || 0),
    },
    {
      rowType: 'item',
      label: 'Add: Health & Education Cess @ 4% on (Tax + Surcharge)',
      citation: cit('Finance Act Cess', '4% HEC'),
      oldVal: fmtInr(p.comparison.oldCess),
      newVal: fmtInr(p.comparison.newCess),
    },
    {
      rowType: 'subtotal',
      label: 'Total Tax Liability (Rounded off)',
      citation: cit('Sec 288B', 'Cl. 288B'),
      oldVal: fmtInr(p.comparison.oldTotalTax),
      newVal: fmtInr(p.comparison.newTotalTax),
    },
    {
      rowType: 'item',
      label: 'Add: Interest for Default / Deferment (234A + 234B + 234C)',
      citation: cit('Sec 234A / 234B / 234C', 'Cl. 423–425'),
      oldVal: fmtInr(totalInterest),
      newVal: fmtInr(totalInterest),
    },
  ];

  if (p.formType === 'ITR-U' || addl140B > 0) {
    rows.push({
      rowType: 'item',
      label: `Add: Additional Income Tax on Updated Return (${p.itrUWindow || 'ITR-U'})`,
      citation: cit('Sec 140B', 'Cl. 267'),
      oldVal: fmtInr(addl140B),
      newVal: fmtInr(addl140B),
    });
  }

  rows.push(
    {
      rowType: 'deduction',
      label: 'Less: Prepaid Taxes Paid (TDS + TCS + Advance Tax + Self-Assessment)',
      citation: cit('Sec 199 / 206C / 219', 'Ch. XIX / XVIII'),
      oldVal: `- ${fmtInr(p.tdsAndAdvanceTax)}`,
      newVal: `- ${fmtInr(p.tdsAndAdvanceTax)}`,
    },
    {
      rowType: 'net',
      label: 'NET TAX PAYABLE / (REFUND RECEIVABLE)',
      citation: cit('Part B-TTI Final', 'Part B-TTI Final'),
      oldVal: oldNet >= 0 ? `${fmtInr(oldNet)} Payable` : `(${fmtInr(Math.abs(oldNet))}) Refund`,
      newVal: newNet >= 0 ? `${fmtInr(newNet)} Payable` : `(${fmtInr(Math.abs(newNet))}) Refund`,
    }
  );

  return rows;
}

/**
 * Generates a cleanly formatted, properly aligned Word (.doc) file with fixed column grids
 */
export function downloadItrFormAsWord(p: ItrExportPayload): void {
  const partBRows = buildDetailedPartBTiRows(p);

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${esc(p.formType)} - ${esc(p.assesseeName)} (AY ${esc(p.ay)})</title>
<style>
  @page { size: A4 portrait; margin: 14mm 14mm 14mm 14mm; }
  body { font-family: Calibri, Arial, sans-serif; font-size: 9.5pt; color: #1c1917; margin: 0; padding: 0; }
  .banner { background-color: #091326; color: #ffffff; padding: 12px 14px; border-bottom: 3px solid #d4af37; margin-bottom: 12px; }
  .banner-title { font-size: 13pt; font-weight: bold; margin: 0 0 3px 0; }
  .banner-sub { font-size: 8.5pt; color: #fde68a; margin: 0; }
  .sec-hdr { background-color: #0f2145; color: #ffffff; font-weight: bold; font-size: 9.5pt; padding: 5px 8px; margin-top: 12px; margin-bottom: 0; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 8px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; word-wrap: break-word; }
  th { background-color: #f5f5f4; font-weight: bold; text-align: left; font-size: 8.5pt; }
  .lbl { width: 22%; background-color: #fafaf9; font-weight: bold; color: #44403c; }
  .val { width: 28%; }
  .num { text-align: right; font-family: Consolas, 'Courier New', monospace; white-space: nowrap; }
  .tot-row td { background-color: #f1f5f9; font-weight: bold; color: #091326; }
  .net-row td { background-color: #fffbeb; font-weight: bold; color: #1c1917; border-top: 2px solid #0f2145; }
  .note { font-size: 8pt; color: #57534e; margin-top: 4px; }
</style>
</head>
<body>
  <div class="banner">
    <div class="banner-title">${esc(p.meta.officialTitle)}</div>
    <div class="banner-sub">Assessment Year ${esc(p.ay)} (FY ${esc(p.fy)}) | Governing Statute: ${esc(p.actLabel)} | ${esc(p.meta.statutorySection)} | Prepared by ${esc(p.firmName)}</div>
  </div>

  <p class="note"><strong>Applicability:</strong> ${esc(p.meta.eligibility)}</p>

  <div class="sec-hdr">PART A – GENERAL INFORMATION &amp; FILING PARTICULARS</div>
  <table>
    <colgroup>
      <col style="width:22%" /><col style="width:28%" /><col style="width:22%" /><col style="width:28%" />
    </colgroup>
    <tr>
      <td class="lbl">Assessee Name</td><td class="val">${esc(p.assesseeName)}</td>
      <td class="lbl">PAN / Client Code</td><td class="val">${esc(p.pan)} (${esc(p.clientCode)})</td>
    </tr>
    <tr>
      <td class="lbl">Status / Constitution</td><td class="val">${esc(p.constitution)}</td>
      <td class="lbl">DOB / Date of Inc.</td><td class="val">${esc(p.dobOrDoi)}</td>
    </tr>
    <tr>
      <td class="lbl">Aadhaar / CIN</td><td class="val">${esc(p.aadhaarOrCin)}</td>
      <td class="lbl">Ward / Circle</td><td class="val">${esc(p.wardCircle)}</td>
    </tr>
    <tr>
      <td class="lbl">Mobile / Email</td><td class="val">${esc(p.mobile)} / ${esc(p.email)}</td>
      <td class="lbl">Filing Section</td><td class="val">${esc(p.filingSection)}</td>
    </tr>
    <tr>
      <td class="lbl">Tax Regime Elected</td><td class="val">${esc(p.regimeLabel)}</td>
      <td class="lbl">Sec 44AB Audit</td><td class="val">${p.auditRequired ? 'Applicable (Form 3CA/3CB-3CD + UDIN)' : 'Not Applicable'}</td>
    </tr>
    <tr>
      <td class="lbl">Ack No &amp; Filed Date</td><td class="val">${esc(p.ackNo)} (${esc(p.filedDate)})</td>
      <td class="lbl">Status / e-Verify</td><td class="val">${esc(p.status)} · ${esc(p.eVerifyStatus)}</td>
    </tr>
    <tr>
      <td class="lbl">Registered Address</td><td colspan="3">${esc(p.address)}</td>
    </tr>
  </table>

  <div class="sec-hdr">PART B-TI &amp; PART B-TTI – ELABORATED 5-HEAD COMPUTATION OF TOTAL INCOME &amp; TAX LIABILITY</div>
  <table>
    <colgroup>
      <col style="width:54%" /><col style="width:23%" /><col style="width:23%" />
    </colgroup>
    <thead>
      <tr>
        <th>Statutory Head / Detailed Schedule Line Item</th>
        <th class="num">Old Regime (INR)</th>
        <th class="num">New Regime u/s 115BAC (INR)</th>
      </tr>
    </thead>
    <tbody>
      ${partBRows
        .map((r) => {
          if (r.rowType === 'group') {
            return `<tr style="background-color:#e2e8f0;font-weight:bold;color:#0f2145;"><td colspan="3">${esc(r.label)}${r.citation ? ` · <span style="font-weight:normal;color:#475569;">(${esc(r.citation)})</span>` : ''}</td></tr>`;
          }
          const cls =
            r.rowType === 'net'
              ? ' class="net-row"'
              : r.rowType === 'total' || r.rowType === 'subtotal'
              ? ' class="tot-row"'
              : '';
          const citeHtml = r.citation ? ` <span style="color:#64748b;font-size:8pt;">[${esc(r.citation)}]</span>` : '';
          return `<tr${cls}><td>${esc(r.label)}${citeHtml}</td><td class="num">${esc(r.oldVal)}</td><td class="num">${esc(r.newVal)}</td></tr>`;
        })
        .join('')}
    </tbody>
  </table>

  <div class="sec-hdr">APPLICABLE ${esc(p.formType)} STATUTORY SCHEDULES</div>
  <table>
    <colgroup><col style="width:10%" /><col style="width:90%" /></colgroup>
    ${p.meta.keySchedules.map((sch, i) => `<tr><td class="lbl">${i + 1}</td><td>${esc(sch)}</td></tr>`).join('')}
  </table>

  <div class="sec-hdr">ICAI &amp; FINANCE ACT STATUTORY UPDATES (${esc(p.formType)})</div>
  <table>
    <colgroup><col style="width:10%" /><col style="width:90%" /></colgroup>
    ${p.meta.icaiUpdates.map((upd, i) => `<tr><td class="lbl">U-${i + 1}</td><td>${esc(upd)}</td></tr>`).join('')}
  </table>

  ${p.headBreakdown ? `
  <div class="sec-hdr">DETAILED 5-HEAD SCHEDULES, LOSS SET-OFF &amp; CHAPTER VI-A BREAKUP</div>
  <table>
    <colgroup><col style="width:28%" /><col style="width:50%" /><col style="width:22%" /></colgroup>
    <thead><tr><th>Head / Schedule</th><th>ICAI Statutory Particulars</th><th class="num">Amount (INR)</th></tr></thead>
    <tbody>
      <tr><td>Schedule S (Salaries)</td><td>Gross ${fmtInr(p.headBreakdown.salaryGross)} - Sec 10 Exempt ${fmtInr(p.headBreakdown.salaryExempt10)} - Sec 16(ii)/(iii) ${fmtInr(p.headBreakdown.salarySec16Other)} · 80CCD(2) ${fmtInr(p.headBreakdown.salaryEmployerNps80CCD2)}</td><td class="num">${fmtInr(p.headBreakdown.salaryNet)}</td></tr>
      <tr><td>Schedule HP (House Property)</td><td>${esc(p.headSchedules?.houseProperty?.propertyType || 'Self-Occupied')} · NAV ${fmtInr(p.headBreakdown.hpNav)} - 24(a) ${fmtInr(p.headBreakdown.hpStdDed24a)} - 24(b) ${fmtInr(p.headBreakdown.hpInterest24bAllowed)} (71(3A) Rs. 2L Cap)</td><td class="num">${fmtInr(p.headBreakdown.hpNet)}</td></tr>
      <tr><td>Schedule BP (PGBP)</td><td>${esc(p.headSchedules?.pgbp?.mode || 'Regular Books')} · Turnover ${fmtInr(p.headBreakdown.pgbpGross)} · 43B(h) MSME ${fmtInr(p.headBreakdown.pgbpMsme43BhDisallowance)} · 40(b) Remun ${fmtInr(p.headBreakdown.pgbpPartnerRemun40b)}</td><td class="num">${fmtInr(p.headBreakdown.pgbpComputedNet)}</td></tr>
      <tr><td>Schedule CG (Capital Gains)</td><td>111A (20%): ${fmtInr(p.headBreakdown.stcg111ATaxable)} · 112A (12.5% above Rs. 1.25L): ${fmtInr(p.headBreakdown.ltcg112AGross)} · 112: ${fmtInr(p.headBreakdown.ltcgOtherTaxable)} - 54/54EC ${fmtInr(p.headBreakdown.cgExempt54)}</td><td class="num">${fmtInr(p.headBreakdown.cgNet)}</td></tr>
      <tr><td>Schedule OS (Other Sources)</td><td>Gross ${fmtInr(p.headBreakdown.osGross)} - 57(iia) ${fmtInr(p.headBreakdown.osFamilyPensionDed57iia)} · Buyback 2(22)(f) ${fmtInr(p.headBreakdown.osBuybackDeemedDividend)} · VDA/Gaming 30% ${fmtInr(p.headBreakdown.osVdaAndGamingTaxable)}</td><td class="num">${fmtInr(p.headBreakdown.osNet)}</td></tr>
      <tr><td>Schedule BFLA / CFL (Losses)</td><td>B/F Available ${fmtInr(p.headBreakdown.bfLossesTotal)} · Set-Off Applied ${fmtInr(p.headBreakdown.lossesSetOffApplied)} · C/F ${fmtInr(p.headBreakdown.lossesCarryForward)}</td><td class="num">- ${fmtInr(p.headBreakdown.lossesSetOffApplied)}</td></tr>
      <tr><td>Schedule VI-A (Itemized)</td><td>80C: ${fmtInr(p.headBreakdown.deductions80C)} · 80D: ${fmtInr(p.headBreakdown.deductions80D)} · Other (80CCD/80E/80G/80TT): ${fmtInr(p.headBreakdown.deductionsOther)}</td><td class="num">${fmtInr(p.headBreakdown.chapViaItemizedTotal)}</td></tr>
    </tbody>
  </table>` : ''}

  ${p.tdsSchedule.length > 0 ? `
  <div class="sec-hdr">SCHEDULE TDS / TCS / PREPAID CREDITS (${p.tdsSchedule.length} ENTRIES)</div>
  <table>
    <colgroup><col style="width:36%" /><col style="width:18%" /><col style="width:14%" /><col style="width:16%" /><col style="width:16%" /></colgroup>
    <thead><tr><th>Deductor / Bank</th><th>TAN</th><th>Section</th><th class="num">Gross Amount</th><th class="num">TDS Claimed</th></tr></thead>
    <tbody>
      ${p.tdsSchedule.map((r) => `<tr><td>${esc(r.deductorName)}</td><td>${esc(r.tan || '—')}</td><td>${esc(r.section)}</td><td class="num">${fmtInr(r.grossAmount)}</td><td class="num">${fmtInr(r.tdsAmount)}</td></tr>`).join('')}
    </tbody>
  </table>` : ''}

  ${p.bankAccounts.length > 0 ? `
  <div class="sec-hdr">REFUND &amp; BANK ACCOUNT PARTICULARS</div>
  <table>
    <colgroup><col style="width:35%" /><col style="width:20%" /><col style="width:25%" /><col style="width:20%" /></colgroup>
    <thead><tr><th>Bank Name</th><th>IFSC Code</th><th>Account Number</th><th>Account Type</th></tr></thead>
    <tbody>
      ${p.bankAccounts.map((b) => `<tr><td>${esc(b.bankName)}</td><td>${esc(b.ifsc || '—')}</td><td>${esc(b.accountNo || '—')}</td><td>${esc(b.accountType || 'Savings')}</td></tr>`).join('')}
    </tbody>
  </table>` : ''}

  <div class="sec-hdr">VERIFICATION DECLARATION (AS PER INCOME-TAX RULES, 1962)</div>
  <table>
    <colgroup><col style="width:65%" /><col style="width:35%" /></colgroup>
    <tr>
      <td>
        I, <strong>${esc(p.assesseeName)}</strong>, son/daughter/authorized representative of PAN <strong>${esc(p.pan)}</strong>, solemnly declare that to the best of my knowledge and belief, the information given in this return (${esc(p.formType)}) and schedules thereto is correct and complete and is in accordance with the provisions of the ${esc(p.actLabel)}.
      </td>
      <td>
        <strong>Signature:</strong> ________________________<br/><br/>
        <strong>Capacity:</strong> Self / Authorised Signatory<br/>
        <strong>Date:</strong> ${esc(fmtD(p.generatedDate))}
      </td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${p.formType}_${p.pan !== '—' ? p.pan : p.clientCode}_AY_${p.ay}.doc`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a properly aligned multi-page A4 PDF for ITR-1 to ITR-7 & ITR-U using jsPDF
 */
export function downloadItrFormAsPdf(p: ItrExportPayload): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageWidth = 210;
  const contentWidth = pageWidth - margin * 2; // 182mm
  let y = 0;

  const drawHeader = () => {
    doc.setFillColor(9, 19, 38);
    doc.rect(0, 0, pageWidth, 24, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, 24, pageWidth, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(p.meta.officialTitle, margin, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(253, 230, 138);
    doc.text(
      `AY ${p.ay} (FY ${p.fy})  |  ${p.actLabel}  |  ${p.meta.statutorySection}  |  ${p.firmName}`,
      margin,
      18
    );
    y = 32;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > 278) {
      doc.addPage();
      drawHeader();
    }
  };

  const drawSectionBar = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(15, 33, 69);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(title, margin + 2.5, y + 4.5);
    y += 6.5;
  };

  drawHeader();

  // Eligibility line
  doc.setTextColor(68, 64, 60);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  const eligLines = doc.splitTextToSize(`Applicability: ${p.meta.eligibility}`, contentWidth);
  doc.text(eligLines, margin, y);
  y += eligLines.length * 4 + 3;

  // PART A GRID
  drawSectionBar('PART A - GENERAL INFORMATION & FILING STATUS');
  const partARows: Array<[string, string, string, string]> = [
    ['Assessee Name', p.assesseeName.slice(0, 28), 'PAN / Client Code', `${p.pan} (${p.clientCode})`],
    ['Status / Category', p.constitution.slice(0, 28), 'DOB / Date of Inc.', p.dobOrDoi],
    ['Aadhaar / CIN', p.aadhaarOrCin, 'Ward / Circle', p.wardCircle],
    ['Mobile / Email', `${p.mobile}`, 'Filing Section', p.filingSection.slice(0, 26)],
    ['Regime Elected', p.regimeLabel, 'Sec 44AB Audit', p.auditRequired ? 'Applicable (UDIN)' : 'Not Applicable'],
    ['Ack No & Date', `${p.ackNo} (${p.filedDate})`, 'Status / e-Verify', `${p.status}`],
  ];

  const colA = [34, 57, 34, 57];
  partARows.forEach((row) => {
    ensureSpace(7);
    let x = margin;
    row.forEach((cell, idx) => {
      const w = colA[idx];
      const isLabel = idx === 0 || idx === 2;
      doc.setFillColor(isLabel ? 250 : 255, isLabel ? 250 : 255, isLabel ? 249 : 255);
      doc.rect(x, y, w, 6.5, 'FD');
      doc.setDrawColor(203, 213, 225);
      doc.rect(x, y, w, 6.5, 'S');
      doc.setFont('helvetica', isLabel ? 'bold' : 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(28, 25, 23);
      doc.text(String(cell || '—').slice(0, 32), x + 2, y + 4.4);
      x += w;
    });
    y += 6.5;
  });

  // Address row
  ensureSpace(8);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(250, 250, 249);
  doc.rect(margin, y, 34, 6.5, 'FD');
  doc.setFillColor(255, 255, 255);
  doc.rect(margin + 34, y, contentWidth - 34, 6.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Address & Email', margin + 2, y + 4.4);
  doc.setFont('helvetica', 'normal');
  doc.text(`${p.address} | ${p.email}`.slice(0, 92), margin + 36, y + 4.4);
  y += 10;

  // PART B COMPUTATION TABLE (ELABORATED ALL 5 HEADS OF INCOME)
  drawSectionBar('PART B-TI & TTI - ELABORATED 5-HEAD COMPUTATION OF TOTAL INCOME & TAX');
  const compWidths = [100, 41, 41];
  const drawCompHeader = () => {
    ensureSpace(7);
    doc.setFillColor(245, 245, 244);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, compWidths[0], 6.5, 'FD');
    doc.rect(margin + compWidths[0], y, compWidths[1], 6.5, 'FD');
    doc.rect(margin + compWidths[0] + compWidths[1], y, compWidths[2], 6.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(28, 25, 23);
    doc.text('Particulars / Detailed 5-Head Line Item', margin + 2, y + 4.4);
    doc.text('Old Regime (INR)', margin + compWidths[0] + compWidths[1] - 2, y + 4.4, { align: 'right' });
    doc.text('New u/s 115BAC (INR)', margin + contentWidth - 2, y + 4.4, { align: 'right' });
    y += 6.5;
  };
  drawCompHeader();

  const pdfPartBRows = buildDetailedPartBTiRows(p);
  pdfPartBRows.forEach((r) => {
    if (r.rowType === 'group') {
      ensureSpace(6);
      doc.setFillColor(226, 232, 240);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, contentWidth, 5.6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 33, 69);
      const groupTitle = r.citation ? `${r.label} [${r.citation}]` : r.label;
      doc.text(groupTitle.slice(0, 96), margin + 2, y + 3.9);
      y += 5.6;
      return;
    }

    const rowLabel = r.citation ? `${r.label} [${r.citation}]` : r.label;
    const labelLines = doc.splitTextToSize(rowLabel, compWidths[0] - 4);
    const rowH = Math.max(5.6, labelLines.length * 3.5 + 2);
    ensureSpace(rowH);

    const fill: [number, number, number] =
      r.rowType === 'net'
        ? [255, 251, 235]
        : r.rowType === 'total'
        ? [241, 245, 249]
        : r.rowType === 'subtotal'
        ? [248, 250, 252]
        : [255, 255, 255];
    doc.setFillColor(fill[0], fill[1], fill[2]);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, compWidths[0], rowH, 'FD');
    doc.rect(margin + compWidths[0], y, compWidths[1], rowH, 'FD');
    doc.rect(margin + compWidths[0] + compWidths[1], y, compWidths[2], rowH, 'FD');
    const isBold = r.rowType === 'net' || r.rowType === 'total' || r.rowType === 'subtotal';
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(7.2);
    if (r.rowType === 'deduction') {
      doc.setTextColor(4, 120, 87);
    } else if (r.rowType === 'total' || r.rowType === 'net') {
      doc.setTextColor(15, 33, 69);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(labelLines, margin + 2, y + 3.8);
    doc.text(r.oldVal, margin + compWidths[0] + compWidths[1] - 2, y + 3.8, { align: 'right' });
    doc.text(r.newVal, margin + contentWidth - 2, y + 3.8, { align: 'right' });
    y += rowH;
  });

  y += 4;
  drawSectionBar(`APPLICABLE ${p.formType} STATUTORY SCHEDULES & ICAI UPDATES`);
  p.meta.keySchedules.forEach((s, idx) => {
    ensureSpace(5.5);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 249 : 255);
    doc.rect(margin, y, contentWidth, 5.4, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(41, 37, 36);
    doc.text(`${idx + 1}. ${s}`, margin + 2.5, y + 3.8);
    y += 5.4;
  });

  p.meta.icaiUpdates.forEach((u, idx) => {
    const lines = doc.splitTextToSize(`ICAI Note ${idx + 1}: ${u}`, contentWidth - 5);
    const h = Math.max(5.5, lines.length * 3.8 + 2);
    ensureSpace(h);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 251, 235);
    doc.rect(margin, y, contentWidth, h, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(9, 19, 38);
    doc.text(lines, margin + 2.5, y + 3.8);
    y += h;
  });

  if (p.headBreakdown) {
    y += 3;
    drawSectionBar('DETAILED 5-HEAD COMPUTATION SCHEDULES & CHAPTER VI-A ITEMIZATION');
    const hb = p.headBreakdown;
    const schedRows: Array<[string, string, string]> = [
      ['Schedule S (Salaries)', `Gross ${fmtInr(hb.salaryGross)} - Sec 10 (${fmtInr(hb.salaryExempt10)}) - 80CCD(2) ${fmtInr(hb.salaryEmployerNps80CCD2)}`, fmtInr(hb.salaryNet)],
      ['Schedule HP (House Property)', `${p.headSchedules?.houseProperty?.propertyType || 'Self-Occupied'} · NAV ${fmtInr(hb.hpNav)} - 24(a) ${fmtInr(hb.hpStdDed24a)} - 24(b) ${fmtInr(hb.hpInterest24bAllowed)}`, fmtInr(hb.hpNet)],
      ['Schedule BP (PGBP)', `${p.headSchedules?.pgbp?.mode || 'Regular'} · TO ${fmtInr(hb.pgbpGross)} · 43B(h) ${fmtInr(hb.pgbpMsme43BhDisallowance)} · 40(b) ${fmtInr(hb.pgbpPartnerRemun40b)}`, fmtInr(hb.pgbpComputedNet)],
      ['Schedule CG (Cap. Gains)', `111A(20%) ${fmtInr(hb.stcg111ATaxable)} · 112A ${fmtInr(hb.ltcg112AGross)} · 112 ${fmtInr(hb.ltcgOtherTaxable)} - 54 ${fmtInr(hb.cgExempt54)}`, fmtInr(hb.cgNet)],
      ['Schedule OS (Other Src)', `Gross ${fmtInr(hb.osGross)} - 57(iia) ${fmtInr(hb.osFamilyPensionDed57iia)} · Buyback ${fmtInr(hb.osBuybackDeemedDividend)} · VDA ${fmtInr(hb.osVdaAndGamingTaxable)}`, fmtInr(hb.osNet)],
      ['Schedule BFLA / CFL (Losses)', `B/F ${fmtInr(hb.bfLossesTotal)} · Set-Off ${fmtInr(hb.lossesSetOffApplied)} · C/F ${fmtInr(hb.lossesCarryForward)}`, `- ${fmtInr(hb.lossesSetOffApplied)}`],
      ['Schedule VI-A (Deductions)', `80C ${fmtInr(hb.deductions80C)} · 80D ${fmtInr(hb.deductions80D)} · Other ${fmtInr(hb.deductionsOther)}`, fmtInr(hb.chapViaItemizedTotal)],
    ];
    const sw = [44, 106, 32];
    schedRows.forEach((sr, idx) => {
      ensureSpace(6);
      doc.setFillColor(idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, sw[0], 5.8, 'FD');
      doc.rect(margin + sw[0], y, sw[1], 5.8, 'FD');
      doc.rect(margin + sw[0] + sw[1], y, sw[2], 5.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(28, 25, 23);
      doc.text(sr[0], margin + 2, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.text(sr[1].slice(0, 68), margin + sw[0] + 2, y + 4);
      doc.setFont('helvetica', 'bold');
      doc.text(sr[2], margin + contentWidth - 2, y + 4, { align: 'right' });
      y += 5.8;
    });
  }

  // Verification box
  y += 4;
  ensureSpace(22);
  doc.setDrawColor(15, 33, 69);
  doc.setFillColor(250, 250, 249);
  doc.rect(margin, y, contentWidth, 20, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 33, 69);
  doc.text('VERIFICATION DECLARATION', margin + 2.5, y + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(41, 37, 36);
  const verLines = doc.splitTextToSize(
    `I, ${p.assesseeName} (PAN: ${p.pan}), solemnly declare that the information furnished in ${p.formType} for AY ${p.ay} is correct and complete to the best of my knowledge and belief under the ${p.actLabel}.`,
    contentWidth - 60
  );
  doc.text(verLines, margin + 2.5, y + 9.5);
  doc.text(`Signature: __________________`, margin + contentWidth - 52, y + 10);
  doc.text(`Date: ${fmtD(p.generatedDate)}`, margin + contentWidth - 52, y + 16);

  // Page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(120, 113, 108);
    doc.text(
      `TAXMASTER PRO · ICAI Working Paper & ${p.formType} Dossier · Page ${i} of ${pageCount}`,
      pageWidth / 2,
      290,
      { align: 'center' }
    );
  }

  doc.save(`${p.formType}_${p.pan !== '—' ? p.pan : p.clientCode}_AY_${p.ay}.pdf`);
}
