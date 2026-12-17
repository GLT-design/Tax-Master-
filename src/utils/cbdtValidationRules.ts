import { CanonicalItrFormId, CanonicalItrReturnRecord } from '../types';
import { OFFICIAL_ITR_FORMS_CATALOG } from './itrFormCatalog';

export type CbdtRuleCategory = 'A' | 'B' | 'D';

export interface CbdtValidationRuleDef {
  id: string;
  forms: CanonicalItrFormId[];
  category: CbdtRuleCategory;
  schedule: string;
  scenario: string;
  condition: string;
  message: string;
  consequence: string;
  sourcePage: string;
  portalOnlyGap?: boolean;
  evaluate: (ret: CanonicalItrReturnRecord, computedTotals: CanonicalComputedTaxSummary) => boolean; // returns true if VIOLATED / TRIGGERED
}

export interface CbdtValidationFinding {
  ruleId: string;
  form: CanonicalItrFormId;
  category: CbdtRuleCategory;
  schedule: string;
  scenario: string;
  message: string;
  consequence: string;
  sourcePage: string;
  portalOnlyGap?: boolean;
}

export interface CanonicalComputedTaxSummary {
  grossSalary: number;
  netSalary: number;
  hpNetIncome: number;
  pgbpNetIncome: number;
  cgNetIncome: number;
  osNetIncome: number;
  grossTotalIncome: number;
  deductionsViaTotal: number;
  totalIncome: number;
  normalTax: number;
  specialRateTax: number;
  rebate87A: number;
  surcharge: number;
  cess: number;
  totalTaxLiability: number;
  totalTaxesPaid: number;
  netPayableOrRefund: number;
  citationSummary: string;
}

const ALL_FORMS: CanonicalItrFormId[] = ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'ITR-U'];
const IND_HUF: CanonicalItrFormId[] = ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4'];

export const CBDT_VALIDATION_RULES: CbdtValidationRuleDef[] = [
  {
    id: 'RULE-GEN-001',
    forms: ALL_FORMS,
    category: 'A',
    schedule: 'Part A General',
    scenario: 'Valid 10-character PAN',
    condition: 'PAN must match [A-Z]{5}[0-9]{4}[A-Z]',
    message: 'PAN is missing or does not match statutory 10-character PAN format (e.g., ABCDE1234F).',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'CBDT Validation PDF p.2',
    evaluate: (ret) => !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test((ret.personalInfo.pan || '').trim().toUpperCase()),
  },
  {
    id: 'RULE-GEN-002',
    forms: ALL_FORMS,
    category: 'A',
    schedule: 'Part A General',
    scenario: 'Assessee Name Mandatory',
    condition: 'SurNameOrOrgName must be non-empty',
    message: 'Assessee Last Name / Organisation Name in Part A General cannot be blank.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'CBDT Validation PDF p.2',
    evaluate: (ret) => !(ret.personalInfo.surNameOrOrgName || '').trim(),
  },
  {
    id: 'RULE-GEN-003',
    forms: ['ITR-1', 'ITR-4'],
    category: 'A',
    schedule: 'Part A General',
    scenario: 'Resident status requirement for ITR-1 / ITR-4',
    condition: 'ITR-1 (Sahaj) & ITR-4 (Sugam) require Residential Status = RES',
    message: 'Non-Resident (NR) or RNOR taxpayers cannot file ITR-1 or ITR-4; switch to ITR-2 or ITR-3.',
    consequence: 'Category A: Return cannot be uploaded under ITR-1 / ITR-4.',
    sourcePage: 'ITR-1 PDF p.4 / ITR-4 PDF p.4',
    evaluate: (ret) => ret.personalInfo.residentialStatus !== 'RES',
  },
  {
    id: 'RULE-GEN-004',
    forms: ['ITR-1', 'ITR-4'],
    category: 'A',
    schedule: 'Part B-TI',
    scenario: 'Rs. 50 Lakh Total Income ceiling for Sahaj / Sugam',
    condition: 'Total Income > Rs. 50,00,000',
    message: 'Total Income exceeds Rs. 50,00,000 ceiling permitted for ITR-1 / ITR-4. Use ITR-2 or ITR-3.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'ITR-1 PDF p.5 / ITR-4 PDF p.5',
    evaluate: (_ret, comp) => comp.totalIncome > 5000000,
  },
  {
    id: 'RULE-GEN-005',
    forms: ['ITR-1'],
    category: 'A',
    schedule: 'House Property',
    scenario: 'More than two House Properties in ITR-1',
    condition: 'houseProperties.length > 2',
    message: 'AY 2026-27 ITR-1 allows income from at most TWO house properties. Use ITR-2 for 3+ properties.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'ITR-1 Blank Format AY 2026-27 p.7',
    evaluate: (ret) => ret.houseProperties.length > 2,
  },
  {
    id: 'RULE-GEN-006',
    forms: ['ITR-1', 'ITR-4'],
    category: 'A',
    schedule: 'Schedule CG / VDA',
    scenario: 'Disallowed Capital Gains / VDA in Sahaj or Sugam',
    condition: 'stcg111A > 0 or stcgOthers > 0 or ltcg112_125pct > 0 or ltcg112A > 125000 or vdaRows > 0',
    message: 'STCG, LTCG u/s 112, VDA u/s 115BBH, or LTCG 112A > Rs. 1,25,000 is not permitted in ITR-1 / ITR-4.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'ITR-1 PDF p.6 / ITR-4 PDF p.6',
    evaluate: (ret) =>
      (ret.capitalGains.stcg111A || 0) > 0 ||
      (ret.capitalGains.stcgOthers || 0) > 0 ||
      (ret.capitalGains.ltcg112_125pct || 0) > 0 ||
      (ret.capitalGains.ltcg112_20pct || 0) > 0 ||
      (ret.capitalGains.ltcg112A_computed || 0) > 125000 ||
      ret.vdaRows.length > 0,
  },
  {
    id: 'RULE-GEN-007',
    forms: ['ITR-6'],
    category: 'A',
    schedule: 'Part A General',
    scenario: 'Mandatory 21-char Corporate Identification Number (CIN)',
    condition: 'Domestic Company in ITR-6 without valid CIN',
    message: 'Corporate assessee in ITR-6 must furnish a valid 21-character MCA CIN (or Foreign Tax TIN).',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'ITR-6 PDF p.4',
    evaluate: (ret) =>
      ret.corporateAndTrust.companyType !== 'Foreign' &&
      (ret.personalInfo.cin || '').trim().length < 15,
  },
  {
    id: 'RULE-GEN-008',
    forms: ['ITR-7'],
    category: 'A',
    schedule: 'PI (Personal Info)',
    scenario: '12AB / 10(23C) Registration URN mandatory for Charitable Exemption',
    condition: 'trustReceiptsAi + trustVoluntaryVc > 0 without 12AB URN',
    message: 'Trust / Institution claiming Sec 11/12AB exemption in ITR-7 must provide 16-character Registration URN.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'ITR-7 PDF p.6',
    evaluate: (ret) =>
      ((ret.corporateAndTrust.trustReceiptsAi || 0) + (ret.corporateAndTrust.trustVoluntaryVc || 0) > 0) &&
      !(ret.corporateAndTrust.trustReg12AbUrn || '').trim(),
  },
  {
    id: 'RULE-TAX-009',
    forms: ALL_FORMS,
    category: 'A',
    schedule: 'TDS / Taxes Paid',
    scenario: 'TDS Claimed cannot exceed TDS Deducted in any row',
    condition: 'Any tdsRows item has tdsClaimedThisYear > tdsDeducted + unclaimedBroughtForward',
    message: 'One or more rows in Schedule TDS claim more TDS credit than Tax Deducted + B/F unclaimed credit.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'All Forms TDS Schedule Rules',
    evaluate: (ret) =>
      ret.tdsRows.some((r) => r.tdsClaimedThisYear > (r.tdsDeducted || 0) + (r.unclaimedBroughtForward || 0) + 1),
  },
  {
    id: 'RULE-BANK-010',
    forms: ALL_FORMS,
    category: 'A',
    schedule: 'Taxes Paid / Verification',
    scenario: 'At least one Bank Account with valid 11-char IFSC required for Refund',
    condition: 'bankAccounts empty OR any bankAccount has invalid IFSC when Net Payable <= 0',
    message: 'At least one Bank Account with valid 11-character IFSC & Account No. must be selected.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'Verification & Bank Rules',
    evaluate: (ret) =>
      ret.bankAccounts.length === 0 ||
      ret.bankAccounts.some((b) => !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test((b.ifsc || '').trim()) || !(b.accountNumber || '').trim()),
  },
  {
    id: 'RULE-1398A-011',
    forms: ALL_FORMS,
    category: 'A',
    schedule: 'Part A Gen 139(8A) & Part B ATI',
    scenario: 'Updated Return u/s 139(8A) cannot claim Refund or reduce tax',
    condition: 'filingSection === "139(8A)" and (netPayableOrRefund < 0 or totalIncome < 0)',
    message: 'Updated Return u/s 139(8A) is barred if it results in a loss return or refund receivable.',
    consequence: 'Category A: Return cannot be uploaded u/s 139(8A).',
    sourcePage: 'Sec 139(8A) / Part B ATI PDF Rules',
    evaluate: (ret, comp) =>
      (ret.formType === 'ITR-U' || ret.personalInfo.filingSection === '139(8A)' || ret.filing139_8A.applicable) &&
      (comp.totalIncome < 0 || comp.netPayableOrRefund < 0),
  },
  {
    id: 'RULE-VER-012',
    forms: ALL_FORMS,
    category: 'A',
    schedule: 'Verification',
    scenario: 'Verification Name, Verifier PAN & Place mandatory',
    condition: 'verification.assesseeFullName or verifierPan or place empty',
    message: 'Complete Verification block (Signatory Name, Verifier PAN, and Place) before export.',
    consequence: 'Category A: Return cannot be uploaded.',
    sourcePage: 'Verification Sheet Rules',
    evaluate: (ret) =>
      !(ret.verification.assesseeFullName || '').trim() ||
      !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test((ret.verification.verifierPan || '').trim().toUpperCase()) ||
      !(ret.verification.place || '').trim(),
  },
  // CATEGORY B: 139(9) Defective Return Warnings
  {
    id: 'RULE-1399-B01',
    forms: ['ITR-3', 'ITR-5', 'ITR-6', 'ITR-7'],
    category: 'B',
    schedule: 'Audit / Part A General',
    scenario: 'Turnover exceeds Sec 44AB / 10B threshold without Audit Details & UDIN',
    condition: 'turnoverGross > 1,00,00,000 without liable44AB + auditUdin',
    message: 'Gross turnover > Rs. 1 Crore (or 44AB flagged) without Form 3CA/3CB-3CD UDIN & Audit Date.',
    consequence: 'Category B Warning: Return is uploadable, but taxpayer is warned of a possible Sec 139(9) defect notice.',
    sourcePage: 'CBDT Defect Rules Sec 139(9) p.18',
    evaluate: (ret) =>
      (ret.pgbp.turnoverGross > 10000000 || ret.auditDetails.liable44AB) &&
      !(ret.auditDetails.udin && ret.auditDetails.udin.length >= 12),
  },
  {
    id: 'RULE-1399-B02',
    forms: ['ITR-3', 'ITR-5', 'ITR-6'],
    category: 'B',
    schedule: 'Balance Sheet & P&L',
    scenario: 'Income from Business declared without Balance Sheet / P&L totals',
    condition: 'pgbpNetIncome > 0 and balanceSheetTotal === 0 and netProfitBooks === 0',
    message: 'Business income reported in Schedule BP without corresponding Balance Sheet / P&L entries.',
    consequence: 'Category B Warning: Potential Sec 139(9) defective return notice for incomplete Financial Statements.',
    sourcePage: 'ITR-3 p.42 / ITR-5 p.49 / ITR-6 p.47',
    evaluate: (ret, comp) =>
      ret.formType !== 'ITR-4' &&
      comp.pgbpNetIncome > 0 &&
      (ret.pgbp.balanceSheetTotal || 0) === 0 &&
      (ret.pgbp.netProfitBooks || 0) === 0,
  },
  {
    id: 'RULE-1399-B03',
    forms: ['ITR-3', 'ITR-4', 'ITR-5'],
    category: 'B',
    schedule: 'Part A General / Form 10-IEA',
    scenario: 'Old Regime opted by Business taxpayer without Form 10-IEA reference',
    condition: 'regimeOpted === "Old" and form10IeaAckNo blank',
    message: 'Taxpayer having PGBP income opted out of default New Regime (115BAC) without quoting Form 10-IEA Ack No.',
    consequence: 'Category B Warning: CPC may process return under default New Regime unless Form 10-IEA was filed on time.',
    sourcePage: 'ITR-3 / ITR-4 Validation PDF',
    evaluate: (ret) =>
      (ret.formType === 'ITR-3' || ret.formType === 'ITR-4') &&
      ret.personalInfo.regimeOpted === 'Old' &&
      !(ret.personalInfo.form10IeaAckNo || '').trim(),
  },
  {
    id: 'RULE-1399-B04',
    forms: ALL_FORMS,
    category: 'B',
    schedule: 'Taxes Paid / TDS',
    scenario: 'Self-Assessment / Net Tax Payable balance remaining unpaid',
    condition: 'netPayableOrRefund > 0',
    message: 'Net tax payable of positive amount remains; Challan 280 must be paid before e-Filing to avoid 139(9) defect.',
    consequence: 'Category B Warning: Return may be treated as defective u/s 139(9) if Self-Assessment Tax + Interest remains unpaid.',
    sourcePage: 'All Forms Part B-TTI Rules',
    evaluate: (_ret, comp) => comp.netPayableOrRefund > 100,
  },
  // CATEGORY D: Disallowance Warnings
  {
    id: 'RULE-DIS-D01',
    forms: IND_HUF,
    category: 'D',
    schedule: 'Chapter VI-A / Schedule S',
    scenario: 'Chapter VI-A deductions entered under New Regime (115BAC)',
    condition: 'regimeOpted === "New" and (80C + 80D + 80G + 80TTA > 0)',
    message: 'Deductions u/s 80C/80D/80G/80TTA are populated while New Regime (115BAC) is selected.',
    consequence: 'Category D Warning: Non-115BAC Chapter VI-A claims (except 80CCD(2)) will be disallowed at CPC processing u/s 143(1).',
    sourcePage: 'ITR-1 p.16 / ITR-2 p.38',
    evaluate: (ret) =>
      ret.personalInfo.regimeOpted === 'New' &&
      (ret.deductionsVia.sec80C +
        ret.deductionsVia.sec80D +
        ret.deductionsVia.sec80G +
        ret.deductionsVia.sec80TTA +
        ret.deductionsVia.sec80TTB >
        0),
  },
  {
    id: 'RULE-DIS-D02',
    forms: ['ITR-2', 'ITR-3', 'ITR-5', 'ITR-6'],
    category: 'D',
    schedule: 'Schedule FSI / TR_FA',
    scenario: 'Foreign Tax Credit claimed in TR without Form 67 note',
    condition: 'foreignIncomeFsi > 0 without TR relief verified',
    message: 'Foreign Income (FSI) entered — verify Form 67 is filed on portal before Sec 139(1)/139(4) due date.',
    consequence: 'Category D Warning: Foreign Tax Credit u/s 90/91 may be disallowed unless Form 67 accompanies the return.',
    sourcePage: 'ITR-2 / ITR-3 / ITR-6 FSI Rules',
    evaluate: (ret) => (ret.corporateAndTrust.foreignIncomeFsi || 0) > 0,
  },
  {
    id: 'RULE-DIS-D03',
    forms: ['ITR-2', 'ITR-3', 'ITR-4'],
    category: 'D',
    schedule: 'Schedule AL',
    scenario: 'Total Income exceeds Rs. 1 Crore requiring Schedule AL disclosures',
    condition: 'totalIncome > 1,00,00,000 and alImmovableAssets + alMovableAssets === 0',
    message: 'Total Income exceeds threshold without Assets & Liabilities values in Schedule AL.',
    consequence: 'Category D Warning: Incomplete Schedule AL disclosure may trigger compliance mismatch notice.',
    sourcePage: 'ITR-2 p.44 / ITR-3 p.61',
    evaluate: (ret, comp) =>
      (ret.formType === 'ITR-2' || ret.formType === 'ITR-3') &&
      comp.totalIncome > 10000000 &&
      (ret.corporateAndTrust.alImmovableAssets || 0) + (ret.corporateAndTrust.alMovableAssets || 0) === 0,
  },
  {
    id: 'RULE-DIS-D04',
    forms: ['ITR-2', 'ITR-3', 'ITR-5', 'ITR-6'],
    category: 'D',
    schedule: 'Schedule 112A',
    scenario: 'LTCG 112A entered manually without ISIN-level Schedule 112A breakdown',
    condition: 'ltcg112A_computed > 0 and schedule112ARows.length === 0',
    message: 'Aggregate 112A gain present without ISIN-wise rows in Schedule 112A.',
    consequence: 'Category D Warning: 112A grandfathering / STT relief may be disallowed without scrip-level rows.',
    sourcePage: 'ITR-2 p.24 / ITR-3 p.36',
    evaluate: (ret) =>
      (ret.capitalGains.ltcg112A_computed || 0) > 0 && ret.capitalGains.schedule112ARows.length === 0,
  },
  {
    id: 'RULE-REV-234I',
    forms: ['ITR-1', 'ITR-2', 'ITR-4'],
    category: 'B',
    schedule: 'Part B-TTI / Taxes Paid',
    scenario: 'Revised Return u/s 139(5) — Sec 234-I Fee verification',
    condition: 'filingSection === "139(5)" and revisedReturn234IFee undefined',
    message: 'Revised Return u/s 139(5) selected: verify applicable Sec 234-I late revised-return fee (D10a / 13da / D11a).',
    consequence: 'Category B Warning: Confirm Sec 234-I fee computation before uploading revised return.',
    sourcePage: 'ITR-1 D10a / ITR-2 13da / ITR-4 D11a Blank Format AY 2026-27',
    evaluate: (ret) =>
      ret.personalInfo.filingSection === '139(5)' &&
      ret.personalInfo.revisedReturn234IFee === undefined,
  },
  {
    id: 'RULE-BUYBACK-46A',
    forms: ['ITR-2', 'ITR-3', 'ITR-5', 'ITR-6'],
    category: 'D',
    schedule: 'Schedule OS / CG',
    scenario: 'Share Buyback Deemed Dividend u/s 2(22)(f) vs Sec 46A Capital Loss',
    condition: 'buybackDeemedDividend > 0 without buybackLoss46A OR vice versa',
    message: 'Buyback Deemed Dividend u/s 2(22)(f) in Schedule OS should align with cost/loss claim u/s 46A in Schedule CG.',
    consequence: 'Category D Warning: Ensure share buyback cost of acquisition is claimed as Capital Loss u/s 46A (with nil consideration).',
    sourcePage: 'ITR-2 / ITR-3 / ITR-5 / ITR-6 Blank Format AY 2026-27',
    evaluate: (ret) =>
      ((ret.otherSources.buybackDeemedDividend || 0) > 0 && ret.capitalGains.buybackLoss46A === undefined) ||
      ((ret.capitalGains.buybackLoss46A || 0) > 0 && (ret.otherSources.buybackDeemedDividend || 0) === 0),
  },
  // Portal-Only Gap Rules (cannot be verified offline without e-Filing database)
  {
    id: 'RULE-PORTAL-GAP-01',
    forms: ALL_FORMS,
    category: 'B',
    schedule: 'Taxes Paid (Schedule IT)',
    scenario: 'Live OLTAS / e-Pay Tax CIN Challan Verification',
    condition: 'Requires incometax.gov.in server database lookup',
    message: 'BSR Code & Challan Serial authenticity against OLTAS/e-Pay Tax requires portal verification at upload.',
    consequence: 'Portal-Only Gap: Documented in Gap Register; tax credit verified upon portal upload.',
    sourcePage: 'CBDT Portal-Only Validation Rules',
    portalOnlyGap: true,
    evaluate: (ret) => ret.advanceAndSelfTaxRows.length > 0,
  },
  {
    id: 'RULE-PORTAL-GAP-02',
    forms: ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4'],
    category: 'B',
    schedule: 'Part A General',
    scenario: 'PAN-Aadhaar Live Linkage Check',
    condition: 'Requires UIDAI / CBDT live portal registry check',
    message: 'PAN operative status & Aadhaar seeding status are checked live by incometax.gov.in upon JSON upload.',
    consequence: 'Portal-Only Gap: Verify Aadhaar link on e-Filing portal before manual JSON upload.',
    sourcePage: 'CBDT Portal-Only Validation Rules',
    portalOnlyGap: true,
    evaluate: () => false,
  },
];

export function evaluateReturnValidationRules(
  ret: CanonicalItrReturnRecord,
  computed: CanonicalComputedTaxSummary
): {
  findings: CbdtValidationFinding[];
  blockingErrors: CbdtValidationFinding[];
  defectWarnings: CbdtValidationFinding[];
  disallowanceWarnings: CbdtValidationFinding[];
  portalGapCount: number;
  canExportFinalJson: boolean;
} {
  const applicableRules = CBDT_VALIDATION_RULES.filter((r) => r.forms.includes(ret.formType));
  const findings: CbdtValidationFinding[] = [];

  for (const rule of applicableRules) {
    if (rule.evaluate(ret, computed)) {
      findings.push({
        ruleId: rule.id,
        form: ret.formType,
        category: rule.category,
        schedule: rule.schedule,
        scenario: rule.scenario,
        message: rule.message,
        consequence: rule.consequence,
        sourcePage: rule.sourcePage,
        portalOnlyGap: rule.portalOnlyGap,
      });
    }
  }

  const blockingErrors = findings.filter((f) => f.category === 'A');
  const defectWarnings = findings.filter((f) => f.category === 'B');
  const disallowanceWarnings = findings.filter((f) => f.category === 'D');

  return {
    findings,
    blockingErrors,
    defectWarnings,
    disallowanceWarnings,
    portalGapCount: applicableRules.filter((r) => r.portalOnlyGap).length,
    canExportFinalJson: blockingErrors.length === 0,
  };
}

export function getValidationCoverageReport(formId: CanonicalItrFormId) {
  const rules = CBDT_VALIDATION_RULES.filter((r) => r.forms.includes(formId));
  const offlineExecutable = rules.filter((r) => !r.portalOnlyGap);
  const portalOnly = rules.filter((r) => r.portalOnlyGap);
  const spec = OFFICIAL_ITR_FORMS_CATALOG[formId];

  return {
    formId,
    validationPdfPages: spec.validationPdfPages,
    totalCatalogedRules: rules.length,
    offlineExecutableCount: offlineExecutable.length,
    portalOnlyGapCount: portalOnly.length,
    categoryACount: offlineExecutable.filter((r) => r.category === 'A').length,
    categoryBCount: offlineExecutable.filter((r) => r.category === 'B').length,
    categoryDCount: offlineExecutable.filter((r) => r.category === 'D').length,
    coverageNote: `Executed rules cover ${offlineExecutable.length} statutory & schema validations offline; ${portalOnly.length} live portal database rules (OLTAS CIN, PAN-Aadhaar) are transparently flagged as Portal-Only Gaps.`,
  };
}
