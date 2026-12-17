import * as XLSX from 'xlsx';
import {
  AppState,
  AppUser,
  AppUserRole,
  CentralDocumentRecord,
  CentralRepoSubfolderCode,
  ClientConstitutionCategory,
  ClientMaster,
  ClientSyncLogEntry,
  ComplianceDocument,
  DocumentAuditEntry,
  ManagedSuiteId,
  SuiteDocumentAccessLevel,
  SuiteDocumentShareGrant,
} from '../types';
import { SUITE_REGISTRY } from '../config/suiteRegistry';
import {
  deriveClientId,
  extractStateCodeFromGstin,
  inferCategory,
  syncClientsAndDeductors,
} from './masterSync';
import { nextCode, okGstin, okPan, okTan, uid } from './tds';
import { decodeUploadedTextBuffer } from './xmlFinancialEngine';

export interface CentralRepoCategoryMeta {
  id: ClientConstitutionCategory;
  folderName: string;
  shortLabel: string;
  description: string;
}

export const CENTRAL_REPO_CATEGORY_FOLDERS: CentralRepoCategoryMeta[] = [
  {
    id: 'INDIVIDUAL',
    folderName: 'Individuals',
    shortLabel: 'Individuals',
    description: 'Resident, NRI, RNOR & Foreign Individual taxpayers',
  },
  {
    id: 'HUF',
    folderName: 'HUF',
    shortLabel: 'HUF',
    description: 'Hindu Undivided Family Karta & member records',
  },
  {
    id: 'PROPRIETORSHIP',
    folderName: 'Proprietorship',
    shortLabel: 'Proprietorship',
    description: 'Sole Proprietorship business & personal compliance folders',
  },
  {
    id: 'PARTNERSHIP',
    folderName: 'Partnership Firms',
    shortLabel: 'Partnership',
    description: 'Registered & unregistered partnership firms',
  },
  {
    id: 'LLP',
    folderName: 'LLP',
    shortLabel: 'LLP',
    description: 'Limited Liability Partnerships & Form 8 / 11 filings',
  },
  {
    id: 'COMPANY',
    folderName: 'Companies',
    shortLabel: 'Companies',
    description: 'Private, Public, OPC, Sec 8, Holding, Subsidiary & Foreign Cos',
  },
  {
    id: 'TRUST_INSTITUTION',
    folderName: 'Trusts & Institutions',
    shortLabel: 'Trusts & Inst.',
    description: 'Charitable/Religious/Private/Public Trusts, Societies, AOP & BOI',
  },
  {
    id: 'HNI',
    folderName: 'HNI Clients',
    shortLabel: 'HNI Clients',
    description: 'HNI Individuals, Families, Family Offices & Wealth Clients',
  },
];

export interface CentralRepoSubfolderMeta {
  code: CentralRepoSubfolderCode;
  name: string;
  fullLabel: string;
  hasFySubfolders: boolean;
  defaultSuite: CentralDocumentRecord['suiteName'];
  retentionYears: number;
}

export const CENTRAL_REPO_SUBFOLDERS: CentralRepoSubfolderMeta[] = [
  { code: '01', name: 'Client Master Documents (KYC & Constitution)', fullLabel: '01. Client Master Documents (KYC & Constitution)', hasFySubfolders: false, defaultSuite: 'Client Master', retentionYears: 10 },
  { code: '02', name: 'PAN & Aadhaar / TAN / GSTIN Registrations', fullLabel: '02. PAN & Aadhaar / TAN / GSTIN Registrations', hasFySubfolders: false, defaultSuite: 'Client Master', retentionYears: 10 },
  { code: '03', name: 'Government Portal Credentials & Authorizations', fullLabel: '03. Government Portal Credentials & Authorizations', hasFySubfolders: false, defaultSuite: 'Client Master', retentionYears: 8 },
  { code: '04', name: 'ROC & MCA Compliance', fullLabel: '04. ROC & MCA Compliance', hasFySubfolders: true, defaultSuite: 'Company Tax / ROC', retentionYears: 10 },
  { code: '05', name: 'GST Registration & Returns', fullLabel: '05. GST Registration & Returns', hasFySubfolders: true, defaultSuite: 'GST', retentionYears: 8 },
  { code: '06', name: 'Income Tax Returns', fullLabel: '06. Income Tax Returns', hasFySubfolders: true, defaultSuite: 'Income Tax', retentionYears: 8 },
  { code: '07', name: 'TDS & TCS', fullLabel: '07. TDS & TCS', hasFySubfolders: true, defaultSuite: 'TDS/TCS', retentionYears: 8 },
  { code: '08', name: 'Audit & Assurance Working Papers', fullLabel: '08. Audit & Assurance Working Papers', hasFySubfolders: true, defaultSuite: 'Audit', retentionYears: 8 },
  { code: '09', name: 'Audit & Financial Statements (TB, P&L & Balance Sheet)', fullLabel: '09. Audit & Financial Statements (TB, P&L & Balance Sheet)', hasFySubfolders: true, defaultSuite: 'Accounting', retentionYears: 8 },
  { code: '10', name: 'Bank Statements', fullLabel: '10. Bank Statements', hasFySubfolders: true, defaultSuite: 'Banking', retentionYears: 8 },
  { code: '11', name: 'Agreements & Legal Documents', fullLabel: '11. Agreements & Legal Documents', hasFySubfolders: false, defaultSuite: 'Legal & Litigation', retentionYears: 15 },
  { code: '12', name: 'Financial Projections, Valuation & CMA', fullLabel: '12. Financial Projections, Valuation & CMA', hasFySubfolders: false, defaultSuite: 'Accounting', retentionYears: 8 },
  { code: '13', name: 'Notices & Correspondence (Litigation)', fullLabel: '13. Notices & Correspondence (Litigation)', hasFySubfolders: true, defaultSuite: 'Legal & Litigation', retentionYears: 10 },
  { code: '14', name: 'Payroll & Employee Records', fullLabel: '14. Payroll & Employee Records', hasFySubfolders: true, defaultSuite: 'Payroll', retentionYears: 8 },
  { code: '15', name: 'Notices & Correspondence (Approvals)', fullLabel: '15. Notices & Correspondence (Approvals)', hasFySubfolders: false, defaultSuite: 'Common', retentionYears: 8 },
  { code: '16', name: 'Invoices & Bills (Fee & Engagement)', fullLabel: '16. Invoices & Bills (Fee & Engagement)', hasFySubfolders: true, defaultSuite: 'Billing', retentionYears: 8 },
  { code: '17', name: 'Other Supporting Documents', fullLabel: '17. Other Supporting Documents', hasFySubfolders: false, defaultSuite: 'Common', retentionYears: 8 },
  { code: '18', name: 'Archived Documents', fullLabel: '18. Archived Documents', hasFySubfolders: false, defaultSuite: 'Common', retentionYears: 10 },
];

export function getSubfolderMeta(code: CentralRepoSubfolderCode): CentralRepoSubfolderMeta {
  return CENTRAL_REPO_SUBFOLDERS.find((s) => s.code === code) || CENTRAL_REPO_SUBFOLDERS[16];
}

export function inferClientCategoryFolder(client?: Partial<ClientMaster>): ClientConstitutionCategory {
  if (client?.constitutionCategory) return client.constitutionCategory;
  if (client?.isHni) return 'HNI';
  const con = String(client?.constitution || '').toLowerCase();
  if (con.includes('llp') || con.includes('limited liability')) return 'LLP';
  if (con.includes('partner')) return 'PARTNERSHIP';
  if (con.includes('huf') || con.includes('undivided')) return 'HUF';
  if (con.includes('proprietor')) return 'PROPRIETORSHIP';
  if (con.includes('trust') || con.includes('society') || con.includes('aop') || con.includes('boi') || con.includes('institution')) {
    return 'TRUST_INSTITUTION';
  }
  if (con.includes('company') || con.includes('pvt') || con.includes('public') || con.includes('opc') || con.includes('sec 8')) {
    return 'COMPANY';
  }
  if (client?.category === 'Corporate') return 'COMPANY';
  if (client?.category === 'Firm / LLP') return 'PARTNERSHIP';
  if (client?.category === 'Trust / AOP') return 'TRUST_INSTITUTION';
  return 'INDIVIDUAL';
}

export function computeAyFromFy(fy: string): string {
  const m = String(fy || '').match(/^(\d{4})-(\d{2,4})$/);
  if (!m) return 'Permanent';
  const y = parseInt(m[1], 10);
  const nextY = y + 1;
  const endTwo = String((nextY + 1) % 100).padStart(2, '0');
  return `${nextY}-${endTwo}`;
}

export function mapSuiteAndDocToSubfolder(
  suite?: string,
  docCategory?: string,
  title?: string
): {
  subfolderCode: CentralRepoSubfolderCode;
  subfolderName: string;
  suiteName: CentralDocumentRecord['suiteName'];
  hasFySubfolders: boolean;
} {
  const s = String(suite || '').toLowerCase();
  const cat = String(docCategory || '').toLowerCase();
  const t = String(title || '').toLowerCase();
  const combined = `${cat} ${t}`;

  let code: CentralRepoSubfolderCode = '17';
  let suiteName: CentralDocumentRecord['suiteName'] = 'Common';

  if (cat.includes('archiv')) {
    code = '18';
    suiteName = 'Common';
  } else if (combined.includes('pan card') || combined.includes('pan & aadhaar') || combined.includes('aadhaar') || combined.includes('tan letter') || combined.includes('gst reg') || combined.includes('gstin reg') || combined.includes('gstin cert') || combined.includes('reg-06')) {
    code = '02';
    suiteName = 'Client Master';
  } else if (combined.includes('kyc') || combined.includes('passport') || combined.includes('incorporation cert')) {
    code = '01';
    suiteName = 'Client Master';
  } else if (combined.includes('portal') || combined.includes('authorization letter') || combined.includes('credential')) {
    code = '03';
    suiteName = 'Client Master';
  } else if (combined.includes('notice') || combined.includes('appeal') || combined.includes('litigation') || combined.includes('demand') || combined.includes('143(') || combined.includes('drc-')) {
    code = '13';
    suiteName = 'Legal & Litigation';
  } else if (s.includes('audit') || combined.includes('3cd') || combined.includes('3ca') || combined.includes('3cb') || combined.includes('10b') || combined.includes('udin')) {
    code = '08';
    suiteName = 'Audit';
  } else if (s.includes('bank') || combined.includes('bank statement') || combined.includes('brs') || combined.includes('cancelled cheque')) {
    code = '10';
    suiteName = 'Banking';
  } else if (combined.includes('24q') || combined.includes('26q') || combined.includes('27q') || combined.includes('27eq') || combined.includes('form 16') || combined.includes('form16') || combined.includes('form130') || combined.includes('form131') || combined.includes('form132') || combined.includes('form133') || combined.includes('fvu') || combined.includes('csi')) {
    code = '07';
    suiteName = 'TDS/TCS';
  } else if (s.includes('payroll') || combined.includes('epf') || combined.includes('esic') || combined.includes('payslip') || combined.includes('salaryslip')) {
    code = '14';
    suiteName = 'Payroll';
  } else if (s.includes('gst') || combined.includes('gstr') || combined.includes('2b') || combined.includes('cmp-08')) {
    code = '05';
    suiteName = 'GST';
  } else if (s.includes('income tax') || s === 'itr' || combined.includes('itr') || combined.includes('ais') || combined.includes('tis') || combined.includes('26as') || combined.includes('168') || combined.includes('computation') || combined.includes('challan 280')) {
    code = '06';
    suiteName = 'Income Tax';
  } else if (s.includes('tds')) {
    code = '07';
    suiteName = 'TDS/TCS';
  } else if (s.includes('company') || combined.includes('roc') || combined.includes('mca') || combined.includes('aoc-4') || combined.includes('mgt-7')) {
    code = '04';
    suiteName = 'Company Tax / ROC';
  } else if (combined.includes('cma') || combined.includes('projection') || combined.includes('valuation')) {
    code = '12';
    suiteName = 'Accounting';
  } else if (s.includes('accounting') || combined.includes('trial balance') || combined.includes('balance sheet') || combined.includes('p&l') || combined.includes('tally')) {
    code = '09';
    suiteName = 'Accounting';
  } else if (combined.includes('deed') || combined.includes('agreement') || combined.includes('resolution') || combined.includes('poa')) {
    code = '11';
    suiteName = 'Legal & Litigation';
  } else if (combined.includes('fee') || combined.includes('invoice') || combined.includes('engagement')) {
    code = '16';
    suiteName = 'Billing';
  } else if (combined.includes('approval') || combined.includes('correspondence') || combined.includes('email')) {
    code = '15';
    suiteName = 'Common';
  }

  const meta = getSubfolderMeta(code);
  return {
    subfolderCode: code,
    subfolderName: meta.fullLabel,
    suiteName,
    hasFySubfolders: meta.hasFySubfolders,
  };
}

export async function computeFileSha256(input: Uint8Array | string): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    try {
      const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', bytes as BufferSource);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall through to deterministic 64-char hex fallback
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ bytes[i], 0x85ebca6b);
  }
  const partA = (h1 >>> 0).toString(16).padStart(8, '0');
  const partB = (h2 >>> 0).toString(16).padStart(8, '0');
  const lenHex = bytes.length.toString(16).padStart(8, '0');
  return `${partA}${partB}${lenHex}`.repeat(3).slice(0, 64);
}

export function computeSyncFallbackHash(parts: string[]): string {
  const joined = parts.join('|');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < joined.length; i++) {
    const ch = joined.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  const a = (h1 >>> 0).toString(16).padStart(8, '0');
  const b = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${a}${b}`.repeat(4).slice(0, 64);
}

export function findDuplicateRepoDocByHash(
  centralDocs: CentralDocumentRecord[],
  clientCode: string,
  sha256Hash: string,
  excludeDocId?: string
): CentralDocumentRecord | undefined {
  if (!sha256Hash) return undefined;
  return (centralDocs || []).find(
    (d) =>
      d.id !== excludeDocId &&
      !d.isArchived &&
      d.clientCode === clientCode &&
      d.sha256Hash === sha256Hash
  );
}

export function appendDocAudit(
  logs: DocumentAuditEntry[] | undefined,
  entry: Omit<DocumentAuditEntry, 'id' | 'timestamp'>
): DocumentAuditEntry[] {
  const next: DocumentAuditEntry = {
    id: `daud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  return [next, ...(logs || [])].slice(0, 500);
}

export function legacyComplianceDocToCentral(
  doc: ComplianceDocument,
  client?: ClientMaster
): CentralDocumentRecord {
  const mapping = mapSuiteAndDocToSubfolder(doc.suite, doc.category, `${doc.form || ''} ${doc.title || ''}`);
  const fy = mapping.hasFySubfolders ? doc.fy || '2026-27' : 'Permanent';
  const fileName = doc.fileName || `${doc.title || doc.category || 'document'}.pdf`;
  const clientCode = doc.code || client?.code || 'GENERAL';
  const clientId = client?.clientId || `CL-${clientCode}`;
  const sha256Hash =
    doc.sha256Hash ||
    computeSyncFallbackHash([clientCode, mapping.subfolderCode, fy, fileName, doc.refNo || '', doc.id]);

  const extDoc = doc as ComplianceDocument & { preparedBy?: string; reviewedBy?: string };
  const resolvedOriginSuite: ManagedSuiteId | undefined =
    doc.suite === 'GST'
      ? 'gst'
      : doc.suite === 'Income Tax'
      ? 'incometax'
      : doc.suite === 'TDS/TCS'
      ? 'tds'
      : doc.suite === 'Accounting'
      ? 'accounting'
      : doc.suite === 'Banking'
      ? 'banking'
      : 'utilities';
  const nowIso = new Date().toISOString();

  return {
    id: `cdoc-${doc.id}`,
    clientId,
    clientCode,
    clientName: client?.name || clientCode,
    categoryFolder: inferClientCategoryFolder(client),
    subfolderCode: doc.archived ? '18' : mapping.subfolderCode,
    subfolderName: doc.archived ? getSubfolderMeta('18').fullLabel : mapping.subfolderName,
    suiteName: mapping.suiteName,
    fy,
    ay: fy === 'Permanent' ? 'Permanent' : computeAyFromFy(fy),
    docCategory: doc.category || 'Statutory',
    docType: doc.detectedIdentifiers?.docType || doc.form || doc.category || 'Compliance Artifact',
    title: doc.title || fileName,
    fileName,
    mimeType:
      doc.mimeType ||
      (fileName.endsWith('.json')
        ? 'application/json'
        : fileName.endsWith('.xml')
        ? 'application/xml'
        : fileName.endsWith('.xlsx') || fileName.endsWith('.csv')
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/pdf'),
    fileSizeBytes: doc.fileSizeBytes ?? Math.max(1024, (doc.remarks || doc.title || '').length * 64),
    sha256Hash,
    versionNumber: doc.version || 1,
    versionHistory: [
      {
        versionNumber: doc.version || 1,
        fileName,
        sha256Hash,
        uploadedAt: doc.docDate ? `${doc.docDate}T00:00:00.000Z` : nowIso,
        uploadedBy: extDoc.preparedBy || 'System Sync',
        remarks: doc.remarks,
      },
    ],
    uploadDate: doc.docDate || nowIso.slice(0, 10),
    preparedBy: extDoc.preparedBy || 'Practice Staff',
    reviewedBy: extDoc.reviewedBy,
    approvalStatus:
      doc.archived
        ? 'Archived'
        : doc.status === 'Verified' || doc.status === 'Issued / Filed'
        ? 'Approved'
        : doc.status === 'Pending Review'
        ? 'Pending Review'
        : 'Draft',
    documentStatus: doc.status || 'Issued / Filed',
    tags: [doc.suite || 'Common', doc.q || '', doc.form || '', doc.refNo || ''].filter(Boolean),
    remarks: doc.remarks || '',
    analysisSummary: doc.analysisSummary,
    detectedIdentifiers: doc.detectedIdentifiers,
    isArchived: Boolean(doc.archived || doc.status === 'Archived'),
    linkedLegacyDocId: doc.id,
    serverFileId: doc.serverFileId,
    originSuiteId: resolvedOriginSuite,
    sourceUploader: `${mapping.suiteName} Compliance`,
    sharedWithSuites: [
      {
        suiteId: resolvedOriginSuite,
        accessLevel: 'Full Access',
        canView: true,
        canDownload: true,
        canImportData: true,
        sharedBy: extDoc.preparedBy || 'Practice Staff',
        sharedAt: doc.docDate ? `${doc.docDate}T00:00:00.000Z` : nowIso,
        remarks: `Origin Suite (${mapping.suiteName})`,
      },
    ],
    updatedAt: nowIso,
  };
}

/**
 * Registers or updates a single canonical document inside `centralDocuments`
 * whenever any suite adds/imports a document, preventing duplicate file storage.
 */
export function syncSuiteDocToCentralRepo(
  prev: AppState,
  doc: ComplianceDocument,
  actor = 'Practice Operator'
): AppState {
  const client = (prev.clients || []).find((c) => c.code === doc.code);
  const candidate = legacyComplianceDocToCentral(doc, client);
  const existingCentral = prev.centralDocuments || [];

  const linkedIdx = existingCentral.findIndex(
    (d) => d.linkedLegacyDocId === doc.id || d.id === candidate.id
  );

  // Deduplicate identical active file hash for the same client/FY/subfolder
  const duplicateByHash =
    linkedIdx < 0
      ? existingCentral.find(
          (d) =>
            !d.isArchived &&
            d.clientCode === candidate.clientCode &&
            d.subfolderCode === candidate.subfolderCode &&
            d.fy === candidate.fy &&
            d.fileName === candidate.fileName &&
            d.sha256Hash === candidate.sha256Hash
        )
      : undefined;

  if (duplicateByHash) {
    return prev;
  }

  const nextCentral =
    linkedIdx >= 0
      ? existingCentral.map((d, i) => {
          if (i !== linkedIdx) return d;
          const fileChanged = candidate.fileName !== d.fileName || (candidate.serverFileId && candidate.serverFileId !== d.serverFileId);
          const nextVer = fileChanged ? (d.versionNumber || 1) + 1 : d.versionNumber;
          return {
            ...d,
            title: candidate.title,
            fileName: candidate.fileName,
            serverFileId: candidate.serverFileId ?? d.serverFileId,
            versionNumber: nextVer,
            versionHistory: fileChanged
              ? [
                  ...(d.versionHistory || []),
                  {
                    versionNumber: nextVer,
                    fileName: candidate.fileName,
                    sha256Hash: candidate.sha256Hash,
                    uploadedAt: new Date().toISOString(),
                    uploadedBy: actor,
                    remarks: candidate.remarks || `Updated to v${nextVer}`,
                  },
                ]
              : d.versionHistory,
            approvalStatus: candidate.approvalStatus,
            documentStatus: candidate.documentStatus,
            isArchived: candidate.isArchived,
            subfolderCode: candidate.isArchived ? '18' : d.subfolderCode,
            subfolderName: candidate.isArchived ? getSubfolderMeta('18').fullLabel : d.subfolderName,
            analysisSummary: candidate.analysisSummary ?? d.analysisSummary,
            detectedIdentifiers: candidate.detectedIdentifiers ?? d.detectedIdentifiers,
            remarks: candidate.remarks,
            updatedAt: new Date().toISOString(),
          };
        })
      : [candidate, ...existingCentral];

  return {
    ...prev,
    centralDocuments: nextCentral,
    documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
      documentId: candidate.id,
      clientId: candidate.clientId,
      clientCode: candidate.clientCode,
      fileName: candidate.fileName,
      action: linkedIdx >= 0 ? 'Version Updated' : 'Uploaded',
      actor,
      details: `Auto-routed from ${candidate.suiteName} into ${candidate.subfolderName} (${candidate.fy})`,
    }),
  };
}

export type MissingDocRequirementCategory = 'KYC' | 'Statutory Registration' | 'Annual Financial Record';

export interface MissingDocChecklistItem {
  key: string;
  label: string;
  requirementCategory: MissingDocRequirementCategory;
  subfolderCode: CentralRepoSubfolderCode;
  subfolderName: string;
  fyScope: string;
  status: 'Present' | 'Missing';
  alertBadge: 'Pending' | 'Verified';
  mandatory: boolean;
  registrationRef?: string;
  sourceRequirementReason: string;
  matchedDocId?: string;
  matchedDocTitle?: string;
  matchedDocFileName?: string;
}

export function evaluateMissingDocumentsForClient(
  client: ClientMaster,
  centralDocs: CentralDocumentRecord[],
  fy: string
): MissingDocChecklistItem[] {
  const clientDocs = (centralDocs || []).filter(
    (d) => d.clientCode === client.code && !d.isArchived && d.approvalStatus !== 'Rejected'
  );

  const hasMatch = (
    subfolders: CentralRepoSubfolderCode[],
    keywords: string[],
    trackerKey: string,
    targetFy?: string
  ): CentralDocumentRecord | undefined => {
    return clientDocs.find((d) => {
      if (d.missingTrackerKey === trackerKey) {
        if (!targetFy || d.fy === targetFy || d.fy === 'Permanent') return true;
      }
      if (targetFy && d.fy !== targetFy && d.fy !== 'Permanent') return false;
      const inFolder = subfolders.includes(d.subfolderCode);
      const text = `${d.title} ${d.docCategory} ${d.docType} ${d.fileName} ${(d.tags || []).join(' ')}`.toLowerCase();
      return inFolder && (keywords.length === 0 || keywords.some((kw) => text.includes(kw)));
    });
  };

  const cat = inferClientCategoryFolder(client);
  const stat = client.statutoryNumbers || {};
  const requirements: Array<{
    key: string;
    label: string;
    requirementCategory: MissingDocRequirementCategory;
    subfolderCode: CentralRepoSubfolderCode;
    matchSubfolders?: CentralRepoSubfolderCode[];
    keywords: string[];
    fyScope: string;
    mandatory: boolean;
    registrationRef?: string;
    sourceRequirementReason: string;
  }> = [
    // 1. KYC & CONSTITUTION
    {
      key: 'kyc_constitution',
      label:
        cat === 'COMPANY'
          ? 'Certificate of Incorporation, MOA & AOA'
          : cat === 'LLP'
          ? 'LLP Incorporation Certificate & LLP Agreement'
          : cat === 'PARTNERSHIP'
          ? 'Partnership Deed & Firm Registration'
          : cat === 'TRUST_INSTITUTION'
          ? 'Trust Deed / Bye-laws & Registration Certificate'
          : 'Client Identity & Address KYC Pack (Aadhaar / Passport / Proof)',
      requirementCategory: 'KYC',
      subfolderCode: '01',
      matchSubfolders: ['01', '04', '11'],
      keywords: ['kyc', 'incorporation', 'deed', 'aadhaar', 'passport', 'trust', 'moa', 'aoa', 'constitution', 'llp'],
      fyScope: 'Permanent',
      mandatory: true,
      registrationRef: client.cin || stat.llpin || stat.partnershipRegNo || stat.aadhaarMasked || client.constitution,
      sourceRequirementReason: `Constitution: ${client.constitution || cat}${
        client.cin ? ` · CIN ${client.cin}` : stat.llpin ? ` · LLPIN ${stat.llpin}` : ''
      }`,
    },
    // 2. STATUTORY REGISTRATION COPIES
    {
      key: 'pan_card',
      label: 'Client PAN Card / Allotment Copy',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '02',
      keywords: ['pan'],
      fyScope: 'Permanent',
      mandatory: true,
      registrationRef: client.pan || 'PAN Required',
      sourceRequirementReason: client.pan
        ? `Registered PAN ${client.pan} in Client Master`
        : 'Mandatory statutory taxpayer PAN registration',
    },
  ];

  if (client.authorizedPersons?.length || client.authorizedSignatory || cat === 'COMPANY' || cat === 'LLP' || cat === 'PARTNERSHIP') {
    requirements.push({
      key: 'signatory_kyc',
      label:
        cat === 'COMPANY'
          ? 'Director / Authorised Signatory KYC & Board Resolution'
          : cat === 'LLP' || cat === 'PARTNERSHIP'
          ? 'Partner / Designated Partner KYC & Authority Letter'
          : 'Authorised Signatory / Karta KYC Pack',
      requirementCategory: 'KYC',
      subfolderCode: '01',
      matchSubfolders: ['01', '11'],
      keywords: ['director', 'partner', 'signatory', 'karta', 'resolution', 'kyc', 'din', 'pan'],
      fyScope: 'Permanent',
      mandatory: cat === 'COMPANY' || cat === 'LLP' || Boolean(client.authorizedPersons && client.authorizedPersons.length > 0),
      registrationRef: client.authorizedSignatory || client.authorizedPersons?.[0]?.name || 'Signatory KYC',
      sourceRequirementReason: `Registered Signatory: ${
        client.authorizedSignatory || client.authorizedPersons?.[0]?.name || 'Entity Signatory Requirement'
      }`,
    });
  }

  if (client.suitesActive?.gst || client.gstin || (client.gstRegistrationsList && client.gstRegistrationsList.length > 0)) {
    const gstRef = client.gstin || client.gstRegistrationsList?.[0]?.gstin || 'GST Suite Active';
    requirements.push({
      key: 'gst_cert',
      label: 'GSTIN Registration Certificate (REG-06)',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '02',
      keywords: ['gst', 'reg-06', 'gstin'],
      fyScope: 'Permanent',
      mandatory: true,
      registrationRef: gstRef,
      sourceRequirementReason: `Cross-referenced from GSTIN ${gstRef}`,
    });
  }

  if (client.tan || client.suitesActive?.tds) {
    requirements.push({
      key: 'tan_allotment',
      label: 'TAN Allotment Letter / Registration Copy',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '02',
      matchSubfolders: ['02', '07'],
      keywords: ['tan', 'allotment', 'deductor'],
      fyScope: 'Permanent',
      mandatory: Boolean(client.tan),
      registrationRef: client.tan || 'TDS Suite Active',
      sourceRequirementReason: client.tan
        ? `Cross-referenced from Registered TAN ${client.tan}`
        : 'TDS/TCS Compliance Suite active in Client Master',
    });
  }

  if (stat.udyamRegNo || client.msmeTag) {
    const msmeRef = stat.udyamRegNo || client.msmeTag || 'MSME';
    requirements.push({
      key: 'msme_udyam_cert',
      label: 'MSME / Udyam Registration Certificate',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '02',
      keywords: ['msme', 'udyam'],
      fyScope: 'Permanent',
      mandatory: true,
      registrationRef: msmeRef,
      sourceRequirementReason: `Cross-referenced from Udyam / MSME tag (${msmeRef})`,
    });
  }

  if (stat.iecCode) {
    requirements.push({
      key: 'iec_cert',
      label: 'Import Export Code (IEC) Certificate',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '02',
      keywords: ['iec', 'import', 'export', 'dgft'],
      fyScope: 'Permanent',
      mandatory: true,
      registrationRef: stat.iecCode,
      sourceRequirementReason: `Cross-referenced from IEC ${stat.iecCode}`,
    });
  }

  if (stat.epfoCode || stat.esicCode || client.suitesActive?.payroll) {
    const empRegRef = [stat.epfoCode, stat.esicCode].filter(Boolean).join(' · ') || 'Payroll Suite Active';
    requirements.push({
      key: 'payroll_reg_cert',
      label: 'EPFO / ESIC Registration Certificate',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '14',
      matchSubfolders: ['14', '02'],
      keywords: ['epf', 'epfo', 'esi', 'esic', 'pf reg'],
      fyScope: 'Permanent',
      mandatory: Boolean(stat.epfoCode || stat.esicCode),
      registrationRef: empRegRef,
      sourceRequirementReason: `Cross-referenced from ${empRegRef}`,
    });
  }

  if (stat.trust12abRegNo || stat.trust80gRegNo) {
    const trustRef = [stat.trust12abRegNo, stat.trust80gRegNo].filter(Boolean).join(' · ');
    requirements.push({
      key: 'trust_12ab_80g',
      label: 'Section 12AB / 80G Exemption Certificate',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '02',
      matchSubfolders: ['02', '01'],
      keywords: ['12ab', '12a', '80g', 'exemption', '10ac'],
      fyScope: 'Permanent',
      mandatory: true,
      registrationRef: trustRef,
      sourceRequirementReason: `Cross-referenced from Trust Reg (${trustRef})`,
    });
  }

  if (stat.ptRegNo || stat.shopsEstNo) {
    const ptRef = [stat.ptRegNo, stat.shopsEstNo].filter(Boolean).join(' · ');
    requirements.push({
      key: 'pt_shops_cert',
      label: 'PT / Shops & Establishment Registration Copy',
      requirementCategory: 'Statutory Registration',
      subfolderCode: '02',
      keywords: ['pt', 'ptrc', 'ptec', 'shop', 'establishment', 'gumasta'],
      fyScope: 'Permanent',
      mandatory: true,
      registrationRef: ptRef,
      sourceRequirementReason: `Cross-referenced from PT/Shops Reg (${ptRef})`,
    });
  }

  // 3. ANNUAL FINANCIAL RECORDS (CURRENT FY)
  const bankRef = client.clientBankAccounts?.[0]
    ? `${client.clientBankAccounts[0].bankName} (****${client.clientBankAccounts[0].accountLast4})`
    : 'Primary Bank Account';
  requirements.push({
    key: 'bank_cheque',
    label: `Bank Statements & Primary Account Proof (FY ${fy})`,
    requirementCategory: 'Annual Financial Record',
    subfolderCode: '10',
    keywords: ['cheque', 'bank', 'passbook', 'statement', 'brs'],
    fyScope: fy,
    mandatory: true,
    registrationRef: bankRef,
    sourceRequirementReason: `Annual banking record required for FY ${fy} (${bankRef})`,
  });

  if (client.suitesActive?.incometax) {
    requirements.push({
      key: `itr_ack_${fy}`,
      label: `Income Tax Computation, ITR-V & AIS/26AS (FY ${fy})`,
      requirementCategory: 'Annual Financial Record',
      subfolderCode: '06',
      keywords: ['itr', 'ais', '26as', 'computation', 'acknowledgement', 'tis'],
      fyScope: fy,
      mandatory: true,
      registrationRef: `ITR Suite · FY ${fy}`,
      sourceRequirementReason: `Income Tax Suite active for FY ${fy}`,
    });
  }

  if (client.suitesActive?.tds || client.tan) {
    requirements.push({
      key: `tds_ack_${fy}`,
      label: `TDS/TCS Quarterly Returns & Challans (FY ${fy})`,
      requirementCategory: 'Annual Financial Record',
      subfolderCode: '07',
      keywords: ['24q', '26q', '27q', '27eq', 'tds', 'challan', 'form 16'],
      fyScope: fy,
      mandatory: true,
      registrationRef: client.tan || `TDS Suite · FY ${fy}`,
      sourceRequirementReason: `TDS/TCS Compliance active for FY ${fy}`,
    });
  }

  if (client.suitesActive?.gst || client.gstin) {
    requirements.push({
      key: `gst_annual_${fy}`,
      label: `GST Returns & Annual Reconciliation (FY ${fy})`,
      requirementCategory: 'Annual Financial Record',
      subfolderCode: '05',
      keywords: ['gstr', 'gst', '3b', 'gstr-1', 'gstr-9', '2b'],
      fyScope: fy,
      mandatory: true,
      registrationRef: client.gstin || `GST Suite · FY ${fy}`,
      sourceRequirementReason: `GST Compliance active for FY ${fy}`,
    });
  }

  const requiresBusinessFinancials =
    cat === 'COMPANY' ||
    cat === 'LLP' ||
    cat === 'PARTNERSHIP' ||
    cat === 'PROPRIETORSHIP' ||
    Boolean(client.suitesActive?.accounting || client.suitesActive?.audit || client.suitesActive?.company_tax);

  if (requiresBusinessFinancials) {
    const mandatoryFs =
      cat === 'COMPANY' ||
      cat === 'LLP' ||
      Boolean(client.suitesActive?.accounting || client.suitesActive?.audit || client.suitesActive?.company_tax);
    requirements.push({
      key: `audited_fs_${fy}`,
      label: `Trial Balance, P&L & Balance Sheet (FY ${fy})`,
      requirementCategory: 'Annual Financial Record',
      subfolderCode: '09',
      keywords: ['balance sheet', 'trial balance', 'p&l', 'financial', 'profit', 'tally', 'zoho'],
      fyScope: fy,
      mandatory: mandatoryFs,
      registrationRef: `FY ${fy} Financials`,
      sourceRequirementReason: `${
        mandatoryFs ? 'Mandatory annual financial statements' : 'Recommended business financial statements'
      } for ${client.constitution || cat} (FY ${fy})`,
    });
  }

  if (client.suitesActive?.audit) {
    requirements.push({
      key: `tax_audit_${fy}`,
      label: `Tax / Statutory Audit Report (3CA/3CB-3CD) (FY ${fy})`,
      requirementCategory: 'Annual Financial Record',
      subfolderCode: '08',
      keywords: ['3cd', '3ca', '3cb', 'audit', '10b', 'udin'],
      fyScope: fy,
      mandatory: true,
      registrationRef: `Audit Suite · FY ${fy}`,
      sourceRequirementReason: `Audit & Assurance Suite active for FY ${fy}`,
    });
  }

  if (cat === 'COMPANY' || client.suitesActive?.company_tax) {
    requirements.push({
      key: `roc_annual_${fy}`,
      label: `MCA / ROC Annual Filings (AOC-4 & MGT-7) (FY ${fy})`,
      requirementCategory: 'Annual Financial Record',
      subfolderCode: '04',
      keywords: ['aoc-4', 'mgt-7', 'roc', 'mca', 'annual return'],
      fyScope: fy,
      mandatory: true,
      registrationRef: client.cin || `ROC · FY ${fy}`,
      sourceRequirementReason: `Company / ROC annual filing requirement for FY ${fy}`,
    });
  }

  // Optional Portal Authorization Letter
  requirements.push({
    key: 'portal_auth',
    label: 'Government Portal Authorization Letter / POA',
    requirementCategory: 'KYC',
    subfolderCode: '03',
    keywords: ['authorization', 'auth', 'portal', 'letter', 'poa'],
    fyScope: 'Permanent',
    mandatory: false,
    registrationRef: 'Portal Access',
    sourceRequirementReason: 'Recommended client authorization for e-filing portals',
  });

  return requirements.map((req) => {
    const matched = hasMatch(
      req.matchSubfolders || [req.subfolderCode],
      req.keywords,
      req.key,
      req.fyScope === 'Permanent' ? undefined : req.fyScope
    );
    const meta = getSubfolderMeta(req.subfolderCode);
    const status: 'Present' | 'Missing' = matched ? 'Present' : 'Missing';
    return {
      key: req.key,
      label: req.label,
      requirementCategory: req.requirementCategory,
      subfolderCode: req.subfolderCode,
      subfolderName: meta.fullLabel,
      fyScope: req.fyScope,
      status,
      alertBadge: status === 'Missing' ? 'Pending' : 'Verified',
      mandatory: req.mandatory,
      registrationRef: req.registrationRef,
      sourceRequirementReason: req.sourceRequirementReason,
      matchedDocId: matched?.id,
      matchedDocTitle: matched?.title,
      matchedDocFileName: matched?.fileName,
    };
  });
}

export interface PortfolioMissingDocSummary {
  totalClientsAudited: number;
  clientsWithPendingMandatory: number;
  totalPendingMandatory: number;
  totalPendingAll: number;
  pendingByCategory: {
    kyc: number;
    statutory: number;
    annualFinancial: number;
  };
}

export function computeMissingDocSummaryForPortfolio(
  clients: ClientMaster[],
  centralDocs: CentralDocumentRecord[],
  fy: string
): PortfolioMissingDocSummary {
  const activeClients = (clients || []).filter((c) => c.active && !c.archived);
  let clientsWithPendingMandatory = 0;
  let totalPendingMandatory = 0;
  let totalPendingAll = 0;
  let kyc = 0;
  let statutory = 0;
  let annualFinancial = 0;

  for (const c of activeClients) {
    const items = evaluateMissingDocumentsForClient(c, centralDocs, fy);
    const missingItems = items.filter((i) => i.status === 'Missing');
    const missingMandatory = missingItems.filter((i) => i.mandatory);
    if (missingMandatory.length > 0) clientsWithPendingMandatory += 1;
    totalPendingMandatory += missingMandatory.length;
    totalPendingAll += missingItems.length;
    for (const item of missingMandatory) {
      if (item.requirementCategory === 'KYC') kyc += 1;
      else if (item.requirementCategory === 'Statutory Registration') statutory += 1;
      else if (item.requirementCategory === 'Annual Financial Record') annualFinancial += 1;
    }
  }

  return {
    totalClientsAudited: activeClients.length,
    clientsWithPendingMandatory,
    totalPendingMandatory,
    totalPendingAll,
    pendingByCategory: { kyc, statutory, annualFinancial },
  };
}

export function buildMissingDocsAggregateCount(state: AppState, fy: string): number {
  const clients = (state.clients || []).filter((c) => c.active && !c.archived);
  const centralDocs = state.centralDocuments || [];
  let count = 0;
  for (const c of clients) {
    const items = evaluateMissingDocumentsForClient(c, centralDocs, fy);
    if (items.some((i) => i.mandatory && i.status === 'Missing')) {
      count += 1;
    }
  }
  return count;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '1 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface RepositoryFileAnalysisResult {
  fileName: string;
  detectedDocType: string;
  suggestedSubfolder: CentralRepoSubfolderCode;
  suggestedFy: string;
  detectedPan?: string;
  detectedTan?: string;
  detectedGstin?: string;
  detectedCin?: string;
  detectedIfsc?: string;
  detectedEntityName?: string;
  suggestedConstitution?: string;
  recordCount: number;
  keyMetrics: string[];
  autoTags: string[];
  summary: string;
}

function extractReadablePdfTextLite(bytes: Uint8Array): string {
  const raw = new TextDecoder('latin1').decode(bytes.slice(0, Math.min(bytes.byteLength, 250_000)));
  const chunks: string[] = [];
  const parens = raw.matchAll(/\(([^()\\]{3,160})\)/g);
  for (const m of parens) {
    const clean = m[1].replace(/[^\x20-\x7E]/g, ' ').trim();
    if (clean.length >= 3 && /[A-Za-z0-9]/.test(clean)) chunks.push(clean);
    if (chunks.length > 400) break;
  }
  return chunks.join(' ');
}

function inferConstitutionFromPanOrName(pan?: string, entityName?: string): string | undefined {
  const cleanPan = (pan || '').trim().toUpperCase();
  if (cleanPan.length === 10) {
    const code = cleanPan[3];
    if (code === 'C') return 'Private Limited Company';
    if (code === 'H') return 'Hindu Undivided Family (HUF)';
    if (code === 'F') {
      return /\bLLP\b/i.test(entityName || '') ? 'Limited Liability Partnership (LLP)' : 'Partnership Firm';
    }
    if (code === 'T') return 'Trust / Society';
    if (code === 'A') return 'AOP / BOI';
    if (code === 'B') return 'BOI';
    if (code === 'G') return 'Government Body';
    if (code === 'L') return 'Local Authority';
    if (code === 'P') return 'Individual / Sole Proprietor';
  }
  if (entityName) {
    if (/\bLLP\b/i.test(entityName)) return 'Limited Liability Partnership (LLP)';
    if (/\b(PVT\.?\s*LTD|PRIVATE\s+LIMITED|LIMITED|LTD\.?)\b/i.test(entityName)) return 'Private Limited Company';
    if (/\bHUF\b/i.test(entityName)) return 'Hindu Undivided Family (HUF)';
    if (/\bTRUST|FOUNDATION|SOCIETY\b/i.test(entityName)) return 'Trust / Society';
  }
  return undefined;
}

function extractEntityNameFromJson(jsonObj: any): string | undefined {
  if (!jsonObj || typeof jsonObj !== 'object') return undefined;
  const directCandidates = [
    jsonObj.lgnm,
    jsonObj.tradeNam,
    jsonObj.legalName,
    jsonObj.LegalName,
    jsonObj.entityName,
    jsonObj.EntityName,
    jsonObj.companyName,
    jsonObj.CompanyName,
    jsonObj.deductorName,
    jsonObj.DeductorName,
    jsonObj.assesseeName,
    jsonObj.AssesseeName,
    jsonObj.taxpayerName,
    jsonObj.TaxpayerName,
    jsonObj.clientName,
    jsonObj.ClientName,
    jsonObj.accountHolderName,
    jsonObj.name,
    jsonObj.Name,
  ];
  for (const cand of directCandidates) {
    if (typeof cand === 'string' && cand.trim().length >= 3) {
      return cand.trim().slice(0, 140);
    }
  }
  // Check common ITR JSON nested PersonalInfo / AssesseeName paths
  const itrRoot = jsonObj.ITR || jsonObj;
  for (const key of Object.keys(itrRoot)) {
    const node = itrRoot[key];
    if (!node || typeof node !== 'object') continue;
    const pi =
      node.PersonalInfo ||
      node.PartA_GEN1?.PersonalInfo ||
      node.PARTA_GEN1?.PersonalInfo ||
      node.CreationInfo;
    if (pi?.AssesseeName) {
      const an = pi.AssesseeName;
      if (typeof an === 'string' && an.trim().length >= 3) return an.trim().slice(0, 140);
      const parts = [an.FirstName, an.MiddleName, an.SurNameOrOrgName]
        .map((x) => String(x || '').trim())
        .filter(Boolean);
      if (parts.length > 0) return parts.join(' ').slice(0, 140);
    }
    if (typeof node.PartA_GEN1?.OrgFirmInfo?.AssesseeName?.SurNameOrOrgName === 'string') {
      return node.PartA_GEN1.OrgFirmInfo.AssesseeName.SurNameOrOrgName.trim().slice(0, 140);
    }
  }
  if (jsonObj.data?.lgnm) return String(jsonObj.data.lgnm).trim().slice(0, 140);
  if (jsonObj.data?.tradeNam) return String(jsonObj.data.tradeNam).trim().slice(0, 140);
  return undefined;
}

function extractEntityNameFromText(text: string): string | undefined {
  if (!text) return undefined;
  const xmlMatches = [
    text.match(/<SVCURRENTCOMPANY[^>]*>([^<]{3,120})<\/SVCURRENTCOMPANY>/i),
    text.match(/<COMPANYNAME[^>]*>([^<]{3,120})<\/COMPANYNAME>/i),
    text.match(/<AssesseeName[^>]*>([^<]{3,120})<\/AssesseeName>/i),
    text.match(/<LegalName[^>]*>([^<]{3,120})<\/LegalName>/i),
    text.match(/<DeductorName[^>]*>([^<]{3,120})<\/DeductorName>/i),
    text.match(/<COMPANY[^>]*>[\s\S]{0,200}?<NAME[^>]*>([^<]{3,120})<\/NAME>/i),
  ];
  for (const m of xmlMatches) {
    if (m?.[1]?.trim()) return m[1].replace(/\s+/g, ' ').trim().slice(0, 140);
  }

  const labelMatches = [
    text.match(/(?:Assessee|Taxpayer|Legal|Trade|Company|Entity|Deductor|Account\s*Holder)\s*Name\s*[:\-]\s*([A-Za-z0-9 &.,()\/'-]{3,90})/i),
    text.match(/Name\s+of\s+(?:the\s+)?(?:Assessee|Deductor|Entity|Taxpayer|Client)\s*[:\-]\s*([A-Za-z0-9 &.,()\/'-]{3,90})/i),
  ];
  for (const m of labelMatches) {
    if (m?.[1]?.trim()) {
      const cleaned = m[1].split(/\r?\n|\s{3,}|\b(?:PAN|TAN|GSTIN|FY|AY|Date)\b/i)[0].trim();
      if (cleaned.length >= 3) return cleaned.slice(0, 140);
    }
  }
  return undefined;
}

export function analyzeRepositoryDocumentFile(params: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  defaultFy: string;
}): RepositoryFileAnalysisResult {
  const { fileName, bytes, defaultFy } = params;
  const lowerName = fileName.toLowerCase();
  const isBinaryOffice =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf);
  const isPdf = lowerName.endsWith('.pdf') || params.mimeType === 'application/pdf';

  let textSample = '';
  let rowCount = 0;
  let sheetHeaders: string[] = [];
  let firstSheetRow: Record<string, any> | undefined;

  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerName.endsWith('.xlsm')) {
    try {
      const wb = XLSX.read(bytes, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      if (firstSheet) {
        const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' }) as Record<string, any>[];
        rowCount = rows.length;
        firstSheetRow = rows[0];
        sheetHeaders = rows[0] ? Object.keys(rows[0]) : [];
        textSample = [sheetHeaders.join(' '), ...rows.slice(0, 25).map((r) => Object.values(r).join(' '))].join('\n');
      }
    } catch {
      textSample = '';
    }
  } else if (isPdf) {
    textSample = extractReadablePdfTextLite(bytes);
  } else if (!isBinaryOffice && bytes.byteLength > 0) {
    textSample = decodeUploadedTextBuffer(bytes.slice().buffer as ArrayBuffer).slice(0, 50_000);
  }

  const combined = `${fileName}\n${textSample}`;
  const upper = combined.toUpperCase();

  const panMatch = upper.match(/\b([A-Z]{5}[0-9]{4}[A-Z])\b/);
  const tanMatch = upper.match(/\b([A-Z]{4}[0-9]{5}[A-Z])\b/);
  const gstinMatch = upper.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/);
  const cinMatch = upper.match(/\b([LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6})\b/);
  const ifscMatch = upper.match(/\b([A-Z]{4}0[A-Z0-9]{6})\b/);

  const fyRegex = upper.match(/(?:^|[^A-Z0-9])FY[\s:_-]*(20\d{2}[-/]\d{2})(?:$|[^0-9])/);
  const ayRegex = upper.match(/(?:^|[^A-Z0-9])AY[\s:_-]*(20\d{2})[-/](\d{2})(?:$|[^0-9])/);
  const allYearPairs = Array.from(upper.matchAll(/(?:^|[^0-9])(20\d{2})-(\d{2})(?=$|[^0-9])/g)).find((m) => {
    const startYr = parseInt(m[1], 10);
    const endTwo = parseInt(m[2], 10);
    return endTwo === (startYr + 1) % 100;
  });

  let suggestedFy = defaultFy || '2026-27';
  if (fyRegex?.[1]) {
    suggestedFy = fyRegex[1].replace('/', '-');
  } else if (ayRegex?.[1] && ayRegex?.[2]) {
    const ayStart = parseInt(ayRegex[1], 10);
    if (Number.isFinite(ayStart)) {
      const fyStart = ayStart - 1;
      suggestedFy = `${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`;
    }
  } else if (allYearPairs) {
    suggestedFy = `${allYearPairs[1]}-${allYearPairs[2]}`;
  }

  let detectedDocType = 'Supporting Compliance Document';
  let suggestedSubfolder: CentralRepoSubfolderCode = '17';
  const keyMetrics: string[] = [];
  const autoTags: string[] = [];

  // JSON deep inspection
  let jsonObj: any = null;
  if (lowerName.endsWith('.json') || textSample.trim().startsWith('{') || textSample.trim().startsWith('[')) {
    try {
      jsonObj = JSON.parse(textSample.trim());
    } catch {
      jsonObj = null;
    }
  }

  let detectedEntityName = extractEntityNameFromJson(jsonObj) || extractEntityNameFromText(textSample);
  if (!detectedEntityName && firstSheetRow) {
    const entityCol = Object.keys(firstSheetRow).find((k) =>
      /^(company|entity|client|assessee|taxpayer|deductor|accountholder|legal)name$/i.test(
        k.replace(/[^a-z0-9]/gi, '')
      )
    );
    if (entityCol && String(firstSheetRow[entityCol] || '').trim().length >= 3) {
      detectedEntityName = String(firstSheetRow[entityCol]).trim().slice(0, 140);
    }
  }

  if (jsonObj) {
    if (jsonObj.ITR || jsonObj.Form_ITR1 || jsonObj.Form_ITR2 || jsonObj.Form_ITR3 || jsonObj.Form_ITR4 || jsonObj.Form_ITR5 || jsonObj.Form_ITR6 || jsonObj.Form_ITR7 || /ITR/i.test(fileName)) {
      detectedDocType = 'Income Tax Return (ITR JSON / Pre-fill)';
      suggestedSubfolder = '06';
      autoTags.push('ITR', 'Income Tax');
      const formKey = Object.keys(jsonObj.ITR || jsonObj).find((k) => /^ITR|Form_ITR/i.test(k));
      if (formKey) keyMetrics.push(formKey.replace('Form_', ''));
      const gti =
        jsonObj?.ITR?.[formKey || '']?.PartB_TI?.GrossTotalIncome ??
        jsonObj?.ITR?.[formKey || '']?.ITR1_IncomeDeductions?.GrossTotIncome;
      if (typeof gti === 'number') keyMetrics.push(`GTI ₹${gti.toLocaleString('en-IN')}`);
    } else if (jsonObj.b2b || jsonObj.b2c || jsonObj.data?.docdata || jsonObj.gstin || /GSTR/i.test(fileName)) {
      detectedDocType = jsonObj.data?.docdata ? 'GSTR-2B ITC Statement' : 'GST Return JSON (GSTR-1 / 3B)';
      suggestedSubfolder = '05';
      autoTags.push('GST', 'GSTR');
      const b2bLen = Array.isArray(jsonObj.b2b)
        ? jsonObj.b2b.length
        : Array.isArray(jsonObj.data?.docdata?.b2b)
        ? jsonObj.data.docdata.b2b.length
        : 0;
      rowCount = rowCount || b2bLen;
      if (b2bLen > 0) keyMetrics.push(`${b2bLen} B2B Supplier/Party group(s)`);
    } else if (Array.isArray(jsonObj.deducteeRows) || Array.isArray(jsonObj.tdsDetails) || /AIS|TIS|26AS/i.test(upper)) {
      detectedDocType = /AIS|TIS/.test(upper) ? 'AIS / TIS Statement' : 'Form 26AS / TDS JSON';
      suggestedSubfolder = /TDS|24Q|26Q/.test(upper) ? '07' : '06';
      autoTags.push('AIS/26AS');
    } else if (Array.isArray(jsonObj.JournalEntries) || Array.isArray(jsonObj.journals) || Array.isArray(jsonObj.chartofaccounts)) {
      detectedDocType = 'Accounting ERP Export (JSON)';
      suggestedSubfolder = '09';
      autoTags.push('Accounting', 'ERP');
      const jLen = (jsonObj.JournalEntries || jsonObj.journals || []).length;
      const cLen = (jsonObj.chartofaccounts || []).length;
      rowCount = rowCount || jLen + cLen;
      if (cLen > 0) keyMetrics.push(`${cLen} Ledgers`);
      if (jLen > 0) keyMetrics.push(`${jLen} Journals`);
    }
  }

  if (suggestedSubfolder === '17') {
    if (/(FORM[\s_-]?16|FORM[\s_-]?13|26Q|24Q|27Q|27EQ|CHALLAN[\s_-]?281|TRACES|FVU|CONSO|JUSTIFICATION|LDC[\s_-]?197|TDS)/.test(upper)) {
      detectedDocType = /FVU/.test(upper)
        ? 'NSDL TDS FVU / RPU Return'
        : /CONSO/.test(upper)
        ? 'TRACES Consolidated TDS File'
        : /JUSTIFICATION/.test(upper)
        ? 'TRACES Justification Report'
        : /LDC|197/.test(upper)
        ? 'Lower Deduction Certificate (Sec 197/195)'
        : 'TDS Return / Form 16 / Challan';
      suggestedSubfolder = '07';
      autoTags.push('TDS/TCS');
    } else if (/(26AS|AIS|TIS|FORM[\s_-]?168|ITR[-_ ]?[1-7U]|ACKNOWLEDGEMENT|COMPUTATION|ADVANCE TAX|CHALLAN[\s_-]?280)/.test(upper)) {
      detectedDocType = /26AS|AIS|TIS|168/.test(upper) ? 'TRACES 26AS / AIS / Form 168' : 'Income Tax Return / Working';
      suggestedSubfolder = '06';
      autoTags.push('Income Tax');
    } else if (/(GSTR|GST[\s_-]?REG|REG-06|PMT-06|HSN|IGST|CGST|SGST|E-?WAY|E-?INVOICE)/.test(upper)) {
      detectedDocType = /REG-06|REGISTRATION/.test(upper) ? 'GSTIN Registration Certificate' : 'GST Return / ITC Recon';
      suggestedSubfolder = /REG-06|REGISTRATION/.test(upper) ? '02' : '05';
      autoTags.push('GST');
    } else if (/(IFSC|BANK[\s_-]?STATEMENT|CLOSING BALANCE|OPENING BALANCE|PASSBOOK|NEFT|RTGS|UPI)/.test(upper)) {
      detectedDocType = 'Bank Statement';
      suggestedSubfolder = '10';
      autoTags.push('Banking');
    } else if (/(TALLY|TRIAL[\s_-]?BALANCE|BALANCE[\s_-]?SHEET|PROFIT.*LOSS|LEDGER|ENVELOPE|TALLYMESSAGE)/.test(upper)) {
      detectedDocType = /TALLY|ENVELOPE/.test(upper) ? 'TallyPrime / Financial XML' : 'Trial Balance / Financial Statement';
      suggestedSubfolder = '09';
      autoTags.push('Accounting');
    } else if (/(3CA|3CB|3CD|AUDIT|MRL|ENGAGEMENT LETTER|SAMPLE CHECK|WORKPAPER)/.test(upper)) {
      detectedDocType = 'Audit Report / Form 3CD / Workpaper';
      suggestedSubfolder = '08';
      autoTags.push('Audit');
    } else if (/(AOC-?4|MGT-?7|ADT-?1|PAS-?3|ROC|MCA|INC-?20A|BOARD RESOLUTION)/.test(upper)) {
      detectedDocType = 'ROC / MCA Statutory Filing';
      suggestedSubfolder = '04';
      autoTags.push('ROC/MCA');
    } else if (/(NOTICE|SCN|143\(1\)|143\(2\)|148|APPEAL|ASSESSMENT ORDER|LITIGATION|REPLY)/.test(upper)) {
      detectedDocType = 'Tax Notice / Assessment / Reply';
      suggestedSubfolder = '13';
      autoTags.push('Notice');
    } else if (/(SALARY|PAYROLL|EPF|ESIC|UAN|PAYSLIP|PF ECR|FORM 12BA)/.test(upper)) {
      detectedDocType = 'Payroll / EPF / ESIC Register';
      suggestedSubfolder = '14';
      autoTags.push('Payroll');
    } else if (/(PAN|AADHAAR|PASSPORT|PARTNERSHIP DEED|MOA|AOA|COI|INCORPORATION|KYC|TAN)/.test(upper)) {
      detectedDocType = /PAN|AADHAAR|TAN/.test(upper) ? 'PAN / Aadhaar / TAN KYC' : 'Client Constitution / KYC';
      suggestedSubfolder = /PAN|AADHAAR|TAN/.test(upper) ? '02' : '01';
      autoTags.push('KYC');
    } else if (/(AGREEMENT|CONTRACT|RENT|LEASE|LOAN DEED|NDA|SLA)/.test(upper)) {
      detectedDocType = 'Legal Agreement / Deed';
      suggestedSubfolder = '11';
      autoTags.push('Legal');
    } else if (/(INVOICE|TAX INVOICE|FEE BILL|DEBIT NOTE)/.test(upper)) {
      detectedDocType = 'Fee / Engagement Invoice';
      suggestedSubfolder = '16';
      autoTags.push('Billing');
    }
  }

  if (rowCount === 0 && textSample) {
    const nonEmptyLines = textSample.split(/\r?\n/).filter((l) => l.trim().length > 2).length;
    if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt') || lowerName.endsWith('.tsv')) {
      rowCount = Math.max(0, nonEmptyLines - 1);
    }
  }
  if (rowCount > 0 && !keyMetrics.some((k) => k.includes('row') || k.includes('Ledgers') || k.includes('Journals'))) {
    keyMetrics.push(`${rowCount} extracted record(s)`);
  }
  const detectedPan = panMatch?.[1] && okPan(panMatch[1]) ? panMatch[1] : undefined;
  const detectedTan = tanMatch?.[1] && okTan(tanMatch[1]) ? tanMatch[1] : undefined;
  const detectedGstin = gstinMatch?.[1] && okGstin(gstinMatch[1]) ? gstinMatch[1] : undefined;
  const detectedCin = cinMatch?.[1];
  const detectedIfsc = ifscMatch?.[1];

  if (detectedPan) autoTags.push(`PAN:${detectedPan}`);
  if (detectedGstin) autoTags.push(`GSTIN:${detectedGstin}`);
  if (detectedTan) autoTags.push(`TAN:${detectedTan}`);
  if (detectedCin) autoTags.push(`CIN:${detectedCin}`);

  const suggestedConstitution = inferConstitutionFromPanOrName(detectedPan, detectedEntityName);
  const sfMeta = getSubfolderMeta(suggestedSubfolder);
  const effectiveFy = sfMeta.hasFySubfolders ? suggestedFy : 'Permanent';
  const metricsStr = keyMetrics.length > 0 ? ` · ${keyMetrics.join(', ')}` : '';
  const idStr = [
    detectedEntityName ? `Entity ${detectedEntityName}` : '',
    detectedPan ? `PAN ${detectedPan}` : '',
    detectedTan ? `TAN ${detectedTan}` : '',
    detectedGstin ? `GSTIN ${detectedGstin}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    fileName,
    detectedDocType,
    suggestedSubfolder,
    suggestedFy: effectiveFy,
    detectedPan,
    detectedTan,
    detectedGstin,
    detectedCin,
    detectedIfsc,
    detectedEntityName,
    suggestedConstitution,
    recordCount: rowCount,
    keyMetrics,
    autoTags: Array.from(new Set(autoTags)),
    summary: `${detectedDocType} -> ${sfMeta.fullLabel} (${effectiveFy})${idStr ? ` · ${idStr}` : ''}${metricsStr}`,
  };
}

// ============================================================================
// UNIVERSAL DOCUMENT RECOGNITION, CLIENT LINKING & CROSS-SUITE SHARING ENGINE
// ============================================================================

export const SUITE_ACCESS_LEVEL_PRESETS: Record<
  SuiteDocumentAccessLevel,
  { canView: boolean; canDownload: boolean; canImportData: boolean; description: string }
> = {
  'View Only': {
    canView: true,
    canDownload: false,
    canImportData: false,
    description: 'Preview metadata & file viewer only (download & import locked).',
  },
  'Use & Import': {
    canView: true,
    canDownload: true,
    canImportData: true,
    description: 'Preview, download & import/apply records into target Suite.',
  },
  'Full Access': {
    canView: true,
    canDownload: true,
    canImportData: true,
    description: 'Full suite access (preview, download, import & downstream cross-filing).',
  },
};

export function getShareableSuites() {
  return SUITE_REGISTRY.filter((s) => s.id !== 'updates');
}

export function mapSuiteIdToClientMasterKey(
  suiteId?: ManagedSuiteId
): keyof ClientMaster['suitesActive'] | undefined {
  switch (suiteId) {
    case 'accounting':
      return 'accounting';
    case 'incometax':
      return 'incometax';
    case 'gst':
      return 'gst';
    case 'tds':
      return 'tds';
    case 'payroll':
      return 'payroll';
    case 'audit':
      return 'audit';
    case 'banking':
      return 'banking';
    case 'company_tax':
      return 'company_tax';
    case 'global_tax':
      return 'global_tax';
    default:
      return undefined;
  }
}

export function mapSuiteIdToCentralDocSuiteName(
  suiteId?: ManagedSuiteId
): CentralDocumentRecord['suiteName'] {
  switch (suiteId) {
    case 'gst':
      return 'GST';
    case 'incometax':
    case 'global_tax':
      return 'Income Tax';
    case 'tds':
      return 'TDS/TCS';
    case 'payroll':
      return 'Payroll';
    case 'accounting':
    case 'proformas':
    case 'mis':
      return 'Accounting';
    case 'audit':
      return 'Audit';
    case 'banking':
      return 'Banking';
    case 'company_tax':
      return 'Company Tax / ROC';
    case 'utilities':
      return 'Client Master';
    default:
      return 'Common';
  }
}

function sanitizeDerivedEntityName(rawName: string | undefined, fileName: string, pan?: string, gstin?: string, tan?: string): string {
  const clean = String(rawName || '').trim();
  if (clean && clean.length >= 3 && !/^(taxmaster|imported|general|unknown|default|document|file)$/i.test(clean)) {
    return clean;
  }
  const stem = String(fileName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(24q|26q|27q|27eq|gstr1|gstr2b|gstr3b|itr[1-7u]?|ais|tis|26as|fvu|conso|statement|prefill|fy\s*\d{2,4}|ay\s*\d{2,4})\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (stem.length >= 3) {
    return stem.replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 120);
  }
  if (pan) return `Assessee ${pan}`;
  if (gstin) return `GST Entity ${gstin}`;
  if (tan) return `Deductor ${tan}`;
  return `Entity (${fileName.slice(0, 40) || 'Uploaded Doc'})`;
}

export interface UniversalRecognizedUploadParams {
  fileName: string;
  mimeType?: string;
  bytes?: Uint8Array;
  textSample?: string;
  fileSizeBytes?: number;
  sha256Hash?: string;
  serverFileId?: string;
  localPreviewDataUrl?: string;
  originSuiteId?: ManagedSuiteId;
  sourceUploader?: string;
  clientCodeHint?: string;
  fyHint?: string;
  overrideSubfolder?: CentralRepoSubfolderCode;
  title?: string;
  remarks?: string;
  tags?: string[];
  trackerKey?: string;
  replaceDocId?: string;
  linkedLegacyDocId?: string;
  actorName?: string;
  actorUserId?: string;
  autoShareOriginSuite?: boolean;
  hints?: {
    pan?: string;
    tan?: string;
    gstin?: string;
    cin?: string;
    ifsc?: string;
    entityName?: string;
    constitution?: string;
    address?: string;
    state?: string;
    email?: string;
    mobile?: string;
  };
}

export interface UniversalRecognizedUploadOutcome {
  nextState: AppState;
  record: CentralDocumentRecord;
  analysis: RepositoryFileAnalysisResult;
  resolvedClient: ClientMaster;
  clientCreated: boolean;
  status: 'Stored' | 'Version Updated' | 'Duplicate Skipped';
}

/**
 * Universal Recognition, Analysis, Client Master Linking/Creation & Central Repository Archiving.
 * Pure & synchronous so it can run safely inside any suite's functional state updater `prev => ...`.
 */
export function registerRecognizedUploadIntoState(
  prev: AppState,
  params: UniversalRecognizedUploadParams
): UniversalRecognizedUploadOutcome {
  const now = new Date().toISOString();
  const actor = params.actorName || 'Practice Operator';
  const defaultFy = params.fyHint || prev.ui?.fy || '2026-27';
  const rawBytes =
    params.bytes && params.bytes.byteLength > 0
      ? params.bytes
      : params.textSample
      ? new TextEncoder().encode(params.textSample.slice(0, 60_000))
      : new Uint8Array(0);

  const rawAnalysis = analyzeRepositoryDocumentFile({
    fileName: params.fileName,
    mimeType: params.mimeType || 'application/octet-stream',
    bytes: rawBytes,
    defaultFy,
  });

  // Merge explicit caller hints cleanly with parsed file analysis
  const hintPan = params.hints?.pan?.toUpperCase().trim();
  const hintTan = params.hints?.tan?.toUpperCase().trim();
  const hintGstin = params.hints?.gstin?.toUpperCase().trim();
  const hintCin = params.hints?.cin?.toUpperCase().trim();
  const hintIfsc = params.hints?.ifsc?.toUpperCase().trim();

  const resolvedGstin =
    (hintGstin && okGstin(hintGstin) ? hintGstin : undefined) || rawAnalysis.detectedGstin;
  const gstDerivedPan =
    resolvedGstin && okGstin(resolvedGstin) && okPan(resolvedGstin.slice(2, 12))
      ? resolvedGstin.slice(2, 12)
      : undefined;
  const resolvedPan =
    (hintPan && okPan(hintPan) ? hintPan : undefined) || rawAnalysis.detectedPan || gstDerivedPan;
  const resolvedTan =
    (hintTan && okTan(hintTan) ? hintTan : undefined) || rawAnalysis.detectedTan;
  const resolvedCin = hintCin || rawAnalysis.detectedCin;
  const resolvedIfsc = hintIfsc || rawAnalysis.detectedIfsc;
  const resolvedEntityName =
    (params.hints?.entityName?.trim() && params.hints.entityName.trim().length >= 2
      ? params.hints.entityName.trim()
      : undefined) || rawAnalysis.detectedEntityName;

  const analysis: RepositoryFileAnalysisResult = {
    ...rawAnalysis,
    detectedPan: resolvedPan,
    detectedTan: resolvedTan,
    detectedGstin: resolvedGstin,
    detectedCin: resolvedCin,
    detectedIfsc: resolvedIfsc,
    detectedEntityName: resolvedEntityName,
    suggestedConstitution:
      params.hints?.constitution ||
      rawAnalysis.suggestedConstitution ||
      inferConstitutionFromPanOrName(resolvedPan, resolvedEntityName),
  };

  // Sync existing clients & deductors before resolution so matching has full 1:1 view
  const syncedInit = syncClientsAndDeductors(prev.deductors || [], prev.clients || []);
  let workingClients = [...syncedInit.clients];
  let workingDeductors = [...syncedInit.deductors];

  const replaceTarget = params.replaceDocId
    ? (prev.centralDocuments || []).find((d) => d.id === params.replaceDocId)
    : undefined;

  const cleanCodeHint =
    params.clientCodeHint && params.clientCodeHint !== 'GENERAL'
      ? params.clientCodeHint.trim()
      : undefined;

  // Match client deterministically: explicit tax IDs > exact name > non-conflicting clientCodeHint
  let matchedClient: ClientMaster | undefined;
  if (replaceTarget) {
    matchedClient = workingClients.find((c) => c.code === replaceTarget.clientCode);
  }
  if (!matchedClient && resolvedGstin) {
    matchedClient = workingClients.find(
      (c) => (c.gstin || '').toUpperCase().trim() === resolvedGstin
    );
  }
  if (!matchedClient && resolvedPan) {
    matchedClient = workingClients.find(
      (c) => (c.pan || '').toUpperCase().trim() === resolvedPan
    );
  }
  if (!matchedClient && resolvedTan) {
    matchedClient = workingClients.find(
      (c) => (c.tan || '').toUpperCase().trim() === resolvedTan
    );
  }
  if (!matchedClient && resolvedCin) {
    matchedClient = workingClients.find(
      (c) => (c.cin || '').toUpperCase().trim() === resolvedCin
    );
  }
  if (!matchedClient && resolvedEntityName && resolvedEntityName.length >= 3) {
    const normName = resolvedEntityName.toLowerCase();
    matchedClient = workingClients.find(
      (c) =>
        (c.name || '').trim().toLowerCase() === normName ||
        (c.tradeName || '').trim().toLowerCase() === normName
    );
  }
  if (!matchedClient && cleanCodeHint) {
    const byCode = workingClients.find(
      (c) => c.code.toUpperCase() === cleanCodeHint.toUpperCase()
    );
    if (byCode) {
      const hasConflictingId =
        (resolvedPan && byCode.pan && byCode.pan.toUpperCase() !== resolvedPan) ||
        (resolvedGstin && byCode.gstin && byCode.gstin.toUpperCase() !== resolvedGstin) ||
        (resolvedTan && byCode.tan && byCode.tan.toUpperCase() !== resolvedTan);
      if (!hasConflictingId) {
        matchedClient = byCode;
      }
    }
  }

  const originSuiteKey = mapSuiteIdToClientMasterKey(params.originSuiteId);
  let clientCreated = false;
  let resolvedClient: ClientMaster;

  if (matchedClient) {
    const updatedSuitesActive: ClientMaster['suitesActive'] = {
      ...matchedClient.suitesActive,
      ...(originSuiteKey ? { [originSuiteKey]: true } : {}),
      ...(resolvedGstin ? { gst: true } : {}),
      ...(resolvedPan ? { incometax: true } : {}),
      ...(resolvedTan ? { tds: true } : {}),
    };
    const enrichedPan = matchedClient.pan || resolvedPan || '';
    const enrichedTan = matchedClient.tan || resolvedTan || '';
    const enrichedGstin = matchedClient.gstin || resolvedGstin || '';
    const enrichedCin = matchedClient.cin || resolvedCin || '';
    const enrichedAddress = matchedClient.address || params.hints?.address || '';
    const enrichedState = matchedClient.state || params.hints?.state || '';
    const enrichedEmail = matchedClient.email || params.hints?.email || '';
    const enrichedMobile = matchedClient.mobile || params.hints?.mobile || '';

    const didEnrich =
      enrichedPan !== matchedClient.pan ||
      enrichedTan !== matchedClient.tan ||
      enrichedGstin !== matchedClient.gstin ||
      enrichedCin !== (matchedClient.cin || '') ||
      (originSuiteKey && !matchedClient.suitesActive?.[originSuiteKey]);

    resolvedClient = {
      ...matchedClient,
      pan: enrichedPan,
      tan: enrichedTan,
      gstin: enrichedGstin,
      cin: enrichedCin,
      gstStateCode:
        matchedClient.gstStateCode || extractStateCodeFromGstin(enrichedGstin) || '',
      address: enrichedAddress,
      state: enrichedState,
      email: enrichedEmail,
      mobile: enrichedMobile,
      suitesActive: updatedSuitesActive,
      lastSyncedAt: now,
      syncState: 'Synced',
      updatedAt: didEnrich ? now : matchedClient.updatedAt,
      auditHistory: didEnrich
        ? [
            {
              id: uid(),
              timestamp: now,
              action: 'Updated' as const,
              fieldSummary: `Enriched from upload "${params.fileName}"${
                params.originSuiteId ? ` (${params.originSuiteId})` : ''
              }`,
              actor,
            },
            ...(matchedClient.auditHistory || []),
          ].slice(0, 60)
        : matchedClient.auditHistory,
    };
    workingClients = workingClients.map((c) =>
      c.code === matchedClient!.code ? resolvedClient : c
    );
  } else {
    clientCreated = true;
    const usedList = [
      ...workingDeductors,
      ...workingClients.map((c) => ({ code: c.code })),
    ];
    const generatedCode = nextCode(usedList as any);
    const derivedName = sanitizeDerivedEntityName(
      resolvedEntityName,
      params.fileName,
      resolvedPan,
      resolvedGstin,
      resolvedTan
    );
    const derivedConstitution =
      analysis.suggestedConstitution || 'Individual / Sole Proprietor';
    const derivedCategory = inferCategory(derivedConstitution);

    resolvedClient = {
      clientId: deriveClientId(generatedCode),
      code: generatedCode,
      name: derivedName,
      tradeName: derivedName,
      pan: resolvedPan || '',
      tan: resolvedTan || '',
      gstin: resolvedGstin || '',
      cin: resolvedCin || '',
      gstStateCode: extractStateCodeFromGstin(resolvedGstin) || '',
      constitution: derivedConstitution,
      constitutionCategory: inferClientCategoryFolder({
        constitution: derivedConstitution,
        category: derivedCategory,
      }),
      address: params.hints?.address || '',
      state: params.hints?.state || '',
      pinCode: '',
      contactPerson: derivedName,
      mobile: params.hints?.mobile || '',
      email: params.hints?.email || '',
      dateOfIncorporation: '',
      category: derivedCategory,
      lifecycleStatus: 'Active',
      kycStatus: resolvedPan || resolvedGstin ? 'Verified' : 'Incomplete',
      active: true,
      archived: false,
      suitesActive: {
        gst: Boolean(resolvedGstin) || params.originSuiteId === 'gst',
        incometax: Boolean(resolvedPan) || params.originSuiteId === 'incometax',
        tds: Boolean(resolvedTan) || params.originSuiteId === 'tds',
        accounting: params.originSuiteId === 'accounting',
        audit: params.originSuiteId === 'audit',
        banking: params.originSuiteId === 'banking',
        payroll: params.originSuiteId === 'payroll',
        company_tax: params.originSuiteId === 'company_tax',
        global_tax: params.originSuiteId === 'global_tax',
      },
      lastSyncedAt: now,
      syncState: 'Synced',
      createdAt: now,
      updatedAt: now,
      auditHistory: [
        {
          id: uid(),
          timestamp: now,
          action: 'Created' as const,
          fieldSummary: `Auto-recognized & created from upload "${params.fileName}"${
            params.sourceUploader ? ` via ${params.sourceUploader}` : ''
          }`,
          actor,
        },
      ],
    };
    workingClients = [resolvedClient, ...workingClients];
  }

  const reSynced = syncClientsAndDeductors(workingDeductors, workingClients);
  workingClients = reSynced.clients;
  workingDeductors = reSynced.deductors;

  // Ensure selected-scope uploader/operator immediately gets visibility of auto-created client
  let nextUsers = prev.appUsers;
  if (clientCreated && params.actorUserId && Array.isArray(prev.appUsers)) {
    nextUsers = prev.appUsers.map((u) => {
      if (u.id !== params.actorUserId) return u;
      if (u.clientAllocation?.mode !== 'selected') return u;
      const existingAlloc = u.clientAllocation.clientCodes || [];
      const existingLegacy = u.allowedClientCodes || [];
      return {
        ...u,
        clientAllocation: {
          ...u.clientAllocation,
          clientCodes: Array.from(new Set([...existingAlloc, resolvedClient.code])),
        },
        allowedClientCodes: Array.from(new Set([...existingLegacy, resolvedClient.code])),
      };
    });
  }

  // Append Client Master 1:1 Sync Log
  const activeSuiteNames = Object.entries(resolvedClient.suitesActive || {})
    .filter(([, v]) => Boolean(v))
    .map(([k]) => k.toUpperCase());
  const syncLog: ClientSyncLogEntry = {
    id: `csync-${uid()}`,
    timestamp: now,
    clientId: resolvedClient.clientId,
    clientCode: resolvedClient.code,
    clientName: resolvedClient.name,
    action: clientCreated ? 'Create Sync' : 'Update Sync',
    suitesSynced: activeSuiteNames.length > 0 ? activeSuiteNames : ['CLIENT_MASTER'],
    status: 'Success',
    retryCount: 0,
    actor,
  };

  // Step C: Archive / Deduplicate / Version in Master Data & Document Repository
  const subfolderCode: CentralRepoSubfolderCode =
    params.overrideSubfolder || analysis.suggestedSubfolder || '17';
  const sfMeta = getSubfolderMeta(subfolderCode);
  const fy = sfMeta.hasFySubfolders ? analysis.suggestedFy || defaultFy : 'Permanent';
  const ay = fy === 'Permanent' ? 'Permanent' : computeAyFromFy(fy);
  const fileSizeBytes = params.fileSizeBytes ?? Math.max(1024, rawBytes.byteLength);
  const sha256Hash =
    params.sha256Hash ||
    computeSyncFallbackHash([
      resolvedClient.code,
      subfolderCode,
      fy,
      params.fileName,
      String(fileSizeBytes),
      params.textSample?.slice(0, 512) || '',
    ]);

  const docSuiteName =
    params.originSuiteId && !params.overrideSubfolder
      ? mapSuiteIdToCentralDocSuiteName(params.originSuiteId)
      : sfMeta.defaultSuite;

  const existingDocs = prev.centralDocuments || [];
  const defaultOriginGrant: SuiteDocumentShareGrant | undefined =
    params.originSuiteId && params.autoShareOriginSuite !== false
      ? {
          suiteId: params.originSuiteId,
          accessLevel: 'Full Access',
          canView: true,
          canDownload: true,
          canImportData: true,
          sharedBy: actor,
          sharedAt: now,
          remarks: `Auto-granted to origin suite (${params.sourceUploader || params.originSuiteId})`,
        }
      : undefined;

  const mergeGrants = (
    current: SuiteDocumentShareGrant[] | undefined,
    extra: SuiteDocumentShareGrant | undefined
  ): SuiteDocumentShareGrant[] | undefined => {
    if (!extra) return current;
    const base = [...(current || [])];
    const idx = base.findIndex((g) => g.suiteId === extra.suiteId);
    if (idx >= 0) {
      if (base[idx].revoked) {
        base[idx] = extra;
      }
      return base;
    }
    return [...base, extra];
  };

  const detectedIdentifiers: CentralDocumentRecord['detectedIdentifiers'] = {
    pan: resolvedPan,
    tan: resolvedTan,
    gstin: resolvedGstin,
    cin: resolvedCin,
    ifsc: resolvedIfsc,
    entityName: resolvedEntityName || resolvedClient.name,
    constitutionHint: analysis.suggestedConstitution,
    fy,
    docType: analysis.detectedDocType,
    keyMetrics: analysis.keyMetrics,
  };

  const mergedTags = Array.from(
    new Set([
      ...(analysis.autoTags || []),
      ...(params.tags || []),
      ...(params.originSuiteId ? [params.originSuiteId.toUpperCase()] : []),
    ])
  ).slice(0, 16);

  const duplicateByHash = !replaceTarget
    ? existingDocs.find(
        (d) =>
          !d.isArchived &&
          d.clientCode === resolvedClient.code &&
          d.sha256Hash === sha256Hash
      )
    : undefined;

  let nextCentralDocs: CentralDocumentRecord[] = existingDocs;
  let storedRecord: CentralDocumentRecord;
  let status: UniversalRecognizedUploadOutcome['status'] = 'Stored';
  let nextDocAudits = prev.documentAuditLogs || [];

  if (duplicateByHash) {
    status = 'Duplicate Skipped';
    storedRecord = {
      ...duplicateByHash,
      serverFileId: params.serverFileId || duplicateByHash.serverFileId,
      localPreviewDataUrl:
        params.localPreviewDataUrl || duplicateByHash.localPreviewDataUrl,
      analysisSummary: analysis.summary || duplicateByHash.analysisSummary,
      detectedIdentifiers: {
        ...duplicateByHash.detectedIdentifiers,
        ...detectedIdentifiers,
      },
      sourceUploader: duplicateByHash.sourceUploader || params.sourceUploader,
      originSuiteId: duplicateByHash.originSuiteId || params.originSuiteId,
      sharedWithSuites: mergeGrants(duplicateByHash.sharedWithSuites, defaultOriginGrant),
      tags: Array.from(new Set([...(duplicateByHash.tags || []), ...mergedTags])),
      updatedAt: now,
    };
    nextCentralDocs = existingDocs.map((d) =>
      d.id === duplicateByHash.id ? storedRecord : d
    );
  } else {
    const versionMatch =
      replaceTarget ||
      existingDocs.find(
        (d) =>
          !d.isArchived &&
          d.clientCode === resolvedClient.code &&
          d.subfolderCode === subfolderCode &&
          d.fy === fy &&
          d.fileName.toLowerCase() === params.fileName.toLowerCase()
      );

    if (versionMatch) {
      status = 'Version Updated';
      const nextVer = (versionMatch.versionNumber || 1) + 1;
      storedRecord = {
        ...versionMatch,
        fileName: params.fileName,
        mimeType: params.mimeType || versionMatch.mimeType,
        fileSizeBytes,
        sha256Hash,
        versionNumber: nextVer,
        versionHistory: [
          {
            versionNumber: nextVer,
            fileName: params.fileName,
            sha256Hash,
            uploadedAt: now,
            uploadedBy: actor,
            remarks: params.remarks || `Auto-versioned v${nextVer} from ${params.sourceUploader || 'Uploader'}`,
          },
          ...(versionMatch.versionHistory || []),
        ],
        uploadDate: now.slice(0, 10),
        preparedBy: actor,
        analysisSummary: analysis.summary,
        detectedIdentifiers,
        tags: Array.from(new Set([...(versionMatch.tags || []), ...mergedTags])),
        remarks: params.remarks || versionMatch.remarks || analysis.summary,
        sourceUploader: params.sourceUploader || versionMatch.sourceUploader,
        originSuiteId: params.originSuiteId || versionMatch.originSuiteId,
        sharedWithSuites: mergeGrants(versionMatch.sharedWithSuites, defaultOriginGrant),
        serverFileId: params.serverFileId || versionMatch.serverFileId,
        vaultOriginalFileName: params.fileName,
        localPreviewDataUrl: params.localPreviewDataUrl || versionMatch.localPreviewDataUrl,
        missingTrackerKey: params.trackerKey || versionMatch.missingTrackerKey,
        linkedLegacyDocId: params.linkedLegacyDocId || versionMatch.linkedLegacyDocId,
        updatedAt: now,
      };
      nextCentralDocs = existingDocs.map((d) =>
        d.id === versionMatch.id ? storedRecord : d
      );
      nextDocAudits = appendDocAudit(nextDocAudits, {
        documentId: storedRecord.id,
        clientId: resolvedClient.clientId,
        clientCode: resolvedClient.code,
        fileName: storedRecord.fileName,
        action: 'Version Updated',
        actor,
        details: `Updated to v${nextVer} in ${sfMeta.fullLabel} (${fy})${
          params.sourceUploader ? ` via ${params.sourceUploader}` : ''
        }`,
      });
    } else {
      status = 'Stored';
      storedRecord = {
        id: `cdoc-${uid()}`,
        clientId: resolvedClient.clientId,
        clientCode: resolvedClient.code,
        clientName: resolvedClient.name,
        categoryFolder: inferClientCategoryFolder(resolvedClient),
        subfolderCode,
        subfolderName: sfMeta.fullLabel,
        suiteName: docSuiteName,
        fy,
        ay,
        docCategory: analysis.detectedDocType || sfMeta.name,
        docType:
          params.fileName.split('.').pop()?.toUpperCase() ||
          analysis.detectedDocType ||
          'FILE',
        title: params.title || params.fileName,
        fileName: params.fileName,
        mimeType: params.mimeType || 'application/octet-stream',
        fileSizeBytes,
        sha256Hash,
        versionNumber: 1,
        versionHistory: [
          {
            versionNumber: 1,
            fileName: params.fileName,
            sha256Hash,
            uploadedAt: now,
            uploadedBy: actor,
            remarks: params.remarks || `Recognized & placed via ${params.sourceUploader || docSuiteName}`,
          },
        ],
        uploadDate: now.slice(0, 10),
        preparedBy: actor,
        approvalStatus: 'Approved',
        documentStatus: 'Verified',
        tags: mergedTags,
        remarks: params.remarks || analysis.summary,
        analysisSummary: analysis.summary,
        detectedIdentifiers,
        sharedWithSuites: defaultOriginGrant ? [defaultOriginGrant] : [],
        originSuiteId: params.originSuiteId,
        sourceUploader: params.sourceUploader,
        recognizedClientCreated: clientCreated,
        isArchived: false,
        missingTrackerKey: params.trackerKey,
        linkedLegacyDocId: params.linkedLegacyDocId,
        serverFileId: params.serverFileId,
        vaultOriginalFileName: params.fileName,
        localPreviewDataUrl: params.localPreviewDataUrl,
        updatedAt: now,
      };
      nextCentralDocs = [storedRecord, ...existingDocs];
      nextDocAudits = appendDocAudit(nextDocAudits, {
        documentId: storedRecord.id,
        clientId: resolvedClient.clientId,
        clientCode: resolvedClient.code,
        fileName: storedRecord.fileName,
        action: 'Uploaded',
        actor,
        details: `Recognized (${analysis.detectedDocType}) & archived to ${sfMeta.fullLabel} (${fy})${
          params.sourceUploader ? ` via ${params.sourceUploader}` : ''
        }`,
      });
    }
  }

  if (clientCreated) {
    nextDocAudits = appendDocAudit(nextDocAudits, {
      documentId: storedRecord.id,
      clientId: resolvedClient.clientId,
      clientCode: resolvedClient.code,
      fileName: storedRecord.fileName,
      action: 'Client Auto-Linked',
      actor,
      details: `Auto-created Client Master ${resolvedClient.code} (${resolvedClient.name}) from recognized document identifiers`,
    });
  }

  const nextState: AppState = {
    ...prev,
    clients: workingClients,
    deductors: workingDeductors,
    ...(nextUsers !== prev.appUsers ? { appUsers: nextUsers } : {}),
    centralDocuments: nextCentralDocs,
    documentAuditLogs: nextDocAudits,
    clientSyncLogs: [syncLog, ...(prev.clientSyncLogs || [])].slice(0, 300),
  };

  return {
    nextState,
    record: storedRecord,
    analysis,
    resolvedClient,
    clientCreated,
    status,
  };
}

export function shareCentralDocumentsToSuites(
  prev: AppState,
  params: {
    documentIds: string[];
    targetSuites: ManagedSuiteId[];
    accessLevel: SuiteDocumentAccessLevel;
    permissionsOverride?: {
      canView?: boolean;
      canDownload?: boolean;
      canImportData?: boolean;
    };
    allowedRoles?: AppUserRole[];
    expiresAt?: string;
    remarks?: string;
    alsoActivateClientSuites?: boolean;
    actorName?: string;
  }
): AppState {
  const {
    documentIds,
    targetSuites,
    accessLevel,
    permissionsOverride,
    allowedRoles,
    expiresAt,
    remarks,
    alsoActivateClientSuites = true,
  } = params;
  const actor = params.actorName || 'Practice Admin';
  const now = new Date().toISOString();
  const idSet = new Set(documentIds);
  const cleanSuites = Array.from(
    new Set((targetSuites || []).filter((s) => s !== 'updates'))
  ) as ManagedSuiteId[];
  if (idSet.size === 0 || cleanSuites.length === 0) return prev;

  const preset = SUITE_ACCESS_LEVEL_PRESETS[accessLevel] || SUITE_ACCESS_LEVEL_PRESETS['View Only'];
  const canView = permissionsOverride?.canView ?? preset.canView;
  const canDownload = permissionsOverride?.canDownload ?? preset.canDownload;
  const canImportData = permissionsOverride?.canImportData ?? preset.canImportData;
  const cleanRoles =
    allowedRoles && allowedRoles.length > 0 ? Array.from(new Set(allowedRoles)) : undefined;

  let nextAudits = prev.documentAuditLogs || [];
  const touchedClientCodes = new Set<string>();

  const nextCentralDocs = (prev.centralDocuments || []).map((doc) => {
    if (!idSet.has(doc.id) || doc.isArchived) return doc;
    touchedClientCodes.add(doc.clientCode);

    const existingGrants = [...(doc.sharedWithSuites || [])];
    let updatedExistingCount = 0;
    let addedNewCount = 0;

    for (const suiteId of cleanSuites) {
      const idx = existingGrants.findIndex((g) => g.suiteId === suiteId);
      const previous = idx >= 0 ? existingGrants[idx] : undefined;
      const grant: SuiteDocumentShareGrant = {
        suiteId,
        accessLevel,
        canView,
        canDownload,
        canImportData,
        allowedRoles: cleanRoles,
        expiresAt: expiresAt?.trim() || undefined,
        sharedBy: previous && !previous.revoked ? previous.sharedBy : actor,
        sharedAt: previous && !previous.revoked ? previous.sharedAt : now,
        updatedAt: now,
        revoked: false,
        remarks: remarks?.trim() || undefined,
      };
      if (idx >= 0) {
        existingGrants[idx] = grant;
        updatedExistingCount++;
      } else {
        existingGrants.push(grant);
        addedNewCount++;
      }
    }

    const suiteLabels = cleanSuites
      .map((s) => SUITE_REGISTRY.find((r) => r.id === s)?.shortName || s)
      .join(', ');
    nextAudits = appendDocAudit(nextAudits, {
      documentId: doc.id,
      clientId: doc.clientId,
      clientCode: doc.clientCode,
      fileName: doc.fileName,
      action: updatedExistingCount > 0 && addedNewCount === 0 ? 'Access Updated' : 'Shared',
      actor,
      details: `Shared to [${suiteLabels}] · Level: ${accessLevel} (View:${canView ? 'Y' : 'N'}, DL:${
        canDownload ? 'Y' : 'N'
      }, Import:${canImportData ? 'Y' : 'N'})${cleanRoles ? ` · Roles: ${cleanRoles.join('/')}` : ''}${
        expiresAt ? ` · Exp: ${expiresAt}` : ''
      }`,
    });

    return {
      ...doc,
      sharedWithSuites: existingGrants,
      updatedAt: now,
    };
  });

  let nextClients = prev.clients || [];
  let nextDeductors = prev.deductors || [];
  const syncLogs: ClientSyncLogEntry[] = [];

  if (alsoActivateClientSuites && touchedClientCodes.size > 0) {
    const suiteKeys = cleanSuites
      .map((s) => mapSuiteIdToClientMasterKey(s))
      .filter((k): k is keyof ClientMaster['suitesActive'] => Boolean(k));

    if (suiteKeys.length > 0) {
      nextClients = nextClients.map((client) => {
        if (!touchedClientCodes.has(client.code)) return client;
        const nextSuitesActive = { ...client.suitesActive };
        let changed = false;
        for (const k of suiteKeys) {
          if (!nextSuitesActive[k]) {
            nextSuitesActive[k] = true;
            changed = true;
          }
        }
        if (!changed) return client;
        syncLogs.push({
          id: `csync-${uid()}`,
          timestamp: now,
          clientId: client.clientId,
          clientCode: client.code,
          clientName: client.name,
          action: 'Update Sync',
          suitesSynced: suiteKeys.map((k) => k.toUpperCase()),
          status: 'Success',
          retryCount: 0,
          actor,
        });
        return {
          ...client,
          suitesActive: nextSuitesActive,
          lastSyncedAt: now,
          syncState: 'Synced',
          updatedAt: now,
        };
      });
      const synced = syncClientsAndDeductors(nextDeductors, nextClients);
      nextClients = synced.clients;
      nextDeductors = synced.deductors;
    }
  }

  return {
    ...prev,
    centralDocuments: nextCentralDocs,
    documentAuditLogs: nextAudits,
    clients: nextClients,
    deductors: nextDeductors,
    ...(syncLogs.length > 0
      ? { clientSyncLogs: [...syncLogs, ...(prev.clientSyncLogs || [])].slice(0, 300) }
      : {}),
  };
}

export function revokeCentralDocSuiteAccess(
  prev: AppState,
  params: {
    documentId: string;
    suiteId: ManagedSuiteId;
    actorName?: string;
    reason?: string;
  }
): AppState {
  const actor = params.actorName || 'Practice Admin';
  const now = new Date().toISOString();
  const targetDoc = (prev.centralDocuments || []).find((d) => d.id === params.documentId);
  if (!targetDoc) return prev;

  const nextDocs = (prev.centralDocuments || []).map((doc) => {
    if (doc.id !== params.documentId) return doc;
    const grants = (doc.sharedWithSuites || []).map((g) =>
      g.suiteId === params.suiteId
        ? {
            ...g,
            revoked: true,
            revokedBy: actor,
            revokedAt: now,
            updatedAt: now,
          }
        : g
    );
    return {
      ...doc,
      sharedWithSuites: grants,
      updatedAt: now,
    };
  });

  const suiteLabel =
    SUITE_REGISTRY.find((r) => r.id === params.suiteId)?.shortName || params.suiteId;
  const nextAudits = appendDocAudit(prev.documentAuditLogs, {
    documentId: targetDoc.id,
    clientId: targetDoc.clientId,
    clientCode: targetDoc.clientCode,
    fileName: targetDoc.fileName,
    action: 'Access Revoked',
    actor,
    details: `Revoked access for ${suiteLabel}${params.reason ? ` — ${params.reason}` : ''}`,
  });

  return {
    ...prev,
    centralDocuments: nextDocs,
    documentAuditLogs: nextAudits,
  };
}

export function getActiveGrantForSuite(
  doc: CentralDocumentRecord,
  suiteId: ManagedSuiteId,
  currentUser?: Pick<AppUser, 'role'> | null,
  todayDateIso = new Date().toISOString().slice(0, 10)
): SuiteDocumentShareGrant | undefined {
  if (!doc || doc.isArchived || doc.approvalStatus === 'Rejected') return undefined;
  const grant = (doc.sharedWithSuites || []).find((g) => g.suiteId === suiteId);
  if (!grant || grant.revoked) return undefined;
  if (grant.expiresAt && grant.expiresAt.trim() && grant.expiresAt.slice(0, 10) < todayDateIso) {
    return undefined;
  }
  if (
    grant.allowedRoles &&
    grant.allowedRoles.length > 0 &&
    currentUser &&
    currentUser.role !== 'Super Admin' &&
    currentUser.role !== 'Admin' &&
    !grant.allowedRoles.includes(currentUser.role)
  ) {
    return undefined;
  }
  return grant;
}

export function getSharedDocumentsForSuite(
  state: AppState,
  suiteId: ManagedSuiteId,
  options?: {
    clientCode?: string;
    currentUser?: AppUser | null;
    includeAllClients?: boolean;
    todayDateIso?: string;
  }
): Array<{ doc: CentralDocumentRecord; grant: SuiteDocumentShareGrant }> {
  const today = options?.todayDateIso || new Date().toISOString().slice(0, 10);
  const docs = state.centralDocuments || [];
  const results: Array<{ doc: CentralDocumentRecord; grant: SuiteDocumentShareGrant }> = [];

  // Resolve client allocation scope cleanly inline without circular imports
  const user = options?.currentUser;
  let allowedClients: 'ALL' | Set<string> = 'ALL';
  if (user && user.role !== 'Super Admin') {
    const isClientPortal =
      user.designationTemplate === 'client_login' ||
      String(user.designation || '').toLowerCase() === 'client login';
    const alloc = user.clientAllocation;
    if (isClientPortal || alloc?.mode === 'selected') {
      const codes = alloc?.clientCodes?.length ? alloc.clientCodes : user.allowedClientCodes || [];
      allowedClients = new Set(codes.map((c) => String(c).trim().toUpperCase()).filter(Boolean));
    } else if (!alloc && user.role !== 'Admin') {
      const codes = user.allowedClientCodes || [];
      allowedClients = new Set(codes.map((c) => String(c).trim().toUpperCase()).filter(Boolean));
    } else if (alloc?.mode === 'group') {
      const groupIds = new Set((alloc.clientGroupIds || []).map((g) => String(g).trim()));
      const out = new Set<string>();
      (state.clientGroups || []).forEach((g) => {
        if (groupIds.has(g.id) || groupIds.has(g.groupName)) {
          (g.memberClientCodes || []).forEach((c) => out.add(String(c).trim().toUpperCase()));
        }
      });
      (state.clients || []).forEach((cl) => {
        if (cl.relationshipMeta?.clientGroupName && groupIds.has(cl.relationshipMeta.clientGroupName)) {
          out.add(String(cl.code).trim().toUpperCase());
        }
      });
      allowedClients = out;
    } else if (alloc?.mode === 'department') {
      const depts = new Set((alloc.departments || []).map((d) => String(d).trim().toLowerCase()).filter(Boolean));
      const out = new Set<string>();
      (state.clients || []).forEach((cl) => {
        const cats = [cl.category, cl.constitutionCategory, cl.relationshipMeta?.clientGroupName]
          .filter(Boolean)
          .map((x) => String(x).trim().toLowerCase());
        if (cats.some((cat) => depts.has(cat))) out.add(String(cl.code).trim().toUpperCase());
      });
      allowedClients = out;
    } else if (alloc?.mode === 'assigned_only') {
      const tokens = new Set(
        [user.id, user.name, user.username, user.empCode]
          .filter(Boolean)
          .map((v) => String(v).trim().toLowerCase())
      );
      const out = new Set<string>();
      (state.clients || []).forEach((cl) => {
        const rel = cl.relationshipMeta;
        if (!rel) return;
        const articlesList = Array.isArray(rel.assignedArticles)
          ? rel.assignedArticles
          : typeof rel.assignedArticles === 'string'
          ? rel.assignedArticles.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
          : [];
        const assigned = [rel.assignedManager, rel.assignedTeamLeader, rel.relationshipManager, ...articlesList]
          .filter(Boolean)
          .map((x) => String(x).trim().toLowerCase());
        if (assigned.some((a) => tokens.has(a))) out.add(String(cl.code).trim().toUpperCase());
      });
      allowedClients = out;
    }
  }

  for (const doc of docs) {
    if (
      !options?.includeAllClients &&
      options?.clientCode &&
      options.clientCode !== 'GENERAL' &&
      doc.clientCode !== options.clientCode
    ) {
      continue;
    }
    if (
      allowedClients !== 'ALL' &&
      !allowedClients.has(String(doc.clientCode || '').trim().toUpperCase())
    ) {
      continue;
    }
    const grant = getActiveGrantForSuite(doc, suiteId, user, today);
    if (!grant) continue;
    results.push({ doc, grant });
  }

  return results.sort((a, b) => (b.grant.updatedAt || b.grant.sharedAt).localeCompare(a.grant.updatedAt || a.grant.sharedAt));
}

export function recordCentralDocSuiteAction(
  prev: AppState,
  params: {
    documentId: string;
    suiteId: ManagedSuiteId;
    action: 'Viewed' | 'Downloaded' | 'Suite Imported';
    actorName?: string;
    notes?: string;
  }
): AppState {
  const doc = (prev.centralDocuments || []).find((d) => d.id === params.documentId);
  if (!doc) return prev;
  const actor = params.actorName || 'Suite Operator';
  const suiteLabel = SUITE_REGISTRY.find((r) => r.id === params.suiteId)?.shortName || params.suiteId;
  return {
    ...prev,
    documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
      documentId: doc.id,
      clientId: doc.clientId,
      clientCode: doc.clientCode,
      fileName: doc.fileName,
      action: params.action,
      actor,
      details: `${params.action} inside ${suiteLabel} Suite${params.notes ? ` · ${params.notes}` : ''}`,
    }),
  };
}


