import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AiActivityAuditLog,
  AiAssignment,
  AiAuditException,
  AiWorkingPaper,
  AiWorkforcePolicy,
  CalculationTrace,
} from '../types';
import {
  buildCloudAiAssignmentFields,
  buildCloudAiAuditLogFields,
  buildCloudAiCalcTraceFields,
  buildCloudAiExceptionFields,
  buildCloudAiPolicyFields,
  buildCloudAiWorkingPaperFields,
  buildCloudAiWorkforceWorkspaceFields,
  getAiWorkforceWorkspaceId,
} from '../utils/aiWorkforceCloudHelpers';
import {
  fetchAiAssignmentDetailApi,
  fetchAiAssignmentsApi,
  fetchAiWorkforceAuditLogsApi,
  fetchAiWorkforceStatusApi,
} from '../utils/sync';
import { ensureUserPrivateProfile } from './payrollCloudSync';

export interface AiWorkforceCloudSyncResult {
  workspaceId: string;
  syncedAssignments: number;
  syncedWorkingPapers: number;
  syncedExceptions: number;
  syncedCalcTraces: number;
  syncedAuditLogs: number;
  syncedPolicy: boolean;
}

export async function pushAiWorkforceWorkspaceToCloud(params: {
  firmName: string;
  actorName: string;
  policy?: AiWorkforcePolicy | null;
  assignments: AiAssignment[];
  workingPapers: AiWorkingPaper[];
  exceptions: AiAuditException[];
  calcTraces: CalculationTrace[];
  auditLogs: AiActivityAuditLog[];
}): Promise<AiWorkforceCloudSyncResult> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with a verified Google account to sync CA360 AI Workforce to Cloud.');
  }

  await ensureUserPrivateProfile(user);

  const workspaceId = getAiWorkforceWorkspaceId(user.uid);
  const wsPath = `aiWorkforceWorkspaces/${workspaceId}`;
  const wsRef = doc(db, 'aiWorkforceWorkspaces', workspaceId);

  let wsExists = false;
  try {
    const snap = await getDoc(wsRef);
    wsExists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }

  const existingAssignmentIds = new Set<string>();
  const existingWpIds = new Set<string>();
  const existingExIds = new Set<string>();
  const existingTraceIds = new Set<string>();
  const existingAuditIds = new Set<string>();
  const existingPolicyIds = new Set<string>();

  try {
    const [asgSnap, wpSnap, exSnap, trSnap, logSnap, polSnap] = await Promise.all([
      getDocs(query(collection(db, 'aiWorkforceWorkspaces', workspaceId, 'assignments'), where('ownerId', '==', user.uid), limit(250))),
      getDocs(query(collection(db, 'aiWorkforceWorkspaces', workspaceId, 'workingPapers'), where('ownerId', '==', user.uid), limit(250))),
      getDocs(query(collection(db, 'aiWorkforceWorkspaces', workspaceId, 'exceptions'), where('ownerId', '==', user.uid), limit(250))),
      getDocs(query(collection(db, 'aiWorkforceWorkspaces', workspaceId, 'calcTraces'), where('ownerId', '==', user.uid), limit(250))),
      getDocs(query(collection(db, 'aiWorkforceWorkspaces', workspaceId, 'auditLogs'), where('ownerId', '==', user.uid), limit(250))),
      getDocs(query(collection(db, 'aiWorkforceWorkspaces', workspaceId, 'policies'), where('ownerId', '==', user.uid), limit(20))),
    ]);
    asgSnap.forEach((d) => existingAssignmentIds.add(d.id));
    wpSnap.forEach((d) => existingWpIds.add(d.id));
    exSnap.forEach((d) => existingExIds.add(d.id));
    trSnap.forEach((d) => existingTraceIds.add(d.id));
    logSnap.forEach((d) => existingAuditIds.add(d.id));
    polSnap.forEach((d) => existingPolicyIds.add(d.id));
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

  const openExceptionsCount = params.exceptions.filter(
    (e) => e.resolutionStatus === 'Open' || e.resolutionStatus === 'Under Review'
  ).length;

  const wsFields = buildCloudAiWorkforceWorkspaceFields({
    ownerId: user.uid,
    workspaceId,
    firmName: params.firmName,
    assignmentsCount: params.assignments.length,
    workingPapersCount: params.workingPapers.length,
    openExceptionsCount,
    updatedBy: params.actorName || user.displayName || 'Partner',
  });

  // Parent workspace document FIRST (so aiWorkforceWorkspaceExistsForWrite passes atomically)
  enqueueOp((batch) => {
    if (!wsExists) {
      batch.set(wsRef, {
        ...wsFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(wsRef, {
        firmName: wsFields.firmName,
        assignmentsCount: wsFields.assignmentsCount,
        workingPapersCount: wsFields.workingPapersCount,
        openExceptionsCount: wsFields.openExceptionsCount,
        updatedBy: wsFields.updatedBy,
        updatedAt: serverTimestamp(),
      });
    }
  });

  const assignmentsSlice = params.assignments.slice(0, 60);
  for (const asg of assignmentsSlice) {
    const { assignmentId, payload } = buildCloudAiAssignmentFields(asg, user.uid, workspaceId);
    const ref = doc(db, 'aiWorkforceWorkspaces', workspaceId, 'assignments', assignmentId);
    if (!existingAssignmentIds.has(assignmentId)) {
      enqueueOp((batch) => {
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(ref, {
          clientName: payload.clientName,
          governingItAct: payload.governingItAct,
          status: payload.status,
          approvalStage: payload.approvalStage,
          summaryMarkdown: payload.summaryMarkdown,
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  const wpSlice = params.workingPapers.slice(0, 100);
  for (const wp of wpSlice) {
    const { workingPaperId, payload } = buildCloudAiWorkingPaperFields(wp, user.uid, workspaceId);
    const ref = doc(db, 'aiWorkforceWorkspaces', workspaceId, 'workingPapers', workingPaperId);
    if (!existingWpIds.has(workingPaperId)) {
      enqueueOp((batch) => {
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(ref, {
          title: payload.title,
          approvalStage: payload.approvalStage,
          findingsSummary: payload.findingsSummary,
          ...(payload.authorizedBy !== undefined ? { authorizedBy: payload.authorizedBy } : {}),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  const exSlice = params.exceptions.slice(0, 120);
  for (const ex of exSlice) {
    const { exceptionId, payload } = buildCloudAiExceptionFields(ex, user.uid, workspaceId);
    const ref = doc(db, 'aiWorkforceWorkspaces', workspaceId, 'exceptions', exceptionId);
    if (!existingExIds.has(exceptionId)) {
      enqueueOp((batch) => {
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(ref, {
          title: payload.title,
          riskLevel: payload.riskLevel,
          exposureAmount: payload.exposureAmount,
          resolutionStatus: payload.resolutionStatus,
          ...(payload.resolvedBy !== undefined ? { resolvedBy: payload.resolvedBy } : {}),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  const trSlice = params.calcTraces.slice(0, 120);
  for (const tr of trSlice) {
    const { traceId, payload } = buildCloudAiCalcTraceFields(tr, user.uid, workspaceId);
    const ref = doc(db, 'aiWorkforceWorkspaces', workspaceId, 'calcTraces', traceId);
    if (!existingTraceIds.has(traceId)) {
      enqueueOp((batch) => {
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(ref, {
          governingAct: payload.governingAct,
          statutoryProvision: payload.statutoryProvision,
          validatedByQualityControl: payload.validatedByQualityControl,
          traceJson: payload.traceJson,
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  // Append-only auditLogs (updates/deletes forbidden by rules)
  let syncedAuditLogs = 0;
  for (const log of params.auditLogs.slice(0, 60)) {
    const { logId, payload } = buildCloudAiAuditLogFields(log, user.uid, workspaceId);
    if (existingAuditIds.has(logId)) continue;
    syncedAuditLogs += 1;
    const ref = doc(db, 'aiWorkforceWorkspaces', workspaceId, 'auditLogs', logId);
    enqueueOp((batch) => {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  let syncedPolicy = false;
  if (params.policy) {
    const { policyId, payload } = buildCloudAiPolicyFields(params.policy, user.uid, workspaceId);
    const polRef = doc(db, 'aiWorkforceWorkspaces', workspaceId, 'policies', policyId);
    syncedPolicy = true;
    if (!existingPolicyIds.has(policyId)) {
      enqueueOp((batch) => {
        batch.set(polRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(polRef, {
          defaultMaxAutonomyLevel: payload.defaultMaxAutonomyLevel,
          requirePartnerStage4SignOff: payload.requirePartnerStage4SignOff,
          redactPiiBeforeModel: payload.redactPiiBeforeModel,
          dailyFirmTokenBudget: payload.dailyFirmTokenBudget,
          updatedBy: payload.updatedBy,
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
    syncedAssignments: assignmentsSlice.length,
    syncedWorkingPapers: wpSlice.length,
    syncedExceptions: exSlice.length,
    syncedCalcTraces: trSlice.length,
    syncedAuditLogs,
    syncedPolicy,
  };
}

export async function syncLiveAiWorkforceToCloud(params: {
  firmName: string;
  actorName: string;
  policyOverride?: AiWorkforcePolicy | null;
}): Promise<AiWorkforceCloudSyncResult> {
  const [statusRes, asgRes, logRes] = await Promise.all([
    fetchAiWorkforceStatusApi(),
    fetchAiAssignmentsApi(),
    fetchAiWorkforceAuditLogsApi(60),
  ]);

  const assignments = (asgRes.success && Array.isArray(asgRes.assignments) ? asgRes.assignments : []).slice(0, 40);
  const details = await Promise.all(
    assignments.slice(0, 25).map((a) => fetchAiAssignmentDetailApi(a.id))
  );

  const workingPapers: AiWorkingPaper[] = [];
  const exceptions: AiAuditException[] = [];
  const calcTraces: CalculationTrace[] = [];

  for (const det of details) {
    if (!det.success) continue;
    if (Array.isArray(det.workingPapers)) workingPapers.push(...det.workingPapers);
    if (Array.isArray(det.exceptions)) exceptions.push(...det.exceptions);
    if (Array.isArray(det.traces)) calcTraces.push(...det.traces);
  }

  return pushAiWorkforceWorkspaceToCloud({
    firmName: params.firmName,
    actorName: params.actorName,
    policy: params.policyOverride || statusRes.policy || null,
    assignments,
    workingPapers,
    exceptions,
    calcTraces,
    auditLogs: logRes.success && Array.isArray(logRes.logs) ? logRes.logs : [],
  });
}
