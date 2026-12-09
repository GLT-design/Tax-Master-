import { ManagedSuiteId } from '../types';

export type FeatureStatus = 'Active' | 'Consolidated' | 'Deprecated Alias';

export interface FeatureRegistryEntry {
  featureId: string;
  standardisedName: string;
  parentSuite: ManagedSuiteId | 'core';
  parentModule: string;
  functionality: string;
  inputs: string[];
  outputs: string[];
  databaseOrStateRef: string[];
  integrations: string[];
  permissions: string[];
  navigationLocation: string;
  status: FeatureStatus;
  authoritativeComponent: string;
  consolidatedFrom?: string[];
  notes?: string;
}

/**
 * CENTRAL FEATURE REGISTRY
 * Enforces: ONE FUNCTIONAL CAPABILITY = ONE AUTHORITATIVE IMPLEMENTATION.
 * Keeps Income-tax Act, 1961 and Income-tax Act, 2025 explicitly as two statutory engines.
 */
export const CENTRAL_FEATURE_REGISTRY: FeatureRegistryEntry[] = [
  // CORE & GOVERNANCE
  {
    featureId: 'CORE_AUTH_LOCK_SESSION',
    standardisedName: 'Zero-Trust Lock Screen & Session Authentication',
    parentSuite: 'core',
    parentModule: 'Access Governance',
    functionality: 'Authenticates operators via scrypt/JWT sessions, enforces lock screen & RBAC.',
    inputs: ['loginId', 'password', 'sessionToken'],
    outputs: ['sessionCookie', 'authorizedSuites', 'filteredState'],
    databaseOrStateRef: ['appUsers', 'activeAuthSessions', 'authLoginEvents'],
    integrations: ['Express Auth Middleware', 'Governance Audit'],
    permissions: ['public:login', 'authenticated:session'],
    navigationLocation: 'LockScreen / Header',
    status: 'Active',
    authoritativeComponent: 'LockScreen.tsx',
  },
  {
    featureId: 'CORE_USER_DASHBOARD_ALLOCATION',
    standardisedName: 'User-Wise Dashboard & Designation Governance',
    parentSuite: 'utilities',
    parentModule: 'Users & Security',
    functionality: 'Allocates 14 designation profiles, suite permissions, client scopes, and dashboard layouts per user.',
    inputs: ['AppUser', 'DashboardTemplateRecord', 'ClientAllocation'],
    outputs: ['UserDashboardConfig', 'DashboardConfigVersionSnapshot'],
    databaseOrStateRef: ['appUsers', 'dashboardConfigs', 'dashboardTemplates', 'governanceAuditLogs'],
    integrations: ['Express Governance API', 'Server State Isolator'],
    permissions: ['admin:manage_users', 'super_admin:manage_admins'],
    navigationLocation: 'Utilities -> Users & Security',
    status: 'Active',
    authoritativeComponent: 'GovernanceAccessControlPanel.tsx',
  },

  // CLIENT MASTER & DOCUMENT VAULT
  {
    featureId: 'CLIENT_MASTER_UNIFIED',
    standardisedName: 'Client Master & Cross-Suite Entity Sync',
    parentSuite: 'utilities',
    parentModule: 'Client Master',
    functionality: 'Single source of truth for PAN/TAN/GSTIN/CIN/bank/signatory details and merges.',
    inputs: ['ClientMaster', 'Deductor', 'DocumentIntelligenceExtract'],
    outputs: ['ClientMaster', 'ClientSyncLogEntry'],
    databaseOrStateRef: ['clients', 'deductors', 'clientGroups', 'clientChangeApprovals'],
    integrations: ['GST', 'Income Tax', 'TDS', 'Accounting', 'Audit', 'Banking', 'Company Law'],
    permissions: ['client:view', 'client:create', 'client:edit', 'client:approve'],
    navigationLocation: 'Utilities -> Client Master & Merge',
    status: 'Active',
    authoritativeComponent: 'ClientMasterWorkspace.tsx',
  },
  {
    featureId: 'CENTRAL_DOC_REPO',
    standardisedName: 'Centralized Client Document Vault & Missing Checklist',
    parentSuite: 'utilities',
    parentModule: 'Client Vault',
    functionality: '18-subfolder statutory client archive, SHA-256 deduplication, version history, and expiry/missing alerts.',
    inputs: ['Uploaded Files', 'DocumentMetadata', 'MissingChecklistRules'],
    outputs: ['CentralDocumentRecord', 'DocumentAuditEntry', 'BulkZIP'],
    databaseOrStateRef: ['centralDocuments', 'documents', 'documentAuditLogs'],
    integrations: ['/api/files/upload', '/api/vault/*'],
    permissions: ['doc:view', 'doc:upload', 'doc:download', 'doc:delete'],
    navigationLocation: 'Utilities -> Records Storage Vault',
    status: 'Active',
    authoritativeComponent: 'MasterDocumentRepositoryWorkspace.tsx',
  },

  // INCOME TAX SUITE (2 STATUTORY ACT ENGINES + UNIFIED WORKBENCH + DOCUMENT INTELLIGENCE)
  {
    featureId: 'IT_COMPLIANCE_HUB',
    standardisedName: 'Income Tax Compliance Hub & Analytics',
    parentSuite: 'incometax',
    parentModule: 'Dashboard',
    functionality: 'Overview of ITR filings, AIS/26AS recon gaps, Challan 280, and governing act status.',
    inputs: ['itrFilings', 'taxComputations', 'documentIntelligenceRecords', 'itNotices'],
    outputs: ['IT Dashboard KPIs', 'Statutory Due Alerts'],
    databaseOrStateRef: ['itrFilings', 'taxComputations', 'documentIntelligenceRecords'],
    integrations: ['DocumentIntelligenceHub'],
    permissions: ['incometax:view'],
    navigationLocation: 'Income Tax -> IT Compliance Hub',
    status: 'Active',
    authoritativeComponent: 'IncomeTaxWorkspace.tsx#dashboard',
  },
  {
    featureId: 'IT_COMP_WORKBOOK',
    standardisedName: 'Master Computation & Detailed Working Paper',
    parentSuite: 'incometax',
    parentModule: 'Tax Computation',
    functionality: '15-entity tax computation engine (Page 1, Page 2, Detailed 5-Head Working Paper, Regime Compare).',
    inputs: ['MasterWorkbookInput', 'Approved DocumentIntelligenceRecord'],
    outputs: ['TaxComputationRecord', 'WorkingPaperPDF', 'ComputationXLSX'],
    databaseOrStateRef: ['taxComputations'],
    integrations: ['DualActItrEngine', 'DocumentIntelligenceHub'],
    permissions: ['incometax:view', 'incometax:edit'],
    navigationLocation: 'Income Tax -> Computation & Register -> Master Working & Workflow',
    status: 'Consolidated',
    authoritativeComponent: 'TaxComputationWorkbookView.tsx',
    consolidatedFrom: ['master_workbook', 'detailed_working_paper', 'adv_tax_firm'],
    notes: 'Master Computation Workbook (15 Entities, 6 sub-views, 5 exports) & Firm Advance Tax reside cleanly inside Computation & Register; legacy routes redirect cleanly without duplicate top tabs.',
  },
  {
    featureId: 'IT_FORMWISE_ITR_HUB',
    standardisedName: 'Form-Wise Official ITR Workbench (ITR-1 to ITR-7 & ITR-U)',
    parentSuite: 'incometax',
    parentModule: 'ITR Preparation',
    functionality: 'Full schedule-by-schedule ITR-1..7 & ITR-U preparation, CBDT validation rules, JSON export & DOCX/PDF dossier.',
    inputs: ['CanonicalItrReturnRecord', 'UploadedOfficialSchemaPack'],
    outputs: ['CanonicalItrReturnRecord', 'CBDT JSON', 'Word Dossier', 'PDF Dossier'],
    databaseOrStateRef: ['canonicalItrReturns', 'itrGapRegister', 'uploadedOfficialSchemas'],
    integrations: ['ItrReconcilePanel', 'CBDT Rules Engine'],
    permissions: ['incometax:view', 'incometax:edit', 'incometax:export'],
    navigationLocation: 'Income Tax -> IT Compliance Hub -> ITR Forms Coverage (Open Studio)',
    status: 'Consolidated',
    authoritativeComponent: 'ItrFormWiseHub.tsx',
    consolidatedFrom: ['formwise_itr', 'itr_1961', 'itr_2025', 'itr_forms'],
    notes: 'Launched interactively from each concise ITR Forms Coverage card Open button for ITR-1..7 & ITR-U across both 1961 and 2025 Act contexts.',
  },
  {
    featureId: 'ITR_ACT_1961_ENGINE',
    standardisedName: 'ITR-1..7 & U Statutory Engine — Income-tax Act, 1961',
    parentSuite: 'incometax',
    parentModule: 'Statutory Act Engines',
    functionality: 'Dedicated statutory engine for AY <= 2026-27 (FY <= 2025-26) under Income-tax Act, 1961 sections & slabs.',
    inputs: ['ItrFormWorkbenchState (1961)', 'ClientMaster'],
    outputs: ['ItrFilingRecord (1961)', 'VersionSnapshots'],
    databaseOrStateRef: ['itrWorkbenches', 'itrFilings', 'itrReturnVersions'],
    integrations: ['DualActItrEngine'],
    permissions: ['incometax:view', 'incometax:edit'],
    navigationLocation: 'Income Tax -> IT Compliance Hub -> ITR Forms Studio / 1961 vs 2025 Engine',
    status: 'Consolidated',
    authoritativeComponent: 'ItrFormWiseHub.tsx#act_1961',
    consolidatedFrom: ['itr_1961'],
    notes: 'Unified into the interactive ITR Forms Studio with 1961 vs 2025 Act Dual Resolver.',
  },
  {
    featureId: 'ITR_ACT_2025_ENGINE',
    standardisedName: 'ITR-1..7 & U Statutory Engine — Income-tax Act, 2025',
    parentSuite: 'incometax',
    parentModule: 'Statutory Act Engines',
    functionality: 'Dedicated statutory engine for Tax Year 2026-27+ under Income-tax Act, 2025 clauses & Tax Year framework.',
    inputs: ['ItrFormWorkbenchState (2025)', 'ClientMaster'],
    outputs: ['ItrFilingRecord (2025)', 'VersionSnapshots'],
    databaseOrStateRef: ['itrWorkbenches', 'itrFilings', 'itrReturnVersions'],
    integrations: ['DualActItrEngine'],
    permissions: ['incometax:view', 'incometax:edit'],
    navigationLocation: 'Income Tax -> IT Compliance Hub -> ITR Forms Studio / 1961 vs 2025 Engine',
    status: 'Consolidated',
    authoritativeComponent: 'ItrFormWiseHub.tsx#act_2025',
    consolidatedFrom: ['itr_2025', 'itr_forms'],
    notes: 'Unified into the interactive ITR Forms Studio with Dual-Act transition resolver.',
  },
  {
    featureId: 'IT_1961_VS_2025_CROSSWALK',
    standardisedName: '1961 vs 2025 Transition Resolver & Provision Map',
    parentSuite: 'incometax',
    parentModule: 'Statutory Crosswalk',
    functionality: 'Resolves governing Act by Tax Year/proceeding date and maps 1961 sections to 2025 clauses.',
    inputs: ['Assessment/Tax Year', 'ProceedingNature', 'TransactionDate'],
    outputs: ['ActDetermination', 'ActOverrideAuditEntry'],
    databaseOrStateRef: ['itrActOverrides', 'actOverrideAudit'],
    integrations: ['Itr1961SuiteModule', 'Itr2025SuiteModule'],
    permissions: ['incometax:view'],
    navigationLocation: 'Income Tax -> 1961 vs 2025 Engine & Map',
    status: 'Active',
    authoritativeComponent: 'IncomeTaxWorkspace.tsx#statutory_engine',
  },
  {
    featureId: 'DOC_INTEL_MULTI_UPLOAD',
    standardisedName: 'Unified Pre-filled Data, AIS/TIS, 26AS & Document Intelligence Hub',
    parentSuite: 'incometax',
    parentModule: 'Pre-filled / Docs / 26AS',
    functionality: 'True independent multi-file batch processing (JSON/PDF/XLSX/CSV/XML/ZIP/Images), PAN & AY isolation, OCR fallback, AIS/TIS/26AS/ITR reconciliation, human review, manual correction audit & error logs.',
    inputs: ['Multi-File Upload Batch (1..N files)', 'SelectedClientScope'],
    outputs: ['DocumentIntelligenceRecord[]', 'DocumentBatchRecord', 'DocumentReconciliationItem[]', 'DocumentProcessingErrorEntry[]'],
    databaseOrStateRef: ['documentIntelligenceRecords', 'documentBatches', 'documentErrorLogs', 'documentReconciliations', 'itImports'],
    integrations: ['/api/import/extract-document', 'ClientMaster', 'TaxComputation', 'ITR Return', 'CentralDocRepo'],
    permissions: ['incometax:view', 'incometax:edit', 'doc:upload'],
    navigationLocation: 'Income Tax -> Pre-filled / Docs / 26AS',
    status: 'Consolidated',
    authoritativeComponent: 'DocumentIntelligenceHub.tsx',
    consolidatedFrom: [
      'IncomeTaxWorkspace Box 1 (Multi-File JSON Validator)',
      'IncomeTaxWorkspace Box 2 (Single-File Utility Importer)',
      'Legacy Uploaded Pre-filled Table',
    ],
    notes: 'Replaces disconnected Box 1 + Box 2 uploaders with one authoritative per-file document intelligence pipeline.',
  },
  {
    featureId: 'IT_TRACKER_COMPARE_LOSSES_NOTICES',
    standardisedName: 'ITR Filing Register, Regime Comparison, Losses/Challan 280 & IT Notices',
    parentSuite: 'incometax',
    parentModule: 'Filing Tracker & Notices',
    functionality: 'Tracks ITR statuses, side-by-side Old/New/Client comparison, brought-forward losses, Challan 280 & IT notices.',
    inputs: ['ItrFilingRecord', 'LossCarryForwardRecord', 'TaxChallan280Record', 'ItNoticeRecord'],
    outputs: ['Filing Status Register', 'Notice AI Reply Drafts'],
    databaseOrStateRef: ['itrFilings', 'lossCarryForwards', 'itChallans280', 'itNotices'],
    integrations: ['StatutoryNoticeAiReplyPanel'],
    permissions: ['incometax:view', 'incometax:edit'],
    navigationLocation: 'Income Tax -> ITR Tracker / Comparison / Losses / Notices',
    status: 'Active',
    authoritativeComponent: 'IncomeTaxTab.tsx',
  },

  // GST SUITE
  {
    featureId: 'GST_COMPLIANCE_HUB',
    standardisedName: 'GST 15-Module Hub, Returns (GSTR-1..11), 2B Recon & Challans',
    parentSuite: 'gst',
    parentModule: 'GST Suite',
    functionality: 'Manages GST returns, electronic ledgers, GSTR-2B reconciliation, GSTIN masters, GSTN JSON import/export & notices.',
    inputs: ['GSTN JSON', 'GstRegisterInvoice', 'GstChallanRecord'],
    outputs: ['GstReturnRecord', 'Gst2bReconItem', 'GSTN JSON'],
    databaseOrStateRef: ['gstReturns', 'gstRecon', 'gstRegisters', 'gstLedgers', 'gstNotices', 'gstImports'],
    integrations: ['ClientMaster', 'Accounting'],
    permissions: ['gst:view', 'gst:edit', 'gst:export'],
    navigationLocation: 'GST Suite -> Returns Hub / 2B Recon / JSON',
    status: 'Active',
    authoritativeComponent: 'GstSuiteWorkspace.tsx',
  },

  // TDS / TCS SUITE
  {
    featureId: 'TDS_COMPLIANCE_HUB',
    standardisedName: 'TDS/TCS Quarterly Filings (24Q/26Q/27Q/27EQ), FVU & Certificates',
    parentSuite: 'tds',
    parentModule: 'TDS Suite',
    functionality: 'Manages deductors, quarterly filings, FVU/TXT audit, 26AS recon, Form 16/16A/27D generation & 1961/2025 sections.',
    inputs: ['NSDL FVU/TXT', 'FilingRecord', 'Deductor'],
    outputs: ['FvuProcessingRecord', 'TdsCertificateRecord', 'TDS Reports'],
    databaseOrStateRef: ['deductors', 'records', 'tdsCertificates', 'fvuRecords', 'reconItems'],
    integrations: ['Form26AS Parser', 'Payroll 24Q'],
    permissions: ['tds:view', 'tds:edit', 'tds:export'],
    navigationLocation: 'TDS/TCS Suite',
    status: 'Active',
    authoritativeComponent: 'TdsSuiteWorkspace.tsx',
  },

  // ACCOUNTING & BANKING SUITES
  {
    featureId: 'ACCOUNTING_BOOKS_SCHED3',
    standardisedName: 'Double-Entry Accounting, Tally/Zoho/SAP ERP Sync & Schedule III FS',
    parentSuite: 'accounting',
    parentModule: 'Accounting Suite',
    functionality: 'COA, balanced vouchers, Schedule III financial statements, 18-check scrutiny, fixed assets & ERP XML/JSON import.',
    inputs: ['Tally XML', 'Zoho/SAP JSON', 'Trial Balance XLSX/CSV', 'AccountingVoucher'],
    outputs: ['Financial Statements', 'Schedule III Notes', 'StagedAccountingImport'],
    databaseOrStateRef: ['accountGroups', 'ledgerAccounts', 'accountingVouchers', 'accountingWorkbench', 'fixedAssets'],
    integrations: ['UniversalDataImporterModal', 'GST', 'ITR Books Sync'],
    permissions: ['accounting:view', 'accounting:edit'],
    navigationLocation: 'Accounting Suite',
    status: 'Active',
    authoritativeComponent: 'AccountingSuiteWorkspace.tsx',
  },
  {
    featureId: 'BANKING_BRS_AA',
    standardisedName: 'Banking Statements, Smart BRS & RBI Account Aggregator',
    parentSuite: 'banking',
    parentModule: 'Banking Suite',
    functionality: 'Multi-bank statement parsing, bank reconciliation statements (BRS), AA consent & tax challan matching.',
    inputs: ['Bank CSV/XLSX/PDF', 'AccountAggregatorConsentRecord'],
    outputs: ['BankStatementLine', 'BRS Reports', 'Tax Recon'],
    databaseOrStateRef: ['bankAccounts', 'bankStatementLines', 'bankImportBatches', 'aaConsents'],
    integrations: ['Accounting Suite', 'DocumentIntelligenceHub'],
    permissions: ['banking:view', 'banking:edit'],
    navigationLocation: 'Banking Suite',
    status: 'Active',
    authoritativeComponent: 'BankingSuiteWorkspace.tsx',
  },

  // AUDIT, COMPANY TAX, PAYROLL, PROFORMAS, MIS, GLOBAL TAX, UPDATES
  {
    featureId: 'AUDIT_3CD_UDIN',
    standardisedName: 'Tax Audit (Form 3CD), 44AB 5% Cash Test, Workpapers & UDIN',
    parentSuite: 'audit',
    parentModule: 'Audit Suite',
    functionality: 'SA 315/320 risk planning, 23 audit engagement areas, Form 3CD clauses, MSME 43B(h) & UDIN register.',
    inputs: ['AuditEngagementPaper', 'AuditClauseItem', 'Msme43bhItem'],
    outputs: ['Form 3CD Workpapers', 'UDIN Register', 'Tax Audit Reports'],
    databaseOrStateRef: ['auditWorkpapers', 'auditClauses', 'msmeEntries', 'udinRegister'],
    integrations: ['Accounting Suite', 'Income Tax Suite'],
    permissions: ['audit:view', 'audit:edit'],
    navigationLocation: 'Audit Suite',
    status: 'Active',
    authoritativeComponent: 'AuditSuiteWorkspace.tsx',
  },
  {
    featureId: 'COMPANY_TAX_ROC',
    standardisedName: 'Corporate Tax (MAT 115JB / 115BAA), MCA/ROC Filings & Board Registers',
    parentSuite: 'company_tax',
    parentModule: 'Company & ROC Suite',
    functionality: 'Corporate tax computation, disallowances (43B/40a/14A), AOC-4/MGT-7 ROC tracker & statutory registers.',
    inputs: ['CompanyTaxComputationRecord', 'RocFilingRecord', 'BoardResolutionRecord'],
    outputs: ['MAT Computation', 'ROC Filing Status'],
    databaseOrStateRef: ['companyTaxRecords', 'corporateDisallowances', 'rocFilings', 'boardResolutions'],
    integrations: ['ITR-6 Workbench', 'Accounting Suite'],
    permissions: ['company_tax:view', 'company_tax:edit'],
    navigationLocation: 'Company & ROC Suite',
    status: 'Active',
    authoritativeComponent: 'CompanyTaxSuiteWorkspace.tsx',
  },
  {
    featureId: 'PAYROLL_STATUTORY_HR',
    standardisedName: 'Unified Payroll, Attendance, Leave, EPF/ESI/PT & Form 24Q',
    parentSuite: 'payroll',
    parentModule: 'Payroll Suite',
    functionality: 'Single unified employee lifecycle, biometric/login attendance, payroll computation, bank NEFT & 24Q sync.',
    inputs: ['PayrollEmployeeRecord', 'Biometric CSV', 'LeaveRequest'],
    outputs: ['PayrollMonthlyRun', 'PayrollStatutoryChallan', 'NEFT Batch'],
    databaseOrStateRef: ['payrollEmployees', 'payrollAttendanceRecords', 'payrollRuns', 'payrollStatutoryChallans'],
    integrations: ['TDS 24Q', 'Governance Auth'],
    permissions: ['payroll:view', 'payroll:salary', 'payroll:statutory'],
    navigationLocation: 'Payroll Suite',
    status: 'Active',
    authoritativeComponent: 'PayrollSuiteWorkspace.tsx',
  },
  {
    featureId: 'GLOBAL_TAX_NRI_DTAA',
    standardisedName: 'NRI Residential Status, DTAA Matrix, Form 67 FTC & Transfer Pricing',
    parentSuite: 'global_tax',
    parentModule: 'Global Tax Suite',
    functionality: 'Sec 6 residency tests, Schedule FA/FSI, DTAA treaty relief, Form 67 FTC & 3CEB transfer pricing.',
    inputs: ['ResidentialStatusAssessment', 'ForeignIncomeEntry', 'FtcComputationRecord'],
    outputs: ['Residency Report', 'FTC Credit', 'DTAA Matrix'],
    databaseOrStateRef: ['residentialAssessments', 'globalForeignIncomes', 'ftcComputations', 'tpTransactions'],
    integrations: ['Income Tax ITR-2/3'],
    permissions: ['global_tax:view', 'global_tax:edit'],
    navigationLocation: 'Global Tax Suite',
    status: 'Active',
    authoritativeComponent: 'GlobalTaxSuiteWorkspace.tsx',
  },
  {
    featureId: 'PROFORMAS_MIS_UPDATES',
    standardisedName: 'Proforma Library (A–M), MIS Executive Intelligence & Statutory Update Center',
    parentSuite: 'mis',
    parentModule: 'MIS / Proformas / Updates',
    functionality: 'Practice-wide statutory KPI ratios, A–M proforma templates & CBDT/CBIC rule versioning.',
    inputs: ['AppState', 'ProformaEntryRecord', 'StatutoryRuleVersion'],
    outputs: ['Practice Compliance Matrix', 'Generated Proformas', 'Statutory Rule Packs'],
    databaseOrStateRef: ['proformaRecords', 'statutoryRuleVersions', 'updateHistory'],
    integrations: ['All Suites'],
    permissions: ['mis:view', 'proformas:view', 'updates:view'],
    navigationLocation: 'MIS / Proformas / Updates Suites',
    status: 'Active',
    authoritativeComponent: 'MisSuiteWorkspace.tsx',
  },
  {
    featureId: 'AI_WORKFORCE_EMAIL_OFFICE',
    standardisedName: 'CA360 AI Workforce, Unified Gmail/M365 Inbox & Workspace Sync',
    parentSuite: 'core',
    parentModule: 'CA360 AI Office',
    functionality: 'Client-scoped Gmail & Outlook/M365 sync, safe AI drafting/attachment triage & Google Workspace exports.',
    inputs: ['OAuth Tokens', 'Email Messages', 'AI Workforce Requests'],
    outputs: ['UnifiedEmailMessage', 'Generated Drafts', 'Audit Logs'],
    databaseOrStateRef: ['EmailOfficeStore (Server)', 'AiWorkforceStore (Server)'],
    integrations: ['Gmail API', 'Microsoft Graph', 'Google Sheets/Drive/Meet/Calendar/Slides'],
    permissions: ['ai:use', 'email:read', 'email:send_approved'],
    navigationLocation: 'Welcome Sidebar -> CA360 AI Workforce',
    status: 'Active',
    authoritativeComponent: 'AiWorkforceCommandCenter.tsx',
  },
];

export interface FeatureRegistryAuditSummary {
  totalFeatures: number;
  activeCount: number;
  consolidatedCount: number;
  duplicateFeatureIds: string[];
  duplicateAuthoritativeComponents: string[];
  isValid: boolean;
}

export function validateCentralFeatureRegistry(): FeatureRegistryAuditSummary {
  const idCounts = new Map<string, number>();
  const compCounts = new Map<string, number>();
  for (const f of CENTRAL_FEATURE_REGISTRY) {
    idCounts.set(f.featureId, (idCounts.get(f.featureId) || 0) + 1);
    compCounts.set(f.authoritativeComponent, (compCounts.get(f.authoritativeComponent) || 0) + 1);
  }
  const duplicateFeatureIds = [...idCounts.entries()].filter(([, c]) => c > 1).map(([k]) => k);
  const duplicateAuthoritativeComponents = [...compCounts.entries()].filter(([, c]) => c > 1).map(([k]) => k);

  return {
    totalFeatures: CENTRAL_FEATURE_REGISTRY.length,
    activeCount: CENTRAL_FEATURE_REGISTRY.filter((f) => f.status === 'Active').length,
    consolidatedCount: CENTRAL_FEATURE_REGISTRY.filter((f) => f.status === 'Consolidated').length,
    duplicateFeatureIds,
    duplicateAuthoritativeComponents,
    isValid: duplicateFeatureIds.length === 0 && duplicateAuthoritativeComponents.length === 0,
  };
}
