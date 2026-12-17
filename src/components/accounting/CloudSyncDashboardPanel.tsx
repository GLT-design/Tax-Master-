import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  auth,
  getCloudCapabilityStatus,
  googleProvider,
} from '../../firebase';
import {
  AppState,
  CloudDeviceSession,
  CloudSyncHistoryEntry,
  FirebaseStorageFileMeta,
  SyncConflictRecord,
} from '../../types';
import {
  EnterpriseCloudSnapshot,
  fetchServerCloudSyncSummary,
  getEnterpriseSyncWorkspaceId,
  pushEnterpriseCloudSync,
  subscribeEnterpriseSyncWorkspace,
  uploadFileToFirebaseStorage,
} from '../../services/enterpriseCloudSync';
import {
  createSyncHistoryEntry,
  enqueueSyncOperation,
  resolveSyncConflictRecord,
} from '../../utils/cloudSyncEngine';
import { useUiFeedback } from '../UiFeedback';
import { fmtD, uid } from '../../utils/tds';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  FileUp,
  FolderOpen,
  History,
  Laptop,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface CloudSyncDashboardPanelProps {
  state: AppState;
  actorName: string;
  onUpdateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

export const CloudSyncDashboardPanel: React.FC<CloudSyncDashboardPanelProps> = ({
  state,
  actorName,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const [fbUser, setFbUser] = useState(auth.currentUser);
  const [liveSnapshot, setLiveSnapshot] = useState<EnterpriseCloudSnapshot | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [appCheckConfigured, setAppCheckConfigured] = useState(false);
  const [uploadSuite, setUploadSuite] = useState<AppState['ui']['suite']>('accounting');

  const workspaceId = getEnterpriseSyncWorkspaceId(state);
  const activeClient = state.ui?.client || state.clients?.[0]?.code || 'COMMON';
  const activeFy = state.ui?.fy || '2026-27';

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => setFbUser(u));
    void fetchServerCloudSyncSummary().then((s) => {
      if (s.success && typeof s.appCheckConfigured === 'boolean') {
        setAppCheckConfigured(s.appCheckConfigured);
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!fbUser?.emailVerified) {
      setLiveSnapshot(null);
      return;
    }
    const unsub = subscribeEnterpriseSyncWorkspace(
      workspaceId,
      (snap) => setLiveSnapshot(snap),
      () => {
        // silent fallback if workspace doc hasn't been created yet
      }
    );
    return () => unsub();
  }, [fbUser?.uid, fbUser?.emailVerified, workspaceId]);

  const capabilities = getCloudCapabilityStatus(appCheckConfigured);
  const queue = state.cloudSyncQueue || [];
  const conflicts = state.cloudSyncConflicts || [];
  const history = state.cloudSyncHistory || [];
  const storageIndex = state.cloudStorageIndex || [];
  const deviceSessions = state.cloudDeviceSessions || [];

  const pendingCount = queue.filter((q) => q.syncStatus === 'Pending').length;
  const failedCount = queue.filter((q) => q.syncStatus === 'Failed').length;
  const openConflicts = conflicts.filter((c) => c.status === 'Open');

  const handleConnectGoogle = async () => {
    try {
      const res = await signInWithPopup(auth, googleProvider);
      const session: CloudDeviceSession = {
        id: `dev-${Date.now().toString(36)}`,
        deviceLabel: navigator.platform || 'Web Workstation',
        browserInfo: navigator.userAgent.slice(0, 64),
        userEmail: res.user.email || actorName,
        authProvider: 'Google',
        lastHeartbeatAt: new Date().toISOString(),
        online: true,
        syncRevision: (history.length || 0) + 1,
      };
      onUpdateState(
        (prev) => ({
          ...prev,
          cloudDeviceSessions: [session, ...(prev.cloudDeviceSessions || [])].slice(0, 20),
        }),
        `Connected Firebase Cloud via Google (${res.user.email})`
      );
      notify(`Firebase Cloud connected as ${res.user.email}`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Google Cloud sign-in cancelled.', 'warning');
    }
  };

  const handleDisconnectFirebase = async () => {
    await signOut(auth);
    notify('Disconnected Firebase Cloud session on this device.', 'info');
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      // Queue current workspace delta idempotently before pushing
      let nextQueue = [...queue];
      const enq = enqueueSyncOperation(nextQueue, {
        globalId: `ws-${workspaceId}-${activeClient}`,
        entityType: 'WorkspaceSnapshot',
        entityLabel: `${activeClient} (${activeFy}) Full State Snapshot`,
        clientId: activeClient,
        organizationId: workspaceId,
        sourceSuite: 'cloud_sync',
        operation: 'UPDATE',
        actor: actorName,
        payload: {
          clients: (state.clients || []).length,
          vouchers: (state.accountingVouchers || []).length,
          gst: (state.gstReturns || []).length,
          tds: (state.records || []).length,
        },
        versionNumber: (history.length || 0) + 1,
      });
      nextQueue = enq.queue;

      const pushRes = await pushEnterpriseCloudSync(
        { ...state, cloudSyncQueue: nextQueue },
        actorName,
        'Manual Sync'
      );

      onUpdateState((prev) => {
        const updatedQueue = pushRes.success
          ? nextQueue.map((q) => (q.syncStatus === 'Pending' ? { ...q, syncStatus: 'Synced' as const } : q))
          : nextQueue;
        return {
          ...prev,
          cloudSyncQueue: updatedQueue,
          cloudSyncHistory: [pushRes.historyEntry, ...(prev.cloudSyncHistory || [])].slice(0, 100),
        };
      }, `Cloud Sync (${pushRes.success ? 'Success' : 'Failed'}): ${pushRes.historyEntry.summary}`);

      if (pushRes.success) {
        notify(`Cloud Sync completed (${pushRes.recordsSynced} document writes).`, 'success');
      } else {
        notify(pushRes.error || 'Cloud Sync requires verified Firebase authentication.', 'warning');
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleStorageUpload = async (file: File) => {
    setUploading(true);
    try {
      const res = await uploadFileToFirebaseStorage({
        file,
        clientCode: activeClient,
        fy: activeFy,
        suiteId: uploadSuite,
        actor: actorName,
      });
      if (!res.success || !res.meta) {
        notify(res.error || 'Firebase Storage upload failed.', 'error');
        return;
      }
      const rawBytes = new Uint8Array(await file.arrayBuffer());
      const hist: CloudSyncHistoryEntry = createSyncHistoryEntry({
        mode: 'Storage Upload',
        direction: 'Push',
        recordsProcessed: 1,
        succeededCount: 1,
        failedCount: 0,
        conflictCount: 0,
        actor: actorName,
        summary: `Uploaded ${file.name} to Firebase Storage (${res.meta.storagePath})`,
      });
      onUpdateState(
        (prev) => {
          const withCloud: AppState = {
            ...prev,
            cloudStorageIndex: [res.meta as FirebaseStorageFileMeta, ...(prev.cloudStorageIndex || [])],
            cloudSyncHistory: [hist, ...(prev.cloudSyncHistory || [])].slice(0, 100),
          };
          return registerRecognizedUploadIntoState(withCloud, {
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            bytes: rawBytes,
            originSuiteId: (uploadSuite as any) || 'utilities',
            sourceUploader: 'Firebase Storage Cloud Vault',
            clientCodeHint: activeClient && activeClient !== 'COMMON' ? activeClient : undefined,
            fyHint: activeFy,
            actorName,
            remarks: `Cloud Vault (${res.meta?.storagePath || ''})`,
          }).nextState;
        },
        `Uploaded ${file.name} to Firebase Storage`
      );
      notify(`Uploaded ${file.name} cleanly to Firebase Storage.`, 'success');
    } finally {
      setUploading(false);
    }
  };

  const handleResolveConflict = (
    conflict: SyncConflictRecord,
    resolution: 'client_wins' | 'cloud_wins' | 'manual_merge'
  ) => {
    onUpdateState((prev) => {
      const resolved = resolveSyncConflictRecord(
        prev.cloudSyncConflicts || [],
        conflict.id,
        resolution,
        actorName
      );
      const hist = createSyncHistoryEntry({
        mode: 'Conflict Resolution',
        direction: 'Bidirectional',
        recordsProcessed: 1,
        succeededCount: 1,
        failedCount: 0,
        conflictCount: 0,
        actor: actorName,
        summary: `Resolved sync conflict on ${conflict.entityLabel} using "${resolution}"`,
      });
      return {
        ...prev,
        cloudSyncConflicts: resolved,
        cloudSyncHistory: [hist, ...(prev.cloudSyncHistory || [])].slice(0, 100),
      };
    }, `Resolved sync conflict ${conflict.entityLabel} (${resolution})`);
    notify(`Conflict resolved using "${resolution}".`, 'success');
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[#881337]" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              Firebase Cloud Infrastructure &amp; Multi-Device Sync Engine
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Workspace ID: <code className="font-mono text-[#0f2145] dark:text-[#f5d061]">{workspaceId}</code> ·
            Active Client: <strong>{activeClient}</strong> · FY <strong>{activeFy}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {fbUser?.emailVerified ? (
            <>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" /> {fbUser.email}
              </span>
              <button
                type="button"
                onClick={handleDisconnectFirebase}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Disconnect Cloud
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleConnectGoogle}
                className="px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#1e3a6e] text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Cloud className="w-3.5 h-3.5" /> Connect Google Cloud
              </button>
            </>
          )}

          <button
            type="button"
            disabled={syncing}
            onClick={handleManualSync}
            className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Manual Sync Now'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 font-semibold">Firestore Cloud Revision</div>
          <div className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            #{liveSnapshot?.syncRevision ?? history.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {fbUser ? 'Real-time listener active' : 'Offline-first local cache'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 font-semibold">Pending Queue</div>
          <div className="text-xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {pendingCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Idempotent retry queue</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 font-semibold">Failed Operations</div>
          <div className="text-xl font-black font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-1">
            {failedCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Max 5 backoff retries</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 font-semibold">Open Sync Conflicts</div>
          <div className="text-xl font-black font-mono tabular-nums text-[#881337] dark:text-[#fda4af] mt-1">
            {openConflicts.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Version &amp; hash guarded</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 font-semibold">Cloud Storage Files</div>
          <div className="text-xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {storageIndex.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Client / FY / Suite indexed</div>
        </div>
      </div>

      {/* Capabilities & Auto Background Sync Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-[#881337]" /> Firebase Security &amp; Platform Capabilities
            </h3>
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={autoSyncEnabled}
                onChange={(e) => setAutoSyncEnabled(e.target.checked)}
              />
              Auto Background Sync
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">App Check Status</div>
              <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {capabilities.appCheckMode}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Security Rules Posture</div>
              <div className="font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {capabilities.securityRulesVersion} (ESLint 0 Errors)
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Offline Persistence</div>
              <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {capabilities.offlinePersistenceEnabled ? 'IndexedDB Ready' : 'Memory Only'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">FCM Push Notifications</div>
              <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {capabilities.fcmSupported ? `Supported (${capabilities.fcmPermission})` : 'Browser Unsupported'}
              </div>
            </div>
          </div>
        </div>

        {/* Firebase Storage Client/FY/Suite Upload */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" /> Firebase Storage Cloud Vault
            </h3>
            <div className="flex items-center gap-2">
              <select
                value={uploadSuite}
                onChange={(e) => setUploadSuite(e.target.value as AppState['ui']['suite'])}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="accounting">Accounting Suite</option>
                <option value="incometax">Income Tax Suite</option>
                <option value="gst">GST Suite</option>
                <option value="tds">TDS Suite</option>
                <option value="audit">Audit Suite</option>
                <option value="utilities">Client Vault</option>
              </select>
              <label className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                <FileUp className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Upload to Storage'}
                <input
                  type="file"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleStorageUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
          {storageIndex.length === 0 ? (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 text-slate-500">
              No files uploaded to Firebase Storage yet. Path structure: <code>clientDocs/{'{uid}'}/{activeClient}/{activeFy}/{uploadSuite}/...</code>
            </div>
          ) : (
            <div className="space-y-1.5">
              {storageIndex.slice(0, 10).map((f) => (
                <div key={f.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="truncate">
                    <span className="font-semibold">{f.fileName}</span>{' '}
                    <span className="text-slate-500 font-mono text-[11px]">({f.clientCode} / {f.fy} / {f.suiteId})</span>
                  </div>
                  {f.downloadUrl && (
                    <a href={f.downloadUrl} target="_blank" rel="noreferrer" className="text-[#881337] font-bold hover:underline shrink-0">
                      Open
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Conflict Queue + Active Device Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" /> Conflict Detection &amp; Resolution Queue ({openConflicts.length} Open)
          </h3>
          {conflicts.length === 0 ? (
            <p className="text-slate-500">Zero sync conflicts detected. Idempotency keys and version numbers are clean.</p>
          ) : (
            <div className="space-y-2">
              {conflicts.slice(0, 10).map((c) => (
                <div key={c.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{c.entityLabel} ({c.clientCode})</span>
                    <span className="font-mono text-[11px] font-semibold">
                      Local v{c.localVersion} vs Cloud v{c.cloudVersion} · {c.status}
                    </span>
                  </div>
                  {c.status === 'Open' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => handleResolveConflict(c, 'client_wins')} className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-semibold cursor-pointer">
                        Keep Local (Client Wins)
                      </button>
                      <button type="button" onClick={() => handleResolveConflict(c, 'cloud_wins')} className="px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold cursor-pointer">
                        Accept Cloud
                      </button>
                      <button type="button" onClick={() => handleResolveConflict(c, 'manual_merge')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer">
                        Mark Manual Merge
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Laptop className="w-4 h-4 text-[#881337]" /> Multi-Device Sync Sessions ({deviceSessions.length})
          </h3>
          {deviceSessions.length === 0 ? (
            <p className="text-slate-500">Connect Google or Microsoft Cloud on this workstation to register an active multi-device session.</p>
          ) : (
            <div className="space-y-2">
              {deviceSessions.map((d) => (
                <div key={d.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{d.userEmail} ({d.authProvider})</div>
                    <div className="text-[11px] text-slate-500">{d.deviceLabel} · Rev #{d.syncRevision}</div>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                    {fmtD(d.lastHeartbeatAt.slice(0, 10))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sync History Log */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
        <h3 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <History className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" /> Cloud Synchronization Audit Log
        </h3>
        {history.length === 0 ? (
          <p className="text-slate-500">No synchronization events logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Records</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Summary</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 15).map((h) => (
                  <tr key={h.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">{h.timestamp.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 pr-3 font-semibold">{h.mode}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums">{h.succeededCount}/{h.recordsProcessed}</td>
                    <td className="py-2 pr-3 font-bold">{h.status}</td>
                    <td className="py-2 text-slate-600 dark:text-slate-300">{h.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
