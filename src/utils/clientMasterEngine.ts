import {
  AppState,
  CentralDocumentRecord,
  ClientAuthorizedPerson,
  ClientBankAccount,
  ClientChangeApprovalRequest,
  ClientConstitutionCategory,
  ClientGstinRegistration,
  ClientMaster,
  ClientPortalCredentialRecord,
  ClientSyncLogEntry,
  DocumentAuditEntry,
  GstRegistrationRecord,
} from '../types';
import {
  inferClientCategoryFolder,
  legacyComplianceDocToCentral,
  evaluateMissingDocumentsForClient,
} from './documentRepositoryEngine';
import { maskLoginIdentifier } from './govPortalDirectory';
import { clientToDeductor, deriveClientId, syncClientsAndDeductors } from './masterSync';
import { okGstin, okPan, okTan, uid } from './tds';

export interface ConstitutionCatalogEntry {
  category: ClientConstitutionCategory;
  label: string;
  legacyCategory: ClientMaster['category'];
  subtypes: string[];
  authorizedRoles: ClientAuthorizedPerson['roleType'][];
  supportsKartaCoparceners?: boolean;
  supportsCin?: boolean;
  supportsLlpin?: boolean;
  supportsTrustRegs?: boolean;
}

export const CLIENT_CONSTITUTION_CATALOG: ConstitutionCatalogEntry[] = [
  {
    category: 'INDIVIDUAL',
    label: '1. Individual',
    legacyCategory: 'Individual / HUF',
    subtypes: [
      'Resident Individual',
      'Non-Resident Individual (NRI)',
      'Resident but Not Ordinarily Resident (RNOR)',
      'Foreign Individual',
    ],
    authorizedRoles: ['Authorised Signatory', 'Power of Attorney'],
  },
  {
    category: 'HUF',
    label: '2. HUF (Hindu Undivided Family)',
    legacyCategory: 'Individual / HUF',
    subtypes: ['Hindu Undivided Family (HUF)'],
    authorizedRoles: ['Karta', 'Coparcener', 'Member', 'Authorised Signatory'],
    supportsKartaCoparceners: true,
  },
  {
    category: 'PROPRIETORSHIP',
    label: '3. Proprietorship',
    legacyCategory: 'Individual / HUF',
    subtypes: ['Sole Proprietorship'],
    authorizedRoles: ['Proprietor', 'Authorised Signatory', 'Power of Attorney'],
  },
  {
    category: 'PARTNERSHIP',
    label: '4. Partnership Firm',
    legacyCategory: 'Firm / LLP',
    subtypes: ['Registered Partnership Firm', 'Unregistered Partnership Firm'],
    authorizedRoles: ['Managing Partner', 'Partner', 'Authorised Signatory'],
  },
  {
    category: 'LLP',
    label: '5. LLP (Limited Liability Partnership)',
    legacyCategory: 'Firm / LLP',
    subtypes: ['Limited Liability Partnership (LLP)', 'Foreign LLP'],
    authorizedRoles: ['Designated Partner', 'Partner', 'Authorised Signatory'],
    supportsLlpin: true,
  },
  {
    category: 'COMPANY',
    label: '6. Company',
    legacyCategory: 'Corporate',
    subtypes: [
      'Private Limited Company',
      'Public Limited Company',
      'One Person Company (OPC)',
      'Section 8 Company (Non-Profit)',
      'Holding Company',
      'Subsidiary Company',
      'Foreign Company',
    ],
    authorizedRoles: ['Director', 'Authorised Signatory', 'Power of Attorney'],
    supportsCin: true,
  },
  {
    category: 'TRUST_INSTITUTION',
    label: '7. Trusts & Institutions',
    legacyCategory: 'Trust / AOP',
    subtypes: [
      'Private Trust',
      'Public Trust',
      'Charitable Trust',
      'Religious Trust',
      'Society',
      'Association of Persons (AOP)',
      'Body of Individuals (BOI)',
      'Educational / Other Institution',
    ],
    authorizedRoles: ['Trustee', 'Authorised Signatory', 'Member', 'Power of Attorney'],
    supportsTrustRegs: true,
  },
  {
    category: 'HNI',
    label: '8. HNI Clients',
    legacyCategory: 'Individual / HUF',
    subtypes: [
      'HNI Individual',
      'HNI Family',
      'Family Office',
      'Investment & Wealth Management Client',
    ],
    authorizedRoles: ['Authorised Signatory', 'Power of Attorney', 'Karta', 'Trustee'],
  },
];

export const INDIAN_STATES_AND_CODES: Array<{ code: string; name: string }> = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
];

export function inferConstitutionCategory(
  constitution?: string,
  category?: ClientMaster['category'],
  isHni?: boolean
): ClientConstitutionCategory {
  if (isHni) return 'HNI';
  const s = String(constitution || '').toLowerCase();
  if (s.includes('family office') || s.includes('hni') || s.includes('wealth')) return 'HNI';
  if (s.includes('llp') || s.includes('limited liability')) return 'LLP';
  if (s.includes('partner')) return 'PARTNERSHIP';
  if (s.includes('huf') || s.includes('undivided')) return 'HUF';
  if (s.includes('proprietor')) return 'PROPRIETORSHIP';
  if (s.includes('trust') || s.includes('society') || s.includes('aop') || s.includes('boi') || s.includes('institution')) {
    return 'TRUST_INSTITUTION';
  }
  if (s.includes('company') || s.includes('pvt') || s.includes('public') || s.includes('opc') || s.includes('sec 8')) {
    return 'COMPANY';
  }
  if (category === 'Corporate') return 'COMPANY';
  if (category === 'Firm / LLP') return 'PARTNERSHIP';
  if (category === 'Trust / AOP') return 'TRUST_INSTITUTION';
  return 'INDIVIDUAL';
}

/* ---------- FORMATTERS, MASKERS & VALIDATORS ---------- */
export const formatPan = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
export const formatTan = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
export const formatGstin = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
export const formatIfsc = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);

export const okCin = (v: string) =>
  !v || /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(v.trim().toUpperCase());
export const okLlpin = (v: string) =>
  !v || /^[A-Z]{3}-\d{4}$/.test(v.trim().toUpperCase());
export const okIfsc = (v: string) =>
  !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.trim().toUpperCase());
export const okPin = (v: string) => !v || /^\d{6}$/.test(v.trim());
export const okMobile = (v: string) => !v || /^[6-9]\d{9}$/.test(v.replace(/\D/g, '').slice(-10));

export function maskAadhaarInput(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(-12);
  if (!digits) return '';
  if (digits.length <= 4) return `XXXX-XXXX-${digits.padStart(4, 'X')}`;
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export function maskPassportInput(raw: string): string {
  const clean = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.length <= 3) return 'XXXX';
  return `${clean.slice(0, 1)}${'X'.repeat(Math.max(4, clean.length - 3))}${clean.slice(-2)}`;
}

export function maskBankAccountNumber(raw: string): { masked: string; last4: string } {
  const digits = String(raw || '').replace(/\s+/g, '').replace(/[^0-9A-Za-z]/g, '');
  if (!digits) return { masked: '', last4: '' };
  const last4 = digits.slice(-4);
  if (digits.length <= 4) return { masked: '****', last4 };
  return { masked: `********${last4}`, last4 };
}

export function nextClientIdAndCode(
  clients: ClientMaster[] = [],
  deductors: Array<{ code: string }> = []
): { clientId: string; code: string } {
  let maxNum = 0;
  const scan = (val: string) => {
    const m = String(val || '').match(/(\d+)/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  };
  clients.forEach((c) => {
    scan(c.code);
    scan(c.clientId);
  });
  deductors.forEach((d) => scan(d.code));
  const next = maxNum + 1;
  return {
    clientId: `CL${String(next).padStart(3, '0')}`,
    code: `D${String(next).padStart(3, '0')}`,
  };
}

/* ---------- DUPLICATE GUARD ON PAN / TAN / GSTIN ---------- */
export interface ClientSaveDuplicateConflict {
  field: 'PAN' | 'TAN' | 'GSTIN' | 'Client Code';
  value: string;
  existingClientCode: string;
  existingClientName: string;
}

export function detectClientSaveDuplicates(
  candidate: Partial<ClientMaster>,
  existingClients: ClientMaster[],
  excludeCode?: string
): ClientSaveDuplicateConflict[] {
  const conflicts: ClientSaveDuplicateConflict[] = [];
  const normExcl = String(excludeCode || '').trim().toUpperCase();
  const candCode = String(candidate.code || '').trim().toUpperCase();
  const candPan = String(candidate.pan || '').trim().toUpperCase();
  const candTan = String(candidate.tan || '').trim().toUpperCase();
  const candGstins = new Set<string>(
    [
      String(candidate.gstin || '').trim().toUpperCase(),
      ...((candidate.gstRegistrationsList || []).map((g) => String(g.gstin || '').trim().toUpperCase())),
    ].filter((g) => g.length === 15)
  );

  for (const existing of existingClients || []) {
    const exCode = String(existing.code || '').trim().toUpperCase();
    if (normExcl && exCode === normExcl) continue;

    if (!normExcl && candCode && exCode === candCode) {
      conflicts.push({
        field: 'Client Code',
        value: candCode,
        existingClientCode: existing.code,
        existingClientName: existing.name,
      });
    }

    const exPan = String(existing.pan || '').trim().toUpperCase();
    if (candPan && candPan.length === 10 && exPan === candPan) {
      conflicts.push({
        field: 'PAN',
        value: candPan,
        existingClientCode: existing.code,
        existingClientName: existing.name,
      });
    }

    const exTan = String(existing.tan || '').trim().toUpperCase();
    if (candTan && candTan.length === 10 && exTan === candTan) {
      conflicts.push({
        field: 'TAN',
        value: candTan,
        existingClientCode: existing.code,
        existingClientName: existing.name,
      });
    }

    const exGstins = [
      String(existing.gstin || '').trim().toUpperCase(),
      ...((existing.gstRegistrationsList || []).map((g) => String(g.gstin || '').trim().toUpperCase())),
    ].filter((g) => g.length === 15);
    for (const g of exGstins) {
      if (candGstins.has(g)) {
        conflicts.push({
          field: 'GSTIN',
          value: g,
          existingClientCode: existing.code,
          existingClientName: existing.name,
        });
      }
    }
  }

  return conflicts;
}

/* ---------- 14 KPI METRICS CALCULATOR ---------- */
export interface ClientMasterKpis {
  totalClients: number;
  individualCount: number;
  hufCount: number;
  proprietorshipCount: number;
  partnershipCount: number;
  llpCount: number;
  companyCount: number;
  trustCount: number;
  hniCount: number;
  activeCount: number;
  inactiveCount: number;
  pendingKycCount: number;
  missingDocsClientCount: number;
  pendingPortalCredsCount: number;
}

export function computeClientMasterKpis(state: AppState): ClientMasterKpis {
  const clients = state.clients || [];
  const fy = state.ui?.fy || '2026-27';
  const centralDocs = state.centralDocuments || [];
  const creds = state.clientPortalCredentials || [];

  let individualCount = 0;
  let hufCount = 0;
  let proprietorshipCount = 0;
  let partnershipCount = 0;
  let llpCount = 0;
  let companyCount = 0;
  let trustCount = 0;
  let hniCount = 0;
  let activeCount = 0;
  let inactiveCount = 0;
  let pendingKycCount = 0;
  let missingDocsClientCount = 0;
  let pendingPortalCredsCount = 0;

  for (const c of clients) {
    const cat = inferClientCategoryFolder(c);
    if (cat === 'INDIVIDUAL') individualCount += 1;
    else if (cat === 'HUF') hufCount += 1;
    else if (cat === 'PROPRIETORSHIP') proprietorshipCount += 1;
    else if (cat === 'PARTNERSHIP') partnershipCount += 1;
    else if (cat === 'LLP') llpCount += 1;
    else if (cat === 'COMPANY') companyCount += 1;
    else if (cat === 'TRUST_INSTITUTION') trustCount += 1;

    if (c.isHni || cat === 'HNI') hniCount += 1;

    const isActive = c.active !== false && !c.archived && (!c.lifecycleStatus || c.lifecycleStatus === 'Active');
    if (isActive) activeCount += 1;
    else inactiveCount += 1;

    const panValid = okPan(c.pan || '');
    const hasAddress = Boolean((c.address || c.addresses?.registeredAddress || '').trim());
    const hasContact = Boolean((c.mobile || c.email || '').trim());
    const kycIncomplete =
      c.kycStatus === 'Pending KYC' ||
      c.kycStatus === 'Incomplete' ||
      !c.pan ||
      !panValid ||
      !hasAddress ||
      !hasContact;
    if (kycIncomplete) pendingKycCount += 1;

    if (isActive) {
      const checklist = evaluateMissingDocumentsForClient(c, centralDocs, fy);
      if (checklist.some((item) => item.mandatory && item.status === 'Missing')) {
        missingDocsClientCount += 1;
      }

      const clientCreds = creds.filter((cr) => cr.clientCode === c.code);
      const hasProblemCred = clientCreds.some(
        (cr) => cr.status === 'Expired' || cr.status === 'Expiring Soon' || cr.status === 'Verification Pending'
      );
      if (clientCreds.length === 0 || hasProblemCred) {
        pendingPortalCredsCount += 1;
      }
    }
  }

  return {
    totalClients: clients.length,
    individualCount,
    hufCount,
    proprietorshipCount,
    partnershipCount,
    llpCount,
    companyCount,
    trustCount,
    hniCount,
    activeCount,
    inactiveCount,
    pendingKycCount,
    missingDocsClientCount,
    pendingPortalCredsCount,
  };
}

/* ---------- 1:1 CROSS-SUITE PROPAGATION & SYNC LOG ---------- */
export function buildSyncedSuiteNames(c: ClientMaster): string[] {
  const active: string[] = ['Client Master', 'Doc Repository'];
  if (c.suitesActive?.gst) active.push('GST');
  if (c.suitesActive?.incometax) active.push('Income Tax (ITR)');
  if (c.suitesActive?.tds !== false) active.push('TDS/TCS');
  if (c.suitesActive?.payroll) active.push('Payroll');
  if (c.suitesActive?.accounting) active.push('Accounting');
  if (c.suitesActive?.audit) active.push('Audit');
  if (c.suitesActive?.banking) active.push('Banking');
  if (c.suitesActive?.company_tax) active.push('Company Tax & ROC');
  if (c.suitesActive?.global_tax) active.push('Global Tax');
  return active;
}

export function syncClientToAllSuites(
  prevState: AppState,
  rawClient: ClientMaster,
  actor = 'Practice Admin',
  action: ClientSyncLogEntry['action'] = 'Update Sync'
): AppState {
  const now = new Date().toISOString();
  const categoryFolder = inferConstitutionCategory(
    rawClient.constitutionSubtype || rawClient.constitution,
    rawClient.category,
    rawClient.constitutionCategory === 'HNI'
  );
  const catalog =
    CLIENT_CONSTITUTION_CATALOG.find((x) => x.category === (rawClient.constitutionCategory || categoryFolder)) ||
    CLIENT_CONSTITUTION_CATALOG[0];

  const cleanClient: ClientMaster = {
    ...rawClient,
    clientId: rawClient.clientId || deriveClientId(rawClient.code),
    code: String(rawClient.code || '').trim(),
    pan: formatPan(rawClient.pan || ''),
    tan: formatTan(rawClient.tan || ''),
    gstin: formatGstin(rawClient.gstin || ''),
    constitutionCategory: rawClient.constitutionCategory || categoryFolder,
    category: rawClient.category || catalog.legacyCategory,
    isHni: Boolean(rawClient.isHni || rawClient.constitutionCategory === 'HNI' || rawClient.priorityLevel === 'HNI'),
    lifecycleStatus: rawClient.archived
      ? 'Inactive'
      : rawClient.lifecycleStatus || (rawClient.active ? 'Active' : 'Inactive'),
    active: rawClient.archived ? false : rawClient.active !== false,
    suitesActive: {
      gst: Boolean(rawClient.suitesActive?.gst || rawClient.gstin),
      incometax: rawClient.suitesActive?.incometax ?? true,
      tds: rawClient.suitesActive?.tds ?? Boolean(rawClient.tan || true),
      payroll: rawClient.suitesActive?.payroll ?? false,
      accounting: rawClient.suitesActive?.accounting ?? true,
      audit: rawClient.suitesActive?.audit ?? false,
      banking: rawClient.suitesActive?.banking ?? true,
      company_tax: rawClient.suitesActive?.company_tax ?? (rawClient.constitutionCategory === 'COMPANY' || rawClient.constitutionCategory === 'LLP'),
      global_tax: rawClient.suitesActive?.global_tax ?? (rawClient.residentialStatus === 'NRI' || rawClient.residentialStatus === 'RNOR'),
    },
    lastSyncedAt: now,
    syncState: 'Synced',
    createdAt: rawClient.createdAt || now,
    updatedAt: now,
  };

  // Upsert into clients
  const prevClients = [...(prevState.clients || [])];
  const idx = prevClients.findIndex((c) => c.code === cleanClient.code || c.clientId === cleanClient.clientId);
  if (idx >= 0) prevClients[idx] = cleanClient;
  else prevClients.push(cleanClient);

  // Sync 1:1 into TDS Deductors
  const prevDeductors = [...(prevState.deductors || [])];
  const dIdx = prevDeductors.findIndex((d) => d.code === cleanClient.code);
  const convertedDed = clientToDeductor(cleanClient, dIdx >= 0 ? prevDeductors[dIdx] : undefined);
  if (dIdx >= 0) prevDeductors[dIdx] = convertedDed;
  else prevDeductors.push(convertedDed);

  // Mirror Multi-GSTIN registrations into GST Suite `gstRegistrations`
  const existingGstRegs = [...(prevState.gstRegistrations || [])];
  const gstList: ClientGstinRegistration[] = [
    ...(cleanClient.gstRegistrationsList || []),
  ];
  if (cleanClient.gstin && okGstin(cleanClient.gstin) && !gstList.some((g) => g.gstin === cleanClient.gstin)) {
    const stCode = cleanClient.gstin.slice(0, 2);
    const stName = INDIAN_STATES_AND_CODES.find((s) => s.code === stCode)?.name || cleanClient.state || '';
    gstList.unshift({
      id: `cgst-${cleanClient.code}`,
      gstin: cleanClient.gstin,
      stateCode: stCode,
      stateName: stName,
      branchName: 'Principal Place of Business',
      registrationType: 'Regular',
      address: cleanClient.address || '',
      isPrimary: true,
      active: true,
    });
  }

  for (const g of gstList) {
    if (!g.gstin) continue;
    const regIdx = existingGstRegs.findIndex(
      (r) => r.code === cleanClient.code && r.gstin.toUpperCase() === g.gstin.toUpperCase()
    );
    const mappedReg: GstRegistrationRecord = {
      id: regIdx >= 0 ? existingGstRegs[regIdx].id : `gstreg-${cleanClient.code}-${g.gstin}`,
      code: cleanClient.code,
      gstin: g.gstin.toUpperCase(),
      legalName: cleanClient.name,
      tradeName: cleanClient.tradeName || cleanClient.name,
      stateName: g.stateName || cleanClient.state || '',
      stateCode: g.stateCode || g.gstin.slice(0, 2),
      registrationType:
        g.registrationType === 'Casual'
          ? 'Casual Taxable'
          : g.registrationType === 'SEZ'
          ? 'SEZ Unit'
          : g.registrationType,
      effectiveDate: g.effectiveDate || cleanClient.dateOfIncorporation || '',
      filingFrequency: regIdx >= 0 ? existingGstRegs[regIdx].filingFrequency : 'Monthly',
      status: g.active ? 'Active' : 'Suspended',
      remarks: `Synced 1:1 from Client Master (${g.branchName})`,
    };
    if (regIdx >= 0) existingGstRegs[regIdx] = mappedReg;
    else existingGstRegs.push(mappedReg);
  }

  // Propagate categoryFolder & clientName onto existing Central Documents for this client
  const nextCentralDocs = (prevState.centralDocuments || []).map((doc) =>
    doc.clientCode === cleanClient.code
      ? {
          ...doc,
          clientId: cleanClient.clientId,
          clientName: cleanClient.name,
          categoryFolder: inferClientCategoryFolder(cleanClient),
        }
      : doc
  );

  // Sync log
  const suitesSynced = buildSyncedSuiteNames(cleanClient);
  const syncLog: ClientSyncLogEntry = {
    id: `sync-${uid()}`,
    timestamp: now,
    clientId: cleanClient.clientId,
    clientCode: cleanClient.code,
    clientName: cleanClient.name,
    action,
    suitesSynced,
    status: 'Success',
    retryCount: 0,
    actor,
  };

  return {
    ...prevState,
    clients: prevClients,
    deductors: prevDeductors,
    gstRegistrations: existingGstRegs,
    centralDocuments: nextCentralDocs,
    clientSyncLogs: [syncLog, ...(prevState.clientSyncLogs || [])].slice(0, 120),
  };
}

export function retryFailedClientSync(
  prevState: AppState,
  clientCode: string,
  actor = 'Practice Admin'
): AppState {
  const target = (prevState.clients || []).find((c) => c.code === clientCode);
  if (!target) return prevState;
  return syncClientToAllSuites(prevState, target, actor, 'Retry Sync');
}

export function runManualSyncAll(prevState: AppState, actor = 'Practice Admin'): AppState {
  let nextState = { ...prevState };
  const base = syncClientsAndDeductors(nextState.deductors || [], nextState.clients || []);
  nextState.deductors = base.deductors;
  nextState.clients = base.clients;
  for (const client of base.clients) {
    nextState = syncClientToAllSuites(nextState, client, actor, 'Manual Sync');
  }
  return nextState;
}

/* ---------- LOSSLESS LEGACY MIGRATION ENGINE ---------- */
export function migrateLegacyDataToCentralMaster(rawState: AppState): AppState {
  const baseSync = syncClientsAndDeductors(rawState.deductors || [], rawState.clients || []);
  const now = new Date().toISOString();

  // Enrich legacy clients with constitutionCategory / lifecycleStatus / KYC status if missing
  const enrichedClients: ClientMaster[] = baseSync.clients.map((c) => {
    const inferredCat = c.constitutionCategory || inferConstitutionCategory(c.constitution, c.category, c.isHni);
    const kycOk = okPan(c.pan || '') && Boolean((c.address || '').trim()) && Boolean((c.name || '').trim());
    return {
      ...c,
      clientId: c.clientId || deriveClientId(c.code),
      constitutionCategory: inferredCat,
      isHni: Boolean(c.isHni || inferredCat === 'HNI' || c.priorityLevel === 'HNI'),
      lifecycleStatus: c.archived ? 'Inactive' : c.lifecycleStatus || (c.active ? 'Active' : 'Inactive'),
      priorityLevel: c.priorityLevel || (c.isHni ? 'HNI' : 'Normal'),
      kycStatus: c.kycStatus || (kycOk ? 'Verified' : 'Pending KYC'),
      lastSyncedAt: c.lastSyncedAt || c.updatedAt || now,
      syncState: c.syncState || 'Synced',
      createdAt: c.createdAt || c.updatedAt || now,
      suitesActive: {
        gst: Boolean(c.suitesActive?.gst || c.gstin),
        incometax: Boolean(c.suitesActive?.incometax),
        tds: c.suitesActive?.tds !== false,
        payroll: c.suitesActive?.payroll ?? false,
        accounting: c.suitesActive?.accounting ?? true,
        audit: c.suitesActive?.audit ?? false,
        banking: c.suitesActive?.banking ?? true,
        company_tax: c.suitesActive?.company_tax ?? (inferredCat === 'COMPANY' || inferredCat === 'LLP'),
        global_tax: c.suitesActive?.global_tax ?? false,
      },
    };
  });

  // Migrate legacy portalCredentials + deductor masked login IDs (NEVER copy plaintext passwords!)
  const existingClientCreds = [...(rawState.clientPortalCredentials || [])];
  const credKeySet = new Set(existingClientCreds.map((cr) => `${cr.clientCode}|${cr.portalId}|${cr.id}`));

  for (const legacyCred of rawState.portalCredentials || []) {
    const key = `${legacyCred.clientCode}|${legacyCred.portalId}|${legacyCred.id}`;
    const alreadyExists = existingClientCreds.some(
      (cr) => cr.id === legacyCred.id || (cr.clientCode === legacyCred.clientCode && cr.portalId === legacyCred.portalId)
    );
    if (!alreadyExists && !credKeySet.has(key)) {
      const matchedClient = enrichedClients.find((c) => c.code === legacyCred.clientCode);
      existingClientCreds.push({
        id: legacyCred.id,
        clientId: matchedClient?.clientId || deriveClientId(legacyCred.clientCode),
        clientCode: legacyCred.clientCode,
        portalId: legacyCred.portalId,
        portalName: legacyCred.portalName,
        portalCategory: legacyCred.portalCategory,
        portalUrl: legacyCred.portalUrl,
        registrationIdentifier: legacyCred.registrationIdentifier,
        maskedLoginId: legacyCred.maskedLoginId || '••••',
        encryptedLoginEnvelope: legacyCred.encryptedLoginEnvelope,
        encryptedPasswordEnvelope: legacyCred.encryptedPasswordEnvelope,
        hasEncryptedPassword: Boolean(legacyCred.hasEncryptedPassword || legacyCred.encryptedPasswordEnvelope),
        authMode: legacyCred.authType,
        responsibleStaff: 'Practice Admin',
        status: 'Active',
        lastAccessedAt: legacyCred.lastAccessedAt,
        lastAccessedBy: legacyCred.lastAccessedBy,
        notes: legacyCred.notes,
        updatedAt: legacyCred.updatedAt || now,
      });
    }
  }

  // Also migrate deductor eUser/tUser indicators ONLY as masked IDs (never ePwd/tPwd plaintext)
  for (const ded of baseSync.deductors) {
    if (ded.eUser && !existingClientCreds.some((cr) => cr.clientCode === ded.code && cr.portalId === 'it_efiling')) {
      existingClientCreds.push({
        id: `mig-cred-it-${ded.code}`,
        clientId: deriveClientId(ded.code),
        clientCode: ded.code,
        portalId: 'it_efiling',
        portalName: 'Income Tax e-Filing Portal (CBDT)',
        portalCategory: 'Direct Tax',
        portalUrl: 'https://eportal.incometax.gov.in/iec/foservices/#/login',
        registrationIdentifier: ded.pan,
        maskedLoginId: maskLoginIdentifier(ded.eUser),
        hasEncryptedPassword: false,
        authMode: 'Password + OTP',
        responsibleStaff: 'Practice Admin',
        status: 'Verification Pending',
        notes: 'Migrated login identifier from Deductor Master (store encrypted password via Vault)',
        updatedAt: now,
      });
    }
    if (ded.tUser && !existingClientCreds.some((cr) => cr.clientCode === ded.code && cr.portalId === 'traces')) {
      existingClientCreds.push({
        id: `mig-cred-tr-${ded.code}`,
        clientId: deriveClientId(ded.code),
        clientCode: ded.code,
        portalId: 'traces',
        portalName: 'TRACES (TDS Reconciliation Analysis & Correction Enabling System)',
        portalCategory: 'Direct Tax',
        portalUrl: 'https://www.tdscpc.gov.in/app/login.xhtml',
        registrationIdentifier: ded.tan,
        maskedLoginId: maskLoginIdentifier(ded.tUser),
        hasEncryptedPassword: false,
        authMode: 'Password + CAPTCHA',
        responsibleStaff: 'Practice Admin',
        status: 'Verification Pending',
        notes: 'Migrated TRACES identifier from Deductor Master (store encrypted password via Vault)',
        updatedAt: now,
      });
    }
  }

  // Lossless migration of legacy `documents` -> `centralDocuments`
  const existingCentralDocs: CentralDocumentRecord[] = [...(rawState.centralDocuments || [])];
  const seenLegacyIds = new Set(
    existingCentralDocs.map((d) => d.linkedLegacyDocId).filter((x): x is string => Boolean(x))
  );
  const nextDocAudits: DocumentAuditEntry[] = [...(rawState.documentAuditLogs || [])];

  for (const legacyDoc of rawState.documents || []) {
    if (seenLegacyIds.has(legacyDoc.id)) continue;
    seenLegacyIds.add(legacyDoc.id);
    const client = enrichedClients.find((c) => c.code === legacyDoc.code);
    const converted = legacyComplianceDocToCentral(legacyDoc, client);
    existingCentralDocs.push(converted);
  }

  // Ensure every existing client has at least an initial sync log entry if none exists
  const existingSyncLogs = [...(rawState.clientSyncLogs || [])];
  if (existingSyncLogs.length === 0 && enrichedClients.length > 0) {
    for (const c of enrichedClients) {
      existingSyncLogs.push({
        id: `sync-mig-${c.code}`,
        timestamp: now,
        clientId: c.clientId,
        clientCode: c.code,
        clientName: c.name,
        action: 'Migration Sync',
        suitesSynced: buildSyncedSuiteNames(c),
        status: 'Success',
        retryCount: 0,
        actor: 'System Migration',
      });
    }
  }

  return {
    ...rawState,
    clients: enrichedClients,
    deductors: baseSync.deductors,
    clientPortalCredentials: existingClientCreds,
    centralDocuments: existingCentralDocs,
    documentAuditLogs: nextDocAudits.slice(0, 500),
    clientSyncLogs: existingSyncLogs.slice(0, 120),
  };
}

/* ---------- MAKER-CHECKER CHANGE APPROVAL ---------- */
function summarizeBankList(banks?: ClientBankAccount[]): string {
  if (!banks || banks.length === 0) return 'None';
  return banks
    .map((b) => `${b.bankName || 'Bank'} (${b.accountNumberMasked || '****'}, ${b.ifscCode || 'NO-IFSC'})`)
    .join('; ');
}

function summarizeGstinList(gstin: string, list?: ClientGstinRegistration[]): string {
  const vals = new Set<string>();
  if (gstin) vals.add(gstin.toUpperCase());
  (list || []).forEach((g) => {
    if (g.gstin) vals.add(g.gstin.toUpperCase());
  });
  return vals.size > 0 ? Array.from(vals).join(', ') : 'None';
}

export function detectSensitiveClientChanges(
  existing: ClientMaster | undefined,
  proposed: ClientMaster,
  requestedBy: string,
  requestedByRole: string
): ClientChangeApprovalRequest | null {
  if (!existing) return null; // Brand new client creation goes directly through RBAC check

  const fieldChanges: ClientChangeApprovalRequest['fieldChanges'] = [];
  const proposedPatch: Partial<ClientMaster> = {};

  const oldPan = (existing.pan || '').toUpperCase();
  const newPan = (proposed.pan || '').toUpperCase();
  if (oldPan !== newPan) {
    fieldChanges.push({
      fieldKey: 'pan',
      fieldLabel: 'PAN',
      oldValue: oldPan || '—',
      newValue: newPan || '—',
    });
    proposedPatch.pan = newPan;
  }

  const oldGstSummary = summarizeGstinList(existing.gstin, existing.gstRegistrationsList);
  const newGstSummary = summarizeGstinList(proposed.gstin, proposed.gstRegistrationsList);
  if (oldGstSummary !== newGstSummary) {
    fieldChanges.push({
      fieldKey: 'gstin',
      fieldLabel: 'GSTIN / Multi-GSTIN Registrations',
      oldValue: oldGstSummary,
      newValue: newGstSummary,
    });
    proposedPatch.gstin = proposed.gstin;
    proposedPatch.gstRegistrationsList = proposed.gstRegistrationsList;
  }

  const oldBankSummary = summarizeBankList(existing.clientBankAccounts);
  const newBankSummary = summarizeBankList(proposed.clientBankAccounts);
  if (oldBankSummary !== newBankSummary) {
    fieldChanges.push({
      fieldKey: 'clientBankAccounts',
      fieldLabel: 'Bank Details',
      oldValue: oldBankSummary,
      newValue: newBankSummary,
    });
    proposedPatch.clientBankAccounts = proposed.clientBankAccounts;
  }

  const oldConst = `${existing.constitutionCategory || ''} | ${existing.constitutionSubtype || existing.constitution || ''}`;
  const newConst = `${proposed.constitutionCategory || ''} | ${proposed.constitutionSubtype || proposed.constitution || ''}`;
  if (oldConst !== newConst) {
    fieldChanges.push({
      fieldKey: 'constitution',
      fieldLabel: 'Legal Constitution',
      oldValue: existing.constitutionSubtype || existing.constitution || '—',
      newValue: proposed.constitutionSubtype || proposed.constitution || '—',
    });
    proposedPatch.constitution = proposed.constitution;
    proposedPatch.constitutionCategory = proposed.constitutionCategory;
    proposedPatch.constitutionSubtype = proposed.constitutionSubtype;
    proposedPatch.category = proposed.category;
  }

  if (fieldChanges.length === 0) return null;

  let changeCategory: ClientChangeApprovalRequest['changeCategory'] = 'Composite Sensitive Update';
  if (fieldChanges.length === 1) {
    const key = fieldChanges[0].fieldKey;
    if (key === 'pan') changeCategory = 'PAN';
    else if (key === 'gstin') changeCategory = 'GSTIN';
    else if (key === 'clientBankAccounts') changeCategory = 'Bank Details';
    else if (key === 'constitution') changeCategory = 'Legal Constitution';
  }

  return {
    id: `chg-${uid()}`,
    clientId: existing.clientId,
    clientCode: existing.code,
    clientName: proposed.name || existing.name,
    changeCategory,
    fieldChanges,
    proposedPatch,
    requestedBy,
    requestedByRole,
    requestedAt: new Date().toISOString(),
    status: 'Pending Approval',
  };
}

export function stripSensitiveFieldsFromClientUpdate(
  existing: ClientMaster,
  proposed: ClientMaster
): ClientMaster {
  return {
    ...proposed,
    pan: existing.pan,
    gstin: existing.gstin,
    gstRegistrationsList: existing.gstRegistrationsList,
    clientBankAccounts: existing.clientBankAccounts,
    constitution: existing.constitution,
    constitutionCategory: existing.constitutionCategory,
    constitutionSubtype: existing.constitutionSubtype,
    category: existing.category,
    pendingApprovalCount: (existing.pendingApprovalCount || 0) + 1,
  };
}

export function approveClientChangeRequest(
  prevState: AppState,
  requestId: string,
  reviewerName: string,
  remarks = 'Approved after verification'
): AppState {
  const reqs = prevState.clientChangeApprovals || [];
  const target = reqs.find((r) => r.id === requestId);
  if (!target || target.status !== 'Pending Approval') return prevState;

  const client = (prevState.clients || []).find((c) => c.code === target.clientCode);
  if (!client) return prevState;

  const now = new Date().toISOString();
  const remainingPending = reqs.filter(
    (r) => r.id !== requestId && r.clientCode === target.clientCode && r.status === 'Pending Approval'
  ).length;

  const mergedClient: ClientMaster = {
    ...client,
    ...target.proposedPatch,
    pendingApprovalCount: remainingPending,
    auditHistory: [
      {
        id: uid(),
        timestamp: now,
        action: 'Change Approved' as const,
        fieldSummary: `Approved ${target.changeCategory}: ${target.fieldChanges
          .map((f) => `${f.fieldLabel} (${f.oldValue} -> ${f.newValue})`)
          .join('; ')}`,
        actor: reviewerName,
      },
      ...(client.auditHistory || []),
    ].slice(0, 60),
  };

  const synced = syncClientToAllSuites(prevState, mergedClient, reviewerName, 'Update Sync');
  return {
    ...synced,
    clientChangeApprovals: reqs.map((r) =>
      r.id === requestId
        ? {
            ...r,
            status: 'Approved',
            reviewedBy: reviewerName,
            reviewedAt: now,
            reviewRemarks: remarks,
          }
        : r
    ),
  };
}

export function rejectClientChangeRequest(
  prevState: AppState,
  requestId: string,
  reviewerName: string,
  remarks = 'Rejected during checker review'
): AppState {
  const reqs = prevState.clientChangeApprovals || [];
  const target = reqs.find((r) => r.id === requestId);
  if (!target || target.status !== 'Pending Approval') return prevState;

  const now = new Date().toISOString();
  const remainingPending = reqs.filter(
    (r) => r.id !== requestId && r.clientCode === target.clientCode && r.status === 'Pending Approval'
  ).length;

  return {
    ...prevState,
    clients: (prevState.clients || []).map((c) =>
      c.code === target.clientCode
        ? {
            ...c,
            pendingApprovalCount: remainingPending,
            auditHistory: [
              {
                id: uid(),
                timestamp: now,
                action: 'Change Rejected' as const,
                fieldSummary: `Rejected ${target.changeCategory}: ${remarks}`,
                actor: reviewerName,
              },
              ...(c.auditHistory || []),
            ].slice(0, 60),
          }
        : c
    ),
    clientChangeApprovals: reqs.map((r) =>
      r.id === requestId
        ? {
            ...r,
            status: 'Rejected',
            reviewedBy: reviewerName,
            reviewedAt: now,
            reviewRemarks: remarks,
          }
        : r
    ),
  };
}
