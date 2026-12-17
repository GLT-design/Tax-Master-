import { CanonicalItrFormId } from '../types';

export interface ItrSheetDefinition {
  id: string;
  utilityName: string;
  group: 'Overview' | 'General' | 'Income & Schedules' | 'Losses & Deductions' | 'Taxes & Verification' | 'Entity & Foreign' | 'Summary';
  description: string;
  csvScheduleId?: ScheduleCsvTemplateId;
  jsonSectionKey?: string;
}

export interface OfficialItrFormCatalogSpec {
  formId: CanonicalItrFormId;
  ay: string;
  utilityVersion: string;
  schemaVersion: string;
  validationPdfPages: number;
  isProvisionalSchema: boolean;
  provisionalNote?: string;
  rootObjectKey: string; // e.g. 'ITR1', 'ITR2'
  topLevelSectionCount?: number;
  sharedDefinitionCount?: number;
  shortTitle: string;
  applicabilitySummary: string;
  excludedHelperSheetsNote: string;
  sheets: ItrSheetDefinition[];
}

const SHEET_DEFS: Record<string, ItrSheetDefinition> = {
  home: { id: 'home', utilityName: 'Home', group: 'Overview', description: 'Return readiness overview, prefill provenance & schema/utility metadata' },
  income_details: { id: 'income_details', utilityName: 'Income Details', group: 'Income & Schedules', description: 'Personal details, Filing u/s, Gross Salary 17(1)-(3), OS & Income computation' },
  pi: { id: 'pi', utilityName: 'PI', group: 'General', description: 'Personal Information, Registration u/s 12AB/10(23C) & Filing particulars' },
  audit: { id: 'audit', utilityName: 'Audit', group: 'General', description: 'Audit Report (Form 10B/10BB / 44AB), Auditor Membership & UDIN' },
  part_a_general: { id: 'part_a_general', utilityName: 'Part A General', group: 'General', description: 'Assessee identity, residential status, 139 filing section & regime option' },
  part_a_general_p1: { id: 'part_a_general_p1', utilityName: 'Part A General (Page 1)', group: 'General', description: 'Firm/LLP/AOP entity particulars, PAN, address & filing section' },
  part_a_general_p2: { id: 'part_a_general_p2', utilityName: 'Part A General (Page 2)', group: 'General', description: 'Partner/Member details, Profit Sharing Ratios & Audit applicability' },
  general_2: { id: 'general_2', utilityName: 'General 2', group: 'General', description: 'Company Directors, Key Persons, Holding/Subsidiary & Ownership disclosures' },
  subsidiary_details: { id: 'subsidiary_details', utilityName: 'Subsidiary Details', group: 'General', description: 'Particulars of Holding, Subsidiary & Associate Companies' },
  part_a_gen_139_8a: { id: 'part_a_gen_139_8a', utilityName: 'Part A Gen 139(8A)', group: 'General', description: 'Updated Return particulars u/s 139(8A), original Ack & Sec 140B eligibility' },
  nature_of_business: { id: 'nature_of_business', utilityName: 'Nature of Business', group: 'General', description: 'Principal business/profession trade classification codes (CBDT utility code list)' },
  schedule_s: { id: 'schedule_s', utilityName: 'Schedule S', group: 'Income & Schedules', description: 'Details of Income from Salary u/s 15–17 (Employer-wise breakup)' },
  hp: { id: 'hp', utilityName: 'HP', group: 'Income & Schedules', description: 'Income from House Property (Self-Occupied / Let-Out · Sec 23–25A)' },
  house_property: { id: 'house_property', utilityName: 'House Property', group: 'Income & Schedules', description: 'Multiple House Properties (Annual Value, 24(a) 30% & 24(b) Interest)' },
  ea_10_13a: { id: 'ea_10_13a', utilityName: 'Schedule EA 10(13A)', group: 'Income & Schedules', description: 'House Rent Allowance exemption working u/s 10(13A) (Old Regime)' },
  sch_24b: { id: 'sch_24b', utilityName: 'Schedule 24(b)', group: 'Income & Schedules', description: 'Housing Loan Interest u/s 24(b) & Bank/Lender particulars' },
  s44ae: { id: 's44ae', utilityName: '44AE', group: 'Income & Schedules', description: 'Goods Carriage Presumptive Income u/s 44AE (Heavy & Light Vehicles)' },
  bp: { id: 'bp', utilityName: 'BP', group: 'Income & Schedules', description: 'Computation of Income from Business or Profession (Regular / Presumptive)' },
  balance_sheet: { id: 'balance_sheet', utilityName: 'Balance Sheet', group: 'Income & Schedules', description: 'Part A-BS: Sources & Application of Funds' },
  ind_as_bs: { id: 'ind_as_bs', utilityName: 'Balance Sheet (Ind AS)', group: 'Income & Schedules', description: 'Ind AS Schedule III Equity, Liabilities & Assets' },
  part_a_bs: { id: 'part_a_bs', utilityName: 'Part A BS', group: 'Income & Schedules', description: 'Proprietor Balance Sheet & No-Account Case particulars' },
  manufacturing: { id: 'manufacturing', utilityName: 'Manufacturing', group: 'Income & Schedules', description: 'Manufacturing Account (Opening WIP, Raw Materials, Direct Expenses)' },
  trading: { id: 'trading', utilityName: 'Trading', group: 'Income & Schedules', description: 'Trading Account (Turnover, Purchases, Direct Cost & Gross Profit)' },
  pnl: { id: 'pnl', utilityName: 'Profit and Loss', group: 'Income & Schedules', description: 'Part A-P&L: Credits, Expenses, Net Profit & MSME/43B adjustments' },
  ind_as_pnl: { id: 'ind_as_pnl', utilityName: 'Profit and Loss (Ind AS)', group: 'Income & Schedules', description: 'Ind AS Statement of Profit and Loss & OCI' },
  part_a_oi: { id: 'part_a_oi', utilityName: 'Part A OI', group: 'Income & Schedules', description: 'Other Information (Sec 145 Method, Sec 36/40/43B Disallowances)' },
  quantitative_details: { id: 'quantitative_details', utilityName: 'Quantitative Details', group: 'Income & Schedules', description: 'Opening, Purchase, Consumption & Closing Stock Quantities' },
  part_a_ol: { id: 'part_a_ol', utilityName: 'Part A OL', group: 'Income & Schedules', description: 'Receipt & Payment Account / Foreign Company Liquidation disclosures' },
  dpm_doa: { id: 'dpm_doa', utilityName: 'DPM-DOA', group: 'Income & Schedules', description: 'Depreciation on Plant & Machinery (DPM) and Other Assets (DOA) u/s 32' },
  dep_dcg: { id: 'dep_dcg', utilityName: 'DEP-DCG', group: 'Income & Schedules', description: 'Summary of Depreciation (DEP) & Deemed STCG on Depreciable Assets (DCG)' },
  esr: { id: 'esr', utilityName: 'ESR', group: 'Income & Schedules', description: 'Deduction u/s 35 / Expenditure on Scientific Research' },
  cg: { id: 'cg', utilityName: 'CG', group: 'Income & Schedules', description: 'Schedule CG: STCG (111A @ 20% / Other) & LTCG (112A / 112 @ 12.5%)' },
  cgold: { id: 'cgold', utilityName: 'CGold', group: 'Income & Schedules', description: 'Capital Gains (Trust/NPO reinvestment u/s 11(1A))' },
  sch_112a: { id: 'sch_112a', utilityName: 'Schedule 112A', group: 'Income & Schedules', description: 'ISIN-wise LTCG on Listed Equity / Equity MF u/s 112A (CSV importable)', csvScheduleId: '112A' },
  sch_115ad: { id: 'sch_115ad', utilityName: 'Schedule 115AD(1)(iii) proviso', group: 'Income & Schedules', description: 'FII/Non-Resident 115AD Securities Gains (CSV importable)', csvScheduleId: '115AD' },
  vda: { id: 'vda', utilityName: 'VDA', group: 'Income & Schedules', description: 'Income from Transfer of Virtual Digital Assets u/s 115BBH (@ 30%)' },
  os: { id: 'os', utilityName: 'OS', group: 'Income & Schedules', description: 'Income from Other Sources (Interest, Dividend, Buyback 2(22)(f), 115BBJ)' },
  oa: { id: 'oa', utilityName: 'OA', group: 'Income & Schedules', description: 'General Business/Other Activity Application Schedule' },
  cyla_bfla: { id: 'cyla_bfla', utilityName: 'CYLA-BFLA', group: 'Losses & Deductions', description: 'Current Year Loss Adjustment (CYLA) & Brought Forward Loss Set-Off (BFLA)' },
  cyla: { id: 'cyla', utilityName: 'CYLA', group: 'Losses & Deductions', description: 'Current Year Loss Adjustment' },
  cfl: { id: 'cfl', utilityName: 'CFL', group: 'Losses & Deductions', description: 'Carry Forward of Losses to Future Years (AY-wise table)' },
  ud: { id: 'ud', utilityName: 'Unabsorbed Depreciation', group: 'Losses & Deductions', description: 'Unabsorbed Depreciation u/s 32(2) carried forward' },
  icds: { id: 'icds', utilityName: 'ICDS', group: 'Losses & Deductions', description: 'Effect of Income Computation & Disclosure Standards (ICDS I–X) on Profit' },
  s10aa: { id: 's10aa', utilityName: '10AA', group: 'Losses & Deductions', description: 'SEZ Unit Deduction u/s 10AA' },
  sch_80c: { id: 'sch_80c', utilityName: '80C', group: 'Losses & Deductions', description: 'Life Insurance, PPF, ELSS, PF & Housing Principal u/s 80C' },
  sch_80d: { id: 'sch_80d', utilityName: '80D', group: 'Losses & Deductions', description: 'Medical Insurance & Preventive Health Check-up u/s 80D' },
  sch_80e_family: { id: 'sch_80e_family', utilityName: '80E/80EE/80EEA/80EEB', group: 'Losses & Deductions', description: 'Education Loan (80E), Housing Loan (80EE/EEA) & EV Loan (80EEB)' },
  sch_80g: { id: 'sch_80g', utilityName: '80G', group: 'Losses & Deductions', description: 'Donations to Approved Funds & Charitable Institutions u/s 80G' },
  sch_80gga: { id: 'sch_80gga', utilityName: '80GGA', group: 'Losses & Deductions', description: 'Donations for Scientific Research or Rural Development u/s 80GGA' },
  sch_80ggb: { id: 'sch_80ggb', utilityName: '80GGB', group: 'Losses & Deductions', description: 'Contributions by Companies to Political Parties u/s 80GGB' },
  sch_80ggc: { id: 'sch_80ggc', utilityName: '80GGC', group: 'Losses & Deductions', description: 'Contributions by Other Assessees to Political Parties u/s 80GGC' },
  sch_80u_80dd: { id: 'sch_80u_80dd', utilityName: '80U-80DD', group: 'Losses & Deductions', description: 'Disability Deduction (Self 80U / Dependant 80DD)' },
  sch_80dd_80u: { id: 'sch_80dd_80u', utilityName: '80DD-80U', group: 'Losses & Deductions', description: 'Disability Deduction (Dependant 80DD / Self 80U)' },
  sch_80_series_via: { id: 'sch_80_series_via', utilityName: '80-series and VI-A', group: 'Losses & Deductions', description: 'Chapter VI-A Deductions (80C, 80CCD, 80D, 80E, 80G, 80TTA/TTB, 80U)' },
  sch_80_series: { id: 'sch_80_series', utilityName: '80-series', group: 'Losses & Deductions', description: '80G / 80GGA / 80GGC / Profit-linked deductions' },
  sch_80iac: { id: 'sch_80iac', utilityName: '80IAC', group: 'Losses & Deductions', description: 'Eligible Start-up Deduction u/s 80-IAC' },
  sch_80la: { id: 'sch_80la', utilityName: '80LA', group: 'Losses & Deductions', description: 'Offshore Banking Unit / IFSC Deduction u/s 80LA' },
  sch_80p: { id: 'sch_80p', utilityName: '80P', group: 'Losses & Deductions', description: 'Co-operative Society Deduction u/s 80P' },
  sch_80m: { id: 'sch_80m', utilityName: '80M', group: 'Losses & Deductions', description: 'Inter-corporate Dividend Deduction u/s 80M' },
  sch_ra: { id: 'sch_ra', utilityName: 'RA', group: 'Losses & Deductions', description: 'Donations to Research Associations u/s 35(1)(ii)/(iia)/(iii)' },
  sch_80: { id: 'sch_80', utilityName: '80', group: 'Losses & Deductions', description: 'Profit-linked Industrial / Infrastructure Deductions (80IA/IB/IC/IE)' },
  via: { id: 'via', utilityName: 'VI-A', group: 'Losses & Deductions', description: 'Summary of Chapter VI-A Deductions' },
  amt_amtc: { id: 'amt_amtc', utilityName: 'AMT/AMTC', group: 'Losses & Deductions', description: 'Alternate Minimum Tax u/s 115JC & Tax Credit u/s 115JD' },
  mat: { id: 'mat', utilityName: 'MAT', group: 'Losses & Deductions', description: 'Minimum Alternate Tax Computation u/s 115JB (15% Book Profit)' },
  matc: { id: 'matc', utilityName: 'MATC', group: 'Losses & Deductions', description: 'MAT Credit Carried Forward & Utilized u/s 115JAA' },
  bbs: { id: 'bbs', utilityName: 'BBS', group: 'Entity & Foreign', description: 'Tax on Distributed Income of Domestic Company on Buyback (Legacy / Transitional)' },
  spi_si: { id: 'spi_si', utilityName: 'SPI-SI', group: 'Entity & Foreign', description: 'Clubbed Income (SPI u/s 64) & Special-Rate Income Summary (SI)' },
  spi_si_if: { id: 'spi_si_if', utilityName: 'SPI-SI-IF', group: 'Entity & Foreign', description: 'Clubbed Income (SPI), Special-Rate Income (SI) & Partner Income in Firm (IF)' },
  si: { id: 'si', utilityName: 'SI', group: 'Entity & Foreign', description: 'Income Chargeable to Tax at Special Rates (111A, 112A, 115BBH)' },
  sch_if: { id: 'sch_if', utilityName: 'IF', group: 'Entity & Foreign', description: 'Information regarding Investment in Unincorporated Entities / Firms' },
  sch_db: { id: 'sch_db', utilityName: 'DB', group: 'Entity & Foreign', description: 'Tax on Income of Business Trust / Securitisation Trust' },
  ei: { id: 'ei', utilityName: 'EI', group: 'Entity & Foreign', description: 'Exempt Income (Agricultural, Dividends/Interest Exempt, Sec 10)' },
  pti: { id: 'pti', utilityName: 'PTI', group: 'Entity & Foreign', description: 'Pass-Through Income from Business Trust / Investment Fund u/s 115UA/115UB' },
  fsi: { id: 'fsi', utilityName: 'FSI', group: 'Entity & Foreign', description: 'Income from Outside India & Tax Relief (Sec 90 / 90A / 91 · Form 67)' },
  tpsa: { id: 'tpsa', utilityName: 'TPSA', group: 'Entity & Foreign', description: 'Secondary Adjustment to Transfer Price u/s 92CE(2A)' },
  sch_5a: { id: 'sch_5a', utilityName: 'Sch 5A', group: 'Entity & Foreign', description: 'Apportionment of Income between Spouses (Portuguese Civil Code Sec 5A)' },
  tr_fa: { id: 'tr_fa', utilityName: 'TR_FA', group: 'Entity & Foreign', description: 'Tax Relief Summary (TR) & Foreign Assets / Bank Accounts (FA)' },
  tr: { id: 'tr', utilityName: 'TR', group: 'Entity & Foreign', description: 'Summary of Tax Relief claimed u/s 90/90A/91' },
  fa: { id: 'fa', utilityName: 'FA', group: 'Entity & Foreign', description: 'Details of Foreign Assets & Income from outside India' },
  al: { id: 'al', utilityName: 'AL', group: 'Entity & Foreign', description: 'Assets and Liabilities at the end of year (Threshold Rs. 1 Cr)' },
  oldal: { id: 'oldal', utilityName: 'OLDAL', group: 'Entity & Foreign', description: 'Prior-Format / Legacy Asset & Liability Schedule (ITR-3 Utility Sheet)' },
  al_1: { id: 'al_1', utilityName: 'AL-1', group: 'Entity & Foreign', description: 'Assets & Liabilities (Unlisted Start-up / Non-IND-AS Tables A–J CSV)', csvScheduleId: 'AL-1' },
  al_2: { id: 'al_2', utilityName: 'AL-2', group: 'Entity & Foreign', description: 'Assets & Liabilities (Tables A–I CSV)', csvScheduleId: 'AL-2' },
  sh_1: { id: 'sh_1', utilityName: 'SH-1', group: 'Entity & Foreign', description: 'Shareholding of Unlisted Company Tables 1–3 (CSV importable)', csvScheduleId: 'SH-1' },
  sh_2: { id: 'sh_2', utilityName: 'SH-2', group: 'Entity & Foreign', description: 'Shareholding of Start-Up u/s 80-IAC Tables 1–3 (CSV importable)', csvScheduleId: 'SH-2' },
  sh: { id: 'sh', utilityName: 'SH', group: 'Entity & Foreign', description: 'Shareholding / Beneficiaries / Trustees Schedule (ITR-7)' },
  gst: { id: 'gst', utilityName: 'GST', group: 'Entity & Foreign', description: 'Information regarding Turnover / Gross Receipts reported for GST' },
  sch_115td: { id: 'sch_115td', utilityName: '115TD', group: 'Entity & Foreign', description: 'Tax on Accreted Income u/s 115TD' },
  sch_115bbi: { id: 'sch_115bbi', utilityName: '115BBI', group: 'Entity & Foreign', description: 'Specified Income of Trusts/Institutions taxable at 30% u/s 115BBI' },
  // ITR-7 Trust Schedules
  sch_i: { id: 'sch_i', utilityName: 'Schedule I', group: 'Income & Schedules', description: 'Details of Amounts Accumulated / Set Apart u/s 11(2) (Form 10)' },
  sch_d: { id: 'sch_d', utilityName: 'Schedule D', group: 'Income & Schedules', description: 'Deemed Application u/s 11(1) Explanation (Form 9A)' },
  sch_ia: { id: 'sch_ia', utilityName: 'Schedule IA', group: 'Income & Schedules', description: 'Accumulated Income Utilized / Taxed u/s 11(3)' },
  sch_da: { id: 'sch_da', utilityName: 'Schedule DA', group: 'Income & Schedules', description: 'Deemed Application Taxed under Sec 11(1B)' },
  sch_j: { id: 'sch_j', utilityName: 'Schedule J', group: 'Income & Schedules', description: 'Statement Showing Funds & Investments u/s 11(5)' },
  sch_k: { id: 'sch_k', utilityName: 'Schedule K', group: 'Income & Schedules', description: 'Statement of Particulars Regarding Author(s) / Founder(s) / Trustee(s)' },
  sch_r: { id: 'sch_r', utilityName: 'Schedule R', group: 'Income & Schedules', description: 'Reconciliation of Corpus of Schedule J and Balance Sheet' },
  sch_pp: { id: 'sch_pp', utilityName: 'Schedule PP', group: 'Income & Schedules', description: 'Political Party Schedule (Sec 13A Contributions & Audit)' },
  sch_et: { id: 'sch_et', utilityName: 'Schedule ET', group: 'Income & Schedules', description: 'Electoral Trust Schedule (Sec 13B Contributions Distributed)' },
  sch_ai: { id: 'sch_ai', utilityName: 'Schedule AI', group: 'Income & Schedules', description: 'Aggregate Income derived during previous year (excluding voluntary contributions)' },
  sch_a: { id: 'sch_a', utilityName: 'Schedule A', group: 'Income & Schedules', description: 'Amount Applied to Stated Objects of Trust/Institution' },
  sch_vc: { id: 'sch_vc', utilityName: 'Schedule VC', group: 'Income & Schedules', description: 'Voluntary Contributions (Domestic, Foreign, Corpus & Anonymous 115BBC)' },
  sch_er: { id: 'sch_er', utilityName: 'Schedule ER', group: 'Income & Schedules', description: 'Revenue Expenditure Applied (Actual Payment Basis)' },
  sch_ec: { id: 'sch_ec', utilityName: 'Schedule EC', group: 'Income & Schedules', description: 'Capital Expenditure Applied (Non-Corpus Actual Payment)' },
  ie_1_to_4: { id: 'ie_1_to_4', utilityName: 'IE-1 to IE-4', group: 'Income & Schedules', description: 'Income & Expenditure Statements for Entities u/s 10(21)/10(22B)/10(23B)/10(23C)' },
  // Tax & Payment sheets
  tax: { id: 'tax', utilityName: 'Tax', group: 'Taxes & Verification', description: 'Tax Liability Computation & Marginal Relief Summary' },
  tax_calculated: { id: 'tax_calculated', utilityName: 'Tax Calculated', group: 'Taxes & Verification', description: 'Computed Tax Liability Comparison & Working' },
  taxcalc: { id: 'taxcalc', utilityName: 'TaxCalc', group: 'Taxes & Verification', description: 'Sugam Computed Tax, Interest 234A/B/C & Net Payable / Refund' },
  part_b_ti_tti: { id: 'part_b_ti_tti', utilityName: 'Part B TI-TTI', group: 'Taxes & Verification', description: 'Part B-TI (Total Income) & Part B-TTI (Computation of Tax Liability)' },
  part_b_ati: { id: 'part_b_ati', utilityName: 'Part B ATI', group: 'Taxes & Verification', description: 'Computation of Total Income & Tax Payable on Updated Return u/s 140B' },
  it: { id: 'it', utilityName: 'IT', group: 'Taxes & Verification', description: 'Advance Tax & Self-Assessment Tax Challans (BSR / Date / Serial · CSV)', csvScheduleId: 'IT' },
  esop: { id: 'esop', utilityName: 'ESOP', group: 'Taxes & Verification', description: 'Deferred Tax on ESOPs from Eligible Start-ups u/s 80-IAC' },
  tds: { id: 'tds', utilityName: 'TDS', group: 'Taxes & Verification', description: 'Tax Deducted at Source (TDS1 Salary / TDS2 Other / TDS3 Property · CSV)', csvScheduleId: 'TDS2' },
  tcs: { id: 'tcs', utilityName: 'TCS', group: 'Taxes & Verification', description: 'Tax Collected at Source (Form 27D / 26AS · CSV)', csvScheduleId: 'TCS' },
  fd: { id: 'fd', utilityName: 'FD', group: 'Taxes & Verification', description: 'Foreign / Firm Partner / Tax Computation Declaration (ITR-5 Utility Sheet)' },
  taxes_paid_verif: { id: 'taxes_paid_verif', utilityName: 'Taxes Paid and Verification', group: 'Taxes & Verification', description: 'Advance/SA Tax Challans, Bank Accounts for Refund & Verification' },
  verification: { id: 'verification', utilityName: 'Verification', group: 'Taxes & Verification', description: 'Solemn Verification Declaration, Signatory PAN & Capacity' },
  summary: { id: 'summary', utilityName: 'Summary', group: 'Summary', description: 'Sheet Readiness Audit, Rules Coverage, Round-Trip JSON & Word (.docx) Packet' },
};

const s = (key: keyof typeof SHEET_DEFS): ItrSheetDefinition => SHEET_DEFS[key];

export const OFFICIAL_ITR_FORMS_CATALOG: Record<CanonicalItrFormId, OfficialItrFormCatalogSpec> = {
  'ITR-1': {
    formId: 'ITR-1',
    ay: '2026-27',
    utilityVersion: 'V1.2',
    schemaVersion: 'V1.1',
    validationPdfPages: 22,
    isProvisionalSchema: false,
    rootObjectKey: 'ITR1',
    shortTitle: 'ITR-1 (Sahaj) · AY 2026-27',
    applicabilitySummary: 'Resident Individuals with Total Income <= Rs. 50 Lakh (Salary, up to 2 HP, OS, 112A <= Rs. 1.25L)',
    excludedHelperSheetsNote: 'Utility helper sheets (lookup tables, temporary state, help, prior-year templates) are converted to reference data and excluded from navigation.',
    sheets: [
      s('income_details'), s('hp'), s('ea_10_13a'), s('sch_24b'), s('part_a_gen_139_8a'),
      s('tds'), s('tcs'), s('taxes_paid_verif'), s('part_b_ati'),
      s('sch_80c'), s('sch_80d'), s('sch_80e_family'), s('sch_80g'), s('sch_80gga'), s('sch_80ggc'), s('sch_80u_80dd'),
      s('summary'),
    ],
  },
  'ITR-2': {
    formId: 'ITR-2',
    ay: '2026-27',
    utilityVersion: 'V1.5',
    schemaVersion: 'V1.2',
    validationPdfPages: 51,
    isProvisionalSchema: false,
    rootObjectKey: 'ITR2',
    shortTitle: 'ITR-2 · AY 2026-27',
    applicabilitySummary: 'Individuals & HUFs without Business/Profession (CG, >2 HP / B/F Loss, VDA, Foreign Assets TR_FA)',
    excludedHelperSheetsNote: 'Utility helper sheets excluded; Business/BS/P&L sheets carry utility reference support.',
    sheets: [
      s('home'), s('part_a_general'), s('part_a_gen_139_8a'), s('schedule_s'), s('house_property'),
      s('cg'), s('sch_112a'), s('sch_115ad'), s('vda'), s('os'), s('cyla_bfla'), s('cfl'), s('ud'),
      s('sch_80_series_via'), s('amt_amtc'), s('spi_si'), s('ei'), s('pti'), s('fsi'), s('tpsa'),
      s('sch_5a'), s('tr_fa'), s('al'), s('gst'), s('tax_calculated'), s('part_b_ti_tti'),
      s('it'), s('esop'), s('tds'), s('part_b_ati'), s('verification'),
      s('bp'), s('part_a_bs'), s('manufacturing'), s('trading'), s('pnl'),
      s('summary'),
    ],
  },
  'ITR-3': {
    formId: 'ITR-3',
    ay: '2026-27',
    utilityVersion: 'V1.4',
    schemaVersion: 'V1.1',
    validationPdfPages: 73,
    isProvisionalSchema: false,
    rootObjectKey: 'ITR3',
    shortTitle: 'ITR-3 · AY 2026-27',
    applicabilitySummary: 'Individuals & HUFs with Proprietary Business or Profession (PGBP, 44AB, SPI-SI-IF, OLDAL)',
    excludedHelperSheetsNote: 'Same utility family as ITR-2 using SPI-SI-IF in place of SPI-SI plus OLDAL sheet.',
    sheets: [
      s('home'), s('part_a_general'), s('part_a_gen_139_8a'), s('schedule_s'), s('house_property'),
      s('part_a_bs'), s('manufacturing'), s('trading'), s('pnl'), s('bp'), s('dpm_doa'), s('dep_dcg'),
      s('cg'), s('sch_112a'), s('sch_115ad'), s('vda'), s('os'), s('cyla_bfla'), s('cfl'), s('ud'),
      s('sch_80_series_via'), s('amt_amtc'), s('spi_si_if'), s('ei'), s('pti'), s('fsi'), s('tpsa'),
      s('sch_5a'), s('tr_fa'), s('al'), s('oldal'), s('gst'), s('tax_calculated'), s('part_b_ti_tti'),
      s('it'), s('esop'), s('tds'), s('part_b_ati'), s('verification'),
      s('summary'),
    ],
  },
  'ITR-4': {
    formId: 'ITR-4',
    ay: '2026-27',
    utilityVersion: 'V1.2',
    schemaVersion: 'V1.1',
    validationPdfPages: 24,
    isProvisionalSchema: false,
    rootObjectKey: 'ITR4',
    shortTitle: 'ITR-4 (Sugam) · AY 2026-27',
    applicabilitySummary: 'Presumptive Business / Profession u/s 44AD (<= Rs. 3 Cr), 44ADA (<= Rs. 75L) & 44AE',
    excludedHelperSheetsNote: 'Utility helper lookup tables converted to dropdowns.',
    sheets: [
      s('income_details'), s('hp'), s('s44ae'), s('part_a_gen_139_8a'), s('ea_10_13a'), s('sch_24b'),
      s('bp'), s('tds'), s('tcs'), s('it'), s('part_b_ati'), s('taxes_paid_verif'),
      s('sch_80c'), s('sch_80d'), s('sch_80dd_80u'), s('sch_80e_family'), s('sch_80g'), s('sch_80ggc'),
      s('al'), s('taxcalc'), s('summary'),
    ],
  },
  'ITR-5': {
    formId: 'ITR-5',
    ay: '2026-27',
    utilityVersion: 'V1.6',
    schemaVersion: 'V1.1',
    validationPdfPages: 77,
    isProvisionalSchema: false,
    rootObjectKey: 'ITR5',
    shortTitle: 'ITR-5 · AY 2026-27',
    applicabilitySummary: 'Partnership Firms, LLPs, AOPs, BOIs & Co-op Societies (Sec 40(b) / AMT 115JC)',
    excludedHelperSheetsNote: 'Helper lookup sheets become dropdown reference tables.',
    sheets: [
      s('home'), s('part_a_general_p1'), s('part_a_general_p2'), s('part_a_gen_139_8a'),
      s('balance_sheet'), s('manufacturing'), s('trading'), s('pnl'), s('part_a_oi'), s('quantitative_details'),
      s('house_property'), s('bp'), s('dpm_doa'), s('dep_dcg'), s('esr'),
      s('cg'), s('sch_112a'), s('sch_115ad'), s('vda'), s('os'), s('cyla_bfla'), s('cfl'), s('ud'),
      s('icds'), s('s10aa'), s('sch_80_series'), s('sch_80iac'), s('sch_80la'), s('sch_80p'), s('via'),
      s('amt_amtc'), s('tax'), s('si'), s('sch_if'), s('sch_db'), s('ei'), s('pti'), s('tpsa'),
      s('fsi'), s('tr_fa'), s('gst'), s('part_b_ti_tti'), s('part_b_ati'), s('it'), s('sch_115td'),
      s('tds'), s('fd'), s('verification'), s('summary'),
    ],
  },
  'ITR-6': {
    formId: 'ITR-6',
    ay: '2026-27',
    utilityVersion: 'V1.2',
    schemaVersion: 'V1.0',
    validationPdfPages: 75,
    isProvisionalSchema: false,
    rootObjectKey: 'ITR6',
    topLevelSectionCount: 66,
    sharedDefinitionCount: 295,
    shortTitle: 'ITR-6 · AY 2026-27',
    applicabilitySummary: 'Companies (Domestic 115BAA/Regular & Foreign) · Ind AS BS/P&L · MAT · SH-1/2 · AL-1/2',
    excludedHelperSheetsNote: '66 top-level sections & 295 shared definitions mapped; Ind AS conditional schedules toggle cleanly.',
    sheets: [
      s('home'), s('part_a_general'), s('general_2'), s('subsidiary_details'), s('part_a_gen_139_8a'), s('nature_of_business'),
      s('balance_sheet'), s('ind_as_bs'), s('manufacturing'), s('trading'), s('pnl'), s('ind_as_pnl'),
      s('part_a_oi'), s('quantitative_details'), s('part_a_ol'), s('tax'), s('house_property'), s('vda'),
      s('bp'), s('dpm_doa'), s('dep_dcg'), s('esr'), s('cg'), s('sch_112a'), s('sch_115ad'),
      s('os'), s('cyla_bfla'), s('cfl'), s('ud'), s('icds'), s('s10aa'),
      s('sch_80g'), s('sch_80gga'), s('sch_ra'), s('sch_80'), s('sch_80m'), s('sch_80ggb'), s('sch_80ggc'),
      s('sch_80iac'), s('sch_80la'), s('via'), s('si'), s('sch_if'), s('sch_db'), s('ei'), s('pti'),
      s('mat'), s('matc'), s('bbs'), s('tpsa'), s('sch_115td'), s('fsi'), s('tr_fa'),
      s('sh_1'), s('sh_2'), s('al_1'), s('al_2'), s('part_b_ti_tti'), s('part_b_ati'), s('it'), s('tds'),
      s('verification'), s('summary'),
    ],
  },
  'ITR-7': {
    formId: 'ITR-7',
    ay: '2026-27',
    utilityVersion: 'V1.3',
    schemaVersion: 'V0.1 (provisional)',
    validationPdfPages: 51,
    isProvisionalSchema: true,
    provisionalNote:
      'ITR-7 Warning: Official JSON schema is V0.1 (provisional) while Utility is V1.3. Screens operate in full utility layout, and JSON exports are labeled PROVISIONAL until CBDT releases the final V1.x schema.',
    rootObjectKey: 'ITR7',
    shortTitle: 'ITR-7 · AY 2026-27 (Schema V0.1 Provisional)',
    applicabilitySummary: 'Charitable Trusts u/s 11/12AB, Sec 10(23C) Institutions & Political Parties (Schedules I..EC)',
    excludedHelperSheetsNote: 'Helper lookup sheets become dropdown reference tables. JSON exports stamped Provisional.',
    sheets: [
      s('home'), s('pi'), s('audit'), s('part_a_gen_139_8a'),
      s('sch_i'), s('sch_d'), s('sch_ia'), s('sch_da'), s('sch_j'), s('balance_sheet'),
      s('sch_k'), s('sch_r'), s('sch_pp'), s('sch_et'), s('sch_ai'), s('sch_a'), s('sch_vc'),
      s('sch_er'), s('sch_ec'), s('ie_1_to_4'),
      s('hp'), s('cgold'), s('cg'), s('os'), s('vda'), s('oa'), s('bp'), s('cyla'), s('pti'), s('si'),
      s('sch_115td'), s('sch_115bbi'), s('fsi'), s('tr'), s('fa'), s('sh'),
      s('part_b_ti_tti'), s('part_b_ati'), s('it'), s('tcs'), s('tds'), s('verification'),
      s('summary'),
    ],
  },
  'ITR-U': {
    formId: 'ITR-U',
    ay: '2026-27',
    utilityVersion: 'V1.1',
    schemaVersion: 'V1.1',
    validationPdfPages: 18,
    isProvisionalSchema: false,
    rootObjectKey: 'ITRU',
    shortTitle: 'ITR-U (Updated Return u/s 139(8A)) · AY 2026-27',
    applicabilitySummary: 'Updated Return u/s 139(8A) within 48 months with Part A Gen 139(8A) & Part B-ATI Sec 140B Additional Tax',
    excludedHelperSheetsNote: 'Includes Part A 139(8A), all 5 heads, Chapter VI-A, TDS/TCS/IT Challans, and Part B-ATI (25% / 50% / 60% / 70% Sec 140B computation).',
    sheets: [
      s('home'), s('part_a_gen_139_8a'), s('part_a_general'), s('schedule_s'), s('house_property'),
      s('bp'), s('cg'), s('vda'), s('os'), s('cyla_bfla'), s('sch_80_series_via'),
      s('tds'), s('tcs'), s('it'), s('part_b_ati'), s('taxes_paid_verif'), s('verification'),
      s('summary'),
    ],
  },
};

export type ScheduleCsvTemplateId =
  | '112A'
  | '115AD'
  | 'AL-1'
  | 'AL-2'
  | 'SH-1'
  | 'SH-2'
  | 'IT'
  | 'TCS'
  | 'TDS1'
  | 'TDS2'
  | 'TDS3';

export interface ScheduleCsvTemplateSpec {
  id: ScheduleCsvTemplateId;
  title: string;
  requiredHeaders: string[];
  applicableForms: CanonicalItrFormId[];
  notes: string;
}

export const SCHEDULE_CSV_TEMPLATES: Record<ScheduleCsvTemplateId, ScheduleCsvTemplateSpec> = {
  '112A': {
    id: '112A',
    title: 'Schedule 112A — Sale of Equity Shares / Equity Oriented Units',
    requiredHeaders: [
      'ISIN Code',
      'Name of the Share/Unit',
      'No. of Shares/Units',
      'Sale-price per Share/Unit',
      'Cost of acquisition',
      'Fair Market Value per share/unit as on 31st January,2018',
      'Expenditure wholly and exclusively in connection with transfer',
    ],
    applicableForms: ['ITR-2', 'ITR-3', 'ITR-5', 'ITR-6'],
    notes: 'LTCG @ 12.5% above Rs. 1,25,000 exemption; validates ISIN format (12 chars) and numeric amounts.',
  },
  '115AD': {
    id: '115AD',
    title: 'Schedule 115AD(1)(b)(iii) proviso — FII Equity LTCG',
    requiredHeaders: [
      'ISIN Code',
      'Name of the Share/Unit',
      'No. of Shares/Units',
      'Sale-price per Share/Unit',
      'Cost of acquisition',
      'Fair Market Value per share/unit as on 31st January,2018',
      'Expenditure wholly and exclusively in connection with transfer',
    ],
    applicableForms: ['ITR-2', 'ITR-3', 'ITR-5', 'ITR-6'],
    notes: 'Matches official 115AD schedule CSV layout.',
  },
  'AL-1': {
    id: 'AL-1',
    title: 'Schedule AL-1 (Tables A to J) — Assets & Liabilities (ITR-6)',
    requiredHeaders: ['Table Code', 'Description', 'Location / Identifier', 'Cost / Gross Value', 'Liability / Amount'],
    applicableForms: ['ITR-6'],
    notes: 'Tables A–J (Immovable Property, Jewels, Bullion, Shares, Loans & Advances, Liabilities).',
  },
  'AL-2': {
    id: 'AL-2',
    title: 'Schedule AL-2 (Tables A to I) — Start-up Assets & Liabilities (ITR-6)',
    requiredHeaders: ['Table Code', 'Particulars', 'Identifier / PAN', 'Cost of Acquisition', 'Market Value / Liability'],
    applicableForms: ['ITR-6'],
    notes: 'Tables A–I for specified non-Ind-AS / Start-up disclosures.',
  },
  'SH-1': {
    id: 'SH-1',
    title: 'Schedule SH-1 (Tables 1 to 3) — Unlisted Company Shareholding',
    requiredHeaders: ['Table No', 'Name of Shareholder', 'PAN / Passport', 'Category', 'Number of Shares', 'Face Value', 'Amount Paid Up'],
    applicableForms: ['ITR-6'],
    notes: 'Shareholding pattern of unlisted company.',
  },
  'SH-2': {
    id: 'SH-2',
    title: 'Schedule SH-2 (Tables 1 to 3) — Eligible Start-up Shareholding',
    requiredHeaders: ['Table No', 'Name of Shareholder', 'PAN / Passport', 'Date of Allotment', 'Number of Shares', 'Share Premium'],
    applicableForms: ['ITR-6'],
    notes: 'Required for entities claiming Sec 80-IAC / DPIIT recognition.',
  },
  IT: {
    id: 'IT',
    title: 'Schedule IT — Advance Tax & Self-Assessment Tax Payments',
    requiredHeaders: ['BSR Code', 'Date of Deposit', 'Serial Number of Challan', 'Amount'],
    applicableForms: ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'ITR-U'],
    notes: 'Validates 7-digit BSR code, DD/MM/YYYY or YYYY-MM-DD deposit date, 5-digit challan serial, positive amount.',
  },
  TCS: {
    id: 'TCS',
    title: 'Schedule TCS — Tax Collected at Source (Form 27D)',
    requiredHeaders: ['TAN of Collector', 'Name of Collector', 'Gross Payment / Receipt', 'Tax Collected', 'TCS Claimed this Year'],
    applicableForms: ['ITR-1', 'ITR-4', 'ITR-7', 'ITR-U'],
    notes: 'Validates 10-char TAN format.',
  },
  TDS1: {
    id: 'TDS1',
    title: 'Schedule TDS1 — Tax Deducted at Source on Salary (Form 16)',
    requiredHeaders: ['TAN of Employer', 'Name of Employer', 'Income Chargeable under Salaries', 'Total Tax Deducted'],
    applicableForms: ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-U'],
    notes: 'Validates 10-char TAN format & non-negative amounts.',
  },
  TDS2: {
    id: 'TDS2',
    title: 'Schedule TDS2 — Other than Salary (Form 16A)',
    requiredHeaders: ['TAN of Deductor', 'Name of Deductor', 'Section', 'Gross Amount', 'Tax Deducted', 'TDS Claimed this Year'],
    applicableForms: ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'ITR-U'],
    notes: 'Validates 10-char TAN & claimed <= deducted.',
  },
  TDS3: {
    id: 'TDS3',
    title: 'Schedule TDS3 — Property / Rent / VDA TDS (26QB/26QC/26QD/26QE)',
    requiredHeaders: ['PAN of Tenant/Buyer', 'Name of Tenant/Buyer', 'Section', 'Gross Receipt', 'Tax Deducted', 'TDS Claimed this Year'],
    applicableForms: ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'ITR-U'],
    notes: 'Validates 10-char PAN & claimed <= deducted.',
  },
};

export const UTILITY_STATE_CODES: Array<{ code: string; name: string }> = [
  { code: '01', name: 'Andaman & Nicobar Islands' },
  { code: '02', name: 'Andhra Pradesh' },
  { code: '03', name: 'Arunachal Pradesh' },
  { code: '04', name: 'Assam' },
  { code: '05', name: 'Bihar' },
  { code: '06', name: 'Chandigarh' },
  { code: '07', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '09', name: 'Delhi' },
  { code: '10', name: 'Goa' },
  { code: '11', name: 'Gujarat' },
  { code: '12', name: 'Haryana' },
  { code: '13', name: 'Himachal Pradesh' },
  { code: '14', name: 'Jammu & Kashmir' },
  { code: '15', name: 'Karnataka' },
  { code: '16', name: 'Kerala' },
  { code: '18', name: 'Madhya Pradesh' },
  { code: '19', name: 'Maharashtra' },
  { code: '24', name: 'Odisha' },
  { code: '26', name: 'Punjab' },
  { code: '27', name: 'Rajasthan' },
  { code: '29', name: 'Tamil Nadu' },
  { code: '30', name: 'Tripura' },
  { code: '31', name: 'Uttar Pradesh' },
  { code: '32', name: 'West Bengal' },
  { code: '33', name: 'Chhattisgarh' },
  { code: '34', name: 'Uttarakhand' },
  { code: '35', name: 'Jharkhand' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Ladakh' },
];

export const UTILITY_COUNTRY_CODES: Array<{ code: string; name: string }> = [
  { code: '91', name: 'India' },
  { code: '1', name: 'United States' },
  { code: '44', name: 'United Kingdom' },
  { code: '971', name: 'United Arab Emirates' },
  { code: '65', name: 'Singapore' },
  { code: '61', name: 'Australia' },
  { code: '49', name: 'Germany' },
  { code: '1-CA', name: 'Canada' },
  { code: '81', name: 'Japan' },
];

export const UTILITY_NATURE_OF_BUSINESS_CODES: Array<{ code: string; desc: string }> = [
  { code: '01001', desc: 'Agro-based industries / Agriculture & allied manufacturing' },
  { code: '09001', desc: 'Wholesale Trade — General Merchandise & Industrial Goods' },
  { code: '09020', desc: 'Retail Trade — Electronics, Appliances & Consumer Goods' },
  { code: '14001', desc: 'Software Development, IT Consultancy & SaaS Exports' },
  { code: '16001', desc: 'Chartered Accountancy / Legal / Technical Consultancy (Sec 44AA/44ADA)' },
  { code: '16004', desc: 'Medical & Healthcare Services' },
  { code: '07001', desc: 'Transport & Logistics (Goods Carriage — Sec 44AE eligible)' },
  { code: '06001', desc: 'Real Estate & Construction Contracting' },
  { code: '13001', desc: 'Financial Services, NBFC & Investment Advisory' },
];
