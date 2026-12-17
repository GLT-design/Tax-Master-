import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { AppState } from '../types';
import {
  buildCloudCentralClientFields,
  buildCloudCentralRepoDocFields,
  buildCloudChangeApprovalFields,
  buildCloudClientPortalCredFields,
  buildCloudClientWorkspaceFields,
  deriveSafeCloudId,
} from '../utils/clientMasterCloudHelpers';
import { ensureUserPrivateProfile } from './payrollCloudSync';

export interface CloudClientWorkspaceSnapshot {
  exists: boolean;
  workspaceId: string;
  firmName?: string;
  fy?: string;
  syncRevision?: number;
  totalClients?: number;
  activeClients?: number;
  totalCentralDocs?: number;
  pendingApprovals?: number;
  pendingKycCount?: number;
  updatedAtIso?: string;
}

export function getClientWorkspaceId(ownerUid: string): string {
  const cleanUid = deriveSafeCloudId(ownerUid, 'usr').slice(0, 48);
  return deriveSafeCloudId(`cws_${cleanUid}_master`, 'cws');
}

function formatTs(val: any): string | undefined {
  if (!val) return undefined;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

export async function pushClientMasterWorkspaceToCloud(params: {
  state: AppState;
  firmName?: string;
}): Promise<{
  workspaceId: string;
  syncedClients: number;
  syncedPortalCreds: number;
  syncedRepoDocs: number;
  syncedApprovals: number;
  syncRevision: number;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with a verified Google account to sync Centralized Client Master & Repository to Cloud.');
  }

  await ensureUserPrivateProfile(user);

  const workspaceId = getClientWorkspaceId(user.uid);
  const wsPath = `clientWorkspaces/${workspaceId}`;
  const wsRef = doc(db, 'clientWorkspaces', workspaceId);

  let wsExists = false;
  let nextRevision = 1;

  try {
    const wsSnap = await getDoc(wsRef);
    if (wsSnap.exists()) {
      wsExists = true;
      nextRevision = Number(wsSnap.data()?.syncRevision || 0) + 1;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }

  const wsFields = buildCloudClientWorkspaceFields({
    ownerId: user.uid,
    firmName: params.firmName || params.state.firm?.name || 'TaxMaster Pro Practice',
    fy: params.state.ui?.fy || '2026-27',
    syncRevision: nextRevision,
    state: params.state,
  });

  const existingClientIds = new Set<string>();
  const existingCredIds = new Set<string>();
  const existingDocIds = new Set<string>();
  const existingReqIds = new Set<string>();

  try {
    const [clSnap, crSnap, dcSnap, rqSnap] = await Promise.all([
      getDocs(query(collection(db, 'clientWorkspaces', workspaceId, 'clients'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'clientWorkspaces', workspaceId, 'portalCreds'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'clientWorkspaces', workspaceId, 'repoDocs'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'clientWorkspaces', workspaceId, 'changeApprovals'), where('ownerId', '==', user.uid))),
    ]);
    clSnap.forEach((d) => existingClientIds.add(d.id));
    crSnap.forEach((d) => existingCredIds.add(d.id));
    dcSnap.forEach((d) => existingDocIds.add(d.id));
    rqSnap.forEach((d) => existingReqIds.add(d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${wsPath}/collections`);
  }

  const batches: Array<{ commit: () => Promise<void> }> = [];
  let currentBatch = writeBatch(db);
  let opCount = 0;

  const enqueueOp = (applyFn: (batch: ReturnType<typeof writeBatch>) => void) => {
    if (opCount >= 400) {
      const finished = currentBatch;
      batches.push({ commit: () => finished.commit() });
      currentBatch = writeBatch(db);
      opCount = 0;
    }
    applyFn(currentBatch);
    opCount += 1;
  };

  enqueueOp((batch) => {
    if (!wsExists) {
      batch.set(wsRef, {
        ...wsFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerId: _o, ...updatable } = wsFields;
      batch.update(wsRef, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  });

  const clients = params.state.clients || [];
  for (const client of clients) {
    const { clientDocId, payload } = buildCloudCentralClientFields(client, user.uid, workspaceId);
    const ref = doc(db, 'clientWorkspaces', workspaceId, 'clients', clientDocId);
    if (!existingClientIds.has(clientDocId)) {
      enqueueOp((batch) => {
        batch.set(ref, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });
    } else {
      const { ownerId: _o, workspaceId: _w, clientDocId: _c, ...updatable } = payload;
      enqueueOp((batch) => {
        batch.update(ref, { ...updatable, updatedAt: serverTimestamp() });
      });
    }
  }

  const portalCreds = params.state.clientPortalCredentials || [];
  for (const cred of portalCreds) {
    const { credId, payload } = buildCloudClientPortalCredFields(cred, user.uid, workspaceId);
    const ref = doc(db, 'clientWorkspaces', workspaceId, 'portalCreds', credId);
    if (!existingCredIds.has(credId)) {
      enqueueOp((batch) => {
        batch.set(ref, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });
    } else {
      const { ownerId: _o, workspaceId: _w, credId: _c, ...updatable } = payload;
      enqueueOp((batch) => {
        batch.update(ref, { ...updatable, updatedAt: serverTimestamp() });
      });
    }
  }

  const centralDocs = params.state.centralDocuments || [];
  for (const docItem of centralDocs) {
    const { docId, payload } = buildCloudCentralRepoDocFields(docItem, user.uid, workspaceId);
    const ref = doc(db, 'clientWorkspaces', workspaceId, 'repoDocs', docId);
    if (!existingDocIds.has(docId)) {
      enqueueOp((batch) => {
        batch.set(ref, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });
    } else {
      const { ownerId: _o, workspaceId: _w, docId: _d, ...updatable } = payload;
      enqueueOp((batch) => {
        batch.update(ref, { ...updatable, updatedAt: serverTimestamp() });
      });
    }
  }

  const approvals = params.state.clientChangeApprovals || [];
  for (const req of approvals) {
    const { reqId, payload } = buildCloudChangeApprovalFields(req, user.uid, workspaceId);
    const ref = doc(db, 'clientWorkspaces', workspaceId, 'changeApprovals', reqId);
    if (!existingReqIds.has(reqId)) {
      enqueueOp((batch) => {
        batch.set(ref, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(ref, {
          status: payload.status,
          ...(payload.reviewedBy ? { reviewedBy: payload.reviewedBy } : {}),
          ...(payload.reviewRemarks ? { reviewRemarks: payload.reviewRemarks } : {}),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  if (opCount > 0) {
    const finished = currentBatch;
    batches.push({ commit: () => finished.commit() });
  }

  try {
    for (const b of batches) {
      await b.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${wsPath}/batchSync`);
  }

  return {
    workspaceId,
    syncedClients: clients.length,
    syncedPortalCreds: portalCreds.length,
    syncedRepoDocs: centralDocs.length,
    syncedApprovals: approvals.length,
    syncRevision: nextRevision,
  };
}

export function subscribeClientMasterCloudSync(
  user: User | null,
  callbacks: {
    onWorkspace: (ws: CloudClientWorkspaceSnapshot) => void;
    onError: (errMsg: string) => void;
  }
): () => void {
  if (!user || !user.emailVerified) {
    return () => {};
  }
  const workspaceId = getClientWorkspaceId(user.uid);
  const wsPath = `clientWorkspaces/${workspaceId}`;

  return onSnapshot(
    doc(db, 'clientWorkspaces', workspaceId),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onWorkspace({ exists: false, workspaceId });
        return;
      }
      const d = snap.data();
      callbacks.onWorkspace({
        exists: true,
        workspaceId,
        firmName: d.firmName,
        fy: d.fy,
        syncRevision: d.syncRevision,
        totalClients: d.totalClients,
        activeClients: d.activeClients,
        totalCentralDocs: d.totalCentralDocs,
        pendingApprovals: d.pendingApprovals,
        pendingKycCount: d.pendingKycCount,
        updatedAtIso: formatTs(d.updatedAt),
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, wsPath);
      } catch (wrapped: any) {
        callbacks.onError(wrapped?.message || String(wrapped));
      }
    }
  );
}

export interface PulledCloudWorkspaceData {
  workspaceId: string;
  clients: any[];
  repoDocs: any[];
}

export async function pullClientMasterWorkspaceFromCloud(): Promise<PulledCloudWorkspaceData | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  const workspaceId = getClientWorkspaceId(user.uid);
  try {
    const wsSnap = await getDoc(doc(db, 'clientWorkspaces', workspaceId));
    if (!wsSnap.exists()) return null;
    const [clSnap, dcSnap] = await Promise.all([
      getDocs(query(collection(db, 'clientWorkspaces', workspaceId, 'clients'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'clientWorkspaces', workspaceId, 'repoDocs'), where('ownerId', '==', user.uid))),
    ]);
    return {
      workspaceId,
      clients: clSnap.docs.map((d) => d.data()),
      repoDocs: dcSnap.docs.map((d) => d.data()),
    };
  } catch {
    return null;
  }
}

export function mergeCloudWorkspaceIntoAppState(
  state: AppState,
  pulled: PulledCloudWorkspaceData | null
): AppState {
  if (!pulled) return state;
  const existingClientCodes = new Set(
    (state.clients || []).map((c) => String(c.code || '').trim().toUpperCase()).filter(Boolean)
  );
  const existingDocIds = new Set(
    (state.centralDocuments || []).map((d) => d.id).filter(Boolean)
  );
  const addedClients = [...(state.clients || [])];
  for (const raw of pulled.clients || []) {
    const code = String(raw.code || '').trim().toUpperCase();
    if (!code || existingClientCodes.has(code)) continue;
    existingClientCodes.add(code);
    addedClients.push({
      id: raw.clientId || raw.clientDocId || `cl_${code}`,
      clientId: raw.clientId || raw.clientDocId || `cl_${code}`,
      code,
      name: String(raw.name || 'Recovered Client'),
      pan: String(raw.pan || ''),
      tan: raw.tan ? String(raw.tan) : undefined,
      gstin: raw.gstin ? String(raw.gstin) : undefined,
      constitutionCategory: (raw.constitutionCategory as any) || 'INDIVIDUAL',
      constitution: String(raw.constitutionSubtype || 'Individual'),
      constitutionSubtype: raw.constitutionSubtype ? String(raw.constitutionSubtype) : undefined,
      category: String(raw.constitutionSubtype || 'Individual'),
      lifecycleStatus: (raw.lifecycleStatus as any) || 'Active',
      kycStatus: (raw.kycStatus as any) || 'Pending KYC',
      active: raw.active !== false,
      archived: false,
      suitesActive: {
        gst: Boolean(raw.gstin),
        incometax: true,
        tds: Boolean(raw.tan),
      },
      createdAt: formatTs(raw.createdAt) || new Date().toISOString(),
      updatedAt: formatTs(raw.updatedAt) || new Date().toISOString(),
    } as any);
  }

  const addedDocs = [...(state.centralDocuments || [])];
  for (const raw of pulled.repoDocs || []) {
    const docId = String(raw.docId || '');
    if (!docId || existingDocIds.has(docId)) continue;
    existingDocIds.add(docId);
    addedDocs.push({
      id: docId,
      clientId: String(raw.clientId || raw.clientCode || 'GEN'),
      clientCode: String(raw.clientCode || 'GEN').toUpperCase(),
      categoryFolder: (raw.categoryFolder as any) || 'INDIVIDUAL',
      subfolderCode: String(raw.subfolderCode || '17'),
      subfolderName: String(raw.subfolderName || '17. Misc / General Working'),
      suiteName: (raw.suiteName as any) || 'Common',
      fy: String(raw.fy || 'Permanent'),
      title: String(raw.title || raw.fileName || 'Document'),
      fileName: String(raw.fileName || 'document.pdf'),
      mimeType: 'application/pdf',
      fileSizeBytes: 0,
      sha256Hash: String(raw.sha256Hash || '00000000'),
      versionNumber: Number(raw.versionNumber || 1),
      approvalStatus: (raw.approvalStatus as any) || 'Draft',
      isArchived: Boolean(raw.isArchived),
      uploadedAt: formatTs(raw.createdAt) || new Date().toISOString(),
      uploadedBy: String(raw.preparedBy || 'Cloud Recovery'),
      sharedSuites: [String(raw.suiteName || 'Common') as any],
    } as any);
  }

  if (addedClients.length === (state.clients || []).length && addedDocs.length === (state.centralDocuments || []).length) {
    return state;
  }

  return {
    ...state,
    clients: addedClients,
    centralDocuments: addedDocs,
  };
}

let cloudAutoSyncTimer: ReturnType<typeof setTimeout> | null = null;
export function tryAutoPushClientWorkspaceToCloud(state: AppState): void {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (cloudAutoSyncTimer) clearTimeout(cloudAutoSyncTimer);
  cloudAutoSyncTimer = setTimeout(() => {
    void pushClientMasterWorkspaceToCloud({ state }).catch(() => {
      // ignore passive cloud auto-sync errors
    });
  }, 2500);
}
