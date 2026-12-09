import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { AppState, AppUser, GovernanceAuditLogEntry, UserDashboardConfig } from '../types';
import {
  getAllocatedSuiteIds,
  resolveUserAccountStatus,
  resolveUserDashboardConfig,
} from '../utils/accessGovernanceEngine';
import { clampString, deriveSafeCloudId } from '../utils/payrollCloudHelpers';
import { ensureUserPrivateProfile } from './payrollCloudSync';

export function getGovernanceWorkspaceId(ownerUid: string): string {
  const cleanUid = deriveSafeCloudId(ownerUid, 'usr').slice(0, 32);
  return deriveSafeCloudId(`gov_${cleanUid}`, 'gov');
}

function toSafeJson(obj: unknown, maxLen = 23500): string {
  const raw = JSON.stringify(obj ?? {});
  return raw.length <= maxLen ? raw : raw.slice(0, maxLen);
}

export async function pushGovernanceWorkspaceToCloud(params: {
  state: AppState;
  actor: AppUser;
  auditLogs?: GovernanceAuditLogEntry[];
}): Promise<{
  workspaceId: string;
  syncedUsers: number;
  syncedConfigs: number;
  syncedTemplates: number;
  syncedAuditLogs: number;
  syncRevision: number;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with a verified Google account to sync Governance & Dashboards to Cloud.');
  }
  await ensureUserPrivateProfile(user);

  const workspaceId = getGovernanceWorkspaceId(user.uid);
  const wsPath = `governanceWorkspaces/${workspaceId}`;
  const wsRef = doc(db, 'governanceWorkspaces', workspaceId);

  let wsExists = false;
  let nextRevision = 1;
  try {
    const snap = await getDoc(wsRef);
    if (snap.exists()) {
      wsExists = true;
      nextRevision = Number(snap.data()?.syncRevision || 0) + 1;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }

  const users = params.state.appUsers || [];
  const templates = params.state.dashboardTemplates || [];
  const activeUsers = users.filter((u) => resolveUserAccountStatus(u) === 'Active' && u.active).length;

  const existingProfileIds = new Set<string>();
  const existingConfigIds = new Set<string>();
  const existingTemplateIds = new Set<string>();
  const existingAuditIds = new Set<string>();

  try {
    const [profSnap, cfgSnap, tplSnap, audSnap] = await Promise.all([
      getDocs(query(collection(db, 'governanceWorkspaces', workspaceId, 'userGovernanceProfiles'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'governanceWorkspaces', workspaceId, 'dashboardConfigs'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'governanceWorkspaces', workspaceId, 'dashboardTemplates'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'governanceWorkspaces', workspaceId, 'governanceAuditLogs'), where('ownerId', '==', user.uid))),
    ]);
    profSnap.forEach((d) => existingProfileIds.add(d.id));
    cfgSnap.forEach((d) => existingConfigIds.add(d.id));
    tplSnap.forEach((d) => existingTemplateIds.add(d.id));
    audSnap.forEach((d) => existingAuditIds.add(d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, wsPath);
  }

  const batches: Array<{ commit: () => Promise<void> }> = [];
  let currentBatch = writeBatch(db);
  let opCount = 0;

  const enqueueOp = (applyFn: (batch: ReturnType<typeof writeBatch>) => void) => {
    if (opCount >= 380) {
      const finished = currentBatch;
      batches.push({ commit: () => finished.commit() });
      currentBatch = writeBatch(db);
      opCount = 0;
    }
    applyFn(currentBatch);
    opCount += 1;
  };

  // Parent workspace document FIRST (so governanceWorkspaceExistsForWrite passes atomically)
  enqueueOp((batch) => {
    const baseFields = {
      firmName: clampString(params.state.firm?.name || 'TaxMaster Pro Practice', 160),
      syncRevision: nextRevision,
      totalUsers: users.length,
      activeUsers,
      templateCount: templates.length,
      updatedBy: clampString(params.actor?.name || user.displayName || 'Administrator', 120),
    };
    if (!wsExists) {
      batch.set(wsRef, {
        ownerId: user.uid,
        workspaceId,
        ...baseFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(wsRef, {
        ...baseFields,
        updatedAt: serverTimestamp(),
      });
    }
  });

  // Never include passwords/hashes in userGovernanceProfiles (Pillar 6)
  for (const op of users) {
    const safeUserId = deriveSafeCloudId(op.id, 'usr');
    const safeConfigId = deriveSafeCloudId(op.dashboardConfigId || `dcfg_${safeUserId}`, 'dcfg');
    const allocatedCount = getAllocatedSuiteIds(op).length;
    const profRef = doc(db, 'governanceWorkspaces', workspaceId, 'userGovernanceProfiles', safeUserId);
    const profBody = {
      username: clampString(op.username || op.email || safeUserId, 80),
      displayName: clampString(op.name || 'Operator', 140),
      role: (['Super Admin', 'Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'].includes(op.role)
        ? op.role
        : 'Staff') as AppUser['role'],
      accountStatus: resolveUserAccountStatus(op),
      authVersion: Math.max(1, Math.floor(Number(op.authVersion || 1))),
      allocatedSuitesCount: Math.max(0, allocatedCount),
      clientAllocationMode: op.clientAllocation?.mode || 'selected',
      dashboardConfigId: safeConfigId,
      dashboardConfigVersion: Math.max(1, Math.floor(Number(op.dashboardConfigVersion || 1))),
    };

    if (!existingProfileIds.has(safeUserId)) {
      enqueueOp((batch) => {
        batch.set(profRef, {
          ownerId: user.uid,
          workspaceId,
          userId: safeUserId,
          ...profBody,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(profRef, {
          ...profBody,
          updatedAt: serverTimestamp(),
        });
      });
    }

    const cfg: UserDashboardConfig = resolveUserDashboardConfig(op, params.state);
    const cfgRef = doc(db, 'governanceWorkspaces', workspaceId, 'dashboardConfigs', safeConfigId);
    const cfgBody = {
      version: Math.max(1, Math.floor(Number(cfg.version || 1))),
      status: (cfg.status === 'Draft' ? 'Draft' : 'Published') as 'Draft' | 'Published',
      layoutPreset: (['executive', 'compact', 'compliance_focus', 'custom'].includes(cfg.layoutPreset)
        ? cfg.layoutPreset
        : 'compact') as UserDashboardConfig['layoutPreset'],
      notificationScope: (['all_firm', 'allocated_suites_only', 'assigned_clients_only'].includes(
        cfg.notificationScope
      )
        ? cfg.notificationScope
        : 'allocated_suites_only') as UserDashboardConfig['notificationScope'],
      configJson: toSafeJson(cfg, 23500),
      updatedBy: clampString(cfg.updatedBy || params.actor?.name || 'Administrator', 120),
    };

    if (!existingConfigIds.has(safeConfigId)) {
      enqueueOp((batch) => {
        batch.set(cfgRef, {
          ownerId: user.uid,
          workspaceId,
          configId: safeConfigId,
          userId: safeUserId,
          ...cfgBody,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(cfgRef, {
          ...cfgBody,
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  for (const tpl of templates) {
    const safeTplId = deriveSafeCloudId(tpl.id, 'tpl');
    const tplRef = doc(db, 'governanceWorkspaces', workspaceId, 'dashboardTemplates', safeTplId);
    const roleCategory = (['Super Admin', 'Admin', 'Manager', 'Team Leader', 'Articles'].includes(
      tpl.roleCategory
    )
      ? tpl.roleCategory
      : 'Articles') as 'Super Admin' | 'Admin' | 'Manager' | 'Team Leader' | 'Articles';
    const tplBody = {
      name: clampString(tpl.name || 'Role Template', 120),
      roleCategory,
      isSystemDefault: Boolean(tpl.isSystemDefault),
      templateJson: toSafeJson(tpl, 23500),
    };

    if (!existingTemplateIds.has(safeTplId)) {
      enqueueOp((batch) => {
        batch.set(tplRef, {
          ownerId: user.uid,
          workspaceId,
          templateId: safeTplId,
          ...tplBody,
          createdBy: clampString(tpl.createdBy || 'System', 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(tplRef, {
          ...tplBody,
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  // Append-only governance audit logs (new entries only; updates forbidden by rules)
  const logsToSync = (params.auditLogs || params.state.governanceAuditLogs || []).slice(0, 40);
  let syncedAuditCount = 0;
  for (const entry of logsToSync) {
    const safeLogId = deriveSafeCloudId(entry.id, 'gov');
    if (existingAuditIds.has(safeLogId)) continue;
    syncedAuditCount += 1;
    const logRef = doc(db, 'governanceWorkspaces', workspaceId, 'governanceAuditLogs', safeLogId);
    enqueueOp((batch) => {
      batch.set(logRef, {
        ownerId: user.uid,
        workspaceId,
        logId: safeLogId,
        actorId: clampString(entry.actorId || 'system', 128),
        actorName: clampString(entry.actorName || 'Administrator', 120),
        actorRole: clampString(entry.actorRole || 'Admin', 48),
        ...(entry.targetUserId ? { targetUserId: clampString(entry.targetUserId, 128) } : {}),
        category: clampString(entry.category || 'User Lifecycle', 48),
        action: clampString(entry.action || 'GOVERNANCE_UPDATE', 80),
        summary: clampString(entry.summary || 'Updated access governance policy', 600),
        timestampIso: clampString(entry.timestamp || new Date().toISOString(), 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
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
    syncedUsers: users.length,
    syncedConfigs: users.length,
    syncedTemplates: templates.length,
    syncedAuditLogs: syncedAuditCount,
    syncRevision: nextRevision,
  };
}
