import {
  FtcComputationRecord,
  ResidentialStatusAssessment,
  TransferPricingTransaction,
} from '../types';

export interface ResidentialStatusInput {
  assesseeName: string;
  code?: string;
  fy: string;
  citizenship: ResidentialStatusAssessment['citizenship'];
  exceptionCategory: ResidentialStatusAssessment['exceptionCategory'];
  daysInIndiaPy: number;
  daysInIndiaPrev4Py: number;
  daysInIndiaPrev7Py: number;
  indianSourceIncome: number;
  nonResidentYearsOutOf10: number;
  statelessTaxStatus: boolean;
}

export function calculateIndianResidentialStatus(
  input: ResidentialStatusInput
): Omit<ResidentialStatusAssessment, 'id' | 'updatedAt'> {
  const daysPy = Math.max(0, Math.min(366, Math.round(input.daysInIndiaPy || 0)));
  const days4Py = Math.max(0, Math.round(input.daysInIndiaPrev4Py || 0));
  const days7Py = Math.max(0, Math.round(input.daysInIndiaPrev7Py || 0));
  const nrYears = Math.max(0, Math.min(10, Math.round(input.nonResidentYearsOutOf10 || 0)));
  const indianIncome = Number(input.indianSourceIncome) || 0;

  let isBasicResident = false;
  let forceRnor = false;
  let sectionUsed = 'Sec 6(1)';
  const reasons: string[] = [];

  if (daysPy >= 182) {
    isBasicResident = true;
    reasons.push(`Stay in India during PY is ${daysPy} days (>= 182 days under Sec 6(1)(a)).`);
  } else if (input.exceptionCategory === 'Employment Abroad / Crew') {
    isBasicResident = false;
    reasons.push(
      `Indian Citizen leaving for employment abroad / ship crew qualifies for Sec 6(1) Explanation 1(a) 182-day sole threshold; stay ${daysPy} days < 182 days.`
    );
  } else if (
    input.exceptionCategory === 'Visiting India (Income <= 15L)' ||
    ((input.citizenship === 'Indian Citizen' || input.citizenship === 'PIO') &&
      input.exceptionCategory !== 'None' &&
      indianIncome <= 1500000)
  ) {
    isBasicResident = false;
    reasons.push(
      `Indian Citizen / PIO visiting India with Indian-source income <= ₹15,00,000 requires >= 182 days; stay ${daysPy} days < 182 days.`
    );
  } else if (
    input.exceptionCategory === 'Visiting India (Income > 15L)' ||
    ((input.citizenship === 'Indian Citizen' || input.citizenship === 'PIO') &&
      indianIncome > 1500000 &&
      daysPy >= 120 &&
      days4Py >= 365)
  ) {
    if (daysPy >= 120 && days4Py >= 365) {
      isBasicResident = true;
      forceRnor = true;
      sectionUsed = 'Sec 6(1)(c) + Sec 6(6)(c)';
      reasons.push(
        `Indian Citizen / PIO visiting India with Indian income > ₹15L stayed ${daysPy} days (>= 120) and ${days4Py} days in preceding 4 PYs (>= 365) -> Resident, statutorily classified as RNOR u/s 6(6)(c).`
      );
    } else {
      reasons.push(`Visiting Indian Citizen / PIO (> ₹15L) did not meet 120 days + 365 days in 4 PYs.`);
    }
  } else if (daysPy >= 60 && days4Py >= 365) {
    isBasicResident = true;
    sectionUsed = 'Sec 6(1)(c)';
    reasons.push(`Stay in PY is ${daysPy} days (>= 60) AND preceding 4 PYs stay is ${days4Py} days (>= 365).`);
  } else {
    reasons.push(
      `Did not satisfy Sec 6(1)(a) 182-day test (${daysPy}d) or Sec 6(1)(c) 60d+365d test (${daysPy}d / ${days4Py}d).`
    );
  }

  // Deemed Resident u/s 6(1A)
  if (
    !isBasicResident &&
    input.citizenship === 'Indian Citizen' &&
    indianIncome > 1500000 &&
    input.statelessTaxStatus
  ) {
    isBasicResident = true;
    forceRnor = true;
    sectionUsed = 'Sec 6(1A) & Sec 6(6)(d)';
    reasons.push(
      'Deemed Resident u/s 6(1A): Indian Citizen with total income (other than foreign sources) > ₹15,00,000 and not liable to tax in any other country -> statutorily RNOR.'
    );
  }

  let computedStatus: 'ROR' | 'RNOR' | 'NR' = 'NR';
  if (isBasicResident) {
    if (forceRnor) {
      computedStatus = 'RNOR';
    } else if (nrYears >= 9 || days7Py <= 729) {
      computedStatus = 'RNOR';
      sectionUsed = `${sectionUsed} + Sec 6(6)(a)`;
      reasons.push(
        `Resident qualifies as RNOR u/s 6(6)(a) because ${
          nrYears >= 9 ? `Non-Resident in ${nrYears}/10 preceding years (>= 9)` : ''
        }${nrYears >= 9 && days7Py <= 729 ? ' AND ' : ''}${
          days7Py <= 729 ? `stay in preceding 7 PYs is ${days7Py} days (<= 729 days)` : ''
        }.`
      );
    } else {
      computedStatus = 'ROR';
      sectionUsed = `${sectionUsed} + ROR`;
      reasons.push(
        `Resident fails both Sec 6(6)(a) exceptions (NR years ${nrYears}/10 < 9 and 7-year stay ${days7Py} days > 729) -> Resident & Ordinarily Resident (Global Income taxable in India; Schedule FA mandatory).`
      );
    }
  }

  return {
    code: input.code || 'GLOBAL',
    fy: input.fy,
    assesseeName: input.assesseeName || 'Assessee',
    citizenship: input.citizenship,
    exceptionCategory: input.exceptionCategory,
    daysInIndiaPy: daysPy,
    daysInIndiaPrev4Py: days4Py,
    daysInIndiaPrev7Py: days7Py,
    indianSourceIncome: indianIncome,
    nonResidentYearsOutOf10: nrYears,
    statelessTaxStatus: input.statelessTaxStatus,
    computedStatus,
    statutorySection: sectionUsed,
    reasoning: reasons.join(' '),
  };
}

export interface DtaaTreatyEntry {
  countryCode: string;
  countryName: string;
  effectiveSince: string;
  dividendWht: string;
  dividendNumericPct: number;
  interestWht: string;
  interestNumericPct: number;
  royaltyWht: string;
  royaltyNumericPct: number;
  ftsWht: string;
  ftsNumericPct: number;
  capitalGainsRule: string;
  peThreshold: string;
  mliAndLobNotes: string;
  trcForm10FRequired: string;
}

export const DTAA_TREATY_MATRIX: DtaaTreatyEntry[] = [
  {
    countryCode: 'US',
    countryName: 'United States of America (USA)',
    effectiveSince: '18-Dec-1990 (Article 10–13)',
    dividendWht: '15% (>=10% holding) / 25% others',
    dividendNumericPct: 15,
    interestWht: '10% (Banks) / 15% Others',
    interestNumericPct: 15,
    royaltyWht: '10% (Equip) / 15% Literary/Art/Tech',
    royaltyNumericPct: 15,
    ftsWht: '15% (Make Available clause in Art. 12(4)(b))',
    ftsNumericPct: 15,
    capitalGainsRule: 'Taxable in both states per domestic law (Art. 13)',
    peThreshold: 'Fixed Place + Service PE (>90 days in 12m; >1 day for AE)',
    mliAndLobNotes: 'USA is NOT a signatory to OECD MLI; strict Art. 24 LOB applies.',
    trcForm10FRequired: 'US IRS Form 6166 (TRC) + Electronic Form 10F mandatory',
  },
  {
    countryCode: 'GB',
    countryName: 'United Kingdom (UK)',
    effectiveSince: '26-Oct-1993 (Amended 2014)',
    dividendWht: '10% (or 15% REIT distributions)',
    dividendNumericPct: 10,
    interestWht: '10% (Banks) / 15% Others',
    interestNumericPct: 15,
    royaltyWht: '10% / 15% based on category',
    royaltyNumericPct: 15,
    ftsWht: '15% (Make Available clause in Art. 13(4)(c))',
    ftsNumericPct: 15,
    capitalGainsRule: 'Each Contracting State may tax per domestic law (Art. 14)',
    peThreshold: 'Fixed Place + Construction >6m + Service PE (>90d / 30d AE)',
    mliAndLobNotes: 'MLI Principal Purpose Test (PPT) applies since FY 2020-21.',
    trcForm10FRequired: 'HMRC TRC + Digital Form 10F on Indian e-Filing Portal',
  },
  {
    countryCode: 'AE',
    countryName: 'United Arab Emirates (UAE)',
    effectiveSince: '22-Sep-1993 (Protocol 2007)',
    dividendWht: '10% (Art. 10)',
    dividendNumericPct: 10,
    interestWht: '5% (Banks) / 12.5% Others',
    interestNumericPct: 12.5,
    royaltyWht: '10% (Art. 12)',
    royaltyNumericPct: 10,
    ftsWht: 'No separate FTS Article -> Business Profits (Art. 7) / Independent Personal Services if no PE',
    ftsNumericPct: 0,
    capitalGainsRule: 'Shares taxable in source state; Immovable property in situs',
    peThreshold: 'Construction >9m + Service PE (>9m in 12m)',
    mliAndLobNotes: 'MLI PPT + Art. 29 LOB applies; requires UAE MoF TRC + genuine substance.',
    trcForm10FRequired: 'UAE FTA/MoF Tax Residency Certificate + Electronic Form 10F',
  },
  {
    countryCode: 'SG',
    countryName: 'Singapore',
    effectiveSince: '27-May-1994 (3rd Protocol 2016)',
    dividendWht: '10% (>=25% holding) / 15% Others',
    dividendNumericPct: 10,
    interestWht: '10% (Banks) / 15% Others',
    interestNumericPct: 15,
    royaltyWht: '10% (Art. 12)',
    royaltyNumericPct: 10,
    ftsWht: '10% (Strict Make Available clause Art. 12(4)(b))',
    ftsNumericPct: 10,
    capitalGainsRule: 'Post-April 2017 shares acquired taxable in source state (Art. 13)',
    peThreshold: 'Construction >183d + Service PE (>90d / 30d AE)',
    mliAndLobNotes: 'Art. 24A LOB expenditure test (SGD 200k/yr) + MLI PPT applicable.',
    trcForm10FRequired: 'IRAS Certificate of Residence (COR) + Electronic Form 10F',
  },
  {
    countryCode: 'CA',
    countryName: 'Canada',
    effectiveSince: '06-May-1997',
    dividendWht: '15% (>=10% voting) / 25% Others',
    dividendNumericPct: 15,
    interestWht: '15% (Art. 11)',
    interestNumericPct: 15,
    royaltyWht: '10% (Equip) / 15% Others (Art. 12)',
    royaltyNumericPct: 15,
    ftsWht: '15% (Make Available clause in Art. 12(4)(b))',
    ftsNumericPct: 15,
    capitalGainsRule: 'Domestic law applies (Art. 13)',
    peThreshold: 'Construction >120d + Service PE (>90d / 30d AE)',
    mliAndLobNotes: 'MLI PPT applies; check MFN caveats per Nestle SC ruling (requires CBDT notification).',
    trcForm10FRequired: 'CRA Residency Certificate + Electronic Form 10F',
  },
  {
    countryCode: 'AU',
    countryName: 'Australia',
    effectiveSince: '30-Dec-1991 (ECTA Protocol 2022)',
    dividendWht: '15% (Art. 10)',
    dividendNumericPct: 15,
    interestWht: '15% (Art. 11)',
    interestNumericPct: 15,
    royaltyWht: '10% / 15% (Art. 12) + ECTA relief on offshore IT services',
    royaltyNumericPct: 10,
    ftsWht: '10%–15% (Offshore technical services carve-out per India-Australia ECTA)',
    ftsNumericPct: 10,
    capitalGainsRule: 'Domestic law applies (Art. 13)',
    peThreshold: 'Construction >6m + Service PE (>90d in 12m)',
    mliAndLobNotes: 'MLI PPT applicable; ECTA removed taxation of offshore software/IT technical fees for Australian entities.',
    trcForm10FRequired: 'ATO Certificate of Residency + Electronic Form 10F',
  },
  {
    countryCode: 'DE',
    countryName: 'Germany',
    effectiveSince: '26-Oct-1996',
    dividendWht: '10% (Art. 10)',
    dividendNumericPct: 10,
    interestWht: '10% (Art. 11)',
    interestNumericPct: 10,
    royaltyWht: '10% (Art. 12)',
    royaltyNumericPct: 10,
    ftsWht: '10% (No Make Available clause; broad FTS scope Art. 12(4))',
    ftsNumericPct: 10,
    capitalGainsRule: 'Shares >10% or property-rich taxable in source state',
    peThreshold: 'Construction >6m (No separate Service PE clause)',
    mliAndLobNotes: 'Germany excluded India treaty from automatic MLI PPT coverage unless bilaterally updated; verify GAAR.',
    trcForm10FRequired: 'German Tax Office TRC + Electronic Form 10F',
  },
  {
    countryCode: 'MU',
    countryName: 'Mauritius',
    effectiveSince: '01-Apr-1983 (2016 Protocol)',
    dividendWht: '5% (>=10% holding) / 15% Others',
    dividendNumericPct: 5,
    interestWht: '7.5% (Post-2016 Protocol)',
    interestNumericPct: 7.5,
    royaltyWht: '15% (Art. 12)',
    royaltyNumericPct: 15,
    ftsWht: '10% (Art. 12A added via 2016 Protocol)',
    ftsNumericPct: 10,
    capitalGainsRule: 'Shares acquired post-01 Apr 2017 taxable in India; grandfathered pre-2017',
    peThreshold: 'Construction >9m + Service PE (>90d)',
    mliAndLobNotes: 'Art. 27A LOB (MUR 1.5M spend test) + 2024 PPT Protocol pending notification.',
    trcForm10FRequired: 'Mauritius MRA TRC + Substance + Electronic Form 10F',
  },
];

export function compareTwoDtaaJurisdictions(
  countryAName: string,
  countryBName: string,
  incomeHead: 'Dividend' | 'Interest' | 'Royalty' | 'FTS',
  grossAmountInr: number
) {
  const findCountry = (q: string) =>
    DTAA_TREATY_MATRIX.find(
      (c) => c.countryCode.toLowerCase() === q.toLowerCase() || c.countryName.toLowerCase().includes(q.toLowerCase())
    ) || DTAA_TREATY_MATRIX[0];

  const a = findCountry(countryAName);
  const b = findCountry(countryBName);

  const domesticIndianWhtPct = incomeHead === 'Dividend' || incomeHead === 'Interest' ? 20.8 : 21.84; // Sec 115A + 4% Cess (approx non-surcharge baseline)
  const getRate = (c: DtaaTreatyEntry) =>
    incomeHead === 'Dividend'
      ? c.dividendNumericPct
      : incomeHead === 'Interest'
      ? c.interestNumericPct
      : incomeHead === 'Royalty'
      ? c.royaltyNumericPct
      : c.ftsNumericPct;

  const rateA = getRate(a);
  const rateB = getRate(b);
  const effA = Math.min(domesticIndianWhtPct, rateA);
  const effB = Math.min(domesticIndianWhtPct, rateB);

  return {
    countryA: a,
    countryB: b,
    domesticIndianWhtPct,
    rateA,
    rateB,
    effectiveRateA: effA,
    effectiveRateB: effB,
    taxUnderDomesticInr: Math.round((grossAmountInr * domesticIndianWhtPct) / 100),
    taxUnderAInr: Math.round((grossAmountInr * effA) / 100),
    taxUnderBInr: Math.round((grossAmountInr * effB) / 100),
    betterJurisdiction: effA <= effB ? a.countryName : b.countryName,
    differentialInr: Math.abs(Math.round((grossAmountInr * (effA - effB)) / 100)),
  };
}

export function computeForeignTaxCredit(params: {
  code?: string;
  fy: string;
  countryName: string;
  headOfIncome: string;
  foreignIncomeInr: number;
  foreignTaxPaidInr: number;
  totalTaxableIncomeInr: number;
  totalIndianTaxInr: number;
  form67Status?: FtcComputationRecord['form67Status'];
}): Omit<FtcComputationRecord, 'id' | 'updatedAt'> {
  const fInc = Math.max(0, Number(params.foreignIncomeInr) || 0);
  const fTax = Math.max(0, Number(params.foreignTaxPaidInr) || 0);
  const totInc = Math.max(1, Number(params.totalTaxableIncomeInr) || 0);
  const totIndTax = Math.max(0, Number(params.totalIndianTaxInr) || 0);

  const effectiveIndianRatePct = Number(((totIndTax / totInc) * 100).toFixed(2));
  const indianTaxAttributable = Math.round((fInc * totIndTax) / totInc);
  const allowedFtcInr = Math.min(fTax, indianTaxAttributable);
  const excessUnrelievedInr = Math.max(0, fTax - allowedFtcInr);

  return {
    code: params.code || 'GLOBAL',
    fy: params.fy,
    countryName: params.countryName,
    headOfIncome: params.headOfIncome,
    foreignIncomeInr: fInc,
    foreignTaxPaidInr: fTax,
    totalTaxableIncomeInr: totInc,
    totalIndianTaxInr: totIndTax,
    effectiveIndianRatePct,
    indianTaxAttributable,
    allowedFtcInr,
    excessUnrelievedInr,
    form67Status: params.form67Status || 'Pending',
  };
}

export function computeArmLengthPrice(params: {
  code?: string;
  fy: string;
  aeName: string;
  aeCountry: string;
  transactionNature: TransferPricingTransaction['transactionNature'];
  transactionValueInr: number;
  methodSelected: TransferPricingTransaction['methodSelected'];
  testedPartyPlicPct: number;
  comparableMarginsPct: number[];
  form3cebStatus?: TransferPricingTransaction['form3cebStatus'];
}): Omit<TransferPricingTransaction, 'id' | 'updatedAt'> {
  const sorted = [...(params.comparableMarginsPct || [])]
    .filter((n) => !Number.isNaN(Number(n)))
    .map(Number)
    .sort((a, b) => a - b);

  const n = sorted.length;
  const quantile = (p: number): number => {
    if (n === 0) return 0;
    const pos = Math.ceil(p * n) - 1;
    const idx = Math.max(0, Math.min(n - 1, pos));
    return sorted[idx];
  };

  const interquartileLowPct = n >= 6 ? quantile(0.35) : sorted[0] || 0;
  const interquartileHighPct = n >= 6 ? quantile(0.65) : sorted[n - 1] || 0;
  const armLengthMedianPct =
    n === 0
      ? 0
      : n % 2 === 1
      ? sorted[Math.floor(n / 2)]
      : Number(((sorted[n / 2 - 1] + sorted[n / 2]) / 2).toFixed(2));

  const tested = Number(params.testedPartyPlicPct) || 0;
  const inRange = n >= 6 ? tested >= interquartileLowPct && tested <= interquartileHighPct : Math.abs(tested - armLengthMedianPct) <= 3;

  // Adjustment computed to Median if outside Rule 10CA range (assuming Operating Cost / Revenue base approx = transactionValueInr)
  const gapPct = inRange ? 0 : Math.max(0, armLengthMedianPct - tested);
  const tpAdjustmentInr = Math.round(((Number(params.transactionValueInr) || 0) * gapPct) / 100);

  return {
    code: params.code || 'GLOBAL',
    fy: params.fy,
    aeName: params.aeName,
    aeCountry: params.aeCountry,
    transactionNature: params.transactionNature,
    transactionValueInr: Number(params.transactionValueInr) || 0,
    methodSelected: params.methodSelected,
    testedPartyPlicPct: tested,
    comparableMarginsPct: sorted,
    armLengthMedianPct,
    interquartileLowPct,
    interquartileHighPct,
    inRange,
    tpAdjustmentInr,
    form3cebStatus: params.form3cebStatus || 'Pending',
  };
}

export interface GlobalCorpTaxProfile {
  country: string;
  statutoryCitRate: string;
  pillarTwoNote: string;
  capitalGainsRule: string;
  dividendWhtDefault: string;
  lossCarryForward: string;
  indirectTax: string;
  returnDeadline: string;
}

export const GLOBAL_CORPORATE_TAX_PROFILES: GlobalCorpTaxProfile[] = [
  {
    country: 'India',
    statutoryCitRate: '22% (115BAA) / 15% (115BAB) / 25% (<400Cr) / 30% + SC & 4% Cess',
    pillarTwoNote: 'Monitoring IIR/QDMTT roadmap per OECD Pillar Two (> EUR 750M MNE)',
    capitalGainsRule: 'STCG 20% / LTCG 12.5% (Budget 2024 rates)',
    dividendWhtDefault: '10% Resident (194) / 20%+Surcharge+Cess Non-Resident',
    lossCarryForward: '8 AYs Business Loss; Indefinite Unabsorbed Depreciation',
    indirectTax: 'GST 5% / 12% / 18% / 28%',
    returnDeadline: '31 Oct (Non-TP) / 30 Nov (Form 3CEB TP Applicable)',
  },
  {
    country: 'United States (Federal)',
    statutoryCitRate: '21% Federal CIT (+ 0%–11.5% State CIT)',
    pillarTwoNote: '15% Corporate Alternative Minimum Tax (CAMT) on > $1B AFSI',
    capitalGainsRule: 'Taxed as ordinary corporate income (21% Federal)',
    dividendWhtDefault: '30% Statutory FDAP WHT (DTAA reduced to 15%)',
    lossCarryForward: 'Indefinite carryforward (capped at 80% of taxable income)',
    indirectTax: 'State Sales & Use Tax (No Federal VAT)',
    returnDeadline: '15th day of 4th month post FY-end (Form 1120)',
  },
  {
    country: 'United Kingdom',
    statutoryCitRate: '25% Main Rate (>£250k) / 19% Small Profits (<£50k)',
    pillarTwoNote: '15% Multinational Top-Up Tax & Domestic Top-Up Tax enacted',
    capitalGainsRule: '25% Corporate Chargeable Gains (SSE exemption on qualifying subs)',
    dividendWhtDefault: '0% on dividends paid by UK companies',
    lossCarryForward: 'Indefinite (capped at £5M + 50% excess profits)',
    indirectTax: 'UK VAT 20% Standard',
    returnDeadline: '12 months post accounting period end (CT600)',
  },
  {
    country: 'United Arab Emirates (UAE)',
    statutoryCitRate: '9% above AED 375,000 / 0% Qualified Free Zone Person (QFZP)',
    pillarTwoNote: '15% DMTT applicable from Jan 2025 for > EUR 750M groups',
    capitalGainsRule: 'Participation Exemption 0% if >=5% holding & >=12m subject-to-tax',
    dividendWhtDefault: '0% UAE Domestic WHT',
    lossCarryForward: 'Indefinite (offset capped at 75% of taxable income)',
    indirectTax: 'UAE VAT 5%',
    returnDeadline: '9 months from end of Tax Period (FTA)',
  },
  {
    country: 'Singapore',
    statutoryCitRate: '17% Headline Rate (Partial Tax Exemption on first SGD 200k)',
    pillarTwoNote: '15% Income Inclusion Rule (IIR) & Domestic Top-Up Tax from 2025',
    capitalGainsRule: '0% Capital Gains Tax (Sec 10L applies to foreign-sourced lacking substance)',
    dividendWhtDefault: '0% One-tier corporate dividend system',
    lossCarryForward: 'Indefinite subject to Shareholding Test (>50% same owners)',
    indirectTax: 'Singapore GST 9%',
    returnDeadline: '30 Nov (Form C / C-S)',
  },
  {
    country: 'Canada',
    statutoryCitRate: '15% Federal Net + 8%–16% Provincial (~26.5% combined)',
    pillarTwoNote: 'Global Minimum Tax Act (15% IIR & QDMTT enacted)',
    capitalGainsRule: '50%–66.67% inclusion rate subject to corporate rules',
    dividendWhtDefault: '25% Statutory Part XIII WHT (15% India-Canada DTAA)',
    lossCarryForward: '20 years forward / 3 years back',
    indirectTax: 'GST 5% / HST 13%–15%',
    returnDeadline: '6 months post tax year-end (T2 Return)',
  },
  {
    country: 'Australia',
    statutoryCitRate: '30% Standard / 25% Base Rate Entity (< AUD 50M turnover)',
    pillarTwoNote: '15% Global & Domestic Minimum Tax rules enacted',
    capitalGainsRule: '30% / 25% (Taxable Australian Property focus for non-residents)',
    dividendWhtDefault: '0% Franked / 30% Unfranked (15% India DTAA)',
    lossCarryForward: 'Indefinite (Continuity of Ownership / Similar Business Test)',
    indirectTax: 'Australia GST 10%',
    returnDeadline: '15th day of 7th month / Agent lodgment schedule',
  },
  {
    country: 'Germany',
    statutoryCitRate: '15% KSt + 5.5% SolZ (~15.83%) + ~14%–17% Trade Tax (~30% total)',
    pillarTwoNote: 'MinStG (15% IIR / UTPR / QDMTT effective 2024)',
    capitalGainsRule: '95% exempt on qualifying share disposals (~1.5% effective tax)',
    dividendWhtDefault: '26.375% Domestic (10% under India-Germany DTAA)',
    lossCarryForward: 'Indefinite (EUR 1M + 60%/70% excess offset threshold)',
    indirectTax: 'Germany VAT (USt) 19%',
    returnDeadline: '31 Jul of following year (extended if tax advisor engaged)',
  },
];
