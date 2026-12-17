/**
 * TDS Compliance Manager - TypeScript Definitions
 */

import type {
  AiUserWorkforceAccess,
  AiWorkforcePolicy,
  PracticeAssignmentRecord,
  PracticeCommunicationEntry,
  PracticeEscalationConfig,
  PracticeNotificationRecord,
} from './types/aiWorkforce';
import type { UserEmailPermissions } from './types/emailOffice';
import type {
  ClientDocumentRequestDraft,
  DocumentBatchRecord,
  DocumentIntelligenceRecord,
  DocumentProcessingErrorEntry,
  DocumentReconciliationItem,
} from './types/documentIntelligence';
export * from './types/aiWorkforce';
export * from './types/emailOffice';
export * from './types/documentIntelligence';

export type QuarterKey = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type SuiteId =
  | 'welcome'
  | 'gst'
  | 'incometax'
  | 'tds'
  | 'accounting'
  | 'banking'
  | 'proformas'
  | 'audit'
  | 'payroll'
  | 'mis'
  | 'global_tax'
  | 'company_tax'
  | 'utilities'
  | 'updates';

export type ManagedSuiteId = Exclude<SuiteId, 'welcome'>;

export type FilingStatus =
  | 'Not Started'
  | 'In Preparation'
  | 'Prepared'
  | 'Pending'
  | 'Filed'
  | 'Rejected'
  | 'Not Applicable';

export type NavTab =
  | 'home'
  | 'firm'
  | 'deductors'
  | 'filing'
  | 'documents'
  | 'notifications'
  | 'summary'
  | 'overview'
  | 'gst'
  | 'incometax'
  | 'audit'
  | 'practice'
  | 'connect';

export interface FirmInfo {
  name: string;
  tagline: string;
  address: string;
  email: string;
  phone: string;
  frn: string;
  web: string;
  logo: string;
}

export interface DscInfo {
  holder: string;
  cls: string;
  provider: string;
  serial: string;
  issuer: string;
  from: string;
  to: string;
}

export interface SignerInfo {
  name: string;
  designation: string;
  regLabel: string;
  regNo: string;
  place: string;
  sigImg: string;
  showImg: boolean;
  showDsc: boolean;
  dsc: DscInfo;
}

export interface Deductor {
  code: string;
  short: string;
  name: string;
  tan: string;
  pan: string;
  email: string;
  address: string;
  accName: string;
  accPhone: string;
  rpName: string;
  rpDesig: string;
  rpPhone: string;
  rpPan: string;
  rpEmail: string;
  rpAddress: string;
  eUser: string;
  ePwd: string;
  tUser: string;
  tPwd: string;
  entityType?: string;
  gstin?: string;
  cin?: string;
  msmeTag?: string;
}

/* ---------- CENTRALIZED CLIENT MASTER ---------- */
export type ClientConstitutionCategory =
  | 'INDIVIDUAL'
  | 'HUF'
  | 'PROPRIETORSHIP'
  | 'PARTNERSHIP'
  | 'LLP'
  | 'COMPANY'
  | 'TRUST_INSTITUTION'
  | 'HNI';

export type ClientLifecycleStatus = 'Active' | 'Inactive' | 'Suspended' | 'Closed';
export type ClientPriorityLevel = 'Normal' | 'Important' | 'Critical' | 'HNI';

export interface ClientAuditEntry {
  id: string;
  timestamp: string;
  action:
    | 'Created'
    | 'Updated'
    | 'Archived'
    | 'Restored'
    | 'Suite Toggled'
    | 'Change Requested'
    | 'Change Approved'
    | 'Change Rejected'
    | 'Cloud Synced';
  fieldSummary: string;
  actor: string;
}

export interface ClientGstinRegistration {
  id: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  branchName: string;
  registrationType: 'Regular' | 'Composition' | 'ISD' | 'SEZ' | 'Casual' | 'NRTP';
  address: string;
  effectiveDate?: string;
  isPrimary?: boolean;
  active: boolean;
}

export interface ClientAuthorizedPerson {
  id: string;
  name: string;
  designation: string;
  roleType:
    | 'Authorised Signatory'
    | 'Karta'
    | 'Coparcener'
    | 'Member'
    | 'Proprietor'
    | 'Managing Partner'
    | 'Partner'
    | 'Designated Partner'
    | 'Director'
    | 'Trustee'
    | 'Power of Attorney';
  pan: string;
  dinOrDpin?: string;
  mobile: string;
  email: string;
  dscHolder?: boolean;
  dscExpiry?: string;
  sharePct?: number;
  poaRef?: string;
  isPrimary?: boolean;
}

export interface ClientBankAccount {
  id: string;
  bankName: string;
  branchName: string;
  accountHolderName: string;
  accountType: 'Current' | 'Savings' | 'Overdraft' | 'Cash Credit' | 'Escrow' | 'FCRA';
  accountNumberMasked: string; // Stored masked as ********1234 (never raw full number in cloud/audit)
  accountLast4: string;
  ifscCode: string;
  micrCode?: string;
  isPrimaryForRefund?: boolean;
  active: boolean;
}

export interface ClientStructuredAddresses {
  registeredAddress?: string;
  residentialAddress?: string;
  officeAddress?: string;
  communicationAddress?: string;
  city?: string;
  district?: string;
  country?: string;
}

export interface ClientStatutoryNumbers {
  aadhaarMasked?: string; // XXXX-XXXX-1234
  passportMasked?: string;
  llpin?: string;
  udyamRegNo?: string;
  iecCode?: string;
  mcaRegistrationNo?: string;
  ptRegNo?: string;
  epfoCode?: string;
  esicCode?: string;
  shopsEstNo?: string;
  trust12abRegNo?: string;
  trust80gRegNo?: string;
  fcraRegNo?: string;
  partnershipDeedDate?: string;
  partnershipRegNo?: string;
  rocJurisdiction?: string;
}

export interface ClientRelationshipMeta {
  clientGroupId?: string;
  clientGroupName?: string;
  parentClientCode?: string;
  subsidiaryClientCodes?: string[];
  relatedPartyNames?: string[];
  associatedBusinesses?: string[];
  relationshipManager?: string;
  assignedManager?: string;
  assignedTeamLeader?: string;
  assignedArticles?: string;
  engagementStartDate?: string;
  engagementEndDate?: string;
  feeStructure?: string;
  annualRetainerInr?: number;
  billingStatus?: 'Current' | 'Overdue' | 'Retainer Active' | 'Hold' | 'Settled';
  internalRemarks?: string;
}

export interface ClientMaster {
  clientId: string; // e.g. CL001 (linked 1:1 with Deductor.code & all suites)
  code: string;     // Canonical Single-Source-of-Truth key across GST/ITR/TDS/Payroll/Accounting
  name: string;
  tradeName: string;
  shortName?: string;
  pan: string;
  tan: string;
  gstin: string;
  cin?: string;
  msmeTag?: string;
  constitution: string;
  constitutionCategory?: ClientConstitutionCategory;
  constitutionSubtype?: string;
  isHni?: boolean;
  hniCategory?: 'HNI Individual' | 'HNI Family' | 'Family Office' | 'Investment & Wealth Management Client' | '';
  residentialStatus?: 'Resident' | 'NRI' | 'RNOR' | 'Foreign Individual' | 'Domestic' | 'Foreign';
  dobOrIncorporation?: string;
  address: string;
  state: string;
  pinCode: string;
  jurisdiction?: string;
  addresses?: ClientStructuredAddresses;
  statutoryNumbers?: ClientStatutoryNumbers;
  gstRegistrationsList?: ClientGstinRegistration[];
  authorizedPersons?: ClientAuthorizedPerson[];
  clientBankAccounts?: ClientBankAccount[];
  relationshipMeta?: ClientRelationshipMeta;
  contactPerson: string;
  mobile: string;
  alternateMobile?: string;
  email: string;
  alternateEmail?: string;
  website?: string;
  dateOfIncorporation: string;
  category: 'Corporate' | 'Firm / LLP' | 'Individual / HUF' | 'Trust / AOP' | 'Government';
  lifecycleStatus?: ClientLifecycleStatus;
  priorityLevel?: ClientPriorityLevel;
  kycStatus?: 'Verified' | 'Pending KYC' | 'Incomplete';
  active: boolean;
  archived?: boolean;
  isDraft?: boolean;
  suitesActive: {
    gst: boolean;
    incometax: boolean;
    tds: boolean;
    payroll?: boolean;
    accounting?: boolean;
    audit?: boolean;
    banking?: boolean;
    company_tax?: boolean;
    global_tax?: boolean;
  };
  gstStateCode?: string;
  itWardCircle?: string;
  authorizedSignatory?: string;
  signatoryPan?: string;
  pendingApprovalCount?: number;
  lastSyncedAt?: string;
  syncState?: 'Synced' | 'Pending Retry' | 'Sync Error';
  createdAt?: string;
  updatedAt: string;
  auditHistory?: ClientAuditEntry[];
}

export interface ClientPortalCredentialRecord {
  id: string;
  clientId: string;
  clientCode: string;
  branchOrGstin?: string;
  portalId: string;
  portalName: string;
  portalCategory: PortalCategory;
  portalUrl: string;
  registrationIdentifier?: string;
  maskedLoginId: string;
  encryptedLoginEnvelope?: {
    encryptedEnvelope: 'AES-256-GCM-PBKDF2';
    salt: string;
    iv: string;
    ciphertext: string;
  };
  encryptedPasswordEnvelope?: {
    encryptedEnvelope: 'AES-256-GCM-PBKDF2';
    salt: string;
    iv: string;
    ciphertext: string;
  };
  hasEncryptedPassword: boolean;
  authMode: 'Password + OTP' | 'DSC Required' | 'EVC / Aadhaar OTP' | 'Password + CAPTCHA';
  dscSerialRef?: string;
  responsibleStaff: string;
  expiryDate?: string;
  status: 'Active' | 'Expiring Soon' | 'Expired' | 'Disabled' | 'Verification Pending';
  lastVerifiedAt?: string;
  lastAccessedAt?: string;
  lastAccessedBy?: string;
  notes?: string;
  updatedAt: string;
}

export interface ClientGroupRecord {
  id: string;
  groupName: string;
  groupType: 'Family Group' | 'Corporate Group' | 'Director / Partner Linked' | 'HUF & Associates';
  headClientCode: string;
  memberClientCodes: string[];
  notes?: string;
  updatedAt: string;
}

export interface ClientChangeApprovalRequest {
  id: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  changeCategory: 'PAN' | 'GSTIN' | 'Bank Details' | 'Legal Constitution' | 'Composite Sensitive Update';
  fieldChanges: Array<{
    fieldKey: string;
    fieldLabel: string;
    oldValue: string;
    newValue: string;
  }>;
  proposedPatch: Partial<ClientMaster>;
  requestedBy: string;
  requestedByRole: string;
  requestedAt: string;
  status: 'Pending Approval' | 'Approved' | 'Rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewRemarks?: string;
}

export interface ClientSyncLogEntry {
  id: string;
  timestamp: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  action: 'Create Sync' | 'Update Sync' | 'Migration Sync' | 'Manual Sync' | 'Retry Sync';
  suitesSynced: string[];
  status: 'Success' | 'Partial' | 'Failed';
  errorMessage?: string;
  retryCount: number;
  actor: string;
}

export type CentralRepoSubfolderCode =
  | '01'
  | '02'
  | '03'
  | '04'
  | '05'
  | '06'
  | '07'
  | '08'
  | '09'
  | '10'
  | '11'
  | '12'
  | '13'
  | '14'
  | '15'
  | '16'
  | '17'
  | '18';

export type DocumentApprovalStatus = 'Draft' | 'Pending Review' | 'Approved' | 'Rejected' | 'Archived';

export type SuiteDocumentAccessLevel = 'View Only' | 'Use & Import' | 'Full Access';

export interface SuiteDocumentShareGrant {
  suiteId: ManagedSuiteId;
  accessLevel: SuiteDocumentAccessLevel;
  canView: boolean;
  canDownload: boolean;
  canImportData: boolean;
  allowedRoles?: AppUserRole[];
  expiresAt?: string;
  sharedBy: string;
  sharedAt: string;
  updatedAt?: string;
  revoked?: boolean;
  revokedBy?: string;
  revokedAt?: string;
  remarks?: string;
}

export interface CentralDocumentRecord {
  id: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  categoryFolder: ClientConstitutionCategory;
  subfolderCode: CentralRepoSubfolderCode;
  subfolderName: string;
  suiteName:
    | 'Client Master'
    | 'GST'
    | 'Income Tax'
    | 'TDS/TCS'
    | 'Payroll'
    | 'Accounting'
    | 'Audit'
    | 'Banking'
    | 'Company Tax / ROC'
    | 'Legal & Litigation'
    | 'Billing'
    | 'Common';
  fy: string; // e.g. '2026-27' or 'Permanent'
  ay: string; // e.g. '2027-28' or 'Permanent'
  docCategory: string;
  docType: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  versionNumber: number;
  versionHistory?: Array<{
    versionNumber: number;
    fileName: string;
    sha256Hash: string;
    uploadedAt: string;
    uploadedBy: string;
    remarks?: string;
  }>;
  uploadDate: string;
  expiryDate?: string;
  preparedBy: string;
  reviewedBy?: string;
  approvalStatus: DocumentApprovalStatus;
  documentStatus: DocStatus;
  tags: string[];
  remarks: string;
  analysisSummary?: string;
  detectedIdentifiers?: {
    pan?: string;
    tan?: string;
    gstin?: string;
    cin?: string;
    ifsc?: string;
    entityName?: string;
    constitutionHint?: string;
    fy?: string;
    docType?: string;
    keyMetrics?: string[];
  };
  sharedWithSuites?: SuiteDocumentShareGrant[];
  originSuiteId?: ManagedSuiteId;
  sourceUploader?: string;
  recognizedClientCreated?: boolean;
  isArchived: boolean;
  customFolderId?: string;
  customFolderName?: string;
  missingTrackerKey?: string;
  linkedLegacyDocId?: string;
  serverFileId?: string;
  vaultOriginalFileName?: string;
  localPreviewDataUrl?: string; // Retained locally in browser session; NEVER synced to Firestore
  updatedAt: string;
}

export interface DocumentAuditEntry {
  id: string;
  timestamp: string;
  documentId: string;
  clientId: string;
  clientCode: string;
  fileName: string;
  action:
    | 'Uploaded'
    | 'Viewed'
    | 'Downloaded'
    | 'Renamed'
    | 'Moved'
    | 'Copied'
    | 'Tagged'
    | 'Restored'
    | 'Version Updated'
    | 'Verified'
    | 'Rejected'
    | 'Archived'
    | 'Deleted'
    | 'Bulk Exported'
    | 'Shared'
    | 'Access Updated'
    | 'Access Revoked'
    | 'Client Auto-Linked'
    | 'Suite Imported';
  actor: string;
  details: string;
}

export interface ClientPermissionSet {
  createClient: boolean;
  editClient: boolean;
  deleteClient: boolean;
  viewClient: boolean;
  viewPortalCredentials: boolean;
  editPortalCredentials: boolean;
  uploadDocuments: boolean;
  deleteDocuments: boolean;
  downloadDocuments: boolean;
  approveClientMasterChanges: boolean;
  viewClientAuditLogs: boolean;
}

export interface FilingExtra {
  stmt?: string;
  token?: string;
  cnt?: string;
  amt?: string;
  dep?: string;
  fee?: string;
  secCode?: string;
  secRate?: string;
  dedDate?: string;
  depDate?: string;
  challanAmt?: string;
  challanNo?: string;
  bsrCode?: string;
  deductorAddress?: string;
  branchName?: string;
  branchCode?: string;
  contactPerson?: string;
  contactPhone?: string;
  contactEmail?: string;
  interest201?: string;
  fee234e?: string;
  penalty?: string;
  otherCharges?: string;
  [key: string]: string | undefined;
}

export interface ChallanRow {
  id: string;
  fy?: string;
  ay?: string;
  taxAct?: 'ACT_1961' | 'ACT_2025';
  majorHead?: string; // '0020' | '0021'
  minorHead?: string; // '200' | '400' | '100'
  natureOfPayment?: string;
  section: string;
  paymentType?: 'Regular' | 'Correction' | 'Demand Payment';
  bankName?: string;
  bsr: string;
  date: string;
  challanNo: string;
  tdsAmt: string;
  surch?: string;
  cess?: string;
  interest?: string;
  fee234e?: string;
  total: string;
  status?: 'Paid' | 'Pending' | 'Verified' | 'Failed';
}

export interface DeducteeRow {
  id: string;
  pan: string;
  name: string;
  deducteeType?: 'Individual' | 'Company' | 'Firm' | 'HUF' | 'LLP' | 'AOP' | 'BOI' | 'Government' | 'Other';
  residentialStatus?: 'Resident' | 'Non-Resident';
  panStatus?: 'Valid PAN' | 'Invalid PAN' | 'PAN Not Available';
  section: string;
  natureOfPayment?: string;
  creditDate?: string;
  paymentDate: string;
  amountPaid: string;
  rate: string;
  surchargeApplicable?: 'Applicable Rate' | 'Not Applicable';
  cessApplicable?: 'Applicable Rate' | 'Not Applicable';
  lowerDeductionCert?: 'Yes' | 'No';
  certNo?: string;
  deductionType?: 'Normal Rate' | 'Lower Rate' | 'Nil Rate' | 'Higher Rate';
  deductionTiming?: 'At Credit' | 'At Payment' | 'Earlier of the Two';
  tdsDeducted: string;
  deductionDate: string;
  challanMapping?: string;
  remarks?: string;
}

export interface FilingRecord {
  id: string;
  code: string;
  fy: string;
  q: QuarterKey;
  form: string;
  due: string;
  dueCustom: boolean;
  status: FilingStatus;
  prep: string;
  filed: string;
  ack: string;
  remarks: string;
  notes: string;
  x: FilingExtra;
  challans?: ChallanRow[];
  deductees?: DeducteeRow[];
}

export type DocCategory =
  | 'Challan 281 Counterfoil'
  | 'Form 27A Signed Receipt'
  | 'FVU & Conso File'
  | 'Form 16 / 16A Batch'
  | 'Form 26AS / AIS Extract'
  | 'Form 15CA / 15CB'
  | 'Lower Deduction Cert (197)'
  | 'MSME 43B(h) Declaration'
  | 'Form 3CD Working Paper'
  | 'Justification Report'
  | 'GST JSON / Return'
  | 'ITR JSON / Ack'
  | 'Audit Report'
  | 'Notice & Order'
  | 'DSC Document'
  | 'Bank Statement'
  | 'Other Supporting Doc';

export type DocStatus = 'Verified' | 'Pending Review' | 'Issued / Filed' | 'Required' | 'Archived';

export interface ComplianceDocument {
  id: string;
  code: string;
  suite?: 'GST' | 'Income Tax' | 'TDS/TCS' | 'Accounting' | 'Banking' | 'Common';
  fy: string;
  q: QuarterKey | 'Annual';
  form: string;
  category: DocCategory;
  title: string;
  refNo: string;
  docDate: string;
  fileName?: string;
  fileSize?: string;
  version?: number;
  retentionYears?: number;
  archived?: boolean;
  status: DocStatus;
  remarks: string;
  updatedAt: string;
  linkedImportId?: string;
  serverFileId?: string;
  sha256Hash?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  analysisSummary?: string;
  detectedIdentifiers?: {
    pan?: string;
    tan?: string;
    gstin?: string;
    fy?: string;
    docType?: string;
    keyMetrics?: string[];
  };
}

export type ReconStatus =
  | 'Matched'
  | 'Missing in 26AS'
  | 'Amount Difference'
  | 'Section Mismatch'
  | 'Timing Diff (Rule 37BA)'
  | 'Higher Rate (206AA/206AB)'
  | 'Missing in Books';

export interface TdsReconRecord {
  id: string;
  code: string;
  fy: string;
  q: QuarterKey;
  partyName: string;
  pan: string;
  section: string;
  invoiceRef: string;
  booksGross: number;
  tracesGross: number;
  booksTds: number;
  tracesTds: number;
  status: ReconStatus;
  actionTaken: string;
  remarks: string;
  updatedAt: string;
}

export type NoticeType =
  | 'Sec 200A Intimation (CPC-TDS)'
  | 'Sec 201(1)/(1A) Short Deduction'
  | 'Sec 234E Late Filing Fee'
  | 'Sec 271H Penalty Notice'
  | 'Justification Report Demand'
  | 'Sec 139(9) Defective Return'
  | 'Sec 143(1) Intimation'
  | 'Other Statutory Notice';

export type NoticeStatus = 'Open' | 'Reply Drafted' | 'Submitted' | 'Resolved';

export interface NoticeRecord {
  id: string;
  code: string;
  fy: string;
  q: QuarterKey | 'Annual';
  form: string;
  noticeType: NoticeType;
  dinOrRef: string;
  issueDate: string;
  dueDate: string;
  demandAmount: number;
  paidAmount: number;
  status: NoticeStatus;
  responseDraft: string;
  remarks: string;
  updatedAt: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  module:
    | 'Filing'
    | 'Deductor'
    | 'Master Data'
    | 'Documents'
    | '26AS Recon'
    | 'Notices'
    | 'GST'
    | 'Income Tax'
    | 'Tax Audit'
    | 'ROC & Billing'
    | 'Client Connect'
    | 'FVU / TXT'
    | 'Portal'
    | 'Backup'
    | 'DSC'
    | 'Security'
    | 'Settings'
    | 'Checklist'
    | 'Update Center'
    | 'Accounting'
    | 'Banking'
    | 'Proformas'
    | 'Audit'
    | 'Payroll'
    | 'MIS'
    | 'AI Assistant'
    | 'Universal Import'
    | 'Global Tax'
    | 'Company Tax'
    | 'MCA / ROC'
    | 'TDS Control'
    | 'System'
    | 'Support'
    | 'Cloud Sync'
    | 'ERP Integrations'
    | 'Workbench';
  code?: string;
  summary: string;
}

/* ---------- TDS CERTIFICATES & FVU / TXT PROCESSOR ---------- */
export type TdsCertificateType =
  | 'Form 16'
  | 'Form 16A'
  | 'Form 16B'
  | 'Form 16C'
  | 'Form 16D'
  | 'Form 16E'
  | 'Form 15G'
  | 'Form 15H'
  | 'Form 27A'
  | 'Form 27D'
  | 'Form 130'
  | 'Form 131'
  | 'Form 132'
  | 'Form 133';

export interface TdsCertificateRecord {
  id: string;
  code: string;
  fy: string;
  taxYear?: string;
  q: QuarterKey | 'Annual';
  certType: TdsCertificateType;
  governingAct?: 'ACT_1961' | 'ACT_2025';
  deductorTan?: string;
  deductorName?: string;
  deducteePan: string;
  deducteeName: string;
  sectionCode: string;
  paymentCategory?: string;
  amountPaid: number;
  tdsRate?: number;
  tdsAmount: number;
  taxDeposited?: number;
  certificateNo: string;
  tracesCertNo?: string;
  issueDate: string;
  status: 'Draft' | 'Generated' | 'Signed & Issued';
  verificationStatus?: 'Pending Verification' | 'Verified' | 'Mismatch / Flagged' | 'Cancelled';
  reconciliationStatus?: 'Unreconciled' | 'Matched' | 'Partial Match' | 'Discrepancy';
  linkedReturnForm?: string;
  linkedChallanCin?: string;
  linkedForm141Ref?: string;
  partAStatus?: 'Available' | 'Pending' | 'N/A';
  partBStatus?: 'Available' | 'Pending' | 'N/A';
  partASalaryBreakup?: {
    grossSalary?: number;
    exemptions?: number;
    deductions?: number;
    taxableSalary?: number;
    taxPayable?: number;
  };
  sourceUploadType?: 'Manual Entry' | 'PDF Upload' | 'ZIP Upload' | 'Departmental File' | 'Generated';
  fileName?: string;
  vaultFileId?: string;
  remarks: string;
}

export interface FvuValidationIssue {
  lineNo: number;
  recordType: string;
  field: string;
  severity: 'Error' | 'Warning';
  description: string;
  suggestedFix: string;
}

export interface FvuParsedBatch {
  tan: string;
  pan: string;
  deductorName: string;
  form: string;
  normalizedForm?: string;
  quarter: string;
  fy: string;
  ay: string;
  statementType?: 'Regular' | 'Correction';
  previousTokenNo?: string;
  tokenNo?: string;
  fileCreationDate?: string;
  softwareVersion?: string;
  deductorCategory?: string;
  stateName?: string;
  email?: string;
  responsiblePerson?: string;
  responsibleDesignation?: string;
  responsiblePan?: string;
  challanCount: number;
  deducteeCount?: number;
  totalChallanAmount: number;
  totalDeductedAmount?: number;
  detectedAct?: 'ACT_1961' | 'ACT_2025';
}

export interface FvuSourceTrace {
  rawLineText: string;
  rawFields?: Record<string, string>;
}

export interface FvuRejectedRecord {
  lineNo: number;
  recordType: string;
  rawLineText: string;
  reason: string;
  field?: string;
}

export interface FvuGenuineDiscrepancy {
  id: string;
  lineNo: number;
  recordType: 'CD' | 'DD' | 'FILE';
  field: string;
  sourceValue: string;
  interpretedValue: string;
  reason: string;
  severity: 'Error' | 'Warning';
}

export interface FvuReconciliationSummary {
  totalSourceLines: number;
  totalSourceChallans: number;
  totalSourceDeductees: number;
  importedChallans: number;
  importedDeductees: number;
  displayedDeductees: number;
  attentionCount: number;
  rejectedCount: number;
  sourceTotalTdsRaw: number;
  importedTotalTdsRaw: number;
  sourceTotalChallanRaw: number;
  importedTotalChallanRaw: number;
  sourceMatchesImported: boolean;
  sourcePreservedChecksum: string;
}

export interface FvuParsedChallan {
  lineNo: number;
  srNo: number;
  bsrCode: string;
  challanNo: string;
  depositDate: string;
  majorHead?: string;
  minorHead: string;
  section: string;
  natureOfPayment?: string;
  tdsAmount: number;
  surcharge: number;
  cess: number;
  interest: number;
  fee234e?: number;
  otherAmount?: number;
  totalAmount: number;
  exactTotalAmount?: number;
  deducteeCount: number;
  bookEntryFlag?: string;
  allocatedTds?: number;
  unallocatedBalance?: number;
  sourceTrace?: FvuSourceTrace;
}

export interface FvuParsedDeductee {
  lineNo: number;
  srNo: number;
  challanSrNo: number;
  challanNoRef?: string;
  partyCode?: string;
  partyType: string;
  pan: string;
  panValid?: boolean;
  name: string;
  section: string;
  natureOfPayment?: string;
  creditDate?: string;
  paymentDate: string;
  deductionDate?: string;
  amountPaid: number;
  exactAmountPaid?: number;
  rate: number;
  tdsAmount: number;
  exactTdsAmount?: number;
  surcharge?: number;
  cess?: number;
  totalTaxDeposited: number;
  reasonCode?: string;
  deductionFlag?: 'Normal' | 'Lower (197)' | 'Nil (197A/194C)' | 'Higher (206AA)' | 'Transporter (194C)';
  certNo?: string;
  ldcStatus?: 'Available in Source' | 'Not available in source' | 'Linked Certificate' | 'Invalid / Expired Cert';
  linkedLdcId?: string;
  bookEntryFlag?: string;
  sourceTrace?: FvuSourceTrace;
}

export type FvuProcessingStatus =
  | 'Uploaded'
  | 'Processing'
  | 'Successfully Imported'
  | 'Validation Failed'
  | 'Re-imported';

export interface FvuProcessingRecord {
  id: string;
  timestamp: string;
  fileName: string;
  fileFormat: string;
  fileSize?: string;
  fvuVersion: string;
  tan: string;
  fy: string;
  quarter: string;
  form: string;
  statementType?: 'Regular' | 'Correction';
  challanCount: number;
  deducteeCount: number;
  totalTds: number;
  totalChallanAmount?: number;
  isFvuValid: boolean;
  errorCount: number;
  warningCount: number;
  issues: FvuValidationIssue[];
  parsedBatch?: FvuParsedBatch;
  parsedChallans?: FvuParsedChallan[];
  parsedDeductees?: FvuParsedDeductee[];
  rejectedRecords?: FvuRejectedRecord[];
  sourceDiscrepancies?: FvuGenuineDiscrepancy[];
  reconciliationSummary?: FvuReconciliationSummary;
  rawLineCount?: number;
  rawChecksumSha256?: string;
  rawText: string;
  code?: string;
  processingStatus?: FvuProcessingStatus;
  importMode?: 'replace' | 'merge' | 'reimport';
  replacedRecordId?: string;
  importedAt?: string;
  targetQuarter?: QuarterKey;
  targetFy?: string;
  targetCode?: string;
  serverFileId?: string;
  supersededById?: string;
}

/* ---------- GST SUITE (ALL 17 APPLICABLE FORMS) ---------- */
export type GstReturnType =
  | 'GSTR-1'
  | 'GSTR-1A'
  | 'GSTR-2A'
  | 'GSTR-2B'
  | 'GSTR-3B'
  | 'GSTR-4'
  | 'GSTR-5'
  | 'GSTR-5A'
  | 'GSTR-6'
  | 'GSTR-7'
  | 'GSTR-8'
  | 'GSTR-9'
  | 'GSTR-9C'
  | 'GSTR-10'
  | 'GSTR-11'
  | 'CMP-08'
  | 'ITC-04';

export type GstReturnStatus = 'Not Started' | 'Data Pending' | 'Prepared' | 'Filed' | 'Nil Filed';

export interface GstReturnRecord {
  id: string;
  code: string;
  fy: string;
  gstin: string;
  period: string; // e.g. "Apr-2026" or "Q1 (Apr-Jun)"
  returnType: GstReturnType;
  dueDate: string;
  filedDate: string;
  arn: string;
  taxableValue: number;
  outputTax: number;
  itcClaimed: number;
  cashPaid: number;
  lateFee?: number;
  interest?: number;
  status: GstReturnStatus;
  remarks: string;
}

export interface GstRegistrationRecord {
  id: string;
  code: string;
  gstin: string;
  legalName: string;
  tradeName: string;
  stateName: string;
  stateCode: string;
  registrationType: 'Regular' | 'Composition' | 'Casual Taxable' | 'ISD' | 'TDS Deductor' | 'TCS E-Com' | 'SEZ Unit' | 'NRTP';
  effectiveDate: string;
  filingFrequency: 'Monthly' | 'QRMP (Quarterly)' | 'Annual';
  status: 'Active' | 'Suspended' | 'Cancelled';
  remarks: string;
}

export interface GstChallanRecord {
  id: string;
  code: string;
  fy: string;
  gstin: string;
  cpin: string;
  challanDate: string;
  period: string;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  interest: number;
  lateFee: number;
  totalAmount: number;
  paymentMode: 'Net Banking' | 'NEFT/RTGS' | 'UPI' | 'Over the Counter';
  status: 'Generated' | 'Paid' | 'Failed';
  remarks: string;
}

export interface GstNoticeRecord {
  id: string;
  code: string;
  fy: string;
  gstin: string;
  formRef: string; // e.g. ASMT-10, DRC-01, DRC-07
  refNo: string;
  issueDate: string;
  dueDate: string;
  demandTax: number;
  demandInterest: number;
  demandPenalty: number;
  status: 'Open' | 'Reply Filed' | 'Order Passed' | 'Dropped / Resolved';
  remarks: string;
}

export interface GstJsonImportRecord {
  id: string;
  timestamp: string;
  fileName: string;
  code: string;
  gstin: string;
  formType: string;
  period: string;
  mappedCount: number;
  unmappedFields: Array<{ path: string; valueSummary: string }>;
  summary: string;
}

export type Gst2bMatchStatus =
  | 'Matched'
  | 'Missing in GSTR-2B'
  | 'Amount Mismatch'
  | 'Ineligible Sec 17(5)'
  | 'Only in GSTR-2B';

export interface Gst2bReconItem {
  id: string;
  code: string;
  fy: string;
  period: string;
  supplierName: string;
  supplierGstin: string;
  invoiceNo: string;
  invoiceDate: string;
  booksItc: number;
  gstr2bItc: number;
  status: Gst2bMatchStatus;
  remarks: string;
}

export interface GstRegisterInvoice {
  id: string;
  code: string;
  fy: string;
  period: string;
  registerType: 'Sales' | 'Purchase';
  supplyCategory: 'B2B' | 'B2CL' | 'B2CS' | 'Export' | 'CDNR' | 'RCM' | 'ISD' | 'Exempt';
  partyGstin: string;
  partyName: string;
  invoiceNo: string;
  invoiceDate: string;
  placeOfSupply: string;
  hsnCode: string;
  taxRate: number;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  itcEligible: boolean;
  ineligibleSec17_5?: boolean;
  reverseCharge?: boolean;
  remarks?: string;
}

export interface GstElectronicLedgerRecord {
  id: string;
  code: string;
  fy: string;
  period: string;
  gstin: string;
  cashIgst: number;
  cashCgst: number;
  cashSgst: number;
  cashCess: number;
  creditIgst: number;
  creditCgst: number;
  creditSgst: number;
  creditCess: number;
  liabilityIgst: number;
  liabilityCgst: number;
  liabilitySgst: number;
  liabilityCess: number;
  interestDue: number;
  lateFeeDue: number;
  updatedAt: string;
}

/* ---------- INCOME TAX & ITR SUITE ---------- */
export type ItrFormType = 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4' | 'ITR-5' | 'ITR-6' | 'ITR-7' | 'ITR-U';
export type ItrFilingStatus =
  | 'Not Started'
  | 'Computation Ready'
  | 'Filed (Pending e-Verify)'
  | 'e-Verified'
  | 'Processed u/s 143(1)'
  | 'Defective u/s 139(9)';

export interface ItrFilingRecord {
  id: string;
  code: string;
  fy: string;
  applicableAct?: '1961' | '2025';
  pan: string;
  itrForm: ItrFormType;
  regime: 'New Regime (115BAC)' | 'Old Regime';
  auditRequired: boolean;
  totalIncome: number;
  taxPayable: number;
  tdsAdvancePaid: number;
  refundOrPayable?: number;
  dueDate: string;
  filedDate: string;
  ackNo: string;
  eVerifyStatus: 'Pending' | 'e-Verified' | 'CPC Processed';
  defectiveNoticeRef?: string;
  status: ItrFilingStatus;
  remarks: string;
  filingSection?: string;
  itrUWindow?: '0-12m (25%)' | '12-24m (50%)' | '24-36m (60%)' | '36-48m (70%)';
  additionalTax140B?: number;
  headSummary?: {
    salary: number;
    houseProperty: number;
    pgbp: number;
    capitalGains: number;
    otherSources: number;
    chapVIA: number;
  };
  headSchedules?: HeadOfIncomeSchedules;
}

export interface HeadOfIncomeSchedules {
  salary?: {
    basicAndAllowances: number;
    perquisitesAndProfits: number;
    exemptAllowancesSec10: number;
    entertainmentAllowance16ii: number;
    professionalTax16iii: number;
    gratuityLeaveExempt10?: number;
    employerNps80CCD2?: number;
  };
  houseProperty?: {
    propertyType: 'Self-Occupied' | 'Let-Out' | 'Both';
    grossRentReceived: number;
    municipalTaxesPaid: number;
    interestBorrowedCapital24b: number;
    arrearsRentReceived?: number;
    preConstructionInt24b?: number;
  };
  pgbp?: {
    mode:
      | 'Regular Books'
      | 'Presumptive 44AD (6%/8%)'
      | 'Presumptive 44ADA (50%)'
      | 'Presumptive 44AE (Goods Carriage)';
    grossTurnoverOrReceipts: number;
    digitalReceipts?: number;
    cashReceipts?: number;
    netProfitAsPerBooks: number;
    disallowancesSec37_40a_43Bh: number;
    msme43BhDisallowance?: number;
    partnerRemun40b?: number;
    sec44aePresumptive?: number;
    depreciationSec32: number;
  };
  capitalGains?: {
    stcg111A: number;
    stcgOthers: number;
    ltcg112A: number;
    ltcgOthers: number;
    exemptionsSec54_54F: number;
    sec54EC_bonds?: number;
    cgPreJuly2024PropertyChoice?: '12.5%_no_index' | '20%_with_index';
    unlistedBuybackLoss2_22_f?: number;
  };
  otherSources?: {
    savingsInterest: number;
    fdAndBondsInterest: number;
    dividendIncome: number;
    buybackDeemedDividend2_22_f?: number;
    familyPensionGross: number;
    winnings115BB: number;
    vdaCrypto115BBH?: number;
    onlineGaming115BBJ?: number;
    gifts56_2_x?: number;
    otherMiscIncome: number;
  };
  lossesSetOff?: {
    bfHousePropertyLoss: number;
    bfBusinessLoss: number;
    bfStcl: number;
    bfLtcl: number;
    currentYrSetOffApplied: number;
  };
  chapVIA?: {
    sec80C: number;
    sec80CCD1B: number;
    sec80CCD2: number;
    sec80D: number;
    sec80E: number;
    sec80G: number;
    sec80TTA_TTB: number;
    otherVia: number;
  };
}

export interface TaxComputationRecord {
  id: string;
  code: string;
  fy: string;
  assesseeName: string;
  pan: string;
  category: 'Individual (<60)' | 'Senior Citizen (60-80)' | 'Super Senior (80+)' | 'Firm / LLP' | 'Domestic Company';
  salaryIncome: number;
  housePropertyIncome: number;
  businessIncome: number;
  capitalGains: number;
  otherSources: number;
  deductions80C: number;
  deductions80D: number;
  deductionsOther: number;
  tdsAndAdvanceTax: number;
  advanceTaxPaid?: number;
  selfAssessmentTax?: number;
  tcsCollected?: number;
  foreignTaxCredit?: number;
  interest234A?: number;
  interest234B?: number;
  interest234C?: number;
  recommendedRegime: 'New' | 'Old';
  oldRegimeTax: number;
  newRegimeTax: number;
  notes: string;
  updatedAt: string;
  linkedItrId?: string;
  headSchedules?: HeadOfIncomeSchedules;
}

export interface ItrFormWorkbenchState {
  key: string; // `${code}|${fy}|${itrForm}`
  code: string;
  fy: string;
  itrForm: ItrFormType;
  actRegime: 'ACT_1961' | 'ACT_2025';
  taxRegime: 'New' | 'Old';
  filingSection: string;
  residentialStatus: 'ROR' | 'RNOR' | 'NR';
  employerCategory?: 'Private' | 'PSU' | 'Govt' | 'Pensioner';
  bankIfsc?: string;
  bankAccountMasked?: string;
  bankName?: string;
  form10IeaAck?: string;
  auditFlag44AB?: boolean;
  auditFormType?: '3CA-3CD' | '3CB-3CD' | '10B' | '10BB' | 'None';
  auditUdin?: string;
  // Form-specific schedules
  housePropertiesCount?: number;
  scheduleFaForeignAssetsValue?: number;
  scheduleFaForeignIncome?: number;
  scheduleAlImmovableValue?: number;
  scheduleAlMovableValue?: number;
  scheduleAlLiabilities?: number;
  proprietorBalanceSheetCapital?: number;
  proprietorBalanceSheetTotal?: number;
  pgbpTurnover?: number;
  pgbpDigitalReceipts?: number;
  pgbpCashReceipts?: number;
  pgbp44adRate?: number;
  pgbp44aeHeavyVehicles?: number;
  pgbp44aeLightVehicles?: number;
  pgbp44aeMonths?: number;
  depreciation32Allowable?: number;
  partnerDetailsSummary?: string;
  partnerRemuneration40b?: number;
  partnerInterest40b?: number;
  amt115JcTax?: number;
  companyCin?: string;
  companySubType?: 'Domestic Regular' | 'Domestic 115BAA (22%)' | 'Domestic 115BAB (15%)' | 'Foreign Company (35%)';
  mat115JbBookProfit?: number;
  relatedPartyTxnAmount?: number;
  trust12AbUrn?: string;
  trustReceiptsVoluntary?: number;
  trustCorpus11_1_d?: number;
  trustApplication85Pct?: number;
  trustForm10Accumulation?: number;
  trustAnonymous115Bbc?: number;
  itrUOriginalAck?: string;
  itrUReason?: string;
  itrUWindow?: '0-12m (25%)' | '12-24m (50%)' | '24-36m (60%)' | '36-48m (70%)';
  prevYearIncome?: number;
  prevYearTax?: number;
  headSchedules: HeadOfIncomeSchedules;
  tdsCreditClaimed: number;
  tcsCreditClaimed: number;
  advanceTaxPaid: number;
  selfAssessmentPaid: number;
  updatedAt: string;
  validatedOk?: boolean;
}

export interface ItImportParsedDetails {
  personalInfo?: {
    assesseeName?: string;
    pan?: string;
    dobOrDoi?: string;
    aadhaar?: string;
    mobile?: string;
    email?: string;
    address?: string;
    state?: string;
    pinCode?: string;
    wardCircle?: string;
    constitution?: string;
    category?: 'Corporate' | 'Firm / LLP' | 'Individual / HUF' | 'Trust / AOP' | 'Government';
    filingSection?: string;
    employerCategory?: string;
  };
  incomeBreakdown?: {
    salary: number;
    houseProperty: number;
    businessProfession: number;
    capitalGains: number;
    otherSources: number;
    exemptIncome?: number;
    grossTotalIncome: number;
  };
  deductionsBreakdown?: {
    sec80C: number;
    sec80D: number;
    sec80CCD: number;
    sec80G: number;
    otherChapVIA: number;
    totalChapVIA: number;
  };
  taxSummary?: {
    itrForm?: ItrFormType;
    detectedFy?: string;
    ay?: string;
    recommendedRegime?: 'New' | 'Old';
    oldTaxableIncome?: number;
    newTaxableIncome?: number;
    oldTotalTax?: number;
    newTotalTax?: number;
    savings?: number;
    tdsAndAdvanceTax?: number;
    advanceTaxPaid?: number;
    selfAssessmentTax?: number;
    netPayableOrRefund?: number;
  };
  tdsSchedule?: Array<{
    deductorName: string;
    tan: string;
    section: string;
    grossAmount: number;
    tdsAmount: number;
    source: string;
  }>;
  bankAccounts?: Array<{
    bankName: string;
    ifsc: string;
    accountNo: string;
    accountType?: string;
  }>;
}

export interface ItImportedRecord {
  id: string;
  timestamp: string;
  docType: 'PrefilledITR' | 'AIS' | 'TIS' | 'Form26AS';
  fileName: string;
  code: string;
  pan: string;
  ay: string;
  fy?: string;
  mappedFieldsCount: number;
  summary: string;
  mappedSummary: Array<{ field: string; target: string; value: string }>;
  unmappedData: Array<{ keyPath: string; valuePreview: string }>;
  parsedDetails?: ItImportParsedDetails;
  linkedDocumentId?: string;
  linkedItrId?: string;
  linkedCompId?: string;
  icaiNotes?: string[];
}

/* ---------- FORM-WISE CANONICAL ITR SUITE (ITR-1..ITR-7, AY 2026-27) ---------- */
export type CanonicalItrFormId = 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4' | 'ITR-5' | 'ITR-6' | 'ITR-7' | 'ITR-U';

export type ItrSheetStatus = 'Not Started' | 'Partly Filled' | 'Complete' | 'Has Errors';

export type FieldProvenanceSource =
  | 'portal_prefill'
  | 'ais'
  | 'form_26as'
  | 'imported_schedule'
  | 'books'
  | 'computed'
  | 'manual';

export type ItrPrefillSource = FieldProvenanceSource;

export interface FieldProvenanceEntry {
  path: string;
  label: string;
  source: FieldProvenanceSource;
  originalPrefillValue?: string | number | boolean | null;
  currentValue: string | number | boolean | null;
  fileName?: string;
  jsonPath?: string;
  importedAt: string;
  modifiedBy?: string;
  modifiedAt?: string;
  overrideReason?: string;
}

export interface PrefillUploadArchiveMeta {
  id: string;
  sha256: string;
  fileName: string;
  fileSizeBytes: number;
  format: 'JSON' | 'XML' | 'AIS' | 'FORM26AS' | 'CSV' | 'XLSX' | 'ZIP';
  detectedForm: CanonicalItrFormId | 'UNKNOWN';
  detectedAy: string;
  detectedSchemaVersion: string;
  uploader: string;
  uploadedAt: string;
  clientCode: string;
  fieldsFilled: number;
  unrecognizedKeysCount: number;
  quarantinedRowsCount: number;
  adapterNotes: string[];
}

export interface UnrecognizedSchemaKeyLog {
  id: string;
  fileName: string;
  jsonPath: string;
  keyName: string;
  valueType: string;
  valuePreview: string;
  loggedAt: string;
}

export interface QuarantinedScheduleRow {
  id: string;
  scheduleId: string;
  fileName: string;
  rowNumber: number;
  rawRow: Record<string, string | number>;
  errors: string[];
  resolved?: boolean;
}

export interface ReconcileComparisonItem {
  id: string;
  fieldPath: string;
  label: string;
  category: 'Income' | 'Deductions' | 'Taxes Paid' | 'Bank & Personal' | 'Schedule';
  prefillValue: number | string;
  aisValue: number | string;
  form26AsValue: number | string;
  booksValue: number | string;
  importedScheduleValue?: number | string;
  varianceAmount: number;
  likelyCause: string;
  selectedSource?: FieldProvenanceSource;
  resolvedValue?: number | string;
  resolutionReason?: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface Schedule112ARow {
  id: string;
  isin: string;
  shareName: string;
  noOfShares: number;
  salePricePerShare: number;
  fullValueConsideration: number;
  costOfAcquisitionWithoutIndex: number;
  fmvAsOn31Jan2018: number;
  expenditureWholly: number;
  totalDeductions: number;
  balanceGain: number;
  source?: FieldProvenanceSource;
}

export interface ScheduleVdaRow {
  id: string;
  assetDescription: string;
  dateOfAcquisition: string;
  dateOfTransfer: string;
  headOfIncome: 'Capital Gain' | 'Business Income';
  costOfAcquisition: number;
  considerationReceived: number;
  incomeTaxable115BBH: number;
}

export interface ScheduleTdsCreditRow {
  id: string;
  tan: string;
  deductorName: string;
  section: string;
  headOfIncome: string;
  grossReceipt: number;
  tdsDeducted: number;
  tdsClaimedThisYear: number;
  unclaimedBroughtForward: number;
  source: FieldProvenanceSource;
}

export interface ScheduleTcsCreditRow {
  id: string;
  tan: string;
  collectorName: string;
  section: string;
  grossCollection: number;
  tcsCollected: number;
  tcsClaimedThisYear: number;
  source: FieldProvenanceSource;
}

export interface ScheduleAdvanceTaxRow {
  id: string;
  bsrCode: string;
  dateOfDeposit: string;
  challanSerialNo: string;
  amount: number;
  source: FieldProvenanceSource;
}

export interface CanonicalHousePropertyItem {
  id: string;
  address: string;
  pinCode: string;
  ownershipType: 'Self-Occupied' | 'Let-Out' | 'Deemed Let-Out';
  grossRentReceived: number;
  unrealizedRent: number;
  municipalTaxPaid: number;
  interestBorrowed24b: number;
  arrearsReceived25A: number;
}

export interface CanonicalBankAccountItem {
  id: string;
  ifsc: string;
  bankName: string;
  accountNumber: string;
  accountType: 'Savings' | 'Current' | 'Cash Credit' | 'Overdraft' | 'Non-Resident';
  useForRefund: boolean;
  source?: FieldProvenanceSource;
}

export interface CanonicalShareholderRow {
  id: string;
  name: string;
  panOrPassport: string;
  category: 'Promoter' | 'Public' | 'Institutional' | 'Key Managerial';
  faceValuePerShare: number;
  numberOfShares: number;
  amountPaidUp: number;
}

export interface CanonicalItrReturnRecord {
  id: string; // `${clientCode}|${ay}|${formType}`
  clientCode: string;
  ay: string; // e.g. '2026-27'
  fy: string; // e.g. '2025-26'
  formType: CanonicalItrFormId;
  utilityVersion: string;
  schemaVersion: string;
  rulesVersion: string;
  prefillStructureStatus: 'Assumed' | 'Verified Schema';
  reviewStatus: 'Draft' | 'Reviewed';
  reviewedBy?: string;
  reviewedAt?: string;
  activeEditorName?: string;
  activeEditorSince?: string;
  lastSavedAt: string;
  lastAutosavedAt?: string;
  personalInfo: {
    firstName: string;
    middleName: string;
    surNameOrOrgName: string;
    pan: string;
    aadhaarNo: string;
    cin: string;
    dobOrDoi: string;
    employerCategory: 'Others' | 'Central Govt' | 'State Govt' | 'PSU' | 'Pensioners';
    residentialStatus: 'RES' | 'RNOR' | 'NR';
    filingSection: '139(1)' | '139(4)' | '139(5)' | '139(8A)' | '142(1)' | '148';
    regimeOpted: 'New' | 'Old';
    form10IeaAckNo: string;
    form10IeaDate: string;
    flatDoorBuilding: string;
    roadStreet: string;
    localityArea: string;
    townCity: string;
    stateCode: string;
    countryCode: string;
    pinCode: string;
    mobile: string;
    email: string;
    natureOfBusinessCode: string;
    natureOfBusinessDesc: string;
    revisedReturn234IFee?: number;
  };
  filing139_8A: {
    applicable: boolean;
    originalAckNo: string;
    originalFilingDate: string;
    reasonCode: string;
    windowSlab: '0-12m (25%)' | '12-24m (50%)' | '24-36m (60%)' | '36-48m (70%)';
    additionalTax140B: number;
  };
  auditDetails: {
    liable44AA: boolean;
    liable44AB: boolean;
    auditForm: 'None' | '3CA-3CD' | '3CB-3CD' | '10B' | '10BB';
    auditorName: string;
    auditorMembershipNo: string;
    auditorFirmRegNo: string;
    auditDate: string;
    udin: string;
  };
  salary: {
    salary17_1: number;
    perquisites17_2: number;
    profitsInLieu17_3: number;
    hraExempt10_13A: number;
    otherExempt10: number;
    entertainmentAllowance16ii: number;
    professionalTax16iii: number;
    employerNps80CCD2: number;
  };
  houseProperties: CanonicalHousePropertyItem[];
  pgbp: {
    mode: 'Regular' | '44AD' | '44ADA' | '44AE';
    turnoverGross: number;
    digitalReceipts: number;
    cashReceipts: number;
    presumptiveProfit: number;
    netProfitBooks: number;
    depreciation32: number;
    disallowances43BhMsme: number;
    disallowances40a_37: number;
    partnerRemun40b: number;
    sec44aeHeavyCount: number;
    sec44aeOtherCount: number;
    sec44aeIncome: number;
    balanceSheetTotal: number;
    manufacturingDirectCost: number;
    tradingGrossProfit: number;
    indAsApplicable: boolean;
    audit43BhDisallow?: number;
    tps92Ce2A?: number;
    itr4Financials?: {
      sundryDebtors?: number;
      sundryCreditors?: number;
      stockInTrade?: number;
      cashBalance?: number;
      bankBalance?: number;
      partnersOwnCapital?: number;
      securedLoans?: number;
      unsecuredLoans?: number;
      fixedAssets?: number;
    };
  };
  capitalGains: {
    stcg111A: number;
    stcgOthers: number;
    ltcg112A_computed: number;
    ltcg112_20pct: number;
    ltcg112_125pct: number;
    exemption54_54F: number;
    exemption54EC: number;
    buybackLoss46A?: number;
    schedule112ARows: Schedule112ARow[];
    schedule115ADRows: Schedule112ARow[];
  };
  vdaRows: ScheduleVdaRow[];
  otherSources: {
    savingsInterest: number;
    fdInterest: number;
    dividendIncome: number;
    buybackDeemedDividend: number;
    familyPension: number;
    winnings115BB_BBJ: number;
    otherMisc: number;
    exemptIncomeTotal: number;
  };
  losses: {
    bfHpLoss: number;
    bfBusinessLoss: number;
    bfUnabsorbedDep: number;
    bfStcl: number;
    bfLtcl: number;
    cylaSetOff: number;
    bflaSetOff: number;
    cflCarryForward: number;
    cfl115BacOptOut?: number;
  };
  deductionsVia: {
    sec80C: number;
    sec80CCC: number;
    sec80CCD1: number;
    sec80CCD1B: number;
    sec80CCD2: number;
    sec80D: number;
    sec80DD: number;
    sec80DDB: number;
    sec80E: number;
    sec80EE: number;
    sec80EEA: number;
    sec80EEB: number;
    sec80G: number;
    sec80GGA: number;
    sec80GGB: number;
    sec80GGC: number;
    sec80IAC: number;
    sec80LA: number;
    sec80M: number;
    sec80P: number;
    sec80TTA: number;
    sec80TTB: number;
    sec80U: number;
    sec10AA: number;
  };
  matAmt: {
    matApplicable115JB: boolean;
    bookProfit115JB: number;
    matLiability: number;
    matCreditUtilized: number;
    amtApplicable115JC: boolean;
    adjustedTotalIncome115JC: number;
    amtLiability: number;
    amtCreditUtilized: number;
  };
  corporateAndTrust: {
    companyType: 'Domestic Regular' | 'Domestic 115BAA' | 'Domestic 115BAB' | 'Foreign';
    subsidiaryCount: number;
    shareholdersSh1: CanonicalShareholderRow[];
    shareholdersSh2: CanonicalShareholderRow[];
    alImmovableAssets: number;
    alMovableAssets: number;
    alLiabilities: number;
    trustReg12AbUrn: string;
    trustReceiptsAi: number;
    trustVoluntaryVc: number;
    trustApplicationRevenueEr: number;
    trustApplicationCapitalEc: number;
    trustAccumulationForm10: number;
    trustAnonymous115Bbc: number;
    accretedIncome115TD: number;
    specifiedIncome115BBI: number;
    gstReportedTurnover: number;
    foreignAssetsValueTrFa: number;
    foreignIncomeFsi: number;
    ptiIncome: number;
    esopTaxDeferred: number;
    darpanId?: string;
    fcraRegNo?: string;
    specifiedPersons13_3?: string;
    rule10TiaSafeHarbour?: boolean;
  };
  tdsRows: ScheduleTdsCreditRow[];
  tcsRows: ScheduleTcsCreditRow[];
  advanceAndSelfTaxRows: ScheduleAdvanceTaxRow[];
  bankAccounts: CanonicalBankAccountItem[];
  verification: {
    assesseeFullName: string;
    fatherOrRepName: string;
    capacity: 'Self' | 'Representative' | 'Karta' | 'Partner' | 'Managing Director' | 'Authorised Signatory';
    verifierPan: string;
    place: string;
    date: string;
  };
  // Complete preserved JSON root for 100% lossless round-trip export
  preservedRootJson?: Record<string, any> | null;
  fieldProvenance: Record<string, FieldProvenanceEntry>;
  fieldOverrideAudit: Array<{
    id: string;
    path: string;
    previousValue: string | number | boolean | null;
    newValue: string | number | boolean | null;
    reason: string;
    actor: string;
    timestamp: string;
  }>;
  uploadArchives: PrefillUploadArchiveMeta[];
  unrecognizedKeys: UnrecognizedSchemaKeyLog[];
  quarantinedRows: QuarantinedScheduleRow[];
  reconciliationItems: ReconcileComparisonItem[];
  booksMappingVersion?: string;
  booksMappings?: Array<{
    id: string;
    ledgerName: string;
    ledgerAmount: number;
    computationLine: string;
    scheduleId: string;
    jsonPath: string;
  }>;
  sheetCompletionNotes?: Record<string, ItrSheetStatus>;
}

export interface GapRegisterItem {
  id: string;
  area: 'JSON Schema' | 'Prefill Sample' | 'XML Layout' | 'Validation PDF' | 'CSV Template' | 'Prior AY Utility' | 'Portal-Only Rule';
  formScope: string;
  title: string;
  status: 'MISSING_ATTACHMENT' | 'ASSUMED' | 'PROVISIONAL' | 'NO_XML_SAMPLE' | 'PORTAL_ONLY_GAP' | 'USER_VERIFIED';
  whyItMatters: string;
  currentSafeBehavior: string;
  requestedArtifact: string;
  verifiedFileName?: string;
  verifiedAt?: string;
}

export interface UploadedOfficialSchemaPack {
  id: string;
  formType: CanonicalItrFormId;
  ay: string;
  schemaVersion: string;
  fileName: string;
  sha256: string;
  uploadedAt: string;
  topLevelSectionCount: number;
  definitionCount: number;
  schemaJson: Record<string, any>;
}

/* ---------- DUE DATE CALENDAR & PORTAL INTEGRATION ---------- */
export interface DueDateExtensionLog {
  id: string;
  changedAt: string;
  previousDate: string;
  newExtendedDate: string;
  notificationRef: string;
  sourceUrl: string;
  remarks: string;
}

export interface DueDateCalendarItem {
  id: string;
  suite: 'GST' | 'Income Tax' | 'TDS/TCS' | 'Tax Audit';
  fy: string;
  ay: string;
  ty: string;
  quarterOrPeriod: string;
  returnType: string;
  clientApplicability: string;
  statutoryDueDate: string;
  extendedDueDate: string;
  notificationRef: string;
  sourceUrl: string;
  effectiveDate: string;
  extensionHistory: DueDateExtensionLog[];
}

export type PortalCategory =
  | 'Direct Tax'
  | 'GST & Indirect Tax'
  | 'Corporate & MCA'
  | 'Statutory & Regulatory';

export interface PortalCredentialProfile {
  id: string;
  clientCode: string;
  portalId: string;
  portalName: string;
  portalCategory: PortalCategory;
  portalUrl: string;
  registrationIdentifier?: string;
  maskedLoginId: string;
  encryptedLoginEnvelope?: {
    encryptedEnvelope: 'AES-256-GCM-PBKDF2';
    salt: string;
    iv: string;
    ciphertext: string;
  };
  encryptedPasswordEnvelope?: {
    encryptedEnvelope: 'AES-256-GCM-PBKDF2';
    salt: string;
    iv: string;
    ciphertext: string;
  };
  hasEncryptedPassword?: boolean;
  authType: 'Password + OTP' | 'DSC Required' | 'EVC / Aadhaar OTP' | 'Password + CAPTCHA';
  signatoryName?: string;
  lastAccessedAt?: string;
  lastAccessedBy?: string;
  notes?: string;
  updatedAt: string;
}

export interface PortalDiagnosticLog {
  id: string;
  timestamp: string;
  portal: 'GSTN' | 'Income Tax e-Filing' | 'Income Tax India' | string;
  portalId?: string;
  clientCode?: string;
  actor?: string;
  action?: 'Portal Launch' | 'Credential Updated' | 'Credential Deleted' | 'Compliance Check';
  url: string;
  status: 'Reachable' | 'Error' | 'Popup Blocked' | 'Session Ended' | 'Launched';
  httpStatus?: number;
  latencyMs?: number;
  message: string;
}

export interface ImportExportHistoryItem {
  id: string;
  timestamp: string;
  direction: 'Import' | 'Export';
  suite: 'GST' | 'Income Tax' | 'TDS/TCS' | 'Accounting' | 'Banking' | 'Proformas' | 'Audit' | 'Payroll' | 'MIS' | 'Common';
  format: 'JSON' | 'TXT' | 'FVU' | 'XLSX' | 'PDF' | 'XML';
  fileName: string;
  recordCount: number;
  status: 'Success' | 'With Warnings' | 'Failed';
  notes: string;
}

/* ---------- TAX AUDIT (3CD, 43B(h), UDIN) ---------- */
export type AuditClauseStatus = 'Verified' | 'Observation Noted' | 'Pending Working Paper' | 'Not Applicable';

export interface AuditClauseItem {
  id: string;
  code: string;
  fy: string;
  clauseNo: string;
  title: string;
  wpRef: string;
  status: AuditClauseStatus;
  auditorNote: string;
}

export interface Msme43bhItem {
  id: string;
  code: string;
  fy: string;
  vendorName: string;
  udyamNo: string;
  enterpriseType: 'Micro' | 'Small';
  writtenAgreement: boolean;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  paymentDate: string;
  amount: number;
  remarks: string;
}

export interface UdinRecord {
  id: string;
  code: string;
  fy: string;
  udinNumber: string;
  docCategory: 'Form 3CB-3CD' | 'Statutory Audit (Sec 143)' | 'Form 15CB' | 'Net Worth / Turnover Cert' | 'Form 10B/10BB' | 'Other Attest';
  partnerName: string;
  genDate: string;
  remarks: string;
}

/* ---------- ROC, DSC & PRACTICE BILLING ---------- */
export type RocFormType = 'AOC-4' | 'MGT-7 / 7A' | 'ADT-1' | 'DIR-3 KYC' | 'DPT-3' | 'MSME-1' | 'LLP Form 8' | 'LLP Form 11';

export interface RocFilingRecord {
  id: string;
  code: string;
  fy: string;
  cinOrLlpin: string;
  form: RocFormType;
  dueDate: string;
  filedDate: string;
  srn: string;
  feePaid: number;
  status: 'Not Started' | 'Prepared' | 'Filed' | 'Approved';
  remarks: string;
}

export interface DscTokenRecord {
  id: string;
  code: string;
  holderName: string;
  pan: string;
  provider: string;
  cls: 'Class 3 Ind' | 'Class 3 Org' | 'DGFT';
  serialNumber?: string;
  issuingCa?: string;
  issueDate?: string;
  expiryDate: string;
  tokenLocation: string;
  authorizedSignatory?: string;
  dscStatus?: 'Active' | 'Expiring Soon' | 'Expired' | 'Revoked';
  renewalStatus?: 'Not Due' | 'Renewal Initiated' | 'Renewed' | 'Overdue';
  remarks: string;
}

export interface FeeInvoiceRecord {
  id: string;
  code: string;
  fy: string;
  invoiceNo: string;
  invoiceDate: string;
  serviceDescription: string;
  baseFee: number;
  gstAmount: number;
  tdsDeductedByClient: number;
  receivedAmount: number;
  status: 'Unpaid' | 'Partially Paid' | 'Paid';
  remarks: string;
}

/* ---------- CLIENT CONNECT, TASKS, USERS, SETTINGS & MAINTENANCE ---------- */
export interface ClientCommEntry {
  id: string;
  code: string;
  fy: string;
  date: string;
  channel: 'WhatsApp' | 'Email' | 'Phone Call' | 'Client Meeting' | 'Portal Share';
  subject: string;
  summary: string;
  followUpDate: string;
  status: 'Sent / Logged' | 'Awaiting Client Docs' | 'Closed';
}

export interface ComplianceTaskItem {
  id: string;
  code: string;
  suite: 'GST' | 'Income Tax' | 'TDS/TCS' | 'Accounting' | 'Banking' | 'Common';
  fy: string;
  title: string;
  assignedTo: string;
  dueDate: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Open' | 'In Progress' | 'Completed';
  checklistDone: boolean;
  remarks: string;
}

export type ChecklistSuiteReturnType = 'GST' | 'IT' | 'TDS';

export interface StatutoryChecklistTask {
  id: string;
  returnCategory: ChecklistSuiteReturnType;
  returnSubType?: string;
  title: string;
  description?: string;
  priority: 'High' | 'Medium' | 'Low';
  completed: boolean;
  completedAt?: string;
  updatedAt: string;
}

export type AppUserRole =
  | 'Super Admin'
  | 'Admin'
  | 'Manager'
  | 'Team Leader'
  | 'Articles'
  | 'Reviewer'
  | 'Staff';

export type PayrollRoleCategory = 'Super Admin' | 'Admin' | 'Manager' | 'Team Leader' | 'Articles';

export type UserDesignationKey =
  | 'super_admin'
  | 'admin'
  | 'partner_ca'
  | 'practice_manager'
  | 'team_leader'
  | 'income_tax_executive'
  | 'gst_executive'
  | 'tds_executive'
  | 'accountant'
  | 'audit_staff'
  | 'company_law_roc_executive'
  | 'hr_payroll_executive'
  | 'article_assistant'
  | 'client_login';

export type DocumentAccessLevel = 'Full' | 'Upload & View' | 'View Only' | 'None';

export interface UserActionPermissions {
  view: boolean;
  add: boolean;
  edit: boolean;
  delete: boolean;
  approve: boolean;
  print: boolean;
  download: boolean;
  salaryAccess: boolean;
  statutoryAccess: boolean;
}

export type GovernanceAccountStatus = 'Active' | 'Pending Setup' | 'Suspended' | 'Locked';

export type GovernanceFeaturePermissionKey =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'upload'
  | 'download'
  | 'print'
  | 'export'
  | 'calculate'
  | 'reconcile'
  | 'prepare'
  | 'submit'
  | 'approve'
  | 'reject'
  | 'generateReports'
  | 'viewHistory'
  | 'manageRecords'
  | 'manageSettings'
  | 'prepareChallan'
  | 'reviewChallan'
  | 'authorizePayment'
  | 'viewPaymentReceipts'
  | 'manageLdcCertificates'
  | 'exportPaymentReports'
  | 'manageConsolidatedFiles'
  | 'manageJustificationDefaults'
  | 'prepareCorrections'
  | 'approveReconciliations'
  | 'manageStatutorySchemas'
  | 'accessPortalWorkflows';

export type SuiteFeaturePermissionMap = Partial<
  Record<GovernanceFeaturePermissionKey, boolean>
>;

export type ClientAllocationMode =
  | 'all'
  | 'selected'
  | 'group'
  | 'department'
  | 'assigned_only';

export interface ClientAllocationProfile {
  mode: ClientAllocationMode;
  clientCodes: string[];
  clientGroupIds: string[];
  departments: string[];
  includeNewClientsInScope?: boolean;
}

export interface AppUser {
  id: string;
  authUid?: string;
  name: string;
  username?: string;
  email: string;
  mobile?: string;
  password?: string;
  role: AppUserRole;
  roleId?: string;
  roleCategory?: PayrollRoleCategory;
  employeeId?: string;
  empCode?: string;
  designation?: string;
  designationTemplate?: UserDesignationKey;
  defaultLandingSuite?: SuiteId;
  assignedModules?: Record<string, string[]>;
  documentAccessLevel?: DocumentAccessLevel;
  department?: string;
  reportingManagerId?: string;
  reportingManagerName?: string;
  photoDataUrl?: string;
  active: boolean;
  accountStatus?: GovernanceAccountStatus;
  canLogin?: boolean;
  mustChangePassword?: boolean;
  mfaEnabled?: boolean;
  authVersion?: number;
  permissionDuration?: 'Permanent' | 'Temporary';
  permissionExpiresAt?: string;
  lockTimeoutMinutes?: number;
  authProvider?: 'Vault' | 'Microsoft' | 'Google';
  suiteAccess: {
    gst: boolean;
    incometax: boolean;
    tds: boolean;
    utilities: boolean;
    accounting?: boolean;
    banking?: boolean;
    proformas?: boolean;
    audit?: boolean;
    payroll?: boolean;
    mis?: boolean;
    global_tax?: boolean;
    company_tax?: boolean;
    updates?: boolean;
  };
  suitePermissions?: Partial<Record<ManagedSuiteId, SuiteFeaturePermissionMap>>;
  clientAllocation?: ClientAllocationProfile;
  dashboardConfigId?: string;
  dashboardConfigVersion?: number;
  allowedMenus?: Record<string, string[]>;
  actionPermissions?: UserActionPermissions;
  clientPermissions?: ClientPermissionSet;
  allowedClientCodes: string[]; // empty means all clients ONLY when clientAllocation.mode === 'all'
  aiWorkforceAccess?: AiUserWorkforceAccess;
  emailPermissions?: UserEmailPermissions;
  lastLoginAt: string;
  lastLogoutAt?: string;
  createdAt?: string;
  createdBy?: string;
  modifiedBy?: string;
  updatedAt?: string;
}

export type DashboardDesignOptionId =
  | 'option_a'
  | 'option_b'
  | 'option_c'
  | 'option_d'
  | 'option_e';

export interface AppSettings {
  activeFy: string;
  activeTy: string;
  dueDateAlertThresholdDays: 7 | 15 | 30;
  dscExpiryAlertDays: number[];
  emailReminderSignature: string;
  emailAlertsEnabled: boolean;
  smtpConfigured: boolean; // strictly honest flag; false unless external SMTP configured
  defaultRetentionYears: number;
  autoBackupBeforeRestore: boolean;
  pdfHeaderSubtitle: string;
  pdfIncludeSignatureBlock: boolean;
  sec234eDailyFee: number;
  interest201RateMonthly: number;
  portalTimeoutSec: number;
  allowRecentlyAccessedSearch?: boolean;
  updatePolicy?: UpdateSettingsPolicy;
  dashboardDesignOption?: DashboardDesignOptionId;
}

/* ---------- GST EXTENDED MASTERS ---------- */
export interface GstBranchRecord {
  id: string;
  code: string;
  gstin: string;
  branchName: string;
  address: string;
  stateCode: string;
  isPrincipal: boolean;
  signatoryName: string;
}

export interface GstPartyMaster {
  id: string;
  code: string;
  partyType: 'Vendor' | 'Customer' | 'Both';
  legalName: string;
  gstin: string;
  pan: string;
  stateName: string;
  stateCode: string;
  registrationType: 'Regular' | 'Composition' | 'Unregistered' | 'SEZ' | 'ISD';
  msmeRegistered: boolean;
  udyamNo?: string;
  creditDays: number;
  email: string;
  phone: string;
}

export interface HsnSacItem {
  id: string;
  hsnSacCode: string;
  itemType: 'Goods (HSN)' | 'Services (SAC)';
  description: string;
  gstRate: number;
  cessRate: number;
  rcmApplicable: boolean;
  itcEligible: boolean;
}

/* ---------- INCOME TAX EXTENDED RECORDS ---------- */
export interface LossCarryForwardRecord {
  id: string;
  code: string;
  originFy: string;
  lossHead: 'House Property' | 'Speculative Business' | 'Non-Speculative Business' | 'STCL' | 'LTCL' | 'Unabsorbed Depreciation';
  incurredAmount: number;
  setOffAmount: number;
  carriedForwardAmount: number;
  expiryFy: string;
  returnFiledOnTime: boolean;
  remarks: string;
}

export interface TaxChallan280Record {
  id: string;
  code: string;
  fy: string;
  pan: string;
  paymentType: 'Advance Tax Q1' | 'Advance Tax Q2' | 'Advance Tax Q3' | 'Advance Tax Q4' | 'Self-Assessment Tax (300)' | 'Regular Assessment (400)';
  bsrCode: string;
  challanNo: string;
  depositDate: string;
  taxAmount: number;
  surcharge: number;
  cess: number;
  interest: number;
  totalAmount: number;
  status: 'Verified' | 'Pending' | 'Claimed in ITR';
  remarks: string;
}

export interface ItNoticeRecord {
  id: string;
  code: string;
  fy: string;
  pan: string;
  sectionRef: '139(9) Defective' | '143(1) Intimation' | '143(2) Scrutiny' | '148 Reassessment' | '154 Rectification' | 'CIT(A) Appeal' | '245 Refund Adjust';
  din: string;
  issueDate: string;
  dueDate: string;
  demandAmount: number;
  status: 'Open' | 'Reply Prepared' | 'Filed on Portal' | 'Closed / Dropped';
  replySummary: string;
  remarks: string;
}

/* ---------- ACCOUNTING & FINANCIAL MANAGEMENT SUITE (SUITE 4) ---------- */
export type AccountNature = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';

export interface AccountGroup {
  id: string;
  code: string;
  name: string;
  nature: AccountNature;
  parentGroupId?: string;
  scheduleIIIHead: string;
}

export interface LedgerAccount {
  id: string;
  code: string; // Client code
  name: string;
  groupId: string;
  nature: AccountNature;
  openingBalance: number;
  openingType: 'Dr' | 'Cr';
  gstin?: string;
  pan?: string;
  isBankLedger?: boolean;
  bankAccountId?: string;
  isMsmeSupplier?: boolean;
  udyamNo?: string;
  creditLimitDays?: number;
  active: boolean;
}

export interface CostCentre {
  id: string;
  code: string; // Client code
  name: string;
  category: 'Branch' | 'Project' | 'Department' | 'Location';
  active: boolean;
}

export type VoucherType =
  | 'Sales'
  | 'Purchase'
  | 'Receipt'
  | 'Payment'
  | 'Journal'
  | 'Contra'
  | 'Debit Note'
  | 'Credit Note'
  | 'Opening Balance'
  | 'Bank Charges'
  | 'Payroll'
  | 'Tax Payment'
  | 'Adjustment';

export interface VoucherLine {
  id: string;
  ledgerId: string;
  ledgerName: string;
  drCr: 'Dr' | 'Cr';
  amount: number;
  costCentreId?: string;
  billRef?: string;
  narration?: string;
}

export type VoucherEntryNature =
  | 'Standard Transaction'
  | 'Adjustment Entry'
  | 'Correction / Rectification'
  | 'Reversal Entry'
  | 'Provision / Accrual'
  | 'Depreciation / Amortisation'
  | 'Impairment Entry'
  | 'Inventory Valuation'
  | 'Closing Entry';

export interface AccountingVoucher {
  id: string;
  code: string; // Client code
  fy: string;
  voucherNo: string;
  voucherType: VoucherType;
  voucherDate: string;
  referenceNo?: string;
  narration: string;
  lines: VoucherLine[];
  totalDebit: number;
  totalCredit: number;
  status: 'Draft' | 'Approved' | 'Cancelled';
  isRecurring?: boolean;
  recurringFreq?: 'Monthly' | 'Quarterly';
  sourceBankLineId?: string;
  createdBy: string;
  createdAt: string;
  auditNotes?: string;
  entryNature?: VoucherEntryNature;
  supportingDocRef?: string;
  applicableStandard?: string;
  gstTreatment?: string;
  tdsTcsImplication?: string;
  taxDeductibility?: string;
  financialImpactNote?: string;
  treatmentExplanation?: string;
}

export interface AccountingImportBatch {
  id: string;
  timestamp: string;
  code: string;
  sourceSoftware:
    | 'TallyPrime XML'
    | 'Financial Statements XML'
    | 'Generic Accounting XML'
    | 'Zoho Books JSON'
    | 'Zoho Books CSV'
    | 'Zoho Books Excel'
    | 'Zoho Books XML'
    | 'SAP Business One'
    | 'SAP S/4HANA'
    | 'SAP Business One XML'
    | 'SAP S/4HANA XML'
    | 'Trial Balance Spreadsheet'
    | 'Excel Ledger';
  fileName: string;
  ledgersImported: number;
  vouchersImported: number;
  duplicatesSkipped: number;
  summary: string;
}

/* ---------- BANKING & BANK RECONCILIATION SUITE (SUITE 5) ---------- */
export type BankCategory =
  | 'Public Sector'
  | 'Private Sector'
  | 'Small Finance & Payments'
  | 'Cooperative & RRB'
  | 'Foreign & Custom';

export interface BankAccountRecord {
  id: string;
  code: string; // Client code
  accountHolderName: string;
  bankName: string;
  bankCategory?: BankCategory;
  branchName: string;
  branchAddress?: string;
  accountNumber: string;
  accountType: 'Current' | 'Savings' | 'Overdraft / CC' | 'Escrow';
  ifscCode: string;
  customerId?: string;
  bankingChannel?: 'Retail' | 'Corporate';
  portalUrl?: string;
  authorizedSignatory?: string;
  statementFrequency?: 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly';
  assignedAccountant?: string;
  openingBalance: number;
  openingBalanceDate: string;
  lastImportDate?: string;
  lastReconDate?: string;
  linkedLedgerId?: string;
  active: boolean;
  remarks?: string;
}

export interface AccountAggregatorConsentRecord {
  id: string;
  clientCode: string;
  fipId: string;
  fipName: string;
  accountId?: string;
  maskedAccount?: string;
  purpose: string;
  consentHandle: string;
  consentStatus: 'Requested' | 'Active' | 'Paused' | 'Revoked' | 'Expired';
  grantedAt: string;
  expiresAt: string;
  revokedAt?: string;
  frequencyUnit: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'ONETIME';
  fetchRangeMonths: number;
  dataLifeDays: number;
}

export type BankReconciliationStatus14 =
  | 'Matched (Exact)'
  | 'Matched (Tolerance)'
  | 'Matched (Split / Multi-Entry)'
  | 'Suggested Match (Review Required)'
  | 'Partially Matched'
  | 'Unmatched (Bank Only)'
  | 'Unmatched (Books Only)'
  | 'Timing Difference (Cheque Issued, Not Cleared)'
  | 'Timing Difference (Deposit in Transit)'
  | 'Bank Charges (Auto-Entry Pending)'
  | 'Interest / Dividend (Auto-Entry Pending)'
  | 'Reversal / Dishonour'
  | 'Duplicate Flagged'
  | 'Manually Reconciled';

export type LedgerClassificationStatus5 =
  | 'Automatically Classified – High Confidence'
  | 'Suggested – Review Required'
  | 'Unmapped'
  | 'Suspense'
  | 'Manually Approved';

export interface BankStatementLine {
  id: string;
  code: string;
  fy: string;
  bankAccountId: string;
  batchId?: string;
  txnDate: string;
  valueDate?: string;
  narration: string;
  originalNarration?: string;
  aiInterpretation?: string;
  partyName?: string;
  referenceNo: string;
  utrNumber?: string;
  chequeNumber?: string;
  txnType?: string;
  pageNumber?: number;
  sheetName?: string;
  rowNumber?: number;
  debit: number;
  credit: number;
  closingBalance: number;
  expectedRunningBalance?: number;
  runningBalanceVariance?: number;
  suggestedLedger?: string;
  suggestedCategory?: string;
  classificationStatus?: LedgerClassificationStatus5;
  classificationReason?: string;
  aiConfidence?: number;
  reviewStatus: 'Pending Review' | 'Approved' | 'Posted to Books' | 'Rejected';
  reconStatus: 'Unmatched' | 'Matched (Exact)' | 'Matched (Fuzzy)' | 'Manual Match' | 'Bank Charge Posted';
  reconStatus14?: BankReconciliationStatus14;
  matchTier?: 'Matched' | 'Partially Matched' | 'Unmatched';
  matchConfidencePct?: number;
  matchExplanation?: string;
  suggestedJvNote?: string;
  reviewerName?: string;
  balanceCheckWarning?: string;
  matchedVoucherId?: string;
  linkedBookVoucherIds?: string[];
  varianceAmount?: number;
  duplicateOfId?: string;
  sourceDocId?: string;
  mappedAmount?: number;
  unmappedAmount?: number;
  remarks?: string;
}

export interface BankImportStagingBatch {
  id: string;
  timestamp: string;
  code: string;
  fy: string;
  bankAccountId: string;
  fileName: string;
  sourceMethod: 'CSV / Excel' | 'Gemini AI PDF/Image OCR' | 'Manual Entry' | 'PDF.js Native Text' | 'OFX / MT940 / TXT';
  uploadMode?: 'New' | 'Replace Existing' | 'Merge';
  totalLines: number;
  duplicatesDetected: number;
  status: 'Staged for Review' | 'Committed';
  notes: string;
}

export interface BankStatementUploadMetadata {
  id: string;
  code: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  sourceFileName: string;
  fileFormat: string;
  uploadMode: 'New' | 'Replace Existing' | 'Merge';
  bankName: string;
  accountHolderName: string;
  accountNumberMasked: string;
  accountType: string;
  branchName: string;
  ifscCode: string;
  currency: string;
  periodFrom: string;
  periodTo: string;
  openingBalance: number;
  closingBalance: number;
  totalDebits: number;
  totalCredits: number;
  txCount: number;
  balanceEquationValid: boolean;
  balanceVariance: number;
  pageOrSheetCount: number;
  uploadedBy: string;
  uploadedAt: string;
}

export interface ClientLedgerMappingRule {
  id: string;
  code: string; // Strict client isolation key
  ruleName: string;
  pattern: string;
  matchField: 'narration' | 'party' | 'reference' | 'any';
  txnDirection: 'Both' | 'Debit' | 'Credit';
  targetLedgerId: string;
  targetLedgerName: string;
  targetGroupName?: string;
  tdsSection?: string;
  gstEligible?: boolean;
  createdBy: string;
  createdAt: string;
  active: boolean;
}

export interface DrCrAllocationLine {
  id: string;
  ledgerId: string;
  ledgerName: string;
  drCr: 'Dr' | 'Cr';
  allocatedAmount: number;
  tdsSection?: string;
  gstAmount?: number;
  billRef?: string;
  remarks?: string;
}

export interface DrCrMappingHistoryEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: 'Mapped' | 'Partial Mapped' | 'Unmapped' | 'Posted Voucher' | 'Modified';
  detail: string;
}

export interface DrCrEntryMapping {
  id: string;
  code: string;
  fy: string;
  sourceType: 'Bank Statement Line' | 'Invoice Proposal' | 'Manual Entry';
  sourceLineId: string;
  sourceDate: string;
  sourceNarration: string;
  totalAmount: number;
  sourceDirection: 'Debit' | 'Credit';
  mappingMode: '1-to-1' | '1-to-many' | 'many-to-1' | 'Partial';
  allocations: DrCrAllocationLine[];
  allocatedAmount: number;
  remainingAmount: number;
  linkedVoucherId?: string;
  status: 'Unmapped' | 'Partially Mapped' | 'Fully Mapped' | 'Posted';
  notes?: string;
  history: DrCrMappingHistoryEntry[];
  updatedAt: string;
}

export interface BankReconciliationSnapshot {
  id: string;
  code: string;
  fy: string;
  bankAccountId: string;
  bankName: string;
  asOnDate: string;
  toleranceDays: number;
  bookBalance: number;
  addUnpresentedCheques: number;
  addDirectBankCredits: number;
  lessDepositsInTransit: number;
  lessUnrecordedBankCharges: number;
  computedAdjustedBankBalance: number;
  statementClosingBalance: number;
  reconciliationDifference: number;
  matchedCount: number;
  unmatchedBankCount: number;
  unmatchedBooksCount: number;
  splitMatchedCount: number;
  preparedBy: string;
  reviewedBy?: string;
  status: 'Draft' | 'Reviewed' | 'Finalized';
  createdAt: string;
  notes?: string;
}

export interface InvoiceVoucherProposal {
  id: string;
  code: string;
  fy: string;
  sourceDocId?: string;
  sourceFileName: string;
  invoiceCategory: 'Purchase Bill' | 'Sales Invoice' | 'Expense Bill' | 'Capital Asset Bill';
  partyName: string;
  partyGstin?: string;
  partyPan?: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate?: string;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  suggestedHeadLedgerName: string;
  assetOrExpenseNature: 'Expense' | 'Fixed Asset' | 'Purchase / Inventory' | 'Sales Revenue';
  tdsApplicable: boolean;
  tdsSection?: string;
  tdsAmount: number;
  proposedVoucherType: VoucherType;
  proposedLines: VoucherLine[];
  approvalStatus: 'Pending Approval' | 'Approved & Posted' | 'Rejected';
  linkedVoucherId?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  remarks?: string;
}

export type AccountingAuditIssueClass =
  | 'Duplicate Transaction'
  | 'Unbalanced Entry'
  | 'Unmapped Ledger'
  | 'Suspense Balance'
  | 'Negative Cash / Bank Balance'
  | 'Duplicate Vendor Bill'
  | 'Missing GST Classification'
  | 'Missing TDS Deduction'
  | 'Personal Expense Mix'
  | 'Wrong Accounting Group'
  | 'Fixed Asset Expensed'
  | 'Bank Statement vs Ledger Mismatch'
  | 'MSME 43B(h) Overdue Payable'
  | 'Sec 40A(3) Cash Threshold';

export interface AccountingAuditFinding {
  id: string;
  code: string;
  fy: string;
  issueClass: AccountingAuditIssueClass;
  severity: 'Critical' | 'High' | 'Medium' | 'Info';
  sourceRef: string;
  title: string;
  reason: string;
  suggestedCorrection: string;
  estimatedImpactInr: number;
  proposedJournalLines?: VoucherLine[];
  proposedVoucherType?: VoucherType;
  assignedStaff?: string;
  reviewer?: string;
  approvalStatus: 'Open' | 'Proposed JV Ready' | 'Approved & Posted' | 'Dismissed';
  linkedVoucherId?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface InventoryStockItem {
  id: string;
  code: string;
  fy: string;
  itemCode: string;
  itemName: string;
  hsnCode?: string;
  unit: string;
  openingQty: number;
  openingRate: number;
  openingValue: number;
  inwardQty: number;
  inwardValue: number;
  outwardQty: number;
  outwardValue: number;
  closingQty: number;
  closingValue: number;
  valuationMethod: 'FIFO' | 'Weighted Average' | 'Specific Identification';
  updatedAt: string;
}

export interface AccountingCompletionMeta {
  id: string;
  code: string;
  fy: string;
  clientSetupComplete: boolean;
  entityBusinessNature: 'Service / Professional' | 'Trading / Retail' | 'Manufacturing' | 'Trust / NPO';
  enableInventory: boolean;
  fiscalYearStart: string;
  fiscalYearEnd: string;
  preparerStaff?: string;
  reviewerCa?: string;
  signoffStatus: 'In Progress' | 'Ready for Review' | 'Finalized & Locked';
  signedAt?: string;
  updatedAt: string;
  notes?: string;
}

/* ---------- LEGACY & COMPATIBILITY BANK RECON ENTRY ---------- */
export interface AccountingReconEntry {
  id: string;
  code: string;
  fy: string;
  accountName: string;
  bankName: string;
  txnDate: string;
  voucherRef: string;
  particulars: string;
  booksAmount: number;
  bankAmount: number;
  txnType: 'Credit' | 'Debit';
  status: 'Reconciled' | 'Unreconciled in Books' | 'Unreconciled in Bank' | 'Pending';
  remarks: string;
}

/* ---------- CENTRALIZED SOFTWARE UPDATE CENTER (§45) ---------- */
export type UpdateSuiteScope =
  | 'GST Suite'
  | 'Income Tax & ITR Suite'
  | 'TDS/TCS Suite'
  | 'Accounting & Bank Reconciliation Suite'
  | 'Common Utilities & Maintenance Suite'
  | 'Centralized Master Data';

export type UpdateCategory =
  | 'Statutory Updates'
  | 'Portal API Updates'
  | 'New Forms and Formats'
  | 'New Validation Rules'
  | 'New Section Codes'
  | 'New Tax Rates'
  | 'New Filing Due Dates'
  | 'New Accounting Features'
  | 'Software Improvements'
  | 'Bug Fixes'
  | 'Security Updates';

export type UpdateInstallStatus =
  | 'Available'
  | 'Awaiting Approval'
  | 'Downloaded & Verified'
  | 'Installed'
  | 'Rejected'
  | 'Remind Later'
  | 'Rolled Back';

export interface StatutoryRuleVersion {
  id: string;
  act: string;
  rule: string;
  section: string;
  form: string;
  notification: string;
  circular: string;
  statutoryRate: string;
  dueDate: string;
  validationRule: string;
  effectiveDate: string;
  fy: string;
  ay: string;
  ty: string;
  sourceWebsite: string;
  sourceDocument: string;
  updateVersion: string;
  verificationStatus: 'Verified' | 'Pending Admin Approval' | 'Historical Archive';
  suite: UpdateSuiteScope;
}

export interface OfficialSourceStatus {
  id: string;
  portalName: string;
  suite: UpdateSuiteScope;
  url: string;
  channelType: string;
  reachable: boolean;
  httpStatus?: number;
  latencyMs?: number;
  lastCheckedAt: string;
  contentHash?: string;
  changeDetected: boolean;
  message: string;
}

export interface UpdatePackageManifest {
  id: string;
  version: string;
  title: string;
  category: UpdateCategory;
  affectedSuites: UpdateSuiteScope[];
  affectedModules: string[];
  description: string;
  sourceWebsite: string;
  sourceDocument: string;
  effectiveDate: string;
  fy: string;
  ay: string;
  ty: string;
  releaseDate: string;
  requiresApproval: boolean;
  approvalReason?: string;
  sha256: string;
  hmacSignature: string;
  sizeBytes: number;
  status: UpdateInstallStatus;
  downloadedAt?: string;
  installedAt?: string;
  remindAfter?: string;
  migrationsSummary: string[];
  ruleChanges?: StatutoryRuleVersion[];
  dueDatePatch?: {
    returnType: string;
    quarterOrPeriod: string;
    newExtendedDate: string;
    notificationRef: string;
  };
}

export interface UpdateSettingsPolicy {
  autoCheckUpdates: boolean;
  autoDownloadUpdates: boolean;
  autoInstallNonStatutory: boolean;
  autoApplyVerifiedStatutory: boolean;
  requireApprovalTaxRates: boolean;
  requireApprovalSectionCodes: boolean;
  requireApprovalAccountingRules: boolean;
  requireApprovalDbChanges: boolean;
  requireApprovalMajorUpdates: boolean;
  monitoringFrequency: 'Daily' | 'Weekly' | 'Manual';
  trustedUpdateServerUrl: string;
}

export interface UpdateHistoryEntry {
  id: string;
  previousVersion: string;
  currentVersion: string;
  updateDate: string;
  updateTime: string;
  updateSource: string;
  updatedModules: string[];
  affectedSuites: UpdateSuiteScope[];
  packageId: string;
  packageTitle: string;
  installationStatus: 'Success' | 'Failed' | 'Rolled Back';
  validationResults: string;
  errors: string[];
  administratorApproval: string;
  rollbackStatus: 'Available' | 'Rolled Back' | 'Not Required';
  backupFileName?: string;
}

export interface BackupHistoryItem {
  id: string;
  timestamp: string;
  scope: 'Full' | 'Client Master' | 'GST' | 'Income Tax' | 'TDS/TCS' | 'Accounting' | 'Banking' | 'Config';
  fileName: string;
  sizeBytes: number;
  sha256: string;
  encrypted: boolean;
  verified: boolean;
}

export interface ErrorLogItem {
  id: string;
  timestamp: string;
  source: string;
  severity: 'Error' | 'Warning' | 'Info';
  message: string;
  resolved: boolean;
}

export interface CustomNoteTemplate {
  id: string;
  label: string;
  target: 'remarks' | 'notes';
  text: string;
}

export interface FormDefinition {
  f: string;
  d: string;
  tcs?: boolean;
}

/* ---------- PROFORMA LIBRARY, AUDIT, PAYROLL, FIXED ASSETS & GST E-INVOICE ---------- */
export type ProformaCategoryCode =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M';

export interface ProformaRowItem {
  id: string;
  slNo: number;
  particulars: string;
  scheduleRef: string;
  cyAmount: number;
  pyAmount: number;
  taxActRef?: string;
  remarks?: string;
}

export interface ProformaEntryRecord {
  id: string;
  templateId: string;
  templateName: string;
  category: ProformaCategoryCode;
  code: string;
  clientName: string;
  entityType: string;
  fy: string;
  ay: string;
  ty: string;
  governingAct: 'ACT_1961' | 'ACT_2025' | 'GST_LAW' | 'ICAI_SA' | 'COMPANIES_ACT';
  applicableAct: '1961' | '2025';
  actVersion?: '1961_ACT' | '2025_ACT' | 'UNIFIED';
  versionTag?: string;
  applicableRules: string;
  classification: 'Prescribed' | 'Illustrative' | 'Internal';
  revisionNo: number;
  status: 'Draft' | 'Checked' | 'Approved' | 'Archived';
  preparedBy: string;
  checkedBy: string;
  approvedBy: string;
  supportingDocRef: string;
  rows: ProformaRowItem[];
  notes: string;
  updatedAt: string;
  revisionHistory: Array<{
    rev: number;
    timestamp: string;
    actor: string;
    summary: string;
  }>;
}

export interface FixedAssetItem {
  id: string;
  code: string;
  fy: string;
  assetName: string;
  assetTag?: string;
  blockCategory: 'Building (10%)' | 'Furniture & Fittings (10%)' | 'Plant & Machinery (15%)' | 'Computers & Software (40%)' | 'Vehicles (15%)' | 'Intangibles (25%)';
  putToUseDate: string;
  openingWdvBooks: number;
  openingWdvTax: number;
  additions180Plus: number;
  additionsUnder180: number;
  deletions: number;
  bookDepRatePct: number;
  taxDepRatePct: number;
  governingAct: 'ACT_1961' | 'ACT_2025';
  originalCost?: number;
  accumulatedDepBooks?: number;
  residualValuePct?: number;
  usefulLifeYears?: number;
  scheduleIIClass?: string;
  bookMethod?: 'SLM (Companies Act Sch II)' | 'WDV (Books)';
  disposalDate?: string;
  saleConsideration?: number;
  additionalDepEligible?: boolean;
  additionalDepRatePct?: number;
  remarks?: string;
}

export type AuditAreaKey =
  | 'Planning'
  | 'Engagement Documentation'
  | 'Risk Assessment'
  | 'Materiality'
  | 'Internal Control Checklist'
  | 'Bank Verification'
  | 'Cash Verification'
  | 'Debtor Verification'
  | 'Creditor Verification'
  | 'Inventory Verification'
  | 'Fixed Asset Verification'
  | 'Loan Verification'
  | 'Statutory Dues'
  | 'GST Verification'
  | 'TDS Verification'
  | 'Revenue Verification'
  | 'Expense Verification'
  | 'Journal Testing'
  | 'Audit Evidence'
  | 'Audit Observations'
  | 'Management Representation'
  | 'Audit Completion'
  | 'Audit Report';

export interface AuditEngagementPaper {
  id: string;
  code: string;
  fy: string;
  area: AuditAreaKey;
  saReference: string;
  governingItAct: 'ACT_1961' | 'ACT_2025';
  riskLevel: 'Low' | 'Medium' | 'High';
  materialityAmount: number;
  sampleTested: string;
  exceptionsFound: number;
  conclusion: string;
  supportingDocRef: string;
  status: 'Open' | 'Under Review' | 'Approved';
  preparedBy: string;
  reviewedBy: string;
  approvedBy: string;
  updatedAt: string;
}

export type EmployeeEmploymentStatus =
  | 'Active'
  | 'Onboarding'
  | 'Notice Period'
  | 'Resigned'
  | 'Relieved';

export interface PayrollEmployeeRecord {
  id: string;
  code: string;
  empCode: string;
  fullName: string;
  pan: string;
  aadhaarMasked?: string;
  email?: string;
  phone?: string;
  dob?: string;
  anniversaryDate?: string;
  gender?: 'Male' | 'Female' | 'Other';
  bloodGroup?: string;
  emergencyContact?: string;
  address?: string;
  photoDataUrl?: string;
  designation: string;
  designationId?: string;
  department: string;
  departmentId?: string;
  reportingManagerId?: string;
  branchName?: string;
  employmentType?: 'Full-Time' | 'Article Assistant' | 'Consultant' | 'Contract';
  workMode?: 'Office' | 'Hybrid' | 'Remote';
  doj: string;
  resignationDate?: string;
  lastWorkingDate?: string;
  status?: EmployeeEmploymentStatus;
  taxRegime: 'New' | 'Old';
  monthlyBasic: number;
  monthlyHra: number;
  monthlyAllowances: number;
  specialAllowance?: number;
  perquisitesAnnual: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  lwfApplicable?: boolean;
  ptMonthly: number;
  declared80C: number;
  declared80D: number;
  uanNo?: string;
  esicNo?: string;
  bankName?: string;
  bankAccountNo?: string;
  ifscCode?: string;
  linkedUserId?: string;
  qrToken?: string;
  active: boolean;
}

export interface PayrollDepartment {
  id: string;
  code: string;
  deptCode: string;
  name: string;
  headEmployeeId?: string;
  costCentre?: string;
  active: boolean;
}

export interface PayrollDesignation {
  id: string;
  code: string;
  title: string;
  grade: string;
  roleCategory: PayrollRoleCategory;
  defaultBasePay: number;
  active: boolean;
}

export interface PayrollOnboardingItem {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  joiningDate: string;
  mentorName: string;
  docsCollected: boolean;
  bankVerified: boolean;
  loginProvisioned: boolean;
  idCardIssued: boolean;
  assetAssigned: boolean;
  orientationDone: boolean;
  status: 'In Progress' | 'Completed';
  notes?: string;
}

export interface PayrollResignationRecord {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  department: string;
  resignationDate: string;
  noticePeriodDays: number;
  proposedLwd: string;
  approvedLwd: string;
  reason: string;
  assetHandoverDone: boolean;
  loginRevoked: boolean;
  relievingLetterIssued: boolean;
  fnfSettled: boolean;
  status: 'Submitted' | 'Notice Period' | 'Exit Clearance' | 'Relieved' | 'Withdrawn';
}

export interface PayrollEmployeeDocument {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  docCategory: 'Appointment Letter' | 'PAN Card' | 'Aadhaar Card' | 'Qualification' | 'Experience' | 'Offer Letter' | 'Relieving Letter' | 'KYC / Bank' | 'Other';
  title: string;
  fileName: string;
  dataUrl?: string;
  verified: boolean;
  verifiedBy?: string;
  uploadedAt: string;
}

export interface PayrollAssetItem {
  id: string;
  assetTag: string;
  assetType: 'Laptop' | 'Desktop' | 'Monitor' | 'Scanner' | 'Mobile' | 'Access Card' | 'DSC Token' | 'Other';
  brandModel: string;
  serialNo: string;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  assignedDate: string;
  returnDate?: string;
  condition: 'New' | 'Good' | 'Needs Repair' | 'Retired';
  status: 'Assigned' | 'In Stock' | 'Returned' | 'Damaged';
  notes?: string;
}

export interface PayrollAnnouncement {
  id: string;
  title: string;
  message: string;
  audience: 'All Employees' | 'Managers & Team Leaders' | 'Articles' | 'Department';
  targetDepartment?: string;
  priority: 'Normal' | 'Important' | 'Urgent';
  postedBy: string;
  postedByRole: string;
  postedAt: string;
  expiresAt?: string;
}

export interface AuthLoginEvent {
  id: string;
  userId: string;
  username: string;
  employeeId?: string;
  empCode?: string;
  userName: string;
  role: string;
  eventType: 'Login' | 'Logout' | 'Forced Logout' | 'Session Expired';
  timestamp: string;
  ipAddress?: string;
  userAgent?: string;
  sessionId?: string;
}

export interface ActiveAuthSession {
  sessionId: string;
  userId: string;
  username: string;
  userName: string;
  employeeId?: string;
  role: string;
  loginAt: string;
  lastActivityAt: string;
  expiresAt: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface FailedLoginAttempt {
  id: string;
  loginId: string;
  reason: string;
  timestamp: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface UserActivityAuditEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  role: string;
  module: string;
  action: 'VIEW' | 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVE' | 'EXPORT' | 'LOGIN' | 'LOGOUT' | 'PERMISSION_CHANGE';
  targetSummary: string;
}

export interface PayrollPolicyConfig {
  shiftStartTime: string; // e.g. '09:30'
  shiftEndTime: string;   // e.g. '18:30'
  graceMinutes: number;   // e.g. 15
  halfDayThresholdHours: number; // e.g. 4.5
  fullDayHours: number;   // e.g. 8
  weeklyOffDays: number[]; // 0=Sun, 6=Sat
  overtimeMultiplier: number; // e.g. 1.5 or 2.0
  latePenaltyEveryN: number;  // e.g. 3 lates = 0.5 day LWP (0 = disabled)
  defaultPtState: 'Maharashtra' | 'Karnataka' | 'Gujarat' | 'Tamil Nadu' | 'West Bengal' | 'Delhi';
  salaryCalcBasis: 'Calendar Days' | '26 Days' | '30 Days';
  autoMarkAttendanceOnLogin: boolean;
}

export type AttendanceStatusType =
  | 'Present'
  | 'Late'
  | 'Half-Day'
  | 'Absent'
  | 'On Leave'
  | 'WFH'
  | 'Holiday'
  | 'Weekly Off';

export interface PayrollAttendanceRecord {
  id: string;
  code: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  department: string;
  date: string; // YYYY-MM-DD
  monthYear: string; // YYYY-MM
  inTime: string; // HH:mm
  outTime?: string; // HH:mm
  workedHours: number;
  overtimeHours: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  status: AttendanceStatusType;
  source: 'Manual' | 'Login-Logout' | 'Biometric' | 'WFH' | 'Regularised';
  regularisationReason?: string;
  regularisationRequested?: boolean;
  approvalStatus: 'Pending' | 'Approved' | 'Rejected';
  approvedBy?: string;
  remarks?: string;
}

export interface PayrollHolidayRecord {
  id: string;
  date: string;
  name: string;
  holidayType: 'National' | 'State / Festival' | 'Firm Weekly Off';
  optional: boolean;
}

export interface PayrollBiometricDevice {
  id: string;
  deviceName: string;
  deviceCode: string;
  location: string;
  ipAddress: string;
  port: number;
  protocol: 'ESSL / ZKTeco CSV' | 'HTTP Webhook' | 'USB Log Export';
  status: 'Active' | 'Offline' | 'Maintenance';
  lastSyncAt?: string;
  lastPunchCount?: number;
}

export interface PayrollLeaveType {
  id: string;
  code: string;
  name: string;
  shortCode: 'CL' | 'SL' | 'EL' | 'CO' | 'ML' | 'LWP' | string;
  annualQuota: number;
  paid: boolean;
  carryForward: boolean;
  encashable: boolean;
  active: boolean;
}

export interface PayrollLeaveRequest {
  id: string;
  code: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  department: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  fromDate: string;
  toDate: string;
  days: number;
  paid: boolean;
  reason: string;
  appliedAt: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewerNotes?: string;
}

export interface PayrollLeaveBalance {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  fy: string;
  clBalance: number;
  slBalance: number;
  elBalance: number;
  compOffBalance: number;
  lwpTaken: number;
  encashedDays: number;
}

export interface PayrollCompOffRecord {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  workedDate: string;
  reason: string;
  daysEarned: number;
  expiryDate: string;
  status: 'Pending' | 'Approved' | 'Availed' | 'Expired';
  approvedBy?: string;
}

export interface PayrollAttendanceSummary {
  workingDays: number;
  presentDays: number;
  paidLeaveDays: number;
  lwpDays: number;
  halfDays: number;
  lateCount: number;
  overtimeHours: number;
  verifiedDays: number;
  pendingVerificationDays: number;
  allVerified: boolean;
}

export interface PayrollMonthlyRun {
  id: string;
  code: string;
  fy: string;
  monthYear: string; // e.g. '2026-04'
  governingAct: 'ACT_1961' | 'ACT_2025';
  employeeId: string;
  employeeName: string;
  empCode?: string;
  department?: string;
  pan: string;
  grossPay: number;
  basicPay?: number;
  hraPay?: number;
  allowancePay?: number;
  arrears?: number;
  bonusIncentive?: number;
  overtimePay?: number;
  lwpDeduction?: number;
  otherDeductions?: number;
  epfEmployee: number;
  epfEmployer?: number;
  esiEmployee: number;
  esiEmployer?: number;
  profTax: number;
  lwfEmployee?: number;
  lwfEmployer?: number;
  tdsDeducted: number;
  netPay: number;
  tdsSectionRef: string;
  attendanceSummary?: PayrollAttendanceSummary;
  verificationStatus?: 'Draft' | 'Verified' | 'Approved' | 'Paid' | 'Locked';
  verifiedBy?: string;
  approvedBy?: string;
  locked?: boolean;
  bankExportBatchId?: string;
  paymentMode?: 'NEFT' | 'RTGS' | 'IMPS' | 'Cheque';
  paymentDate?: string;
  payslipGeneratedAt?: string;
  status: 'Processed' | 'Paid' | 'Reported in 24Q';
}

export interface PayrollStatutoryChallan {
  id: string;
  code: string;
  fy: string;
  monthYear: string;
  statute: 'EPF' | 'ESI' | 'PT' | 'LWF' | 'TDS-24Q';
  dueDate: string;
  employeeShare: number;
  employerShare: number;
  totalPayable: number;
  amountPaid: number;
  challanOrTrrn: string;
  paymentDate?: string;
  returnReference?: string;
  status: 'Pending' | 'Prepared' | 'Paid' | 'Filed' | 'Reconciled';
  notes?: string;
}

export interface PayrollBankExportBatch {
  id: string;
  monthYear: string;
  fy: string;
  format: 'NEFT CSV' | 'RTGS TXT' | 'Bank Upload XLSX';
  employeeCount: number;
  totalAmount: number;
  exportedBy: string;
  exportedAt: string;
  utrBatchRef?: string;
  status: 'Generated' | 'Uploaded to Bank' | 'Settled';
}

export interface PayrollFnfSettlement {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  resignationId?: string;
  lastWorkingDate: string;
  payableDays: number;
  proRataSalary: number;
  leaveEncashment: number;
  gratuityAmount: number;
  bonusOrArrears: number;
  noticePayRecovery: number;
  assetOrAdvanceRecovery: number;
  tdsDeducted: number;
  netSettlement: number;
  status: 'Draft' | 'Approved' | 'Paid';
  settledDate?: string;
}

export interface PayrollMonthLock {
  id: string;
  monthYear: string;
  fy: string;
  locked: boolean;
  lockedBy: string;
  lockedAt: string;
  reopenedReason?: string;
}

export interface PayrollTaskRecord {
  id: string;
  code: string;
  title: string;
  clientCode?: string;
  clientName?: string;
  category: 'Tax Filing' | 'GST' | 'TDS' | 'Audit' | 'Accounting' | 'ROC' | 'Payroll' | 'Admin';
  assignedToEmployeeId: string;
  assignedToName: string;
  assignedBy: string;
  teamLeaderName?: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  dueDate: string;
  estimatedHours: number;
  loggedHours: number;
  workDate: string;
  status: 'Assigned' | 'In Progress' | 'Under Review' | 'Completed' | 'Overdue';
  dailyRemarks?: string;
  completedAt?: string;
}

export interface PayrollAppraisalRecord {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  department: string;
  periodLabel: string; // e.g. '2026-Q1' or 'FY 2026-27'
  reviewerName: string;
  attendanceScore: number; // 1-10
  taskDeliveryScore: number; // 1-10
  technicalAccuracyScore: number; // 1-10
  teamworkScore: number; // 1-10
  overallRating: number; // 1-5 or 1-10
  currentMonthlyGross: number;
  recommendedIncrementPct: number;
  recommendedMonthlyGross: number;
  promotionRecommended?: string;
  status: 'Draft' | 'Submitted' | 'Approved' | 'Applied to Salary';
  remarks: string;
  updatedAt: string;
}

export interface GstEInvoiceEwayRecord {
  id: string;
  code: string;
  fy: string;
  gstin: string;
  docType: 'E-Invoice (IRN)' | 'E-Way Bill';
  invoiceNo: string;
  invoiceDate: string;
  recipientGstin: string;
  recipientName: string;
  irnOrEwbNo: string;
  ackOrValidUpto: string;
  taxableValue: number;
  totalTax: number;
  distanceKm?: number;
  vehicleOrMode?: string;
  status: 'Generated' | 'Cancelled' | 'Pending';
}

export interface UIState {
  fy: string;
  ty: string;
  yearMode?: 'fy' | 'ty';
  suite?: SuiteId;
  tab: NavTab;
  gstTab?: string;
  itTab?: string;
  tdsSubView?: string;
  accountingTab?: string;
  bankingTab?: string;
  proformaTab?: string;
  auditTab?: string;
  payrollTab?: string;
  misTab?: string;
  globalTaxTab?: string;
  companyTaxTab?: string;
  utilTab?: string;
  updateTab?: string;
  theme?: 'light' | 'dark';
  qtab: QuarterKey;
  client: string;
  form: string;
  status: string;
  search: string;
  dsearch: string;
  showPw: boolean;
}

/* ---------- TDS CONTROL CENTRE, GLOBAL TAX & COMPANY TAX DOMAIN MODELS ---------- */
export type TdsControlStage =
  | 'Deductor Verification'
  | 'Transaction Verification'
  | 'Challan and Payment Verification'
  | 'Return Preparation'
  | 'FVU and Filing';

export interface TdsControlChecklistItem {
  id: string;
  stage: TdsControlStage;
  title: string;
  description: string;
  statutoryRef: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  status: 'Pending' | 'In Review' | 'Completed' | 'Escalated';
  quarter: QuarterKey;
  fy: string;
  formType: string;
  dueDate: string;
  assignee: string;
  remarks: string;
  completed: boolean;
  isCustom?: boolean;
  updatedAt: string;
  auditNotes?: string[];
}

export interface ForeignIncomeEntry {
  id: string;
  code: string;
  fy: string;
  countryCode: string;
  countryName: string;
  incomeCategory:
    | 'Foreign Salary'
    | 'Foreign Business / Profession'
    | 'Foreign Interest'
    | 'Foreign Dividend'
    | 'Foreign Capital Gains'
    | 'Foreign Rental'
    | 'Royalty / FTS'
    | 'Foreign Assets / Account';
  currency: string;
  grossForeignAmount: number;
  ttBuyingRate: number;
  grossInrAmount: number;
  foreignTaxWithheldInr: number;
  scheduleFaAssetType?: string;
  accountOrEntityName: string;
  treatyArticle?: string;
  remarks?: string;
  updatedAt: string;
}

export interface ResidentialStatusAssessment {
  id: string;
  code: string;
  fy: string;
  assesseeName: string;
  citizenship: 'Indian Citizen' | 'PIO' | 'Foreign Citizen';
  exceptionCategory: 'None' | 'Employment Abroad / Crew' | 'Visiting India (Income > 15L)' | 'Visiting India (Income <= 15L)';
  daysInIndiaPy: number;
  daysInIndiaPrev4Py: number;
  daysInIndiaPrev7Py: number;
  indianSourceIncome: number;
  nonResidentYearsOutOf10: number;
  statelessTaxStatus: boolean;
  computedStatus: 'ROR' | 'RNOR' | 'NR';
  statutorySection: string;
  reasoning: string;
  updatedAt: string;
}

export interface FtcComputationRecord {
  id: string;
  code: string;
  fy: string;
  countryName: string;
  headOfIncome: string;
  foreignIncomeInr: number;
  foreignTaxPaidInr: number;
  totalTaxableIncomeInr: number;
  totalIndianTaxInr: number;
  effectiveIndianRatePct: number;
  indianTaxAttributable: number;
  allowedFtcInr: number;
  excessUnrelievedInr: number;
  form67Status: 'Pending' | 'Filed Before 139(1)' | 'Filed with Belated/Revised' | 'Reviewed';
  updatedAt: string;
}

export interface TransferPricingTransaction {
  id: string;
  code: string;
  fy: string;
  aeName: string;
  aeCountry: string;
  transactionNature:
    | 'Sale of Goods'
    | 'Purchase of Raw Material'
    | 'IT / ITeS Services'
    | 'Management Fee / Royalty'
    | 'Inter-Company Loan / Guarantee'
    | 'Cost Allocation';
  transactionValueInr: number;
  methodSelected: 'CUP' | 'RPM' | 'CPM' | 'PSM' | 'TNMM';
  testedPartyPlicPct: number;
  comparableMarginsPct: number[];
  armLengthMedianPct: number;
  interquartileLowPct: number;
  interquartileHighPct: number;
  inRange: boolean;
  tpAdjustmentInr: number;
  form3cebStatus: 'Pending' | 'Drafted' | 'Certified (CA)' | 'Filed';
  updatedAt: string;
}

export interface CompanyTaxComputationRecord {
  id: string;
  code: string;
  fy: string;
  companyName: string;
  cin: string;
  pan: string;
  companyType: 'Domestic (<400Cr 25%)' | 'Domestic (>400Cr 30%)' | 'Domestic u/s 115BAA (22%)' | 'Domestic Mfg u/s 115BAB (15%)' | 'Foreign Company (35%)';
  turnoverPrevFy: number;
  netProfitAsPerPnl: number;
  disallowancesTotal: number;
  deductionsChapViaTotal: number;
  taxableNormalIncome: number;
  bookProfit115jb: number;
  normalTaxTotal: number;
  matTaxTotal: number;
  matApplicable: boolean;
  matCreditGeneratedOrUtilized: number;
  finalTaxPayable: number;
  advanceTaxPaid: number;
  tdsTcsCredit: number;
  netPayableOrRefund: number;
  updatedAt: string;
}

export interface CorporateDisallowanceRecord {
  id: string;
  code: string;
  fy: string;
  sectionCode: '43B' | '43B(h) MSME' | '40(a)(ia)' | '40(a)(i)' | '40A(3)' | '14A / Rule 8D' | '197 Managerial Rem';
  particulars: string;
  expenseClaimed: number;
  disallowedAmount: number;
  statutoryTrigger: string;
  status: 'Disallowed' | 'Reversed on Payment' | 'Under Review';
  updatedAt: string;
}

export interface BoardResolutionRecord {
  id: string;
  code: string;
  fy: string;
  meetingType: 'Board Meeting' | 'AGM' | 'EGM' | 'Audit Committee' | 'Circular Resolution';
  meetingDate: string;
  resolutionNo: string;
  subject: string;
  mcaFormTriggered?: string;
  status: 'Drafted' | 'Signed' | 'Filed with ROC';
  updatedAt: string;
}

export interface StatutoryRegisterEntry {
  id: string;
  code: string;
  registerName: 'MGT-1 (Members)' | 'MBP-4 (Contracts Sec 189)' | 'CHG-7 (Charges)' | 'DIR-12 / KMP Register' | 'Sec 186 Loans & Investments';
  entryDate: string;
  counterpartyOrMember: string;
  particulars: string;
  amountOrShares: string;
  folioOrDin: string;
  verified: boolean;
}

export type GovernanceMasterCategory =
  | 'Client Master Reference'
  | 'Employee Master'
  | 'Staff and User Master'
  | 'Deductor Master'
  | 'GST Registration Master'
  | 'PAN/TAN Master'
  | 'Bank Master'
  | 'Branch Master'
  | 'Vendor Master'
  | 'Customer Master'
  | 'Ledger Master'
  | 'Account Group Master'
  | 'Tax Section Master'
  | 'Statutory Form Master'
  | 'Financial Year / Tax Year Master'
  | 'Compliance Calendar'
  | 'Document Category Master'
  | 'Email and Communication Templates'
  | 'Workflow Master'
  | 'Reporting Master';

export interface GovernanceMasterVersionEntry {
  version: number;
  changedBy: string;
  changedAt: string;
  action: 'Created' | 'Updated' | 'Approved' | 'Deactivated' | 'Restored' | 'Imported';
  note: string;
}

export interface GovernanceMasterRecord {
  id: string;
  category: GovernanceMasterCategory;
  code: string;
  name: string;
  subLabel?: string;
  taxOrStatutoryCode?: string;
  status: 'Active' | 'Pending Approval' | 'Inactive';
  approvedBy?: string;
  approvedAt?: string;
  version: number;
  metadata?: Record<string, string>;
  versionHistory: GovernanceMasterVersionEntry[];
  updatedBy: string;
  updatedAt: string;
}

export interface DocumentCustomFolderConfig {
  id: string;
  name: string;
  constitutionScope?: string;
  createdBy: string;
  createdAt: string;
}

export interface AppState {
  schemaVersion?: number;
  firm: FirmInfo;
  signer: SignerInfo;
  clients?: ClientMaster[];
  clientGroups?: ClientGroupRecord[];
  clientPortalCredentials?: ClientPortalCredentialRecord[];
  clientChangeApprovals?: ClientChangeApprovalRequest[];
  clientSyncLogs?: ClientSyncLogEntry[];
  centralDocuments?: CentralDocumentRecord[];
  documentAuditLogs?: DocumentAuditEntry[];
  documentCustomFolders?: DocumentCustomFolderConfig[];
  masterDataRecords?: GovernanceMasterRecord[];
  practiceAssignments?: PracticeAssignmentRecord[];
  practiceEscalationConfig?: PracticeEscalationConfig;
  practiceNotifications?: PracticeNotificationRecord[];
  practiceCommunicationLog?: PracticeCommunicationEntry[];
  deductors: Deductor[];
  records: FilingRecord[];
  documents?: ComplianceDocument[];
  reconItems?: TdsReconRecord[];
  notices?: NoticeRecord[];
  auditLogs?: ActivityLogEntry[];
  gstReturns?: GstReturnRecord[];
  gstRegistrations?: GstRegistrationRecord[];
  gstBranches?: GstBranchRecord[];
  gstParties?: GstPartyMaster[];
  hsnSacMaster?: HsnSacItem[];
  gstChallans?: GstChallanRecord[];
  gstNotices?: GstNoticeRecord[];
  gstImports?: GstJsonImportRecord[];
  gstRecon?: Gst2bReconItem[];
  gstRegisters?: GstRegisterInvoice[];
  gstLedgers?: GstElectronicLedgerRecord[];
  gstEInvoices?: GstEInvoiceEwayRecord[];
  itrFilings?: ItrFilingRecord[];
  taxComputations?: TaxComputationRecord[];
  itrWorkbenches?: Record<string, ItrFormWorkbenchState>;
  itImports?: ItImportedRecord[];
  lossCarryForwards?: LossCarryForwardRecord[];
  itChallans280?: TaxChallan280Record[];
  itNotices?: ItNoticeRecord[];
  tdsCertificates?: TdsCertificateRecord[];
  fvuRecords?: FvuProcessingRecord[];
  dueDateCalendar?: DueDateCalendarItem[];
  portalLogs?: PortalDiagnosticLog[];
  portalCredentials?: PortalCredentialProfile[];
  aaConsents?: AccountAggregatorConsentRecord[];
  customBanks?: Array<{
    id: string;
    bankName: string;
    category: BankCategory;
    retailUrl?: string;
    corporateUrl?: string;
    notes?: string;
  }>;
  importHistory?: ImportExportHistoryItem[];
  auditClauses?: AuditClauseItem[];
  msmeEntries?: Msme43bhItem[];
  udinRegister?: UdinRecord[];
  rocFilings?: RocFilingRecord[];
  dscTokens?: DscTokenRecord[];
  feeInvoices?: FeeInvoiceRecord[];
  clientComms?: ClientCommEntry[];
  complianceTasks?: ComplianceTaskItem[];
  complianceChecklists?: StatutoryChecklistTask[];
  accountGroups?: AccountGroup[];
  ledgerAccounts?: LedgerAccount[];
  costCentres?: CostCentre[];
  accountingVouchers?: AccountingVoucher[];
  accountingImports?: AccountingImportBatch[];
  fixedAssets?: FixedAssetItem[];
  proformaRecords?: ProformaEntryRecord[];
  auditWorkpapers?: AuditEngagementPaper[];
  payrollEmployees?: PayrollEmployeeRecord[];
  payrollRuns?: PayrollMonthlyRun[];
  payrollDepartments?: PayrollDepartment[];
  payrollDesignations?: PayrollDesignation[];
  payrollOnboardingList?: PayrollOnboardingItem[];
  payrollResignations?: PayrollResignationRecord[];
  payrollEmployeeDocs?: PayrollEmployeeDocument[];
  payrollAssets?: PayrollAssetItem[];
  payrollAnnouncements?: PayrollAnnouncement[];
  authLoginEvents?: AuthLoginEvent[];
  activeAuthSessions?: ActiveAuthSession[];
  failedLoginAttempts?: FailedLoginAttempt[];
  userActivityAudit?: UserActivityAuditEntry[];
  payrollPolicyConfig?: PayrollPolicyConfig;
  payrollAttendanceRecords?: PayrollAttendanceRecord[];
  payrollHolidays?: PayrollHolidayRecord[];
  payrollBiometricDevices?: PayrollBiometricDevice[];
  payrollLeaveTypes?: PayrollLeaveType[];
  payrollLeaveRequests?: PayrollLeaveRequest[];
  payrollLeaveBalances?: PayrollLeaveBalance[];
  payrollCompOffs?: PayrollCompOffRecord[];
  payrollStatutoryChallans?: PayrollStatutoryChallan[];
  payrollBankBatches?: PayrollBankExportBatch[];
  payrollFnfSettlements?: PayrollFnfSettlement[];
  payrollMonthLocks?: PayrollMonthLock[];
  payrollTasks?: PayrollTaskRecord[];
  payrollAppraisals?: PayrollAppraisalRecord[];
  bankAccounts?: BankAccountRecord[];
  bankStatementLines?: BankStatementLine[];
  bankImportBatches?: BankImportStagingBatch[];
  bankUploadMetas?: BankStatementUploadMetadata[];
  bankReconciliationSnapshots?: BankReconciliationSnapshot[];
  clientLedgerMappingRules?: ClientLedgerMappingRule[];
  drCrMappings?: DrCrEntryMapping[];
  invoiceVoucherProposals?: InvoiceVoucherProposal[];
  accountingAuditFindings?: AccountingAuditFinding[];
  inventoryStockItems?: InventoryStockItem[];
  accountingCompletionMetas?: AccountingCompletionMeta[];
  accountingEntries?: AccountingReconEntry[];
  statutoryRuleVersions?: StatutoryRuleVersion[];
  updateHistory?: UpdateHistoryEntry[];
  suiteVersions?: Record<UpdateSuiteScope, string>;
  appVersion?: string;
  appUsers?: AppUser[];
  appSettings?: AppSettings;
  backupHistory?: BackupHistoryItem[];
  errorLogs?: ErrorLogItem[];
  noteTemplates?: CustomNoteTemplate[];
  actOverrideAudit?: ActOverrideAuditEntry[];
  itrActOverrides?: Record<string, 'ACT_1961' | 'ACT_2025'>;
  itrReturnVersions?: ItrReturnVersionSnapshot[];
  universalImportBatches?: UniversalImportBatchRecord[];
  canonicalItrReturns?: Record<string, CanonicalItrReturnRecord>;
  itrGapRegister?: GapRegisterItem[];
  uploadedOfficialSchemas?: Record<string, UploadedOfficialSchemaPack>;
  tdsControlItems?: TdsControlChecklistItem[];
  globalForeignIncomes?: ForeignIncomeEntry[];
  residentialAssessments?: ResidentialStatusAssessment[];
  ftcComputations?: FtcComputationRecord[];
  tpTransactions?: TransferPricingTransaction[];
  companyTaxRecords?: CompanyTaxComputationRecord[];
  corporateDisallowances?: CorporateDisallowanceRecord[];
  boardResolutions?: BoardResolutionRecord[];
  statutoryRegisters?: StatutoryRegisterEntry[];
  cloudSyncQueue?: SyncQueueItem[];
  cloudSyncConflicts?: SyncConflictRecord[];
  cloudSyncHistory?: CloudSyncHistoryEntry[];
  cloudDeviceSessions?: CloudDeviceSession[];
  cloudStorageIndex?: FirebaseStorageFileMeta[];
  erpConnectors?: ErpConnectionConfig[];
  microsoft365State?: Microsoft365SyncState;
  tallyAgentStatus?: TallyAgentStatus;
  zohoOrgMappings?: ZohoOrgMapping[];
  sapConnectionMetas?: SapConnectionMeta[];
  connectorActivityLogs?: ConnectorActivityLog[];
  accountingWorkbench?: AccountingWorkbenchState;
  governanceRoles?: GovernanceRoleDefinition[];
  dashboardConfigs?: Record<string, UserDashboardConfig>;
  dashboardTemplates?: DashboardTemplateRecord[];
  dashboardConfigVersions?: DashboardConfigVersionSnapshot[];
  governanceAuditLogs?: GovernanceAuditLogEntry[];
  governancePolicy?: GovernanceSecurityPolicy;
  aiWorkforcePolicy?: AiWorkforcePolicy;
  documentIntelligenceRecords?: DocumentIntelligenceRecord[];
  documentBatches?: DocumentBatchRecord[];
  documentErrorLogs?: DocumentProcessingErrorEntry[];
  documentReconciliations?: DocumentReconciliationItem[];
  clientDocumentRequests?: ClientDocumentRequestDraft[];
  tdsInvoices?: TdsInvoiceRecord[];
  tdsInvoiceDeductees?: TdsDeducteeMasterProfile[];
  tdsInvoiceStatutoryMaster?: TdsInvoiceStatutoryRule[];
  tdsInvoiceStatutoryUpdates?: TdsStatutoryUpdateLog[];
  ldcCertificates?: LdcCertificateRecord[];
  unifiedChallans?: UnifiedChallanRecord[];
  challanAuditLogs?: ChallanAuditEntry[];
  officialPortalConfigs?: OfficialPortalUrlConfig[];
  statutoryFormSchemas?:StatutoryFormSchemaVersion[];
  form141Schedules?: Form141SpecialScheduleEntry[];
  form142VdaEntries?: Form142VdaStatementEntry[];
  tracesConsolidatedFiles?: TracesConsolidatedFileRecord[];
  justificationReports?: JustificationReportRecord[];
  masterTaxReconciliationRuns?: MasterTaxReconciliationRun[];
  masterReconTransfers?: MasterReconTransferBatch[];
  ui: UIState;
}

export interface ExcelImportData {
  ds: Deductor[];
  rs: FilingRecord[];
  fileName: string;
}

/* ---------- CLIENT ASSISTANCE, REMOTE SUPPORT & GLOBAL SEARCH ---------- */
export type SupportPlatform =
  | 'Microsoft Teams'
  | 'AnyDesk'
  | 'UltraViewer'
  | 'Voice Discussion'
  | 'Video Discussion'
  | 'Screen Sharing';

export type SupportRequestStatus =
  | 'REQUEST SUBMITTED'
  | 'PENDING REVIEW'
  | 'SESSION SCHEDULED'
  | 'IN PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type SupportPriority = 'Low' | 'Normal' | 'High' | 'Urgent';

export interface SupportRequestRecord {
  id: string;
  requestNumber: string;
  clientName: string;
  contactPerson: string;
  email: string;
  mobile: string;
  clientCode?: string;
  preferredMethod: SupportPlatform;
  subject: string;
  description: string;
  preferredDate?: string;
  preferredTime?: string;
  priority: SupportPriority;
  status: SupportRequestStatus;
  source: 'Internal Workspace' | 'Welcome Portal' | 'Public Client URL';
  remoteIdHint?: string;
  consentAcknowledged: boolean;
  assignedTo?: string;
  meetingUrl?: string;
  internalNotes?: string;
  trackerPin?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportPublicConfig {
  firmName: string;
  firmTagline: string;
  teamsMeetingUrl: string;
  teamsConfigured: boolean;
  supportHours: string;
}

export interface RecentlyAccessedRecord {
  id: string;
  title: string;
  clientCode?: string;
  recordType: string;
  maskedIdentifier?: string;
  fy?: string;
  suiteId: SuiteId;
  subTab?: string;
  description: string;
  accessedAt: string;
}

export interface ActOverrideAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  clientCode: string;
  fy: string;
  ty: string;
  autoAct: '1961' | '2025';
  overrideAct: '1961' | '2025' | null;
  proceedingType: string;
  reason: string;
}

export type ItrVersionFilingType =
  | 'Original 139(1)'
  | 'Revised 139(5)'
  | 'Belated 139(4)'
  | 'Updated 139(8A)'
  | 'Rectification 154'
  | 'Reassessment 148'
  | 'Tax Year Return 263';

export interface ItrReturnVersionSnapshot {
  id: string;
  versionLabel: string;
  filingType: ItrVersionFilingType;
  actVersion: 'ACT_1961' | 'ACT_2025';
  formType: ItrFormType;
  code: string;
  fy: string;
  ayOrTy: string;
  regime: 'Old' | 'New';
  totalIncome: number;
  totalTax: number;
  netPayableOrRefund: number;
  ackNo?: string;
  filedDate?: string;
  timestamp: string;
  notes?: string;
  workbenchSnapshot: ItrFormWorkbenchState;
}

export interface UniversalImportBatchRecord {
  id: string;
  sessionId?: string;
  timestamp: string;
  code: string;
  fy: string;
  act: '1961' | '2025';
  targetSuite: SuiteId;
  docType: string;
  sourceFormat: string;
  fileName: string;
  fileSizeBytes: number;
  totalExtracted: number;
  importedCount: number;
  skippedDuplicates: number;
  unmappedCount: number;
  reversible: boolean;
  rolledBackAt?: string;
  rolledBackReason?: string;
  createdIds: Array<{ collection: string; id: string }>;
  linkedDocumentId?: string;
  summary: string;
}

/* ============================================================================
 * ENTERPRISE CLOUD SYNC, MICROSOFT 365, ERP CONNECTORS & ACCOUNTING WORKBENCH
 * ============================================================================ */

export type CloudSyncStateTag = 'Synced' | 'Pending' | 'Failed' | 'Conflict';

export interface CloudSyncRecordMeta {
  globalId: string;
  clientId: string;
  organizationId: string;
  sourceSuite: SuiteId | 'cloud_sync';
  createdBy: string;
  modifiedBy: string;
  createdDate: string;
  lastModifiedDate: string;
  syncStatus: CloudSyncStateTag;
  versionNumber: number;
  idempotencyKey: string;
}

export interface SyncQueueItem extends CloudSyncRecordMeta {
  id: string;
  entityType: string;
  entityLabel: string;
  operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'UPLOAD';
  payloadHash: string;
  retryCount: number;
  maxRetries: number;
  lastError?: string;
  nextRetryAt?: string;
  queuedAt: string;
}

export interface SyncConflictRecord {
  id: string;
  globalId: string;
  entityType: string;
  entityLabel: string;
  clientCode: string;
  localVersion: number;
  cloudVersion: number;
  localModifiedAt: string;
  cloudModifiedAt: string;
  localSummary: string;
  cloudSummary: string;
  resolution?: 'client_wins' | 'cloud_wins' | 'manual_merge';
  resolvedBy?: string;
  resolvedAt?: string;
  status: 'Open' | 'Resolved';
}

export interface CloudDeviceSession {
  id: string;
  deviceLabel: string;
  browserInfo: string;
  userEmail: string;
  authProvider: 'Password' | 'Google' | 'Microsoft';
  lastHeartbeatAt: string;
  online: boolean;
  syncRevision: number;
}

export interface CloudSyncHistoryEntry {
  id: string;
  timestamp: string;
  mode: 'Manual Sync' | 'Auto Background Sync' | 'Conflict Resolution' | 'Storage Upload';
  direction: 'Push' | 'Pull' | 'Bidirectional';
  recordsProcessed: number;
  succeededCount: number;
  failedCount: number;
  conflictCount: number;
  actor: string;
  summary: string;
  status: 'Completed' | 'Partial' | 'Failed';
}

export interface FirebaseStorageFileMeta {
  id: string;
  storagePath: string;
  downloadUrl?: string;
  clientCode: string;
  fy: string;
  suiteId: SuiteId;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256Hash: string;
  uploadedBy: string;
  uploadedAt: string;
  syncStatus: CloudSyncStateTag;
}

export interface CloudAppCheckStatus {
  appCheckConfigured: boolean;
  appCheckMode: 'Production' | 'Readiness Verification';
  fcmSupported: boolean;
  fcmPermission: 'granted' | 'denied' | 'default' | 'unsupported';
  offlinePersistenceEnabled: boolean;
  securityRulesVersion: string;
}

export type ErpConnectorType =
  | 'firebase'
  | 'google_sheets'
  | 'microsoft_account'
  | 'onedrive'
  | 'sharepoint'
  | 'tallyprime'
  | 'zoho_books'
  | 'sap_b1'
  | 'sap_s4hana'
  | 'excel_csv';

export type ErpConnectionStatus =
  | 'Connected'
  | 'Disconnected'
  | 'Not Configured'
  | 'Syncing'
  | 'Error';

export interface ErpConnectionConfig {
  id: string;
  connectorType: ErpConnectorType;
  displayName: string;
  category: 'Cloud Platform' | 'Google Workspace' | 'Microsoft 365' | 'Accounting ERP' | 'File Exchange';
  status: ErpConnectionStatus;
  clientCode?: string;
  fy?: string;
  organizationName?: string;
  endpointOrTenant?: string;
  lastTestedAt?: string;
  lastSyncedAt?: string;
  autoSyncEnabled: boolean;
  errorMessage?: string;
  capabilities: string[];
  configSummary: Record<string, string | boolean | number>;
}

export interface Microsoft365FileItem {
  id: string;
  source: 'OneDrive' | 'SharePoint';
  name: string;
  folderPath: string;
  clientCode: string;
  fy: string;
  suiteId: SuiteId;
  sizeBytes: number;
  webUrl?: string;
  etagOrHash: string;
  lastModifiedAt: string;
  approvalStatus: 'Draft' | 'Pending Review' | 'Approved';
  syncStatus: CloudSyncStateTag;
}

export interface Microsoft365SyncState {
  accountConnected: boolean;
  accountType?: 'Personal' | 'Microsoft 365 Business' | 'Entra ID';
  userEmail?: string;
  displayName?: string;
  tenantId?: string;
  grantedScopes: string[];
  oneDriveRootFolder: string;
  sharePointSiteName?: string;
  sharePointLibraryName?: string;
  files: Microsoft365FileItem[];
  outlookLogs: Array<{
    id: string;
    subject: string;
    senderOrRecipient: string;
    clientCode: string;
    fy: string;
    attachmentCount: number;
    loggedAt: string;
  }>;
}

export type TallyDatasetKind =
  | 'Company Information'
  | 'Accounting Periods'
  | 'Chart of Accounts'
  | 'Account Groups'
  | 'Ledgers'
  | 'Opening Balances'
  | 'Cost Categories'
  | 'Cost Centres'
  | 'Voucher Types'
  | 'Journal Vouchers'
  | 'Sales Vouchers'
  | 'Purchase Vouchers'
  | 'Payment Vouchers'
  | 'Receipt Vouchers'
  | 'Contra Vouchers'
  | 'Debit Notes'
  | 'Credit Notes'
  | 'Cash Book'
  | 'Bank Book'
  | 'Day Book'
  | 'Trial Balance'
  | 'Profit & Loss Statement'
  | 'Balance Sheet'
  | 'GST Classification & Tax Ledgers'
  | 'TDS Ledgers & Transactions'
  | 'Receivables & Payables Ageing'
  | 'Inventory & Fixed Asset Masters';

export interface TallyAgentStatus {
  paired: boolean;
  agentId?: string;
  pairingTokenHint?: string;
  tallyCompanyName?: string;
  tallyPort: number;
  lastHeartbeatAt?: string;
  agentVersion?: string;
  queuedExportCount: number;
  importedDatasets: TallyDatasetKind[];
}

export interface ZohoOrgMapping {
  id: string;
  zohoOrganizationId: string;
  zohoOrganizationName: string;
  clientCode: string;
  globalClientId: string;
  dataCenter: 'in' | 'com' | 'eu' | 'au';
  apiRateRemaining?: number;
  lastWebhookAt?: string;
  lastSyncedAt?: string;
  status: ErpConnectionStatus;
}

export interface SapConnectionMeta {
  id: string;
  product: 'SAP Business One' | 'SAP S/4HANA';
  serviceLayerOrOdataUrl: string;
  companyDbOrClient: string;
  systemId: string;
  editionLabel: string;
  authMode: 'Service Layer Session' | 'OAuth 2.0' | 'Basic HTTPS Vault';
  hasVaultCredentials: boolean;
  releasedApiChecklist: string[];
  clientCode: string;
  lastTestedAt?: string;
  lastSyncedAt?: string;
  status: ErpConnectionStatus;
}

export interface ConnectorActivityLog {
  id: string;
  timestamp: string;
  connectorType: ErpConnectorType;
  action: 'Connect' | 'Test' | 'Pull Sync' | 'Push Export' | 'Webhook' | 'Disconnect' | 'Error';
  clientCode?: string;
  fy?: string;
  recordsCount: number;
  status: 'Success' | 'Warning' | 'Failed';
  message: string;
  actor: string;
}

export type UniversalAccountingDatasetType =
  | 'Trial Balance'
  | 'Chart of Accounts'
  | 'General Ledger'
  | 'Day Book'
  | 'Journal Register'
  | 'Sales Register'
  | 'Purchase Register'
  | 'Cash Book'
  | 'Bank Book'
  | 'Bank Statement'
  | 'Debtors Ledger'
  | 'Creditors Ledger'
  | 'Fixed Asset Register'
  | 'Inventory Closing Stock'
  | 'GST Register (GSTR-1/2B/3B)'
  | 'TDS Ledger'
  | 'Opening Balances'
  | 'Closing Adjustment Entries';

export interface UniversalStagedImport {
  id: string;
  clientCode: string;
  fy: string;
  datasetType: UniversalAccountingDatasetType;
  sourceConnector: ErpConnectorType;
  fileName: string;
  fileHashSha256: string;
  importedAt: string;
  importedBy: string;
  totalRows: number;
  validRows: number;
  duplicateRowsSkipped: number;
  errorRowsCount: number;
  validationErrors: string[];
  columnMapping: Record<string, string>;
  previewRows: Array<Record<string, string | number>>;
  status: 'Staged' | 'Applied to Books' | 'Rejected';
}

export interface LedgerMappingRule {
  id: string;
  sourceLedgerName: string;
  sourceGroupName?: string;
  targetLedgerId: string;
  targetLedgerName: string;
  scheduleIIIHead: string;
  gstTag?: 'Taxable' | 'Exempt' | 'RCM' | 'ITC Eligible' | 'Ineligible' | 'N/A';
  tdsSectionTag?: string;
  itAllowabilityTag?: 'Allowable' | 'Sec 37 Disallowable' | 'Sec 43B' | 'Sec 43B(h) MSME' | 'Sec 40(a)' | 'Sec 40A(3)';
  suggestionSource: 'Deterministic Rule' | 'AI Suggestion' | 'Manual Mapping';
  approvalStatus: 'Pending Approval' | 'Approved' | 'Rejected';
  approvedBy?: string;
  approvedAt?: string;
}

export interface LedgerMappingTemplate {
  id: string;
  name: string;
  sourceSoftware: string;
  createdAt: string;
  rules: LedgerMappingRule[];
}

export type ScrutinyCheckCode =
  | 'NEG_CASH_BANK'
  | 'ABNORMAL_DEBTOR_CR'
  | 'ABNORMAL_CREDITOR_DR'
  | 'SUSPENSE_UNCLASSIFIED'
  | 'PERSONAL_EXPENSE_RISK'
  | 'CAPITAL_VS_REVENUE'
  | 'DUPLICATE_VOUCHER'
  | 'ROUND_FIGURE_ANOMALY'
  | 'WEEKEND_HOLIDAY_ENTRY'
  | 'BACKDATED_ENTRY'
  | 'MISSING_NARRATION'
  | 'CASH_OVER_10K_40A3'
  | 'TDS_MISSING_OR_LOW'
  | 'GST_MISSING_OR_MISMATCH'
  | 'RELATED_PARTY_FLAG'
  | 'LONG_OUTSTANDING_BALANCE'
  | 'OPENING_BALANCE_DIFF'
  | 'UNUSUAL_LEDGER_SPIKE';

export interface LedgerScrutinyFinding {
  id: string;
  clientCode: string;
  fy: string;
  checkCode: ScrutinyCheckCode;
  checkTitle: string;
  severity: 'High' | 'Medium' | 'Low';
  ledgerName: string;
  voucherRef?: string;
  voucherDate?: string;
  amount: number;
  description: string;
  statutoryRef: string;
  reviewerStatus: 'Open' | 'Cleared' | 'Accepted Exception' | 'Adjustment Proposed';
  reviewerRemarks?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export type YearEndAdjustmentCategory =
  | 'Accrued Income'
  | 'Prepaid Expenses'
  | 'Outstanding Expenses'
  | 'Book Depreciation'
  | 'Income Tax Act Depreciation'
  | 'Bad Debts & Provision for Doubtful Debts'
  | 'Inventory Closing Stock'
  | 'GST Reconciliation Adjustment'
  | 'TDS Provision & Reconciliation'
  | 'Deferred Tax Asset / Liability (DTA/DTL)'
  | 'Prior Period Items'
  | 'Related Party Disclosures'
  | 'Foreign Exchange Gain / Loss'
  | 'Interest on Capital & Drawings'
  | 'Partner Remuneration u/s 40(b)'
  | 'Bonus, Gratuity & Leave Provision'
  | 'Round Off & Audit Reclassification';

export interface YearEndAdjustmentEntry {
  id: string;
  clientCode: string;
  fy: string;
  category: YearEndAdjustmentCategory;
  entryDate: string;
  debitLedger: string;
  creditLedger: string;
  amount: number;
  narration: string;
  statutoryImpact: string;
  preparedBy: string;
  preparedAt: string;
  approvalStatus: 'Draft' | 'Pending Checker' | 'Approved & Posted' | 'Rejected';
  checkedBy?: string;
  checkedAt?: string;
  exportedToErp?: ErpConnectorType;
  exportedAt?: string;
}

export type WorkbenchAuditArea =
  | 'Cash Verification'
  | 'Bank Verification & BRS'
  | 'Debtors & Ageing'
  | 'Creditors & 43B(h) MSME'
  | 'Inventory Valuation'
  | 'Fixed Assets & Depreciation'
  | 'Loans & Advances'
  | 'Secured & Unsecured Borrowings'
  | 'Statutory Dues (GST/TDS/PF/ESI)'
  | 'Revenue Cutoff & GST Match'
  | 'Expenses Vouching & 40A(3)/40(a)'
  | 'TDS Compliance Audit'
  | 'GST Input & Output Audit';

export interface WorkbenchAuditWorkpaper {
  id: string;
  clientCode: string;
  fy: string;
  area: WorkbenchAuditArea;
  proceduresSummary: string;
  sampleTestedCount: number;
  exceptionsFound: number;
  workingNote: string;
  evidenceFileRef?: string;
  preparedBy: string;
  reviewedBy?: string;
  signOffStatus: 'In Progress' | 'Prepared' | 'Partner Signed Off';
  updatedAt: string;
}

export interface AiAccountingSuggestion {
  id: string;
  createdAt: string;
  kind: 'Ledger Mapping' | 'Scrutiny Review' | 'Year-End Adjustment' | 'GST/IT/TDS Exception' | 'MIS Narrative';
  title: string;
  suggestionText: string;
  confidence: number;
  isAiSuggestion: true;
  requiresHumanApproval: true;
  humanDecision: 'Pending Review' | 'Approved' | 'Dismissed';
  reviewedBy?: string;
}

export interface AccountingFinalizationStage {
  stageNumber: number;
  key:
    | 'DATA_IMPORTED'
    | 'LEDGERS_MAPPED'
    | 'SCRUTINY_REVIEWED'
    | 'BRS_COMPLETED'
    | 'ADJUSTMENTS_APPROVED'
    | 'STATUTORY_RECONCILED'
    | 'WORKPAPERS_SIGNED'
    | 'STATEMENTS_GENERATED'
    | 'LOCKED_AND_EXPORTED';
  title: string;
  completed: boolean;
  completedBy?: string;
  completedAt?: string;
  notes?: string;
}

export interface AccountingFinalizationState {
  clientCode: string;
  fy: string;
  locked: boolean;
  lockedBy?: string;
  lockedAt?: string;
  stages: AccountingFinalizationStage[];
}

export interface AccountingWorkbenchState {
  stagedImports: UniversalStagedImport[];
  mappingRules: LedgerMappingRule[];
  mappingTemplates: LedgerMappingTemplate[];
  scrutinyFindings: LedgerScrutinyFinding[];
  yearEndAdjustments: YearEndAdjustmentEntry[];
  auditWorkpapers: WorkbenchAuditWorkpaper[];
  aiSuggestions: AiAccountingSuggestion[];
  finalizations: Record<string, AccountingFinalizationState>;
}

/* ============================================================================
 * CENTRALIZED ADMIN CONTROL, INDIVIDUAL USER DASHBOARDS & ACCESS GOVERNANCE
 * ========================================================================== */

export type DashboardItemPermissionState =
  | 'Visible'
  | 'Read-Only'
  | 'Interactive'
  | 'Hidden'
  | 'Restricted';

export type DashboardCardSize = 'sm' | 'md' | 'lg';

export type DashboardSectionId =
  | 'hero'
  | 'kpis'
  | 'spotlights'
  | 'quickShortcuts'
  | 'widgets'
  | 'suitesGrid'
  | 'notifications';

export interface DashboardCardConfig {
  suiteId: ManagedSuiteId;
  order: number;
  size: DashboardCardSize;
  permissionState: DashboardItemPermissionState;
  customLabel?: string;
  visible: boolean;
}

export type DashboardWidgetId =
  | 'kpiActiveEntities'
  | 'kpiOpenDeadlines'
  | 'kpiTaxableTurnover'
  | 'kpiPendingTasks'
  | 'spotlightClientMaster'
  | 'spotlightDocumentRepo'
  | 'calendarDeadlines'
  | 'taskWorkload'
  | 'recentRecords';

export interface DashboardWidgetConfig {
  widgetId: DashboardWidgetId;
  label: string;
  order: number;
  size: DashboardCardSize;
  permissionState: DashboardItemPermissionState;
  visible: boolean;
}

export interface DashboardShortcutConfig {
  shortcutId: string;
  suiteId: ManagedSuiteId;
  subTab: string;
  label: string;
  subtitle?: string;
  order: number;
  visible: boolean;
  permissionState: DashboardItemPermissionState;
}

export type DashboardLayoutPreset = 'executive' | 'compact' | 'compliance_focus' | 'custom';

export interface UserDashboardConfig {
  configId: string;
  userId: string;
  version: number;
  status: 'Draft' | 'Published';
  templateId?: string;
  templateName?: string;
  designationTemplate?: UserDesignationKey;
  defaultLandingSuite?: SuiteId;
  layoutPreset: DashboardLayoutPreset;
  sectionVisibility: Record<DashboardSectionId, boolean>;
  sectionOrder: DashboardSectionId[];
  cards: DashboardCardConfig[];
  widgets: DashboardWidgetConfig[];
  shortcuts: DashboardShortcutConfig[];
  summaryPreferences: {
    showFinancialFigures: boolean;
    showClientCounts: boolean;
    showAuditAlerts: boolean;
    showComplianceClock: boolean;
    defaultWelcomeGroup: string;
  };
  notificationScope: 'all_firm' | 'allocated_suites_only' | 'assigned_clients_only';
  updatedAt: string;
  updatedBy: string;
  publishedAt?: string;
  publishedBy?: string;
}

export interface DashboardTemplateRecord {
  id: string;
  name: string;
  roleCategory: PayrollRoleCategory;
  designationTemplate?: UserDesignationKey;
  defaultLandingSuite?: SuiteId;
  description: string;
  isSystemDefault: boolean;
  layoutPreset: DashboardLayoutPreset;
  sectionVisibility: Record<DashboardSectionId, boolean>;
  sectionOrder: DashboardSectionId[];
  defaultSuiteAccess: Partial<Record<ManagedSuiteId, boolean>>;
  cards: DashboardCardConfig[];
  widgets: DashboardWidgetConfig[];
  shortcuts: DashboardShortcutConfig[];
  summaryPreferences: UserDashboardConfig['summaryPreferences'];
  notificationScope: UserDashboardConfig['notificationScope'];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface DashboardConfigVersionSnapshot {
  id: string;
  userId: string;
  configId: string;
  version: number;
  status: 'Draft' | 'Published' | 'Restored';
  changeSummary: string;
  changedBy: string;
  changedById: string;
  changedAt: string;
  snapshot: UserDashboardConfig;
}

export interface GovernanceRoleDefinition {
  id: string;
  name: string;
  baseRole: AppUserRole;
  description: string;
  isSystemRole: boolean;
  defaultSuitePermissions: Partial<Record<ManagedSuiteId, SuiteFeaturePermissionMap>>;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceAuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  targetUserId?: string;
  targetUserName?: string;
  category:
    | 'User Lifecycle'
    | 'Role Change'
    | 'Suite Allocation'
    | 'Client Allocation'
    | 'Feature Permission'
    | 'Dashboard Config'
    | 'Template Management'
    | 'Session Security'
    | 'Unauthorized Access';
  action: string;
  summary: string;
  beforeSummary?: string;
  afterSummary?: string;
  ipAddress?: string;
}

export interface GovernanceSecurityPolicy {
  requireAdminReauthForCriticalChanges: boolean;
  enforceDefaultDenyForNewUsers: boolean;
  invalidateSessionOnPermissionChange: boolean;
  maxFailedLoginAttempts: number;
  defaultIdleLockMinutes: number;
  updatedAt: string;
  updatedBy: string;
}

// =========================================================================
// AI-POWERED TDS INVOICE ANALYSIS, STATUTORY ENGINE & WORKING PAPERS
// =========================================================================

export type TdsInvoiceWorkflowStatus =
  | 'Uploaded'
  | 'AI Extracted'
  | 'Pending Review'
  | 'Manually Edited'
  | 'Verified / Approved'
  | 'Exported to Return'
  | 'Rejected';

export type TdsInvoiceApplicabilityOutcome =
  | 'TDS Applicable'
  | 'TDS Not Applicable'
  | 'Threshold Not Crossed'
  | 'Exempt / Statutory Exception'
  | 'Lower / Nil Deduction Certificate Applicable'
  | 'Requires Additional Information'
  | 'Professional Review Required';

export type TdsInvoicePayeeCategory =
  | 'Individual'
  | 'HUF'
  | 'Proprietorship'
  | 'Partnership'
  | 'LLP'
  | 'Company'
  | 'Trust'
  | 'Government'
  | 'Non-Resident'
  | 'Unknown';

export type TdsInvoiceSemanticNatureKey =
  | 'professional_services'
  | 'technical_fts'
  | 'contractor_work'
  | 'labour_manpower'
  | 'rent_land_building'
  | 'rent_plant_machinery'
  | 'equipment_hire_with_crew'
  | 'commission'
  | 'brokerage'
  | 'transportation_gta'
  | 'software_license_commercial'
  | 'software_custom_development'
  | 'saas_subscription'
  | 'maintenance_amc'
  | 'sale_of_goods'
  | 'pure_reimbursement'
  | 'director_remuneration'
  | 'interest_other_than_sec'
  | 'non_resident_remittance'
  | 'salary'
  | 'ambiguous_insufficient';

export interface TdsInvoiceLineItem {
  lineNo: number;
  description: string;
  hsnOrSac: string;
  quantity?: number;
  unitRate?: number;
  taxableValue: number;
  gstRatePct?: number;
  gstAmount: number;
  totalAmount: number;
  isReimbursement?: boolean;
  reimbursementBackedByThirdPartyBills?: boolean;
  suggestedNatureKey?: TdsInvoiceSemanticNatureKey;
  notes?: string;
}

export interface TdsInvoiceCandidateCategory {
  natureKey: TdsInvoiceSemanticNatureKey;
  label: string;
  confidence: number;
  reasoning: string;
}

export interface TdsInvoiceRejectedAlternative {
  natureKey: TdsInvoiceSemanticNatureKey;
  sectionLabel: string;
  reasonRejected: string;
}

export interface TdsInvoiceAiExtraction {
  // Part A: Payee / Supplier / Vendor
  payeeName: string;
  payeeTradeName?: string;
  payeePan: string;
  payeePanFormatValid: boolean;
  payeeGstin?: string;
  payeeCategory: TdsInvoicePayeeCategory;
  payeeResidentialStatus: 'Resident' | 'Non-Resident' | 'Unknown';
  payeeAddress?: string;
  payeeEmail?: string;
  payeePhone?: string;
  payeeCountry?: string;
  trcAvailable?: boolean;
  form10FAvailable?: boolean;
  lowerDeductionCertNo?: string;
  lowerDeductionCertRate?: number;
  lowerDeductionCertSection?: string;
  lowerDeductionCertValidFrom?: string;
  lowerDeductionCertValidTo?: string;
  msmeRegNo?: string;
  msmeCategory?: string;

  // Part B: Deductor / Buyer / Payer
  deductorName: string;
  deductorPan?: string;
  deductorTan?: string;
  deductorGstin?: string;
  deductorCategory?: string;
  deductorAuditTurnoverAboveLimit?: boolean; // Ind/HUF u/s 44AB / threshold condition
  deductorTurnoverAbove10Cr?: boolean; // Sec 194Q / 393(1)(8)(ii)
  deductorAddress?: string;

  // Part C: Document, Dates & Amounts
  documentType:
    | 'Tax Invoice'
    | 'Proforma Invoice'
    | 'Debit Note'
    | 'Credit Note'
    | 'Fee Note'
    | 'Voucher'
    | 'Agreement'
    | 'Other';
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  accountingCreditDate: string; // YYYY-MM-DD
  paymentDate: string; // YYYY-MM-DD
  currency: string;
  exchangeRate: number;
  contractOrPoNumber?: string;
  servicePeriodFrom?: string;
  servicePeriodTo?: string;
  placeOfSupply?: string;
  narration: string;
  lineItems: TdsInvoiceLineItem[];

  grossTaxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  utgstAmount: number;
  totalGstAmount: number;
  cessAmount: number;
  discountAmount: number;
  freightPackingAmount: number;
  reimbursementAmount: number;
  pureAgentReimbursement: boolean;
  advanceAdjusted: number;
  previousPaymentsSameInvoice: number;
  grossInvoiceTotal: number;
  netPayableBalance: number;
  paymentTerms?: string;
  bankDetails?: string;

  // AI Semantic Classification & Ambiguity Checks (NO invented law)
  semanticNatureKey: TdsInvoiceSemanticNatureKey;
  semanticSummary: string;
  candidateCategories: TdsInvoiceCandidateCategory[];
  rejectedAlternatives: TdsInvoiceRejectedAlternative[];
  missingInformation: string[];
  conflictingIndicators: string[];
  ambiguityFlag: boolean;
  ambiguityReason: string;
  confidenceScore: number; // 0-100
  extractionMethod: 'Gemini Vision/OCR' | 'Gemini Text/Structured' | 'Local Structured + Regex';
  extractedRawSnippet?: string;
}

export interface TdsInvoiceStatutoryRule {
  id: string;
  version: string;
  act: 'ACT_1961' | 'ACT_2025';
  sectionCode: string;
  correspondingSection: string;
  tableAndSerial2025?: string;
  natureKey: TdsInvoiceSemanticNatureKey;
  natureLabel: string;
  returnForm: '24Q' | '26Q' | '27Q' | 'N/A';
  rateIndHufPct: number;
  rateOthersPct: number;
  rateNoPanPct: number;
  singleThreshold: number;
  annualThreshold: number;
  excludeGstSeparatelyShown: boolean;
  requiresDeductorAuditOr10Cr?: '44AB_IF_IND_HUF' | 'TURNOVER_10CR' | 'NONE';
  lowerDeductionEligible: boolean;
  surchargeAndCessForNonResident: boolean;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string;
  legalSource: string;
  circularNotes?: string;
  status: 'Active' | 'Superseded';
}

export interface TdsStatutoryUpdateLog {
  id: string;
  source: string;
  notificationOrCircularNo: string;
  publicationDate: string;
  effectiveDate: string;
  act: 'ACT_1961' | 'ACT_2025';
  sectionOrTableItem: string;
  previousRateOrThreshold: string;
  newRateOrThreshold: string;
  impactSummary: string;
  approvalStatus: 'Pending Approval' | 'Approved & Applied' | 'Rejected';
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface TdsInvoiceCalculationStep {
  stepNo: number;
  label: string;
  formulaOrRule: string;
  valueDisplay: string;
}

export interface TdsInvoiceLineCalculation {
  lineNo: number;
  description: string;
  hsnOrSac: string;
  taxableAmount: number;
  gstAmount: number;
  classifiedNatureKey: TdsInvoiceSemanticNatureKey;
  sectionCode: string;
  section1961?: string;
  section2025?: string;
  paymentCode?: string;
  tableRow2025?: string;
  ratePct: number;
  tdsAmount: number;
  note: string;
}

export interface TdsInvoiceStatutoryResult {
  applicableAct: 'ACT_1961' | 'ACT_2025';
  governingActLabel: string;
  eventDateUsed: string;
  eventDateBasis:
    | 'Earlier of Credit or Payment Date'
    | 'Credit Date Only'
    | 'Payment Date Only'
    | 'Invoice Date Provisional (Credit/Payment Date Missing)'
    | 'Undetermined';
  applicabilityOutcome: TdsInvoiceApplicabilityOutcome;
  sectionCode: string;
  sectionEquivalent1961: string;
  sectionEquivalent2025: string;
  tableReference2025: string;
  returnForm: '24Q' | '26Q' | '27Q' | 'N/A';
  natureOfPaymentLabel: string;
  ruleId: string;
  ruleVersion: string;
  legalCitation: string;

  // Values & Thresholds
  grossInvoiceTotal: number;
  gstExcludedAmount: number;
  reimbursementExcludedAmount: number;
  creditNoteAdjustment: number;
  netTaxableBaseForTds: number;
  singleTransactionThreshold: number;
  annualAggregateThreshold: number;
  priorAggregateInFy: number;
  cumulativeAmountInFy: number;
  thresholdCrossed: boolean;
  thresholdCheckReason: string;

  // Rates & Overrides
  standardRatePct: number;
  effectiveRatePct: number;
  surchargePct: number;
  cessPct: number;
  totalEffectiveRatePct: number;
  higherRateAppliedReason?: string;
  lowerNilCertApplied: boolean;
  dtaaApplied: boolean;
  dtaaNote?: string;

  // Computed Tax & Due Dates
  tdsBaseAmount: number;
  surchargeAmount: number;
  cessAmount: number;
  totalTdsDeductible: number;
  roundingNote: string;
  netPayableAfterTds: number;
  depositDueDate: string;
  returnQuarter: QuarterKey;
  returnDueDate: string;
  fy: string;
  taxYear: string;

  calculationSteps: TdsInvoiceCalculationStep[];
  lineItemBreakdown: TdsInvoiceLineCalculation[];
  explanationSummary: string;
  notApplicableOrReviewReason?: string;
}

export interface TdsInvoiceWorkingPaper {
  generatedAt: string;
  workingPaperRef: string;
  partA_ClientAndInvoiceIdentity: Record<string, string>;
  partB_PayeeProfileAndComplianceStatus: Record<string, string>;
  partC_ExtractedInvoiceBreakup: Record<string, string | number>;
  partD_TransactionClassificationReasoning: {
    selectedNature: string;
    selectedActAndSection: string;
    aiReasoning: string;
    rejectedAlternatives: TdsInvoiceRejectedAlternative[];
  };
  partE_ThresholdAndPriorAggregateCheck: Record<string, string | number>;
  partF_TdsCalculationBreakdown: TdsInvoiceCalculationStep[];
  partG_ComplianceScheduleAndRegisterImpact: Record<string, string>;
  partH_ReviewerSignOffAuditNotes: {
    status: TdsInvoiceWorkflowStatus;
    aiConfidenceScore: number;
    reviewerName?: string;
    reviewedAt?: string;
    reviewNotes?: string;
    disclaimer: string;
  };
}

export interface TdsInvoiceAuditEvent {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  action:
    | 'UPLOADED'
    | 'AI_EXTRACTED'
    | 'STATUTORY_COMPUTED'
    | 'MANUALLY_EDITED'
    | 'REPROCESSED'
    | 'APPROVED'
    | 'REJECTED'
    | 'EXPORTED_TO_RETURN'
    | 'WORKING_PAPER_EXPORTED';
  summary: string;
  changedFields?: Array<{ field: string; before: string; after: string; reason?: string }>;
}

export interface TdsInvoiceVersionSnapshot {
  versionNo: number;
  createdAt: string;
  createdBy: string;
  reason: string;
  extractionSnapshot: TdsInvoiceAiExtraction;
  statutorySnapshot: TdsInvoiceStatutoryResult;
}

export interface TdsInvoiceRecord {
  id: string;
  docId: string;
  originalFileName: string;
  fileFormat: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  vaultFileId?: string;
  clientCode: string;
  clientName: string;
  deductorTan?: string;
  fy: string;
  taxYear: string;
  quarter: QuarterKey;

  status: TdsInvoiceWorkflowStatus;
  applicabilityOutcome: TdsInvoiceApplicabilityOutcome;
  duplicateOfId?: string;
  duplicateWarning?: string;
  archivedFromZip?: string;

  aiExtraction: TdsInvoiceAiExtraction;
  manualOverrides?: Partial<TdsInvoiceAiExtraction>;
  effectiveExtraction: TdsInvoiceAiExtraction;
  statutoryResult: TdsInvoiceStatutoryResult;
  workingPaper: TdsInvoiceWorkingPaper;

  uploadedBy: string;
  uploadedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  approvedBy?: string;
  approvedAt?: string;
  exportedToFilingId?: string;
  exportedAt?: string;

  versions: TdsInvoiceVersionSnapshot[];
  auditEvents: TdsInvoiceAuditEvent[];
}

export interface TdsDeducteeMasterProfile {
  id: string;
  clientCode: string;
  pan: string;
  name: string;
  category: TdsInvoicePayeeCategory;
  residentialStatus: 'Resident' | 'Non-Resident' | 'Unknown';
  gstin?: string;
  email?: string;
  lowerDeductionCertNo?: string;
  lowerDeductionCertSection?: string;
  lowerDeductionCertRate?: number;
  lowerDeductionCertValidFrom?: string;
  lowerDeductionCertValidTo?: string;
  trcAvailable?: boolean;
  form10FAvailable?: boolean;
  updatedAt: string;
}

/* ============================================================================
 * LOWER / NIL DEDUCTION CERTIFICATE (LDC) & INTEGRATED CHALLAN PAYMENT TYPES
 * ========================================================================== */

export type LdcVerificationStatus =
  | 'Pending Verification'
  | 'Verified'
  | 'Expired'
  | 'Exhausted'
  | 'Mismatch / Flagged'
  | 'Revoked';

export interface LdcUtilisationEntry {
  id: string;
  date: string;
  quarter: QuarterKey;
  fvuBatchId?: string;
  filingRecordId?: string;
  sourceLineNo?: number;
  section: string;
  transactionAmount: number;
  tdsDeducted: number;
  effectiveRate: number;
  validationPassed: boolean;
  validationNote?: string;
}

export interface LdcCertificateRecord {
  id: string;
  code: string;
  fy: string;
  quarter?: QuarterKey | 'ALL';
  deductorTan: string;
  deductorName: string;
  deducteeName: string;
  deducteePan: string;
  certificateNo: string;
  certificateType: 'Sec 197 (Lower)' | 'Sec 195(3) / 197 (Nil)' | 'Sec 206C(9) (TCS Lower)' | 'Cl. 395 IT Act 2025';
  issuingAuthority: string;
  applicableSection: string;
  applicableSection2025?: string;
  issueDate: string;
  validFrom: string;
  validTo: string;
  approvedRate: number;
  isNilRate?: boolean;
  hasLimit: boolean;
  amountLimit: number;
  amountUtilised: number;
  remainingLimit: number;
  verificationStatus: LdcVerificationStatus;
  sourceType: 'Manual Entry' | 'Uploaded Certificate' | 'FVU Extracted';
  documentId?: string;
  vaultFileId?: string;
  fileName?: string;
  remarks?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  utilisationHistory?: LdcUtilisationEntry[];
}

export type UnifiedChallanModule =
  | 'Income Tax (Challan 280)'
  | 'TDS / TCS (Challan 281)'
  | 'GST (PMT-06)';

export type ChallanPaymentStatus =
  | 'Draft'
  | 'Prepared'
  | 'Awaiting Payment'
  | 'Payment Initiated'
  | 'Paid – Verified'
  | 'Payment Pending Confirmation'
  | 'Failed'
  | 'Cancelled'
  | 'Requires Manual Verification';

export interface UnifiedChallanRecord {
  id: string;
  code: string;
  clientName: string;
  module: UnifiedChallanModule;
  challanType: 'Challan 280' | 'Challan 281' | 'PMT-06';
  fy: string;
  ay: string;
  quarter?: QuarterKey;
  taxPeriod?: string;
  // Identifiers
  pan?: string;
  tan?: string;
  gstin?: string;
  taxpayerCategory?: string;
  // Heads & Payment Nature
  majorHead: string;
  minorHead: string;
  paymentType: string;
  section?: string;
  natureOfPayment?: string;
  gstReturnType?: string;
  // Income Tax & TDS Breakup
  taxAmount: number;
  surcharge: number;
  cess: number;
  interest: number;
  fee234eOrLateFee: number;
  penalty: number;
  otherAmount: number;
  // GST Head Breakup
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  // Workflow & Official Portal Payment Tracking
  status: ChallanPaymentStatus;
  paymentMode: 'e-Pay Tax Portal' | 'Net Banking' | 'NEFT/RTGS' | 'UPI' | 'Over the Counter';
  portalId: string;
  portalName: string;
  portalUrl: string;
  cin?: string;
  crn?: string;
  cpin?: string;
  bsrCode?: string;
  challanSerialNo?: string;
  bankRefNo?: string;
  bankName?: string;
  paymentDate?: string;
  sourcePortal?: string;
  // Receipt & Repository Linkage
  receiptDocId?: string;
  receiptVaultFileId?: string;
  receiptFileName?: string;
  // Reconciliation & Linkage
  linkedFilingId?: string;
  linkedFvuBatchId?: string;
  linkedReturnId?: string;
  reconciledToSuite?: boolean;
  reconciledRef?: string;
  gstCashLedgerPosted?: boolean;
  duplicateWarningAcknowledged?: boolean;
  // Governance Metadata
  preparedBy?: string;
  preparedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  authorizedBy?: string;
  authorizedAt?: string;
  initiatedBy?: string;
  initiatedAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  remarks?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChallanAuditEntry {
  id: string;
  challanId: string;
  code: string;
  module: UnifiedChallanModule;
  action: string;
  fromStatus?: string;
  toStatus?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
  details: string;
  portalUrl?: string;
}

export interface OfficialPortalUrlConfig {
  id: string;
  key: 'it_epay_tax' | 'tds_traces' | 'tds_epay_tax' | 'gst_pmt06';
  label: string;
  suite: 'incometax' | 'tds' | 'gst';
  url: string;
  description: string;
  updatedAt?: string;
  updatedBy?: string;
}

/* ---------- STATUTORY FORMS MASTER (ACT 1961 VS ACT 2025 / RULES 2026) ---------- */
export type StatutoryTdsFormCode =
  | '24Q'
  | '26Q'
  | '27Q'
  | '27EQ'
  | '138'
  | '140'
  | '144'
  | '143'
  | '141'
  | '142';

export interface StatutoryFormSchemaVersion {
  id: string;
  formCode: StatutoryTdsFormCode;
  legacyEquivalent?: '24Q' | '26Q' | '27Q' | '27EQ';
  formName: string;
  category: 'Quarterly TDS' | 'Quarterly TCS' | 'Special Statement';
  governingAct: 'ACT_1961' | 'ACT_2025';
  applicableFromPeriod: string;
  applicableToPeriod?: string;
  schemaVersion: string;
  tableSerials: string[];
  dueDatesSummary: string;
  fileFormats: string[];
  correctionSupported: boolean;
  officialDepartmentSpecAvailable: boolean;
  officialSourceRef: string;
  linkedCertificateForm: TdsCertificateType;
  validationRules: string[];
  updatedAt: string;
  updatedBy: string;
}

export interface Form141SpecialScheduleEntry {
  id: string;
  code: string;
  taxYear: string;
  challanCumStatementRef: string;
  scheduleCode: 'Schedule I (Immovable Property 194-IA/393)' | 'Schedule II (Rent 194-IB/393)' | 'Schedule III (Contract/Prof 194M/393)' | 'Schedule IV (VDA 194S/393)';
  sectionCode: string;
  deductorTanOrPan: string;
  deducteePan: string;
  deducteeName: string;
  transactionNature: string;
  propertyOrAssetRef?: string;
  paymentDate: string;
  grossAmount: number;
  tdsAmount: number;
  cin?: string;
  linkedForm132CertNo?: string;
  status: 'Draft' | 'Challan Paid' | 'Filed' | 'Certificate Issued (Form 132)';
  remarks?: string;
}

export interface Form142VdaStatementEntry {
  id: string;
  code: string;
  taxYear: string;
  quarter: QuarterKey;
  exchangeName: string;
  exchangeTan: string;
  sellerPan: string;
  sellerName: string;
  vdaAssetType: string;
  transferDate: string;
  considerationAmount: number;
  tdsSection: string;
  tdsAmount: number;
  challanCin?: string;
  filingStatus: 'Draft' | 'Ready for Form 142' | 'Filed';
  remarks?: string;
}

/* ---------- TRACES CONSOLIDATED FILE EXTRACTION & CORRECTION ---------- */
export interface TracesConsolidatedChallanRow {
  id: string;
  srNo: number;
  bsrCode: string;
  challanDate: string;
  challanSerialNo: string;
  cin: string;
  sectionCode: string;
  minorHead: string;
  tdsDeposited: number;
  surcharge: number;
  cess: number;
  interest: number;
  fee234e: number;
  totalAmount: number;
  availableBalance: number;
  consumedAmount: number;
  oltasMatchStatus: 'Matched' | 'Unmatched' | 'Short Balance' | 'Overbooked';
}

export interface TracesConsolidatedDeducteeRow {
  id: string;
  srNo: number;
  challanSrNo: number;
  pan: string;
  panStatus: 'Valid' | 'Invalid PAN' | 'Missing / PANNOTAVBL';
  deducteeName: string;
  sectionCode: string;
  paymentDate: string;
  deductionDate: string;
  amountPaid: number;
  tdsDeducted: number;
  tdsDeposited: number;
  rate: number;
  reasonCode: string;
  certNo: string;
  remarkFlag?: string;
}

export interface TracesConsolidatedCorrectionHistoryRow {
  id: string;
  correctionType: string;
  tokenNo: string;
  filedDate: string;
  status: string;
  remarks: string;
}

export interface TracesConsolidatedCorrectionProposal {
  id: string;
  targetType: 'PAN' | 'Deductee Name' | 'Section' | 'Amount' | 'Date' | 'Challan Allocation' | 'Missing Challan' | 'Duplicate Entry' | 'TDS Amount';
  recordRef: string;
  fieldLabel: string;
  originalValue: string;
  proposedValue: string;
  reason: string;
  status: 'Suggested' | 'Prepared for Correction' | 'Verified';
  preparedBy?: string;
  preparedAt?: string;
}

export interface TracesConsolidatedFileRecord {
  id: string;
  code: string;
  tan: string;
  deductorName: string;
  fy: string;
  taxYear?: string;
  formCode: StatutoryTdsFormCode | string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  quarter: QuarterKey;
  statementType: 'Original' | 'Correction';
  originalTokenNo?: string;
  latestTokenNo?: string;
  fileName: string;
  fileFormat: string;
  fileSizeBytes: number;
  sourceArchiveEncrypted: boolean;
  extractionStatus: 'Extracted' | 'Extracted (ZIP Decrypted)' | 'Partial' | 'Awaiting Official Spec';
  officialSpecAvailable: boolean;
  officialSpecNotice?: string;
  originalVaultFileId?: string;
  originalSha256: string;
  importedAt: string;
  importedBy: string;
  summary: {
    challanCount: number;
    deducteeCount: number;
    totalChallanAmount: number;
    totalTdsDeducted: number;
    totalTdsDeposited: number;
    totalInterestAndFee: number;
    missingOrInvalidPanCount: number;
    challanMismatchCount: number;
    outstandingDefaultAmount: number;
  };
  challans: TracesConsolidatedChallanRow[];
  deductees: TracesConsolidatedDeducteeRow[];
  previousCorrections: TracesConsolidatedCorrectionHistoryRow[];
  correctionProposals: TracesConsolidatedCorrectionProposal[];
  defaultsDetected: Array<{
    id: string;
    code: string;
    description: string;
    amount: number;
    reference: string;
  }>;
}

/* ---------- JUSTIFICATION REPORT EXTRACTION & DEFAULT ANALYSIS ---------- */
export type JustificationResolutionStage =
  | 'Pending'
  | 'Marked for Review'
  | 'Assigned to Staff'
  | 'Preparing Correction'
  | 'Challan Verification'
  | 'Interest Recalculated'
  | 'Rectification Working Ready'
  | 'Corrected Statement Uploaded'
  | 'Resolved';

export interface JustificationDefaultLineItem {
  id: string;
  defaultCode: string;
  defaultCategory:
    | 'Short Deduction'
    | 'Short Payment'
    | 'Interest u/s 201(1A)'
    | 'Late Filing Fee u/s 234E'
    | 'Penalty'
    | 'Challan Mismatch'
    | 'PAN Error'
    | 'Section / Date Error'
    | 'Duplicate Entry'
    | 'Other Default';
  defaultDescription: string;
  transactionRef: string;
  deducteePan?: string;
  deducteeName?: string;
  challanCinOrRef?: string;
  sectionCode?: string;
  originalReportedAmount: number | null;
  departmentalCorrectAmount: number | null;
  departmentalDifference: number | null;
  taxInvolved: number;
  departmentalInterest: number | null;
  departmentalFee234e: number | null;
  departmentalPenalty: number | null;
  amountPayableDepartment: number;
  // Separate independent TAXMASTER PRO recalculation
  recalculatedShortDeduction: number | null;
  recalculatedInterest: number | null;
  recalculatedFee234e: number | null;
  recalculationBasis: string;
  periodOfCalculation?: string;
  applicableRate?: number | null;
  suggestedRectification: string;
  resolutionStage: JustificationResolutionStage;
  assignedStaff?: string;
  resolutionNotes?: string;
  evidenceRef?: string;
  verificationNote?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface JustificationReportRecord {
  id: string;
  code: string;
  tan: string;
  deductorName: string;
  fy: string;
  taxYear?: string;
  quarter: QuarterKey;
  formCode: StatutoryTdsFormCode | string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  fileName: string;
  fileFormat: string;
  originalVaultFileId?: string;
  importedAt: string;
  importedBy: string;
  totalDefaults: number;
  totalShortDeduction: number;
  totalShortPayment: number;
  totalInterest: number;
  totalLateFee: number;
  totalPenalty: number;
  challanDefaultsCount: number;
  panDefaultsCount: number;
  otherDefaultsCount: number;
  totalOutstandingAmount: number;
  rectificationStatus: 'Open' | 'In Progress' | 'Correction Filed' | 'Verified & Resolved';
  defaults: JustificationDefaultLineItem[];
  revisionHistory: Array<{
    id: string;
    timestamp: string;
    actor: string;
    action: string;
    note: string;
  }>;
}

/* ---------- MASTER AUTOMATED TAX RECONCILIATION CENTRE ---------- */
export type MasterReconDocSourceType =
  | 'Form 26AS'
  | 'Form 168'
  | 'AIS'
  | 'TIS'
  | 'Form 16'
  | 'Form 16A'
  | 'Form 130'
  | 'Form 131'
  | 'Form 132'
  | 'Form 133'
  | 'Form 138'
  | 'Form 140'
  | 'Form 141'
  | 'Form 142'
  | 'Form 143'
  | 'Form 144'
  | 'Consolidated File'
  | 'Justification Report'
  | 'FVU / TXT'
  | 'Challan 280/281'
  | 'Bank Statement'
  | 'Salary / Books Ledger'
  | 'Tax Computation'
  | 'ITR Acknowledgement';

export type MasterReconLineStatus =
  | 'Matched'
  | 'Partially Matched'
  | 'Unmatched'
  | 'Duplicate'
  | 'Missing Source'
  | 'Timing Difference'
  | 'Amount Difference'
  | 'PAN Difference'
  | 'TAN Difference'
  | 'Section Difference'
  | 'Period Difference'
  | 'Awaiting Verification'
  | 'Resolved'
  | 'Not Applicable';

export interface MasterReconLineItem {
  id: string;
  comparisonDomain:
    | 'Form 26AS Reconciliation'
    | 'Form 168 Reconciliation'
    | 'AIS Reconciliation'
    | 'TIS vs AIS Non-Double-Count'
    | 'Form 16 / 130 Salary Recon'
    | 'Form 16A / 131 Non-Salary Recon'
    | 'Form 132 / 141 Special Recon'
    | 'Form 133 / 143 TCS Recon'
    | 'Consolidated File Recon'
    | 'Justification Default Recon'
    | 'Challan / Bank / Books Recon';
  particulars: string;
  sourceDocType: MasterReconDocSourceType;
  sourceRef: string;
  sourceAmount: number;
  comparedDocType: MasterReconDocSourceType | 'None';
  comparedRef: string;
  comparedAmount: number;
  difference: number;
  status: MasterReconLineStatus;
  matchBasis: string;
  nameSimilarityOnlyWarning?: boolean;
  transitionRuleFlag?: string;
  statutoryPeriod: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  panOrTan: string;
  sectionCode?: string;
  quarter?: string;
  possibleReason: string;
  supportingEvidence: string;
  suggestedAction: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface MasterReconTransferBatch {
  id: string;
  runId: string;
  code: string;
  panOrTan: string;
  fy: string;
  quarter?: string;
  sourceDocType: MasterReconDocSourceType;
  destinationModule:
    | 'TDS – Salary Returns (138 / 24Q)'
    | 'TDS – Non-Salary Returns (140 / 26Q)'
    | 'TDS – NRI Returns (144 / 27Q)'
    | 'TCS Returns (143 / 27EQ)'
    | 'Salary TDS Certificates (Form 130 / 16)'
    | 'Other TDS Certificates (Form 131 / 16A)'
    | 'Special TDS Certificates (Form 132 / 141)'
    | 'TCS Certificates (Form 133 / 27D)'
    | 'TDS Correction & Statement History'
    | 'TDS Defaults & Rectification'
    | 'Income Tax – Tax Credit Reconciliation (26AS)'
    | 'Income Tax – Form 168 / AIS / TIS';
  recordCount: number;
  previewSummary: string;
  status: 'Preview Pending Approval' | 'Approved & Posted' | 'Rejected';
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface MasterTaxReconciliationRun {
  id: string;
  code: string;
  clientName: string;
  pan: string;
  tan: string;
  fy: string;
  taxYear: string;
  ay: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  generatedAt: string;
  generatedBy: string;
  sourcesIncluded: MasterReconDocSourceType[];
  tisAisAntiDoubleCountApplied: boolean;
  marchAprilTransitionFlagsCount: number;
  metrics: {
    totalDocumentsUploaded: number;
    totalDocumentsAnalysed: number;
    totalRecordsExtracted: number;
    totalTransactionsIdentified: number;
    matchedCount: number;
    unmatchedCount: number;
    partiallyMatchedCount: number;
    duplicateCount: number;
    reviewRequiredCount: number;
    totalSourceAmount: number;
    totalReconciledAmount: number;
    totalDifferencesAmount: number;
  };
  lines: MasterReconLineItem[];
}








