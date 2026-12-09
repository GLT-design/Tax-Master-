import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { AppState } from '../types';
import {
  buildCloudCopilotBriefFields,
  buildCloudEmployeeFields,
  buildCloudVaultDocFields,
  buildCloudWorkspaceFields,
  clampString,
  computePayrollDashboardMetrics,
  deriveSafeCloudId,
} from '../utils/payrollCloudHelpers';

export interface CloudEmployeeSummary {
  employeeId: string;
  empCode: string;
  fullName: string;
  designation: string;
  department: string;
  status: string;
  hasPhoto: boolean;
  qrToken: string;
  active: boolean;
  updatedAtIso?: string;
}

export interface CloudVaultDocSummary {
  docId: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  docCategory: string;
  title: string;
  fileName: string;
  verified: boolean;
  verifiedBy?: string;
  uploadedAt: string;
}

export interface CloudCopilotBriefRecord {
  briefId: string;
  topic: string;
  promptSummary: string;
  responseText: string;
  modelName: string;
  createdAtIso?: string;
}

export interface CloudWorkspaceSnapshot {
  exists: boolean;
  workspaceId: string;
  firmName?: string;
  clientCode?: string;
  fy?: string;
  syncRevision?: number;
  totalEmployees?: number;
  presentToday?: number;
  absentToday?: number;
  pendingLeaveApprovals?: number;
  pendingAttendanceApprovals?: number;
  latestMonth?: string;
  monthlyPayrollNet?: number;
  monthlyPayrollGross?: number;
  pendingPayrollApprovals?: number;
  nextStatutoryDue?: string;
  pendingStatutoryLiability?: number;
  updatedAtIso?: string;
}

export function getPayrollWorkspaceId(clientCode: string, ownerUid: string): string {
  const cleanClient = deriveSafeCloudId(clientCode || 'GENERAL', 'client');
  const cleanUid = deriveSafeCloudId(ownerUid, 'usr').slice(0, 28);
  return deriveSafeCloudId(`ws_${cleanUid}_${cleanClient}`, 'ws');
}

function formatFirestoreTimestamp(val: any): string | undefined {
  if (!val) return undefined;
  if (typeof val?.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

export function subscribeFirebaseAuthUser(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function ensureUserPrivateProfile(user: User): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Verified email address is required for Firebase Cloud Sync.');
  }
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const snap = await getDoc(ref);
    const email = clampString(user.email || `${user.uid}@local.taxmaster`, 200);
    const displayName = clampString(user.displayName || email.split('@')[0] || 'Practice Operator', 120);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function connectPayrollCloudSync(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  if (!result.user.emailVerified) {
    throw new Error('Google account email is not verified. Cloud Sync requires email verification.');
  }
  await ensureUserPrivateProfile(result.user);
  return result.user;
}

export async function disconnectPayrollCloudSync(): Promise<void> {
  await signOut(auth);
}

export async function pushPayrollWorkspaceToCloud(params: {
  state: AppState;
  clientCode: string;
  firmName: string;
}): Promise<{
  workspaceId: string;
  syncedEmployees: number;
  syncedVaultDocs: number;
  syncRevision: number;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with a verified Google account to sync Payroll & Employee Master to Cloud.');
  }

  await ensureUserPrivateProfile(user);

  const safeClient = params.clientCode || 'GENERAL';
  const workspaceId = getPayrollWorkspaceId(safeClient, user.uid);
  const wsPath = `payrollWorkspaces/${workspaceId}`;
  const wsRef = doc(db, 'payrollWorkspaces', workspaceId);

  const metrics = computePayrollDashboardMetrics(params.state);
  let nextRevision = 1;
  let wsExists = false;

  try {
    const wsSnap = await getDoc(wsRef);
    if (wsSnap.exists()) {
      wsExists = true;
      nextRevision = Number(wsSnap.data()?.syncRevision || 0) + 1;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }

  const wsFields = buildCloudWorkspaceFields({
    ownerId: user.uid,
    firmName: params.firmName || params.state.firm?.name || 'TaxMaster Pro Practice',
    clientCode: safeClient,
    fy: params.state.ui?.fy || '2026-27',
    syncRevision: nextRevision,
    totalEmployees: metrics.activeEmployees,
    presentToday: metrics.presentToday,
    absentToday: metrics.absentToday,
    pendingLeaveApprovals: metrics.pendingLeaveApps,
    pendingAttendanceApprovals: metrics.pendingAttApprovals,
    latestMonth: metrics.latestMonth,
    monthlyPayrollNet: metrics.monthlyPayrollNet,
    monthlyPayrollGross: metrics.monthlyPayrollGross,
    pendingPayrollApprovals: metrics.pendingPayrollApprovals,
    nextStatutoryDue: metrics.nextStatDueLabel,
    pendingStatutoryLiability: metrics.pendingStatAmt,
  });

  // Read existing cloud employee & doc IDs owned by user so we use create vs update accurately
  const existingEmpIds = new Set<string>();
  const existingDocIds = new Set<string>();
  const empColPath = `${wsPath}/employees`;
  const docsColPath = `${wsPath}/vaultDocs`;

  try {
    const [empSnap, docsSnap] = await Promise.all([
      getDocs(query(collection(db, 'payrollWorkspaces', workspaceId, 'employees'), where('ownerId', '==', user.uid))),
      getDocs(query(collection(db, 'payrollWorkspaces', workspaceId, 'vaultDocs'), where('ownerId', '==', user.uid))),
    ]);
    empSnap.forEach((d) => existingEmpIds.add(d.id));
    docsSnap.forEach((d) => existingDocIds.add(d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, empColPath);
  }

  const employees = params.state.payrollEmployees || [];
  const vaultDocs = params.state.payrollEmployeeDocs || [];

  // Batch writes (max 400 ops per batch for Firestore 500-op ceiling)
  type Op = () => void;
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

  // First op MUST create/update workspace so workspaceExistsForWrite() passes
  enqueueOp((batch) => {
    if (!wsExists) {
      batch.set(wsRef, {
        ...wsFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerId: _ignoredOwner, ...updatableWs } = wsFields;
      batch.update(wsRef, {
        ...updatableWs,
        updatedAt: serverTimestamp(),
      });
    }
  });

  for (const emp of employees) {
    const { employeeId, payload } = buildCloudEmployeeFields(emp, user.uid, workspaceId);
    const empRef = doc(db, 'payrollWorkspaces', workspaceId, 'employees', employeeId);
    if (!existingEmpIds.has(employeeId)) {
      enqueueOp((batch) => {
        batch.set(empRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      const {
        ownerId: _o,
        workspaceId: _w,
        employeeId: _e,
        ...updatableEmp
      } = payload;
      enqueueOp((batch) => {
        batch.update(empRef, {
          ...updatableEmp,
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  for (const d of vaultDocs) {
    const { docId, payload } = buildCloudVaultDocFields(d, user.uid, workspaceId);
    const docRef = doc(db, 'payrollWorkspaces', workspaceId, 'vaultDocs', docId);
    if (!existingDocIds.has(docId)) {
      enqueueOp((batch) => {
        batch.set(docRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      enqueueOp((batch) => {
        batch.update(docRef, {
          docCategory: payload.docCategory,
          title: payload.title,
          fileName: payload.fileName,
          verified: payload.verified,
          ...(payload.verifiedBy !== undefined ? { verifiedBy: payload.verifiedBy } : {}),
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
    syncedEmployees: employees.length,
    syncedVaultDocs: vaultDocs.length,
    syncRevision: nextRevision,
  };
}

export async function saveCopilotBriefToCloud(params: {
  state: AppState;
  clientCode: string;
  firmName: string;
  topic: string;
  promptSummary: string;
  responseText: string;
  modelName?: string;
}): Promise<{ briefId: string; workspaceId: string }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google Cloud Sync to save AI Copilot briefs.');
  }
  await ensureUserPrivateProfile(user);

  const safeClient = params.clientCode || 'GENERAL';
  const workspaceId = getPayrollWorkspaceId(safeClient, user.uid);
  const wsRef = doc(db, 'payrollWorkspaces', workspaceId);
  const briefIdRaw = `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const { briefId, payload } = buildCloudCopilotBriefFields({
    briefId: briefIdRaw,
    ownerId: user.uid,
    workspaceId,
    topic: params.topic,
    promptSummary: params.promptSummary,
    responseText: params.responseText,
    modelName: params.modelName || 'gemini-4-hydrogen',
  });

  const wsSnap = await getDoc(wsRef);
  const batch = writeBatch(db);

  if (!wsSnap.exists()) {
    const metrics = computePayrollDashboardMetrics(params.state);
    const wsFields = buildCloudWorkspaceFields({
      ownerId: user.uid,
      firmName: params.firmName || params.state.firm?.name || 'TaxMaster Pro Practice',
      clientCode: safeClient,
      fy: params.state.ui?.fy || '2026-27',
      syncRevision: 1,
      totalEmployees: metrics.activeEmployees,
      presentToday: metrics.presentToday,
      absentToday: metrics.absentToday,
      pendingLeaveApprovals: metrics.pendingLeaveApps,
      pendingAttendanceApprovals: metrics.pendingAttApprovals,
      latestMonth: metrics.latestMonth,
      monthlyPayrollNet: metrics.monthlyPayrollNet,
      monthlyPayrollGross: metrics.monthlyPayrollGross,
      pendingPayrollApprovals: metrics.pendingPayrollApprovals,
      nextStatutoryDue: metrics.nextStatDueLabel,
      pendingStatutoryLiability: metrics.pendingStatAmt,
    });
    batch.set(wsRef, {
      ...wsFields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const briefRef = doc(db, 'payrollWorkspaces', workspaceId, 'copilotBriefs', briefId);
  batch.set(briefRef, {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const path = `payrollWorkspaces/${workspaceId}/copilotBriefs/${briefId}`;
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return { briefId, workspaceId };
}

export async function deleteEmployeeFromCloud(clientCode: string, employeeRawId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const workspaceId = getPayrollWorkspaceId(clientCode || 'GENERAL', user.uid);
  const employeeId = deriveSafeCloudId(employeeRawId, 'emp');
  const path = `payrollWorkspaces/${workspaceId}/employees/${employeeId}`;
  try {
    await deleteDoc(doc(db, 'payrollWorkspaces', workspaceId, 'employees', employeeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteVaultDocFromCloud(clientCode: string, docRawId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const workspaceId = getPayrollWorkspaceId(clientCode || 'GENERAL', user.uid);
  const docId = deriveSafeCloudId(docRawId, 'doc');
  const path = `payrollWorkspaces/${workspaceId}/vaultDocs/${docId}`;
  try {
    await deleteDoc(doc(db, 'payrollWorkspaces', workspaceId, 'vaultDocs', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribePayrollCloudSync(
  clientCode: string,
  user: User | null,
  callbacks: {
    onWorkspace: (ws: CloudWorkspaceSnapshot) => void;
    onEmployees: (employees: CloudEmployeeSummary[]) => void;
    onVaultDocs: (docs: CloudVaultDocSummary[]) => void;
    onBriefs: (briefs: CloudCopilotBriefRecord[]) => void;
    onError: (structuredErrorMessage: string) => void;
  }
): () => void {
  if (!user || !user.emailVerified) {
    return () => {};
  }

  const workspaceId = getPayrollWorkspaceId(clientCode || 'GENERAL', user.uid);
  const wsPath = `payrollWorkspaces/${workspaceId}`;

  const captureSnapshotError = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped: any) {
      callbacks.onError(wrapped?.message || String(wrapped));
    }
  };

  const unsubWs = onSnapshot(
    doc(db, 'payrollWorkspaces', workspaceId),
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
        clientCode: d.clientCode,
        fy: d.fy,
        syncRevision: d.syncRevision,
        totalEmployees: d.totalEmployees,
        presentToday: d.presentToday,
        absentToday: d.absentToday,
        pendingLeaveApprovals: d.pendingLeaveApprovals,
        pendingAttendanceApprovals: d.pendingAttendanceApprovals,
        latestMonth: d.latestMonth,
        monthlyPayrollNet: d.monthlyPayrollNet,
        monthlyPayrollGross: d.monthlyPayrollGross,
        pendingPayrollApprovals: d.pendingPayrollApprovals,
        nextStatutoryDue: d.nextStatutoryDue,
        pendingStatutoryLiability: d.pendingStatutoryLiability,
        updatedAtIso: formatFirestoreTimestamp(d.updatedAt),
      });
    },
    (err) => captureSnapshotError(err, OperationType.GET, wsPath)
  );

  const empQ = query(
    collection(db, 'payrollWorkspaces', workspaceId, 'employees'),
    where('ownerId', '==', user.uid)
  );
  const unsubEmp = onSnapshot(
    empQ,
    (snap) => {
      const rows: CloudEmployeeSummary[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          employeeId: String(d.employeeId || docSnap.id),
          empCode: String(d.empCode || ''),
          fullName: String(d.fullName || ''),
          designation: String(d.designation || ''),
          department: String(d.department || ''),
          status: String(d.status || 'Active'),
          hasPhoto: Boolean(d.hasPhoto),
          qrToken: String(d.qrToken || ''),
          active: Boolean(d.active),
          updatedAtIso: formatFirestoreTimestamp(d.updatedAt),
        };
      });
      callbacks.onEmployees(rows);
    },
    (err) => captureSnapshotError(err, OperationType.LIST, `${wsPath}/employees`)
  );

  const docsQ = query(
    collection(db, 'payrollWorkspaces', workspaceId, 'vaultDocs'),
    where('ownerId', '==', user.uid)
  );
  const unsubDocs = onSnapshot(
    docsQ,
    (snap) => {
      const rows: CloudVaultDocSummary[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          docId: String(d.docId || docSnap.id),
          employeeId: String(d.employeeId || ''),
          empCode: String(d.empCode || ''),
          employeeName: String(d.employeeName || ''),
          docCategory: String(d.docCategory || ''),
          title: String(d.title || ''),
          fileName: String(d.fileName || ''),
          verified: Boolean(d.verified),
          verifiedBy: d.verifiedBy ? String(d.verifiedBy) : undefined,
          uploadedAt: String(d.uploadedAt || ''),
        };
      });
      callbacks.onVaultDocs(rows);
    },
    (err) => captureSnapshotError(err, OperationType.LIST, `${wsPath}/vaultDocs`)
  );

  const briefsQ = query(
    collection(db, 'payrollWorkspaces', workspaceId, 'copilotBriefs'),
    where('ownerId', '==', user.uid)
  );
  const unsubBriefs = onSnapshot(
    briefsQ,
    (snap) => {
      const rows: CloudCopilotBriefRecord[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            briefId: String(d.briefId || docSnap.id),
            topic: String(d.topic || ''),
            promptSummary: String(d.promptSummary || ''),
            responseText: String(d.responseText || ''),
            modelName: String(d.modelName || 'gemini-4-hydrogen'),
            createdAtIso: formatFirestoreTimestamp(d.createdAt),
          };
        })
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
      callbacks.onBriefs(rows);
    },
    (err) => captureSnapshotError(err, OperationType.LIST, `${wsPath}/copilotBriefs`)
  );

  return () => {
    unsubWs();
    unsubEmp();
    unsubDocs();
    unsubBriefs();
  };
}
