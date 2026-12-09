import {
  AppState,
  CentralDocumentRecord,
  ClientChangeApprovalRequest,
  ClientMaster,
  ClientPortalCredentialRecord,
} from '../types';
import { computeClientMasterKpis, buildSyncedSuiteNames } from './clientMasterEngine';
import { clampString, deriveSafeCloudId, nonNegInt } from './payrollCloudHelpers';

export { deriveSafeCloudId };

export function buildCloudClientWorkspaceFields(params: {
  ownerId: string;
  firmName: string;
  fy: string;
  syncRevision: number;
  state: AppState;
}) {
  const kpis = computeClientMasterKpis(params.state);
  const activeClients = (params.state.clients || []).filter((c) => c.active && !c.archived).length;
  const pendingApprovals = (params.state.clientChangeApprovals || []).filter(
    (r) => r.status === 'Pending Approval'
  ).length;

  return {
    ownerId: deriveSafeCloudId(params.ownerId, 'owner'),
    firmName: clampString(params.firmName, 160, 'TaxMaster Pro Practice'),
    fy: clampString(params.fy, 24, '2026-27').padEnd(4, '0'),
    syncRevision: nonNegInt(params.syncRevision),
    totalClients: nonNegInt(kpis.totalClients),
    activeClients: nonNegInt(activeClients),
    totalCentralDocs: nonNegInt((params.state.centralDocuments || []).length),
    pendingApprovals: nonNegInt(pendingApprovals),
    pendingKycCount: nonNegInt(kpis.pendingKycCount),
  };
}

/**
 * Strips raw Aadhaar numbers, raw bank account numbers, and any unmasked private credentials.
 */
export function buildCloudCentralClientFields(
  client: ClientMaster,
  ownerId: string,
  workspaceId: string
) {
  const clientDocId = deriveSafeCloudId(client.code || client.clientId, 'cl');
  const primaryBank = (client.clientBankAccounts || [])[0];
  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'cws'),
    clientDocId,
    clientId: clampString(client.clientId || clientDocId, 40, clientDocId),
    code: clampString(client.code || clientDocId, 40, clientDocId),
    name: clampString(client.name, 160, 'Unnamed Client'),
    pan: clampString((client.pan || '').toUpperCase(), 16, 'PENDINGPAN'),
    constitutionCategory: client.constitutionCategory || 'INDIVIDUAL',
    lifecycleStatus: client.lifecycleStatus || (client.active ? 'Active' : 'Inactive'),
    kycStatus: client.kycStatus || 'Pending KYC',
    isHni: Boolean(client.isHni || client.constitutionCategory === 'HNI'),
    active: client.active !== false && !client.archived,
  };

  if (client.tan?.trim()) payload.tan = clampString(client.tan.toUpperCase(), 16);
  if (client.gstin?.trim()) payload.gstin = clampString(client.gstin.toUpperCase(), 20);
  if (client.constitutionSubtype || client.constitution) {
    payload.constitutionSubtype = clampString(client.constitutionSubtype || client.constitution, 100);
  }
  if (client.priorityLevel) payload.priorityLevel = client.priorityLevel;
  if (primaryBank?.accountNumberMasked) {
    payload.bankAccountMasked = clampString(primaryBank.accountNumberMasked, 32);
  }
  if (client.statutoryNumbers?.aadhaarMasked) {
    payload.aadhaarMasked = clampString(client.statutoryNumbers.aadhaarMasked, 24);
  }
  if (client.relationshipMeta?.assignedManager?.trim()) {
    payload.assignedManager = clampString(client.relationshipMeta.assignedManager, 120);
  }
  if (client.relationshipMeta?.clientGroupName?.trim()) {
    payload.clientGroupName = clampString(client.relationshipMeta.clientGroupName, 120);
  }
  payload.suitesSummary = clampString(buildSyncedSuiteNames(client).join(', '), 200);

  return { clientDocId, payload };
}

/**
 * Strictly excludes plaintext passwords, OTPs, PINs, or DSC private keys.
 * Only transmits masked login ID and encrypted AES-256-GCM-PBKDF2 ciphertext envelope.
 */
export function buildCloudClientPortalCredFields(
  cred: ClientPortalCredentialRecord,
  ownerId: string,
  workspaceId: string
) {
  const credId = deriveSafeCloudId(cred.id, 'cred');
  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'cws'),
    credId,
    clientCode: clampString(cred.clientCode, 40, 'GEN'),
    portalId: clampString(cred.portalId, 64, 'portal'),
    portalName: clampString(cred.portalName, 160, 'Government Portal'),
    portalCategory: clampString(cred.portalCategory, 64, 'Direct Tax'),
    maskedLoginId: clampString(cred.maskedLoginId, 64, '••••'),
    hasEncryptedPassword: Boolean(cred.hasEncryptedPassword || cred.encryptedPasswordEnvelope),
    authMode: clampString(cred.authMode, 48, 'Password + OTP'),
    status: cred.status || 'Active',
  };

  if (cred.branchOrGstin?.trim()) payload.branchOrGstin = clampString(cred.branchOrGstin, 40);
  if (cred.responsibleStaff?.trim()) payload.responsibleStaff = clampString(cred.responsibleStaff, 120);
  if (cred.expiryDate?.trim()) payload.expiryDate = clampString(cred.expiryDate, 24);
  if (cred.encryptedPasswordEnvelope) {
    const serialized = JSON.stringify({
      alg: cred.encryptedPasswordEnvelope.encryptedEnvelope,
      salt: cred.encryptedPasswordEnvelope.salt,
      iv: cred.encryptedPasswordEnvelope.iv,
      ct: cred.encryptedPasswordEnvelope.ciphertext,
    });
    if (serialized.length <= 1500) {
      payload.encryptedEnvelopeJson = serialized;
    }
  }

  return { credId, payload };
}

/**
 * Strips raw base64 `localPreviewDataUrl` blobs cleanly; syncs only canonical repository metadata & SHA-256 hash.
 */
export function buildCloudCentralRepoDocFields(
  docItem: CentralDocumentRecord,
  ownerId: string,
  workspaceId: string
) {
  const docId = deriveSafeCloudId(docItem.id, 'rdoc');
  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'cws'),
    docId,
    clientId: clampString(docItem.clientId, 40, 'CL001'),
    clientCode: clampString(docItem.clientCode, 40, 'GEN'),
    categoryFolder: clampString(docItem.categoryFolder, 40, 'INDIVIDUAL'),
    subfolderCode: clampString(docItem.subfolderCode, 8, '17'),
    subfolderName: clampString(docItem.subfolderName, 140, '17. Misc / General Working'),
    suiteName: clampString(docItem.suiteName, 60, 'Common'),
    fy: clampString(docItem.fy || 'Permanent', 24, 'Permanent'),
    title: clampString(docItem.title || docItem.fileName, 180, 'Document'),
    fileName: clampString(docItem.fileName, 180, 'document.pdf'),
    sha256Hash: clampString(docItem.sha256Hash, 80, '00000000'),
    versionNumber: Math.max(1, nonNegInt(docItem.versionNumber)),
    approvalStatus: docItem.approvalStatus || 'Draft',
    isArchived: Boolean(docItem.isArchived),
  };

  if (docItem.expiryDate?.trim()) payload.expiryDate = clampString(docItem.expiryDate, 24);
  if (docItem.preparedBy?.trim()) payload.preparedBy = clampString(docItem.preparedBy, 120);
  if (docItem.reviewedBy?.trim()) payload.reviewedBy = clampString(docItem.reviewedBy, 120);

  return { docId, payload };
}

export function buildCloudChangeApprovalFields(
  req: ClientChangeApprovalRequest,
  ownerId: string,
  workspaceId: string
) {
  const reqId = deriveSafeCloudId(req.id, 'chg');
  const summaryText = clampString(
    req.fieldChanges.map((f) => `${f.fieldLabel}: ${f.oldValue} -> ${f.newValue}`).join('; '),
    600,
    req.changeCategory
  );
  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'cws'),
    reqId,
    clientCode: clampString(req.clientCode, 40, 'GEN'),
    clientName: clampString(req.clientName, 160, 'Client'),
    changeCategory: clampString(req.changeCategory, 64, 'PAN'),
    summaryText,
    requestedBy: clampString(req.requestedBy, 120, 'Operator'),
    status: req.status || 'Pending Approval',
  };

  if (req.reviewedBy?.trim()) payload.reviewedBy = clampString(req.reviewedBy, 120);
  if (req.reviewRemarks?.trim()) payload.reviewRemarks = clampString(req.reviewRemarks, 300);

  return { reqId, payload };
}
