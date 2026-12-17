/**
 * TaxMaster Pro — 9-Sheet Reference Workbook Catalog, Hydration & ExcelJS Live-Formula Exporter
 *
 * Strictly grounded in:
 * - Tax_Computation_FY2026-27_with_Methods.pdf (9 Reference Sheets + Formula Register)
 * - Dual-Act Mapping: Income-tax Act, 1961 <-> Income-tax Act, 2025
 * - Zero hardcoded client/sample values in any default/template structure
 */

import ExcelJS from 'exceljs';
import type { AppState, ItrPrefillSource } from '../types';
import {
  computeMasterTaxWorkbook,
  createDefaultMasterWorkbookInput,
  MasterTaxWorkbookResult,
  MasterWorkbookInput,
} from './masterTaxWorkbookEngine';

export interface ReferenceSheetMeta {
  id:
    | 'ref_dashboard'
    | 'ref_assessee'
    | 'ref_computation'
    | 'ref_adv_tax'
    | 'ref_tds_26as'
    | 'ref_ftc'
    | 'ref_foreign_assets'
    | 'ref_special_rates'
    | 'ref_methods';
  sheetNo: number;
  tabName: string;
  shortLabel: string;
  purpose: string;
}

export const REFERENCE_WORKBOOK_SHEETS: ReferenceSheetMeta[] = [
  {
    id: 'ref_dashboard',
    sheetNo: 1,
    tabName: 'Dashboard',
    shortLabel: '1. Dashboard',
    purpose: 'Executive regime comparison (New vs Old), Savings Verdict, 5-Head summary & compliance status.',
  },
  {
    id: 'ref_assessee',
    sheetNo: 2,
    tabName: 'Assessee Details',
    shortLabel: '2. Assessee Details',
    purpose: 'Sec A KYC & DOB age bracket, Sec B Sec 6 residency & B.NR1-10, Sec C Address, Sec D Primary Bank.',
  },
  {
    id: 'ref_computation',
    sheetNo: 3,
    tabName: 'Tax Computation',
    shortLabel: '3. Tax Computation',
    purpose: 'Side-by-side New vs Old regime computation, Set-Off SO.1-7, NR.A-G & 5-row DTAA schedule.',
  },
  {
    id: 'ref_adv_tax',
    sheetNo: 4,
    tabName: 'Advance Tax',
    shortLabel: '4. Advance Tax',
    purpose: 'Sec 208 >= ₹10,000 trigger, Senior exemption, Q1-Q4 (15%/45%/75%/100%) & Sec 234B/234C interest.',
  },
  {
    id: 'ref_tds_26as',
    sheetNo: 5,
    tabName: 'TDS Credit - 26AS',
    shortLabel: '5. TDS Credit - 26AS',
    purpose: 'T.1-9 26AS/AIS vs Books reconciliation & CK.1-8 Sec 393 (IT Act 2025) TDS code mapping.',
  },
  {
    id: 'ref_ftc',
    sheetNo: 6,
    tabName: 'Foreign Tax Credit',
    shortLabel: '6. Foreign Tax Credit',
    purpose: 'Form 67 country-wise FTC using MIN(Foreign Tax INR, Indian Tax Attributable) & RBI TT Rate.',
  },
  {
    id: 'ref_foreign_assets',
    sheetNo: 7,
    tabName: 'Foreign Assets & Income',
    shortLabel: '7. Foreign Assets',
    purpose: 'Schedule FSI & FA-1..9 asset disclosures (Tables A1-G) with BMA ₹10L penalty guard.',
  },
  {
    id: 'ref_special_rates',
    sheetNo: 8,
    tabName: 'Special Income Tax Rates',
    shortLabel: '8. Special Rates',
    purpose: 'Flat & special statutory rates (111A/75, 112A/67, 112/197, 115BBH/76, 115BBJ/77, 115BBE/109).',
  },
  {
    id: 'ref_methods',
    sheetNo: 9,
    tabName: 'Quick Reference & Methods',
    shortLabel: '9. Methods & Register',
    purpose: '1961 <-> 2025 Dual-Act mapping table, Children Edu/Hostel limits, Formula Register & Audit Corrections.',
  },
];

export interface DualActMappingRow {
  topic: string;
  act1961: string;
  act2025: string;
  statutoryLimitOrRule: string;
}

export const DUAL_ACT_SECTION_MAPPINGS: DualActMappingRow[] = [
  {
    topic: 'New Tax Regime (Default Slabs)',
    act1961: 'Sec 115BAC(1A)',
    act2025: 'Clause 202',
    statutoryLimitOrRule: '0-4L: 0%, 4-8L: 5%, 8-12L: 10%, 12-16L: 15%, 16-20L: 20%, 20-24L: 25%, >24L: 30%',
  },
  {
    topic: 'Resident Individual Rebate',
    act1961: 'Sec 87A',
    act2025: 'Clause 156',
    statutoryLimitOrRule: 'New/Default Regime: up to ₹60,000 if Normal Income <= ₹12,00,000 (+ Marginal Relief); Old: ₹12,500 <= ₹5,00,000',
  },
  {
    topic: 'Salary Standard Deduction & Allowances',
    act1961: 'Sec 16(ia) & Sec 10(14)',
    act2025: 'Clause 19(a) & Sch. II/III',
    statutoryLimitOrRule: 'Std Ded: ₹75,000 (New) / ₹50,000 (Old); Children Edu Allowance ₹3,000/mo/child; Hostel ₹9,000/mo/child',
  },
  {
    topic: 'Employer NPS Contribution',
    act1961: 'Sec 80CCD(2)',
    act2025: 'Clause 124(2)',
    statutoryLimitOrRule: 'Up to 14% of Basic + DA in New/Default Regime (10% Non-Govt in Old Regime)',
  },
  {
    topic: 'STCG Listed Equity / Equity MF (STT Paid)',
    act1961: 'Sec 111A',
    act2025: 'Clause 75 / Cl. 196',
    statutoryLimitOrRule: '20% flat rate (effective transfers on/after 23-Jul-2024)',
  },
  {
    topic: 'LTCG Listed Equity / Equity MF (STT Paid)',
    act1961: 'Sec 112A',
    act2025: 'Clause 67 / Cl. 198',
    statutoryLimitOrRule: '12.5% on LTCG exceeding ₹1,25,000 annual exemption (No 87A rebate on 112A)',
  },
  {
    topic: 'LTCG Other Capital Assets',
    act1961: 'Sec 112',
    act2025: 'Clause 197',
    statutoryLimitOrRule: '12.5% without indexation (resident property acquired < 23-Jul-2024 optional 20% with indexation)',
  },
  {
    topic: 'Virtual Digital Assets (Crypto / NFT)',
    act1961: 'Sec 115BBH',
    act2025: 'Clause 76 / Cl. 194',
    statutoryLimitOrRule: '30% flat; only cost of acquisition deductible; zero loss set-off/carry-forward',
  },
  {
    topic: 'Lottery, Puzzles & Online Gaming',
    act1961: 'Sec 115BB / 115BBJ',
    act2025: 'Clause 77 / Cl. 195',
    statutoryLimitOrRule: '30% flat on net winnings; no basic exemption or Ch. VI-A/VIII deduction',
  },
  {
    topic: 'Unexplained Cash Credits / Investments',
    act1961: 'Sec 115BBE',
    act2025: 'Clause 109 / Cl. 199',
    statutoryLimitOrRule: '60% tax + 25% surcharge + 4% cess (Effective 78%); zero expense/loss set-off',
  },
  {
    topic: 'TDS Withholding Codes (Salary/Int/Prof/VDA)',
    act1961: 'Sec 192 / 194A / 194C / 194J / 194S / 194BA',
    act2025: 'Clause 393[Salary / Int / Cont / Prof / VDA / Gaming]',
    statutoryLimitOrRule: 'Mapped to Form 26AS / Form 168 AIS Tax Credit Schedule (CK.1–CK.8)',
  },
  {
    topic: 'Residential Status & NR Surcharge Cap',
    act1961: 'Sec 6 & Finance Act Proviso',
    act2025: 'Clause 6 & Schedule I',
    statutoryLimitOrRule: 'CG (111A/112A/112) & Dividend surcharge strictly capped at 15% even if TI > ₹2 Cr',
  },
];

export interface FormulaRegisterItem {
  id: string;
  sheet: string;
  cellRef: string;
  particular: string;
  excelFormula: string;
  auditStatus: 'Verified' | 'Corrected';
  auditNote: string;
}

export const REFERENCE_FORMULA_REGISTER: FormulaRegisterItem[] = [
  {
    id: 'FR-01',
    sheet: 'Dashboard',
    cellRef: 'E11 / H11',
    particular: 'Regime Winner & Savings Verdict Banner',
    excelFormula: '=IF(C11<=D11,"NEW REGIME WINS — Saves ₹"&TEXT(D11-C11,"#,##0"),"OLD REGIME WINS — Saves ₹"&TEXT(C11-D11,"#,##0"))',
    auditStatus: 'Corrected',
    auditNote: 'Fixed cell-pointer alignment so E11/H11 bind directly to New vs Old Total Tax Liability cells without stale off-row refs.',
  },
  {
    id: 'FR-02',
    sheet: 'Assessee Details',
    cellRef: 'C9',
    particular: 'Dynamic Age & 30-Dec-1899 Guard',
    excelFormula: '=IF(OR(ISBLANK(C8),C8<=DATE(1900,1,2)),"",DATEDIF(C8,DATE(2026,4,1),"Y"))',
    auditStatus: 'Corrected',
    auditNote: 'Eliminates Excel zero-serial 30-Dec-1899 phantom age bug when DOB cell is blank.',
  },
  {
    id: 'FR-03',
    sheet: 'Tax Computation',
    cellRef: 'H135',
    particular: 'Total Chapter Deductions Eligible (Old vs New)',
    excelFormula: '=MIN(E120, SUM(E122:E134))',
    auditStatus: 'Corrected',
    auditNote: 'Explicitly caps Chapter VI-A / VIII deductions at Normal GTI (excluding 111A/112A/112/115BBH/115BBJ special income).',
  },
  {
    id: 'FR-04',
    sheet: 'Tax Computation',
    cellRef: 'G210',
    particular: 'NR Capital Gains & Dividend Surcharge 15% Cap',
    excelFormula: '=ROUND(NormalTax*SurchargePct + SpecialCGDivTax*MIN(SurchargePct,0.15), 0)',
    auditStatus: 'Corrected',
    auditNote: 'Enforces statutory 15% maximum surcharge ceiling on 111A/112A/112 CG & Dividend even when TI exceeds ₹2 Cr / ₹5 Cr.',
  },
  {
    id: 'FR-05',
    sheet: 'Tax Computation',
    cellRef: 'E208',
    particular: 'Sec 87A / Cl. 156 Marginal Relief Guard',
    excelFormula: '=IF(AND(Status<>"NR",NormalTI<=1200000), MIN(60000,NormalTax), MAX(0, NormalTax-(NormalTI-1200000)))',
    auditStatus: 'Corrected',
    auditNote: 'Restricts 87A rebate strictly to Resident Individuals on Normal Income; excludes NR and special-rate 111A/112A tax.',
  },
  {
    id: 'FR-06',
    sheet: 'Advance Tax',
    cellRef: 'D10..D13',
    particular: 'Quarterly Advance Tax Shortfall (15% / 45% / 75% / 100%)',
    excelFormula: '=IF(OR(NetAdvLiab<10000, SeniorNoPGBP="Yes"), 0, MAX(0, ROUND(NetAdvLiab*CumPct - CumPaid, 0)))',
    auditStatus: 'Verified',
    auditNote: 'Enforces ₹10,000 minimum liability threshold (Sec 208) and Resident Senior Citizen (no PGBP) exemption (Sec 207).',
  },
  {
    id: 'FR-07',
    sheet: 'TDS Credit - 26AS',
    cellRef: 'H10..H18',
    particular: '26AS vs Books Reconciliation Variance (T.1–T.9)',
    excelFormula: '=IF(ABS(F10-G10)<1,"Matched","Mismatch: ₹"&TEXT(F10-G10,"#,##0"))',
    auditStatus: 'Verified',
    auditNote: 'Ties Form 26AS / Form 168 AIS deducted credits directly against assessee books.',
  },
  {
    id: 'FR-08',
    sheet: 'Foreign Tax Credit',
    cellRef: 'H10..H19 / E104',
    particular: 'Admissible Foreign Tax Credit (Form 67)',
    excelFormula: '=MIN(F10*G10, I10)',
    auditStatus: 'Corrected',
    auditNote: 'Fixes FTC summary link E114 -> E104 total row; limits relief country-wise to lower of Foreign Tax in INR or Indian tax on same income.',
  },
];

export const TDS_SECTION_CK_TABLE: Array<{
  ckCode: string;
  nature: string;
  sec1961: string;
  sec2025: string;
  standardRate: string;
}> = [
  { ckCode: 'CK.1', nature: 'Salaries', sec1961: 'Sec 192', sec2025: 'Cl. 393[Salary]', standardRate: 'Average Slab Rate' },
  { ckCode: 'CK.2', nature: 'Interest other than Securities (Bank/FD)', sec1961: 'Sec 194A', sec2025: 'Cl. 393[Interest]', standardRate: '10% (> ₹50k / ₹1L Sr.)' },
  { ckCode: 'CK.3', nature: 'Dividends', sec1961: 'Sec 194', sec2025: 'Cl. 393[Dividend]', standardRate: '10% (> ₹10,000)' },
  { ckCode: 'CK.4', nature: 'Contractors & Sub-Contractors', sec1961: 'Sec 194C', sec2025: 'Cl. 393[Contract]', standardRate: '1% (Ind/HUF) / 2% (Others)' },
  { ckCode: 'CK.5', nature: 'Rent (Plant / Land & Building)', sec1961: 'Sec 194I', sec2025: 'Cl. 393[Rent]', standardRate: '2% (P&M) / 10% (L&B > ₹50k/mo)' },
  { ckCode: 'CK.6', nature: 'Professional & Technical Fees', sec1961: 'Sec 194J', sec2025: 'Cl. 393[Prof/Tech]', standardRate: '2% (Tech) / 10% (Prof)' },
  { ckCode: 'CK.7', nature: 'Virtual Digital Assets (Crypto/NFT)', sec1961: 'Sec 194S', sec2025: 'Cl. 393[VDA]', standardRate: '1%' },
  { ckCode: 'CK.8', nature: 'Online Gaming / Winnings & NR Payments', sec1961: 'Sec 194B/BA/195', sec2025: 'Cl. 393[Gaming/NR]', standardRate: '30% / Treaty Rate' },
];

export const SPECIAL_INCOME_RATES_TABLE: Array<{
  sl: number;
  incomeCategory: string;
  sec1961: string;
  sec2025: string;
  ratePct: string;
  keyConditions: string;
}> = [
  {
    sl: 1,
    incomeCategory: 'STCG on Listed Equity / Equity Oriented MF (STT Paid)',
    sec1961: 'Sec 111A',
    sec2025: 'Cl. 75 / Cl. 196',
    ratePct: '20%',
    keyConditions: 'Transfers on or after 23-Jul-2024; 15% surcharge cap applies; no Ch. VI-A deduction.',
  },
  {
    sl: 2,
    incomeCategory: 'LTCG on Listed Equity / Equity MF (STT Paid > ₹1.25L)',
    sec1961: 'Sec 112A',
    sec2025: 'Cl. 67 / Cl. 198',
    ratePct: '12.5%',
    keyConditions: 'Annual ₹1,25,000 exemption; no indexation; Sec 87A rebate NOT available against 112A tax.',
  },
  {
    sl: 3,
    incomeCategory: 'LTCG on Other Assets (Real Estate / Unlisted / Gold)',
    sec1961: 'Sec 112',
    sec2025: 'Cl. 197',
    ratePct: '12.5% (or 20%*)',
    keyConditions: '12.5% without indexation; *20% with indexation option for Resident Ind/HUF property acquired < 23-Jul-2024.',
  },
  {
    sl: 4,
    incomeCategory: 'Virtual Digital Assets (Crypto, Tokens, NFTs)',
    sec1961: 'Sec 115BBH',
    sec2025: 'Cl. 76 / Cl. 194',
    ratePct: '30%',
    keyConditions: 'Only Cost of Acquisition deductible; no loss set-off against any income or carry-forward.',
  },
  {
    sl: 5,
    incomeCategory: 'Lotteries, Horse Races, Crossword & Online Gaming',
    sec1961: 'Sec 115BB / 115BBJ',
    sec2025: 'Cl. 77 / Cl. 195',
    ratePct: '30%',
    keyConditions: 'Flat 30% on net winnings; no basic exemption threshold; no 87A or Chapter deductions.',
  },
  {
    sl: 6,
    incomeCategory: 'Unexplained Cash Credits / Money / Investments',
    sec1961: 'Sec 115BBE',
    sec2025: 'Cl. 109 / Cl. 199',
    ratePct: '60% (+25% Sur + 4% Cess = 78%)',
    keyConditions: 'Mandatory surcharge 25% of tax; zero expense deduction or loss set-off.',
  },
  {
    sl: 7,
    incomeCategory: 'Non-Resident Royalty / FTS / Dividend / Interest (Foreign Currency)',
    sec1961: 'Sec 115A / 115E',
    sec2025: 'Cl. 207 / DTAA',
    ratePct: '20% / 10% (or DTAA)',
    keyConditions: 'Lower of Income-tax Act special rate or DTAA treaty rate with valid TRC + Form 10F.',
  },
];

/* ========================= HYDRATE WORKBOOK FROM DOC INTEL, 26AS, CHALLANS & CANONICAL ITR ========================= */

export interface DocIntelHydrationSummary {
  input: MasterWorkbookInput;
  syncedSources: string[];
  sourceFieldTags: Record<string, ItrPrefillSource>;
  hydratedRecordsCount: number;
}

const normCode = (s?: string) => String(s || '').trim().toUpperCase();
const normPan = (s?: string) => String(s || '').trim().toUpperCase();

function mapSectionTo2025Code(sec: string): string {
  const s = (sec || '').toUpperCase();
  if (s.includes('192')) return 'Cl. 393[Salary] (192)';
  if (s.includes('194A')) return 'Cl. 393[Interest] (194A)';
  if (s.includes('194C')) return 'Cl. 393[Contract] (194C)';
  if (s.includes('194I')) return 'Cl. 393[Rent] (194I)';
  if (s.includes('194J')) return 'Cl. 393[Prof/Tech] (194J)';
  if (s.includes('194S')) return 'Cl. 393[VDA] (194S)';
  if (s.includes('194BA') || s.includes('194B')) return 'Cl. 393[Gaming] (194B/BA)';
  if (s.includes('194')) return 'Cl. 393[Dividend/Other] (194)';
  if (s.includes('206C')) return 'Cl. 394[TCS] (206C)';
  return sec || 'Cl. 393[TDS]';
}

export function hydrateMasterWorkbookFromDocIntel(
  state: AppState,
  clientCode: string,
  fy: string
): DocIntelHydrationSummary {
  const cCode = normCode(clientCode);
  const client = (state.clients || []).find((c) => normCode(c.code) === cCode) || null;
  const cPan = normPan(client?.pan);
  const savedComp =
    (state.taxComputations || []).find(
      (tc) => (cCode && normCode(tc.code) === cCode) && tc.fy === fy
    ) || null;

  const tdsFromRecords = (state.records || [])
    .filter((r) => (!cCode || normCode(r.code) === cCode) && r.fy === fy)
    .reduce((acc, r) => acc + (parseFloat(String(r.x?.amt || '0')) || 0), 0);

  const base = createDefaultMasterWorkbookInput({
    client,
    comp: savedComp,
    fy,
    ty: state.ui.ty,
    yearMode: state.ui.yearMode || 'fy',
    preparedBy: state.appUsers?.[0]?.name || '',
    reviewedBy: state.signer?.name || '',
    tdsFromCredits: tdsFromRecords > 0 ? Math.round(tdsFromRecords) : undefined,
  });

  const tags: Record<string, ItrPrefillSource> = {};
  const syncedSources: string[] = [];
  let hydratedRecordsCount = 0;

  // Match all Document Intelligence records for this client / PAN & FY
  const matchingDocs = (state.documentIntelligenceRecords || []).filter((rec) => {
    const recCode = normCode(rec.clientCode);
    const recPan = normPan(rec.pan || '');
    const matchesClient =
      (cCode && recCode === cCode) || (cPan && recPan === cPan);
    if (!matchesClient) return false;
    if (rec.fy && fy && rec.fy !== fy) return false;
    return true;
  });

  const tdsEntriesMap = new Map<
    string,
    NonNullable<MasterWorkbookInput['tds26asEntries']>[number]
  >();
  const ftcEntries: NonNullable<MasterWorkbookInput['ftcEntries']> = [];
  const faEntries: NonNullable<MasterWorkbookInput['foreignAssetEntries']> = [];
  const cgAssets: NonNullable<MasterWorkbookInput['cgAssets']> = [];
  let advanceTaxTotal = 0;
  let selfAssessmentTotal = 0;
  let tdsDocTotal = 0;
  let tcsDocTotal = 0;
  let q1 = 0;
  let q2 = 0;
  let q3 = 0;
  let q4 = 0;

  for (const doc of matchingDocs) {
    hydratedRecordsCount++;
    const docCat = doc.documentCategory || 'Other';
    const tag: ItrPrefillSource =
      docCat === 'Form26AS'
        ? 'form_26as'
        : docCat === 'AIS' || docCat === 'TIS' || docCat === 'Form168'
        ? 'ais'
        : docCat === 'PrefilledITR' || docCat === 'FiledITR'
        ? 'portal_prefill'
        : docCat === 'Audit3CD'
        ? 'books'
        : 'manual';

    if (!syncedSources.includes(docCat)) {
      syncedSources.push(docCat);
    }

    const docAssessee = doc.extractedTaxpayerName || (doc.clientName && doc.clientName !== 'Unlinked Taxpayer' ? doc.clientName : '');
    if (docAssessee && !base.assesseeName) {
      base.assesseeName = docAssessee;
      tags['assesseeName'] = tag;
    }
    if (doc.pan && !base.pan) {
      base.pan = doc.pan;
      tags['pan'] = tag;
    }

    // Personal Info / Profile (`clientContact` & `panCardExtract`)
    const contact = doc.clientContact;
    if (contact || doc.panCardExtract) {
      base.referenceProfile = {
        ...base.referenceProfile,
        fatherName: doc.panCardExtract?.fatherName || base.referenceProfile?.fatherName,
        dateOfBirth: contact?.dobOrIncorp || doc.panCardExtract?.dateOfBirthOrIncorp || base.referenceProfile?.dateOfBirth,
        aadhaarNo: contact?.aadhaarMasked || base.referenceProfile?.aadhaarNo,
        mobile: contact?.mobile || contact?.phone || base.referenceProfile?.mobile,
        email: contact?.email || base.referenceProfile?.email,
        addressLine: contact?.address || base.referenceProfile?.addressLine,
      };
      if (doc.panCardExtract?.fatherName) tags['referenceProfile.fatherName'] = tag;
      if (contact?.dobOrIncorp || doc.panCardExtract?.dateOfBirthOrIncorp) tags['referenceProfile.dateOfBirth'] = tag;
    }

    // Bank Extract
    if (doc.bankExtract) {
      base.referenceProfile = {
        ...base.referenceProfile,
        bankName: doc.bankExtract.bankName || base.referenceProfile?.bankName,
        bankAccountNo: doc.bankExtract.accountNumberMasked || base.referenceProfile?.bankAccountNo,
        ifscCode: doc.bankExtract.ifscCode || base.referenceProfile?.ifscCode,
      };
      if ((doc.bankExtract.interestEarnedDetected || 0) > 0) {
        base.otherSources.savingsInterest = Math.max(
          base.otherSources.savingsInterest,
          Math.round(doc.bankExtract.interestEarnedDetected || 0)
        );
        tags['otherSources.savingsInterest'] = tag;
      }
      if ((doc.bankExtract.dividendDetected || 0) > 0) {
        base.otherSources.dividendIncome = Math.max(
          base.otherSources.dividendIncome,
          Math.round(doc.bankExtract.dividendDetected || 0)
        );
        tags['otherSources.dividendIncome'] = tag;
      }
    }

    // ITR Extract (Full Prefill / Return)
    const itr = doc.itrExtract;
    if (itr) {
      if ((itr.salaryIncome || 0) > 0) {
        base.salary.basicDaBonus = Math.max(base.salary.basicDaBonus, Math.round(itr.salaryIncome || 0));
        tags['salary.basicDaBonus'] = tag;
      }
      if ((itr.housePropertyIncome || 0) !== 0) {
        const hpVal = itr.housePropertyIncome || 0;
        if (hpVal > 0) {
          base.houseProperty.propertyCategory = 'Let Out';
          base.houseProperty.actualRentReceived = Math.max(
            base.houseProperty.actualRentReceived,
            Math.round(hpVal)
          );
          tags['houseProperty.actualRentReceived'] = tag;
        } else {
          base.houseProperty.interestBorrowedCapital = Math.max(
            base.houseProperty.interestBorrowedCapital,
            Math.round(Math.abs(hpVal))
          );
          tags['houseProperty.interestBorrowedCapital'] = tag;
        }
      }
      if ((itr.businessIncome || 0) > 0) {
        base.business.booksProfitBeforeTax = Math.max(
          base.business.booksProfitBeforeTax,
          Math.round(itr.businessIncome || 0)
        );
        tags['business.booksProfitBeforeTax'] = tag;
      }
      if ((itr.capitalGains || 0) > 0) {
        base.capitalGains.ltcgOtherFullValue = Math.max(
          base.capitalGains.ltcgOtherFullValue,
          Math.round(itr.capitalGains || 0)
        );
        tags['capitalGains.ltcgOtherFullValue'] = tag;
      }
      if ((itr.otherSourcesIncome || 0) > 0) {
        base.otherSources.fdBondsInterest = Math.max(
          base.otherSources.fdBondsInterest,
          Math.round(itr.otherSourcesIncome || 0)
        );
        tags['otherSources.fdBondsInterest'] = tag;
      }
      if ((itr.deductionsVia || 0) > 0 && base.deductions.sec80C === 0) {
        base.deductions.sec80C = Math.min(150000, Math.round(itr.deductionsVia || 0));
        tags['deductions.sec80C'] = tag;
      }
      if (itr.deductionsBreakdown) {
        if (itr.deductionsBreakdown.sec80C) base.deductions.sec80C = Math.max(base.deductions.sec80C, Math.round(itr.deductionsBreakdown.sec80C));
        if (itr.deductionsBreakdown.sec80D) base.deductions.sec80D = Math.max(base.deductions.sec80D, Math.round(itr.deductionsBreakdown.sec80D));
        if (itr.deductionsBreakdown.sec80CCD) base.deductions.sec80CCD1B = Math.max(base.deductions.sec80CCD1B, Math.round(itr.deductionsBreakdown.sec80CCD));
        if (itr.deductionsBreakdown.sec80G) base.deductions.sec80G = Math.max(base.deductions.sec80G, Math.round(itr.deductionsBreakdown.sec80G));
        if (itr.deductionsBreakdown.other) base.deductions.sec80P_Other = Math.max(base.deductions.sec80P_Other, Math.round(itr.deductionsBreakdown.other));
      }
      if (itr.bankAccounts?.length) {
        const primary = itr.bankAccounts[0];
        base.referenceProfile = {
          ...base.referenceProfile,
          bankName: primary.bankName || base.referenceProfile?.bankName,
          bankAccountNo: primary.accountNo || base.referenceProfile?.bankAccountNo,
          ifscCode: primary.ifsc || base.referenceProfile?.ifscCode,
        };
      }
      for (const row of itr.tdsSchedule || []) {
        const key = `${normCode(row.tan)}|${normCode(row.section)}|${Math.round(row.grossAmount || 0)}`;
        if (!tdsEntriesMap.has(key) && (row.tdsAmount || 0) > 0) {
          tdsEntriesMap.set(key, {
            id: `t26-${tdsEntriesMap.size + 1}`,
            deductorName: row.deductorName || 'Deductor',
            tan: row.tan || '',
            section2025: mapSectionTo2025Code(row.section || '194'),
            amountPaidCredited: Math.round(row.grossAmount || 0),
            tdsPer26AS: Math.round(row.tdsAmount || 0),
            tdsPerBooks: Math.round(row.tdsAmount || 0),
            remarks: docCat,
          });
        }
      }
    }

    // Extracted Financials Summary
    const fin = doc.extractedFinancials;
    if (fin) {
      if ((fin.salaryIncome || 0) > 0) {
        base.salary.basicDaBonus = Math.max(base.salary.basicDaBonus, Math.round(fin.salaryIncome || 0));
        tags['salary.basicDaBonus'] = tag;
      }
      if ((fin.businessIncome || 0) > 0) {
        base.business.booksProfitBeforeTax = Math.max(
          base.business.booksProfitBeforeTax,
          Math.round(fin.businessIncome || 0)
        );
        tags['business.booksProfitBeforeTax'] = tag;
      }
      if ((fin.interestIncome || 0) > 0) {
        base.otherSources.fdBondsInterest = Math.max(
          base.otherSources.fdBondsInterest,
          Math.round(fin.interestIncome || 0)
        );
        tags['otherSources.fdBondsInterest'] = tag;
      }
      if ((fin.dividendIncome || 0) > 0) {
        base.otherSources.dividendIncome = Math.max(
          base.otherSources.dividendIncome,
          Math.round(fin.dividendIncome || 0)
        );
        tags['otherSources.dividendIncome'] = tag;
      }
      if ((fin.chapterViaDeductions || 0) > 0 && base.deductions.sec80C === 0) {
        base.deductions.sec80C = Math.min(150000, Math.round(fin.chapterViaDeductions || 0));
        tags['deductions.sec80C'] = tag;
      }
      if ((fin.tdsAmount || 0) > 0) {
        tdsDocTotal = Math.max(tdsDocTotal, Math.round(fin.tdsAmount || 0));
        tags['creditsAndInterest.tdsDeducted'] = tag;
      }
      if ((fin.tcsAmount || 0) > 0) {
        tcsDocTotal = Math.max(tcsDocTotal, Math.round(fin.tcsAmount || 0));
        tags['creditsAndInterest.tcsCollected'] = tag;
      }
      if ((fin.advanceSelfTax || 0) > 0) {
        advanceTaxTotal = Math.max(advanceTaxTotal, Math.round(fin.advanceSelfTax || 0));
      }
    }

    // Form 16 Detailed Salary + Employer TDS Credit
    const f16 = doc.form16Extract;
    if (f16) {
      if ((f16.grossSalarySec17_1 || 0) > 0) {
        base.salary.basicDaBonus = Math.max(base.salary.basicDaBonus, Math.round(f16.grossSalarySec17_1 || 0));
        tags['salary.basicDaBonus'] = 'manual';
      }
      if ((f16.perquisitesSec17_2 || 0) > 0) {
        base.salary.perquisites = Math.max(base.salary.perquisites, Math.round(f16.perquisitesSec17_2 || 0));
        tags['salary.perquisites'] = 'manual';
      }
      if ((f16.profitsInLieuSec17_3 || 0) > 0) {
        base.salary.retirementBenefits = Math.max(
          base.salary.retirementBenefits,
          Math.round(f16.profitsInLieuSec17_3 || 0)
        );
        tags['salary.retirementBenefits'] = 'manual';
      }
      if ((f16.exemptAllowancesSec10 || 0) > 0) {
        base.salary.exemptAllowances = Math.max(
          base.salary.exemptAllowances,
          Math.round(f16.exemptAllowancesSec10 || 0)
        );
      }
      if ((f16.professionalTax16iii || 0) > 0) {
        base.salary.professionalTax = Math.max(
          base.salary.professionalTax,
          Math.round(f16.professionalTax16iii || 0)
        );
      }
      const f16Tds = Math.round(f16.totalTdsDeposited ?? f16.totalTaxDeducted ?? 0);
      if (f16Tds > 0) {
        const empTan = normCode(f16.employerTan || doc.tan || '');
        const key = `${empTan || 'FORM16'}|192|${Math.round(f16.grossSalarySec17_1 || fin?.salaryIncome || 0)}`;
        if (!tdsEntriesMap.has(key)) {
          tdsEntriesMap.set(key, {
            id: `t26-${tdsEntriesMap.size + 1}`,
            deductorName: f16.employerName || 'Employer (Form 16)',
            tan: f16.employerTan || doc.tan || '',
            section2025: mapSectionTo2025Code('192'),
            amountPaidCredited: Math.round(f16.grossSalarySec17_1 || fin?.salaryIncome || 0),
            tdsPer26AS: f16Tds,
            tdsPerBooks: f16Tds,
            remarks: docCat,
          });
        }
        tdsDocTotal = Math.max(tdsDocTotal, f16Tds);
      }
    }

    // Form 16A Non-Salary TDS Certificate
    const f16a = doc.form16AExtract;
    if (f16a) {
      const f16aTds = Math.round(f16a.totalTdsDeposited ?? f16a.totalTdsDeducted ?? 0);
      if (f16aTds > 0) {
        const key = `${normCode(f16a.deductorTan || '')}|${normCode(f16a.sectionCode || '194')}|${Math.round(f16a.totalAmountPaidCredited || 0)}`;
        if (!tdsEntriesMap.has(key)) {
          tdsEntriesMap.set(key, {
            id: `t26-${tdsEntriesMap.size + 1}`,
            deductorName: f16a.deductorName || 'Deductor (Form 16A)',
            tan: f16a.deductorTan || '',
            section2025: mapSectionTo2025Code(f16a.sectionCode || '194'),
            amountPaidCredited: Math.round(f16a.totalAmountPaidCredited || 0),
            tdsPer26AS: f16aTds,
            tdsPerBooks: f16aTds,
            remarks: f16a.natureOfPayment || docCat,
          });
        }
        tdsDocTotal += f16aTds;
      }
    }

    // Supporting Extract (Capital Gains, Challan 280, FTC, Interest, Donations, Housing Loan 24b)
    const sup = doc.supportingExtract;
    if (sup) {
      if (docCat === 'CapitalGainsStatement' || sup.stcgAmount !== undefined || sup.ltcgAmount !== undefined) {
        const isEquityOrMf =
          sup.subType === 'ShareTradingPnL' ||
          sup.subType === 'MutualFundStatement' ||
          sup.subType === 'DematStatement';
        if (sup.stcgAmount) {
          if (isEquityOrMf) {
            base.capitalGains.stcg111AFullValue = Math.max(base.capitalGains.stcg111AFullValue, Math.round(sup.stcgAmount));
            tags['capitalGains.stcg111AFullValue'] = tag;
          } else {
            base.capitalGains.stcgOtherTaxable = Math.max(base.capitalGains.stcgOtherTaxable, Math.round(sup.stcgAmount));
            tags['capitalGains.stcgOtherTaxable'] = tag;
          }
        }
        if (sup.ltcgAmount) {
          if (isEquityOrMf) {
            base.capitalGains.ltcg112AFullValue = Math.max(base.capitalGains.ltcg112AFullValue, Math.round(sup.ltcgAmount));
            tags['capitalGains.ltcg112AFullValue'] = tag;
          } else {
            base.capitalGains.ltcgOtherFullValue = Math.max(base.capitalGains.ltcgOtherFullValue, Math.round(sup.ltcgAmount));
            tags['capitalGains.ltcgOtherFullValue'] = tag;
          }
        }
        if ((sup.grossAmount || 0) > 0 && cgAssets.length < 15) {
          cgAssets.push({
            id: `cg-di-${doc.docId}`,
            assetDescription: doc.originalFileName || 'Capital Gains Statement',
            assetCategory: isEquityOrMf ? 'Listed Equity / Eq. MF' : 'Gold / Debt / Other',
            acquisitionDate: '',
            transferDate: '',
            holdingPeriodMonths: sup.ltcgAmount ? 18 : 6,
            fullValueConsideration: Math.round(sup.grossAmount || 0),
            transferExpenses: 0,
            costOfAcquisition: 0,
            improvementCost: 0,
            fmvJan2018Grandfathered: 0,
            useIndexation: false,
            indexedCostOverride: 0,
            exemptionSection: 'None',
            exemptionAmount: 0,
          });
        }
      }
      if ((sup.housingLoanInterest24b || 0) > 0) {
        base.houseProperty.interestBorrowedCapital = Math.max(
          base.houseProperty.interestBorrowedCapital,
          Math.round(sup.housingLoanInterest24b || 0)
        );
        tags['houseProperty.interestBorrowedCapital'] = tag;
      }
      if (sup.subType === 'AdvanceTaxChallan' && (sup.taxDeductedOrPaid || sup.grossAmount)) {
        const amt = Math.round(sup.taxDeductedOrPaid || sup.grossAmount || 0);
        advanceTaxTotal += amt;
        const m = Number((sup.challanDate || '').split('-')[1] || 0);
        if (m >= 4 && m <= 6) q1 += amt;
        else if (m >= 7 && m <= 9) q2 += amt;
        else if (m >= 10 && m <= 12) q3 += amt;
        else q4 += amt;
      } else if (sup.subType === 'SelfAssessmentChallan' && (sup.taxDeductedOrPaid || sup.grossAmount)) {
        selfAssessmentTotal += Math.round(sup.taxDeductedOrPaid || sup.grossAmount || 0);
      }
      if (docCat === 'ForeignIncomeFTC' && ((sup.grossAmount || 0) > 0 || (sup.foreignTaxPaid || 0) > 0)) {
        ftcEntries.push({
          id: `ftc-${ftcEntries.length + 1}`,
          countryName: sup.foreignCountry || 'Foreign Jurisdiction',
          incomeHead: 'Salary / Investment / Dividend',
          foreignIncomeInr: Math.round(sup.grossAmount || 0),
          foreignTaxForeignCurrency: 0,
          rbiTtBuyRate: 1,
          foreignTaxInr: Math.round(sup.foreignTaxPaid || 0),
          indianTaxOnSuchIncome: Math.round((sup.grossAmount || 0) * 0.3),
        });
        base.otherSources.foreignSourcedIncome += Math.round(sup.grossAmount || 0);
      }
    }

    // Form 26AS / Form 168 Deductor Rows
    const push26AsOr168Rows = (rows: NonNullable<typeof doc.form26AsExtract>['partARows'], sourceLabel: string) => {
      for (const row of rows || []) {
        const gross = Math.round(row.amountPaidCredited || 0);
        const tdsDep = Math.round(row.tdsDeposited ?? row.taxDeducted ?? 0);
        const tdsDed = Math.round(row.taxDeducted ?? tdsDep);
        const key = `${normCode(row.deductorTan)}|${normCode(row.sectionCode)}|${gross}`;
        if (!tdsEntriesMap.has(key) && (tdsDep > 0 || tdsDed > 0)) {
          tdsEntriesMap.set(key, {
            id: `t26-${tdsEntriesMap.size + 1}`,
            deductorName: row.deductorName || 'Deductor',
            tan: row.deductorTan || '',
            section2025: mapSectionTo2025Code(row.sectionCode || '194'),
            amountPaidCredited: gross,
            tdsPer26AS: tdsDed,
            tdsPerBooks: tdsDep,
            remarks: sourceLabel,
          });
        }
        tdsDocTotal += tdsDep;
      }
    };
    if (doc.form26AsExtract) {
      push26AsOr168Rows(doc.form26AsExtract.partARows, 'Form 26AS');
      for (const ch of doc.form26AsExtract.partCChallanRows || []) {
        const amt = Math.round(ch.amountDeposited || 0);
        if (ch.minorHead === '100') advanceTaxTotal += amt;
        else if (ch.minorHead === '300') selfAssessmentTotal += amt;
      }
    }
    if (doc.form168Extract) {
      push26AsOr168Rows(doc.form168Extract.tdsRows, 'Form 168');
      for (const ch of doc.form168Extract.taxesPaidRows || []) {
        const amt = Math.round(ch.amountDeposited || 0);
        if (ch.minorHead === '100') advanceTaxTotal += amt;
        else if (ch.minorHead === '300') selfAssessmentTotal += amt;
      }
    }

    // AIS Rows (Dividends, Interest, VDA, Gaming, Foreign)
    for (const ais of doc.aisExtract?.lines || []) {
      const cat = `${ais.informationCode || ''} ${ais.category || ''} ${ais.description || ''}`.toUpperCase();
      const val = Math.round(ais.processedAmount ?? ais.modifiedAmount ?? ais.reportedAmount ?? 0);
      if (cat.includes('SFT-001') || cat.includes('DIVIDEND')) {
        base.otherSources.dividendIncome = Math.max(base.otherSources.dividendIncome, val);
        tags['otherSources.dividendIncome'] = 'ais';
      } else if (cat.includes('SFT-016') || cat.includes('SAVINGS')) {
        base.otherSources.savingsInterest = Math.max(base.otherSources.savingsInterest, val);
        tags['otherSources.savingsInterest'] = 'ais';
      } else if (cat.includes('INTEREST')) {
        base.otherSources.fdBondsInterest = Math.max(base.otherSources.fdBondsInterest, val);
        tags['otherSources.fdBondsInterest'] = 'ais';
      } else if (cat.includes('VDA') || cat.includes('CRYPTO')) {
        base.otherSources.vdaCrypto = Math.max(base.otherSources.vdaCrypto, val);
        tags['otherSources.vdaCrypto'] = 'ais';
      } else if (cat.includes('WINNING') || cat.includes('GAMING')) {
        base.otherSources.winningsAndGaming = Math.max(base.otherSources.winningsAndGaming, val);
        tags['otherSources.winningsAndGaming'] = 'ais';
      }
    }

    // Evidence flags
    if (docCat === 'Form16' || docCat === 'SalarySlip') base.evidenceChecked.form16 = true;
    if (docCat === 'AIS' || docCat === 'TIS' || docCat === 'Form168') base.evidenceChecked.ais_tis = true;
    if (docCat === 'Form26AS') base.evidenceChecked.form26as = true;
    if (docCat === 'CapitalGainsStatement') base.evidenceChecked.cg_stmt = true;
    if (docCat === 'Audit3CD') base.evidenceChecked.books = true;
    if (docCat === 'ForeignIncomeFTC') base.evidenceChecked.foreign = true;
    if (docCat === 'BankStatement') base.evidenceChecked.bank_int = true;
  }

  // Also pull state.itChallans280 for this client & FY
  const loggedChallans = (state.itChallans280 || []).filter(
    (c) => (!cCode || normCode(c.code) === cCode) && c.fy === fy
  );
  if (loggedChallans.length > 0) {
    syncedSources.push('Challan 280 Register');
    for (const ch of loggedChallans) {
      const amt = Math.round(ch.totalAmount || 0);
      if (ch.paymentType.startsWith('Advance Tax')) {
        advanceTaxTotal += amt;
        if (ch.paymentType.includes('Q1')) q1 += amt;
        else if (ch.paymentType.includes('Q2')) q2 += amt;
        else if (ch.paymentType.includes('Q3')) q3 += amt;
        else q4 += amt;
      } else if (ch.paymentType.includes('Self-Assessment')) {
        selfAssessmentTotal += amt;
      }
    }
  }

  // Pull state.lossCarryForwards for this client
  const bfLosses = (state.lossCarryForwards || []).filter(
    (l) => !cCode || normCode(l.code) === cCode
  );
  if (bfLosses.length > 0) {
    syncedSources.push('Loss C/F Register');
    for (const l of bfLosses) {
      const avail = Math.round(l.carriedForwardAmount || 0);
      if (l.lossHead === 'House Property') base.lossSetOff.bfHpLoss71B = (base.lossSetOff.bfHpLoss71B || 0) + avail;
      else if (l.lossHead === 'Non-Speculative Business')
        base.lossSetOff.bfNonSpecBusLoss72 = (base.lossSetOff.bfNonSpecBusLoss72 || 0) + avail;
      else if (l.lossHead === 'Speculative Business')
        base.lossSetOff.bfSpecBusLoss73 = (base.lossSetOff.bfSpecBusLoss73 || 0) + avail;
      else if (l.lossHead === 'STCL') base.lossSetOff.bfStcl74 = (base.lossSetOff.bfStcl74 || 0) + avail;
      else if (l.lossHead === 'LTCL') base.lossSetOff.bfLtcl74 = (base.lossSetOff.bfLtcl74 || 0) + avail;
    }
  }

  if (tdsEntriesMap.size > 0) {
    base.tds26asEntries = Array.from(tdsEntriesMap.values());
  }
  if (tdsDocTotal > 0) {
    base.creditsAndInterest.tdsDeducted = Math.max(base.creditsAndInterest.tdsDeducted, tdsDocTotal);
  }
  if (tcsDocTotal > 0) {
    base.creditsAndInterest.tcsCollected = Math.max(base.creditsAndInterest.tcsCollected, tcsDocTotal);
  }
  if (advanceTaxTotal > 0) {
    base.creditsAndInterest.advanceTaxPaid = Math.max(
      base.creditsAndInterest.advanceTaxPaid,
      advanceTaxTotal
    );
    base.advanceTaxQuarters = {
      q1Paid: q1,
      q2Paid: q2,
      q3Paid: q3,
      q4Paid: q4,
      seniorResidentNoBusiness:
        base.ageCategory !== 'Below 60' &&
        base.residentialStatus !== 'NR' &&
        base.business.booksProfitBeforeTax <= 0 &&
        base.business.grossReceiptsTurnover <= 0,
    };
    tags['creditsAndInterest.advanceTaxPaid'] = 'imported_schedule';
  }
  if (selfAssessmentTotal > 0) {
    base.creditsAndInterest.selfAssessmentTaxPaid = Math.max(
      base.creditsAndInterest.selfAssessmentTaxPaid,
      selfAssessmentTotal
    );
  }
  if (ftcEntries.length > 0) {
    base.ftcEntries = ftcEntries;
    const ftcTotal = ftcEntries.reduce(
      (s, e) => s + Math.min(e.foreignTaxInr, e.indianTaxOnSuchIncome || e.foreignTaxInr),
      0
    );
    base.creditsAndInterest.foreignTaxCreditForm67 = Math.max(
      base.creditsAndInterest.foreignTaxCreditForm67,
      ftcTotal
    );
  }
  if (faEntries.length > 0) {
    base.foreignAssetEntries = faEntries;
  }
  if (cgAssets.length > 0 && (base.cgAssets?.length || 0) === 0) {
    base.cgAssets = cgAssets;
  }

  return {
    input: base,
    syncedSources,
    sourceFieldTags: tags,
    hydratedRecordsCount,
  };
}

/* ========================= EXCELJS 9-SHEET + FORMULA REGISTER LIVE-FORMULA EXPORT ========================= */

const NAVY = 'FF0B3266';
const SLATE_HDR = 'FFE7F1FB';
const AMBER_FILL = 'FFFEF3C7';
const INPUT_BG = 'FFFEFCE8';
const INPUT_FONT = 'FF0B3B8C';
const FORMULA_FONT = 'FF0F172A';
const TEAL_FONT = 'FF0F766E';
const BORDER_COLOR = 'FFCBD5E1';

function applyThinBorder(cell: ExcelJS.Cell) {
  cell.border = {
    top: { style: 'thin', color: { argb: BORDER_COLOR } },
    bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
    left: { style: 'thin', color: { argb: BORDER_COLOR } },
    right: { style: 'thin', color: { argb: BORDER_COLOR } },
  };
}

function styleBanner(ws: ExcelJS.Worksheet, title: string, subtitle: string, lastCol = 'E') {
  ws.mergeCells(`A1:${lastCol}1`);
  const c1 = ws.getCell('A1');
  c1.value = title;
  c1.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells(`A2:${lastCol}2`);
  const c2 = ws.getCell('A2');
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF1E293B' } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_HDR } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;
}

function styleTableHeader(ws: ExcelJS.Worksheet, rowNo: number, headers: string[]) {
  const row = ws.getRow(rowNo);
  row.height = 22;
  headers.forEach((h, idx) => {
    const cell = row.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: idx >= 2 ? 'right' : 'left' };
    applyThinBorder(cell);
  });
}

function styleInputCell(cell: ExcelJS.Cell, value: number | string) {
  cell.value = value;
  cell.font = { name: 'Calibri', size: 10, bold: false, color: { argb: INPUT_FONT } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_BG } };
  if (typeof value === 'number') {
    cell.numFmt = '₹ #,##0';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  }
  applyThinBorder(cell);
}

function styleFormulaCell(
  cell: ExcelJS.Cell,
  formula: string,
  result: number | string,
  opts?: { total?: boolean; teal?: boolean; isText?: boolean }
) {
  cell.value = { formula, result };
  cell.font = {
    name: 'Calibri',
    size: 10,
    bold: Boolean(opts?.total),
    color: { argb: opts?.teal ? TEAL_FONT : FORMULA_FONT },
  };
  if (opts?.total) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
  }
  if (!opts?.isText) {
    cell.numFmt = '₹ #,##0';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  }
  applyThinBorder(cell);
}

export async function buildMasterTaxWorkbookExcelJSBuffer(
  wbResult: MasterTaxWorkbookResult
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TaxMaster Pro Practice Hub';
  wb.created = new Date();
  const inp = wbResult.input;
  const p1 = wbResult.page1;
  const p2 = wbResult.page2;

  // ---------------------------------------------------------------------------
  // SHEET 1: Dashboard
  // ---------------------------------------------------------------------------
  const wsDash = wb.addWorksheet('Dashboard');
  wsDash.columns = [
    { width: 38 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
    { width: 34 },
  ];
  styleBanner(
    wsDash,
    `INDIAN INCOME TAX COMPUTATION DASHBOARD — ${wbResult.actResolution.yearLabel}`,
    `${inp.assesseeName || 'Assessee'} | PAN: ${inp.pan || 'Pending'} | Status: ${inp.entityType} (${inp.residentialStatus}) | ${wbResult.actResolution.actTitle}`,
    'E'
  );

  styleTableHeader(wsDash, 4, [
    'Executive Comparison Metric',
    'Section / Clause Ref',
    'New / Default Regime (₹)',
    'Old / Regular Regime (₹)',
    'Verdict / Remarks',
  ]);

  const dashRows: Array<[string, string, string, number, string, number, string, boolean]> = [
    ['Gross Total Income (GTI after Set-Off)', 'Sec 14 / Cl. 13', "'Tax Computation'!C22", p1.gtiAfterSetOff, "'Tax Computation'!D22", p1.gtiAfterSetOff, '5-Head Aggregate', false],
    ['Less: Chapter VI-A / VIII Deductions', 'Ch. VI-A / Ch. VIII', "'Tax Computation'!C23", p2.totalDeductionsNew, "'Tax Computation'!D23", p2.totalDeductionsOld, '80CCD(2) in New; Full in Old', false],
    ['Total Taxable Income (Sec 288A)', 'Sec 288A', "'Tax Computation'!C24", p2.newRegime.taxableIncome, "'Tax Computation'!D24", p2.oldRegime.taxableIncome, 'Rounded to nearest ₹10', true],
    ['Normal Slab / Entity Tax + Special Tax', 'Slab + 111A/112A/112', "'Tax Computation'!C27", p2.newRegime.grossTaxBeforeRebate, "'Tax Computation'!D27", p2.oldRegime.grossTaxBeforeRebate, 'Before Rebate & Surcharge', false],
    ['Less: Sec 87A / Cl. 156 Rebate', 'Sec 87A / Cl. 156', "'Tax Computation'!C28", p2.newRegime.rebate87A, "'Tax Computation'!D28", p2.oldRegime.rebate87A, 'Resident Normal Income Only', false],
    ['Add: Surcharge & 4% Health/Edu Cess', 'Finance Act', "'Tax Computation'!C31", p2.newRegime.surcharge + p2.newRegime.cess4Pct, "'Tax Computation'!D31", p2.oldRegime.surcharge + p2.oldRegime.cess4Pct, 'NR CG Cap @ 15%', false],
    ['TOTAL TAX LIABILITY', 'Gross Tax', 'MAX(0,C8-C9+C10)', p2.newRegime.totalTax, 'MAX(0,D8-D9+D10)', p2.oldRegime.totalTax, 'Lower Regime Wins', true],
    ['Less: TDS / TCS / Adv Tax / SAT / FTC', 'Prepaid Credits', "SUM('TDS Credit - 26AS'!F10,'Advance Tax'!C14,'Foreign Tax Credit'!D10)", p2.activeTaxSummary.totalTaxPaidCredits, "SUM('TDS Credit - 26AS'!F10,'Advance Tax'!C14,'Foreign Tax Credit'!D10)", p2.activeTaxSummary.totalTaxPaidCredits, 'Linked to 26AS, Adv Tax & FTC', false],
    ['NET TAX PAYABLE / (REFUND)', 'Sec 140A / Sec 237', 'C11-C12', p2.newRegime.totalTax - p2.activeTaxSummary.totalTaxPaidCredits, 'D11-D12', p2.oldRegime.totalTax - p2.activeTaxSummary.totalTaxPaidCredits, 'Positive = Payable; Negative = Refund', true],
  ];

  dashRows.forEach((r, idx) => {
    const rn = 5 + idx;
    const row = wsDash.getRow(rn);
    row.getCell(1).value = r[0];
    row.getCell(1).font = { bold: r[7], size: 10 };
    applyThinBorder(row.getCell(1));
    row.getCell(2).value = r[1];
    applyThinBorder(row.getCell(2));
    styleFormulaCell(row.getCell(3), r[2], r[3], { total: r[7], teal: true });
    styleFormulaCell(row.getCell(4), r[4], r[5], { total: r[7], teal: true });
    row.getCell(5).value = r[6];
    applyThinBorder(row.getCell(5));
    if (r[7]) {
      row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
    }
  });

  // Winner & Savings Banner (E15 / H15 alignment fixed)
  wsDash.mergeCells('A15:E15');
  const winCell = wsDash.getCell('A15');
  const winnerText =
    p2.newRegime.totalTax <= p2.oldRegime.totalTax
      ? `RECOMMENDED REGIME: NEW / DEFAULT REGIME — Tax Savings ₹ ${Math.abs(p2.oldRegime.totalTax - p2.newRegime.totalTax).toLocaleString('en-IN')}`
      : `RECOMMENDED REGIME: OLD REGIME — Tax Savings ₹ ${Math.abs(p2.oldRegime.totalTax - p2.newRegime.totalTax).toLocaleString('en-IN')}`;
  winCell.value = {
    formula: 'IF(C11<=D11,"RECOMMENDED: NEW REGIME — Saves ₹"&TEXT(D11-C11,"#,##0"),"RECOMMENDED: OLD REGIME — Saves ₹"&TEXT(C11-D11,"#,##0"))',
    result: winnerText,
  };
  winCell.font = { bold: true, size: 11, color: { argb: NAVY } };
  winCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
  winCell.alignment = { horizontal: 'center', vertical: 'middle' };
  wsDash.getRow(15).height = 26;

  // Color Legend Strip
  wsDash.getCell('A17').value = 'SOURCE COLOUR KEY:';
  wsDash.getCell('A17').font = { bold: true, size: 9 };
  wsDash.getCell('B17').value = 'User Input';
  wsDash.getCell('B17').font = { bold: true, size: 9, color: { argb: INPUT_FONT } };
  wsDash.getCell('B17').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_BG } };
  wsDash.getCell('C17').value = 'Auto Formula';
  wsDash.getCell('C17').font = { bold: true, size: 9, color: { argb: TEAL_FONT } };
  wsDash.getCell('D17').value = 'Key Total / Verdict';
  wsDash.getCell('D17').font = { bold: true, size: 9, color: { argb: NAVY } };
  wsDash.getCell('D17').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };

  // ---------------------------------------------------------------------------
  // SHEET 2: Assessee Details
  // ---------------------------------------------------------------------------
  const wsAssessee = wb.addWorksheet('Assessee Details');
  wsAssessee.columns = [{ width: 34 }, { width: 36 }, { width: 28 }, { width: 32 }];
  styleBanner(
    wsAssessee,
    'ASSESSEE PROFILE, RESIDENTIAL STATUS (SEC 6) & BANK KYC',
    'Section A: Personal KYC · Section B: Residential Status · Section C: Address · Section D: Primary Bank',
    'D'
  );
  const prof = inp.referenceProfile || {};
  const assesseeFields: Array<[string, string | number, string]> = [
    ['Section A.1 — Assessee Name', inp.assesseeName || '', 'Text Input'],
    ['Section A.2 — PAN', inp.pan || '', '10-Char Uppercase'],
    ['Section A.3 — Father Name', prof.fatherName || '', 'Text Input'],
    ['Section A.4 — Entity / Constitution', inp.entityType, '15 Statutory Entities'],
    ['Section A.5 — Date of Birth (YYYY-MM-DD)', prof.dateOfBirth || '', '30-Dec-1899 Guarded'],
    ['Section A.6 — Age Bracket', inp.ageCategory, 'Resident Senior Tiers'],
    ['Section A.7 — Aadhaar / Last 4', prof.aadhaarNo || '', 'KYC Reference'],
    ['Section A.8 — Mobile & Email', `${prof.mobile || ''} ${prof.email ? '· ' + prof.email : ''}`.trim(), 'Contact'],
    ['Section B.1 — Residential Status', inp.residentialStatus, 'ROR / RNOR / NR'],
    ['Section B.2 — Days in India (Current Year)', prof.daysInIndiaCy || 0, 'Sec 6(1) Test'],
    ['Section B.3 — Days in India (Prior 4 Years)', prof.daysInIndiaPrior4Yrs || 0, '60 + 365 Days Rule'],
    ['Section C.1 — Street Address', prof.addressLine || '', 'ITR Part A-GEN'],
    ['Section C.2 — City / State / PIN', prof.cityStatePin || '', 'ITR Part A-GEN'],
    ['Section D.1 — Primary Bank Name', prof.bankName || '', 'Refund ECS Bank'],
    ['Section D.2 — Account Number & IFSC', `${prof.bankAccountNo || ''} / ${prof.ifscCode || ''}`.replace(/^ \/ $/, ''), 'Verified Refund Bank'],
  ];
  styleTableHeader(wsAssessee, 4, ['Field / Reference', 'Assessee Value', 'Notes / Validation', 'Source']);
  assesseeFields.forEach((f, i) => {
    const r = wsAssessee.getRow(5 + i);
    r.getCell(1).value = f[0];
    r.getCell(1).font = { bold: true, size: 10 };
    applyThinBorder(r.getCell(1));
    styleInputCell(r.getCell(2), f[1]);
    r.getCell(3).value = f[2];
    applyThinBorder(r.getCell(3));
    r.getCell(4).value = 'Client Master / Doc Intel';
    applyThinBorder(r.getCell(4));
  });
  wsAssessee.getCell('B8').dataValidation = {
    type: 'list',
    allowBlank: true,
    formulae: ['"Individual,HUF,Sole Proprietorship,Partnership Firm,LLP,Domestic Company,Foreign Company,Charitable Trust,AOP,BOI,Co-operative Society"'],
  };
  wsAssessee.getCell('B13').dataValidation = {
    type: 'list',
    allowBlank: true,
    formulae: ['"ROR,RNOR,NR"'],
  };

  // ---------------------------------------------------------------------------
  // SHEET 3: Tax Computation
  // ---------------------------------------------------------------------------
  const wsComp = wb.addWorksheet('Tax Computation');
  wsComp.columns = [{ width: 42 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 32 }];
  styleBanner(
    wsComp,
    `SIDE-BY-SIDE TAX COMPUTATION SCHEDULE (${wbResult.actResolution.yearLabel})`,
    'Source Highlighting: Yellow = User Inputs | Teal/Black = Auto Formulas | Amber = Key Totals',
    'E'
  );
  styleTableHeader(wsComp, 4, ['Income / Computation Particular', 'Sec / Clause', 'New Regime (₹)', 'Old Regime (₹)', 'Computation Basis']);

  const compInputRows: Array<[number, string, string, number, number, string]> = [
    [5, 'Salary Gross Receipts (Basic + DA + Bonus + Allow + Perq)', 'Sec 17 / Cl.15-17', inp.salary.basicDaBonus + inp.salary.allowancesBenefits + inp.salary.perquisites + inp.salary.retirementBenefits, inp.salary.basicDaBonus + inp.salary.allowancesBenefits + inp.salary.perquisites + inp.salary.retirementBenefits, 'Form 16 / Salary'],
    [6, 'Less: Exempt Salary Allowances (Old Regime Sec 10)', 'Sec 10 / Cl.16', 0, inp.salary.exemptAllowances, 'HRA / LTA (Old only)'],
    [7, 'Less: Salary Standard Deduction + PT / Ent', 'Sec 16 / Cl.19', p1.taxableSalary > 0 ? Math.min(wbResult.rateCard.newStandardDeductionSalary, p1.taxableSalary) : 0, Math.min(wbResult.rateCard.oldStandardDeductionSalary, inp.salary.basicDaBonus) + inp.salary.professionalTax, '₹75k New / ₹50k Old'],
    [9, 'House Property — Let-Out GAV Net of 30% Std Ded', 'Sec 22-24 / Cl.20-22', p1.taxableHouseProperty > 0 ? p1.taxableHouseProperty : 0, p1.taxableHouseProperty > 0 ? p1.taxableHouseProperty : 0, '30% NAV Deduction'],
    [10, 'House Property — Interest u/s 24(b) (SO capped ₹2L Old)', 'Sec 24(b)', p1.taxableHouseProperty < 0 ? Math.abs(p1.taxableHouseProperty) : 0, p1.taxableHouseProperty < 0 ? Math.abs(p1.taxableHouseProperty) : 0, 'Self-Occ restricted to Old'],
    [12, 'Business or Profession (Net Taxable PGBP)', 'Sec 28-44AD / Cl.26-63', p1.taxableBusiness, p1.taxableBusiness, 'Books / Presumptive'],
    [13, 'Capital Gains — STCG u/s 111A (20%)', 'Sec 111A / Cl.75', Math.max(0, inp.capitalGains.stcg111AFullValue - inp.capitalGains.stcg111ACostAndExpenses), Math.max(0, inp.capitalGains.stcg111AFullValue - inp.capitalGains.stcg111ACostAndExpenses), 'Special Rate 20%'],
    [14, 'Capital Gains — LTCG u/s 112A (12.5% > ₹1.25L)', 'Sec 112A / Cl.67', Math.max(0, inp.capitalGains.ltcg112AFullValue - inp.capitalGains.ltcg112ACostAndExpenses), Math.max(0, inp.capitalGains.ltcg112AFullValue - inp.capitalGains.ltcg112ACostAndExpenses), 'Special Rate 12.5%'],
    [15, 'Capital Gains — STCG Slab & LTCG Other (112)', 'Sec 45-54 / Cl.197', Math.max(0, inp.capitalGains.stcgOtherTaxable + inp.capitalGains.ltcgOtherFullValue - inp.capitalGains.ltcgOtherCostOrIndexation - inp.capitalGains.exemptions54Series), Math.max(0, inp.capitalGains.stcgOtherTaxable + inp.capitalGains.ltcgOtherFullValue - inp.capitalGains.ltcgOtherCostOrIndexation - inp.capitalGains.exemptions54Series), 'Net of Sec 54 Series'],
    [17, 'Other Sources — Interest, Dividend & Pension (Normal)', 'Sec 56-57 / Cl.92', Math.max(0, p1.taxableOtherSources - inp.otherSources.winningsAndGaming - inp.otherSources.vdaCrypto), Math.max(0, p1.taxableOtherSources - inp.otherSources.winningsAndGaming - inp.otherSources.vdaCrypto), 'Slab Rate OS'],
    [18, 'Other Sources — Winnings (115BBJ) & VDA Crypto (115BBH)', '115BBH/BBJ / Cl.76-77', inp.otherSources.winningsAndGaming + inp.otherSources.vdaCrypto, inp.otherSources.winningsAndGaming + inp.otherSources.vdaCrypto, 'Flat 30%'],
    [20, 'Less: Intra-Head & Inter-Head Loss Set-Off (SO.1–7)', 'Sec 70-71 / Cl.108', p1.intraHeadSetOff + p1.interHeadSetOff, p1.intraHeadSetOff + p1.interHeadSetOff, 'HP Loss cap ₹2,00,000'],
    [21, 'Less: Brought Forward Losses Set-Off', 'Sec 71B-74', inp.lossSetOff.broughtForwardLossSetOff, inp.lossSetOff.broughtForwardLossSetOff, '8-Yr Carry Forward'],
  ];

  compInputRows.forEach(([rn, lbl, ref, nv, ov, note]) => {
    const r = wsComp.getRow(rn);
    r.getCell(1).value = lbl;
    applyThinBorder(r.getCell(1));
    r.getCell(2).value = ref;
    applyThinBorder(r.getCell(2));
    styleInputCell(r.getCell(3), nv);
    styleInputCell(r.getCell(4), ov);
    r.getCell(5).value = note;
    applyThinBorder(r.getCell(5));
  });

  // Computed Summary Lines in Tax Computation
  const putCompFormula = (
    rn: number,
    lbl: string,
    ref: string,
    fNew: string,
    vNew: number,
    fOld: string,
    vOld: number,
    note: string,
    isTotal = false
  ) => {
    const r = wsComp.getRow(rn);
    r.getCell(1).value = lbl;
    r.getCell(1).font = { bold: isTotal, size: 10 };
    if (isTotal) r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
    applyThinBorder(r.getCell(1));
    r.getCell(2).value = ref;
    applyThinBorder(r.getCell(2));
    styleFormulaCell(r.getCell(3), fNew, vNew, { total: isTotal, teal: true });
    styleFormulaCell(r.getCell(4), fOld, vOld, { total: isTotal, teal: true });
    r.getCell(5).value = note;
    applyThinBorder(r.getCell(5));
  };

  putCompFormula(8, 'Net Taxable Salary', 'Sec 15 / Cl.15', 'MAX(0,C5-C6-C7)', Math.max(0, p1.taxableSalary), 'MAX(0,D5-D6-D7)', Math.max(0, p1.taxableSalary), 'Auto Head I', true);
  putCompFormula(11, 'Net Taxable House Property', 'Sec 22 / Cl.20', 'C9-C10', p1.taxableHouseProperty, 'D9-D10', p1.taxableHouseProperty, 'Auto Head II', true);
  putCompFormula(16, 'Net Taxable Capital Gains', 'Sec 45 / Cl.67', 'C13+C14+C15', p1.taxableCapitalGains, 'D13+D14+D15', p1.taxableCapitalGains, 'Auto Head IV', true);
  putCompFormula(19, 'Net Taxable Other Sources', 'Sec 56 / Cl.92', 'C17+C18', p1.taxableOtherSources, 'D17+D18', p1.taxableOtherSources, 'Auto Head V', true);
  putCompFormula(22, 'GROSS TOTAL INCOME (After Set-Off)', 'Sec 14', 'MAX(0,C8+C11+C12+C16+C19-C20-C21)', p1.gtiAfterSetOff, 'MAX(0,D8+D11+D12+D16+D19-D20-D21)', p1.gtiAfterSetOff, 'Linked to Dashboard', true);
  wsComp.getRow(23).getCell(1).value = 'Less: Eligible Chapter Deductions (Capped at Normal GTI)';
  applyThinBorder(wsComp.getRow(23).getCell(1));
  wsComp.getRow(23).getCell(2).value = 'Ch. VI-A / VIII';
  applyThinBorder(wsComp.getRow(23).getCell(2));
  styleInputCell(wsComp.getRow(23).getCell(3), p2.totalDeductionsNew);
  styleInputCell(wsComp.getRow(23).getCell(4), p2.totalDeductionsOld);
  wsComp.getRow(23).getCell(5).value = 'H135 Guard Applied';
  applyThinBorder(wsComp.getRow(23).getCell(5));

  putCompFormula(24, 'TOTAL TAXABLE INCOME (Rounded u/s 288A)', 'Sec 288A', 'ROUND(MAX(0,C22-C23),-1)', p2.newRegime.taxableIncome, 'ROUND(MAX(0,D22-D23),-1)', p2.oldRegime.taxableIncome, 'Nearest Multiple of ₹10', true);
  putCompFormula(25, 'Normal Income Slab / Entity Tax', 'Slab / Rate', 'C25', p2.newRegime.normalSlabTax, 'D25', p2.oldRegime.normalSlabTax, 'Engine Exact Value');
  putCompFormula(26, 'Special-Rate Tax (111A / 112A / 112 / VDA)', 'Special Rates', 'C26', p2.newRegime.specialRateTax, 'D26', p2.oldRegime.specialRateTax, 'Linked to Sheet 8');
  putCompFormula(27, 'Gross Tax Before Rebate & Surcharge', 'Subtotal', 'C25+C26', p2.newRegime.grossTaxBeforeRebate, 'D25+D26', p2.oldRegime.grossTaxBeforeRebate, 'Normal + Special');
  putCompFormula(28, 'Less: Sec 87A / Cl. 156 Rebate (incl. Marginal Relief)', 'Sec 87A / Cl.156', 'C28', p2.newRegime.rebate87A + p2.newRegime.marginalReliefRebate, 'D28', p2.oldRegime.rebate87A + p2.oldRegime.marginalReliefRebate, 'E208 Guard');
  putCompFormula(29, 'Add: Surcharge (NR CG Capped @ 15%)', 'G210 Guard', 'C29', p2.newRegime.surcharge, 'D29', p2.oldRegime.surcharge, 'Net of Marginal Relief');
  putCompFormula(30, 'Add: Health & Education Cess @ 4%', '4% Cess', 'ROUND((MAX(0,C27-C28)+C29)*0.04,0)', p2.newRegime.cess4Pct, 'ROUND((MAX(0,D27-D28)+D29)*0.04,0)', p2.oldRegime.cess4Pct, '4% on Tax + Surcharge');
  putCompFormula(31, 'Surcharge + Cess Subtotal', 'Add-ons', 'C29+C30', p2.newRegime.surcharge + p2.newRegime.cess4Pct, 'D29+D30', p2.oldRegime.surcharge + p2.oldRegime.cess4Pct, 'Dashboard Ref Row');
  putCompFormula(32, 'TOTAL TAX LIABILITY', 'Final Tax', 'MAX(0,C27-C28)+C31', p2.newRegime.totalTax, 'MAX(0,D27-D28)+D31', p2.oldRegime.totalTax, 'Final Regime Comparison', true);

  // ---------------------------------------------------------------------------
  // SHEET 4: Advance Tax
  // ---------------------------------------------------------------------------
  const wsAdv = wb.addWorksheet('Advance Tax');
  wsAdv.columns = [{ width: 32 }, { width: 16 }, { width: 20 }, { width: 20 }, { width: 22 }, { width: 24 }];
  styleBanner(
    wsAdv,
    'ADVANCE TAX SCHEDULE (SEC 207–211 / 234B / 234C)',
    '₹10,000 Liability Threshold · Senior Resident (No PGBP) Exempt · Q1(15%) / Q2(45%) / Q3(75%) / Q4(100%)',
    'F'
  );
  const netTaxLiabForAdv = Math.max(0, p2.activeTaxSummary.grossTaxLiability - p2.activeTaxSummary.tdsTcsCredits);
  const advQ = inp.advanceTaxQuarters || {
    q1Paid: 0,
    q2Paid: 0,
    q3Paid: 0,
    q4Paid: Math.max(0, inp.creditsAndInterest.advanceTaxPaid - 0),
    seniorResidentNoBusiness: false,
  };
  const advExempt = netTaxLiabForAdv < 10000 || Boolean(advQ.seniorResidentNoBusiness);

  styleTableHeader(wsAdv, 4, ['Parameter / Quarter', 'Due Date', 'Cum. Target %', 'Target Cum. (₹)', 'Paid in Qtr (₹)', 'Shortfall / Status']);
  wsAdv.getRow(5).getCell(1).value = 'Assessed Net Tax Liability (Gross Tax - TDS/TCS)';
  styleFormulaCell(wsAdv.getRow(5).getCell(4), "MAX(0,Dashboard!C11-'TDS Credit - 26AS'!F10)", netTaxLiabForAdv, { total: true });
  wsAdv.getRow(6).getCell(1).value = 'Senior Citizen (>=60, No PGBP) Exempt u/s 207';
  styleInputCell(wsAdv.getRow(6).getCell(3), advQ.seniorResidentNoBusiness ? 'Yes' : 'No');

  const qDefs: Array<[number, string, string, number, number]> = [
    [10, 'Q1 Installment (15%)', '15-Jun', 0.15, advQ.q1Paid],
    [11, 'Q2 Installment (45% Cumulative)', '15-Sep', 0.45, advQ.q2Paid],
    [12, 'Q3 Installment (75% Cumulative)', '15-Dec', 0.75, advQ.q3Paid],
    [13, 'Q4 Installment (100% Cumulative)', '15-Mar', 1.0, advQ.q4Paid],
  ];
  qDefs.forEach(([rn, lbl, dt, pct, paid]) => {
    const r = wsAdv.getRow(rn);
    r.getCell(1).value = lbl;
    applyThinBorder(r.getCell(1));
    r.getCell(2).value = dt;
    applyThinBorder(r.getCell(2));
    r.getCell(3).value = pct;
    r.getCell(3).numFmt = '0%';
    applyThinBorder(r.getCell(3));
    const targetAmt = advExempt ? 0 : Math.round(netTaxLiabForAdv * pct);
    styleFormulaCell(r.getCell(4), `IF(OR($D$5<10000,$C$6="Yes"),0,ROUND($D$5*C${rn},0))`, targetAmt);
    styleInputCell(r.getCell(5), paid);
    styleFormulaCell(r.getCell(6), `MAX(0,D${rn}-SUM($E$10:E${rn}))`, Math.max(0, targetAmt - paid));
  });
  const totAdvRow = wsAdv.getRow(14);
  totAdvRow.getCell(1).value = 'TOTAL ADVANCE TAX PAID';
  totAdvRow.getCell(1).font = { bold: true };
  styleFormulaCell(totAdvRow.getCell(3), 'SUM(E10:E13)', advQ.q1Paid + advQ.q2Paid + advQ.q3Paid + advQ.q4Paid, { total: true });
  styleFormulaCell(totAdvRow.getCell(6), `MAX(0,D13-C14)`, Math.max(0, netTaxLiabForAdv - (advQ.q1Paid + advQ.q2Paid + advQ.q3Paid + advQ.q4Paid)), { total: true });

  // ---------------------------------------------------------------------------
  // SHEET 5: TDS Credit - 26AS
  // ---------------------------------------------------------------------------
  const wsTds = wb.addWorksheet('TDS Credit - 26AS');
  wsTds.columns = [{ width: 10 }, { width: 28 }, { width: 16 }, { width: 22 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 24 }];
  styleBanner(
    wsTds,
    'TDS CREDIT SCHEDULE (FORM 26AS / FORM 168 AIS RECONCILIATION)',
    'T.1–T.9 Deductor-wise Matching & CK.1–CK.8 Section 393 (Income-tax Act, 2025) Mapping',
    'H'
  );
  styleTableHeader(wsTds, 4, ['Ref', 'Deductor Name', 'TAN', 'Sec (1961/2025)', 'Gross Paid (₹)', 'TDS per 26AS (₹)', 'TDS per Books (₹)', 'Reconciliation Status']);

  const tdsRows = inp.tds26asEntries?.length
    ? inp.tds26asEntries
    : [
        {
          id: 't1',
          deductorName: inp.creditsAndInterest.tdsDeducted > 0 ? 'Consolidated Form 26AS Credits' : 'No 26AS Entries Imported Yet',
          tan: '',
          section2025: 'Cl. 393',
          amountPaidCredited: 0,
          tdsPer26AS: inp.creditsAndInterest.tdsDeducted,
          tdsPerBooks: inp.creditsAndInterest.tdsDeducted,
        },
      ];
  tdsRows.forEach((entry, idx) => {
    const rn = 5 + idx;
    const r = wsTds.getRow(rn);
    r.getCell(1).value = `T.${idx + 1}`;
    r.getCell(2).value = entry.deductorName;
    r.getCell(3).value = entry.tan;
    r.getCell(4).value = entry.section2025;
    styleInputCell(r.getCell(5), entry.amountPaidCredited);
    styleInputCell(r.getCell(6), entry.tdsPer26AS);
    styleInputCell(r.getCell(7), entry.tdsPerBooks);
    const diff = entry.tdsPer26AS - entry.tdsPerBooks;
    styleFormulaCell(
      r.getCell(8),
      `IF(ABS(F${rn}-G${rn})<1,"Matched","Mismatch: ₹"&TEXT(F${rn}-G${rn},"#,##0"))`,
      Math.abs(diff) < 1 ? 'Matched' : `Mismatch: ₹${diff}`,
      { isText: true }
    );
  });
  const sumRn = 5 + tdsRows.length + 1;
  wsTds.getRow(sumRn).getCell(1).value = 'TOTAL';
  wsTds.getRow(sumRn).getCell(2).value = 'Total TDS Credit Claimed (T.1–T.9)';
  wsTds.getRow(sumRn).getCell(2).font = { bold: true };
  const total26as = tdsRows.reduce((s, x) => s + x.tdsPer26AS, 0);
  styleFormulaCell(wsTds.getRow(sumRn).getCell(6), `SUM(F5:F${sumRn - 1})`, total26as, { total: true });
  // Ensure Dashboard F10 link always lands on total cell F10 by putting explicit summary link at F10 if needed
  if (sumRn !== 10) {
    styleFormulaCell(wsTds.getRow(10).getCell(6), `SUM(F5:F${sumRn - 1})`, total26as, { total: true });
  }

  // ---------------------------------------------------------------------------
  // SHEET 6: Foreign Tax Credit
  // ---------------------------------------------------------------------------
  const wsFtc = wb.addWorksheet('Foreign Tax Credit');
  wsFtc.columns = [{ width: 22 }, { width: 24 }, { width: 18 }, { width: 18 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 22 }];
  styleBanner(
    wsFtc,
    'FOREIGN TAX CREDIT (FTC) — FORM 67 & SEC 90 / 91 / CL. 159 WORKING',
    'Rule 128: Relief restricted to LOWER of Foreign Tax Paid (INR @ RBI TT Buy Rate) OR Indian Tax Attributable',
    'H'
  );
  styleTableHeader(wsFtc, 4, ['Country', 'Income Head', 'Foreign Income (₹)', 'Foreign Tax (FC)', 'RBI TT Rate', 'Foreign Tax (₹)', 'Indian Tax (₹)', 'Admissible FTC (₹)']);
  const ftcRows = inp.ftcEntries?.length
    ? inp.ftcEntries
    : [
        {
          id: 'ftc0',
          countryName: inp.creditsAndInterest.foreignTaxCreditForm67 > 0 ? 'Treaty Country' : 'No Foreign Tax Claims',
          incomeHead: 'Foreign Income',
          foreignIncomeInr: 0,
          foreignTaxForeignCurrency: inp.creditsAndInterest.foreignTaxCreditForm67,
          rbiTtBuyRate: 1,
          foreignTaxInr: inp.creditsAndInterest.foreignTaxCreditForm67,
          indianTaxOnSuchIncome: inp.creditsAndInterest.foreignTaxCreditForm67,
        },
      ];
  ftcRows.forEach((f, idx) => {
    const rn = 5 + idx;
    const r = wsFtc.getRow(rn);
    r.getCell(1).value = f.countryName;
    r.getCell(2).value = f.incomeHead;
    styleInputCell(r.getCell(3), f.foreignIncomeInr);
    styleInputCell(r.getCell(4), f.foreignTaxForeignCurrency);
    styleInputCell(r.getCell(5), f.rbiTtBuyRate || 1);
    const fInr = f.foreignTaxInr || Math.round(f.foreignTaxForeignCurrency * (f.rbiTtBuyRate || 1));
    styleFormulaCell(r.getCell(6), `IF(D${rn}>0,ROUND(D${rn}*E${rn},0),${fInr})`, fInr);
    styleInputCell(r.getCell(7), f.indianTaxOnSuchIncome);
    styleFormulaCell(r.getCell(8), `MIN(F${rn},G${rn})`, Math.min(fInr, f.indianTaxOnSuchIncome), { total: true });
  });
  const ftcTotalVal = ftcRows.reduce((s, f) => {
    const fInr = f.foreignTaxInr || Math.round(f.foreignTaxForeignCurrency * (f.rbiTtBuyRate || 1));
    return s + Math.min(fInr, f.indianTaxOnSuchIncome);
  }, 0);
  styleFormulaCell(wsFtc.getRow(10).getCell(4), `SUM(H5:H${4 + ftcRows.length})`, ftcTotalVal, { total: true });

  // ---------------------------------------------------------------------------
  // SHEET 7: Foreign Assets & Income
  // ---------------------------------------------------------------------------
  const wsFa = wb.addWorksheet('Foreign Assets & Income');
  wsFa.columns = [{ width: 12 }, { width: 20 }, { width: 30 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  styleBanner(
    wsFa,
    'SCHEDULE FSI & FOREIGN ASSETS (FA-1 TO FA-9) — BLACK MONEY ACT COMPLIANCE',
    'Mandatory for Resident & Ordinarily Resident (ROR) · Non-disclosure attracts ₹10,00,000 penalty u/s 42/43 BMA',
    'H'
  );
  styleTableHeader(wsFa, 4, ['Table', 'Country', 'Institution / Asset Name', 'A/c / Ref', 'Peak Balance (₹)', 'Closing Bal (₹)', 'Income Earned (₹)', 'Offered in ITR']);
  const faRows = inp.foreignAssetEntries || [];
  if (faRows.length === 0) {
    wsFa.getRow(5).getCell(1).value = 'FA-Nil';
    wsFa.getRow(5).getCell(2).value = '—';
    wsFa.getRow(5).getCell(3).value = 'No Foreign Assets Recorded for Assessee';
  } else {
    faRows.forEach((fa, idx) => {
      const r = wsFa.getRow(5 + idx);
      r.getCell(1).value = fa.tableCode;
      r.getCell(2).value = fa.countryName;
      r.getCell(3).value = fa.institutionOrProperty;
      r.getCell(4).value = fa.accountOrRefNo || '—';
      styleInputCell(r.getCell(5), fa.peakBalanceInr);
      styleInputCell(r.getCell(6), fa.closingBalanceInr);
      styleInputCell(r.getCell(7), fa.incomeGeneratedInr);
      r.getCell(8).value = fa.offeredInItr ? 'Yes' : 'Review';
    });
  }

  // ---------------------------------------------------------------------------
  // SHEET 8: Special Income Tax Rates
  // ---------------------------------------------------------------------------
  const wsSpec = wb.addWorksheet('Special Income Tax Rates');
  wsSpec.columns = [{ width: 8 }, { width: 42 }, { width: 20 }, { width: 20 }, { width: 22 }, { width: 44 }];
  styleBanner(
    wsSpec,
    'SPECIAL RATE INCOME TAX SCHEDULE (CAPITAL GAINS, VDA, GAMING & 115BBE)',
    'Cross-Act Reference: IT Act 1961 Sections <-> IT Act 2025 Clauses',
    'F'
  );
  styleTableHeader(wsSpec, 4, ['Sl', 'Special Income Category', 'IT Act 1961', 'IT Act 2025', 'Applicable Rate', 'Statutory Conditions & Caps']);
  SPECIAL_INCOME_RATES_TABLE.forEach((row, idx) => {
    const r = wsSpec.getRow(5 + idx);
    r.getCell(1).value = row.sl;
    r.getCell(2).value = row.incomeCategory;
    r.getCell(3).value = row.sec1961;
    r.getCell(4).value = row.sec2025;
    r.getCell(5).value = row.ratePct;
    r.getCell(5).font = { bold: true, color: { argb: NAVY } };
    r.getCell(6).value = row.keyConditions;
    for (let c = 1; c <= 6; c++) applyThinBorder(r.getCell(c));
  });

  // ---------------------------------------------------------------------------
  // SHEET 9: Quick Reference & Methods
  // ---------------------------------------------------------------------------
  const wsRef = wb.addWorksheet('Quick Reference & Methods');
  wsRef.columns = [{ width: 32 }, { width: 26 }, { width: 26 }, { width: 52 }];
  styleBanner(
    wsRef,
    'QUICK REFERENCE — DUAL-ACT 1961 <-> 2025 MAPPING & COMPUTATION METHODS',
    'Statutory Concordance Table · Children Edu ₹3,000/mo & Hostel ₹9,000/mo · NPS 14%',
    'D'
  );
  styleTableHeader(wsRef, 4, ['Compliance Topic', 'IT Act, 1961', 'IT Act, 2025', 'Statutory Rate / Rule & Methodology']);
  DUAL_ACT_SECTION_MAPPINGS.forEach((m, idx) => {
    const r = wsRef.getRow(5 + idx);
    r.getCell(1).value = m.topic;
    r.getCell(1).font = { bold: true };
    r.getCell(2).value = m.act1961;
    r.getCell(3).value = m.act2025;
    r.getCell(4).value = m.statutoryLimitOrRule;
    for (let c = 1; c <= 4; c++) applyThinBorder(r.getCell(c));
  });

  // ---------------------------------------------------------------------------
  // SHEET 10: Formula Register
  // ---------------------------------------------------------------------------
  const wsFr = wb.addWorksheet('Formula Register');
  wsFr.columns = [{ width: 10 }, { width: 22 }, { width: 14 }, { width: 34 }, { width: 48 }, { width: 14 }, { width: 48 }];
  styleBanner(
    wsFr,
    'FORMULA REGISTER & AUDITED REFERENCE CORRECTION LOG',
    'Audit trail verifying formula integrity and statutory corrections across all 9 Tax Computation sheets',
    'G'
  );
  styleTableHeader(wsFr, 4, ['ID', 'Worksheet', 'Cell Ref', 'Formula Particular', 'Live Excel Formula', 'Audit Status', 'Engineering / Statutory Note']);
  REFERENCE_FORMULA_REGISTER.forEach((fr, idx) => {
    const r = wsFr.getRow(5 + idx);
    r.getCell(1).value = fr.id;
    r.getCell(2).value = fr.sheet;
    r.getCell(3).value = fr.cellRef;
    r.getCell(4).value = fr.particular;
    r.getCell(5).value = fr.excelFormula;
    r.getCell(6).value = fr.auditStatus;
    r.getCell(6).font = { bold: true, color: { argb: fr.auditStatus === 'Corrected' ? TEAL_FONT : NAVY } };
    r.getCell(7).value = fr.auditNote;
    for (let c = 1; c <= 7; c++) applyThinBorder(r.getCell(c));
  });

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

export async function exportMasterTaxWorkbookExcelJS(
  wbResult: MasterTaxWorkbookResult
): Promise<Uint8Array> {
  const bytes = await buildMasterTaxWorkbookExcelJSBuffer(wbResult);
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = (wbResult.input.assesseeName || wbResult.input.clientCode || 'Tax_Computation')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 42);
    a.download = `${safeName}_${wbResult.actResolution.yearLabel.replace(/[^a-zA-Z0-9-]/g, '_')}_9Sheet.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return bytes;
}

export function quickComputeFromStateForClient(
  state: AppState,
  clientCode: string,
  fy: string
): { summary: DocIntelHydrationSummary; result: MasterTaxWorkbookResult } {
  const summary = hydrateMasterWorkbookFromDocIntel(state, clientCode, fy);
  const result = computeMasterTaxWorkbook(summary.input);
  return { summary, result };
}
