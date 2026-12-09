import crypto from 'crypto';
import type { AppState, AppUser } from '../src/types';
import type {
  AiApprovalGate,
  AiApprovalStage,
  AiAssignment,
  AiWorkingPaper,
  CalculationTrace,
  DeptNPracticeSummaryReport,
  DeptOQualityControlCheckItem,
  DeptOQualityControlReport,
  StageTransitionResult,
} from '../src/types/aiWorkforce';
import {
  isAdminUser,
  resolveEffectiveAllowedClientCodes,
  resolveUserAiWorkforceAccess,
} from '../src/utils/accessGovernanceEngine';
import { determineGoverningTaxAct } from '../src/utils/statutoryTaxEngine';
import type { AiWorkforceStore } from './aiWorkforceStore';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

const STAGE_ORDER: Record<AiApprovalStage, number> = {
  AI_PREPARATION: 1,
  AI_QUALITY_CHECK: 2,
  PROFESSIONAL_REVIEW: 3,
  FINAL_AUTHORISATION: 4,
};

export function runDepartmentOQualityControlAgent(params: {
  state: Partial<AppState>;
  store: AiWorkforceStore;
  assignmentId: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
}): DeptOQualityControlReport {
  const { state, store, assignmentId, actorId, actorName, actorRole = 'Staff' } = params;
  const now = new Date().toISOString();

  const assignment = store.getAssignmentById(assignmentId);
  if (!assignment) {
    throw new Error(`Assignment "${assignmentId}" not found for Quality Control verification.`);
  }

  const linkedExSet = new Set(assignment.exceptionIds || []);
  const linkedTrSet = new Set(assignment.calculationTraceIds || []);
  const linkedWpSet = new Set(assignment.workingPaperIds || []);

  const exceptions = store
    .listExceptions({ clientCode: assignment.clientCode === 'GENERAL' ? undefined : assignment.clientCode, fy: assignment.fy })
    .filter((ex) => ex.assignmentId === assignmentId || linkedExSet.has(ex.id));
  const traces = store
    .listCalculationTraces({ clientCode: assignment.clientCode === 'GENERAL' ? undefined : assignment.clientCode, fy: assignment.fy })
    .filter((tr) => tr.assignmentId === assignmentId || linkedTrSet.has(tr.id));
  const workingPapers = store
    .listWorkingPapers({ clientCode: assignment.clientCode === 'GENERAL' ? undefined : assignment.clientCode, fy: assignment.fy })
    .filter((wp) => wp.assignmentId === assignmentId || linkedWpSet.has(wp.id));

  const unresolved = exceptions.filter(
    (ex) => ex.resolutionStatus === 'Open' || ex.resolutionStatus === 'Under Review'
  );
  const unresolvedCritical = unresolved.filter((ex) => ex.riskLevel === 'Critical');
  const unresolvedHigh = unresolved.filter((ex) => ex.riskLevel === 'High');

  const expectedAct = determineGoverningTaxAct({ fy: assignment.fy, yearMode: 'fy' });
  const actMismatches = traces.filter((t) => {
    if (assignment.fy === '2025-26' && t.governingAct === 'ACT_2025') return true;
    if (assignment.fy !== '2025-26' && t.governingAct === 'ACT_1961') {
      const refLower = `${t.statutoryProvision} ${t.formulaDescription}`.toLowerCase();
      return !refLower.includes('saving') && !refLower.includes('148') && !refLower.includes('143');
    }
    return false;
  });

  // Check accounting trial balance equilibrium if client has accounting entries for this FY
  const clientVouchers = (state.accountingVouchers || []).filter(
    (v) =>
      String(v.code || '').trim().toUpperCase() === assignment.clientCode.toUpperCase() &&
      (!v.fy || v.fy === assignment.fy)
  );
  let voucherImbalanceCount = 0;
  clientVouchers.forEach((v) => {
    const lines = Array.isArray(v.lines) ? v.lines : [];
    const totalDr =
      lines.length > 0
        ? lines.filter((l) => l.drCr === 'Dr').reduce((acc, l) => acc + (Number(l.amount) || 0), 0)
        : Number(v.totalDebit) || 0;
    const totalCr =
      lines.length > 0
        ? lines.filter((l) => l.drCr === 'Cr').reduce((acc, l) => acc + (Number(l.amount) || 0), 0)
        : Number(v.totalCredit) || 0;
    if (Math.abs(totalDr - totalCr) > 1) voucherImbalanceCount += 1;
  });

  const checks: DeptOQualityControlCheckItem[] = [];
  const blockers: string[] = [];

  // 1. Critical Unresolved Exception Gate
  if (unresolvedCritical.length > 0) {
    const msg = `${unresolvedCritical.length} unresolved Critical exception(s) must be resolved or formally accepted before Stage 2 release.`;
    checks.push({
      checkId: 'QC_CRITICAL_EXCEPTIONS',
      title: 'Zero Unresolved Critical Exceptions',
      status: 'Fail',
      detail: msg,
      blocking: true,
    });
    blockers.push(msg);
  } else {
    checks.push({
      checkId: 'QC_CRITICAL_EXCEPTIONS',
      title: 'Zero Unresolved Critical Exceptions',
      status: unresolvedHigh.length > 0 ? 'Warning' : 'Pass',
      detail:
        unresolvedHigh.length > 0
          ? `0 Critical exceptions open; ${unresolvedHigh.length} High-risk exception(s) flagged for Partner review.`
          : 'No Critical or High unresolved exceptions detected.',
      blocking: false,
    });
  }

  // 2. Statutory Act / Period Lock Check
  if (actMismatches.length > 0 || assignment.governingItAct !== expectedAct.governingAct) {
    const msg = `Act/Period mismatch detected for FY ${assignment.fy} (expected ${expectedAct.governingAct}; ${actMismatches.length} mismatched calculation trace(s)).`;
    checks.push({
      checkId: 'QC_PERIOD_ACT_LOCK',
      title: 'Statutory Act & Financial Year Alignment',
      status: 'Fail',
      detail: msg,
      blocking: true,
    });
    blockers.push(msg);
  } else {
    checks.push({
      checkId: 'QC_PERIOD_ACT_LOCK',
      title: 'Statutory Act & Financial Year Alignment',
      status: 'Pass',
      detail: `All traces aligned to ${expectedAct.actTitle} (${assignment.fy}).`,
      blocking: false,
    });
  }

  // 3. Working Paper & Provenance Completeness
  if (workingPapers.length === 0) {
    const msg = 'No supporting AI Working Paper found attached to this assignment.';
    checks.push({
      checkId: 'QC_WORKING_PAPERS',
      title: 'Working Paper & Evidence Completeness',
      status: 'Fail',
      detail: msg,
      blocking: true,
    });
    blockers.push(msg);
  } else {
    const hasSectionContent = workingPapers.every(
      (wp) => Array.isArray(wp.sections) && wp.sections.length > 0 && wp.proceduresPerformed.length > 0
    );
    checks.push({
      checkId: 'QC_WORKING_PAPERS',
      title: 'Working Paper & Evidence Completeness',
      status: hasSectionContent ? 'Pass' : 'Warning',
      detail: `${workingPapers.length} working paper(s) with ${traces.length} CalculationTrace provenance record(s) verified.`,
      blocking: false,
    });
  }

  // 4. Ledger / Trial Balance Equilibrium
  if (voucherImbalanceCount > 0) {
    const msg = `${voucherImbalanceCount} accounting voucher(s) for ${assignment.clientCode} fail Debit = Credit equilibrium.`;
    checks.push({
      checkId: 'QC_LEDGER_EQUILIBRIUM',
      title: 'Double-Entry Ledger & Voucher Equilibrium',
      status: 'Fail',
      detail: msg,
      blocking: true,
    });
    blockers.push(msg);
  } else {
    checks.push({
      checkId: 'QC_LEDGER_EQUILIBRIUM',
      title: 'Double-Entry Ledger & Voucher Equilibrium',
      status: 'Pass',
      detail:
        clientVouchers.length > 0
          ? `${clientVouchers.length} accounting voucher(s) verified Debit = Credit.`
          : 'No imbalanced client accounting vouchers found for period.',
      blocking: false,
    });
  }

  // 5. Cross-Suite Conflict Check
  if (Array.isArray(assignment.conflictSummary) && assignment.conflictSummary.length > 0) {
    checks.push({
      checkId: 'QC_CROSS_SUITE_CONFLICTS',
      title: 'Cross-Suite Conflict & Anomaly Inspection',
      status: 'Warning',
      detail: `${assignment.conflictSummary.length} cross-suite conflict observation(s) escalated in review memo.`,
      blocking: false,
    });
  } else {
    checks.push({
      checkId: 'QC_CROSS_SUITE_CONFLICTS',
      title: 'Cross-Suite Conflict & Anomaly Inspection',
      status: 'Pass',
      detail: 'No cross-suite turnover/TDS/audit contradictions raised.',
      blocking: false,
    });
  }

  const passed = blockers.length === 0;
  const previousStage = assignment.approvalStage;
  const newStage: AiApprovalStage =
    passed && previousStage === 'AI_PREPARATION' ? 'AI_QUALITY_CHECK' : previousStage;

  let tracesValidatedCount = 0;
  if (passed) {
    traces.forEach((tr) => {
      store.saveCalculationTrace({
        ...tr,
        validatedByQualityControl: true,
        qcValidationNote: `Verified by Dept O QC (${actorName}) on ${now.slice(0, 10)}`,
      });
      tracesValidatedCount += 1;
    });
  }

  let workingPapersUpdatedCount = 0;
  if (passed) {
    workingPapers.forEach((wp) => {
      const nextWpStage =
        STAGE_ORDER[wp.approvalStage] < STAGE_ORDER['AI_QUALITY_CHECK'] ? 'AI_QUALITY_CHECK' : wp.approvalStage;
      store.saveWorkingPaper({
        ...wp,
        approvalStage: nextWpStage,
        qualityCheckedBy: actorName,
        updatedAt: now,
      });
      workingPapersUpdatedCount += 1;
    });
  }

  const existingGate = store.getApprovalGate(assignmentId);
  const approvalGate: AiApprovalGate = {
    id: existingGate?.id || uid('gate'),
    assignmentId,
    clientCode: assignment.clientCode,
    fy: assignment.fy,
    currentStage: newStage,
    stage1CompletedAt: existingGate?.stage1CompletedAt || assignment.createdAt,
    stage1Actor: existingGate?.stage1Actor || assignment.requestedByUserName,
    stage2QcPassed: passed,
    stage2CompletedAt: now,
    stage2Actor: actorName,
    stage2Blockers: blockers,
    stage3ReviewedAt: existingGate?.stage3ReviewedAt,
    stage3Actor: existingGate?.stage3Actor,
    stage3Notes: existingGate?.stage3Notes,
    stage4AuthorizedAt: existingGate?.stage4AuthorizedAt,
    stage4Actor: existingGate?.stage4Actor,
    stage4Decision: existingGate?.stage4Decision,
    stage4Notes: existingGate?.stage4Notes,
  };
  store.saveApprovalGate(approvalGate);

  const updatedAssignment: AiAssignment = {
    ...assignment,
    approvalStage: newStage,
    status: passed ? 'Awaiting Human Review' : 'Blocked',
    updatedAt: now,
  };
  store.saveAssignment(updatedAssignment);

  store.appendAuditLog({
    userId: actorId,
    userName: actorName,
    userRole: actorRole,
    clientCode: assignment.clientCode,
    fy: assignment.fy,
    department: 'O_QUALITY_CONTROL',
    action: 'DEPT_O_QUALITY_CONTROL_CHECK',
    outcome: passed ? 'Completed' : 'Failed',
    summary: passed
      ? `Dept O QC PASSED for assignment ${assignmentId}: ${tracesValidatedCount} trace(s) validated; advanced to Stage 2 (AI_QUALITY_CHECK).`
      : `Dept O QC BLOCKED assignment ${assignmentId}: ${blockers.join(' | ')}`,
  });

  return {
    reportId: uid('qc'),
    assignmentId,
    clientCode: assignment.clientCode,
    fy: assignment.fy,
    passed,
    previousStage,
    newStage,
    checks,
    blockers,
    tracesValidatedCount,
    workingPapersUpdatedCount,
    unresolvedCriticalCount: unresolvedCritical.length,
    unresolvedHighCount: unresolvedHigh.length,
    approvalGate,
    checkedAt: now,
  };
}

export function transitionAssignmentStage(params: {
  store: AiWorkforceStore;
  assignmentId: string;
  targetStage: AiApprovalStage;
  actor: AppUser;
  notes?: string;
  decision?: 'Approved' | 'Rejected';
}): StageTransitionResult {
  const { store, assignmentId, targetStage, actor, notes = '', decision = 'Approved' } = params;
  const now = new Date().toISOString();
  const actorName = actor.name || actor.username || 'Reviewer';
  const access = resolveUserAiWorkforceAccess(actor);
  const isAdmin = isAdminUser(actor);

  const assignment = store.getAssignmentById(assignmentId);
  if (!assignment) {
    throw new Error(`Assignment "${assignmentId}" not found.`);
  }

  const gate = store.getApprovalGate(assignmentId) || {
    id: uid('gate'),
    assignmentId,
    clientCode: assignment.clientCode,
    fy: assignment.fy,
    currentStage: assignment.approvalStage,
    stage1CompletedAt: assignment.createdAt,
    stage1Actor: assignment.requestedByUserName,
    stage2Blockers: [],
  };

  const previousStage = assignment.approvalStage;
  const cleanNotes = String(notes || '').trim();

  if (targetStage === 'AI_PREPARATION') {
    throw new Error('Cannot downgrade an assignment back to AI_PREPARATION via transition endpoint.');
  }

  if (targetStage === 'AI_QUALITY_CHECK') {
    if (previousStage !== 'AI_PREPARATION') {
      throw new Error(`Invalid transition: Assignment is already at stage ${previousStage}.`);
    }
    if (!gate.stage2QcPassed) {
      throw new Error(
        'STAGE_2_GATE_LOCKED: Department O Quality Control verification must pass before entering AI_QUALITY_CHECK.'
      );
    }
  }

  if (targetStage === 'PROFESSIONAL_REVIEW') {
    if (!access.canApproveStage3 && !isAdmin) {
      throw new Error(
        'FORBIDDEN_STAGE_3: Operator lacks Stage 3 Professional Review capability (`canApproveStage3`).'
      );
    }
    if (previousStage !== 'AI_QUALITY_CHECK' || !gate.stage2QcPassed) {
      throw new Error(
        `Invalid monotonic stage jump: Assignment must pass Stage 2 (AI_QUALITY_CHECK) before Stage 3 review (current stage: ${previousStage}).`
      );
    }
  }

  if (targetStage === 'FINAL_AUTHORISATION') {
    if (!access.canAuthorizeStage4 && !isAdmin) {
      throw new Error(
        'FORBIDDEN_STAGE_4: Operator lacks Partner Stage 4 Final Authorisation authority (`canAuthorizeStage4`).'
      );
    }
    if (previousStage !== 'PROFESSIONAL_REVIEW') {
      throw new Error(
        `Invalid monotonic stage jump: Stage 3 (PROFESSIONAL_REVIEW) is mandatory before Stage 4 Final Authorisation (current stage: ${previousStage}).`
      );
    }
    if (decision === 'Approved') {
      const linkedExSet = new Set(assignment.exceptionIds || []);
      const exceptions = store
        .listExceptions({ clientCode: assignment.clientCode === 'GENERAL' ? undefined : assignment.clientCode, fy: assignment.fy })
        .filter((ex) => ex.assignmentId === assignmentId || linkedExSet.has(ex.id));
      const unresolvedCritical = exceptions.filter(
        (e) => e.riskLevel === 'Critical' && (e.resolutionStatus === 'Open' || e.resolutionStatus === 'Under Review')
      );
      if (unresolvedCritical.length > 0) {
        throw new Error(
          `STAGE_4_BLOCKED: ${unresolvedCritical.length} unresolved Critical exception(s) must be resolved before Final Authorisation.`
        );
      }
      const unresolvedHigh = exceptions.filter(
        (e) => e.riskLevel === 'High' && (e.resolutionStatus === 'Open' || e.resolutionStatus === 'Under Review')
      );
      if (unresolvedHigh.length > 0 && cleanNotes.length < 10) {
        throw new Error(
          `STAGE_4_OVERRIDE_NOTE_REQUIRED: ${unresolvedHigh.length} High-risk exception(s) remain open. Provide a Partner sign-off rationale (min 10 chars) to authorise.`
        );
      }
    }
  }

  let newStage: AiApprovalStage = targetStage;
  let newStatus = assignment.status;
  let resultDecision: 'Approved' | 'Rejected' | 'Advanced' = 'Advanced';

  const nextGate: AiApprovalGate = { ...gate };

  if (targetStage === 'AI_QUALITY_CHECK') {
    newStage = 'AI_QUALITY_CHECK';
    newStatus = 'Awaiting Human Review';
    nextGate.currentStage = 'AI_QUALITY_CHECK';
  } else if (targetStage === 'PROFESSIONAL_REVIEW') {
    newStage = 'PROFESSIONAL_REVIEW';
    newStatus = 'Awaiting Human Review';
    nextGate.currentStage = 'PROFESSIONAL_REVIEW';
    nextGate.stage3ReviewedAt = now;
    nextGate.stage3Actor = actorName;
    nextGate.stage3Notes = cleanNotes || 'Reviewed and cleared for Partner Stage 4 sign-off.';
  } else if (targetStage === 'FINAL_AUTHORISATION') {
    if (decision === 'Rejected') {
      newStage = 'PROFESSIONAL_REVIEW';
      newStatus = 'Rejected';
      resultDecision = 'Rejected';
      nextGate.currentStage = 'PROFESSIONAL_REVIEW';
      nextGate.stage4AuthorizedAt = now;
      nextGate.stage4Actor = actorName;
      nextGate.stage4Decision = 'Rejected';
      nextGate.stage4Notes = cleanNotes || 'Returned by Partner during Stage 4 review.';
    } else {
      newStage = 'FINAL_AUTHORISATION';
      newStatus = 'Approved';
      resultDecision = 'Approved';
      nextGate.currentStage = 'FINAL_AUTHORISATION';
      nextGate.stage4AuthorizedAt = now;
      nextGate.stage4Actor = actorName;
      nextGate.stage4Decision = 'Approved';
      nextGate.stage4Notes = cleanNotes || 'Final Partner Authorisation granted.';
    }
  }

  store.saveApprovalGate(nextGate);

  const linkedWpSet = new Set(assignment.workingPaperIds || []);
  const wps = store
    .listWorkingPapers({ clientCode: assignment.clientCode === 'GENERAL' ? undefined : assignment.clientCode, fy: assignment.fy })
    .filter((wp) => wp.assignmentId === assignmentId || linkedWpSet.has(wp.id));
  let workingPapersUpdatedCount = 0;
  wps.forEach((wp) => {
    const patch: Partial<AiWorkingPaper> = {
      approvalStage: newStage,
      updatedAt: now,
    };
    if (targetStage === 'PROFESSIONAL_REVIEW') patch.reviewedBy = actorName;
    if (targetStage === 'FINAL_AUTHORISATION' && decision === 'Approved') patch.authorizedBy = actorName;
    store.saveWorkingPaper({ ...wp, ...patch });
    workingPapersUpdatedCount += 1;
  });

  const updatedAssignment: AiAssignment = {
    ...assignment,
    approvalStage: newStage,
    status: newStatus,
    updatedAt: now,
  };
  store.saveAssignment(updatedAssignment);

  store.appendAuditLog({
    userId: actor.id,
    userName: actorName,
    userRole: actor.role || 'Reviewer',
    clientCode: assignment.clientCode,
    fy: assignment.fy,
    department: 'O_QUALITY_CONTROL',
    action: `STAGE_TRANSITION_${targetStage}`,
    outcome: resultDecision === 'Rejected' ? 'Rejected' : 'Approved',
    summary: `Stage transition ${previousStage} -> ${newStage} (${resultDecision}) by ${actorName}.`,
  });

  return {
    assignment: updatedAssignment,
    approvalGate: nextGate,
    previousStage,
    newStage,
    decision: resultDecision,
    workingPapersUpdatedCount,
    transitionedAt: now,
  };
}

export function runDepartmentNPracticeMgmtAgent(params: {
  state: Partial<AppState>;
  store: AiWorkforceStore;
  actor: AppUser;
  fy: string;
}): DeptNPracticeSummaryReport {
  const { state, store, actor, fy } = params;
  const now = new Date();
  const nowIso = now.toISOString();
  const actorName = actor.name || actor.username || 'Manager';
  const assignmentId = uid('assign-deptn');

  const allowedSet = resolveEffectiveAllowedClientCodes(actor, state);
  const allClients = Array.isArray(state.clients) ? state.clients : [];
  const scopedClients = allClients.filter((c) => {
    const code = String(c.code || '').trim().toUpperCase();
    return allowedSet === 'ALL' || allowedSet.has(code);
  });
  const scopedCodes = scopedClients.map((c) => String(c.code || '').trim().toUpperCase());
  const scopedCodeSet = new Set(scopedCodes);

  // Build SLA queue from dueDateCalendar
  const dueDates = (state.dueDateCalendar || []).filter((d) => !d.fy || d.fy === fy);
  const slaItems: DeptNPracticeSummaryReport['slaItems'] = [];
  let overdueDeadlinesCount = 0;
  let urgentDeadlinesCount = 0;

  for (const dd of dueDates) {
    const dueStr = dd.extendedDueDate || dd.statutoryDueDate;
    const dueMs = dueStr ? new Date(dueStr).getTime() : NaN;
    const daysRemaining = Number.isNaN(dueMs)
      ? 30
      : Math.ceil((dueMs - now.getTime()) / (1000 * 60 * 60 * 24));

    let urgency: 'Overdue' | 'Immediate (<=7d)' | 'Upcoming (<=30d)' | 'On Track' = 'On Track';
    if (daysRemaining < 0) {
      urgency = 'Overdue';
      overdueDeadlinesCount += 1;
    } else if (daysRemaining <= 7) {
      urgency = 'Immediate (<=7d)';
      urgentDeadlinesCount += 1;
    } else if (daysRemaining <= 30) {
      urgency = 'Upcoming (<=30d)';
    }

    // Associate with scoped clients up to reasonable summary cap
    const targetClients = scopedClients.slice(0, 10);
    if (targetClients.length === 0) {
      slaItems.push({
        clientCode: 'PRACTICE',
        clientName: 'Firm Portfolio',
        suite: dd.suite,
        itemTitle: `${dd.returnType} (${dd.quarterOrPeriod})`,
        dueDate: dueStr,
        daysRemaining,
        urgency,
        recommendedAction:
          urgency === 'Overdue'
            ? 'Immediate partner escalation & late-fee / interest mitigation check.'
            : urgency === 'Immediate (<=7d)'
            ? 'Prioritise preparation & Stage 3 review this week.'
            : 'Track automated document collection checklist.',
      });
    } else {
      targetClients.forEach((client) => {
        slaItems.push({
          clientCode: client.code,
          clientName: client.name,
          suite: dd.suite,
          itemTitle: `${dd.returnType} (${dd.quarterOrPeriod})`,
          dueDate: dueStr,
          daysRemaining,
          urgency,
          recommendedAction:
            urgency === 'Overdue'
              ? 'Escalate overdue return; verify penalty/late fee computation.'
              : urgency === 'Immediate (<=7d)'
              ? 'Lock working papers & submit for Stage 3/4 sign-off.'
              : 'Schedule routine reconciliation.',
        });
      });
    }
  }

  // Open Compliance Tasks scoped to allowed clients
  const openTasks = (state.complianceTasks || []).filter((t) => {
    if (t.status === 'Completed') return false;
    if (t.fy && t.fy !== fy) return false;
    if (allowedSet === 'ALL') return true;
    const codeUpper = String(t.code || '').trim().toUpperCase();
    return scopedCodeSet.has(codeUpper);
  });

  // Scoped AI assignments awaiting review / blocked
  const scopedAssignments = store.listAssignments({
    clientCodes: allowedSet,
    fy,
  });
  const assignmentsAwaitingReviewCount = scopedAssignments.filter(
    (a) => a.status === 'Awaiting Human Review' || a.status === 'Quality Check'
  ).length;
  const blockedAssignmentsCount = scopedAssignments.filter((a) => a.status === 'Blocked').length;

  // Scoped unresolved exceptions
  const allScopedExceptions = store
    .listExceptions({ fy })
    .filter((ex) => allowedSet === 'ALL' || scopedCodeSet.has(String(ex.clientCode || '').trim().toUpperCase()));
  const openCriticalExceptionsCount = allScopedExceptions.filter(
    (ex) => ex.riskLevel === 'Critical' && (ex.resolutionStatus === 'Open' || ex.resolutionStatus === 'Under Review')
  ).length;

  // Staff allocation & client priority scoring
  const centralDocs = state.centralDocuments || [];
  const mandatoryCategories = ['PAN & Aadhaar', 'Bank Statements', 'GST Registration & Returns'];
  const staffAllocationGuidance = scopedClients.map((client) => {
    const code = String(client.code || '').trim().toUpperCase();
    const clientDocs = centralDocs.filter(
      (d) => String(d.clientCode || '').trim().toUpperCase() === code && (!d.fy || d.fy === fy)
    );
    const presentCategories = new Set(clientDocs.map((d) => String(d.subfolderName || d.docCategory || '')));
    const missingDocsCount = mandatoryCategories.filter((cat) => !presentCategories.has(cat)).length;
    const clientOpenEx = allScopedExceptions.filter(
      (ex) =>
        String(ex.clientCode || '').trim().toUpperCase() === code &&
        (ex.resolutionStatus === 'Open' || ex.resolutionStatus === 'Under Review')
    );
    const criticalWeight = clientOpenEx.filter((ex) => ex.riskLevel === 'Critical').length * 25;
    const highWeight = clientOpenEx.filter((ex) => ex.riskLevel === 'High').length * 10;
    const priorityScore = Math.min(100, missingDocsCount * 10 + criticalWeight + highWeight + overdueDeadlinesCount * 15);
    const suggestedRole =
      priorityScore >= 60 ? 'Partner / Senior Manager' : priorityScore >= 30 ? 'Team Leader / Reviewer' : 'Audit Article / Staff';
    return {
      clientCode: client.code,
      clientName: client.name,
      priorityScore,
      missingDocsCount,
      openExceptionsCount: clientOpenEx.length,
      suggestedRole,
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);

  const calcTrace: CalculationTrace = {
    id: uid('tr-deptn'),
    assignmentId,
    clientCode: scopedCodes[0] || 'PRACTICE',
    fy,
    governingAct: 'ICAI_SA',
    metricKey: 'PRACTICE_SLA_PRIORITY_INDEX',
    metricLabel: 'Practice SLA & Staff Allocation Load',
    deterministicEngineRef: 'deptQualityPracticeEngine.runDepartmentNPracticeMgmtAgent',
    statutoryProvision: 'Firm SLA Calendar, ICAI SQC 1 & Engagement Staffing Control',
    formulaDescription:
      'Priority Score = min(100, MissingDocs*10 + CriticalExceptions*25 + HighExceptions*10 + OverdueDeadlines*15)',
    sourceDocIds: [],
    inputs: {
      scopedClientCount: scopedClients.length,
      overdueDeadlinesCount,
      urgentDeadlinesCount,
      openTasksCount: openTasks.length,
      openCriticalExceptionsCount,
    },
    steps: [
      {
        stepNumber: 1,
        label: 'Filter Clients Strictly by Operator Allocation Scope',
        operation: 'Set intersection of clients vs allowedClientCodes',
        inputValues: { totalClientsInMaster: allClients.length },
        outputValue: scopedClients.length,
      },
      {
        stepNumber: 2,
        label: 'Evaluate Statutory Due Date Urgency & Open Exceptions',
        operation: 'Count overdue/<=7d deadlines + Critical unresolved exceptions',
        inputValues: {
          overdueDeadlinesCount,
          urgentDeadlinesCount,
          openCriticalExceptionsCount,
        },
        outputValue: overdueDeadlinesCount + urgentDeadlinesCount + openCriticalExceptionsCount,
      },
    ],
    finalValue: staffAllocationGuidance[0]?.priorityScore ?? 0,
    ruleVersion: 'CA360-DEPT-N-v1.0',
    validatedByQualityControl: true,
    computedAt: nowIso,
  };
  store.saveCalculationTrace(calcTrace);

  const wp: AiWorkingPaper = {
    id: uid('wp-deptn'),
    assignmentId,
    clientCode: scopedCodes.length === 1 ? scopedCodes[0] : 'PRACTICE',
    fy,
    department: 'N_PRACTICE_MGMT',
    linkedAuditArea: 'Practice Management & SLA Routing',
    title: `Department N Practice Workload & SLA Prioritisation Brief — FY ${fy}`,
    governingAct: 'ICAI_SA',
    version: 1,
    proceduresPerformed: [
      `Evaluated statutory due date calendar (${dueDates.length} entries) within operator's authorized client scope (${scopedClients.length} client(s)).`,
      `Audited pending compliance tasks (${openTasks.length}) and AI assignments awaiting review (${assignmentsAwaitingReviewCount}).`,
      `Calculated missing mandatory document counts and open exception weights per client.`,
    ],
    findingsSummary: `${overdueDeadlinesCount} overdue deadline(s), ${urgentDeadlinesCount} immediate (<=7d) deadline(s), ${blockedAssignmentsCount} blocked AI assignment(s), and ${openCriticalExceptionsCount} Critical open exception(s) across ${scopedClients.length} scoped client(s).`,
    conclusion:
      overdueDeadlinesCount > 0 || openCriticalExceptionsCount > 0
        ? 'Immediate Partner/Team Leader intervention advised on high-priority SLA clients listed in schedule.'
        : 'Practice workload within SLA tolerances.',
    sections: [
      {
        heading: 'Client Priority & Staffing Matrix',
        narrative: 'Ranked strictly within requesting operator client scope.',
        tableHeaders: ['Client Code', 'Client Name', 'Priority Score', 'Missing Docs', 'Open Exceptions', 'Suggested Allocation'],
        tableRows: staffAllocationGuidance.slice(0, 25).map((g) => [
          g.clientCode,
          g.clientName,
          g.priorityScore,
          g.missingDocsCount,
          g.openExceptionsCount,
          g.suggestedRole,
        ]),
        traceIds: [calcTrace.id],
      },
    ],
    evidenceDocIds: [],
    calculationTraceIds: [calcTrace.id],
    exceptionIds: [],
    approvalStage: 'AI_PREPARATION',
    preparedBy: `CA360 Practice Agent (${actorName})`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.saveWorkingPaper(wp);

  store.appendAuditLog({
    userId: actor.id,
    userName: actorName,
    userRole: actor.role || 'Staff',
    fy,
    department: 'N_PRACTICE_MGMT',
    action: 'RUN_DEPT_N_PRACTICE_RADAR',
    outcome: 'Completed',
    summary: `Generated scoped Practice Management SLA brief across ${scopedClients.length} client(s); overdue=${overdueDeadlinesCount}, criticalExceptions=${openCriticalExceptionsCount}.`,
  });

  return {
    reportId: uid('deptn'),
    assignmentId,
    fy,
    scopedClientCount: scopedClients.length,
    scopedClientCodes: scopedCodes,
    overdueDeadlinesCount,
    urgentDeadlinesCount,
    openComplianceTasksCount: openTasks.length,
    assignmentsAwaitingReviewCount,
    blockedAssignmentsCount,
    openCriticalExceptionsCount,
    slaItems: slaItems.slice(0, 40),
    staffAllocationGuidance,
    calculationTraces: [calcTrace],
    workingPaper: wp,
    createdAt: nowIso,
  };
}
