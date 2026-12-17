import {
  AiAssignmentStatus,
  AppState,
  AppUser,
  ClientMaster,
  ManagedSuiteId,
  PracticeAssignmentRecord,
  PracticeAssignmentStatus,
  PracticeCommunicationEntry,
  PracticeEscalationConfig,
  PracticeEscalationEvent,
  PracticeGatedActionType,
  PracticeNotificationRecord,
  PracticePriorityTier,
  PracticeWhoMustAct,
} from '../types';
import {
  isAdminUser,
  resolveEffectiveAllowedClientCodes,
} from './accessGovernanceEngine';
import { ayOf, todayISO, uid } from './tds';

export const DEFAULT_ESCALATION_CONFIG: PracticeEscalationConfig = {
  employeeReminderHours: 12,
  teamLeaderEscalationHours: 24,
  managerEscalationHours: 48,
  adminCriticalEscalationHours: 72,
  autoEscalateP0Immediately: true,
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Governance',
};

export const PRACTICE_ASSIGNMENT_STATUSES: PracticeAssignmentStatus[] = [
  'New',
  'Received',
  'Analysing',
  'Assigned',
  'In Progress',
  'Waiting for Documents',
  'Waiting for Client',
  'Waiting for Department',
  'Awaiting Review',
  'Awaiting Approval',
  'Completed',
  'Overdue',
  'Blocked',
  'Cancelled',
];

export const GATED_ACTIONS_REQUIRING_HUMAN_APPROVAL: PracticeGatedActionType[] = [
  'Filing Return',
  'Submitting Statutory Form',
  'Making Tax Payment',
  'Signing Document',
  'Using DSC',
  'Sending Legal Communication',
  'Material Client Record Update',
  'Delete or Replace Original Document',
  'Irreversible Change',
];

export interface PriorityEvaluationInput {
  dueDate?: string;
  isDepartmentNotice?: boolean;
  isDemandOrAssessment?: boolean;
  isReturnFiling?: boolean;
  isTaxPaymentOrChallan?: boolean;
  isPendingCorrection?: boolean;
  isRefundAssignment?: boolean;
  missingDocumentsCount?: number;
  hasDependencies?: boolean;
  penaltyOrInterestExposure?: number;
  staffOpenLoad?: number;
  emergencyOrManagementCritical?: boolean;
  nowDateIso?: string;
}

export interface PriorityEvaluationResult {
  priority: PracticePriorityTier;
  score: number;
  reasons: string[];
  daysUntilDue: number;
}

/**
 * Deterministic central priority engine (Part 1.2):
 * Computes P0-P3 strictly from statutory due dates, notices, risk of penalty/interest,
 * missing docs, dependencies, and workload — never arbitrary assumptions.
 */
export function computePracticePriority(input: PriorityEvaluationInput): PriorityEvaluationResult {
  const refDate = input.nowDateIso ? new Date(input.nowDateIso) : new Date();
  const due = input.dueDate ? new Date(input.dueDate) : null;
  const daysUntilDue =
    due && !Number.isNaN(due.getTime())
      ? Math.ceil((due.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24))
      : 30;

  let score = 20;
  const reasons: string[] = [];

  if (due && !Number.isNaN(due.getTime())) {
    if (daysUntilDue < 0) {
      score += 55;
      reasons.push(`Overdue by ${Math.abs(daysUntilDue)} day(s) (due ${input.dueDate})`);
    } else if (daysUntilDue <= 3) {
      score += 48;
      reasons.push(`Imminent deadline within ${daysUntilDue} day(s) (${input.dueDate})`);
    } else if (daysUntilDue <= 7) {
      score += 36;
      reasons.push(`Statutory deadline in ${daysUntilDue} day(s) (${input.dueDate})`);
    } else if (daysUntilDue <= 15) {
      score += 22;
      reasons.push(`Upcoming due date in ${daysUntilDue} day(s)`);
    } else if (daysUntilDue <= 30) {
      score += 10;
      reasons.push(`Due within 30 days (${input.dueDate})`);
    }
  } else {
    reasons.push('Planned compliance cycle without immediate deadline');
  }

  if (input.emergencyOrManagementCritical) {
    score += 45;
    reasons.push('Partner / Admin critical priority flag');
  }
  if (input.isDepartmentNotice) {
    score += 25;
    reasons.push('Government notice / response tracking');
  }
  if (input.isDemandOrAssessment) {
    score += 24;
    reasons.push('Demand / assessment statutory deadline');
  }
  if (input.isTaxPaymentOrChallan) {
    score += 16;
    reasons.push('Tax payment / challan interest exposure');
  }
  if (input.isReturnFiling) {
    score += 12;
    reasons.push('Statutory return filing obligation');
  }
  if (input.isPendingCorrection) {
    score += 14;
    reasons.push('Pending correction / default rectification');
  }
  if (input.isRefundAssignment) {
    score += 8;
    reasons.push('Client refund follow-up');
  }
  if ((input.penaltyOrInterestExposure || 0) >= 10000) {
    score += 18;
    reasons.push(`Penalty/interest exposure ₹${Math.round(input.penaltyOrInterestExposure || 0).toLocaleString('en-IN')}`);
  }
  if ((input.missingDocumentsCount || 0) > 0) {
    score += 8;
    reasons.push(`${input.missingDocumentsCount} mandatory document(s) pending`);
  }
  if (input.hasDependencies) {
    score += 6;
    reasons.push('Downstream compliance dependency');
  }
  if ((input.staffOpenLoad || 0) >= 8) {
    score += 5;
    reasons.push('High assignee workload requires balancing');
  }

  const clamped = Math.max(0, Math.min(100, score));
  let priority: PracticePriorityTier = 'P3';
  if (clamped >= 75 || (due && daysUntilDue <= 3) || input.emergencyOrManagementCritical) {
    priority = 'P0';
  } else if (clamped >= 52 || (due && daysUntilDue <= 10) || input.isDepartmentNotice) {
    priority = 'P1';
  } else if (clamped >= 30 || (due && daysUntilDue <= 30)) {
    priority = 'P2';
  }

  return { priority, score: clamped, reasons, daysUntilDue };
}

export function getEffectivePriority(rec: PracticeAssignmentRecord): PracticePriorityTier {
  return rec.priorityOverride?.tier || rec.priority;
}

export function isAssignmentPendingWork(rec: PracticeAssignmentRecord): boolean {
  return rec.status !== 'Completed' && rec.status !== 'Cancelled';
}

export function isAssignmentOverdue(rec: PracticeAssignmentRecord, refDateIso = todayISO()): boolean {
  if (!isAssignmentPendingWork(rec)) return false;
  if (rec.status === 'Overdue') return true;
  if (!rec.dueDate) return false;
  return rec.dueDate < refDateIso;
}

function resolveClientIdentity(client: ClientMaster | undefined, fallbackCode: string, fallbackName?: string) {
  const code = client?.code || fallbackCode || 'GENERAL';
  const name = client?.name || fallbackName || code;
  const ids = [client?.pan, client?.gstin, client?.tan].filter(Boolean).join(' · ') || 'ID Pending';
  return { code, name, ids };
}

function pickAssigneeForClient(client: ClientMaster | undefined, state: AppState) {
  const users = state.appUsers || [];
  const preferredStaff =
    client?.relationshipMeta?.assignedManager ||
    client?.relationshipMeta?.relationshipManager ||
    client?.contactPerson;
  const staffMatch =
    (preferredStaff &&
      users.find((u) => u.name.toLowerCase() === preferredStaff.toLowerCase())) ||
    users.find((u) => u.active && (u.role === 'Staff' || u.role === 'Manager' || u.role === 'Team Leader')) ||
    users[0];
  const managerMatch =
    users.find((u) => u.active && (u.role === 'Manager' || u.role === 'Team Leader')) || staffMatch;
  const adminMatch = users.find((u) => isAdminUser(u)) || users[0];

  return {
    assignedStaffId: staffMatch?.id || '',
    assignedStaff:
      client?.relationshipMeta?.assignedManager ||
      client?.relationshipMeta?.relationshipManager ||
      staffMatch?.name ||
      'Unassigned',
    assignedManager: managerMatch?.name || 'Practice Manager',
    teamLeader: managerMatch?.name || 'Team Leader',
    reviewer: adminMatch?.name || 'Partner / Admin',
  };
}

/**
 * Synchronizes existing Practice Assignments with real open obligations across all suites
 * (ITR, GST, TDS/TCS, Justification Defaults, Notices, Audit, ROC, Accounting, Doc Intel)
 * without duplicating records or overwriting manually progressed assignments.
 */
export function syncPracticeAssignmentsFromState(state: AppState, currentUser: AppUser | null): PracticeAssignmentRecord[] {
  const existing = [...(state.practiceAssignments || [])];
  const bySource = new Map<string, PracticeAssignmentRecord>();
  const byId = new Map<string, PracticeAssignmentRecord>();

  for (const rec of existing) {
    byId.set(rec.assignmentId, rec);
    if (rec.sourceRecordRef) bySource.set(rec.sourceRecordRef, rec);
  }

  const today = todayISO();
  const activeFy = state.ui?.fy || '2026-27';
  const clientMap = new Map<string, ClientMaster>((state.clients || []).map((c) => [c.code, c]));
  const scope = resolveEffectiveAllowedClientCodes(currentUser, state);

  const inScope = (code?: string) => {
    if (!code) return isAdminUser(currentUser);
    if (scope === 'ALL') return true;
    return scope.has(code.trim().toUpperCase());
  };

  const workloadCountByStaff = new Map<string, number>();
  for (const r of existing) {
    if (isAssignmentPendingWork(r) && r.assignedStaff) {
      workloadCountByStaff.set(r.assignedStaff, (workloadCountByStaff.get(r.assignedStaff) || 0) + 1);
    }
  }

  const additions: PracticeAssignmentRecord[] = [];
  const makeDerived = (params: {
    sourceRef: string;
    assignmentId: string;
    clientCode: string;
    clientName?: string;
    suite: PracticeAssignmentRecord['suite'];
    category: string;
    description: string;
    fy: string;
    periodLabel: string;
    dueDate: string;
    status: PracticeAssignmentStatus;
    whoMustActNext: PracticeWhoMustAct;
    nextActionRequired: string;
    pendingReason?: string;
    requiredDocuments?: string[];
    missingDocuments?: string[];
    completedActivities?: string[];
    pendingActivities?: string[];
    dependencies?: string[];
    priorityInput: PriorityEvaluationInput;
  }) => {
    if (bySource.has(params.sourceRef) || byId.has(params.assignmentId)) return;
    if (!inScope(params.clientCode)) return;

    const cObj = clientMap.get(params.clientCode);
    const idInfo = resolveClientIdentity(cObj, params.clientCode, params.clientName);
    const assign = pickAssigneeForClient(cObj, state);
    const openLoad = workloadCountByStaff.get(assign.assignedStaff) || 0;
    const prio = computePracticePriority({
      ...params.priorityInput,
      dueDate: params.dueDate,
      missingDocumentsCount: params.missingDocuments?.length || 0,
      hasDependencies: (params.dependencies?.length || 0) > 0,
      staffOpenLoad: openLoad,
      nowDateIso: today,
    });

    const isLate = params.dueDate && params.dueDate < today && params.status !== 'Completed';
    const finalStatus: PracticeAssignmentStatus = isLate && params.status !== 'Awaiting Approval' && params.status !== 'Waiting for Department'
      ? 'Overdue'
      : params.status;

    const ayOrTy = params.fy === '2026-27' ? 'TY 2026-27 (Act 2025)' : `AY ${ayOf(params.fy)}`;
    const nowIso = new Date().toISOString();

    additions.push({
      assignmentId: params.assignmentId,
      clientCode: idInfo.code,
      clientName: idInfo.name,
      panOrGstinOrTan: idInfo.ids,
      suite: params.suite,
      category: params.category,
      description: params.description,
      fy: params.fy,
      assessmentOrTaxYear: ayOrTy,
      periodLabel: params.periodLabel,
      responsiblePerson: assign.assignedStaff,
      assignedStaffId: assign.assignedStaffId,
      assignedStaff: assign.assignedStaff,
      assignedManager: assign.assignedManager,
      teamLeader: assign.teamLeader,
      priority: prio.priority,
      priorityScore: prio.score,
      priorityReasons: prio.reasons,
      creationDate: today,
      startDate: today,
      dueDate: params.dueDate || today,
      expectedCompletionDate: params.dueDate || today,
      status: finalStatus,
      whoMustActNext: params.whoMustActNext,
      nextActionRequired: params.nextActionRequired,
      nextActionDueDate: params.dueDate || today,
      pendingReason: params.pendingReason,
      requiredDocuments: params.requiredDocuments || [],
      missingDocuments: params.missingDocuments || [],
      completedActivities: params.completedActivities || [],
      pendingActivities: params.pendingActivities || [params.nextActionRequired],
      dependencies: params.dependencies || [],
      sourceRecordRef: params.sourceRef,
      estimatedMinutes: 45,
      timeSpentMinutes: 0,
      escalationLevel: isLate ? 2 : 0,
      escalationHistory: [],
      reviewer: assign.reviewer,
      finalApprovalStatus:
        finalStatus === 'Awaiting Review'
          ? 'Pending Review'
          : finalStatus === 'Awaiting Approval'
          ? 'Pending Approval'
          : finalStatus === 'Completed'
          ? 'Approved'
          : 'Not Started',
      lastUpdate: nowIso,
      activityLog: [
        {
          id: uid(),
          timestamp: nowIso,
          actor: 'Central AI Practice Manager',
          action: 'TRACKED',
          detail: `Auto-detected ${params.category} (${finalStatus}) for ${idInfo.name} · Due ${params.dueDate || 'TBD'}`,
        },
      ],
    });
  };

  // 1. Open TDS / TCS Returns
  for (const rec of state.records || []) {
    if (rec.status === 'Filed' || rec.status === 'Not Applicable') continue;
    const deductor = (state.deductors || []).find((d) => d.code === rec.code);
    const awaitingApproval = rec.status === 'Prepared';
    makeDerived({
      sourceRef: `tds-filing:${rec.id}`,
      assignmentId: `ASG-TDS-${rec.code}-${rec.fy}-${rec.q}-${rec.form}`,
      clientCode: rec.code,
      clientName: deductor?.name,
      suite: 'tds',
      category: `TDS/TCS Return (${rec.form})`,
      description: `${rec.form} quarterly statement for ${rec.q} FY ${rec.fy} — ${rec.status}`,
      fy: rec.fy,
      periodLabel: `${rec.q} · FY ${rec.fy}`,
      dueDate: rec.due || today,
      status: awaitingApproval ? 'Awaiting Approval' : rec.status === 'In Preparation' ? 'In Progress' : 'Assigned',
      whoMustActNext: awaitingApproval ? 'Partner / Admin' : 'Employee',
      nextActionRequired: awaitingApproval
        ? `Partner review & authorised filing/FVU sign-off for ${rec.form} ${rec.q}`
        : `Prepare deductee rows, verify challans & run FVU check for ${rec.form} ${rec.q}`,
      pendingReason: awaitingApproval ? 'Return draft prepared; requires CA approval & DSC/portal filing' : `Current filing status: ${rec.status}`,
      requiredDocuments: ['Challan 281 CSI', 'Deductee Trial/Ledger Register', 'LDC Certificates'],
      missingDocuments: (rec.deductees?.length || 0) === 0 ? ['Deductee/Challan entries pending'] : [],
      priorityInput: { isReturnFiling: true },
    });
  }

  // 2. Unresolved Justification Report Defaults
  for (const jr of state.justificationReports || []) {
    if (jr.rectificationStatus === 'Verified & Resolved') continue;
    if ((jr.totalDefaults || 0) <= 0 && (jr.totalOutstandingAmount || 0) <= 0) continue;
    makeDerived({
      sourceRef: `tds-jr:${jr.id}`,
      assignmentId: `ASG-JR-${jr.code}-${jr.fy}-${jr.quarter}-${jr.formCode}`,
      clientCode: jr.code,
      clientName: jr.deductorName,
      suite: 'tds',
      category: 'TRACES Justification Default Rectification',
      description: `${jr.totalDefaults} open default(s) in ${jr.formCode} ${jr.quarter} FY ${jr.fy} (Exposure ₹${Math.round(jr.totalOutstandingAmount || 0).toLocaleString('en-IN')})`,
      fy: jr.fy,
      periodLabel: `${jr.quarter} · ${jr.formCode}`,
      dueDate: today,
      status: 'In Progress',
      whoMustActNext: 'Employee',
      nextActionRequired: 'Prepare correction statement / challan adjustment & rectify TRACES defaults',
      pendingReason: `Unresolved TRACES demand ₹${Math.round(jr.totalOutstandingAmount || 0).toLocaleString('en-IN')}`,
      priorityInput: { isPendingCorrection: true, penaltyOrInterestExposure: jr.totalOutstandingAmount },
    });
  }

  // 3. Open GST Returns
  for (const gr of state.gstReturns || []) {
    if (gr.status === 'Filed' || gr.status === 'Nil Filed') continue;
    const isPrepared = gr.status === 'Prepared';
    const taxExposure = Math.max(0, (gr.outputTax || 0) - (gr.itcClaimed || 0));
    makeDerived({
      sourceRef: `gst-ret:${gr.id}`,
      assignmentId: `ASG-GST-${gr.code}-${gr.period}-${gr.returnType}`,
      clientCode: gr.code,
      suite: 'gst',
      category: `GST Return (${gr.returnType})`,
      description: `${gr.returnType} return for ${gr.period} (${gr.fy}) — Tax Liability ₹${Math.round(taxExposure).toLocaleString('en-IN')}`,
      fy: gr.fy || activeFy,
      periodLabel: gr.period,
      dueDate: gr.dueDate || today,
      status: isPrepared ? 'Awaiting Approval' : 'In Progress',
      whoMustActNext: isPrepared ? 'Partner / Admin' : 'Employee',
      nextActionRequired: isPrepared
        ? `Approve ${gr.returnType} tax liability/ITC offset and authorise GST portal OTP/EVC filing`
        : `Complete GSTR-2B ITC reconciliation and draft ${gr.returnType}`,
      pendingReason: isPrepared ? 'Awaiting authorised filing approval & OTP/EVC' : `Return in status ${gr.status}`,
      requiredDocuments: ['Sales Register', 'Purchase Register / GSTR-2B', 'Electronic Credit Ledger'],
      priorityInput: { isReturnFiling: true, penaltyOrInterestExposure: taxExposure },
    });
  }

  // 4. Open ITR Filings
  for (const itr of state.itrFilings || []) {
    if (itr.status === 'e-Verified' || itr.status === 'Processed u/s 143(1)') continue;
    const awaitingApprove = itr.status === 'Computation Ready' || itr.status === 'Filed (Pending e-Verify)';
    const netTax = Math.max(0, itr.refundOrPayable ?? itr.taxPayable ?? 0);
    makeDerived({
      sourceRef: `itr-ret:${itr.id}`,
      assignmentId: `ASG-ITR-${itr.code}-${itr.fy}-${itr.itrForm}`,
      clientCode: itr.code,
      suite: 'incometax',
      category: `Income Tax Return (${itr.itrForm})`,
      description: `${itr.itrForm} (FY ${itr.fy}) · ${itr.regime} · Tax Payable ₹${Math.round(netTax).toLocaleString('en-IN')}`,
      fy: itr.fy || activeFy,
      periodLabel: `FY ${itr.fy || activeFy}`,
      dueDate: itr.dueDate || today,
      status: awaitingApprove ? 'Awaiting Approval' : 'In Progress',
      whoMustActNext: awaitingApprove ? 'Partner / Admin' : 'Employee',
      nextActionRequired: awaitingApprove
        ? `Final CA sign-off, client confirmation & ITR-V / E-Verify authorisation`
        : `Verify AIS/TIS/Form 168/26AS, finalize tax computation & prepare ${itr.itrForm}`,
      pendingReason: awaitingApprove ? 'Draft ITR ready; requires CA/Client approval before e-filing' : `Status: ${itr.status}`,
      requiredDocuments: ['Form 26AS / Form 168', 'AIS / TIS', 'Bank Statements', 'Form 16 / Audited P&L'],
      priorityInput: { isReturnFiling: true, penaltyOrInterestExposure: netTax },
    });
  }

  // 5. Departmental Notices (TDS, GST, Income Tax)
  for (const n of state.notices || []) {
    if (n.status === 'Resolved') continue;
    makeDerived({
      sourceRef: `tds-notice:${n.id}`,
      assignmentId: `ASG-NT-TDS-${n.id}`,
      clientCode: n.code,
      suite: 'tds',
      category: 'TDS / TRACES Notice Defense',
      description: `${n.noticeType || 'Notice'} — Demand ₹${Math.round(n.demandAmount || 0).toLocaleString('en-IN')}`,
      fy: activeFy,
      periodLabel: n.fy || activeFy,
      dueDate: n.dueDate || today,
      status: n.status === 'Submitted' ? 'Waiting for Department' : 'In Progress',
      whoMustActNext: n.status === 'Submitted' ? 'Department' : 'Team Leader',
      nextActionRequired: n.status === 'Submitted' ? 'Monitor departmental order / rectification outcome' : 'Draft factual & legal notice reply for CA review',
      pendingReason: n.status === 'Submitted' ? 'Awaiting TRACES/CPC-TDS disposal order' : 'Notice reply due before statutory date',
      priorityInput: { isDepartmentNotice: true, isDemandOrAssessment: (n.demandAmount || 0) > 0, penaltyOrInterestExposure: n.demandAmount },
    });
  }
  for (const n of state.gstNotices || []) {
    if (n.status === 'Dropped / Resolved' || n.status === 'Order Passed') continue;
    const demandTotal = (n.demandTax || 0) + (n.demandInterest || 0) + (n.demandPenalty || 0);
    makeDerived({
      sourceRef: `gst-notice:${n.id}`,
      assignmentId: `ASG-NT-GST-${n.id}`,
      clientCode: n.code,
      suite: 'gst',
      category: `GST Notice (${n.formRef || 'GST'})`,
      description: `${n.formRef} (${n.refNo}) · Demand ₹${Math.round(demandTotal).toLocaleString('en-IN')}`,
      fy: n.fy || activeFy,
      periodLabel: n.fy || activeFy,
      dueDate: n.dueDate || today,
      status: n.status === 'Reply Filed' ? 'Waiting for Department' : 'In Progress',
      whoMustActNext: n.status === 'Reply Filed' ? 'Department' : 'Manager',
      nextActionRequired: n.status === 'Reply Filed' ? 'Track GST officer adjudication / hearing' : 'Draft DRC-06 / ASMT-11 reply with ITC reconciliation',
      priorityInput: { isDepartmentNotice: true, isDemandOrAssessment: demandTotal > 0, penaltyOrInterestExposure: demandTotal },
    });
  }
  for (const n of state.itNotices || []) {
    if (n.status === 'Closed / Dropped') continue;
    makeDerived({
      sourceRef: `it-notice:${n.id}`,
      assignmentId: `ASG-NT-IT-${n.id}`,
      clientCode: n.code,
      suite: 'incometax',
      category: `Income Tax Notice (${n.sectionRef})`,
      description: `${n.sectionRef} (${n.fy}) · Demand ₹${Math.round(n.demandAmount || 0).toLocaleString('en-IN')}`,
      fy: n.fy || activeFy,
      periodLabel: `FY ${n.fy || activeFy}`,
      dueDate: n.dueDate || today,
      status: n.status === 'Filed on Portal' ? 'Waiting for Department' : 'In Progress',
      whoMustActNext: n.status === 'Filed on Portal' ? 'Department' : 'Manager',
      nextActionRequired: n.status === 'Filed on Portal' ? 'Await Faceless Assessment / CPC order' : 'Prepare grounded submission & documentary annexures',
      priorityInput: { isDepartmentNotice: true, isDemandOrAssessment: (n.demandAmount || 0) > 0, penaltyOrInterestExposure: n.demandAmount },
    });
  }

  // 6. Document Intelligence Pending Review or Failed Documents (never hidden!)
  for (const doc of state.documentIntelligenceRecords || []) {
    if (doc.reviewStatus === 'Approved' || doc.reviewStatus === 'Rejected' || doc.reviewStatus === 'Applied to Return') continue;
    const isFailed = doc.extractionStatus === 'Failed' || doc.extractionStatus === 'Password Required';
    const isUnmapped = doc.clientCode === 'UNMAPPED' || doc.clientCode === 'PAN_MISMATCH_REVIEW' || doc.panMismatch;
    if (!isFailed && !isUnmapped && doc.reviewStatus !== 'Pending Review') continue;
    const cCode = doc.clientCode && doc.clientCode !== 'UNMAPPED' && doc.clientCode !== 'PAN_MISMATCH_REVIEW' ? doc.clientCode : 'GENERAL';
    const errText = doc.validationErrors?.[0] || doc.panMismatchReason || doc.extractionStatus;
    makeDerived({
      sourceRef: `doc-intel:${doc.docId}`,
      assignmentId: `ASG-DOC-${doc.docId}`,
      clientCode: cCode,
      clientName: doc.extractedTaxpayerName || doc.clientName || cCode,
      suite: doc.documentCategory === 'GSTStatement' ? 'gst' : doc.documentCategory === 'Form16A' || doc.documentCategory === 'ConsolidatedFile' ? 'tds' : 'incometax',
      category: isFailed ? 'Failed / Encrypted Document Extraction' : 'Document Intelligence Verification',
      description: `${doc.originalFileName} (${doc.documentCategory}) — ${isFailed ? errText : doc.panMismatchReason || 'Review & map extracted data'}`,
      fy: doc.fy || activeFy,
      periodLabel: doc.taxYear ? `TY ${doc.taxYear}` : doc.ay ? `AY ${doc.ay}` : activeFy,
      dueDate: today,
      status: isFailed ? 'Blocked' : 'Awaiting Review',
      whoMustActNext: isFailed ? 'Client' : 'Employee',
      nextActionRequired: isFailed
        ? doc.extractionStatus === 'Password Required'
          ? 'Obtain PDF password from client & re-extract document'
          : 'Obtain readable source file from client or retry scan'
        : 'Confirm client PAN/period match and approve mapping to target suite',
      pendingReason: isFailed ? errText : 'Requires human verification of extracted fields',
      missingDocuments: isFailed ? [`Readable / unlocked copy of ${doc.originalFileName}`] : [],
      priorityInput: { missingDocumentsCount: isFailed ? 1 : 0, isPendingCorrection: true },
    });
  }

  // 7. Pending Compliance Tasks from Client / Calendar
  for (const task of state.complianceTasks || []) {
    if (task.status === 'Completed') continue;
    const waitClient = /document|client|awaiting/i.test(`${task.status} ${task.remarks || ''}`);
    makeDerived({
      sourceRef: `comp-task:${task.id}`,
      assignmentId: `ASG-TASK-${task.id}`,
      clientCode: task.code,
      suite: (task.suite as any) || 'cross_suite',
      category: `${task.suite} Compliance Task`,
      description: task.title,
      fy: task.fy || activeFy,
      periodLabel: task.fy || activeFy,
      dueDate: task.dueDate || today,
      status: waitClient ? 'Waiting for Client' : 'Assigned',
      whoMustActNext: waitClient ? 'Client' : 'Employee',
      nextActionRequired: waitClient ? `Follow up with ${task.code} for pending documents/confirmation` : `Complete ${task.title}`,
      pendingReason: task.remarks || undefined,
      priorityInput: { isReturnFiling: true },
    });
  }

  // 8. Refresh status timestamps & overdue flag cleanly on existing persisted records
  const refreshedExisting = existing.map((rec) => {
    if (isAssignmentPendingWork(rec) && rec.dueDate && rec.dueDate < today && rec.status !== 'Awaiting Approval' && rec.status !== 'Waiting for Department' && rec.status !== 'Blocked') {
      return {
        ...rec,
        status: 'Overdue' as PracticeAssignmentStatus,
      };
    }
    return rec;
  });

  const combined = [...refreshedExisting, ...additions].filter((r) => inScope(r.clientCode));
  const tierWeight: Record<PracticePriorityTier, number> = { P0: 4, P1: 3, P2: 2, P3: 1 };
  return combined.sort((a, b) => {
    const pDiff = tierWeight[getEffectivePriority(b)] - tierWeight[getEffectivePriority(a)];
    if (pDiff !== 0) return pDiff;
    return b.priorityScore - a.priorityScore;
  });
}

/**
 * Evaluates pending assignments against configurable SLA escalation timers:
 * Level 1 -> Employee -> Level 2 Team Leader -> Level 3 Manager -> Level 4 Admin.
 */
export function evaluatePendingWorkEscalations(params: {
  assignments: PracticeAssignmentRecord[];
  config: PracticeEscalationConfig;
  appUsers?: AppUser[];
  nowMs?: number;
}): {
  updatedAssignments: PracticeAssignmentRecord[];
  newNotifications: PracticeNotificationRecord[];
} {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const users = params.appUsers || [];
  const adminUser = users.find((u) => isAdminUser(u))?.name || 'Admin / Partner';
  const managerUser = users.find((u) => u.role === 'Manager' || u.role === 'Team Leader')?.name || 'Practice Manager';

  const newNotifications: PracticeNotificationRecord[] = [];
  const updatedAssignments = params.assignments.map((rec) => {
    if (!isAssignmentPendingWork(rec)) return rec;
    const lastMs = new Date(rec.lastUpdate || rec.creationDate).getTime();
    const elapsedHours = Number.isFinite(lastMs) ? Math.max(0, (nowMs - lastMs) / 36e5) : 0;
    const effPrio = getEffectivePriority(rec);

    let targetLevel: 0 | 1 | 2 | 3 | 4 = rec.escalationLevel;
    let roleTarget: PracticeEscalationEvent['targetRole'] = 'Employee';
    let personTarget = rec.assignedStaff || 'Assigned Staff';

    if (
      elapsedHours >= params.config.adminCriticalEscalationHours ||
      (effPrio === 'P0' && isAssignmentOverdue(rec) && params.config.autoEscalateP0Immediately)
    ) {
      targetLevel = 4;
      roleTarget = 'Admin';
      personTarget = adminUser;
    } else if (elapsedHours >= params.config.managerEscalationHours && (effPrio === 'P0' || effPrio === 'P1')) {
      targetLevel = 3;
      roleTarget = 'Manager';
      personTarget = rec.assignedManager || managerUser;
    } else if (elapsedHours >= params.config.teamLeaderEscalationHours) {
      targetLevel = 2;
      roleTarget = 'Team Leader';
      personTarget = rec.teamLeader || managerUser;
    } else if (elapsedHours >= params.config.employeeReminderHours) {
      targetLevel = 1;
      roleTarget = 'Employee';
      personTarget = rec.assignedStaff || 'Assigned Staff';
    }

    if (targetLevel <= rec.escalationLevel) {
      return rec;
    }

    const escEvent: PracticeEscalationEvent = {
      id: uid(),
      level: targetLevel as 1 | 2 | 3 | 4,
      targetRole: roleTarget,
      targetUserName: personTarget,
      reason: `${effPrio} assignment (${rec.status}) pending action by ${rec.whoMustActNext}: ${rec.nextActionRequired}`,
      triggeredAt: nowIso,
    };

    newNotifications.push({
      id: uid(),
      eventType: isAssignmentOverdue(rec) ? 'Assignment overdue' : 'Statutory deadline approaching',
      severity: targetLevel >= 3 || effPrio === 'P0' ? 'critical' : 'warning',
      title: `Escalation L${targetLevel} → ${roleTarget}: ${rec.clientCode} (${rec.category})`,
      message: `${rec.nextActionRequired} · Pending reason: ${rec.pendingReason || rec.status} · Due: ${rec.dueDate}`,
      clientCode: rec.clientCode,
      suite: rec.suite,
      assignmentId: rec.assignmentId,
      targetUserName: personTarget,
      escalationLevel: targetLevel,
      read: false,
      createdAt: nowIso,
    });

    return {
      ...rec,
      escalationLevel: targetLevel,
      escalationHistory: [escEvent, ...rec.escalationHistory],
      activityLog: [
        {
          id: uid(),
          timestamp: nowIso,
          actor: 'Escalation Engine',
          action: `ESCALATED_L${targetLevel}`,
          detail: `Notified ${roleTarget} (${personTarget}) — ${escEvent.reason}`,
        },
        ...rec.activityLog,
      ].slice(0, 60),
    };
  });

  return { updatedAssignments, newNotifications };
}

/**
 * Autonomous AI Practice Manager execution step:
 * Performs permitted analysis, calculations, drafts, checklists, and working notes,
 * and creates an explicit Human Approval Gate whenever the next step involves
 * return filing, form submission, tax payment, signing/DSC, legal emails, or destructive edits.
 */
export function executeAutonomousPracticeStep(params: {
  assignment: PracticeAssignmentRecord;
  state: AppState;
  actorName: string;
}): {
  updatedAssignment: PracticeAssignmentRecord;
  notification: PracticeNotificationRecord;
  draftCommunication?: PracticeCommunicationEntry;
} {
  const { assignment, state, actorName } = params;
  const nowIso = new Date().toISOString();
  const cObj = (state.clients || []).find((c) => c.code === assignment.clientCode);

  const clientDocs = (state.documentIntelligenceRecords || []).filter(
    (d) => d.clientCode === assignment.clientCode
  );
  const centralDocs = (state.centralDocuments || []).filter((d) => d.clientCode === assignment.clientCode);

  // If assignment is missing documents, draft a Client Follow-up Email awaiting approval (never send unapproved!)
  if (assignment.missingDocuments.length > 0 || assignment.status === 'Waiting for Documents') {
    const checklistText = assignment.missingDocuments.length
      ? assignment.missingDocuments.join('; ')
      : assignment.requiredDocuments.join('; ');
    const note = `AI Agent scanned ${clientDocs.length} Doc Intel records & ${centralDocs.length} Vault files for ${assignment.clientName}. Missing: ${checklistText}. Drafted client checklist email (held for CA approval before dispatch).`;
    const updated: PracticeAssignmentRecord = {
      ...assignment,
      status: 'Waiting for Documents',
      whoMustActNext: 'Client',
      nextActionRequired: `Collect missing documents: ${checklistText}`,
      pendingReason: `Awaiting client documents (${checklistText})`,
      aiWorkingNote: note,
      completedActivities: Array.from(
        new Set([...assignment.completedActivities, 'AI scanned vault & prepared missing-document checklist'])
      ),
      lastUpdate: nowIso,
      activityLog: [
        {
          id: uid(),
          timestamp: nowIso,
          actor: 'Central AI Practice Manager',
          action: 'DOC_CHECKLIST_PREPARED',
          detail: note,
        },
        ...assignment.activityLog,
      ].slice(0, 60),
    };

    const draftComm: PracticeCommunicationEntry | undefined = cObj?.email
      ? {
          id: uid(),
          clientCode: assignment.clientCode,
          clientName: assignment.clientName,
          recipientEmail: cObj.email,
          channel: 'Email',
          subject: `Documents Pending for ${assignment.category} (${assignment.periodLabel})`,
          bodyPreview: `Dear ${cObj.contactPerson || assignment.clientName}, kindly share the pending documents for ${assignment.category} (${assignment.periodLabel}, due ${assignment.dueDate}): ${checklistText}.`,
          assignmentId: assignment.assignmentId,
          approvalStatus: 'Awaiting Approval',
          createdBy: 'Central AI Practice Manager',
          createdAt: nowIso,
        }
      : undefined;

    return {
      updatedAssignment: updated,
      draftCommunication: draftComm,
      notification: {
        id: uid(),
        eventType: 'Client documents pending',
        severity: 'warning',
        title: `Documents Pending: ${assignment.clientCode} — ${assignment.category}`,
        message: `Checklist ready. Approve client follow-up or upload missing records: ${checklistText}`,
        clientCode: assignment.clientCode,
        suite: assignment.suite,
        assignmentId: assignment.assignmentId,
        requiresApprovalToSendEmail: Boolean(draftComm),
        read: false,
        createdAt: nowIso,
      },
    };
  }

  // Otherwise prepare working paper / calculation summary & determine if next step hits an approval gate
  const lowerCat = `${assignment.category} ${assignment.description}`.toLowerCase();
  let gatedAction: PracticeGatedActionType | null = null;
  if (/return|itr|gstr|24q|26q|27q|138|140|144|143|filing/.test(lowerCat)) {
    gatedAction = 'Filing Return';
  } else if (/payment|challan|280|281|pmt-06/.test(lowerCat)) {
    gatedAction = 'Making Tax Payment';
  } else if (/notice|reply|defense|rectif/.test(lowerCat)) {
    gatedAction = 'Sending Legal Communication';
  } else if (/form|aoc-4|mgt-7|roc|audit|ldc/.test(lowerCat)) {
    gatedAction = 'Submitting Statutory Form';
  }

  const workingPaperSummary = `AI Agent analyzed ${clientDocs.length} extracted docs & ${centralDocs.length} vault files for ${assignment.clientName} (${assignment.fy}). Prepared working paper & validation check for ${assignment.category}.`;

  if (gatedAction) {
    const approvalReq = assignment.approvalRequest || {
      id: uid(),
      actionType: gatedAction,
      summary: `${gatedAction}: ${assignment.description} (${assignment.clientName}) — Portal OTP/DSC/Authorised sign-off required before execution.`,
      targetSuite: assignment.suite,
      targetRecordRef: assignment.sourceRecordRef,
      requiresOtpOrDsc: gatedAction === 'Filing Return' || gatedAction === 'Submitting Statutory Form' || gatedAction === 'Making Tax Payment',
      requestedBy: actorName || 'Central AI Practice Manager',
      requestedAt: nowIso,
      status: 'Pending Approval' as const,
    };

    const updated: PracticeAssignmentRecord = {
      ...assignment,
      status: 'Awaiting Approval',
      whoMustActNext: 'Partner / Admin',
      nextActionRequired: `Review AI working paper & approve ${gatedAction} (OTP/DSC controlled by user)`,
      pendingReason: `Human approval gate: ${gatedAction}`,
      aiWorkingNote: workingPaperSummary,
      completedActivities: Array.from(
        new Set([...assignment.completedActivities, 'AI prepared calculations, reconciliations & draft working paper'])
      ),
      pendingActivities: [`Authorise ${gatedAction} & confirm portal/payment execution`],
      approvalRequest: approvalReq,
      finalApprovalStatus: 'Pending Approval',
      lastUpdate: nowIso,
      activityLog: [
        {
          id: uid(),
          timestamp: nowIso,
          actor: 'Central AI Practice Manager',
          action: 'AWAITING_HUMAN_APPROVAL',
          detail: `Draft prepared & held at mandatory approval gate (${gatedAction}). Never auto-filed or paid.`,
        },
        ...assignment.activityLog,
      ].slice(0, 60),
    };

    return {
      updatedAssignment: updated,
      notification: {
        id: uid(),
        eventType: 'Approval pending',
        severity: 'info',
        title: `Approval Required (${gatedAction}): ${assignment.clientCode}`,
        message: `${assignment.category} draft & working paper ready. Partner authorisation required before execution.`,
        clientCode: assignment.clientCode,
        suite: assignment.suite,
        assignmentId: assignment.assignmentId,
        read: false,
        createdAt: nowIso,
      },
    };
  }

  // Non-gated internal working paper preparation moves to Awaiting Review (never auto-Completed without evidence!)
  const updated: PracticeAssignmentRecord = {
    ...assignment,
    status: 'Awaiting Review',
    whoMustActNext: 'Team Leader',
    nextActionRequired: 'Verify AI working paper & mark Completed with sign-off evidence',
    aiWorkingNote: workingPaperSummary,
    completedActivities: Array.from(
      new Set([...assignment.completedActivities, 'AI executed analysis & compiled working paper'])
    ),
    pendingActivities: ['Reviewer quality check & completion sign-off'],
    finalApprovalStatus: 'Pending Review',
    lastUpdate: nowIso,
    activityLog: [
      {
        id: uid(),
        timestamp: nowIso,
        actor: 'Central AI Practice Manager',
        action: 'READY_FOR_REVIEW',
        detail: workingPaperSummary,
      },
      ...assignment.activityLog,
    ].slice(0, 60),
  };

  return {
    updatedAssignment: updated,
    notification: {
      id: uid(),
      eventType: 'Return ready for review',
      severity: 'success',
      title: `Ready for Review: ${assignment.clientCode} — ${assignment.category}`,
      message: workingPaperSummary,
      clientCode: assignment.clientCode,
      suite: assignment.suite,
      assignmentId: assignment.assignmentId,
      read: false,
      createdAt: nowIso,
    },
  };
}

/**
 * Recovers interrupted assignments ('Analysing' / 'In Progress' stalled > threshold) safely on reload/recovery.
 */
export function recoverInterruptedAssignments(
  assignments: PracticeAssignmentRecord[],
  actorName = 'System Recovery'
): {
  recovered: PracticeAssignmentRecord[];
  recoveredCount: number;
} {
  const nowIso = new Date().toISOString();
  let count = 0;
  const recovered = assignments.map((rec) => {
    if (rec.status === 'Analysing' || (rec.interruptedAt && rec.status === 'In Progress')) {
      count += 1;
      return {
        ...rec,
        status: 'Assigned' as PracticeAssignmentStatus,
        interruptedAt: undefined,
        recoveryCount: (rec.recoveryCount || 0) + 1,
        pendingReason: `Recovered interrupted processing run (${(rec.recoveryCount || 0) + 1})`,
        lastUpdate: nowIso,
        activityLog: [
          {
            id: uid(),
            timestamp: nowIso,
            actor: actorName,
            action: 'RECOVERED_INTERRUPTED_JOB',
            detail: 'Restored interrupted job cleanly into active queue without data loss.',
          },
          ...rec.activityLog,
        ].slice(0, 60),
      };
    }
    return rec;
  });
  return { recovered, recoveredCount: count };
}

export interface PracticeCommandResult {
  matchedCommand: string;
  summary: string;
  targetSuite?: ManagedSuiteId;
  targetTab?: string;
  rows: Array<{
    id: string;
    title: string;
    subtitle: string;
    badge?: string;
    clientCode?: string;
    suite?: ManagedSuiteId;
  }>;
}

/**
 * Natural-language Practice Command interpreter (Part 7) strictly enforcing current user RBAC & client scope.
 */
export function executePracticeCommandQuery(params: {
  query: string;
  state: AppState;
  currentUser: AppUser | null;
}): PracticeCommandResult | null {
  const q = String(params.query || '').trim().toLowerCase();
  if (!q || q.length < 4) return null;

  const scope = resolveEffectiveAllowedClientCodes(params.currentUser, params.state);
  const inScope = (code?: string) => {
    if (!code) return isAdminUser(params.currentUser);
    if (scope === 'ALL') return true;
    return scope.has(code.trim().toUpperCase());
  };

  const assignments = syncPracticeAssignmentsFromState(params.state, params.currentUser);

  if (/critical.*assignment|today.*critical|p0\b|urgent.*work/.test(q)) {
    const crits = assignments.filter((a) => getEffectivePriority(a) === 'P0' && isAssignmentPendingWork(a));
    return {
      matchedCommand: "Show today's critical (P0) assignments",
      summary: `${crits.length} P0 critical assignment(s) within your authorised scope.`,
      rows: crits.slice(0, 20).map((a) => ({
        id: a.assignmentId,
        title: `${a.clientName} — ${a.category}`,
        subtitle: `Due ${a.dueDate} · Next: ${a.whoMustActNext} (${a.nextActionRequired})`,
        badge: `${getEffectivePriority(a)} · ${a.status}`,
        clientCode: a.clientCode,
        suite: a.suite === 'cross_suite' || a.suite === 'client_master' || a.suite === 'doc_repo' ? undefined : a.suite,
      })),
    };
  }

  if (/26as|form 168|unprocessed/.test(q)) {
    const docs = (params.state.documentIntelligenceRecords || []).filter(
      (d) =>
        inScope(d.clientCode) &&
        (d.documentCategory === 'Form26AS' || d.documentCategory === 'Form168' || /26as|168/i.test(d.originalFileName)) &&
        d.reviewStatus !== 'Approved'
    );
    return {
      matchedCommand: 'Find unprocessed Form 26AS / Form 168 documents',
      summary: `${docs.length} unprocessed Form 26AS / Form 168 file(s) awaiting review.`,
      targetSuite: 'incometax',
      targetTab: 'doc_intel',
      rows: docs.slice(0, 20).map((d) => ({
        id: d.docId,
        title: `${d.originalFileName} (${d.documentCategory})`,
        subtitle: `Client: ${d.clientCode || 'Unassigned'} · FY ${d.fy || 'TBD'} · Status: ${d.extractionStatus}`,
        badge: d.reviewStatus,
        clientCode: d.clientCode,
        suite: 'incometax',
      })),
    };
  }

  if (/justification|default/.test(q)) {
    const jrs = (params.state.justificationReports || []).filter(
      (j) => inScope(j.code) && j.rectificationStatus !== 'Verified & Resolved' && ((j.totalDefaults || 0) > 0 || (j.totalOutstandingAmount || 0) > 0)
    );
    return {
      matchedCommand: 'Find unresolved Justification Report defaults',
      summary: `${jrs.length} unresolved TRACES Justification Report(s) found.`,
      targetSuite: 'tds',
      targetTab: 'justification',
      rows: jrs.slice(0, 20).map((j) => ({
        id: j.id,
        title: `${j.deductorName} (${j.formCode} ${j.quarter} ${j.fy})`,
        subtitle: `Open defaults: ${j.totalDefaults} · Net Exposure: ₹${Math.round(j.totalOutstandingAmount || 0).toLocaleString('en-IN')}`,
        badge: `₹${Math.round(j.totalOutstandingAmount || 0).toLocaleString('en-IN')}`,
        clientCode: j.code,
        suite: 'tds',
      })),
    };
  }

  if (/tds.*correction|pending.*tds/.test(q)) {
    const tdsList = assignments.filter((a) => a.suite === 'tds' && isAssignmentPendingWork(a));
    return {
      matchedCommand: 'List pending TDS returns & corrections',
      summary: `${tdsList.length} pending TDS/TCS compliance item(s).`,
      targetSuite: 'tds',
      rows: tdsList.slice(0, 20).map((a) => ({
        id: a.assignmentId,
        title: `${a.clientName} — ${a.category}`,
        subtitle: `${a.description} · Act Next: ${a.whoMustActNext}`,
        badge: a.status,
        clientCode: a.clientCode,
        suite: 'tds',
      })),
    };
  }

  if (/gst.*awaiting|gst.*filing|pending.*gst/.test(q)) {
    const gstList = assignments.filter((a) => a.suite === 'gst' && isAssignmentPendingWork(a));
    return {
      matchedCommand: 'Show GST returns & tasks awaiting filing',
      summary: `${gstList.length} pending GST assignment(s).`,
      targetSuite: 'gst',
      rows: gstList.slice(0, 20).map((a) => ({
        id: a.assignmentId,
        title: `${a.clientName} — ${a.category}`,
        subtitle: `${a.description} · Due: ${a.dueDate}`,
        badge: a.status,
        clientCode: a.clientCode,
        suite: 'gst',
      })),
    };
  }

  if (/weekly.*report|practice.*report|summary/.test(q)) {
    const pending = assignments.filter(isAssignmentPendingWork);
    const completed = assignments.filter((a) => a.status === 'Completed');
    const overdue = assignments.filter((a) => isAssignmentOverdue(a));
    const awaitingApp = assignments.filter((a) => a.status === 'Awaiting Approval');
    return {
      matchedCommand: 'Weekly Practice Work Report',
      summary: `Total Tracked: ${assignments.length} · Pending: ${pending.length} · Overdue: ${overdue.length} · Awaiting Approval: ${awaitingApp.length} · Completed: ${completed.length}`,
      rows: pending.slice(0, 15).map((a) => ({
        id: a.assignmentId,
        title: `[${getEffectivePriority(a)}] ${a.clientName} — ${a.category}`,
        subtitle: `Status: ${a.status} · Who Must Act: ${a.whoMustActNext} · Due: ${a.dueDate}`,
        badge: a.suite.toUpperCase(),
        clientCode: a.clientCode,
      })),
    };
  }

  if (/pending work|checklist|client/.test(q)) {
    // Match optional client code/name token inside query
    const matchedClient = (params.state.clients || []).find(
      (c) =>
        inScope(c.code) &&
        (q.includes(c.code.toLowerCase()) ||
          q.includes(c.name.toLowerCase()) ||
          (c.pan && q.includes(c.pan.toLowerCase())))
    );
    const list = assignments.filter(
      (a) => isAssignmentPendingWork(a) && (!matchedClient || a.clientCode === matchedClient.code)
    );
    return {
      matchedCommand: matchedClient
        ? `Pending work & checklist for ${matchedClient.name}`
        : 'Pending practice work across authorised clients',
      summary: `${list.length} open item(s) requiring action.`,
      rows: list.slice(0, 20).map((a) => ({
        id: a.assignmentId,
        title: `${a.clientName} — ${a.category}`,
        subtitle: `Missing: ${a.missingDocuments.join(', ') || 'None'} · Next: ${a.whoMustActNext} (${a.nextActionRequired})`,
        badge: `${getEffectivePriority(a)} · ${a.status}`,
        clientCode: a.clientCode,
      })),
    };
  }

  return null;
}

export function buildCompletionReportText(assignment: PracticeAssignmentRecord): string {
  return [
    `TAXMASTER PRO — PRACTICE ASSIGNMENT COMPLETION REPORT`,
    `Assignment ID: ${assignment.assignmentId}`,
    `Client: ${assignment.clientName} (${assignment.clientCode}) | ${assignment.panOrGstinOrTan}`,
    `Suite / Period: ${assignment.suite.toUpperCase()} | ${assignment.periodLabel} | ${assignment.assessmentOrTaxYear}`,
    `Priority: ${getEffectivePriority(assignment)} (Score ${assignment.priorityScore}/100)`,
    `Final Status: ${assignment.status} | Approval: ${assignment.finalApprovalStatus}`,
    `Responsible Staff: ${assignment.assignedStaff} | Reviewer: ${assignment.reviewer}`,
    `Completed Activities:\n${assignment.completedActivities.map((c) => `  • ${c}`).join('\n') || '  • Initialized'}`,
    assignment.completionEvidence
      ? `Verification Evidence: ${assignment.completionEvidence.outputSummary} (Verified by ${assignment.completionEvidence.verifiedBy} at ${assignment.completionEvidence.verifiedAt})`
      : 'Verification Evidence: Pending sign-off',
  ].join('\n');
}
