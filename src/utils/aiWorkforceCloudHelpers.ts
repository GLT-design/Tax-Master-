import type {
  AiActivityAuditLog,
  AiApprovalStage,
  AiAssignment,
  AiAssignmentStatus,
  AiAuditException,
  AiSeverityLevel,
  AiWorkingPaper,
  AiWorkforcePolicy,
  CalculationTrace,
} from '../types';
import {
  clampString,
  deriveSafeCloudId,
  nonNegInt,
  nonNegNum,
} from './payrollCloudHelpers';

const VALID_IT_ACTS = new Set<string>(['ACT_1961', 'ACT_2025']);
const VALID_ASSIGNMENT_STATUSES = new Set<AiAssignmentStatus>([
  'Queued',
  'Running',
  'Quality Check',
  'Awaiting Human Review',
  'Approved',
  'Rejected',
  'Blocked',
]);
const VALID_APPROVAL_STAGES = new Set<AiApprovalStage>([
  'AI_PREPARATION',
  'AI_QUALITY_CHECK',
  'PROFESSIONAL_REVIEW',
  'FINAL_AUTHORISATION',
]);
const VALID_RISK_LEVELS = new Set<AiSeverityLevel>(['Critical', 'High', 'Medium', 'Low']);
const VALID_EX_STATUSES = new Set<AiAuditException['resolutionStatus']>([
  'Open',
  'Under Review',
  'Resolved',
  'Accepted Risk',
  'False Positive',
]);
const VALID_LOG_OUTCOMES = new Set<AiActivityAuditLog['outcome']>([
  'Allowed',
  'Denied',
  'Completed',
  'Failed',
  'Approved',
  'Rejected',
]);

export function getAiWorkforceWorkspaceId(ownerUid: string): string {
  const cleanUid = deriveSafeCloudId(ownerUid, 'usr').slice(0, 48);
  return deriveSafeCloudId(`aiwf_${cleanUid}`, 'aiwf');
}

export function buildCloudAiWorkforceWorkspaceFields(params: {
  ownerId: string;
  workspaceId: string;
  firmName: string;
  assignmentsCount: number;
  workingPapersCount: number;
  openExceptionsCount: number;
  updatedBy: string;
}) {
  return {
    ownerId: deriveSafeCloudId(params.ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(params.workspaceId, 'aiwf'),
    firmName: clampString(params.firmName, 160, 'TaxMaster Pro Practice'),
    assignmentsCount: nonNegInt(params.assignmentsCount),
    workingPapersCount: nonNegInt(params.workingPapersCount),
    openExceptionsCount: nonNegInt(params.openExceptionsCount),
    updatedBy: clampString(params.updatedBy, 120, 'Partner'),
  };
}

export function buildCloudAiAssignmentFields(
  item: AiAssignment,
  ownerId: string,
  workspaceId: string
) {
  const assignmentId = deriveSafeCloudId(item.id, 'asg');
  const governingItAct = VALID_IT_ACTS.has(item.governingItAct)
    ? item.governingItAct
    : 'ACT_2025';
  const status = VALID_ASSIGNMENT_STATUSES.has(item.status)
    ? item.status
    : 'Awaiting Human Review';
  const approvalStage = VALID_APPROVAL_STAGES.has(item.approvalStage)
    ? item.approvalStage
    : 'AI_PREPARATION';

  return {
    assignmentId,
    payload: {
      ownerId: deriveSafeCloudId(ownerId, 'owner'),
      workspaceId: deriveSafeCloudId(workspaceId, 'aiwf'),
      assignmentId,
      clientCode: clampString(item.clientCode, 40, 'GENERAL'),
      clientName: clampString(item.clientName || item.clientCode, 160, 'Client Entity'),
      fy: clampString(item.fy, 24, '2026-27').padEnd(2, '0'),
      governingItAct: governingItAct as 'ACT_1961' | 'ACT_2025',
      status,
      approvalStage,
      summaryMarkdown: clampString(
        item.consolidatedReportMarkdown || item.instruction || 'AI Assignment Summary',
        16000,
        'AI Assignment Summary'
      ),
      requestedByUserId: clampString(item.requestedByUserId || ownerId, 128, 'system'),
    },
  };
}

export function buildCloudAiWorkingPaperFields(
  wp: AiWorkingPaper,
  ownerId: string,
  workspaceId: string
) {
  const workingPaperId = deriveSafeCloudId(wp.id, 'wp');
  const assignmentId = deriveSafeCloudId(wp.assignmentId, 'asg');
  const approvalStage = VALID_APPROVAL_STAGES.has(wp.approvalStage)
    ? wp.approvalStage
    : 'AI_PREPARATION';

  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'aiwf'),
    workingPaperId,
    assignmentId,
    clientCode: clampString(wp.clientCode, 40, 'GENERAL'),
    fy: clampString(wp.fy, 24, '2026-27').padEnd(2, '0'),
    department: clampString(wp.department, 48, 'MASTER'),
    title: clampString(wp.title, 220, 'AI Working Paper'),
    approvalStage,
    findingsSummary: clampString(wp.findingsSummary || wp.conclusion, 4000, 'Findings recorded'),
    preparedBy: clampString(wp.preparedBy, 120, 'CA360 AI Specialist'),
  };
  if (wp.authorizedBy?.trim()) {
    payload.authorizedBy = clampString(wp.authorizedBy, 120);
  }
  return { workingPaperId, payload };
}

export function buildCloudAiExceptionFields(
  ex: AiAuditException,
  ownerId: string,
  workspaceId: string
) {
  const exceptionId = deriveSafeCloudId(ex.id, 'ex');
  const assignmentId = deriveSafeCloudId(ex.assignmentId, 'asg');
  const riskLevel = VALID_RISK_LEVELS.has(ex.riskLevel) ? ex.riskLevel : 'Medium';
  const resolutionStatus = VALID_EX_STATUSES.has(ex.resolutionStatus)
    ? ex.resolutionStatus
    : 'Open';

  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'aiwf'),
    exceptionId,
    assignmentId,
    clientCode: clampString(ex.clientCode, 40, 'GENERAL'),
    fy: clampString(ex.fy, 24, '2026-27').padEnd(2, '0'),
    department: clampString(ex.department, 48, 'MASTER'),
    title: clampString(ex.title, 220, 'Audit Exception'),
    riskLevel,
    exposureAmount: nonNegNum(ex.exposureAmount),
    resolutionStatus,
  };
  if (ex.resolvedBy?.trim()) {
    payload.resolvedBy = clampString(ex.resolvedBy, 120);
  }
  return { exceptionId, payload };
}

export function buildCloudAiCalcTraceFields(
  tr: CalculationTrace,
  ownerId: string,
  workspaceId: string
) {
  const traceId = deriveSafeCloudId(tr.id, 'tr');
  const assignmentId = deriveSafeCloudId(tr.assignmentId, 'asg');
  const rawTraceJson = JSON.stringify({
    metricLabel: tr.metricLabel,
    formulaDescription: tr.formulaDescription,
    finalValue: tr.finalValue,
    ruleVersion: tr.ruleVersion,
    steps: (tr.steps || []).slice(0, 20),
    computedAt: tr.computedAt,
  });
  const traceJson = rawTraceJson.length >= 2 && rawTraceJson.length <= 16000
    ? rawTraceJson
    : rawTraceJson.slice(0, 16000);

  return {
    traceId,
    payload: {
      ownerId: deriveSafeCloudId(ownerId, 'owner'),
      workspaceId: deriveSafeCloudId(workspaceId, 'aiwf'),
      traceId,
      assignmentId,
      clientCode: clampString(tr.clientCode, 40, 'GENERAL'),
      fy: clampString(tr.fy, 24, '2026-27').padEnd(2, '0'),
      governingAct: clampString(tr.governingAct, 32, 'ACT_2025'),
      metricKey: clampString(tr.metricKey, 120, 'metric'),
      statutoryProvision: clampString(tr.statutoryProvision, 200, 'Applicable Statutory Provision'),
      validatedByQualityControl: Boolean(tr.validatedByQualityControl),
      traceJson: traceJson.length >= 2 ? traceJson : '{}',
    },
  };
}

export function buildCloudAiAuditLogFields(
  log: AiActivityAuditLog,
  ownerId: string,
  workspaceId: string
) {
  const logId = deriveSafeCloudId(log.id, 'ailog');
  const outcome = VALID_LOG_OUTCOMES.has(log.outcome) ? log.outcome : 'Completed';
  return {
    logId,
    payload: {
      ownerId: deriveSafeCloudId(ownerId, 'owner'),
      workspaceId: deriveSafeCloudId(workspaceId, 'aiwf'),
      logId,
      userId: clampString(log.userId || ownerId, 128, 'system'),
      department: clampString(log.department || 'MASTER', 48, 'MASTER'),
      action: clampString(log.action, 80, 'AI_ACTIVITY'),
      outcome,
      summary: clampString(log.summary, 600, 'AI Workforce activity recorded'),
    },
  };
}

export function buildCloudAiPolicyFields(
  policy: AiWorkforcePolicy,
  ownerId: string,
  workspaceId: string,
  policyId = 'firm_default'
) {
  const safePolicyId = deriveSafeCloudId(policyId, 'pol');
  const autonomy = Math.min(3, Math.max(1, Math.round(Number(policy.defaultMaxAutonomyLevel) || 2)));
  const budget = Math.max(10000, Math.round(Number(policy.dailyFirmTokenBudget) || 500000));
  return {
    policyId: safePolicyId,
    payload: {
      ownerId: deriveSafeCloudId(ownerId, 'owner'),
      workspaceId: deriveSafeCloudId(workspaceId, 'aiwf'),
      policyId: safePolicyId,
      defaultMaxAutonomyLevel: autonomy,
      requirePartnerStage4SignOff: Boolean(policy.requirePartnerStage4SignOff),
      redactPiiBeforeModel: policy.redactPiiBeforeModel !== false,
      dailyFirmTokenBudget: budget,
      updatedBy: clampString(policy.updatedBy, 120, 'Partner'),
    },
  };
}
