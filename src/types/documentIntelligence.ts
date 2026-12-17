export type DocumentIntelligenceCategory =
  | 'AIS'
  | 'TIS'
  | 'Form26AS'
  | 'Form168'
  | 'PrefilledITR'
  | 'FiledITR'
  | 'Form16'
  | 'Form16A'
  | 'Form130'
  | 'Form131'
  | 'Form132'
  | 'Form133'
  | 'Form138'
  | 'Form140'
  | 'Form141'
  | 'Form142'
  | 'Form143'
  | 'Form144'
  | 'ConsolidatedFile'
  | 'JustificationReport'
  | 'BankStatement'
  | 'InterestCertificate'
  | 'CapitalGainsStatement'
  | 'TaxChallan'
  | 'InvestmentProof'
  | 'SalarySlip'
  | 'ForeignIncomeFTC'
  | 'PANCard'
  | 'Audit3CD'
  | 'GSTStatement'
  | 'GSTR1'
  | 'GSTR2B'
  | 'GSTR3B'
  | 'GSTR9'
  | 'GSTRegistration'
  | 'EInvoice'
  | 'EWayBill'
  | 'GSTChallan'
  | 'TdsFvuReturn'
  | 'LdcCertificate'
  | 'TdsInvoice'
  | 'TrialBalance'
  | 'FinancialStatements'
  | 'TallyXmlErp'
  | 'FixedAssetRegister'
  | 'LoanSchedule'
  | 'PartnershipDeed'
  | 'McaRocFiling'
  | 'ShareholdingRegister'
  | 'PayrollRegister'
  | 'Other';

export type ProcessingStage16 =
  | 'Uploaded'
  | 'File Identification'
  | 'Reading'
  | 'OCR Processing'
  | 'Data Extraction'
  | 'AI Analysis'
  | 'Field Mapping'
  | 'Validation'
  | 'Reconciliation'
  | 'Awaiting Review'
  | 'Approved'
  | 'Transferred to Destination'
  | 'Completed'
  | 'Partially Processed'
  | 'Failed'
  | 'Awaiting Client Documents';

export type ProvenanceColorCode = 'BLUE' | 'YELLOW' | 'GREEN' | 'ORANGE' | 'RED' | 'GREY';

export interface FieldProvenanceDetail {
  fieldPath: string;
  fieldLabel: string;
  colorCode: ProvenanceColorCode;
  sourceType:
    | 'Imported Document'
    | 'Manual User Entry'
    | 'System Formula'
    | 'Needs Review'
    | 'Validation Error'
    | 'Not Available';
  extractedValue: NullableFinancial | string;
  displayValue: string;
  originalDocId?: string;
  originalFileName?: string;
  pageNumber?: number;
  sheetName?: string;
  cellRef?: string;
  formula?: string;
  evaluatedValue?: string;
  isHiddenRow?: boolean;
  originalDescription?: string;
  extractionDate?: string;
  confidenceLevel?: ConfidenceLevel;
  confidenceNote?: string;
  validationResult?: string;
  destinationModule?: string;
  approvalStatus?: string;
  editHistory?: Array<{
    editedAt: string;
    editedBy: string;
    previousValue: string;
    newValue: string;
    reason: string;
  }>;
}

export type CrossDocDiffCategory =
  | 'Timing difference'
  | 'Reporting difference'
  | 'Duplicate entry'
  | 'Missing entry'
  | 'Amount mismatch'
  | 'PAN/GSTIN mismatch'
  | 'Classification difference'
  | 'Unexplained difference'
  | 'Awaiting supporting document';

export interface VerificationLayerResult {
  layerNumber: 1 | 2 | 3 | 4 | 5;
  layerName:
    | 'Extraction Validation'
    | 'Independent Arithmetic Recalculation'
    | 'Cross-Document Verification'
    | 'Statutory Validation (1961 vs 2025 Act)'
    | 'Human CA Review & Approval';
  status: 'Passed' | 'Warning' | 'Failed' | 'Pending Review' | 'Approved';
  checksPassed: number;
  checksTotal: number;
  findings: string[];
}

export interface Document5LayerVerificationSummary {
  layers: VerificationLayerResult[];
  overallIntegrityNote: string;
  checkedAt: string;
}

export interface DocumentGstExtract {
  gstin: string | null;
  legalName: string | null;
  tradeName?: string | null;
  returnType: 'REG-06' | 'GSTR-1' | 'GSTR-2B' | 'GSTR-3B' | 'GSTR-9' | 'GSTR-9C' | 'e-Invoice' | 'e-Way' | 'SalesRegister' | 'PurchaseRegister' | 'ChallanPMT06' | 'GSTOther';
  period: string | null;
  fy: string | null;
  taxableTurnover: NullableFinancial;
  igstAmount: NullableFinancial;
  cgstAmount: NullableFinancial;
  sgstAmount: NullableFinancial;
  cessAmount: NullableFinancial;
  itcClaimed: NullableFinancial;
  itcEligible: NullableFinancial;
  taxPaidCash: NullableFinancial;
  taxPaidCredit: NullableFinancial;
  invoiceCount: number;
  invoices: Array<{
    id: string;
    invoiceNo: string;
    invoiceDate: string;
    partyGstin: string;
    partyName: string;
    taxableValue: NullableFinancial;
    igst: NullableFinancial;
    cgst: NullableFinancial;
    sgst: NullableFinancial;
    cess: NullableFinancial;
    totalTax: NullableFinancial;
    totalValue: NullableFinancial;
    hsnSac?: string;
    placeOfSupply?: string;
    docType?: string;
  }>;
}

export interface DocumentTdsExtract {
  formType: string;
  tan: string | null;
  deductorName: string | null;
  quarter: string | null;
  fy: string | null;
  deducteeCount: number;
  totalGrossAmount: NullableFinancial;
  totalTdsDeducted: NullableFinancial;
  totalTdsDeposited: NullableFinancial;
  shortDeductionOrInterest: NullableFinancial;
  challansCount: number;
}

export interface DocumentAccountingExtract {
  subType: 'TrialBalance' | 'ProfitAndLoss' | 'BalanceSheet' | 'Ledger' | 'TallyErp' | 'ZohoBooks' | 'SapExport' | 'FixedAssetRegister' | 'LoanSchedule' | 'BankReconciliation' | 'AccountingOther';
  entityName: string | null;
  period: string | null;
  totalDebits: NullableFinancial;
  totalCredits: NullableFinancial;
  isBalanced: boolean | null;
  netProfitOrLoss: NullableFinancial;
  totalTurnover: NullableFinancial;
  totalAssets: NullableFinancial;
  totalLiabilities: NullableFinancial;
  fixedAssetClosingWdv: NullableFinancial;
  closingLoanBalance: NullableFinancial;
  voucherCount: number;
}

export interface DocumentPayrollExtract {
  period: string | null;
  employerName: string | null;
  employeeCount: number;
  grossPayTotal: NullableFinancial;
  epfTotal: NullableFinancial;
  esicTotal: NullableFinancial;
  ptTotal: NullableFinancial;
  tdsSalaryTotal: NullableFinancial;
  netPayTotal: NullableFinancial;
}

export interface DocumentAuditCorpExtract {
  subType: 'Form3CD' | 'PartnershipDeed' | 'LlpAgreement' | 'McaRocFiling' | 'ShareholdingPattern' | 'PartnerCapitalAccount' | 'TaxDepreciationSchedule';
  entityName: string | null;
  cinOrRegistrationNo: string | null;
  fy: string | null;
  clauseCount: number;
  totalDisallowance43B_40a: NullableFinancial;
  capitalTotal: NullableFinancial;
  taxDepreciationTotal: NullableFinancial;
  auditorName?: string | null;
  udin?: string | null;
}

export interface DocumentForeignTaxExtract {
  country: string | null;
  originalCurrency: string;
  grossForeignAmount: NullableFinancial;
  fxRateApplied: NullableFinancial;
  inrEquivalent: NullableFinancial;
  foreignTaxPaidOriginal: NullableFinancial;
  foreignTaxPaidInr: NullableFinancial;
  fxConversionNote: string;
}

export type ClientDocumentCompletenessStatus =
  | 'Required'
  | 'Received'
  | 'Analysed'
  | 'Partially Readable'
  | 'Needs Verification'
  | 'Missing'
  | 'Expired'
  | 'Duplicated'
  | 'Awaiting Clarification'
  | 'Approved'
  | 'Pending';

export type DocumentNecessityLevel = 'Mandatory' | 'Conditional' | 'Optional';

export interface ClientDocCompletenessItem {
  id: string;
  documentType: string;
  suite: string;
  necessity: DocumentNecessityLevel;
  status: ClientDocumentCompletenessStatus;
  triggerReason: string;
  linkedDocIds: string[];
  remarks?: string;
}

export interface ClientDocumentCompletenessMatrix {
  clientCode: string;
  clientName: string;
  constitution: string;
  fy: string;
  evaluatedAt: string;
  items: ClientDocCompletenessItem[];
  countsByStatus: Record<ClientDocumentCompletenessStatus, number>;
  mandatoryMissingCount: number;
}

export interface ClientDocumentRequestDraft {
  id: string;
  clientCode: string;
  clientName: string;
  fy: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  bodyText: string;
  missingItems: Array<{ documentType: string; suite: string; necessity: DocumentNecessityLevel; reason: string }>;
  status: 'Draft Generated' | 'Approved by CA' | 'Dispatched';
  createdAt: string;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
  dispatchedVia?: 'Email' | 'Client Portal';
  dispatchedAt?: string;
}

export interface MasterDocumentIntelligenceReport {
  reportId: string;
  generatedAt: string;
  generatedBy: string;
  clientCode: string;
  clientName: string;
  pan: string | null;
  fy: string | null;
  sectionAClientSummary: {
    constitution: string;
    activeSuites: string[];
    totalDocumentsAnalysed: number;
    readabilitySummary: string;
  };
  sectionBInventory: Array<{
    docId: string;
    fileName: string;
    category: string;
    stage16: ProcessingStage16;
    confidence: ConfidenceLevel;
    pagesOrSheets: number;
    recordsCount: number;
    hiddenRowsCount: number;
  }>;
  sectionCExtractedFinancials: Array<{
    headLabel: string;
    valueDisplay: string;
    sourceFileName: string;
    sourceLocation: string;
    colorCode: ProvenanceColorCode;
  }>;
  sectionDReconciliationDifferences: Array<{
    metricLabel: string;
    varianceAmount: number;
    diffCategory: CrossDocDiffCategory;
    status: ReconciliationMatchStatus;
    explanation: string;
  }>;
  sectionEWarningsAndMissingDocs: {
    warnings: string[];
    missingMandatoryDocs: string[];
    unverifiedOrLowQualityDocs: string[];
  };
  sectionFPendingReviewDecisions: string[];
  sectionGFinalVerificationNote: string;
}

export type DocumentUploadStatus = 'Uploaded' | 'Duplicate Detected' | 'Failed';

export type DocumentExtractionStatus =
  | 'Queued'
  | 'Processing'
  | 'Extracted'
  | 'Partial'
  | 'OCR / Review Required'
  | 'Password Required'
  | 'Failed';

export type DocumentValidationStatus =
  | 'Pending'
  | 'Passed'
  | 'Warning'
  | 'Failed';

export type DocumentReviewStatus =
  | 'Pending Review'
  | 'Needs Clarification'
  | 'PAN Mismatch Blocked'
  | 'Approved'
  | 'Applied to Return'
  | 'Rejected';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low';

/**
 * Explicit representation so extracted 0 is distinct from absent ('Not Available').
 */
export type NullableFinancial = number | null;

export interface DocumentManualCorrection {
  id: string;
  fieldPath: string;
  fieldLabel: string;
  previousValue: string;
  newValue: string;
  editedBy: string;
  editedAt: string;
  reason: string;
}

export interface DocumentVersionEntry {
  versionNumber: number;
  uploadedAt: string;
  uploadedBy: string;
  originalFileName: string;
  sha256Hash: string;
  fileSizeBytes: number;
  remarks: string;
}

export interface DocumentAuditHistoryEntry {
  id: string;
  timestamp: string;
  stage: 'Upload' | 'Parse' | 'Extract' | 'Validate' | 'Reconcile' | 'Review' | 'Manual Edit' | 'Approve' | 'Retry' | 'Error';
  actor: string;
  summary: string;
}

export interface DocumentAisCategoryLine {
  id: string;
  category: string; // TDS/TCS, SFT, Demand/Refund, Dividend, Interest, Securities, GST Turnover, Foreign Remittance
  informationCode?: string;
  description: string;
  sourceName: string;
  sourceTanOrPan?: string;
  reportedAmount: NullableFinancial;
  modifiedAmount?: NullableFinancial;
  processedAmount: NullableFinancial;
  tdsOrTcsAmount: NullableFinancial;
  dateOfPaymentOrTxn?: string;
  taxpayerFeedback?: string;
  feedbackStatus?: string;
  statusTag?: string;
}

export interface DocumentAisExtract {
  taxpayerName: string | null;
  pan: string | null;
  ay: string | null;
  fy: string | null;
  partBFeedbackStatus?: string | null;
  sftCount: number;
  tdsTcsCount: number;
  totalReportedGross: NullableFinancial;
  totalModifiedGross?: NullableFinancial;
  totalTdsTcs: NullableFinancial;
  salaryReported: NullableFinancial;
  interestReported: NullableFinancial;
  dividendReported: NullableFinancial;
  securitiesReported: NullableFinancial;
  gstTurnoverReported: NullableFinancial;
  lines: DocumentAisCategoryLine[];
}

export interface DocumentTisExtract {
  taxpayerName: string | null;
  pan: string | null;
  ay: string | null;
  fy: string | null;
  taxYear?: string | null;
  processedTotalIncome: NullableFinancial;
  derivedTotalIncome: NullableFinancial;
  salaryProcessed: NullableFinancial;
  interestProcessed: NullableFinancial;
  dividendProcessed: NullableFinancial;
  businessProcessed: NullableFinancial;
  capitalGainsProcessed: NullableFinancial;
  otherIncomeProcessed: NullableFinancial;
  tisVsAisDistinctionNote?: string;
  categories: Array<{
    category: string;
    informationSource?: string;
    description?: string;
    reportedValue: NullableFinancial;
    processedValue?: NullableFinancial;
    derivedValue?: NullableFinancial;
    modifiedValue: NullableFinancial;
    acceptedValue: NullableFinancial;
  }>;
}

export interface DocumentForm26AsPartARow {
  id: string;
  deductorName: string;
  deductorTan: string;
  sectionCode: string;
  transactionDate?: string;
  bookingDate?: string;
  amountPaidCredited: NullableFinancial;
  taxDeducted: NullableFinancial;
  tdsDeposited: NullableFinancial;
  challanDetails?: string;
  bookingStatus?: string;
}

export interface DocumentForm26AsPartCRow {
  id: string;
  majorHead: string;
  minorHead: string;
  bsrCode: string;
  challanDate: string;
  challanSerialNo: string;
  amountDeposited: NullableFinancial;
}

export interface DocumentForm26AsExtract {
  assesseeName: string | null;
  pan: string | null;
  ay: string | null;
  fy: string | null;
  partARows: DocumentForm26AsPartARow[];
  partBCollectorRows: DocumentForm26AsPartARow[];
  partCChallanRows: DocumentForm26AsPartCRow[];
  partDRefunds: Array<{ ay: string; mode: string; amount: NullableFinancial; dateIssued?: string }>;
  partESftRows?: Array<{
    sftCode: string;
    description: string;
    reportingEntity: string;
    transactionDate?: string;
    amount: NullableFinancial;
  }>;
  totalPartAGross: NullableFinancial;
  totalTdsDeducted?: NullableFinancial;
  totalTdsDeposited: NullableFinancial;
  totalTcsCollected: NullableFinancial;
  totalAdvanceSelfTax: NullableFinancial;
}

export interface DocumentItrExtract {
  formType: string | null; // ITR-1..ITR-7, ITR-U
  schemaVersion: string | null;
  filingStatus: string | null;
  regime: string | null;
  taxpayerName: string | null;
  pan: string | null;
  ay: string | null;
  fy: string | null;
  ackNo: string | null;
  filingDate: string | null;
  salaryIncome: NullableFinancial;
  housePropertyIncome: NullableFinancial;
  businessIncome: NullableFinancial;
  capitalGains: NullableFinancial;
  otherSourcesIncome: NullableFinancial;
  grossTotalIncome: NullableFinancial;
  deductionsVia: NullableFinancial;
  totalIncome: NullableFinancial;
  totalTaxPayable: NullableFinancial;
  tdsCredit: NullableFinancial;
  advanceSelfAssessmentTax: NullableFinancial;
  netPayableOrRefund: NullableFinancial;
  unmappedKeysCount: number;
  unmappedKeys: string[];
  tdsSchedule?: Array<{
    deductorName: string;
    tan: string;
    section: string;
    grossAmount: number;
    tdsAmount: number;
    source?: string;
  }>;
  challans?: Array<{
    bsrCode: string;
    dateOfDeposit: string;
    challanSerialNo: string;
    amount: number;
  }>;
  bankAccounts?: Array<{
    bankName: string;
    ifsc: string;
    accountNo: string;
    accountType?: string;
  }>;
  deductionsBreakdown?: {
    sec80C?: number;
    sec80D?: number;
    sec80CCD?: number;
    sec80G?: number;
    other?: number;
  };
}

export interface DocumentForm16Extract {
  employeeName: string | null;
  employeePan: string | null;
  employerName: string | null;
  employerPan?: string | null;
  employerTan: string | null;
  certificateNo: string | null;
  employmentPeriod?: string | null;
  ay: string | null;
  fy: string | null;
  partAPresent?: boolean;
  partBPresent?: boolean;
  partABValidatedMatch?: boolean;
  partABValidationNote?: string;
  panCrossCheckStatus?: 'Matched' | 'Mismatch' | 'Unverified';
  grossSalarySec17_1: NullableFinancial;
  perquisitesSec17_2: NullableFinancial;
  profitsInLieuSec17_3?: NullableFinancial;
  exemptAllowancesSec10: NullableFinancial;
  standardDeduction16ia: NullableFinancial;
  professionalTax16iii: NullableFinancial;
  netTaxableSalary: NullableFinancial;
  otherIncomeReported?: NullableFinancial;
  grossTotalIncome?: NullableFinancial;
  chapterViaTotal: NullableFinancial;
  totalTaxableIncome?: NullableFinancial;
  taxOnTotalIncome?: NullableFinancial;
  rebate87A?: NullableFinancial;
  surchargeAmount?: NullableFinancial;
  healthEducationCess?: NullableFinancial;
  reliefSec89?: NullableFinancial;
  totalTaxLiability?: NullableFinancial;
  totalTaxDeducted: NullableFinancial;
  totalTdsDeposited?: NullableFinancial;
  quarters: Array<{
    quarter: string;
    receiptNo?: string;
    amountPaid: NullableFinancial;
    taxDeducted: NullableFinancial;
    tdsDeposited?: NullableFinancial;
  }>;
  challans?: Array<{
    bsrCode: string;
    depositDate: string;
    challanSerialNo: string;
    taxDeposited: NullableFinancial;
  }>;
}

export interface DocumentForm16AExtract {
  deductorName: string | null;
  deductorTan: string | null;
  deductorPan: string | null;
  deducteeName: string | null;
  deducteePan: string | null;
  certificateNo: string | null;
  fy: string | null;
  ay: string | null;
  quarter: string | null;
  natureOfPayment: string | null;
  sectionCode: string | null;
  totalAmountPaidCredited: NullableFinancial;
  totalTdsDeducted: NullableFinancial;
  totalTdsDeposited: NullableFinancial;
  rows: Array<{
    id: string;
    dateOfPaymentOrCredit: string;
    natureOfPayment: string;
    sectionCode: string;
    amountPaidCredited: NullableFinancial;
    taxDeducted: NullableFinancial;
    tdsDeposited: NullableFinancial;
  }>;
  challans: Array<{
    bsrCode: string;
    depositDate: string;
    challanSerialNo: string;
    amountDeposited: NullableFinancial;
  }>;
}

export interface DocumentForm168Extract {
  legalFramework?: string;
  statementTypeLabel?: string;
  assesseeName: string | null;
  pan: string | null;
  taxYear: string | null;
  fy: string | null;
  ay: string | null;
  feedbackStatus: string | null;
  tdsRows: DocumentForm26AsPartARow[];
  tcsRows: DocumentForm26AsPartARow[];
  taxesPaidRows: DocumentForm26AsPartCRow[];
  regularAssessmentTaxes?: DocumentForm26AsPartCRow[];
  sftRows: Array<{
    sftCode: string;
    description: string;
    reportingEntity: string;
    transactionDate?: string;
    amount: NullableFinancial;
  }>;
  demandsRefundsRows: Array<{
    taxYear: string;
    type: 'Demand' | 'Refund';
    amount: NullableFinancial;
    dateIssued?: string;
    status?: string;
  }>;
  pendingProceedings?: Array<{
    proceedingType: string;
    sectionRef?: string;
    initiatedDate?: string;
    status: string;
    authority?: string;
  }>;
  completedProceedings?: Array<{
    proceedingType: string;
    sectionRef?: string;
    completionDate?: string;
    outcome: string;
  }>;
  reportingSources?: string[];
  missingInformationFlags?: string[];
  duplicateAlerts?: string[];
  totalTdsGross: NullableFinancial;
  totalTdsDeposited: NullableFinancial;
  totalTcsCollected: NullableFinancial;
  totalAdvanceSelfTax: NullableFinancial;
}

export interface DocumentClientContactExtract {
  taxpayerName: string | null;
  pan: string | null;
  tan: string | null;
  gstin: string | null;
  aadhaarMasked: string | null;
  dobOrIncorp: string | null;
  constitution: string | null;
  address: string | null;
  email: string | null;
  mobile: string | null;
  phone: string | null;
  contactPerson: string | null;
  authorisedSignatory: string | null;
  ackOrRefNo: string | null;
}

export interface DocumentStageTimingsMs {
  recognitionMs: number;
  extractionMs: number;
  validationMs: number;
  totalMs: number;
}

export interface DocumentDestinationMappingItem {
  id: string;
  sourceField: string;
  originalDescription: string;
  standardizedDescription: string;
  targetSuite: string;
  targetModuleField: string;
  proposedValue: string;
  mappingStatus: 'Mapped' | 'Needs Review' | 'Conflict' | 'Unmapped';
  notes?: string;
}

export interface DocumentSupportingExtract {
  subType:
    | 'SavingsInterest'
    | 'FDInterest'
    | 'BankInterestCertificate'
    | 'DividendStatement'
    | 'CapitalGains'
    | 'MutualFundStatement'
    | 'ShareTradingPnL'
    | 'DematStatement'
    | 'SalarySlip'
    | 'RentReceipt'
    | 'HousingLoanInterest'
    | 'Donation80G'
    | 'Insurance80C80D'
    | 'AdvanceTaxChallan'
    | 'SelfAssessmentChallan'
    | 'ForeignIncomeFTC'
    | 'GenericSupporting';
  issuerName: string | null;
  issuerPanOrTan?: string | null;
  referenceOrAccountNo?: string | null;
  periodLabel?: string | null;
  grossAmount: NullableFinancial;
  exemptOrDeductionAmount?: NullableFinancial;
  taxableAmount?: NullableFinancial;
  taxDeductedOrPaid: NullableFinancial;
  bsrCode?: string | null;
  challanSerialNo?: string | null;
  challanDate?: string | null;
  foreignCountry?: string | null;
  foreignTaxPaid?: NullableFinancial;
  housingLoanInterest24b?: NullableFinancial;
  stcgAmount?: NullableFinancial;
  ltcgAmount?: NullableFinancial;
  notes?: string;
}

export interface DocumentInterpretedTransaction {
  id: string;
  originalDescription: string;
  interpretedDescription: string;
  transactionCategory: string;
  sourceDocumentName: string;
  sourceDocId: string;
  reportingEntity: string;
  reportingEntityId?: string;
  amount: NullableFinancial;
  tdsAmount?: NullableFinancial;
  transactionDate: string | null;
  applicableTaxCategory: string;
  taxHead:
    | 'Salary'
    | 'House Property'
    | 'Business / Profession'
    | 'Capital Gains'
    | 'Other Sources'
    | 'TDS / Tax Credit'
    | 'Deductions / Exemptions'
    | 'Foreign Income / FTC'
    | 'Banking / Unclassified';
  sectionCode?: string;
  confidence: ConfidenceLevel;
  verificationStatus: 'Extracted' | 'Verified' | 'Needs Review' | 'Corrected';
  tableRef?: string;
  notes?: string;
}

export interface DocumentExtractedCellMeta {
  address: string;
  formula?: string;
  evaluatedValue?: string;
  isHiddenRow?: boolean;
  isHiddenCol?: boolean;
  numberFormat?: string;
}

export interface DocumentExtractedTable {
  id: string;
  sheetOrSectionName: string;
  headers: string[];
  rows: string[][];
  totalRowCount: number;
  pageNumber?: number;
  hiddenRowCount?: number;
  formulaCount?: number;
  cellRefs?: DocumentExtractedCellMeta[][];
}

export interface DocumentExtractionQualityReport {
  documentRecognitionResult: string;
  actualSignatureDetected: string;
  extractionMethod: string;
  parserProfileUsed: string;
  pagesOrSheetsProcessed: number;
  sheetOrSectionNames: string[];
  recordsIdentified: number;
  fieldsExtractedCount: number;
  missingFieldsCount: number;
  doubtfulFields: string[];
  mathValidationResult: 'Balanced' | 'Variance Detected' | 'Not Verifiable';
  mathValidationDetail: string;
  sourceMatchingResult: string;
  overallConfidence: ConfidenceLevel;
  overallConfidencePct: number;
  autoPostBlockedReasons: string[];
}

export interface DocumentBankStatementExtract {
  bankName: string | null;
  accountHolderName: string | null;
  accountNumberMasked: string | null;
  ifscCode: string | null;
  statementFrom: string | null;
  statementTo: string | null;
  openingBalance: NullableFinancial;
  closingBalance: NullableFinancial;
  totalCredits: NullableFinancial;
  totalDebits: NullableFinancial;
  transactionCount: number;
  interestEarnedDetected: NullableFinancial;
  dividendDetected: NullableFinancial;
  sampleTransactions: Array<{
    date: string;
    narration: string;
    debit: NullableFinancial;
    credit: NullableFinancial;
    balance: NullableFinancial;
  }>;
}

export interface DocumentPanExtract {
  pan: string | null;
  name: string | null;
  fatherName: string | null;
  dateOfBirthOrIncorp: string | null;
  holderCategory: string | null;
}

export interface DocumentExtractedFinancialSummary {
  salaryIncome: NullableFinancial;
  housePropertyIncome: NullableFinancial;
  businessIncome: NullableFinancial;
  capitalGainsIncome: NullableFinancial;
  otherSourcesIncome: NullableFinancial;
  interestIncome: NullableFinancial;
  dividendIncome: NullableFinancial;
  grossTotalIncome: NullableFinancial;
  chapterViaDeductions: NullableFinancial;
  taxableIncome: NullableFinancial;
  tdsAmount: NullableFinancial;
  tcsAmount: NullableFinancial;
  advanceSelfTax: NullableFinancial;
  totalTaxPaidOrCredit: NullableFinancial;
  totalTaxLiability: NullableFinancial;
  bankCreditsTotal: NullableFinancial;
  bankDebitsTotal: NullableFinancial;
}

export interface DocumentIntelligenceRecord {
  docId: string;
  batchId: string;
  originalFileName: string;
  originalExtension: string;
  storedFileName: string;
  sha256Hash: string;
  fileSizeBytes: number;
  mimeType: string;
  uploadedAt: string;
  uploadedBy: string;
  parserVersion: string;
  documentCategory: DocumentIntelligenceCategory;
  categoryConfidence: ConfidenceLevel;
  detectedFormat:
    | 'JSON'
    | 'PDF'
    | 'XLSX'
    | 'XLSM'
    | 'CSV'
    | 'TSV'
    | 'XML'
    | 'HTML'
    | 'DOCX'
    | 'DOC'
    | 'IMAGE'
    | 'ZIP'
    | 'TXT'
    | 'UNKNOWN';
  isScannedOrImage: boolean;
  isEncryptedPdf?: boolean;
  passwordApplied?: boolean;
  extensionMismatchNote?: string;

  // Client & Tax Identity Mapping (Strictly independent per file)
  clientCode: string; // '' or 'UNMAPPED' when unlinked
  clientName: string;
  pan: string | null;
  extractedTaxpayerName: string | null;
  tan: string | null;
  gstin: string | null;
  ay: string | null; // e.g. '2026-27'
  fy: string | null; // e.g. '2025-26'
  taxYear: string | null; // '2026-27' when IT Act 2025 TY applies
  governingAct: 'ACT_1961' | 'ACT_2025' | null;

  // PAN mismatch & protection flags
  selectedClientCodeAtUpload?: string;
  expectedClientPan?: string | null;
  panMismatch: boolean;
  panMismatchReason?: string;

  // Independent 4-Axis Processing Status + 16-Stage Lifecycle
  uploadStatus: DocumentUploadStatus;
  extractionStatus: DocumentExtractionStatus;
  validationStatus: DocumentValidationStatus;
  reviewStatus: DocumentReviewStatus;
  confidenceLevel: ConfidenceLevel;
  processingStage16?: ProcessingStage16;

  // Normalized Structured Output (Domains A-G)
  extractedFinancials: DocumentExtractedFinancialSummary;
  aisExtract?: DocumentAisExtract;
  tisExtract?: DocumentTisExtract;
  form26AsExtract?: DocumentForm26AsExtract;
  form168Extract?: DocumentForm168Extract;
  itrExtract?: DocumentItrExtract;
  form16Extract?: DocumentForm16Extract;
  form16AExtract?: DocumentForm16AExtract;
  bankExtract?: DocumentBankStatementExtract;
  panCardExtract?: DocumentPanExtract;
  supportingExtract?: DocumentSupportingExtract;
  gstExtract?: DocumentGstExtract;
  tdsExtract?: DocumentTdsExtract;
  accountingExtract?: DocumentAccountingExtract;
  payrollExtract?: DocumentPayrollExtract;
  auditCorpExtract?: DocumentAuditCorpExtract;
  foreignTaxExtract?: DocumentForeignTaxExtract;
  clientContact?: DocumentClientContactExtract;
  interpretedTransactions?: DocumentInterpretedTransaction[];
  destinationMappings?: DocumentDestinationMappingItem[];
  extractedTables?: DocumentExtractedTable[];
  qualityReport?: DocumentExtractionQualityReport;
  stageTimingsMs?: DocumentStageTimingsMs;
  ocrQualityMetrics?: {
    isLowQualityScan: boolean;
    rotationHintDeg: number;
    handwritingDetected: boolean;
    stampOrSignatureDetected: boolean;
    ocrMethod: string;
    qualityNotes: string[];
  };
  semanticDisambiguations?: Array<{
    term: string;
    distinction: string;
    resolvedMeaning: string;
    confidence: ConfidenceLevel;
  }>;
  fieldProvenance?: Record<string, FieldProvenanceDetail>;
  verification5Layer?: Document5LayerVerificationSummary;
  linkedSuites?: string[];
  dlpRedactionsCount?: number;

  missingFields: string[];
  unmappedKeys: string[];
  validationWarnings: string[];
  validationErrors: string[];

  // Raw Immutable Preservation & Preview
  rawTextSnippet?: string;
  rawJsonString?: string;
  previewDataUrl?: string;
  serverFileId?: string;
  parentArchiveDocId?: string;
  archiveEntryPath?: string;

  // Governance, Audit Trail & Versioning
  manualCorrections: DocumentManualCorrection[];
  auditHistory: DocumentAuditHistoryEntry[];
  reviewerComments: string;
  approvedBy?: string;
  approvedAt?: string;
  appliedToReturnId?: string;
  appliedAt?: string;
  versionNumber: number;
  versionHistory: DocumentVersionEntry[];
  isDuplicateOfDocId?: string;
  retryCount: number;
  updatedAt: string;
}

export interface DocumentBatchRecord {
  batchId: string;
  createdAt: string;
  uploadedBy: string;
  selectedClientCode: string;
  selectedAyOrFy: string;
  totalFiles: number;
  extractedCount: number;
  warningCount: number;
  failedCount: number;
  duplicateCount: number;
  docIds: string[];
}

export interface DocumentProcessingErrorEntry {
  id: string;
  docId: string;
  batchId: string;
  originalFileName: string;
  stage: 'Upload' | 'Security' | 'Parse' | 'Extract' | 'Validation' | 'PAN Match' | 'Mapping' | 'Reconciliation';
  errorCategory:
    | 'Corrupt File'
    | 'Unsupported Format'
    | 'Schema Mismatch'
    | 'PAN Mismatch'
    | 'AY Mismatch'
    | 'OCR / Scanned Document'
    | 'Encrypted / Password Required'
    | 'Empty Extraction'
    | 'Duplicate Upload'
    | 'Security Blocked'
    | 'Parse Error';
  errorDescription: string;
  timestamp: string;
  retryCount: number;
  parserVersion: string;
  userAction: string;
  finalStatus: 'Open' | 'Resolved' | 'Retried' | 'Ignored';
}

export type ReconciliationMatchStatus =
  | 'Matched'
  | 'Missing'
  | 'Duplicate'
  | 'Amount Variance'
  | 'PAN Mismatch'
  | 'AY Mismatch'
  | 'Manual Review Required';

export interface DocumentReconciliationItem {
  id: string;
  clientCode: string;
  pan: string | null;
  ay: string | null;
  fy: string | null;
  metricKey: string;
  metricLabel: string;
  sectionRef?: string;
  sourceDocIds: string[];
  aisAmount: NullableFinancial;
  tisAmount: NullableFinancial;
  form26AsAmount: NullableFinancial;
  itrPrefillAmount: NullableFinancial;
  form16OrBankAmount: NullableFinancial;
  computationAmount: NullableFinancial;
  varianceAmount: number;
  status: ReconciliationMatchStatus;
  diffCategory?: CrossDocDiffCategory;
  explanation?: string;
  gst2bAmount?: NullableFinancial;
  booksAmount?: NullableFinancial;
  tdsReturnAmount?: NullableFinancial;
  remarks: string;
  reviewedBy?: string;
  reviewedAt?: string;
}
