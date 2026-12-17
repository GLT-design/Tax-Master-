import React, { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  ManagedSuiteId,
  PracticeAssignmentRecord,
  PracticeAssignmentStatus,
  PracticeCommunicationEntry,
  PracticeEscalationConfig,
  PracticeNotificationRecord,
  PracticePriorityTier,
  PracticeWhoMustAct,
} from '../../types';
import { isAdminUser, resolveEffectiveAllowedClientCodes } from '../../utils/accessGovernanceEngine';
import {
  buildCompletionReportText,
  computePracticePriority,
  DEFAULT_ESCALATION_CONFIG,
  evaluatePendingWorkEscalations,
  executeAutonomousPracticeStep,
  getEffectivePriority,
  isAssignmentOverdue,
  isAssignmentPendingWork,
  PRACTICE_ASSIGNMENT_STATUSES,
  recoverInterruptedAssignments,
  syncPracticeAssignmentsFromState,
} from '../../utils/practiceManagerEngine';
import { todayISO, uid } from '../../utils/tds';
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Bot,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileWarning,
  Filter,
  FolderClock,
  Info,
  KeyRound,
  MailCheck,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';

export type PracticeManagerSubPanel =
  | 'command_centre'
  | 'my_assignments'
  | 'all_assignments'
  | 'critical_compliance'
  | 'pending_work'
  | 'staff_allocation'
  | 'client_followups'
  | 'departmental_notices'
  | 'review_approval'
  | 'completed_work'
  | 'ai_insights'
  | 'activity_log';

interface CentralPracticeManagerPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  onOpenSuite?: (suite: ManagedSuiteId, subTab?: string) => void;
  onDispatchToAiDepartment?: (clientCode: string, fy: string, prompt: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const PANEL_TABS: Array<{ id: PracticeManagerSubPanel; label: string }> = [
  { id: 'command_centre', label: '1. AI Command Centre' },
  { id: 'my_assignments', label: '2. My Assignments' },
  { id: 'all_assignments', label: '3. All Practice Assignments' },
  { id: 'critical_compliance', label: '4. Critical Compliance' },
  { id: 'pending_work', label: '5. Pending Work Control' },
  { id: 'staff_allocation', label: '6. Staff Allocation' },
  { id: 'client_followups', label: '7. Client Follow-ups' },
  { id: 'departmental_notices', label: '8. Departmental Notices' },
  { id: 'review_approval', label: '9. Review & Approval' },
  { id: 'completed_work', label: '10. Completed Work' },
  { id: 'ai_insights', label: '11. AI Insights' },
  { id: 'activity_log', label: '12. Activity & Audit Log' },
];

const PRIORITY_STYLE: Record<PracticePriorityTier, string> = {
  P0: 'bg-rose-50 text-rose-800 border-rose-300',
  P1: 'bg-amber-50 text-amber-800 border-amber-300',
  P2: 'bg-sky-50 text-sky-800 border-sky-300',
  P3: 'bg-slate-100 text-slate-700 border-slate-300',
};

const PRIORITY_LABEL: Record<PracticePriorityTier, string> = {
  P0: 'P0 – Critical',
  P1: 'P1 – High',
  P2: 'P2 – Normal',
  P3: 'P3 – Planned',
};

export const CentralPracticeManagerPanel: React.FC<CentralPracticeManagerPanelProps> = ({
  state,
  currentUser,
  onMutateState,
  onOpenSuite,
  onDispatchToAiDepartment,
  onNotify,
}) => {
  const [subPanel, setSubPanel] = useState<PracticeManagerSubPanel>('command_centre');
  const [searchText, setSearchText] = useState('');
  const [filterPriority, setFilterPriority] = useState<PracticePriorityTier | 'ALL'>('ALL');
  const [filterStatus, setFilterStatus] = useState<PracticeAssignmentStatus | 'ALL'>('ALL');
  const [filterSuite, setFilterSuite] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string>('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [showEscalationCfg, setShowEscalationCfg] = useState(false);

  // Override / Complete modals
  const [overrideTarget, setOverrideTarget] = useState<PracticeAssignmentRecord | null>(null);
  const [overrideTier, setOverrideTier] = useState<PracticePriorityTier>('P0');
  const [overrideReason, setOverrideReason] = useState('');

  const [completeTarget, setCompleteTarget] = useState<PracticeAssignmentRecord | null>(null);
  const [completionSummary, setCompletionSummary] = useState('');
  const [completionAckRef, setCompletionAckRef] = useState('');

  const [newForm, setNewForm] = useState({
    clientCode: state.ui?.client || (state.clients?.[0]?.code ?? 'GENERAL'),
    suite: 'incometax' as ManagedSuiteId,
    category: 'ITR Filing & Reconciliation',
    description: '',
    dueDate: todayISO(),
    assignedStaff: currentUser?.name || '',
    isNotice: false,
    emergencyCritical: false,
  });

  const isAdmin = isAdminUser(currentUser);
  const actorName = currentUser?.name || currentUser?.username || 'Practice Operator';
  const today = todayISO();
  const escalationConfig: PracticeEscalationConfig =
    state.practiceEscalationConfig || DEFAULT_ESCALATION_CONFIG;

  const allowedClientScope = useMemo(
    () => resolveEffectiveAllowedClientCodes(currentUser, state),
    [currentUser, state]
  );

  const scopedClients = useMemo(
    () =>
      (state.clients || []).filter(
        (c) =>
          !c.archived &&
          (allowedClientScope === 'ALL' ||
            allowedClientScope.has(String(c.code || '').trim().toUpperCase()))
      ),
    [state.clients, allowedClientScope]
  );

  const assignments = useMemo(
    () => syncPracticeAssignmentsFromState(state, currentUser),
    [state, currentUser]
  );

  // Persist synchronized / interrupted-recovered register lazily when new source obligations appear
  useEffect(() => {
    if (!onMutateState) return;
    const storedCount = (state.practiceAssignments || []).length;
    const hasInterrupted = (state.practiceAssignments || []).some(
      (r) => r.status === 'Analysing' || Boolean(r.interruptedAt)
    );
    if (assignments.length > storedCount || hasInterrupted) {
      const { recovered, recoveredCount } = recoverInterruptedAssignments(assignments, actorName);
      onMutateState((prev) => ({
        ...prev,
        practiceAssignments: recovered,
      }));
      if (recoveredCount > 0) {
        onNotify?.(
          `Recovered ${recoveredCount} interrupted AI Practice assignment(s) safely.`,
          'info'
        );
      }
    }
  }, [assignments.length]);

  const selectedAssignment = useMemo(
    () => assignments.find((a) => a.assignmentId === selectedId) || assignments[0] || null,
    [assignments, selectedId]
  );

  // 13 Dashboard KPIs strictly from live Assignment Register + Recon + DocIntel
  const kpis = useMemo(() => {
    const inSevenDays = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    return {
      total: assignments.length,
      critical: assignments.filter(
        (a) => getEffectivePriority(a) === 'P0' && isAssignmentPendingWork(a)
      ).length,
      high: assignments.filter(
        (a) => getEffectivePriority(a) === 'P1' && isAssignmentPendingWork(a)
      ).length,
      inProgress: assignments.filter(
        (a) => a.status === 'In Progress' || a.status === 'Analysing' || a.status === 'Assigned'
      ).length,
      completed: assignments.filter((a) => a.status === 'Completed').length,
      overdue: assignments.filter((a) => isAssignmentOverdue(a, today)).length,
      blocked: assignments.filter((a) => a.status === 'Blocked').length,
      awaitingDocs: assignments.filter(
        (a) => a.status === 'Waiting for Documents' || a.missingDocuments.length > 0
      ).length,
      awaitingReview: assignments.filter((a) => a.status === 'Awaiting Review').length,
      awaitingApproval: assignments.filter(
        (a) => a.status === 'Awaiting Approval' || a.approvalRequest?.status === 'Pending Approval'
      ).length,
      upcomingDeadlines: assignments.filter(
        (a) =>
          isAssignmentPendingWork(a) &&
          a.dueDate &&
          a.dueDate >= today &&
          a.dueDate <= inSevenDays
      ).length,
      failedJobs:
        assignments.filter((a) => Boolean(a.failedJobDetail) || Boolean(a.interruptedAt)).length +
        (state.documentIntelligenceRecords || []).filter(
          (d) =>
            d.extractionStatus === 'Failed' ||
            d.extractionStatus === 'Password Required'
        ).length,
      outstandingClientResponses: assignments.filter(
        (a) => a.status === 'Waiting for Client' || a.whoMustActNext === 'Client'
      ).length,
    };
  }, [assignments, state.documentIntelligenceRecords, today]);

  const filteredList = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return assignments.filter((a) => {
      if (subPanel === 'my_assignments') {
        const myName = (currentUser?.name || '').toLowerCase();
        const mine =
          a.assignedStaffId === currentUser?.id ||
          (myName && a.assignedStaff.toLowerCase().includes(myName)) ||
          a.responsiblePerson.toLowerCase().includes(myName);
        if (!mine) return false;
      } else if (subPanel === 'critical_compliance') {
        const pr = getEffectivePriority(a);
        if (pr !== 'P0' && pr !== 'P1' && !isAssignmentOverdue(a, today)) return false;
      } else if (subPanel === 'pending_work') {
        if (!isAssignmentPendingWork(a)) return false;
      } else if (subPanel === 'client_followups') {
        if (
          a.status !== 'Waiting for Documents' &&
          a.status !== 'Waiting for Client' &&
          a.whoMustActNext !== 'Client' &&
          a.missingDocuments.length === 0
        ) {
          return false;
        }
      } else if (subPanel === 'departmental_notices') {
        if (!/notice|default|rectif|demand|hearing/i.test(`${a.category} ${a.description}`)) {
          return false;
        }
      } else if (subPanel === 'review_approval') {
        if (
          a.status !== 'Awaiting Review' &&
          a.status !== 'Awaiting Approval' &&
          a.approvalRequest?.status !== 'Pending Approval'
        ) {
          return false;
        }
      } else if (subPanel === 'completed_work') {
        if (a.status !== 'Completed') return false;
      }

      if (filterPriority !== 'ALL' && getEffectivePriority(a) !== filterPriority) return false;
      if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
      if (filterSuite !== 'ALL' && a.suite !== filterSuite) return false;

      if (q) {
        const hay = [
          a.assignmentId,
          a.clientCode,
          a.clientName,
          a.panOrGstinOrTan,
          a.category,
          a.description,
          a.assignedStaff,
          a.whoMustActNext,
          a.nextActionRequired,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    assignments,
    subPanel,
    filterPriority,
    filterStatus,
    filterSuite,
    searchText,
    currentUser,
    today,
  ]);

  const mutateAssignments = (
    updater: (list: PracticeAssignmentRecord[]) => PracticeAssignmentRecord[],
    extra?: (prev: AppState) => Partial<AppState>
  ) => {
    if (!onMutateState) return;
    onMutateState((prev) => {
      const current = syncPracticeAssignmentsFromState(prev, currentUser);
      const nextList = updater(current);
      return {
        ...prev,
        ...(extra ? extra(prev) : {}),
        practiceAssignments: nextList,
      };
    });
  };

  const handleRunEscalationSweep = () => {
    if (!onMutateState) return;
    const { updatedAssignments, newNotifications } = evaluatePendingWorkEscalations({
      assignments,
      config: escalationConfig,
      appUsers: state.appUsers,
    });
    onMutateState((prev) => ({
      ...prev,
      practiceAssignments: updatedAssignments,
      practiceNotifications: [...newNotifications, ...(prev.practiceNotifications || [])].slice(0, 200),
    }));
    onNotify?.(
      newNotifications.length > 0
        ? `Escalation sweep triggered ${newNotifications.length} alert(s) across Employee → TL → Manager → Admin.`
        : 'All open assignments remain within configured SLA thresholds.',
      newNotifications.length > 0 ? 'warning' : 'success'
    );
  };

  const handleExecuteAutonomousStep = (assignment: PracticeAssignmentRecord) => {
    const res = executeAutonomousPracticeStep({
      assignment,
      state,
      actorName,
    });
    mutateAssignments(
      (list) => list.map((r) => (r.assignmentId === assignment.assignmentId ? res.updatedAssignment : r)),
      (prev) => ({
        practiceNotifications: [res.notification, ...(prev.practiceNotifications || [])].slice(0, 200),
        practiceCommunicationLog: res.draftCommunication
          ? [res.draftCommunication, ...(prev.practiceCommunicationLog || [])].slice(0, 200)
          : prev.practiceCommunicationLog,
      })
    );
    setSelectedId(res.updatedAssignment.assignmentId);
    onNotify?.(
      `${assignment.assignmentId}: ${res.updatedAssignment.status} — ${res.updatedAssignment.nextActionRequired}`,
      res.updatedAssignment.status === 'Waiting for Documents' ? 'warning' : 'success'
    );
  };

  const handleBatchAutonomousSweep = () => {
    const candidates = assignments.filter(
      (a) => a.status === 'New' || a.status === 'Received' || a.status === 'Assigned'
    );
    if (candidates.length === 0) {
      onNotify?.('No New/Received/Assigned items awaiting initial autonomous processing.', 'info');
      return;
    }
    const updatedMap = new Map<string, PracticeAssignmentRecord>();
    const newNotes: PracticeNotificationRecord[] = [];
    const newComms: PracticeCommunicationEntry[] = [];
    for (const a of candidates.slice(0, 25)) {
      const res = executeAutonomousPracticeStep({ assignment: a, state, actorName });
      updatedMap.set(a.assignmentId, res.updatedAssignment);
      newNotes.push(res.notification);
      if (res.draftCommunication) newComms.push(res.draftCommunication);
    }
    mutateAssignments(
      (list) => list.map((r) => updatedMap.get(r.assignmentId) || r),
      (prev) => ({
        practiceNotifications: [...newNotes, ...(prev.practiceNotifications || [])].slice(0, 200),
        practiceCommunicationLog: [...newComms, ...(prev.practiceCommunicationLog || [])].slice(0, 200),
      })
    );
    onNotify?.(`Autonomous AI processed ${updatedMap.size} assignment(s) and flagged approval gates cleanly.`, 'success');
  };

  const handleApproveGate = (assignment: PracticeAssignmentRecord, approve: boolean) => {
    const nowIso = new Date().toISOString();
    mutateAssignments(
      (list) =>
        list.map((r) => {
          if (r.assignmentId !== assignment.assignmentId) return r;
          return {
            ...r,
            status: approve ? 'Awaiting Review' : 'Blocked',
            whoMustActNext: approve ? 'Employee' : 'Employee',
            nextActionRequired: approve
              ? 'Execute approved portal/payment step (OTP/DSC by authorised user) & attach Completion Evidence'
              : 'Revise draft per rejection remarks',
            finalApprovalStatus: approve ? 'Approved' : 'Rejected',
            approvalRequest: r.approvalRequest
              ? {
                  ...r.approvalRequest,
                  status: approve ? 'Approved' : 'Rejected',
                  decidedBy: actorName,
                  decidedAt: nowIso,
                  decisionNote: approve ? 'Authorised by Partner/Admin' : 'Returned for revision',
                }
              : undefined,
            lastUpdate: nowIso,
            activityLog: [
              {
                id: uid(),
                timestamp: nowIso,
                actor: actorName,
                action: approve ? 'APPROVAL_GRANTED' : 'APPROVAL_REJECTED',
                detail: approve
                  ? `Approved ${r.approvalRequest?.actionType || 'Action'} — ready for evidence-backed completion.`
                  : 'Rejected approval gate and returned for correction.',
              },
              ...r.activityLog,
            ].slice(0, 60),
          };
        }),
      (prev) => ({
        practiceNotifications: [
          {
            id: uid(),
            eventType: approve ? ('Assignment allocated' as const) : ('Approval pending' as const),
            severity: approve ? ('success' as const) : ('warning' as const),
            title: `${approve ? 'Approved' : 'Returned'}: ${assignment.clientCode} (${assignment.category})`,
            message: approve
              ? `${actorName} authorised ${assignment.approvalRequest?.actionType || 'execution'}. Complete portal step and log evidence.`
              : `${actorName} returned ${assignment.assignmentId} for corrections.`,
            clientCode: assignment.clientCode,
            suite: assignment.suite,
            assignmentId: assignment.assignmentId,
            read: false,
            createdAt: nowIso,
          },
          ...(prev.practiceNotifications || []),
        ].slice(0, 200),
      })
    );
    onNotify?.(
      approve
        ? `Authorisation granted for ${assignment.assignmentId}. Complete user-controlled OTP/DSC step and record evidence.`
        : `Returned ${assignment.assignmentId} for revision.`,
      approve ? 'success' : 'warning'
    );
  };

  const handleSaveCompletionWithEvidence = (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    if (!completionSummary.trim()) {
      onNotify?.('Completion evidence summary is mandatory before closing an assignment.', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    mutateAssignments(
      (list) =>
        list.map((r) => {
          if (r.assignmentId !== completeTarget.assignmentId) return r;
          const completedRec: PracticeAssignmentRecord = {
            ...r,
            status: 'Completed',
            whoMustActNext: 'None',
            nextActionRequired: 'Completed & archived',
            pendingActivities: [],
            completedActivities: Array.from(
              new Set([...r.completedActivities, `Completed & verified by ${actorName}`])
            ),
            finalApprovalStatus: 'Approved',
            completionEvidence: {
              outputSummary: completionSummary.trim(),
              portalAckOrRef: completionAckRef.trim() || undefined,
              validationPassed: true,
              verifiedBy: actorName,
              verifiedAt: nowIso,
            },
            lastUpdate: nowIso,
            activityLog: [
              {
                id: uid(),
                timestamp: nowIso,
                actor: actorName,
                action: 'COMPLETED_WITH_EVIDENCE',
                detail: `${completionSummary.trim()}${completionAckRef ? ` · Ref: ${completionAckRef}` : ''}`,
              },
              ...r.activityLog,
            ].slice(0, 60),
          };
          completedRec.aiCompletionReport = buildCompletionReportText(completedRec);
          return completedRec;
        }),
      (prev) => ({
        practiceNotifications: [
          {
            id: uid(),
            eventType: 'Task completed' as const,
            severity: 'success' as const,
            title: `Completed: ${completeTarget.clientCode} — ${completeTarget.category}`,
            message: completionSummary.trim(),
            clientCode: completeTarget.clientCode,
            suite: completeTarget.suite,
            assignmentId: completeTarget.assignmentId,
            read: false,
            createdAt: nowIso,
          },
          ...(prev.practiceNotifications || []),
        ].slice(0, 200),
      })
    );
    setCompleteTarget(null);
    setCompletionSummary('');
    setCompletionAckRef('');
    onNotify?.('Assignment verified & marked Completed with evidence.', 'success');
  };

  const handleApplyPriorityOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || !isAdmin) return;
    if (!overrideReason.trim()) {
      onNotify?.('Admin priority override requires a recorded reason.', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    mutateAssignments((list) =>
      list.map((r) =>
        r.assignmentId === overrideTarget.assignmentId
          ? {
              ...r,
              priorityOverride: {
                tier: overrideTier,
                reason: overrideReason.trim(),
                overriddenBy: actorName,
                overriddenAt: nowIso,
              },
              lastUpdate: nowIso,
              activityLog: [
                {
                  id: uid(),
                  timestamp: nowIso,
                  actor: actorName,
                  action: 'ADMIN_PRIORITY_OVERRIDE',
                  detail: `Changed priority to ${overrideTier} — Reason: ${overrideReason.trim()}`,
                },
                ...r.activityLog,
              ].slice(0, 60),
            }
          : r
      )
    );
    setOverrideTarget(null);
    setOverrideReason('');
    onNotify?.(`Priority overridden to ${overrideTier} with audit reason.`, 'success');
  };

  const handleCreateAssignment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.description.trim()) {
      onNotify?.('Enter an assignment description.', 'warning');
      return;
    }
    const cObj = (state.clients || []).find((c) => c.code === newForm.clientCode);
    const fy = state.ui?.fy || '2026-27';
    const prio = computePracticePriority({
      dueDate: newForm.dueDate,
      isDepartmentNotice: newForm.isNotice,
      emergencyOrManagementCritical: newForm.emergencyCritical,
      isReturnFiling: true,
    });
    const nowIso = new Date().toISOString();
    const id = `ASG-MAN-${Date.now().toString(36).toUpperCase()}`;
    const staffObj = (state.appUsers || []).find((u) => u.name === newForm.assignedStaff);
    const rec: PracticeAssignmentRecord = {
      assignmentId: id,
      clientCode: cObj?.code || newForm.clientCode,
      clientName: cObj?.name || newForm.clientCode,
      panOrGstinOrTan: [cObj?.pan, cObj?.gstin, cObj?.tan].filter(Boolean).join(' · ') || 'ID Pending',
      suite: newForm.suite,
      category: newForm.category,
      description: newForm.description.trim(),
      fy,
      assessmentOrTaxYear: fy === '2026-27' ? 'TY 2026-27 (Act 2025)' : 'AY 2026-27',
      periodLabel: fy,
      responsiblePerson: newForm.assignedStaff || actorName,
      assignedStaffId: staffObj?.id || currentUser?.id,
      assignedStaff: newForm.assignedStaff || actorName,
      assignedManager: 'Practice Manager',
      teamLeader: 'Team Leader',
      priority: prio.priority,
      priorityScore: prio.score,
      priorityReasons: prio.reasons,
      creationDate: today,
      startDate: today,
      dueDate: newForm.dueDate,
      expectedCompletionDate: newForm.dueDate,
      status: 'Received',
      whoMustActNext: 'AI Agent',
      nextActionRequired: 'Run autonomous document & tax analysis',
      nextActionDueDate: newForm.dueDate,
      requiredDocuments: ['Relevant Books / Portal Extract'],
      missingDocuments: [],
      completedActivities: [`Created by ${actorName}`],
      pendingActivities: ['Initial AI document scan & calculation'],
      dependencies: [],
      escalationLevel: 0,
      escalationHistory: [],
      reviewer: 'Partner / Admin',
      finalApprovalStatus: 'Not Started',
      lastUpdate: nowIso,
      activityLog: [
        {
          id: uid(),
          timestamp: nowIso,
          actor: actorName,
          action: 'ASSIGNMENT_RECEIVED',
          detail: `${newForm.category}: ${newForm.description.trim()}`,
        },
      ],
    };

    mutateAssignments(
      (list) => [rec, ...list],
      (prev) => ({
        practiceNotifications: [
          {
            id: uid(),
            eventType: 'Assignment received' as const,
            severity: prio.priority === 'P0' ? ('critical' as const) : ('info' as const),
            title: `New Assignment (${prio.priority}): ${rec.clientCode}`,
            message: `${rec.category} allocated to ${rec.assignedStaff} · Due ${rec.dueDate}`,
            clientCode: rec.clientCode,
            suite: rec.suite,
            assignmentId: id,
            read: false,
            createdAt: nowIso,
          },
          ...(prev.practiceNotifications || []),
        ].slice(0, 200),
      })
    );
    setSelectedId(id);
    setShowNewModal(false);
    setNewForm((f) => ({ ...f, description: '' }));
    onNotify?.(`Created Assignment ${id} (${PRIORITY_LABEL[prio.priority]}).`, 'success');
  };

  const handleReassignStaff = (assignmentId: string, staffName: string) => {
    const staffObj = (state.appUsers || []).find((u) => u.name === staffName);
    const nowIso = new Date().toISOString();
    mutateAssignments((list) =>
      list.map((r) =>
        r.assignmentId === assignmentId
          ? {
              ...r,
              assignedStaff: staffName,
              assignedStaffId: staffObj?.id || r.assignedStaffId,
              responsiblePerson: staffName,
              status: r.status === 'New' || r.status === 'Received' ? 'Assigned' : r.status,
              lastUpdate: nowIso,
              activityLog: [
                {
                  id: uid(),
                  timestamp: nowIso,
                  actor: actorName,
                  action: 'REASSIGNED',
                  detail: `Reassigned to ${staffName}`,
                },
                ...r.activityLog,
              ].slice(0, 60),
            }
          : r
      )
    );
    onNotify?.(`Reassigned ${assignmentId} to ${staffName}.`, 'info');
  };

  const handleApproveAndSendComm = (comm: PracticeCommunicationEntry) => {
    if (!isAdmin && currentUser?.role !== 'Manager' && currentUser?.role !== 'Team Leader') {
      onNotify?.('Authorised CA/Manager approval required before sending client email.', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    if (!onMutateState) return;
    onMutateState((prev) => ({
      ...prev,
      practiceCommunicationLog: (prev.practiceCommunicationLog || []).map((c) =>
        c.id === comm.id
          ? { ...c, approvalStatus: 'Approved & Sent', approvedBy: actorName, sentAt: nowIso }
          : c
      ),
    }));
    onNotify?.(`Approved & logged communication to ${comm.recipientEmail}.`, 'success');
  };

  // Staff workload metrics + Leave awareness
  const staffRoster = useMemo(() => {
    const users = (state.appUsers || []).filter((u) => u.active);
    const leaveToday = new Set(
      (state.payrollLeaveRequests || [])
        .filter((lv) => lv.status === 'Approved' && lv.fromDate <= today && lv.toDate >= today)
        .map((lv) => (lv.employeeName || '').toLowerCase())
    );
    return users.map((u) => {
      const myTasks = assignments.filter(
        (a) =>
          a.assignedStaffId === u.id ||
          a.assignedStaff.toLowerCase() === u.name.toLowerCase()
      );
      const pending = myTasks.filter(isAssignmentPendingWork);
      const completed = myTasks.filter((a) => a.status === 'Completed');
      const critical = pending.filter((a) => getEffectivePriority(a) === 'P0').length;
      const overdue = pending.filter((a) => isAssignmentOverdue(a, today)).length;
      const onLeave = leaveToday.has(u.name.toLowerCase());
      return {
        user: u,
        pendingCount: pending.length,
        completedCount: completed.length,
        criticalCount: critical,
        overdueCount: overdue,
        onLeave,
        pendingItems: pending,
      };
    });
  }, [state.appUsers, state.payrollLeaveRequests, assignments, today]);

  return (
    <div className="space-y-4 text-xs">
      {/* Header Banner (Deep Royal Blue + Champagne Gold) */}
      <div className="rounded-xl bg-[#0f2145] text-white p-4 border border-[#d4af37]/40 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-[#f5d061]" />
            <h2 className="text-sm sm:text-base font-black tracking-tight">
              TAXMASTER PRO — CENTRAL AI PRACTICE MANAGER
            </h2>
          </div>
          <p className="text-[11px] text-blue-100/90 mt-0.5">
            Live Practice Operations · Deterministic P0–P3 Prioritisation · Zero Untracked Pending Work · Mandatory Human Sign-Off Gates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#c9a32f] text-[#0f2145] font-black cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Assignment</span>
          </button>
          <button
            type="button"
            onClick={handleBatchAutonomousSweep}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold cursor-pointer border border-white/20"
          >
            <Play className="w-3.5 h-3.5 text-[#f5d061]" />
            <span>Run Autonomous Sweep</span>
          </button>
          <button
            type="button"
            onClick={handleRunEscalationSweep}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold cursor-pointer border border-white/20"
          >
            <BellRing className="w-3.5 h-3.5 text-[#f5d061]" />
            <span>Check SLA Escalations</span>
          </button>
        </div>
      </div>

      {/* 13 Live KPIs (From Real Assignment Register) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {[
          { label: 'Total Assignments', val: kpis.total, tone: 'text-[#0f2145]' },
          { label: 'P0 Critical', val: kpis.critical, tone: 'text-rose-700' },
          { label: 'P1 High Priority', val: kpis.high, tone: 'text-amber-700' },
          { label: 'In Progress', val: kpis.inProgress, tone: 'text-indigo-700' },
          { label: 'Overdue', val: kpis.overdue, tone: 'text-rose-800' },
          { label: 'Blocked / Failed Jobs', val: kpis.blocked + kpis.failedJobs, tone: 'text-rose-700' },
          { label: 'Awaiting Client Docs', val: kpis.awaitingDocs, tone: 'text-amber-700' },
          { label: 'Client Responses Due', val: kpis.outstandingClientResponses, tone: 'text-orange-700' },
          { label: 'Awaiting Review', val: kpis.awaitingReview, tone: 'text-sky-700' },
          { label: 'Awaiting Approval', val: kpis.awaitingApproval, tone: 'text-[#881337]' },
          { label: 'Deadlines (≤7 Days)', val: kpis.upcomingDeadlines, tone: 'text-amber-800' },
          { label: 'Failed Processing Jobs', val: kpis.failedJobs, tone: 'text-rose-700' },
          { label: 'Completed Verified', val: kpis.completed, tone: 'text-emerald-700' },
        ].map((k) => (
          <div key={k.label} className="p-2.5 rounded-lg border border-slate-200 bg-white">
            <div className="text-[10px] font-semibold text-slate-500 truncate">{k.label}</div>
            <div className={`text-base font-black font-mono tabular-nums mt-0.5 ${k.tone}`}>{k.val}</div>
          </div>
        ))}
      </div>

      {/* 12 Practice Manager Navigation Panels */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
        {PANEL_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubPanel(t.id)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition whitespace-nowrap ${
              subPanel === t.id
                ? 'bg-[#0f2145] text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search assignment ID, client, PAN/GSTIN/TAN, category, staff, or next actor..."
            className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-1.5"
          />
        </div>
        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value as any)}
          className="border border-slate-300 rounded-lg px-2 py-1.5 font-semibold"
        >
          <option value="ALL">All Priorities</option>
          <option value="P0">P0 – Critical</option>
          <option value="P1">P1 – High</option>
          <option value="P2">P2 – Normal</option>
          <option value="P3">P3 – Planned</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as any)}
          className="border border-slate-300 rounded-lg px-2 py-1.5 font-semibold"
        >
          <option value="ALL">All 14 Statuses</option>
          {PRACTICE_ASSIGNMENT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <select
          value={filterSuite}
          onChange={(e) => setFilterSuite(e.target.value)}
          className="border border-slate-300 rounded-lg px-2 py-1.5 font-semibold"
        >
          <option value="ALL">All Suites</option>
          <option value="incometax">Income Tax</option>
          <option value="tds">TDS/TCS</option>
          <option value="gst">GST</option>
          <option value="accounting">Accounting</option>
          <option value="audit">Audit</option>
          <option value="company_tax">ROC / Corporate</option>
          <option value="payroll">Payroll</option>
        </select>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowEscalationCfg((s) => !s)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Escalation SLAs</span>
          </button>
        )}
      </div>

      {/* Admin Escalation Configuration Panel */}
      {showEscalationCfg && isAdmin && (
        <div className="rounded-xl border border-[#d4af37] bg-amber-50/40 p-3 space-y-2">
          <div className="font-bold text-[#0f2145]">
            Configurable Escalation Thresholds (Hours Pending Before Escalation)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { key: 'employeeReminderHours', label: 'Level 1 → Employee (hrs)' },
              { key: 'teamLeaderEscalationHours', label: 'Level 2 → Team Leader (hrs)' },
              { key: 'managerEscalationHours', label: 'Level 3 → Manager (hrs)' },
              { key: 'adminCriticalEscalationHours', label: 'Level 4 → Admin (hrs)' },
            ].map((fld) => (
              <label key={fld.key} className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">{fld.label}</span>
                <input
                  type="number"
                  min={1}
                  value={(escalationConfig as any)[fld.key]}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 1);
                    onMutateState?.((prev) => ({
                      ...prev,
                      practiceEscalationConfig: {
                        ...(prev.practiceEscalationConfig || DEFAULT_ESCALATION_CONFIG),
                        [fld.key]: val,
                        updatedAt: new Date().toISOString(),
                        updatedBy: actorName,
                      },
                    }));
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1 bg-white font-mono"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* SUB-PANEL: STAFF WORK ALLOCATION (PANEL 6) */}
      {subPanel === 'staff_allocation' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {staffRoster.map((s) => (
            <div key={s.user.id} className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-black text-[#0f2145] text-[13px]">{s.user.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.user.role} · {s.user.designation || 'Practice Member'}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                    s.onLeave
                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  }`}
                >
                  {s.onLeave ? 'On Approved Leave' : 'Available'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center bg-slate-50 rounded-lg p-2">
                <div>
                  <div className="text-[10px] text-slate-500">Open</div>
                  <div className="font-black text-[#0f2145] tabular-nums">{s.pendingCount}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">P0</div>
                  <div className="font-black text-rose-700 tabular-nums">{s.criticalCount}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Overdue</div>
                  <div className="font-black text-amber-700 tabular-nums">{s.overdueCount}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Done</div>
                  <div className="font-black text-emerald-700 tabular-nums">{s.completedCount}</div>
                </div>
              </div>

              <div className="space-y-1 max-h-36 overflow-y-auto">
                {s.pendingItems.slice(0, 4).map((it) => (
                  <button
                    key={it.assignmentId}
                    type="button"
                    onClick={() => {
                      setSelectedId(it.assignmentId);
                      setSubPanel('all_assignments');
                    }}
                    className="w-full text-left p-1.5 rounded border border-slate-100 hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate font-semibold text-slate-700">
                      {it.clientCode} · {it.category}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">{it.dueDate}</span>
                  </button>
                ))}
                {s.pendingItems.length === 0 && (
                  <div className="text-[11px] text-slate-400 italic">No open tasks allocated.</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-PANEL: CLIENT FOLLOW-UPS COMMUNICATION QUEUE (PANEL 7) */}
      {subPanel === 'client_followups' && (state.practiceCommunicationLog || []).length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-[#0f2145]">
            Gated Client Follow-Up Drafts (Requires Authorised CA/Manager Approval Before Dispatch)
          </div>
          <div className="divide-y divide-slate-200">
            {(state.practiceCommunicationLog || []).slice(0, 10).map((comm) => (
              <div key={comm.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5 max-w-2xl">
                  <div className="font-bold text-[#0f2145]">
                    {comm.clientName} ({comm.recipientEmail}) — {comm.subject}
                  </div>
                  <div className="text-[11px] text-slate-600">{comm.bodyPreview}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    Status: <strong>{comm.approvalStatus}</strong> · By: {comm.createdBy}
                  </div>
                </div>
                {comm.approvalStatus === 'Awaiting Approval' && (
                  <button
                    type="button"
                    onClick={() => handleApproveAndSendComm(comm)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                  >
                    <Send className="w-3 h-3 text-[#f5d061]" />
                    <span>Approve &amp; Send</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-PANEL: AI INSIGHTS (PANEL 11) */}
      {subPanel === 'ai_insights' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="font-black text-[#0f2145] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Bottleneck &amp; Blocker Summary</span>
            </div>
            <ul className="space-y-1.5 text-[11px] text-slate-700">
              <li>• Waiting on Client Documents: <strong>{kpis.awaitingDocs}</strong> assignment(s)</li>
              <li>• Overdue Beyond Statutory Date: <strong>{kpis.overdue}</strong> assignment(s)</li>
              <li>• Held at Mandatory Human Approval Gate: <strong>{kpis.awaitingApproval}</strong></li>
              <li>• Failed / Encrypted Doc Intel Jobs: <strong>{kpis.failedJobs}</strong></li>
            </ul>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="font-black text-[#0f2145] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-indigo-600" />
              <span>Workload Balancing Recommendations</span>
            </div>
            <div className="space-y-1.5 text-[11px] text-slate-700">
              {staffRoster
                .filter((s) => s.pendingCount >= 5 || s.onLeave)
                .slice(0, 5)
                .map((s) => (
                  <div key={s.user.id} className="p-1.5 rounded bg-slate-50 border border-slate-200">
                    <strong>{s.user.name}</strong>: {s.onLeave ? 'On approved leave — reassign urgent P0 items.' : `${s.pendingCount} open items (${s.criticalCount} P0) — consider redistributing.`}
                  </div>
                ))}
              {staffRoster.every((s) => s.pendingCount < 5 && !s.onLeave) && (
                <div className="text-slate-500">Staff workloads are evenly distributed (&lt;5 open assignments each).</div>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="font-black text-[#0f2145] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Portal &amp; Governance Safeguards</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              No return, statutory form, tax challan payment, DSC signature, or legal notice reply is ever auto-submitted without explicit human authorisation and OTP/DSC confirmation. Drafts are never marked Completed without evidence.
            </p>
          </div>
        </div>
      )}

      {/* MAIN TWO-COLUMN LIVE ASSIGNMENT REGISTER + DETAIL INSPECTOR (PANELS 1-5, 7-10, 12) */}
      {subPanel !== 'staff_allocation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Table: Live Assignment Register */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-black text-[#0f2145]">
                Live Practice Register ({filteredList.length})
              </span>
              <span className="text-[10.5px] text-slate-500 font-mono">
                Zero Untracked Pending Work Policy
              </span>
            </div>

            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#0f2145] text-white text-[10.5px] sticky top-0 z-10">
                  <tr>
                    <th className="py-2 px-2.5">Priority</th>
                    <th className="py-2 px-2.5">Client / Assignment</th>
                    <th className="py-2 px-2.5">Status &amp; Next Actor</th>
                    <th className="py-2 px-2.5">Due</th>
                    <th className="py-2 px-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredList.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No assignments match the active panel or filters.
                      </td>
                    </tr>
                  )}
                  {filteredList.map((a) => {
                    const effPrio = getEffectivePriority(a);
                    const overdue = isAssignmentOverdue(a, today);
                    const selected = selectedAssignment?.assignmentId === a.assignmentId;
                    return (
                      <tr
                        key={a.assignmentId}
                        onClick={() => setSelectedId(a.assignmentId)}
                        className={`cursor-pointer hover:bg-slate-50 ${
                          selected ? 'bg-[#eef3fa]' : ''
                        }`}
                      >
                        <td className="py-2 px-2.5 align-top whitespace-nowrap">
                          <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-black ${PRIORITY_STYLE[effPrio]}`}>
                            {effPrio}
                          </span>
                          {a.escalationLevel > 0 && (
                            <div className="text-[9.5px] font-bold text-rose-700 mt-0.5">
                              Esc L{a.escalationLevel}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 align-top max-w-[240px]">
                          <div className="font-bold text-[#0f2145] truncate">
                            {a.clientName} ({a.clientCode})
                          </div>
                          <div className="text-[11px] font-semibold text-slate-700 truncate">
                            {a.category}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{a.description}</div>
                        </td>
                        <td className="py-2 px-2.5 align-top">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              a.status === 'Completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : a.status === 'Overdue' || a.status === 'Blocked'
                                ? 'bg-rose-100 text-rose-800'
                                : a.status === 'Awaiting Approval' || a.status === 'Awaiting Review'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {a.status}
                          </span>
                          <div className="text-[10px] text-slate-600 mt-0.5">
                            Act Next: <strong>{a.whoMustActNext}</strong>
                          </div>
                        </td>
                        <td className="py-2 px-2.5 align-top whitespace-nowrap font-mono text-[11px]">
                          <span className={overdue ? 'text-rose-700 font-bold' : 'text-slate-600'}>
                            {a.dueDate}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 align-top text-right whitespace-nowrap">
                          {isAssignmentPendingWork(a) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleExecuteAutonomousStep(a);
                              }}
                              className="px-2 py-1 rounded bg-[#0f2145] hover:bg-[#193569] text-white font-bold text-[10px] cursor-pointer"
                            >
                              Run AI
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Inspector: Full 22-Field Assignment Record + Approval Gates + Completion Report */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            {!selectedAssignment && (
              <div className="py-12 text-center text-slate-500">
                Select any assignment from the Practice Register to inspect evidence, priorities, blockers, and approval gates.
              </div>
            )}

            {selectedAssignment && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-200">
                  <div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {selectedAssignment.assignmentId} · {selectedAssignment.suite.toUpperCase()} · {selectedAssignment.periodLabel}
                    </div>
                    <h3 className="font-black text-sm text-[#0f2145]">
                      {selectedAssignment.clientName} ({selectedAssignment.clientCode})
                    </h3>
                    <div className="text-[11px] text-slate-600">{selectedAssignment.panOrGstinOrTan}</div>
                  </div>
                  <span
                    className={`px-2 py-1 rounded border text-[11px] font-black ${PRIORITY_STYLE[getEffectivePriority(selectedAssignment)]}`}
                  >
                    {PRIORITY_LABEL[getEffectivePriority(selectedAssignment)]} ({selectedAssignment.priorityScore}/100)
                  </span>
                </div>

                {/* Who Must Act Next & Pending Reason */}
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0f2145]">
                      Status: {selectedAssignment.status}
                    </span>
                    <span className="text-[11px] font-bold text-[#881337]">
                      Who Must Act Next: {selectedAssignment.whoMustActNext}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700">
                    <strong>Next Action:</strong> {selectedAssignment.nextActionRequired}
                  </div>
                  {selectedAssignment.pendingReason && (
                    <div className="text-[11px] text-amber-800">
                      <strong>Pending Reason:</strong> {selectedAssignment.pendingReason}
                    </div>
                  )}
                  <div className="text-[10.5px] text-slate-500">
                    Priority Reasons: {selectedAssignment.priorityReasons.join(' · ')}
                  </div>
                </div>

                {/* Mandatory Human Approval Gate Alert */}
                {selectedAssignment.approvalRequest?.status === 'Pending Approval' && (
                  <div className="p-3 rounded-lg border-2 border-[#d4af37] bg-amber-50/70 space-y-2">
                    <div className="font-black text-[#0f2145] flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[#881337]" />
                      <span>Human Approval Gate: {selectedAssignment.approvalRequest.actionType}</span>
                    </div>
                    <p className="text-[11px] text-slate-700">
                      {selectedAssignment.approvalRequest.summary}
                    </p>
                    {selectedAssignment.approvalRequest.requiresOtpOrDsc && (
                      <div className="text-[10.5px] font-semibold text-amber-900">
                        OTP / CAPTCHA / DSC / Payment Authorisation remains strictly user-controlled on portal.
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveGate(selectedAssignment, true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                      >
                        Approve Execution Gate
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApproveGate(selectedAssignment, false)}
                        className="px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 font-bold cursor-pointer"
                      >
                        Reject / Return
                      </button>
                    </div>
                  </div>
                )}

                {/* AI Working Note & Missing Docs */}
                {selectedAssignment.aiWorkingNote && (
                  <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[11px] text-indigo-950">
                    <strong>AI Practice Manager Analysis:</strong> {selectedAssignment.aiWorkingNote}
                  </div>
                )}

                {selectedAssignment.missingDocuments.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-900">
                    <strong>Missing Documents:</strong> {selectedAssignment.missingDocuments.join(', ')}
                  </div>
                )}

                {/* Staff Assignment & Controls */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-500">Assigned Staff</span>
                    <select
                      value={selectedAssignment.assignedStaff}
                      onChange={(e) =>
                        handleReassignStaff(selectedAssignment.assignmentId, e.target.value)
                      }
                      className="w-full border border-slate-300 rounded px-2 py-1 font-semibold"
                    >
                      <option value={selectedAssignment.assignedStaff}>
                        {selectedAssignment.assignedStaff}
                      </option>
                      {(state.appUsers || [])
                        .filter((u) => u.active && u.name !== selectedAssignment.assignedStaff)
                        .map((u) => (
                          <option key={u.id} value={u.name}>
                            {u.name} ({u.role})
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className="space-y-1">
                    <span className="font-semibold text-slate-500">Reviewer / Approval</span>
                    <div className="border border-slate-200 rounded px-2 py-1 bg-slate-50 font-semibold">
                      {selectedAssignment.reviewer} · {selectedAssignment.finalApprovalStatus}
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap gap-2 pt-1">
                  {isAssignmentPendingWork(selectedAssignment) && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleExecuteAutonomousStep(selectedAssignment)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#f5d061]" />
                        <span>Execute AI Step</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCompleteTarget(selectedAssignment);
                          setCompletionSummary(selectedAssignment.aiWorkingNote || '');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verify &amp; Complete</span>
                      </button>
                    </>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setOverrideTarget(selectedAssignment);
                        setOverrideTier(getEffectivePriority(selectedAssignment));
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold cursor-pointer"
                    >
                      <span>Override Priority</span>
                    </button>
                  )}
                  {onOpenSuite &&
                    selectedAssignment.suite !== 'cross_suite' &&
                    selectedAssignment.suite !== 'client_master' &&
                    selectedAssignment.suite !== 'doc_repo' && (
                      <button
                        type="button"
                        onClick={() => onOpenSuite(selectedAssignment.suite as ManagedSuiteId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#0f2145]/30 text-[#0f2145] font-bold hover:bg-slate-50 cursor-pointer"
                      >
                        <span>Open Suite</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  {onDispatchToAiDepartment && (
                    <button
                      type="button"
                      onClick={() =>
                        onDispatchToAiDepartment(
                          selectedAssignment.clientCode,
                          selectedAssignment.fy,
                          `Execute full verification & working paper for ${selectedAssignment.category}: ${selectedAssignment.description}`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-900 font-bold cursor-pointer"
                    >
                      <span>Run Full Dept AI Working Paper</span>
                    </button>
                  )}
                </div>

                {/* Completion Report if verified */}
                {selectedAssignment.completionEvidence && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1">
                    <div className="font-bold text-emerald-900">Completion Evidence Verified</div>
                    <div className="text-[11px] text-emerald-800">
                      {selectedAssignment.completionEvidence.outputSummary}
                      {selectedAssignment.completionEvidence.portalAckOrRef
                        ? ` · Ref: ${selectedAssignment.completionEvidence.portalAckOrRef}`
                        : ''}
                    </div>
                    <div className="text-[10px] text-emerald-700 font-mono">
                      Verified by {selectedAssignment.completionEvidence.verifiedBy} at{' '}
                      {new Date(selectedAssignment.completionEvidence.verifiedAt).toLocaleString()}
                    </div>
                  </div>
                )}

                {/* Escalation & Activity Audit Trail */}
                <div className="space-y-1 pt-2 border-t border-slate-200">
                  <div className="font-bold text-[#0f2145]">
                    Activity &amp; Escalation Log ({selectedAssignment.activityLog.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {selectedAssignment.activityLog.map((act) => (
                      <div key={act.id} className="p-1.5 rounded bg-slate-50 border border-slate-200 text-[10.5px]">
                        <div className="flex justify-between font-mono text-slate-400">
                          <span>{act.actor} · {act.action}</span>
                          <span>{new Date(act.timestamp).toLocaleString()}</span>
                        </div>
                        <div className="text-slate-700 mt-0.5">{act.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: New Assignment */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAssignment}
            className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-5 space-y-3 shadow-2xl"
          >
            <h3 className="font-black text-sm text-[#0f2145]">Create New Practice Assignment</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-600">Client</span>
                <select
                  value={newForm.clientCode}
                  onChange={(e) => setNewForm((f) => ({ ...f, clientCode: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                >
                  {scopedClients.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-600">Suite</span>
                <select
                  value={newForm.suite}
                  onChange={(e) => setNewForm((f) => ({ ...f, suite: e.target.value as ManagedSuiteId }))}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                >
                  <option value="incometax">Income Tax</option>
                  <option value="tds">TDS / TCS</option>
                  <option value="gst">GST</option>
                  <option value="accounting">Accounting</option>
                  <option value="audit">Audit</option>
                  <option value="company_tax">ROC / Corporate</option>
                  <option value="payroll">Payroll</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-600">Category</span>
                <input
                  type="text"
                  value={newForm.category}
                  onChange={(e) => setNewForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-600">Due Date</span>
                <input
                  type="date"
                  value={newForm.dueDate}
                  onChange={(e) => setNewForm((f) => ({ ...f, dueDate: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600">Assignment Description</span>
              <textarea
                rows={2}
                value={newForm.description}
                onChange={(e) => setNewForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Describe filing, reconciliation, notice response, or audit assignment..."
                className="w-full border border-slate-300 rounded-lg p-2.5"
              />
            </label>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newForm.isNotice}
                  onChange={(e) => setNewForm((f) => ({ ...f, isNotice: e.target.checked }))}
                />
                <span>Departmental Notice / Demand</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newForm.emergencyCritical}
                  onChange={(e) => setNewForm((f) => ({ ...f, emergencyCritical: e.target.checked }))}
                />
                <span>Emergency P0 Flag</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                Create &amp; Prioritise
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Verify & Complete With Evidence Gate */}
      {completeTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCompletionWithEvidence}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-3 shadow-2xl"
          >
            <h3 className="font-black text-sm text-[#0f2145]">
              Completion Evidence Gate — {completeTarget.assignmentId}
            </h3>
            <p className="text-[11px] text-slate-600">
              Assignments cannot be closed from a draft alone. Record verified completion output &amp; optional Acknowledgement / Reference number.
            </p>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600">Verified Output Summary *</span>
              <textarea
                rows={3}
                value={completionSummary}
                onChange={(e) => setCompletionSummary(e.target.value)}
                required
                className="w-full border border-slate-300 rounded-lg p-2"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600">Portal Ack / Receipt / ARN / Working Paper Ref</span>
              <input
                type="text"
                value={completionAckRef}
                onChange={(e) => setCompletionAckRef(e.target.value)}
                placeholder="e.g., ARN AA270326..., Ack 882193..."
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer"
              >
                Mark Completed
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Admin Priority Override */}
      {overrideTarget && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleApplyPriorityOverride}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-3 shadow-2xl"
          >
            <h3 className="font-black text-sm text-[#0f2145]">
              Admin Priority Override — {overrideTarget.assignmentId}
            </h3>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600">Override Tier</span>
              <select
                value={overrideTier}
                onChange={(e) => setOverrideTier(e.target.value as PracticePriorityTier)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold"
              >
                <option value="P0">P0 – Critical</option>
                <option value="P1">P1 – High</option>
                <option value="P2">P2 – Normal</option>
                <option value="P3">P3 – Planned</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600">Mandatory Reason (Logged in Audit Trail) *</span>
              <textarea
                rows={2}
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Reason for Admin priority change..."
                className="w-full border border-slate-300 rounded-lg p-2"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                Apply Override
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
