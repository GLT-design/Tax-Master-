import type { ManagedSuiteId } from '../config/suiteRegistry';

export type AiDepartmentCode =
  | 'A_INCOME_TAX'
  | 'B_GST'
  | 'C_TDS_TCS'
  | 'D_TAX_AUDIT'
  | 'E_STATUTORY_AUDIT'
  | 'F_INTERNAL_AUDIT'
  | 'G_ACCOUNTING'
  | 'H_DOC_INTEL'
  | 'I_FINANCIAL_ANALYSIS'
  | 'J_LEGAL_RESEARCH'
  | 'K_TAX_NOTICE'
  | 'L_CORPORATE'
  | 'M_ERP_SYNC'
  | 'N_PRACTICE_MGMT'
  | 'O_QUALITY_CONTROL';

export type AiAutonomyLevel = 1 | 2 | 3;

export type AiApprovalStage =
  | 'AI_PREPARATION'
  | 'AI_QUALITY_CHECK'
  | 'PROFESSIONAL_REVIEW'
  | 'FINAL_AUTHORISATION';

export type AiAssignmentStatus =
  | 'Queued'
  | 'Running'
  | 'Quality Check'
  | 'Awaiting Human Review'
  | 'Approved'
  | 'Rejected'
  | 'Blocked';

export type AiSeverityLevel = 'Critical' | 'High' | 'Medium' | 'Low';

export interface AiDepartmentDefinition {
  code: AiDepartmentCode;
  letter: string;
  title: string;
  shortTitle: string;
  linkedSuiteId: ManagedSuiteId | 'cross_suite';
  description: string;
  supportsDualItAct: boolean;
}

export const AI_WORKFORCE_DEPARTMENTS: AiDepartmentDefinition[] = [
  {
    code: 'A_INCOME_TAX',
    letter: 'A',
    title: 'Direct Tax & ITR Intelligence',
    shortTitle: 'Income Tax AI',
    linkedSuiteId: 'incometax',
    description: 'ITR-1..7 & ITR-U computations, Dual Act 1961/2025 comparison, AIS/26AS matching & advance tax.',
    supportsDualItAct: true,
  },
  {
    code: 'B_GST',
    letter: 'B',
    title: 'Indirect Tax & GST Reconciliation',
    shortTitle: 'GST AI',
    linkedSuiteId: 'gst',
    description: 'GSTR-1/2B/3B reconciliation, Rule 36(4)/42/88A ITC checks, E-Invoice/EWB & turnover alignment.',
    supportsDualItAct: false,
  },
  {
    code: 'C_TDS_TCS',
    letter: 'C',
    title: 'TDS / TCS Withholding & FVU Control',
    shortTitle: 'TDS/TCS AI',
    linkedSuiteId: 'tds',
    description: '24Q/26Q/27Q/27EQ scrutiny, Sec 194-series/Cl. 392-394 rate check, challan & default prevention.',
    supportsDualItAct: true,
  },
  {
    code: 'D_TAX_AUDIT',
    letter: 'D',
    title: 'Tax Audit (Form 3CA/3CB/3CD & Form 26)',
    shortTitle: 'Tax Audit AI',
    linkedSuiteId: 'audit',
    description: 'Sec 44AB 5% cash test, Cl. 21/22/23/26/34/44 checks, Sec 43B(h) MSME & 40A(3)/40(a) analysis.',
    supportsDualItAct: true,
  },
  {
    code: 'E_STATUTORY_AUDIT',
    letter: 'E',
    title: 'Statutory Audit & ICAI SA 200–700',
    shortTitle: 'Stat Audit AI',
    linkedSuiteId: 'audit',
    description: 'Materiality, CARO 2020, 23 ICAI audit areas, Schedule III assertions & UDIN readiness.',
    supportsDualItAct: false,
  },
  {
    code: 'F_INTERNAL_AUDIT',
    letter: 'F',
    title: 'Internal Audit, IFC & Control Testing',
    shortTitle: 'Internal Audit AI',
    linkedSuiteId: 'audit',
    description: 'Maker-checker testing, procure-to-pay/order-to-cash walkthroughs, RPT & threshold controls.',
    supportsDualItAct: false,
  },
  {
    code: 'G_ACCOUNTING',
    letter: 'G',
    title: 'Accounting, Trial Balance & Schedule III',
    shortTitle: 'Accounting AI',
    linkedSuiteId: 'accounting',
    description: '18-check ledger scrutiny, BRS analysis, year-end adjustments & extended TB/P&L/BS validation.',
    supportsDualItAct: true,
  },
  {
    code: 'H_DOC_INTEL',
    letter: 'H',
    title: 'Document Intelligence & OCR Extraction',
    shortTitle: 'Doc Intel AI',
    linkedSuiteId: 'utilities',
    description: 'Multi-file classification, ITR/26AS/AIS/GSTR-2B/Bank parsing, duplicate & missing doc detection.',
    supportsDualItAct: false,
  },
  {
    code: 'I_FINANCIAL_ANALYSIS',
    letter: 'I',
    title: 'Financial Analysis & Predictive Risk',
    shortTitle: 'Fin Analysis AI',
    linkedSuiteId: 'mis',
    description: 'Predictive audit risk scoring, ratio variance forecasting, cash-flow stress & YoY anomaly radar.',
    supportsDualItAct: false,
  },
  {
    code: 'J_LEGAL_RESEARCH',
    letter: 'J',
    title: 'Period-Specific Regulatory Intelligence',
    shortTitle: 'Legal Research AI',
    linkedSuiteId: 'updates',
    description: 'CBDT/CBIC/MCA/ICAI/RBI/DGFT/ICEGATE/OECD/UN period-locked provisions & notification provenance.',
    supportsDualItAct: true,
  },
  {
    code: 'K_TAX_NOTICE',
    letter: 'K',
    title: 'Tax Notice & Litigation Defense',
    shortTitle: 'Notice AI',
    linkedSuiteId: 'cross_suite',
    description: 'Sec 143(1)/148A/148 & CGST Sec 61/73/74 notice parsing, ground formulation & reply drafting.',
    supportsDualItAct: true,
  },
  {
    code: 'L_CORPORATE',
    letter: 'L',
    title: 'Corporate, MCA/ROC & Company Tax',
    shortTitle: 'Corporate AI',
    linkedSuiteId: 'company_tax',
    description: 'AOC-4/MGT-7/DIR-3 KYC tracking, MAT/115BAA/115BAB diagnostics & board compliance checks.',
    supportsDualItAct: true,
  },
  {
    code: 'M_ERP_SYNC',
    letter: 'M',
    title: 'Tally, Zoho Books & SAP Integration',
    shortTitle: 'ERP Sync AI',
    linkedSuiteId: 'accounting',
    description: 'XML/JSON schema validation, ledger conflict resolution & ERP-to-Compliance data normalization.',
    supportsDualItAct: false,
  },
  {
    code: 'N_PRACTICE_MGMT',
    letter: 'N',
    title: 'Digital CA Office & Practice Routing',
    shortTitle: 'Practice AI',
    linkedSuiteId: 'mis',
    description: 'Deadline prioritization, staff allocation guidance, missing-record follow-ups & SLA alerts.',
    supportsDualItAct: false,
  },
  {
    code: 'O_QUALITY_CONTROL',
    letter: 'O',
    title: 'Independent Quality Control & Release Gate',
    shortTitle: 'Quality Control AI',
    linkedSuiteId: 'cross_suite',
    description: 'Independent verification of arithmetic, evidence links, Act/FY alignment & conflict resolution.',
    supportsDualItAct: true,
  },
];

export interface AiUserWorkforceAccess {
  enabled: boolean;
  maxAutonomyLevel: AiAutonomyLevel;
  allowedDepartments: AiDepartmentCode[];
  canApproveStage3: boolean;
  canAuthorizeStage4: boolean;
  dailyJobLimit: number;
  monthlyTokenQuota: number;
}

export interface AiWorkforcePolicy {
  defaultMaxAutonomyLevel: AiAutonomyLevel;
  requirePartnerStage4SignOff: boolean;
  redactPiiBeforeModel: boolean;
  dailyFirmTokenBudget: number;
  updatedAt: string;
  updatedBy: string;
}

export interface CalculationTraceStep {
  stepNumber: number;
  label: string;
  operation: string;
  inputValues: Record<string, string | number>;
  outputValue: number | string;
  statutoryRef?: string;
}

export interface CalculationTrace {
  id: string;
  assignmentId: string;
  clientCode: string;
  fy: string;
  governingAct: 'ACT_1961' | 'ACT_2025' | 'CGST_2017' | 'COMPANIES_2013' | 'ICAI_SA';
  metricKey: string;
  metricLabel: string;
  deterministicEngineRef: string;
  statutoryProvision: string;
  formulaDescription: string;
  sourceDocIds: string[];
  inputs: Record<string, string | number | boolean>;
  steps: CalculationTraceStep[];
  finalValue: number | string;
  ruleVersion: string;
  validatedByQualityControl: boolean;
  qcValidationNote?: string;
  computedAt: string;
}

export interface AiAuditException {
  id: string;
  assignmentId: string;
  clientCode: string;
  fy: string;
  department: AiDepartmentCode;
  title: string;
  description: string;
  ledgerOrAccountRef?: string;
  voucherOrInvoiceRef?: string;
  documentId?: string;
  riskLevel: AiSeverityLevel;
  statutoryProvision: string;
  exposureAmount: number;
  recommendedAction: string;
  resolutionStatus: 'Open' | 'Under Review' | 'Resolved' | 'Accepted Risk' | 'False Positive';
  resolutionNote?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
}

export interface AiWorkingPaperSection {
  heading: string;
  narrative: string;
  tableHeaders?: string[];
  tableRows?: Array<Array<string | number>>;
  traceIds?: string[];
}

export interface AiWorkingPaper {
  id: string;
  assignmentId: string;
  clientCode: string;
  fy: string;
  department: AiDepartmentCode;
  linkedAuditArea?: string;
  title: string;
  governingAct: 'ACT_1961' | 'ACT_2025' | 'CGST_2017' | 'ICAI_SA';
  version: number;
  proceduresPerformed: string[];
  findingsSummary: string;
  conclusion: string;
  sections: AiWorkingPaperSection[];
  evidenceDocIds: string[];
  calculationTraceIds: string[];
  exceptionIds: string[];
  approvalStage: AiApprovalStage;
  preparedBy: string;
  qualityCheckedBy?: string;
  reviewedBy?: string;
  authorizedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegulatoryRuleRecord {
  id: string;
  authority: 'CBDT' | 'CBIC' | 'MCA' | 'ICAI' | 'RBI' | 'DGFT' | 'ICEGATE' | 'OECD' | 'UN';
  governingAct: string;
  sectionOrClause: string;
  effectiveFromFy: string;
  effectiveToFy?: string;
  title: string;
  summary: string;
  circularOrNotificationRef: string;
  versionTag: string;
  verifiedAt: string;
}

export interface AiAgentTaskRun {
  id: string;
  assignmentId: string;
  clientCode: string;
  fy: string;
  department: AiDepartmentCode;
  status: 'Queued' | 'Running' | 'Completed' | 'Conflict' | 'Failed';
  inputSummary: string;
  outputSummary: string;
  confidenceScore: number;
  conflictNotes: string[];
  calculationTraceIds: string[];
  exceptionIds: string[];
  workingPaperIds: string[];
  tokensEstimated: number;
  startedAt: string;
  completedAt?: string;
  errorMessage?: string;
}

export interface AiApprovalGate {
  id: string;
  assignmentId: string;
  clientCode: string;
  fy: string;
  currentStage: AiApprovalStage;
  stage1CompletedAt?: string;
  stage1Actor?: string;
  stage2QcPassed?: boolean;
  stage2CompletedAt?: string;
  stage2Actor?: string;
  stage2Blockers: string[];
  stage3ReviewedAt?: string;
  stage3Actor?: string;
  stage3Notes?: string;
  stage4AuthorizedAt?: string;
  stage4Actor?: string;
  stage4Decision?: 'Approved' | 'Rejected';
  stage4Notes?: string;
}

export interface AiAssignment {
  id: string;
  clientCode: string;
  clientName: string;
  fy: string;
  ay: string;
  ty?: string;
  governingItAct: 'ACT_1961' | 'ACT_2025';
  instruction: string;
  autonomyLevel: AiAutonomyLevel;
  departmentsDispatched: AiDepartmentCode[];
  status: AiAssignmentStatus;
  approvalStage: AiApprovalStage;
  requestedByUserId: string;
  requestedByUserName: string;
  consolidatedReportMarkdown: string;
  conflictSummary: string[];
  missingInformation: string[];
  workingPaperIds: string[];
  exceptionIds: string[];
  calculationTraceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AiJobRecord {
  id: string;
  idempotencyKey: string;
  assignmentId?: string;
  clientCode?: string;
  fy?: string;
  department?: AiDepartmentCode;
  requestedByUserId: string;
  status: 'queued' | 'running' | 'awaiting_review' | 'completed' | 'failed';
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiActivityAuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: string;
  clientCode?: string;
  fy?: string;
  department?: AiDepartmentCode | 'MASTER';
  action: string;
  outcome: 'Allowed' | 'Denied' | 'Completed' | 'Failed' | 'Approved' | 'Rejected';
  summary: string;
  redactionApplied?: boolean;
  redactionCount?: number;
}

export interface AiQuotaUsageRecord {
  userId: string;
  dayKey: string;
  monthKey: string;
  jobsToday: number;
  tokensThisMonth: number;
  lastRequestAt: string;
}

export type DocIntelDocumentKind =
  | 'ITR_ACKNOWLEDGEMENT'
  | 'FORM_26AS'
  | 'AIS_TIS'
  | 'GSTR_1'
  | 'GSTR_2B'
  | 'GSTR_3B'
  | 'TRIAL_BALANCE'
  | 'LEDGER_EXTRACT'
  | 'BANK_STATEMENT'
  | 'TDS_FVU_24Q_26Q'
  | 'STATUTORY_NOTICE'
  | 'INVOICE_BILL'
  | 'KYC_REGISTRATION'
  | 'FINANCIAL_STATEMENTS'
  | 'UNKNOWN';

export type DocIntelClientMatchStatus =
  | 'MATCHED_CLIENT'
  | 'PAN_MISMATCH'
  | 'GSTIN_MISMATCH'
  | 'TAN_MISMATCH'
  | 'CLIENT_UNIDENTIFIED';

export interface DocIntelFileInput {
  fileName: string;
  mimeType?: string;
  base64Data?: string;
  textContent?: string;
  centralDocId?: string;
  serverFileId?: string;
}

export interface DocIntelStructuredMetrics {
  rowCount: number;
  totalDebit: number;
  totalCredit: number;
  totalTurnover: number;
  totalTaxableValue: number;
  totalItc: number;
  totalTds: number;
  closingBalance: number;
}

export interface DocIntelFileAnalysisResult {
  fileId: string;
  fileName: string;
  sha256Hash: string;
  isDuplicate: boolean;
  duplicateOfDocId?: string;
  duplicateReason?: string;
  detectedKind: DocIntelDocumentKind;
  detectedPan: string;
  detectedTan: string;
  detectedGstin: string;
  detectedFy: string;
  detectedAy: string;
  clientMatchStatus: DocIntelClientMatchStatus;
  mismatchDetail?: string;
  recommendedSubfolderCode: string;
  recommendedSubfolderName: string;
  recommendedSuite: string;
  extractionMethod: 'Deterministic Parser' | 'Safe XML Engine' | 'Gemini 4 AI OCR' | 'Repository Metadata';
  confidence: number;
  aiUnavailableNotice?: string;
  structuredMetrics: DocIntelStructuredMetrics;
  extractedRowsPreview: Array<Record<string, string | number>>;
  summary: string;
}

export interface DocIntelMissingItemSummary {
  key: string;
  label: string;
  requirementCategory: 'KYC' | 'Statutory Registration' | 'Annual Financial Record';
  subfolderCode: string;
  subfolderName: string;
  fyScope: string;
  status: 'Present' | 'Missing';
  mandatory: boolean;
  reason: string;
}

export interface DocIntelMissingSummary {
  clientCode: string;
  clientName: string;
  fy: string;
  totalMandatory: number;
  presentMandatory: number;
  missingMandatory: number;
  readinessPct: number;
  items: DocIntelMissingItemSummary[];
}

export interface DocIntelBatchReport {
  batchId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  filesAnalyzed: number;
  duplicatesFound: number;
  crossClientMismatches: number;
  missingSummary: DocIntelMissingSummary;
  results: DocIntelFileAnalysisResult[];
  exceptionsCreated: AiAuditException[];
  calculationTrace: CalculationTrace;
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptGFinancialSnapshot {
  trialBalanced: boolean;
  balanceSheetBalanced: boolean;
  totalOpeningDr: number;
  totalOpeningCr: number;
  totalClosingDr: number;
  totalClosingCr: number;
  grossSalesRevenue: number;
  totalIncome: number;
  totalExpense: number;
  grossProfitLoss: number;
  netProfitLoss: number;
  totalAssets: number;
  totalLiabilitiesAndEquity: number;
  suspenseLedgersCount: number;
  unmappedVoucherLinesCount: number;
  unbalancedVouchersCount: number;
}

export interface DeptGStatutoryReconSnapshot {
  gstBooksSales: number;
  gstPortalSales: number;
  gstVariance: number;
  gstBooksItc: number;
  gstPortal2bItc: number;
  tdsBooksPayable: number;
  tdsReturnsDeposited: number;
  tdsVariance: number;
  booksDepreciation: number;
  itActDepreciation: number;
  deferredTaxTimingDiff: number;
  msme43bhAtRisk: number;
  payrollGrossBooked: number;
}

export interface DeptGAccountingReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  entityFramework: string;
  fy: string;
  financialSnapshot: DeptGFinancialSnapshot;
  statutoryRecon: DeptGStatutoryReconSnapshot;
  scrutinySummary: {
    totalFindings: number;
    highCount: number;
    mediumCount: number;
    lowCount: number;
    findings: Array<{
      id: string;
      checkCode: string;
      checkTitle: string;
      severity: 'High' | 'Medium' | 'Low';
      ledgerName: string;
      voucherRef?: string;
      amount: number;
      description: string;
      statutoryRef: string;
    }>;
  };
  mappingSuggestionsCount: number;
  sampleMappingSuggestions: Array<{
    sourceLedgerName: string;
    scheduleIIIHead: string;
    gstTag?: string;
    tdsSectionTag?: string;
    itAllowabilityTag?: string;
  }>;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface MasterDispatchDeptSummary {
  department: AiDepartmentCode;
  status: 'Completed' | 'Skipped (ACL)' | 'Failed';
  assignmentId?: string;
  workingPaperId?: string;
  exceptionsCount: number;
  tracesCount: number;
  headlineSummary: string;
}

export interface MasterOrchestrationResult {
  assignment: AiAssignment;
  approvalGate: AiApprovalGate;
  dispatchedDepartments: MasterDispatchDeptSummary[];
  skippedDepartments: Array<{ department: AiDepartmentCode; reason: string }>;
  crossSuiteConflicts: string[];
  missingInformation: string[];
  qcReport?: DeptOQualityControlReport;
  totalExceptionsCount: number;
  totalCalculationTracesCount: number;
  totalWorkingPapersCount: number;
  consolidatedReportMarkdown: string;
}


export interface DeptJRegulatoryIntelReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  fy: string;
  ay: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  authorityFilter: string;
  query: string;
  matchedProvisionMaps: Array<{
    id: string;
    category: string;
    section1961: string;
    section2025: string;
    title: string;
    keyChangeSummary: string;
    periodApplicabilityNote: string;
  }>;
  matchedTdsSections: Array<{
    id: string;
    sec1961: string;
    sec2025: string;
    nature: string;
    threshold: string;
    rateLabel: string;
    nonPanRateNote: string;
  }>;
  regulatoryRulesCorpus: RegulatoryRuleRecord[];
  statutoryRuleVersions: Array<{
    id: string;
    suite: string;
    versionTag: string;
    effectiveDate: string;
    summary: string;
  }>;
  aiResearchMemo?: string;
  aiUnavailableNotice?: string;
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface CompiledWorkpaperExport {
  workingPaperId: string;
  clientCode: string;
  fy: string;
  format: 'xlsx' | 'docx' | 'json';
  approvalStage: AiApprovalStage;
  isWatermarkDraft: boolean;
  watermarkText: string;
  fileName: string;
  mimeType: string;
  base64Content: string;
  byteLength: number;
}


export interface DeptAIncomeTaxReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  pan: string;
  fy: string;
  ay: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  entityType: string;
  recommendedRegime: 'New' | 'Old';
  recommendedItr: string;
  headSummary: {
    salary: number;
    houseProperty: number;
    pgbp: number;
    capitalGains: number;
    otherSources: number;
    grossTotalIncome: number;
    deductions: number;
    taxableIncome: number;
  };
  regimeComparison: {
    oldTaxTotal: number;
    newTaxTotal: number;
    regimeSavings: number;
    matOrAmtTax: number;
    activeRegimeTax: number;
  };
  advanceTaxAndInterest: {
    totalTaxLiability: number;
    prepaidTdsAdvance: number;
    netPayableOrRefund: number;
    sec234A: number;
    sec234B: number;
    sec234C: number;
    advanceSchedule: Array<{
      installment: string;
      dueDate: string;
      cumulativePct: number;
      cumulativeRequired: number;
    }>;
  };
  actComparisonNote: {
    act1961ProvisionRef: string;
    act2025ProvisionRef: string;
    regimeDifferentialNote: string;
  };
  reconciliationChecks: Array<{
    checkTitle: string;
    status: 'Matched' | 'Mismatch' | 'Missing';
    detail: string;
    variance: number;
  }>;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptBGstComplianceReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  gstin: string;
  fy: string;
  turnoverRecon: {
    gstr1Taxable: number;
    gstr3bTaxable: number;
    booksSalesTaxable: number;
    variance1vs3B: number;
    varianceBooksVsGstr1: number;
  };
  itcRecon: {
    gstr2bAvailableItc: number;
    gstr3bClaimedItc: number;
    booksPurchaseItc: number;
    excessOrIneligibleItc: number;
    blockedSec17_5Count: number;
    missingIn2BCount: number;
  };
  eInvoiceAndEwbSummary: {
    totalRecords: number;
    irnGenerated: number;
    cancelledCount: number;
    pendingOrMissingIrnCount: number;
  };
  gstr9ReadinessScorePct: number;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptCTdsTcsReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  tan: string;
  fy: string;
  filingSummary: {
    totalRecords: number;
    totalDeductees: number;
    totalGrossPaid: number;
    totalTdsDeducted: number;
    totalChallanDeposited: number;
    shortDeductionOrDeposit: number;
  };
  sec206AaMissingPanCount: number;
  sec206AaAdditionalDemand: number;
  interestAndLateFee: {
    sec201InterestEstimate: number;
    sec234ELateFeeEstimate: number;
    delayedFilingsCount: number;
  };
  sectionRateAudit: Array<{
    form: string;
    sec1961: string;
    sec2025: string;
    nature: string;
    deducteeCount: number;
    totalPaid: number;
    totalTds: number;
    flaggedCount: number;
  }>;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptKTaxNoticeReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  domain: 'GST' | 'Income Tax' | 'TDS/TCS';
  governingAct: 'ACT_1961' | 'ACT_2025' | 'CGST_2017';
  savingClauseNote: string;
  noticesEvaluated: Array<{
    id: string;
    refNo: string;
    noticeType: string;
    issueDate: string;
    dueDate: string;
    demandAmount: number;
    status: string;
    limitationStatus: 'Within Time' | 'Time-Barred Risk' | 'Urgent (<7d)' | 'Overdue';
    recommendedSectionRef: string;
  }>;
  totalDemandExposure: number;
  overdueOrUrgentCount: number;
  draftReplyPreview?: {
    noticeRef: string;
    subjectLine: string;
    executiveStandpoint: string;
    legalSubmissions: Array<{
      groundTitle: string;
      legalProvision: string;
      submissionBody: string;
    }>;
    checklist: string[];
    fullDraftText: string;
    source: 'Gemini AI' | 'Deterministic Statutory Template';
  };
  aiUnavailableNotice?: string;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptLCorporateComplianceReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  cin: string;
  fy: string;
  companyType: string;
  taxAndMatEvaluation: {
    taxableNormalIncome: number;
    normalTaxTotal: number;
    bookProfit115jb: number;
    matTaxTotal: number;
    matApplicable: boolean;
    matCreditDelta: number;
    finalTaxPayable: number;
    optimalRegimeNote: string;
  };
  rocFilingsAudit: Array<{
    form: string;
    dueDate: string;
    filedDate: string;
    status: string;
    srn: string;
    daysDelayedEstimate: number;
    estAdditionalFee: number;
  }>;
  pendingMandatoryForms: string[];
  governanceAlerts: string[];
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}


export interface DeptDTaxAuditClauseCheck {
  clauseNo: string;
  clause2025Ref: string;
  title: string;
  status: 'Compliant' | 'Exception' | 'Review Required' | 'Not Applicable';
  amountFlagged: number;
  findingSummary: string;
}

export interface DeptDTaxAuditReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  ay: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  recommendedAuditForm: 'Form 3CA-3CD' | 'Form 3CB-3CD' | 'Form 26 (IT Act 2025)';
  sec44AbAssessment: {
    turnover: number;
    cashReceiptsPct: number;
    cashPaymentsPct: number;
    applicableLimitRupees: number;
    auditMandatory: boolean;
    penalty271BMax: number;
    verdictLabel: string;
  };
  firmAuditSummary?: {
    bookProfit: number;
    allowableRemuneration: number;
    disallowedRemuneration: number;
    disallowedPartnerInterest: number;
    totalSec32Depreciation: number;
    total43bhDisallowance: number;
  };
  clauses: DeptDTaxAuditClauseCheck[];
  totalPotentialDisallowance: number;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptECaroClauseStatus {
  clauseNo: string;
  heading: string;
  status: 'Clean' | 'Qualified / Attention' | 'Not Applicable';
  detail: string;
  amountInvolved: number;
}

export interface DeptEStatutoryAuditReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  entityCategory: string;
  caroApplicable: boolean;
  materiality: {
    basis: 'pbt' | 'turnover' | 'assets';
    overallMateriality: number;
    performanceMateriality: number;
    clearlyTrivialThreshold: number;
  };
  engagementProgress: {
    total23Areas: number;
    documentedAreas: number;
    approvedAreas: number;
    completionPct: number;
    missingAreas: string[];
    openExceptions: number;
    udinLoggedCount: number;
  };
  caro2020Summary: DeptECaroClauseStatus[];
  scheduleIIIAssertions: Array<{
    assertion: string;
    status: 'Verified' | 'Review Required';
    detail: string;
  }>;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptFIacControlTest {
  controlCode: string;
  processArea:
    | 'P2P (Procure-to-Pay)'
    | 'O2C (Order-to-Cash)'
    | 'Cash & Bank Maker-Checker'
    | 'Payroll & Statutory'
    | 'Journal & Override';
  controlName: string;
  testOutcome: 'Effective' | 'Deficiency' | 'Material Weakness';
  sampleTested: number;
  deviationCount: number;
  deviationPct: number;
  detail: string;
}

export interface DeptFInternalAuditReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  ifcEffectivenessScorePct: number;
  overallControlRating: 'Effective' | 'Needs Improvement' | 'Ineffective';
  controlsTested: DeptFIacControlTest[];
  segregationOfDutiesConflicts: string[];
  splitInvoiceAlerts: Array<{
    partyOrLedger: string;
    date: string;
    count: number;
    totalAmount: number;
  }>;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}


export interface DeptMErpConnectorHealth {
  connectorType: string;
  displayName: string;
  category: string;
  status: string;
  organizationName?: string;
  endpointOrTenant?: string;
  lastSyncedAt?: string;
}

export interface DeptMErpSyncReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  syncIntegrityPct: number;
  connectorsEvaluated: DeptMErpConnectorHealth[];
  importBatchesCount: number;
  stagedImportsCount: number;
  duplicateBatchCount: number;
  vouchersChecked: number;
  unbalancedVouchersCount: number;
  unmappedVoucherLinesCount: number;
  outOfFyVouchersCount: number;
  uploadedPayloadExamined?: {
    fileName: string;
    sourceSoftware: string;
    connectorFamily: string;
    companyName: string;
    fyDetected?: string;
    ledgersCount: number;
    vouchersCount: number;
    detailSummary: string;
    warnings: string[];
  };
  exceptionsCreated: AiAuditException[];
  calculationTrace: CalculationTrace;
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface BenfordDigitStat {
  digit: number;
  observedCount: number;
  observedPct: number;
  expectedPct: number;
  deviationPct: number;
  flagged: boolean;
}

export interface DeptIFinancialRatiosSnapshot {
  currentAssets: number;
  currentLiabilities: number;
  fixedAssets: number;
  borrowings: number;
  effectiveEquity: number;
  debtors: number;
  creditors: number;
  workingCapital: number;
  currentRatio: number;
  debtEquityRatio: number;
  netProfitMarginPct: number;
  returnOnEquityPct: number;
  debtorDaysProxy: number;
  creditorDaysProxy: number;
}

export interface DeptIMonthlyAnomaly {
  monthLabel: string;
  totalDebit: number;
  totalCredit: number;
  voucherCount: number;
  zScoreDebit: number;
  flaggedSpike: boolean;
}

export interface DeptIFinancialAnalysisReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  clientName: string;
  fy: string;
  ratios: DeptIFinancialRatiosSnapshot;
  benfordAnalysis: {
    sampleSize: number;
    chiSquareProxy: number;
    anomalousDigits: number[];
    digits: BenfordDigitStat[];
  };
  monthlyAnomalies: DeptIMonthlyAnomaly[];
  yoyTopVariances: Array<{
    ledgerName: string;
    currentYearNet: number;
    priorYearProxyNet: number;
    variance: number;
    variancePct: number;
  }>;
  predictiveRisks: string[];
  aiExecutiveNarrative?: string;
  aiUnavailableNotice?: string;
  exceptionsCreated: AiAuditException[];
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

export interface DeptOQualityControlCheckItem {
  checkId: string;
  title: string;
  status: 'Pass' | 'Warning' | 'Fail';
  detail: string;
  blocking: boolean;
}

export interface DeptOQualityControlReport {
  reportId: string;
  assignmentId: string;
  clientCode: string;
  fy: string;
  passed: boolean;
  previousStage: AiApprovalStage;
  newStage: AiApprovalStage;
  checks: DeptOQualityControlCheckItem[];
  blockers: string[];
  tracesValidatedCount: number;
  workingPapersUpdatedCount: number;
  unresolvedCriticalCount: number;
  unresolvedHighCount: number;
  approvalGate: AiApprovalGate;
  checkedAt: string;
}

export interface StageTransitionResult {
  assignment: AiAssignment;
  approvalGate: AiApprovalGate;
  previousStage: AiApprovalStage;
  newStage: AiApprovalStage;
  decision: 'Approved' | 'Rejected' | 'Advanced';
  workingPapersUpdatedCount: number;
  transitionedAt: string;
}

export interface DeptNPracticeSummaryReport {
  reportId: string;
  assignmentId: string;
  fy: string;
  scopedClientCount: number;
  scopedClientCodes: string[];
  overdueDeadlinesCount: number;
  urgentDeadlinesCount: number;
  openComplianceTasksCount: number;
  assignmentsAwaitingReviewCount: number;
  blockedAssignmentsCount: number;
  openCriticalExceptionsCount: number;
  slaItems: Array<{
    clientCode: string;
    clientName: string;
    suite: string;
    itemTitle: string;
    dueDate: string;
    daysRemaining: number;
    urgency: 'Overdue' | 'Immediate (<=7d)' | 'Upcoming (<=30d)' | 'On Track';
    recommendedAction: string;
  }>;
  staffAllocationGuidance: Array<{
    clientCode: string;
    clientName: string;
    priorityScore: number;
    missingDocsCount: number;
    openExceptionsCount: number;
    suggestedRole: string;
  }>;
  calculationTraces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  createdAt: string;
}

/* ---------- CENTRAL AI PRACTICE MANAGER (ENTERPRISE UPGRADE) ---------- */

export type PracticePriorityTier = 'P0' | 'P1' | 'P2' | 'P3';

export type PracticeAssignmentStatus =
  | 'New'
  | 'Received'
  | 'Analysing'
  | 'Assigned'
  | 'In Progress'
  | 'Waiting for Documents'
  | 'Waiting for Client'
  | 'Waiting for Department'
  | 'Awaiting Review'
  | 'Awaiting Approval'
  | 'Completed'
  | 'Overdue'
  | 'Blocked'
  | 'Cancelled';

export type PracticeWhoMustAct =
  | 'AI Agent'
  | 'Employee'
  | 'Team Leader'
  | 'Manager'
  | 'Partner / Admin'
  | 'Client'
  | 'Department'
  | 'None';

export type PracticeGatedActionType =
  | 'Filing Return'
  | 'Submitting Statutory Form'
  | 'Making Tax Payment'
  | 'Signing Document'
  | 'Using DSC'
  | 'Sending Legal Communication'
  | 'Material Client Record Update'
  | 'Delete or Replace Original Document'
  | 'Irreversible Change';

export interface PracticeApprovalRequest {
  id: string;
  actionType: PracticeGatedActionType;
  summary: string;
  targetSuite: string;
  targetRecordRef?: string;
  requiresOtpOrDsc?: boolean;
  requestedBy: string;
  requestedAt: string;
  status: 'Pending Approval' | 'Approved' | 'Rejected';
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
}

export interface PracticeEscalationEvent {
  id: string;
  level: 1 | 2 | 3 | 4; // 1=Employee, 2=Team Leader, 3=Manager, 4=Admin
  targetRole: 'Employee' | 'Team Leader' | 'Manager' | 'Admin';
  targetUserName: string;
  reason: string;
  triggeredAt: string;
  acknowledgedBy?: string;
}

export interface PracticeAssignmentActivity {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface PracticeCompletionEvidence {
  outputSummary: string;
  workingPaperRef?: string;
  validationPassed: boolean;
  verifiedBy: string;
  verifiedAt: string;
  portalAckOrRef?: string;
}

export interface PracticeAssignmentRecord {
  assignmentId: string;
  clientCode: string;
  clientName: string;
  panOrGstinOrTan: string;
  suite: ManagedSuiteId | 'cross_suite' | 'client_master' | 'doc_repo';
  category: string;
  description: string;
  fy: string;
  assessmentOrTaxYear: string;
  periodLabel: string;
  responsiblePerson: string;
  assignedStaffId?: string;
  assignedStaff: string;
  assignedManager?: string;
  teamLeader?: string;
  priority: PracticePriorityTier;
  priorityScore: number;
  priorityReasons: string[];
  priorityOverride?: {
    tier: PracticePriorityTier;
    reason: string;
    overriddenBy: string;
    overriddenAt: string;
  };
  creationDate: string;
  startDate: string;
  dueDate: string;
  expectedCompletionDate: string;
  status: PracticeAssignmentStatus;
  whoMustActNext: PracticeWhoMustAct;
  nextActionRequired: string;
  nextActionDueDate: string;
  pendingReason?: string;
  requiredDocuments: string[];
  missingDocuments: string[];
  completedActivities: string[];
  pendingActivities: string[];
  dependencies: string[];
  sourceRecordRef?: string;
  aiWorkingNote?: string;
  aiCompletionReport?: string;
  failedJobDetail?: string;
  interruptedAt?: string;
  recoveryCount?: number;
  estimatedMinutes?: number;
  timeSpentMinutes?: number;
  escalationLevel: 0 | 1 | 2 | 3 | 4;
  escalationHistory: PracticeEscalationEvent[];
  approvalRequest?: PracticeApprovalRequest;
  completionEvidence?: PracticeCompletionEvidence;
  reviewer: string;
  finalApprovalStatus: 'Not Started' | 'Pending Review' | 'Pending Approval' | 'Approved' | 'Rejected';
  lastUpdate: string;
  activityLog: PracticeAssignmentActivity[];
}

export interface PracticeEscalationConfig {
  employeeReminderHours: number;
  teamLeaderEscalationHours: number;
  managerEscalationHours: number;
  adminCriticalEscalationHours: number;
  autoEscalateP0Immediately: boolean;
  updatedAt: string;
  updatedBy: string;
}

export type PracticeNotificationEventType =
  | 'Assignment received'
  | 'Assignment allocated'
  | 'Document uploaded'
  | 'Document analysis completed'
  | 'Extraction failed'
  | 'Reconciliation difference'
  | 'Client documents pending'
  | 'Statutory deadline approaching'
  | 'Return ready for review'
  | 'Approval pending'
  | 'Payment awaiting confirmation'
  | 'Departmental response received'
  | 'Assignment overdue'
  | 'Task completed';

export interface PracticeNotificationRecord {
  id: string;
  eventType: PracticeNotificationEventType;
  severity: 'critical' | 'warning' | 'info' | 'success';
  title: string;
  message: string;
  clientCode?: string;
  suite?: string;
  assignmentId?: string;
  targetUserName?: string;
  escalationLevel?: 0 | 1 | 2 | 3 | 4;
  requiresApprovalToSendEmail?: boolean;
  read: boolean;
  createdAt: string;
}

export interface PracticeCommunicationEntry {
  id: string;
  clientCode: string;
  clientName: string;
  recipientEmail: string;
  channel: 'Email' | 'Portal Alert' | 'WhatsApp Draft';
  subject: string;
  bodyPreview: string;
  assignmentId?: string;
  approvalStatus: 'Draft' | 'Awaiting Approval' | 'Approved & Sent' | 'Rejected';
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
  sentAt?: string;
}

