/**
 * Exhaustive 28-Step Accounting Pipeline, Multi-Entity Presentation Framework,
 * and Voucher-to-Final-Accounts 15-Point Accounting Treatment Engine.
 */

import {
  AccountGroup,
  AccountingReconEntry,
  AccountingVoucher,
  BankStatementLine,
  ClientMaster,
  Deductor,
  FixedAssetItem,
  LedgerAccount,
  Msme43bhItem,
  VoucherEntryNature,
} from '../types';
import { FinancialStatementsResult } from './accountingEngine';

export type EntityAccountingFrameworkId =
  | 'Sole Proprietorship'
  | 'Partnership Firm'
  | 'LLP'
  | 'Private Limited Company'
  | 'Public Limited Company'
  | 'Trust / Society'
  | 'Other Entities';

export interface EntityAccountingFrameworkMeta {
  id: EntityAccountingFrameworkId;
  shortLabel: string;
  governingStatute: string;
  accountingStandards: string;
  statementFormatTitle: string;
  equitySectionTitle: string;
  surplusTransferTitle: string;
  appropriationLabels: string[];
  significantAccountingPolicies: string[];
  mandatorySchedules: string[];
}

export const ACCOUNTING_ENTITY_FRAMEWORKS: Record<
  EntityAccountingFrameworkId,
  EntityAccountingFrameworkMeta
> = {
  'Sole Proprietorship': {
    id: 'Sole Proprietorship',
    shortLabel: 'Sole Proprietorship',
    governingStatute: 'ICAI Technical Guide on Financial Statements of Non-Corporate Entities',
    accountingStandards: 'Accounting Standards (AS 1 to AS 29 as applicable to Level II/III/IV NCE)',
    statementFormatTitle: 'Trading, Profit & Loss Account and Balance Sheet (Proprietorship)',
    equitySectionTitle: "Proprietor's Capital Account",
    surplusTransferTitle: "Net Profit / (Loss) transferred to Proprietor's Capital A/c",
    appropriationLabels: [
      'Opening Capital Balance',
      'Add: Fresh Capital Introduced',
      'Add / Less: Net Profit / (Loss) from P&L',
      'Less: Personal Drawings & Income Tax Paid',
    ],
    significantAccountingPolicies: [
      'Basis of Accounting: Mercantile / Accrual system of accounting under historical cost convention (AS-1).',
      'Revenue Recognition: Sales and professional receipts recognized upon transfer of risk/rewards or performance completion net of GST (AS-9).',
      'Property, Plant & Equipment: Stated at cost net of accumulated depreciation computed on WDV basis aligned with IT Act Sec 32 / Cl. 33 blocks.',
      'Inventories: Valued at lower of cost (FIFO/Weighted Average) or Net Realizable Value per AS-2.',
      'Statutory Compliance: MSME creditors tracked for 15/45-day cycle u/s 43B(h); cash expenditure > ₹10,000 screened u/s 40A(3).',
    ],
    mandatorySchedules: [
      'Capital & Drawings Schedule',
      'Fixed Assets & Depreciation Block Schedule',
      'Sundry Debtors & Creditors (incl. MSME) Schedule',
      'Closing Stock Valuation Schedule',
      'Duties, Taxes & GST Reconciliation Schedule',
    ],
  },
  'Partnership Firm': {
    id: 'Partnership Firm',
    shortLabel: 'Partnership Firm',
    governingStatute: 'Indian Partnership Act, 1932 & ICAI Format for Non-Corporate Entities',
    accountingStandards: 'ICAI Accounting Standards (AS) + Sec 40(b) Partner Remuneration Rules',
    statementFormatTitle: 'Trading, P&L Account, Partner Appropriation & Balance Sheet',
    equitySectionTitle: "Partners' Fixed Capital & Current Accounts",
    surplusTransferTitle: 'Divisible Profit transferred to Partners in Profit-Sharing Ratio (PSR)',
    appropriationLabels: [
      'Less: Interest on Partners Capital (Max 12% p.a. u/s 40(b))',
      'Less: Working Partner Remuneration / Salary (Book Profit Tier Cap u/s 40(b))',
      'Balance Divisible Profit Distributed in Agreed PSR',
    ],
    significantAccountingPolicies: [
      'Basis of Preparation: Prepared in accordance with ICAI Guidance Note on Financial Statements of Non-Corporate Entities on accrual basis.',
      'Partner Interest & Remuneration: Provided strictly in terms of registered Partnership Deed and capped u/s 40(b) for tax purposes.',
      'Fixed Assets & Depreciation: Stated at cost less accumulated depreciation; Book vs IT Act Sec 32 timing differences disclosed.',
      'Inventories: Lower of cost or NRV in accordance with AS-2.',
      'MSME & Statutory Compliance: Micro/Small supplier payables monitored u/s 43B(h) (15/45 days) and Sec 194C/194J TDS compliance.',
    ],
    mandatorySchedules: [
      'Partners Capital & Current Account Schedule (Opening, Additions, Interest, Remuneration, Drawings)',
      'Fixed Assets & Depreciation Schedule',
      'Trade Receivables & Trade Payables (MSME 43B(h))',
      'Loans & Borrowings Schedule',
      'Contingent Liabilities & Deed Covenants',
    ],
  },
  LLP: {
    id: 'LLP',
    shortLabel: 'LLP (Form 8 & 11)',
    governingStatute: 'Limited Liability Partnership Act, 2008 & LLP Rules, 2009 (Form 8 Statement of Account & Solvency)',
    accountingStandards: 'ICAI Accounting Standards (AS) for LLPs (Level I–IV Classification)',
    statementFormatTitle: 'LLP Form 8 Statement of Income & Expenditure and Statement of Assets & Liabilities',
    equitySectionTitle: "Partners' Contribution & Reserves",
    surplusTransferTitle: "Surplus / (Deficit) transferred to Partners' Contribution / Reserves",
    appropriationLabels: [
      'Partners Fixed Contribution (per LLP Agreement)',
      'Partners Current / Undrawn Profit Balance',
      'Interest & Remuneration to Designated Partners u/s 40(b)',
    ],
    significantAccountingPolicies: [
      'Basis of Accounting: Statement of Account & Solvency prepared under LLP Act, 2008 on accrual basis.',
      'Contributions: Categorized between Fixed Contribution (Form 3) and Current Account Balances.',
      'Depreciation & PPE: Depreciated over estimated useful lives; Income-tax Act block WDV reconciled separately.',
      'Taxation: Taxed at flat 30% + Surcharge (>₹1Cr) + 4% Cess; Presumptive Sec 44AD not applicable to LLP.',
    ],
    mandatorySchedules: [
      'Partners Contribution & Current Balances Schedule (Form 8 Part B)',
      'Secured & Unsecured Borrowings Schedule',
      'Fixed Assets & Intangible Assets Schedule',
      'Inventories, Trade Receivables & MSME Payables',
      'Statement of Contingent Liabilities & Solvency Declaration',
    ],
  },
  'Private Limited Company': {
    id: 'Private Limited Company',
    shortLabel: 'Private Limited (Sch III)',
    governingStatute: 'Companies Act, 2013 — Schedule III Division I (AS) / Division II (Ind AS)',
    accountingStandards: 'Companies (Accounting Standards) Rules, 2021 (AS 1–29) & CARO 2020 (where applicable)',
    statementFormatTitle: 'Schedule III Statement of Profit & Loss, Balance Sheet & AS-3 Cash Flow',
    equitySectionTitle: 'Shareholders Funds (Share Capital + Reserves & Surplus)',
    surplusTransferTitle: 'Profit / (Loss) for the period transferred to Reserves & Surplus (Note 2)',
    appropriationLabels: [
      'Current Tax Expense & Prior Period Tax',
      'Deferred Tax Charge / (Credit) u/s AS-22 (Note)',
      'Transfer to General Reserve / Retained Earnings',
    ],
    significantAccountingPolicies: [
      'Basis of Preparation: Financial statements prepared under Historical Cost Convention in compliance with Schedule III to Companies Act, 2013.',
      'Use of Estimates: Preparation requires management estimates for useful lives (Sch II), doubtful debts, and tax provisions.',
      'Property, Plant & Equipment: Stated at cost less depreciation as per Schedule II useful lives (AS-10).',
      'Deferred Tax (AS-22): Recognized for timing differences between Book Depreciation and Income Tax WDV depreciation.',
      'MSME Disclosures: Principal and interest due beyond 45 days u/s 22 of MSMED Act, 2006 disclosed separately in Trade Payables Note.',
    ],
    mandatorySchedules: [
      'Note 1: Share Capital & Shareholding Pattern (>5% & Promoters)',
      'Note 2: Reserves & Surplus Reconciliation',
      'Note 3–5: Borrowings, Trade Payables Ageing (MSME vs Others) & Statutory Liabilities',
      'Note 6–11: PPE & Intangibles Gross/Net Block, Inventories, Trade Receivables Ageing, Cash & Loans',
      'Note 12–18: Revenue, Other Income, COGS, Employee Benefits, Finance Costs, Depreciation & Ratios',
    ],
  },
  'Public Limited Company': {
    id: 'Public Limited Company',
    shortLabel: 'Public Limited (Ind AS / Sch III)',
    governingStatute: 'Companies Act, 2013 Schedule III Division II (Ind AS) & SEBI (LODR) Regulations',
    accountingStandards: 'Ind AS (1, 2, 7, 12, 16, 19, 37, 109, 115, 116) & CARO 2020',
    statementFormatTitle: 'Ind AS Schedule III Financial Statements, SOCIE & Cash Flow Statement',
    equitySectionTitle: 'Equity Share Capital & Other Equity (SOCIE)',
    surplusTransferTitle: 'Total Comprehensive Income transferred to Retained Earnings / Other Equity',
    appropriationLabels: [
      'Current Income Tax & Deferred Tax (Ind AS 12)',
      'Other Comprehensive Income (OCI)',
      'Interim / Proposed Dividend & Transfer to Reserves',
    ],
    significantAccountingPolicies: [
      'Statement of Compliance: Financial statements comply in all material respects with Ind AS notified under Section 133 of Companies Act, 2013.',
      'Revenue Recognition (Ind AS 115): Measured at transaction price upon satisfaction of performance obligations.',
      'Financial Instruments & Expected Credit Loss (Ind AS 109): Trade receivables measured with lifetime ECL provisioning.',
      'Leases (Ind AS 116): Right-of-Use assets and Lease Liabilities recognized on Balance Sheet.',
    ],
    mandatorySchedules: [
      'Statement of Changes in Equity (SOCIE)',
      'PPE, ROU Assets & Capital Work-in-Progress Ageing',
      'Trade Receivables & Payables Ageing Schedules (MSME & Disputed)',
      'Analytical Financial Ratios (Current, Debt-Equity, DSCR, ROE, Inventory/Receivables Turnover)',
      'Related Party Disclosures (Ind AS 24) & Contingent Liabilities (Ind AS 37)',
    ],
  },
  'Trust / Society': {
    id: 'Trust / Society',
    shortLabel: 'Trust / Society (Sec 11 / NPO)',
    governingStatute: 'Indian Trusts Act / Societies Registration Act, 1860 & Income-tax Act (Sec 11–13 / Form 10B/10BB)',
    accountingStandards: 'ICAI Technical Guide on Accounting for Not-for-Profit Organisations (NPOs)',
    statementFormatTitle: 'Receipts & Payments A/c, Income & Expenditure A/c and Corpus Balance Sheet',
    equitySectionTitle: 'Corpus Fund, Earmarked Funds & General Fund',
    surplusTransferTitle: 'Excess of Income over Expenditure / (Deficit) transferred to General Fund',
    appropriationLabels: [
      'Capital / Corpus Donations (Sec 11(1)(d)) — Direct to Corpus Fund',
      '85% Charitable Application & Capital Expenditure Utilization',
      'Form 10 / Form 9A Accumulation Reserve (u/s 11(2))',
    ],
    significantAccountingPolicies: [
      'Basis of Accounting: Prepared under ICAI NPO Technical Guide distinguishing Restricted/Earmarked Funds, Corpus Funds, and Unrestricted General Funds.',
      'Voluntary Contributions: General donations credited to Income & Expenditure A/c; Corpus donations with specific written direction credited directly to Corpus Fund.',
      'Application of Income: Both revenue charitable expenses and qualifying capital expenditure for objects are tracked for the statutory 85% application test.',
      'Investments: Surplus trust funds invested strictly in Sec 11(5) / Cl. 350 specified modes.',
    ],
    mandatorySchedules: [
      'Corpus Fund & Earmarked Endowment Fund Schedule',
      'Schedule of 85% Application & Form 10 Accumulations',
      'Schedule of Sec 11(5) Investments & Bank Balances',
      'Fixed Assets Utilized for Charitable Objects Schedule',
    ],
  },
  'Other Entities': {
    id: 'Other Entities',
    shortLabel: 'AOP / BOI / Co-op / Other',
    governingStatute: 'Respective Cooperative / AOP / Society Statute & ICAI General Purpose Framework',
    accountingStandards: 'ICAI Accounting Standards & Applicable State Co-operative Audit Rules',
    statementFormatTitle: 'Income & Expenditure / P&L Statement and Balance Sheet',
    equitySectionTitle: 'Members Share Capital, Statutory Reserves & Surplus',
    surplusTransferTitle: 'Net Surplus transferred to Statutory Reserve / Members Appropriation',
    appropriationLabels: [
      'Mandatory Transfer to Statutory Reserve Fund (typically 25% for Co-ops)',
      'Education / Welfare Fund Contribution',
      'Balance Carried Forward to Surplus Reserve',
    ],
    significantAccountingPolicies: [
      'Basis of Preparation: Accrual basis financial statements aligned with applicable Co-operative / AOP regulations.',
      'Revenue & Member Dues: Recognized over service period or realization basis where statutory rules mandate.',
      'Statutory Reserves: Appropriated prior to distribution of surplus to members.',
    ],
    mandatorySchedules: [
      'Members Capital / Contribution Schedule',
      'Reserve Funds & Statutory Appropriations',
      'Loans, Advances & Fixed Assets Schedule',
      'Taxation & Deduction Claimed Schedule (Sec 80P / AOP rules)',
    ],
  },
};

export const ACCOUNTING_28_STEP_DEFINITIONS: Array<{
  stepNo: number;
  phase: '1. Data & Opening' | '2. Ledgers & Reconciliation' | '3. Adjustments & Taxes' | '4. Final Accounts & Sign-off';
  title: string;
  targetTab: string;
  requirement: string;
}> = [
  { stepNo: 1, phase: '1. Data & Opening', title: 'Collect Opening Balances & Prior Audited FS', targetTab: 'masters', requirement: 'Opening Dr/Cr balances loaded in Chart of Accounts' },
  { stepNo: 2, phase: '1. Data & Opening', title: 'Import Bank Statements, Tally/Zoho Data & Source Docs', targetTab: 'integrations', requirement: 'Bank/ERP/TB batch imported or COA initialized' },
  { stepNo: 3, phase: '1. Data & Opening', title: 'Verify & Authorize Accounting Vouchers', targetTab: 'vouchers', requirement: 'All vouchers balanced (Dr = Cr) & approved' },
  { stepNo: 4, phase: '1. Data & Opening', title: 'Classify Ledgers & Account Groups (Sch III / NCE)', targetTab: 'masters', requirement: 'Ledgers mapped to Asset/Liability/Equity/Income/Expense' },
  { stepNo: 5, phase: '1. Data & Opening', title: 'Prepare Journal Vouchers (JVs) for Non-Cash Items', targetTab: 'vouchers', requirement: 'JVs recorded for accruals, transfers & corrections' },
  { stepNo: 6, phase: '1. Data & Opening', title: 'Record Year-End Adjustment & Rectification Entries', targetTab: 'workbench', requirement: 'Maker-Checker adjustment entries reviewed' },
  { stepNo: 7, phase: '2. Ledgers & Reconciliation', title: 'Verify Debit & Credit Equality Across All Books', targetTab: 'statements', requirement: 'Unbalanced voucher or TB variance = ₹ 0' },
  { stepNo: 8, phase: '2. Ledgers & Reconciliation', title: 'Compile Cash, Bank, Sales, Purchase & Note Registers', targetTab: 'proforma_books', requirement: 'Day books & sub-registers verified' },
  { stepNo: 9, phase: '2. Ledgers & Reconciliation', title: 'Perform Bank Reconciliation Statement (BRS)', targetTab: 'legacy', requirement: 'Bank statement lines matched against book vouchers' },
  { stepNo: 10, phase: '2. Ledgers & Reconciliation', title: 'Reconcile Sundry Debtors & Creditors (incl. MSME 43B(h))', targetTab: 'statements', requirement: 'Receivables/Payables & 15/45-day MSME cycle checked' },
  { stepNo: 11, phase: '2. Ledgers & Reconciliation', title: 'Reconcile Closing Stock & Inventory Valuation (AS-2)', targetTab: 'statements', requirement: 'Opening/Closing Stock valued at lower of Cost or NRV' },
  { stepNo: 12, phase: '2. Ledgers & Reconciliation', title: 'Verify Loans, Deposits & Advances Schedule', targetTab: 'statements', requirement: 'Secured/Unsecured loans & staff/vendor advances confirmed' },
  { stepNo: 13, phase: '3. Adjustments & Taxes', title: 'Verify Fixed Assets Additions (<180d / >=180d) & Deletions', targetTab: 'assets_dep', requirement: 'Fixed Assets register & put-to-use dates recorded' },
  { stepNo: 14, phase: '3. Adjustments & Taxes', title: 'Calculate Book Dep (Sch II) vs IT Tax Dep (Sec 32 / Cl.33)', targetTab: 'assets_dep', requirement: 'Dual depreciation & AS-22 Deferred Tax computed' },
  { stepNo: 15, phase: '3. Adjustments & Taxes', title: 'Record Provisions, Gratuity & Statutory Accruals', targetTab: 'workbench', requirement: 'Audit fee, bonus, warranty & tax provisions created' },
  { stepNo: 16, phase: '3. Adjustments & Taxes', title: 'Account for Outstanding Expenses (Year-End Accrual)', targetTab: 'vouchers', requirement: 'Unpaid March utility, rent & salary expenses accrued' },
  { stepNo: 17, phase: '3. Adjustments & Taxes', title: 'Adjust Prepaid Expenses & Unexpired Insurance/AMC', targetTab: 'workbench', requirement: 'Next-period portion deferred to Prepaid Current Assets' },
  { stepNo: 18, phase: '3. Adjustments & Taxes', title: 'Verify Statutory Liabilities (PF, ESI, PT, Income Tax)', targetTab: 'statements', requirement: 'Duties & Taxes payable ledgers tallied to challans' },
  { stepNo: 19, phase: '3. Adjustments & Taxes', title: 'Reconcile GST Output/Input (GSTR-3B/2B) & TDS (26AS/26Q)', targetTab: 'workbench', requirement: 'Cross-suite GST & TDS variance resolved' },
  { stepNo: 20, phase: '4. Final Accounts & Sign-off', title: 'Compile Final Adjusted Trial Balance', targetTab: 'statements', requirement: 'Closing Trial Balance Dr = Cr verified' },
  { stepNo: 21, phase: '4. Final Accounts & Sign-off', title: 'Prepare Trading Account (COGS & Gross Profit)', targetTab: 'statements', requirement: 'Gross Sales, Opening Stock, Purchases, Direct Exp & Closing Stock' },
  { stepNo: 22, phase: '4. Final Accounts & Sign-off', title: 'Prepare Profit & Loss / Income & Expenditure Account', targetTab: 'statements', requirement: 'Indirect revenue, operating expenses & Net Profit/Surplus' },
  { stepNo: 23, phase: '4. Final Accounts & Sign-off', title: 'Prepare Balance Sheet (Assets = Equity & Liabilities)', targetTab: 'statements', requirement: 'Main Sheet balanced with Net Profit/Loss transfer' },
  { stepNo: 24, phase: '4. Final Accounts & Sign-off', title: 'Prepare AS-3 Cash Flow Statement (Indirect Method)', targetTab: 'statements', requirement: 'Operating (PBT + Non-Cash + WC), Investing & Financing reconciled' },
  { stepNo: 25, phase: '4. Final Accounts & Sign-off', title: 'Prepare Notes to Accounts & Significant Accounting Policies', targetTab: 'statements', requirement: 'Entity-specific Notes 1–18 & Contingent Liabilities attached' },
  { stepNo: 26, phase: '4. Final Accounts & Sign-off', title: 'Prepare Supporting Schedules (Fixed Assets, Inventory, Debtors, Creditors, Loans, Capital, Statutory)', targetTab: 'statements', requirement: 'All sub-schedules linked from Main Sheet' },
  { stepNo: 27, phase: '4. Final Accounts & Sign-off', title: 'Run Financial Statement Validation Controls', targetTab: 'statements', requirement: 'Zero suspense balance, TB balanced, BS balanced' },
  { stepNo: 28, phase: '4. Final Accounts & Sign-off', title: 'Final Reconciliation, Scrutiny Sign-off & XML/Excel Export', targetTab: 'statements', requirement: 'Ready for Statutory Audit / Tax Audit 3CD / ITR Filing' },
];

export interface PipelineStepEvaluation {
  stepNo: number;
  phase: string;
  title: string;
  targetTab: string;
  requirement: string;
  status: 'Complete' | 'In Progress' | 'Action Required';
  liveMetric: string;
}

export function evaluate28StepAccountingPipeline(params: {
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  vouchers: AccountingVoucher[];
  fixedAssets: FixedAssetItem[];
  msmeEntries: Msme43bhItem[];
  bankLines: BankStatementLine[];
  legacyRecon: AccountingReconEntry[];
  financials: FinancialStatementsResult;
  importCount: number;
}): {
  steps: PipelineStepEvaluation[];
  completedCount: number;
  totalSteps: number;
  completionPct: number;
} {
  const {
    ledgers,
    groups,
    vouchers,
    fixedAssets,
    msmeEntries,
    bankLines,
    legacyRecon,
    financials,
    importCount,
  } = params;

  const activeVouchers = vouchers.filter((v) => v.status !== 'Cancelled');
  const draftVouchers = activeVouchers.filter((v) => v.status === 'Draft');
  const hasOpening = ledgers.some((l) => (l.openingBalance || 0) > 0);
  const hasLedgers = ledgers.length > 0;
  const hasVouchers = activeVouchers.length > 0;
  const suspenseRow = financials.trialBalance.find((r) => /suspense|unclassified/i.test(r.ledgerName));
  const suspenseOpen = suspenseRow ? Math.abs(suspenseRow.closingDr - suspenseRow.closingCr) : 0;
  const jvCount = activeVouchers.filter((v) => v.voucherType === 'Journal').length;
  const adjCount = activeVouchers.filter((v) => v.entryNature && v.entryNature !== 'Standard Transaction').length;
  const unmatchedBank = bankLines.filter((b) => b.reconStatus === 'Unmatched').length;
  const matchedBank = bankLines.filter((b) => b.reconStatus !== 'Unmatched').length;
  const msmeRiskCount = msmeEntries.filter((m) => !m.paymentDate && m.dueDate).length;
  const hasInvLedger = ledgers.some((l) => /(inventory|stock)/i.test(l.name));
  const hasLoanLedger = ledgers.some((l) => /(loan|borrowing|advance)/i.test(l.name));
  const hasStatLedger = ledgers.some((l) => /(gst|tds|duties|pf|esi|tax)/i.test(l.name));

  const statusMap: Record<number, { status: PipelineStepEvaluation['status']; metric: string }> = {
    1: {
      status: hasOpening || hasLedgers ? 'Complete' : 'Action Required',
      metric: hasOpening
        ? `Op Dr ₹${Math.round(financials.totalOpeningDr).toLocaleString('en-IN')}`
        : `${ledgers.length} ledgers`,
    },
    2: {
      status: importCount > 0 || hasLedgers ? 'Complete' : 'Action Required',
      metric: importCount > 0 ? `${importCount} ERP/TB batch(es)` : hasLedgers ? 'COA Seeded' : 'No imports yet',
    },
    3: {
      status: hasVouchers && draftVouchers.length === 0 ? 'Complete' : hasVouchers ? 'In Progress' : 'Action Required',
      metric: `${activeVouchers.length} vouchers (${draftVouchers.length} draft)`,
    },
    4: {
      status: hasLedgers && groups.length > 0 ? 'Complete' : 'Action Required',
      metric: `${groups.length} groups · ${ledgers.length} ledgers`,
    },
    5: {
      status: jvCount > 0 ? 'Complete' : hasVouchers ? 'In Progress' : 'Action Required',
      metric: `${jvCount} Journal Vouchers`,
    },
    6: {
      status: adjCount > 0 ? 'Complete' : hasVouchers ? 'In Progress' : 'Action Required',
      metric: `${adjCount} tagged adjustment/closing JVs`,
    },
    7: {
      status: hasLedgers && financials.trialBalanced ? 'Complete' : 'Action Required',
      metric: financials.trialBalanced ? 'Dr = Cr Verified' : 'Mismatch detected',
    },
    8: {
      status: hasVouchers ? 'Complete' : 'Action Required',
      metric: `${activeVouchers.length} Day Book entries`,
    },
    9: {
      status: bankLines.length > 0 && unmatchedBank === 0 ? 'Complete' : bankLines.length > 0 || legacyRecon.length > 0 ? 'In Progress' : 'Action Required',
      metric: bankLines.length > 0 ? `${matchedBank} matched / ${unmatchedBank} pending` : `${legacyRecon.length} legacy rows`,
    },
    10: {
      status: msmeRiskCount === 0 && hasLedgers ? 'Complete' : msmeEntries.length > 0 ? 'In Progress' : hasLedgers ? 'Complete' : 'Action Required',
      metric: `${msmeEntries.length} MSME tracked (${msmeRiskCount} open)`,
    },
    11: {
      status: hasInvLedger || financials.costOfGoodsSold > 0 ? 'Complete' : hasLedgers ? 'In Progress' : 'Action Required',
      metric: `COGS ₹${Math.round(financials.costOfGoodsSold).toLocaleString('en-IN')}`,
    },
    12: {
      status: hasLoanLedger ? 'Complete' : hasLedgers ? 'In Progress' : 'Action Required',
      metric: hasLoanLedger ? 'Loans/Advances mapped' : 'Verify if applicable',
    },
    13: {
      status: fixedAssets.length > 0 ? 'Complete' : hasLedgers ? 'In Progress' : 'Action Required',
      metric: `${fixedAssets.length} Asset Block(s)`,
    },
    14: {
      status: fixedAssets.length > 0 || financials.depreciationExpenseTotal > 0 ? 'Complete' : 'In Progress',
      metric: `Dep ₹${Math.round(financials.depreciationExpenseTotal).toLocaleString('en-IN')}`,
    },
    15: {
      status: activeVouchers.some((v) => v.entryNature === 'Provision / Accrual') ? 'Complete' : 'In Progress',
      metric: 'Accruals & Provisions review',
    },
    16: {
      status: activeVouchers.some((v) => /outstanding|payable|accru/i.test(v.narration)) ? 'Complete' : 'In Progress',
      metric: 'Year-end expense accruals',
    },
    17: {
      status: activeVouchers.some((v) => /prepaid|unexpired/i.test(v.narration)) ? 'Complete' : 'In Progress',
      metric: 'Prepaid deferral check',
    },
    18: {
      status: hasStatLedger ? 'Complete' : 'Action Required',
      metric: hasStatLedger ? 'Statutory ledgers active' : 'No tax ledgers',
    },
    19: {
      status: hasStatLedger && hasVouchers ? 'Complete' : 'In Progress',
      metric: 'GSTR-2B & 26AS Cross-Check',
    },
    20: {
      status: hasLedgers && financials.trialBalanced ? 'Complete' : 'Action Required',
      metric: `Closing ₹${Math.round(financials.totalClosingDr).toLocaleString('en-IN')}`,
    },
    21: {
      status: hasLedgers ? 'Complete' : 'Action Required',
      metric: `GP ₹${Math.round(financials.grossProfitLoss).toLocaleString('en-IN')}`,
    },
    22: {
      status: hasLedgers ? 'Complete' : 'Action Required',
      metric: `Net P&L ₹${Math.round(financials.netProfitLoss).toLocaleString('en-IN')}`,
    },
    23: {
      status: hasLedgers && financials.balanceSheetBalanced ? 'Complete' : 'Action Required',
      metric: financials.balanceSheetBalanced ? 'Assets = Equity+Liab' : 'BS Variance',
    },
    24: {
      status: hasLedgers ? 'Complete' : 'Action Required',
      metric: `Net Cash ₹${Math.round(financials.netCashMovement).toLocaleString('en-IN')}`,
    },
    25: {
      status: hasLedgers ? 'Complete' : 'Action Required',
      metric: 'Policies & Contingent Notes',
    },
    26: {
      status: financials.trialBalance.length > 0 ? 'Complete' : 'Action Required',
      metric: `${financials.trialBalance.length} mapped ledger heads`,
    },
    27: {
      status: hasLedgers && financials.trialBalanced && financials.balanceSheetBalanced && suspenseOpen < 1 ? 'Complete' : 'Action Required',
      metric: suspenseOpen > 0 ? `Suspense ₹${Math.round(suspenseOpen)}` : 'Controls Passed',
    },
    28: {
      status: hasLedgers && financials.trialBalanced && financials.balanceSheetBalanced ? 'Complete' : 'In Progress',
      metric: 'Ready for XML / Excel / Audit',
    },
  };

  const steps: PipelineStepEvaluation[] = ACCOUNTING_28_STEP_DEFINITIONS.map((def) => {
    const info = statusMap[def.stepNo] || { status: 'In Progress', metric: 'Pending' };
    return {
      ...def,
      status: info.status,
      liveMetric: info.metric,
    };
  });

  const completedCount = steps.filter((s) => s.status === 'Complete').length;
  return {
    steps,
    completedCount,
    totalSteps: steps.length,
    completionPct: Math.round((completedCount / steps.length) * 100),
  };
}

export interface VoucherTreatmentDossier {
  description: string;
  date: string;
  entryNature: VoucherEntryNature;
  supportingDocRef: string;
  ledgerClassifications: string[];
  accountingGroups: string[];
  applicableStandard: string;
  debitLines: Array<{ ledgerName: string; amount: number }>;
  creditLines: Array<{ ledgerName: string; amount: number }>;
  amount: number;
  gstTreatment: string;
  tdsTcsImplication: string;
  taxDeductibility: string;
  cashThreshold40A3Alert: boolean;
  financialStatementImpact: string;
  journalFormattedLines: string[];
  treatmentExplanation: string;
}

export function deriveVoucherAccountingTreatment(params: {
  voucher: Pick<
    AccountingVoucher,
    | 'voucherNo'
    | 'voucherType'
    | 'voucherDate'
    | 'referenceNo'
    | 'narration'
    | 'lines'
    | 'totalDebit'
    | 'entryNature'
    | 'supportingDocRef'
    | 'applicableStandard'
    | 'gstTreatment'
    | 'tdsTcsImplication'
    | 'taxDeductibility'
    | 'financialImpactNote'
    | 'treatmentExplanation'
  >;
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  entityFramework?: EntityAccountingFrameworkId;
}): VoucherTreatmentDossier {
  const { voucher, ledgers, groups, entityFramework = 'Private Limited Company' } = params;
  const ledgerById = new Map(ledgers.map((l) => [l.id, l]));
  const ledgerByName = new Map(ledgers.map((l) => [l.name.toLowerCase(), l]));
  const groupById = new Map(groups.map((g) => [g.id, g]));

  const resolvedLedgers = (voucher.lines || []).map((ln) => {
    const matched = ledgerById.get(ln.ledgerId) || ledgerByName.get((ln.ledgerName || '').toLowerCase());
    const grp = matched ? groupById.get(matched.groupId) : undefined;
    return {
      line: ln,
      nature: matched?.nature || 'Unclassified',
      groupName: grp?.name || matched?.nature || 'General',
      isMsme: Boolean(matched?.isMsmeSupplier),
    };
  });

  const ledgerClassifications = Array.from(new Set(resolvedLedgers.map((r) => `${r.line.ledgerName} [${r.nature}]`)));
  const accountingGroups = Array.from(new Set(resolvedLedgers.map((r) => r.groupName)));
  const debitLines = (voucher.lines || [])
    .filter((l) => l.drCr === 'Dr')
    .map((l) => ({ ledgerName: l.ledgerName || 'Debit Account', amount: l.amount || 0 }));
  const creditLines = (voucher.lines || [])
    .filter((l) => l.drCr === 'Cr')
    .map((l) => ({ ledgerName: l.ledgerName || 'Credit Account', amount: l.amount || 0 }));

  const textAll = `${voucher.voucherType} ${voucher.narration} ${(voucher.lines || []).map((l) => l.ledgerName).join(' ')}`.toLowerCase();
  const isCashTouch = (voucher.lines || []).some((l) => /cash/i.test(l.ledgerName) && l.drCr === 'Cr');
  const hasExpenseTouch = resolvedLedgers.some((r) => r.nature === 'Expense');
  const hasAssetPurchase = resolvedLedgers.some((r) => r.nature === 'Asset' && /(machinery|equipment|computer|furniture|building|vehicle|asset)/i.test(r.line.ledgerName));
  const hasGstLine = (voucher.lines || []).some((l) => /gst|cgst|sgst|igst/i.test(l.ledgerName));
  const hasTdsLine = (voucher.lines || []).some((l) => /tds|tcs|194|192/i.test(l.ledgerName));
  const amount = voucher.totalDebit || debitLines.reduce((s, l) => s + l.amount, 0);
  const cashThreshold40A3Alert = isCashTouch && hasExpenseTouch && amount > 10000;

  const entryNature: VoucherEntryNature =
    voucher.entryNature ||
    (/depreciation|amort/i.test(textAll)
      ? 'Depreciation / Amortisation'
      : /impair/i.test(textAll)
      ? 'Impairment Entry'
      : /stock|inventory|closing stock/i.test(textAll)
      ? 'Inventory Valuation'
      : /provision|accrual|outstanding/i.test(textAll)
      ? 'Provision / Accrual'
      : /rectif|correct/i.test(textAll)
      ? 'Correction / Rectification'
      : /revers/i.test(textAll)
      ? 'Reversal Entry'
      : /closing|transfer to p&l|profit & loss/i.test(textAll)
      ? 'Closing Entry'
      : voucher.voucherType === 'Journal'
      ? 'Adjustment Entry'
      : 'Standard Transaction');

  const isIndAs = entityFramework === 'Public Limited Company';
  const defaultStandard = /depreciation|machinery|equipment|fixed asset|ppe/i.test(textAll)
    ? isIndAs ? 'Ind AS 16 (Property, Plant & Equipment)' : 'AS-10 (Property, Plant & Equipment)'
    : /impair/i.test(textAll)
    ? isIndAs ? 'Ind AS 36 (Impairment of Assets)' : 'AS-28 (Impairment of Assets)'
    : /stock|inventory|purchase/i.test(textAll)
    ? isIndAs ? 'Ind AS 2 (Inventories)' : 'AS-2 (Valuation of Inventories)'
    : /sales|revenue|receipt|professional|interest income/i.test(textAll)
    ? isIndAs ? 'Ind AS 115 (Revenue from Contracts)' : 'AS-9 (Revenue Recognition)'
    : /salary|wage|gratuity|bonus|pf|esi/i.test(textAll)
    ? isIndAs ? 'Ind AS 19 (Employee Benefits)' : 'AS-15 (Employee Benefits)'
    : /provision|accrual|contingent/i.test(textAll)
    ? isIndAs ? 'Ind AS 37 (Provisions & Contingent Liabilities)' : 'AS-29 (Provisions & Contingencies)'
    : /tax|deferred|mat/i.test(textAll)
    ? isIndAs ? 'Ind AS 12 (Income Taxes)' : 'AS-22 (Accounting for Taxes on Income)'
    : 'AS-1 (Disclosure of Accounting Policies · Accrual Basis)';

  const defaultGst = hasGstLine
    ? voucher.voucherType === 'Sales' || voucher.voucherType === 'Credit Note'
      ? 'Output GST Liability recognized; report in GSTR-1 / GSTR-3B Table 3.1.'
      : 'Input Tax Credit (ITC) claimed; subject to GSTR-2B match & Sec 16(2)/17(5) eligibility.'
    : voucher.voucherType === 'Sales' || voucher.voucherType === 'Purchase'
    ? 'Verify GST HSN/SAC applicability & exempt/RCM status; no separate GST line posted.'
    : 'Out of scope / Non-GST financial, payroll or settlement entry.';

  const defaultTds = hasTdsLine
    ? 'TDS/TCS ledger credited/debited; verify Challan 281 deposit by 7th of next month & Quarterly 24Q/26Q reporting.'
    : /rent|professional|contract|commission|interest|salary/i.test(textAll) && amount >= 30000
    ? 'Threshold Review: Check Sec 192 / 194C / 194I / 194J / 194H deduction to avoid 30% disallowance u/s 40(a)(ia).'
    : 'No withholding triggered or below threshold; verify aggregate annual party limit.';

  const defaultTaxDeduct = cashThreshold40A3Alert
    ? `DISALLOWABLE ALERT u/s 40A(3): Cash payment ₹${Math.round(amount).toLocaleString('en-IN')} exceeds ₹10,000 daily cash limit.`
    : hasAssetPurchase
    ? 'Capital Expenditure: Disallowed as revenue expense u/s 37(1); eligible for Tax Depreciation u/s 32 / Cl. 33.'
    : resolvedLedgers.some((r) => r.isMsme)
    ? 'MSME Vendor Watch (Sec 43B(h)): Deductible in FY of accrual only if paid within 15 / 45 days.'
    : hasExpenseTouch
    ? 'Allowable business expenditure u/s 37(1) subject to actual payment / TDS compliance u/s 40(a)/43B.'
    : 'Revenue / Balance Sheet settlement (non-expense item).';

  const fsSides: string[] = Array.from(
    new Set(
      resolvedLedgers.map((r) =>
        r.nature === 'Income' || r.nature === 'Expense'
          ? /purchase|direct|stock|sales/i.test(r.line.ledgerName)
            ? 'Trading A/c (Gross Profit)'
            : 'Profit & Loss A/c'
          : 'Balance Sheet (Assets / Equity & Liabilities)'
      )
    )
  );
  if (voucher.lines.some((l) => /cash|bank/i.test(l.ledgerName))) {
    fsSides.push('Cash Flow Statement');
  }

  const journalFormattedLines = [
    ...debitLines.map((d) => `${d.ledgerName} A/c ... Dr.  ₹${Math.round(d.amount).toLocaleString('en-IN')}`),
    ...creditLines.map((c) => `    To ${c.ledgerName} A/c  ₹${Math.round(c.amount).toLocaleString('en-IN')}`),
  ];

  const drNames = debitLines.map((d) => d.ledgerName).join(', ');
  const crNames = creditLines.map((c) => c.ledgerName).join(', ');

  return {
    description: voucher.narration || `${voucher.voucherType} transaction`,
    date: voucher.voucherDate,
    entryNature,
    supportingDocRef: voucher.supportingDocRef || voucher.referenceNo || 'Verify Invoice / Receipt / Working Paper Ref',
    ledgerClassifications,
    accountingGroups,
    applicableStandard: voucher.applicableStandard || defaultStandard,
    debitLines,
    creditLines,
    amount,
    gstTreatment: voucher.gstTreatment || defaultGst,
    tdsTcsImplication: voucher.tdsTcsImplication || defaultTds,
    taxDeductibility: voucher.taxDeductibility || defaultTaxDeduct,
    cashThreshold40A3Alert,
    financialStatementImpact: voucher.financialImpactNote || fsSides.join(' + '),
    journalFormattedLines,
    treatmentExplanation:
      voucher.treatmentExplanation ||
      `${entryNature} under ${entityFramework} framework: Debiting ${drNames} and Crediting ${crNames} for ₹${Math.round(amount).toLocaleString('en-IN')} ensures double-entry equilibrium and accurate reflection across ${fsSides.join(' and ')}.`,
  };
}

export interface DetectedEntityFrameworkResult {
  framework: EntityAccountingFrameworkId;
  confidence: 'High' | 'Medium' | 'Fallback';
  reason: string;
  statementLabel: string;
}

/**
 * Automatically identifies client constitution (Company, LLP, Partnership Firm, Proprietorship, Trust/NPO, Other)
 * from Client Master, PAN 4th character, entity name suffixes, and ledger cues so the wrong statutory
 * format is never forced blindly.
 */
export function detectClientAccountingFramework(params: {
  client?: ClientMaster | null;
  deductors?: Deductor[];
  ledgers?: LedgerAccount[];
  companyNameHint?: string;
}): DetectedEntityFrameworkResult {
  const { client, deductors = [], ledgers = [], companyNameHint = '' } = params;
  const entityTypeRaw = (
    client?.constitutionSubtype ||
    client?.constitution ||
    client?.category ||
    ''
  )
    .toLowerCase()
    .trim();
  const matchedDeductor = deductors.find((d) => !client || d.code === client.code || d.tan === client.tan);
  const deductorNameRaw = (matchedDeductor?.name || '').toLowerCase();
  const nameRaw = (client?.name || companyNameHint || matchedDeductor?.name || '').toLowerCase().trim();
  const pan = (client?.pan || matchedDeductor?.pan || '').toUpperCase().trim();
  const panChar = pan.length === 10 ? pan[3] : '';
  const entityLabel = client?.constitutionSubtype || client?.constitution || client?.category;

  if (entityTypeRaw.includes('public') || (/\b(?:limited|ltd\.?)\b/i.test(nameRaw) && !/\b(?:private|pvt\.?)\b/i.test(nameRaw))) {
    if (entityTypeRaw.includes('public') || (entityTypeRaw.includes('company') && !nameRaw.includes('pvt') && !nameRaw.includes('private'))) {
      return {
        framework: 'Public Limited Company',
        confidence: 'High',
        reason: `Detected Listed / Public Company (${entityLabel || nameRaw})`,
        statementLabel: ACCOUNTING_ENTITY_FRAMEWORKS['Public Limited Company'].statementFormatTitle,
      };
    }
  }

  if (
    entityTypeRaw.includes('private') ||
    entityTypeRaw === 'company' ||
    client?.constitutionCategory === 'COMPANY' ||
    panChar === 'C' ||
    /\b(?:pvt\.?\s*ltd\.?|private\s+limited|opc)\b/i.test(nameRaw) ||
    /\b(?:pvt\.?\s*ltd\.?|private\s+limited)\b/i.test(deductorNameRaw)
  ) {
    return {
      framework: 'Private Limited Company',
      confidence: 'High',
      reason: `Detected Corporate Entity (${entityLabel || (panChar === 'C' ? 'PAN 4th char C' : nameRaw)}) -> Companies Act Schedule III`,
      statementLabel: ACCOUNTING_ENTITY_FRAMEWORKS['Private Limited Company'].statementFormatTitle,
    };
  }

  if (
    entityTypeRaw === 'llp' ||
    client?.constitutionCategory === 'LLP' ||
    entityTypeRaw.includes('limited liability partnership') ||
    /\b(?:llp)\b/i.test(nameRaw)
  ) {
    return {
      framework: 'LLP',
      confidence: 'High',
      reason: `Detected Limited Liability Partnership (${entityLabel || nameRaw}) -> LLP Act Form 8`,
      statementLabel: ACCOUNTING_ENTITY_FRAMEWORKS.LLP.statementFormatTitle,
    };
  }

  if (
    entityTypeRaw === 'firm' ||
    client?.constitutionCategory === 'PARTNERSHIP' ||
    entityTypeRaw.includes('partnership') ||
    (panChar === 'F' && !nameRaw.includes('llp')) ||
    /\b(?:&\s*co\.?|associates|brothers|partners)\b/i.test(nameRaw)
  ) {
    return {
      framework: 'Partnership Firm',
      confidence: panChar === 'F' || entityTypeRaw.includes('firm') ? 'High' : 'Medium',
      reason: `Detected Partnership Firm (${entityLabel || (panChar === 'F' ? 'PAN 4th char F' : nameRaw)}) -> ICAI NCE + Sec 40(b)`,
      statementLabel: ACCOUNTING_ENTITY_FRAMEWORKS['Partnership Firm'].statementFormatTitle,
    };
  }

  if (
    entityTypeRaw.includes('trust') ||
    entityTypeRaw.includes('society') ||
    entityTypeRaw.includes('npo') ||
    client?.constitutionCategory === 'TRUST_INSTITUTION' ||
    (panChar === 'T' && !entityTypeRaw) ||
    /\b(?:trust|foundation|welfare|charitable|society|sangh|mission)\b/i.test(nameRaw)
  ) {
    return {
      framework: 'Trust / Society',
      confidence: 'High',
      reason: `Detected Trust / NPO (${entityLabel || (panChar === 'T' ? 'PAN 4th char T' : nameRaw)}) -> ICAI NPO Receipts/Income-Exp Format`,
      statementLabel: ACCOUNTING_ENTITY_FRAMEWORKS['Trust / Society'].statementFormatTitle,
    };
  }

  if (
    entityTypeRaw.includes('individual') ||
    entityTypeRaw.includes('proprietor') ||
    entityTypeRaw === 'huf' ||
    client?.constitutionCategory === 'INDIVIDUAL' ||
    client?.constitutionCategory === 'HUF' ||
    client?.constitutionCategory === 'PROPRIETORSHIP' ||
    panChar === 'P' ||
    panChar === 'H' ||
    ledgers.some((l) => /proprietor|drawings/i.test(l.name))
  ) {
    return {
      framework: 'Sole Proprietorship',
      confidence: panChar === 'P' || panChar === 'H' || entityTypeRaw ? 'High' : 'Medium',
      reason: `Detected Individual / Proprietorship / HUF (${entityLabel || (panChar ? `PAN 4th char ${panChar}` : 'Capital/Drawings ledgers')})`,
      statementLabel: ACCOUNTING_ENTITY_FRAMEWORKS['Sole Proprietorship'].statementFormatTitle,
    };
  }

  return {
    framework: 'Other Entities',
    confidence: 'Fallback',
    reason: 'Constitution unspecified in Client Master — using General AOP / Other Entity format (review & confirm format).',
    statementLabel: ACCOUNTING_ENTITY_FRAMEWORKS['Other Entities'].statementFormatTitle,
  };
}

export interface FinalisationCheckPoint {
  id: number;
  title: string;
  status: 'Passed' | 'Warning' | 'Failed';
  detail: string;
  varianceAmount: number;
}

/**
 * Strict 14-Point CA Finalisation & Variance Verifier.
 * Never invents forced Balance Sheet plugs; surfaces exact differences for practitioner resolution.
 */
export function evaluate14PointFinalisationVerifier(params: {
  financials: FinancialStatementsResult;
  prevFinancials?: FinancialStatementsResult | null;
  framework: EntityAccountingFrameworkId;
  detectedFramework: EntityAccountingFrameworkId;
  ledgers: LedgerAccount[];
  vouchers: AccountingVoucher[];
  fixedAssets: FixedAssetItem[];
  msmeEntries: Msme43bhItem[];
  unmappedLedgersCount: number;
  fy: string;
}): {
  checks: FinalisationCheckPoint[];
  passedCount: number;
  warningCount: number;
  failedCount: number;
  readyForSignOff: boolean;
} {
  const { financials, prevFinancials, framework, detectedFramework, ledgers, vouchers, fixedAssets, msmeEntries, unmappedLedgersCount, fy } = params;
  const activeVouchers = vouchers.filter((v) => v.status !== 'Cancelled');
  const unbalancedVouchers = activeVouchers.filter((v) => Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)) > 0.5);
  const openingDiff = Math.abs(financials.totalOpeningDr - financials.totalOpeningCr);
  const tbDiff = Math.abs(financials.totalClosingDr - financials.totalClosingCr);
  const bsDiff = Math.abs(financials.totalAssets - financials.totalLiabilitiesAndEquity);
  const unmappedVoucherLinesCount = financials.unmappedVoucherLines?.length || 0;
  const suspenseRows = financials.trialBalance.filter((r) => /suspense|unclassified/i.test(r.ledgerName) && Math.abs(r.closingDr - r.closingCr) > 0.5);
  const suspenseBal = suspenseRows.reduce((s, r) => s + Math.abs(r.closingDr - r.closingCr), 0);
  const negativeCashRows = financials.trialBalance.filter(
    (r) => /\b(cash|bank)\b/i.test(r.ledgerName) && r.closingCr > r.closingDr + 1 && !/overdraft|od\b|cc\b/i.test(r.ledgerName)
  );
  const fyStartYear = Number(fy.slice(0, 4));
  const outOfPeriodCount =
    fyStartYear > 2000
      ? activeVouchers.filter((v) => v.voucherDate && (v.voucherDate < `${fyStartYear}-04-01` || v.voucherDate > `${fyStartYear + 1}-03-31`)).length
      : 0;
  const draftCount = activeVouchers.filter((v) => v.status === 'Draft').length;
  const msmeOverdue = msmeEntries.filter((m) => !m.paymentDate && m.dueDate && m.dueDate < new Date().toISOString().slice(0, 10)).length;

  const bookFixedAssetSum = financials.trialBalance
    .filter((r) => r.nature === 'Asset' && /(fixed|plant|machinery|furniture|computer|building|equipment|ppe)/i.test(`${r.ledgerName} ${r.groupName}`))
    .reduce((s, r) => s + Math.max(0, r.closingDr - r.closingCr), 0);
  const registerWdvSum = fixedAssets.reduce((s, a) => {
    const base = Math.max(0, a.openingWdvBooks + a.additions180Plus + a.additionsUnder180 - a.deletions);
    return s + Math.max(0, base - Math.round((base * a.bookDepRatePct) / 100));
  }, 0);
  const assetTieDiff = fixedAssets.length > 0 ? Math.abs(bookFixedAssetSum - registerWdvSum) : 0;

  const prevContinuityDiff =
    prevFinancials && prevFinancials.trialBalance.length > 0
      ? Math.abs(financials.totalOpeningDr - prevFinancials.totalClosingDr) + Math.abs(financials.totalOpeningCr - prevFinancials.totalClosingCr)
      : 0;

  const checks: FinalisationCheckPoint[] = [
    {
      id: 1,
      title: '1. Opening Trial Balance Equilibrium (Dr = Cr)',
      status: openingDiff <= 1 ? 'Passed' : 'Failed',
      detail: openingDiff <= 1 ? 'Opening debits equal opening credits.' : `Opening imbalance of ₹${Math.round(openingDiff).toLocaleString('en-IN')} detected.`,
      varianceAmount: openingDiff,
    },
    {
      id: 2,
      title: '2. Closing Trial Balance Equilibrium (Dr = Cr)',
      status: financials.trialBalance.length === 0 ? 'Warning' : tbDiff <= 1 ? 'Passed' : 'Failed',
      detail: financials.trialBalance.length === 0 ? 'No Trial Balance rows present yet.' : tbDiff <= 1 ? 'Closing Trial Balance balanced to zero variance.' : `TB difference ₹${Math.round(tbDiff).toLocaleString('en-IN')} — NO forced plug applied.`,
      varianceAmount: tbDiff,
    },
    {
      id: 3,
      title: '3. Balance Sheet Equilibrium (Assets = Equity + Liabilities)',
      status: financials.trialBalance.length === 0 ? 'Warning' : bsDiff <= 1 ? 'Passed' : 'Failed',
      detail: financials.trialBalance.length === 0 ? 'Awaiting books.' : bsDiff <= 1 ? 'Balance Sheet balanced strictly from ledgers + Net Profit.' : `Balance Sheet variance ₹${Math.round(bsDiff).toLocaleString('en-IN')} — review ledger nature / Net Profit transfer.`,
      varianceAmount: bsDiff,
    },
    {
      id: 4,
      title: '4. Entity Constitution vs Format Alignment',
      status: framework === detectedFramework ? 'Passed' : 'Warning',
      detail: framework === detectedFramework ? `Using matched ${framework} statutory format.` : `Manual override: ${framework} (auto-detected ${detectedFramework}).`,
      varianceAmount: 0,
    },
    {
      id: 5,
      title: '5. Double-Entry Voucher Balance Integrity',
      status: unbalancedVouchers.length === 0 ? 'Passed' : 'Failed',
      detail: unbalancedVouchers.length === 0 ? `All ${activeVouchers.length} active vouchers balanced.` : `${unbalancedVouchers.length} unbalanced voucher(s) found.`,
      varianceAmount: unbalancedVouchers.reduce((s, v) => s + Math.abs(v.totalDebit - v.totalCredit), 0),
    },
    {
      id: 6,
      title: '6. Suspense & Unclassified Clearing Zero Check',
      status: suspenseBal <= 1 ? 'Passed' : 'Warning',
      detail: suspenseBal <= 1 ? 'Zero balance in Suspense / Unclassified accounts.' : `₹${Math.round(suspenseBal).toLocaleString('en-IN')} open in Suspense — reclassify before audit sign-off.`,
      varianceAmount: suspenseBal,
    },
    {
      id: 7,
      title: '7. Unmapped Ledgers & Voucher Links Check',
      status: unmappedLedgersCount === 0 && unmappedVoucherLinesCount === 0 ? 'Passed' : 'Warning',
      detail: unmappedLedgersCount + unmappedVoucherLinesCount === 0 ? 'All ledgers & voucher lines mapped to Chart of Accounts.' : `${unmappedLedgersCount} ungrouped ledger(s), ${unmappedVoucherLinesCount} unmapped voucher line(s).`,
      varianceAmount: unmappedLedgersCount + unmappedVoucherLinesCount,
    },
    {
      id: 8,
      title: '8. Draft / Unapproved Vouchers Pending Gate',
      status: draftCount === 0 ? 'Passed' : 'Warning',
      detail: draftCount === 0 ? 'All active vouchers approved.' : `${draftCount} Draft voucher(s) awaiting approval.`,
      varianceAmount: draftCount,
    },
    {
      id: 9,
      title: '9. Negative Cash / Non-OD Bank Balance Screen',
      status: negativeCashRows.length === 0 ? 'Passed' : 'Failed',
      detail: negativeCashRows.length === 0 ? 'No abnormal credit balance in Cash/Bank.' : `Abnormal credit balance in ${negativeCashRows.map((r) => r.ledgerName).join(', ')}.`,
      varianceAmount: negativeCashRows.reduce((s, r) => s + (r.closingCr - r.closingDr), 0),
    },
    {
      id: 10,
      title: '10. Cash Flow Tie-Out (Opening + Net Movement = Closing)',
      status: Math.abs(financials.openingCashAndBank + financials.netCashMovement - financials.closingCashAndBank) <= 2 ? 'Passed' : 'Warning',
      detail: `Opening ₹${Math.round(financials.openingCashAndBank).toLocaleString('en-IN')} -> Closing ₹${Math.round(financials.closingCashAndBank).toLocaleString('en-IN')}.`,
      varianceAmount: Math.abs(financials.openingCashAndBank + financials.netCashMovement - financials.closingCashAndBank),
    },
    {
      id: 11,
      title: '11. Fixed Assets Books vs Asset Register Tie-Out',
      status: fixedAssets.length === 0 || assetTieDiff <= 10 ? 'Passed' : 'Warning',
      detail: fixedAssets.length === 0 ? 'No asset block register items loaded (check Assets & Tax Dep tab).' : `Ledger Fixed Assets vs Register WDV variance: ₹${Math.round(assetTieDiff).toLocaleString('en-IN')}.`,
      varianceAmount: assetTieDiff,
    },
    {
      id: 12,
      title: '12. Period Cutoff Check (Within Financial Year)',
      status: outOfPeriodCount === 0 ? 'Passed' : 'Warning',
      detail: outOfPeriodCount === 0 ? `All vouchers dated cleanly inside FY ${fy}.` : `${outOfPeriodCount} voucher(s) fall outside FY ${fy} cutoff dates.`,
      varianceAmount: outOfPeriodCount,
    },
    {
      id: 13,
      title: '13. MSME Sec 43B(h) Overdue Creditor Watch',
      status: msmeOverdue === 0 ? 'Passed' : 'Warning',
      detail: msmeOverdue === 0 ? 'No overdue MSME bills flagged.' : `${msmeOverdue} MSME vendor payable(s) overdue beyond statutory credit window.`,
      varianceAmount: msmeOverdue,
    },
    {
      id: 14,
      title: '14. Previous Year Closing -> Current Year Opening Continuity',
      status: !prevFinancials || prevFinancials.trialBalance.length === 0 ? 'Warning' : prevContinuityDiff <= 5 ? 'Passed' : 'Warning',
      detail: !prevFinancials || prevFinancials.trialBalance.length === 0 ? 'No Prior FY comparative books loaded — verify carried-forward balances manually.' : `Prior FY closing vs current opening delta: ₹${Math.round(prevContinuityDiff).toLocaleString('en-IN')}.`,
      varianceAmount: prevContinuityDiff,
    },
  ];

  const passedCount = checks.filter((c) => c.status === 'Passed').length;
  const warningCount = checks.filter((c) => c.status === 'Warning').length;
  const failedCount = checks.filter((c) => c.status === 'Failed').length;

  return {
    checks,
    passedCount,
    warningCount,
    failedCount,
    readyForSignOff: failedCount === 0 && ledgers.length > 0 && tbDiff <= 1 && bsDiff <= 1,
  };
}
