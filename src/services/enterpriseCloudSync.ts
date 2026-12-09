import { signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  auth,
  db,
  handleFirestoreError,
  microsoftProvider,
  OperationType,
  storage,
} from '../firebase';
import {
  AppState,
  AppUser,
  CloudSyncHistoryEntry,
  ErpConnectionConfig,
  FirebaseStorageFileMeta,
  SuiteId,
  SyncQueueItem,
} from '../types';
import { buildAuthHeaders, computeSha256Client, setStoredAuthToken } from '../utils/sync';
import { createSyncHistoryEntry, deterministicStringHash } from '../utils/cloudSyncEngine';

function cleanWorkspaceId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return cleaned || 'default_firm_sync';
}

export function getEnterpriseSyncWorkspaceId(state: AppState): string {
  const firmCode = state.firm?.frn || state.firm?.name || 'taxmaster_pro';
  return cleanWorkspaceId(`tm_cloud_${firmCode.toLowerCase()}`);
}

export async function signInWithMicrosoftPopupAndExchange(): Promise<{
  success: boolean;
  user?: AppUser;
  authorizedSuites?: string[];
  microsoftEmail?: string;
  error?: string;
}> {
  try {
    const result = await signInWithPopup(auth, microsoftProvider);
    const fbUser = result.user;
    if (!fbUser?.email || !fbUser.emailVerified) {
      return {
        success: false,
        error: 'Microsoft account must expose a verified email address.',
      };
    }

    const res = await fetch('/api/auth/firebase-microsoft', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName || fbUser.email.split('@')[0],
        emailVerified: fbUser.emailVerified,
        tenantId: fbUser.tenantId || '',
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json?.error || `HTTP ${res.status}` };
    }
    if (json.sessionToken) {
      setStoredAuthToken(json.sessionToken);
    }
    return {
      success: true,
      user: json.user,
      authorizedSuites: json.authorizedSuites,
      microsoftEmail: fbUser.email,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Microsoft popup authentication cancelled or failed.',
    };
  }
}

export async function signOutFirebaseMicrosoft(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // ignore
  }
}

export interface EnterpriseCloudSnapshot {
  workspaceId: string;
  firmName: string;
  fy: string;
  syncRevision: number;
  clientCount: number;
  voucherCount: number;
  pendingQueueCount: number;
  openConflictCount: number;
  connectedErps: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export function subscribeEnterpriseSyncWorkspace(
  workspaceId: string,
  onUpdate: (data: EnterpriseCloudSnapshot | null) => void,
  onError?: (err: Error) => void
): () => void {
  const safeId = cleanWorkspaceId(workspaceId);
  const refDoc = doc(db, 'cloudSyncWorkspaces', safeId);
  return onSnapshot(
    refDoc,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(snap.data() as EnterpriseCloudSnapshot);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function pushEnterpriseCloudSync(
  state: AppState,
  actorName: string,
  mode: CloudSyncHistoryEntry['mode'] = 'Manual Sync'
): Promise<{
  success: boolean;
  workspaceId: string;
  recordsSynced: number;
  historyEntry: CloudSyncHistoryEntry;
  error?: string;
}> {
  const uid = auth.currentUser?.uid;
  const workspaceId = getEnterpriseSyncWorkspaceId(state);

  if (!uid || !auth.currentUser?.emailVerified) {
    const errText = 'Sign in with a verified Google or Microsoft Firebase Cloud account first to sync to Firestore.';
    return {
      success: false,
      workspaceId,
      recordsSynced: 0,
      historyEntry: createSyncHistoryEntry({
        mode,
        direction: 'Push',
        recordsProcessed: 0,
        succeededCount: 0,
        failedCount: 1,
        conflictCount: 0,
        actor: actorName,
        summary: errText,
      }),
      error: errText,
    };
  }

  try {
    const queue = (state.cloudSyncQueue || []).filter((q) => q.syncStatus !== 'Synced');
    const conflicts = (state.cloudSyncConflicts || []).filter((c) => c.status === 'Open');
    const connectors = (state.erpConnectors || []) as ErpConnectionConfig[];
    const vouchers = state.accountingVouchers || [];
    const clients = state.clients || [];

    const wsPath = `cloudSyncWorkspaces/${workspaceId}`;
    await setDoc(
      doc(db, 'cloudSyncWorkspaces', workspaceId),
      {
        ownerId: uid,
        workspaceId,
        firmName: String(state.firm?.name || 'TaxMaster Pro').slice(0, 160),
        fy: String(state.ui?.fy || '2026-27').slice(0, 24),
        syncRevision: Math.max(1, (state.cloudSyncHistory?.length || 0) + 1),
        clientCount: clients.length,
        voucherCount: vouchers.length,
        pendingQueueCount: queue.length,
        openConflictCount: conflicts.length,
        connectedErps: connectors.filter((c) => c.status === 'Connected').length,
        updatedBy: actorName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    const batch = writeBatch(db);
    let syncedCount = 1;

    // Sync sanitized connector states (zero secrets/tokens)
    for (const conn of connectors.slice(0, 20)) {
      const safeConnId = cleanWorkspaceId(conn.id);
      batch.set(
        doc(collection(db, 'cloudSyncWorkspaces', workspaceId, 'connectorConfigs'), safeConnId),
        {
          ownerId: uid,
          workspaceId,
          connectorId: safeConnId,
          connectorType: conn.connectorType,
          displayName: conn.displayName.slice(0, 120),
          status: conn.status,
          clientCode: String(conn.clientCode || 'ALL').slice(0, 40),
          autoSyncEnabled: Boolean(conn.autoSyncEnabled),
          lastSyncedAt: conn.lastSyncedAt || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      syncedCount++;
    }

    // Sync pending queue items as idempotent syncRecords
    for (const qItem of queue.slice(0, 50)) {
      const safeRecId = cleanWorkspaceId(qItem.globalId || qItem.id);
      batch.set(
        doc(collection(db, 'cloudSyncWorkspaces', workspaceId, 'syncRecords'), safeRecId),
        {
          ownerId: uid,
          workspaceId,
          recordId: safeRecId,
          globalId: qItem.globalId,
          clientId: qItem.clientId,
          organizationId: qItem.organizationId,
          sourceSuite: qItem.sourceSuite,
          entityType: qItem.entityType,
          entityLabel: qItem.entityLabel.slice(0, 160),
          versionNumber: qItem.versionNumber,
          idempotencyKey: qItem.idempotencyKey,
          payloadHash: qItem.payloadHash,
          syncStatus: 'Synced',
          modifiedBy: actorName.slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      syncedCount++;
    }

    // Sync Accounting Workbench summary snapshot per active client+FY
    const wb = state.accountingWorkbench;
    if (wb) {
      const activeClient = cleanWorkspaceId(state.ui?.client || clients[0]?.code || 'DEFAULT');
      const fySlug = cleanWorkspaceId(state.ui?.fy || '2026_27');
      const wbId = `${activeClient}_${fySlug}`;
      batch.set(
        doc(collection(db, 'cloudSyncWorkspaces', workspaceId, 'accountingWorkbenches'), wbId),
        {
          ownerId: uid,
          workspaceId,
          workbenchId: wbId,
          clientCode: activeClient,
          fy: state.ui?.fy || '2026-27',
          stagedImportCount: (wb.stagedImports || []).length,
          mappingRuleCount: (wb.mappingRules || []).length,
          openScrutinyCount: (wb.scrutinyFindings || []).filter((f) => f.reviewerStatus === 'Open').length,
          approvedAdjustmentsCount: (wb.yearEndAdjustments || []).filter((a) => a.approvalStatus === 'Approved & Posted').length,
          workpapersSignedCount: (wb.auditWorkpapers || []).filter((w) => w.signOffStatus === 'Partner Signed Off').length,
          snapshotHash: deterministicStringHash(JSON.stringify({ c: activeClient, fy: fySlug, n: vouchers.length })),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      syncedCount++;
    }

    await batch.commit();

    const historyEntry = createSyncHistoryEntry({
      mode,
      direction: 'Push',
      recordsProcessed: syncedCount,
      succeededCount: syncedCount,
      failedCount: 0,
      conflictCount: conflicts.length,
      actor: actorName,
      summary: `Synced workspace ${wsPath} (${syncedCount} cloud document writes, ${conflicts.length} open conflicts).`,
    });

    return { success: true, workspaceId, recordsSynced: syncedCount, historyEntry };
  } catch (err: any) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `cloudSyncWorkspaces/${workspaceId}`);
    } catch {
      // handled cleanly below
    }
    const msg = err?.message || 'Firestore sync failed.';
    return {
      success: false,
      workspaceId,
      recordsSynced: 0,
      historyEntry: createSyncHistoryEntry({
        mode,
        direction: 'Push',
        recordsProcessed: 1,
        succeededCount: 0,
        failedCount: 1,
        conflictCount: 0,
        actor: actorName,
        summary: `Cloud sync failed: ${msg}`,
      }),
      error: msg,
    };
  }
}

export async function uploadFileToFirebaseStorage(params: {
  file: File;
  clientCode: string;
  fy: string;
  suiteId: AppState['ui']['suite'];
  actor: string;
}): Promise<{ success: boolean; meta?: FirebaseStorageFileMeta; error?: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) {
    return {
      success: false,
      error: 'Connect a verified Firebase Cloud account before uploading files to Firebase Storage.',
    };
  }

  try {
    const buf = await params.file.arrayBuffer();
    let sha256Hash = '';
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buf);
      sha256Hash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } else {
      sha256Hash = await computeSha256Client(await params.file.text());
    }
    const safeClient = cleanWorkspaceId(params.clientCode || 'COMMON');
    const safeFy = cleanWorkspaceId(params.fy || '2026-27');
    const safeSuiteId: SuiteId = params.suiteId || 'utilities';
    const safeFile = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `clientDocs/${uid}/${safeClient}/${safeFy}/${safeSuiteId}/${Date.now()}_${safeFile}`;
    const storageRef = ref(storage, storagePath);

    await uploadBytes(storageRef, params.file, {
      contentType: params.file.type || 'application/octet-stream',
      customMetadata: {
        sha256Hash,
        clientCode: safeClient,
        fy: safeFy,
        suiteId: safeSuiteId,
        uploadedBy: params.actor,
      },
    });
    const downloadUrl = await getDownloadURL(storageRef);
    const meta: FirebaseStorageFileMeta = {
      id: `st-${Date.now().toString(36)}`,
      storagePath,
      downloadUrl,
      clientCode: params.clientCode,
      fy: params.fy,
      suiteId: safeSuiteId,
      fileName: params.file.name,
      contentType: params.file.type || 'application/octet-stream',
      sizeBytes: params.file.size,
      sha256Hash,
      uploadedBy: params.actor,
      uploadedAt: new Date().toISOString(),
      syncStatus: 'Synced',
    };
    return { success: true, meta };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Firebase Storage upload failed.' };
  }
}

export function markSyncedQueueItems(queue: SyncQueueItem[], syncedGlobalIds: Set<string>): SyncQueueItem[] {
  return queue.map((q) =>
    syncedGlobalIds.has(q.globalId)
      ? { ...q, syncStatus: 'Synced', lastModifiedDate: new Date().toISOString() }
      : q
  );
}

export async function fetchServerCloudSyncSummary(): Promise<{
  success: boolean;
  pendingQueueCount?: number;
  failedQueueCount?: number;
  openConflictsCount?: number;
  appCheckConfigured?: boolean;
}> {
  try {
    const res = await fetch('/api/cloud-sync/summary', {
      credentials: 'include',
      headers: buildAuthHeaders({ Accept: 'application/json' }),
    });
    if (!res.ok) return { success: false };
    return await res.json();
  } catch {
    return { success: false };
  }
}
