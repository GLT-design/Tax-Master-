import { CompanyTaxComputationRecord } from '../types';

export interface CorporateTaxInput {
  code?: string;
  fy: string;
  companyName: string;
  cin: string;
  pan: string;
  companyType: CompanyTaxComputationRecord['companyType'];
  turnoverPrevFy: number;
  netProfitAsPerPnl: number;
  disallowancesTotal: number;
  deductionsChapViaTotal: number;
  bookProfitAdjustments?: number;
  matCreditOpening?: number;
  advanceTaxPaid: number;
  tdsTcsCredit: number;
}

export function getCorporateBaseRateAndSurcharge(
  companyType: CompanyTaxComputationRecord['companyType'],
  taxableIncome: number,
  isMat = false
): { baseRatePct: number; surchargePct: number; cessPct: number } {
  const cessPct = 4;
  if (isMat) {
    const surchargePct =
      companyType === 'Foreign Company (35%)'
        ? taxableIncome > 100000000
          ? 5
          : taxableIncome > 10000000
          ? 2
          : 0
        : taxableIncome > 100000000
        ? 12
        : taxableIncome > 10000000
        ? 7
        : 0;
    return { baseRatePct: 15, surchargePct, cessPct };
  }

  if (companyType === 'Domestic u/s 115BAA (22%)') {
    return { baseRatePct: 22, surchargePct: 10, cessPct };
  }
  if (companyType === 'Domestic Mfg u/s 115BAB (15%)') {
    return { baseRatePct: 15, surchargePct: 10, cessPct };
  }
  if (companyType === 'Foreign Company (35%)') {
    // Finance (No. 2) Act 2024 reduced Foreign Company rate from 40% to 35%
    const surchargePct = taxableIncome > 100000000 ? 5 : taxableIncome > 10000000 ? 2 : 0;
    return { baseRatePct: 35, surchargePct, cessPct };
  }

  const baseRatePct = companyType === 'Domestic (<400Cr 25%)' ? 25 : 30;
  const surchargePct = taxableIncome > 100000000 ? 12 : taxableIncome > 10000000 ? 7 : 0;
  return { baseRatePct, surchargePct, cessPct };
}

export function computeCorporateTaxAndMat(
  input: CorporateTaxInput
): Omit<CompanyTaxComputationRecord, 'id' | 'updatedAt'> {
  const netProfit = Number(input.netProfitAsPerPnl) || 0;
  const disallowances = Math.max(0, Number(input.disallowancesTotal) || 0);
  const deductions = Math.max(0, Number(input.deductionsChapViaTotal) || 0);
  const matExcluded =
    input.companyType === 'Domestic u/s 115BAA (22%)' ||
    input.companyType === 'Domestic Mfg u/s 115BAB (15%)';

  const taxableNormalIncome = Math.max(0, netProfit + disallowances - (matExcluded ? 0 : deductions));
  const normalRates = getCorporateBaseRateAndSurcharge(input.companyType, taxableNormalIncome, false);
  const normalBaseTax = (taxableNormalIncome * normalRates.baseRatePct) / 100;
  const normalSurcharge = (normalBaseTax * normalRates.surchargePct) / 100;
  const normalCess = ((normalBaseTax + normalSurcharge) * normalRates.cessPct) / 100;
  const normalTaxTotal = Math.round(normalBaseTax + normalSurcharge + normalCess);

  const bookProfit115jb = Math.max(0, netProfit + (Number(input.bookProfitAdjustments) || 0));
  let matTaxTotal = 0;
  if (!matExcluded) {
    const matRates = getCorporateBaseRateAndSurcharge(input.companyType, bookProfit115jb, true);
    const matBase = (bookProfit115jb * matRates.baseRatePct) / 100;
    const matSc = (matBase * matRates.surchargePct) / 100;
    const matCess = ((matBase + matSc) * matRates.cessPct) / 100;
    matTaxTotal = Math.round(matBase + matSc + matCess);
  }

  const matApplicable = !matExcluded && matTaxTotal > normalTaxTotal;
  const openingMatCredit = matExcluded ? 0 : Math.max(0, Number(input.matCreditOpening) || 0);
  let matCreditGeneratedOrUtilized = 0;
  let finalTaxPayable = normalTaxTotal;

  if (matApplicable) {
    matCreditGeneratedOrUtilized = matTaxTotal - normalTaxTotal; // Positive = MAT Credit generated u/s 115JAA
    finalTaxPayable = matTaxTotal;
  } else if (!matExcluded && normalTaxTotal > matTaxTotal && openingMatCredit > 0) {
    const utilized = Math.min(openingMatCredit, normalTaxTotal - matTaxTotal);
    matCreditGeneratedOrUtilized = -utilized; // Negative = MAT Credit utilized
    finalTaxPayable = normalTaxTotal - utilized;
  }

  const adv = Math.max(0, Number(input.advanceTaxPaid) || 0);
  const tds = Math.max(0, Number(input.tdsTcsCredit) || 0);
  const netPayableOrRefund = finalTaxPayable - adv - tds;

  return {
    code: input.code || 'CORP',
    fy: input.fy,
    companyName: input.companyName || 'Corporate Assessee',
    cin: input.cin || '',
    pan: input.pan || '',
    companyType: input.companyType,
    turnoverPrevFy: Number(input.turnoverPrevFy) || 0,
    netProfitAsPerPnl: netProfit,
    disallowancesTotal: disallowances,
    deductionsChapViaTotal: matExcluded ? 0 : deductions,
    taxableNormalIncome,
    bookProfit115jb,
    normalTaxTotal,
    matTaxTotal,
    matApplicable,
    matCreditGeneratedOrUtilized,
    finalTaxPayable,
    advanceTaxPaid: adv,
    tdsTcsCredit: tds,
    netPayableOrRefund,
  };
}

export function calculateCorporateDisallowance(params: {
  sectionCode: '43B' | '43B(h) MSME' | '40(a)(ia)' | '40(a)(i)' | '40A(3)' | '14A / Rule 8D' | '197 Managerial Rem';
  expenseOrInvestmentAmount: number;
  paidWithinDueDateOrCreditPct?: number;
  netProfit198?: number;
}): { disallowedAmount: number; ruleExplanation: string } {
  const amt = Math.max(0, Number(params.expenseOrInvestmentAmount) || 0);
  switch (params.sectionCode) {
    case '43B':
      return {
        disallowedAmount: amt,
        ruleExplanation: 'Sec 43B: Taxes, duties, PF/ESI employer share, bonus or FI interest unpaid by Sec 139(1) due date disallowed 100% until year of payment.',
      };
    case '43B(h) MSME':
      return {
        disallowedAmount: amt,
        ruleExplanation: 'Sec 43B(h): Amounts payable to Micro or Small Enterprises beyond 15/45 days Sec 15 MSMED limit & unpaid at March 31 are allowed only in year of actual payment.',
      };
    case '40(a)(ia)': {
      const dis = Math.round(amt * 0.3);
      return {
        disallowedAmount: dis,
        ruleExplanation: 'Sec 40(a)(ia): 30% of resident expenditure disallowed where TDS was not deducted during FY or not deposited before Sec 139(1) due date.',
      };
    }
    case '40(a)(i)':
      return {
        disallowedAmount: amt,
        ruleExplanation: 'Sec 40(a)(i): 100% of sum payable outside India / to Non-Resident disallowed without TDS deduction/deposit.',
      };
    case '40A(3)':
      return {
        disallowedAmount: amt > 10000 ? amt : 0,
        ruleExplanation: amt > 10000
          ? 'Sec 40A(3): Single-day aggregate cash payment exceeding ₹10,000 (₹35,000 transport) disallowed 100%.'
          : 'Within ₹10,000 cash ceiling — No disallowance u/s 40A(3).',
      };
    case '14A / Rule 8D': {
      const rule8d1Pct = Math.round(amt * 0.01);
      return {
        disallowedAmount: rule8d1Pct,
        ruleExplanation: 'Sec 14A r.w. Rule 8D(2)(ii): 1% of annual average of monthly averages of opening & closing value of exempt-income yielding investments.',
      };
    }
    case '197 Managerial Rem': {
      const np198 = Math.max(0, Number(params.netProfit198) || 0);
      const maxAllowed11Pct = Math.round(np198 * 0.11);
      const excess = Math.max(0, amt - maxAllowed11Pct);
      return {
        disallowedAmount: excess,
        ruleExplanation: `Sec 197 Companies Act 2013: Overall managerial remuneration capped at 11% of Sec 198 Net Profit (₹${maxAllowed11Pct.toLocaleString('en-IN')}). Excess requires Special Resolution + Schedule V.`,
      };
    }
  }
}

export interface CompanyComplianceCatalogItem {
  id: string;
  domain: 'MCA / ROC' | 'Corporate Direct Tax' | 'Governance';
  formCode: string;
  title: string;
  applicability: string;
  statutoryDueDate: string;
  penaltySummary: string;
}

export const COMPANY_ANNUAL_COMPLIANCE_CATALOG: CompanyComplianceCatalogItem[] = [
  {
    id: 'cc-1',
    domain: 'Corporate Direct Tax',
    formCode: 'Advance Tax Q1–Q4',
    title: 'Corporate Advance Tax Instalments (15% / 45% / 75% / 100%)',
    applicability: 'All Companies with tax liability >= ₹10,000',
    statutoryDueDate: '15 Jun · 15 Sep · 15 Dec · 15 Mar',
    penaltySummary: 'Interest u/s 234C (1% p.m. for 3m) & 234B (1% p.m.)',
  },
  {
    id: 'cc-2',
    domain: 'Corporate Direct Tax',
    formCode: 'Form 3CA / 3CB-3CD',
    title: 'Tax Audit Report u/s 44AB (including Clause 22 MSME & 43B)',
    applicability: 'Companies exceeding Sec 44AB turnover / audit thresholds',
    statutoryDueDate: '30 September (1 month prior to ITR-6 due date)',
    penaltySummary: 'Sec 271B: 0.5% of turnover up to ₹1,50,000',
  },
  {
    id: 'cc-3',
    domain: 'Corporate Direct Tax',
    formCode: 'Form 29B',
    title: 'CA Report on MAT Book Profit Computation u/s 115JB',
    applicability: 'Domestic Companies not opting 115BAA/115BAB',
    statutoryDueDate: '30 September (with Tax Audit)',
    penaltySummary: 'Mandatory attachment for MAT credit / assessment validity',
  },
  {
    id: 'cc-4',
    domain: 'Corporate Direct Tax',
    formCode: 'ITR-6',
    title: 'Annual Corporate Income Tax Return (with Schedule III Balance Sheet)',
    applicability: 'All Companies (other than Sec 8 claiming Sec 11)',
    statutoryDueDate: '31 October (30 November if Form 3CEB TP applies)',
    penaltySummary: 'Sec 234F ₹5,000 + loss carryforward forfeiture u/s 139(3)',
  },
  {
    id: 'cc-5',
    domain: 'MCA / ROC',
    formCode: 'DPT-3',
    title: 'Return of Deposits & Exempted Particulars of Transactions',
    applicability: 'All Companies (other than Govt Co) with outstanding loans/advances',
    statutoryDueDate: '30 June every year',
    penaltySummary: 'Sec 73 / Rule 16A additional fees + adjudication fine',
  },
  {
    id: 'cc-6',
    domain: 'MCA / ROC',
    formCode: 'DIR-3 KYC / Web',
    title: 'Director KYC Verification for All Active DIN Holders',
    applicability: 'Every Individual holding DIN as on 31 March',
    statutoryDueDate: '30 September every year',
    penaltySummary: 'DIN deactivated + flat ₹5,000 penalty for late filing',
  },
  {
    id: 'cc-7',
    domain: 'MCA / ROC',
    formCode: 'ADT-1',
    title: 'Notice of Appointment / Re-appointment of Statutory Auditor',
    applicability: 'Within 15 days of AGM concluding appointment u/s 139',
    statutoryDueDate: '14 October (assuming 30 Sep AGM)',
    penaltySummary: 'Additional MCA fee slabs up to 12x normal fee',
  },
  {
    id: 'cc-8',
    domain: 'MCA / ROC',
    formCode: 'AOC-4 / AOC-4 XBRL',
    title: 'Filing of Audited Financial Statements, Board Report & Auditor Report',
    applicability: 'All Companies within 30 days of AGM u/s 137',
    statutoryDueDate: '29 October (assuming 30 Sep AGM)',
    penaltySummary: '₹100 per day continuous delay (no cap) on Company & Officers',
  },
  {
    id: 'cc-9',
    domain: 'MCA / ROC',
    formCode: 'MGT-7 / MGT-7A',
    title: 'Annual Return (Shareholding, Directorships, Compliance Summary)',
    applicability: 'MGT-7A for OPC/Small Co; MGT-7 for others within 60 days of AGM',
    statutoryDueDate: '29 November (assuming 30 Sep AGM)',
    penaltySummary: '₹100 per day continuous delay u/s 92(5)',
  },
  {
    id: 'cc-10',
    domain: 'MCA / ROC',
    formCode: 'MSME-1 (Half-Yearly)',
    title: 'Half-Yearly Return for Outstanding Micro/Small Supplier Payments > 45 Days',
    applicability: 'Specified Companies with MSE vendor overdue > 45 days',
    statutoryDueDate: '31 October (Apr–Sep) · 30 April (Oct–Mar)',
    penaltySummary: 'Sec 405 penalty on Company & Officers in default',
  },
  {
    id: 'cc-11',
    domain: 'Governance',
    formCode: 'Board Meetings & Minutes',
    title: 'Minimum 4 Board Meetings/yr (<=120 days gap; 2/yr Small Co) + Signed Minutes',
    applicability: 'Sec 173 & Secretarial Standard SS-1 / SS-2',
    statutoryDueDate: '1 per quarter / half-year; Minutes within 30 days',
    penaltySummary: 'Sec 173(4) ₹25,000 penalty on Officer in default',
  },
];
