import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AI_WORKFORCE_DEPARTMENTS,
  AiActivityAuditLog,
  AiAutonomyLevel,
  AiDepartmentCode,
  AiUserWorkforceAccess,
  AiWorkforcePolicy,
  AppState,
  AppUser,
  UserEmailPermissions,
} from '../../types';
import {
  defaultAiWorkforcePolicy,
  isSuperAdminUser,
  resolveUserAiWorkforceAccess,
} from '../../utils/accessGovernanceEngine';
import {
  AiWorkforceStatusResponse,
  fetchAiWorkforceAuditLogsApi,
  fetchAiWorkforceStatusApi,
  updateAiWorkforcePolicyApi,
  updateAiWorkforceUserAccessApi,
  updateUserEmailPermissionsApi,
} from '../../utils/sync';
import {
  Bot,
  CheckCircle2,
  CloudUpload,
  Loader2,
  Mail,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { auth } from '../../firebase';
import { syncLiveAiWorkforceToCloud } from '../../services/aiWorkforceCloudSync';

interface AiWorkforceGovernanceTabProps {
  state: AppState;
  currentUser: AppUser | null;
  onUpdateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const AiWorkforceGovernanceTab: React.FC<AiWorkforceGovernanceTabProps> = ({
  state,
  currentUser,
  onUpdateState,
  onNotify,
}) => {
  const users = useMemo(() => state.appUsers || [], [state.appUsers]);
  const [selectedUserId, setSelectedUserId] = useState<string>(() => users[0]?.id || '');

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) || users[0] || null,
    [users, selectedUserId]
  );

  const [draftAccess, setDraftAccess] = useState<AiUserWorkforceAccess>(() =>
    resolveUserAiWorkforceAccess(selectedUser)
  );
  const [draftEmailPerms, setDraftEmailPerms] = useState<UserEmailPermissions>(() => ({
    enabled: true,
    assignedMailboxIds: [],
    allowedClientScopeOnly: true,
    canReadInbox: true,
    canDownloadAttachments: true,
    canCreateDrafts: true,
    canSendEmailWithoutApproval: false,
    canDeleteOrArchive: false,
    dailySendLimit: 30,
    ...(selectedUser?.emailPermissions || {}),
  }));
  const [savingUserAccess, setSavingUserAccess] = useState(false);

  const [draftPolicy, setDraftPolicy] = useState<AiWorkforcePolicy>(() => ({
    ...defaultAiWorkforcePolicy(),
    ...(state.aiWorkforcePolicy || {}),
  }));
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [statusData, setStatusData] = useState<AiWorkforceStatusResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AiActivityAuditLog[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);

  useEffect(() => {
    setDraftAccess(resolveUserAiWorkforceAccess(selectedUser));
    setDraftEmailPerms({
      enabled: true,
      assignedMailboxIds: [],
      allowedClientScopeOnly: true,
      canReadInbox: true,
      canDownloadAttachments: true,
      canCreateDrafts: true,
      canSendEmailWithoutApproval: selectedUser ? isSuperAdminUser(selectedUser) : false,
      canDeleteOrArchive: selectedUser ? isSuperAdminUser(selectedUser) : false,
      dailySendLimit: 30,
      ...(selectedUser?.emailPermissions || {}),
    });
  }, [selectedUser]);

  const loadGovernanceTelemetry = useCallback(async () => {
    setLoadingMeta(true);
    const [stRes, logRes] = await Promise.all([
      fetchAiWorkforceStatusApi(),
      fetchAiWorkforceAuditLogsApi(100),
    ]);
    if (stRes.success) {
      setStatusData(stRes);
      if (stRes.policy) {
        setDraftPolicy((prev) => ({
          ...prev,
          ...stRes.policy!,
        }));
      }
    }
    if (logRes.success && Array.isArray(logRes.logs)) {
      setAuditLogs(logRes.logs);
    }
    setLoadingMeta(false);
  }, []);

  useEffect(() => {
    void loadGovernanceTelemetry();
  }, [loadGovernanceTelemetry]);

  const toggleDepartment = (deptCode: AiDepartmentCode) => {
    setDraftAccess((prev) => {
      const exists = prev.allowedDepartments.includes(deptCode);
      const nextDepts = exists
        ? prev.allowedDepartments.filter((d) => d !== deptCode)
        : [...prev.allowedDepartments, deptCode];
      return { ...prev, allowedDepartments: nextDepts };
    });
  };

  const handleSaveUserAiAccess = async () => {
    if (!selectedUser) return;
    setSavingUserAccess(true);
    const [res, emailRes] = await Promise.all([
      updateAiWorkforceUserAccessApi(selectedUser.id, draftAccess),
      updateUserEmailPermissionsApi(selectedUser.id, draftEmailPerms),
    ]);
    setSavingUserAccess(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to update AI Workforce operator permissions.', 'error');
      return;
    }
    const persisted = res.user?.aiWorkforceAccess || draftAccess;
    const persistedEmail = emailRes.success && emailRes.emailPermissions ? emailRes.emailPermissions : draftEmailPerms;
    onUpdateState(
      (prev) => ({
        ...prev,
        appUsers: (prev.appUsers || []).map((u) =>
          u.id === selectedUser.id
            ? {
                ...u,
                aiWorkforceAccess: persisted,
                emailPermissions: persistedEmail,
              }
            : u
        ),
      }),
      `Updated CA360 AI Workforce & Email RBAC for ${selectedUser.name} (${persisted.allowedDepartments.length} depts, L${persisted.maxAutonomyLevel})`
    );
    onNotify(`Saved AI Workforce & Email Office permissions for ${selectedUser.name}.`, 'success');
    void loadGovernanceTelemetry();
  };

  const handleSaveFirmPolicy = async () => {
    setSavingPolicy(true);
    const res = await updateAiWorkforcePolicyApi(draftPolicy);
    setSavingPolicy(false);
    if (!res.success || !res.policy) {
      onNotify(res.error || 'Failed to save firm-wide AI Workforce policy.', 'error');
      return;
    }
    onUpdateState(
      (prev) => ({
        ...prev,
        aiWorkforcePolicy: res.policy!,
      }),
      `Updated CA360 Firm AI Workforce Policy (maxAutonomy=L${res.policy.defaultMaxAutonomyLevel}, redactPii=${res.policy.redactPiiBeforeModel})`
    );
    onNotify('Saved firm-wide AI Workforce security & DLP policy.', 'success');
    void loadGovernanceTelemetry();
  };

  const handleSyncAiCloud = async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      onNotify(
        'Open Common Utilities → Firebase Cloud Sync and sign in with Google first to sync AI Workforce to Cloud.',
        'warning'
      );
      return;
    }
    setSyncingCloud(true);
    try {
      const res = await syncLiveAiWorkforceToCloud({
        firmName: state.firm?.name || 'TaxMaster Pro Practice',
        actorName: currentUser?.name || auth.currentUser.displayName || 'Partner',
        policyOverride: draftPolicy,
      });
      onNotify(
        `AI Workforce Cloud Synced: ${res.syncedAssignments} assignments, ${res.syncedWorkingPapers} working papers, ${res.syncedExceptions} exceptions, ${res.syncedAuditLogs} new audit logs.`,
        'success'
      );
    } catch (err: any) {
      onNotify(err?.message || 'AI Workforce Cloud Sync failed.', 'error');
    } finally {
      setSyncingCloud(false);
    }
  };

  const targetIsSuperAdmin = selectedUser ? isSuperAdminUser(selectedUser) : false;

  return (
    <div className="space-y-5 text-xs">
      {/* Status Summary Strip */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0f2145] text-[#f5d061] flex items-center justify-center">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="font-extrabold text-[#0f2145] text-sm">
              CA360 AI Workforce RBAC, Autonomy &amp; DLP Governance
            </div>
            <div className="text-[11px] text-slate-500">
              {statusData?.geminiConfigured
                ? `Gemini Active (${statusData.model})`
                : 'Deterministic Mode (GEMINI_API_KEY not configured)'}{' '}
              · {statusData?.partitionStats?.assignmentsCount ?? 0} Assignments ·{' '}
              {statusData?.partitionStats?.exceptionsCount ?? 0} Exceptions ·{' '}
              {statusData?.partitionStats?.workingPapersCount ?? 0} Working Papers
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSyncAiCloud()}
            disabled={syncingCloud}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer disabled:opacity-50"
          >
            {syncingCloud ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f5d061]" />
            ) : (
              <CloudUpload className="w-3.5 h-3.5 text-[#f5d061]" />
            )}
            <span>{syncingCloud ? 'Syncing AI Cloud...' : 'Sync AI Cloud'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadGovernanceTelemetry()}
            disabled={loadingMeta}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0f2145] font-bold cursor-pointer disabled:opacity-50"
          >
            {loadingMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>Refresh AI Telemetry</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT: Operator Department & Stage RBAC */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#881337]" /> Operator AI Workforce Entitlements
            </div>
            <select
              value={selectedUser?.id || ''}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-bold text-[#0f2145]"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          {selectedUser && (
            <>
              {targetIsSuperAdmin && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  Super Admin accounts retain full Level-3 orchestration and Stage-4 sign-off across all 15 AI departments by policy.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                  <span className="font-bold text-slate-900">AI Workforce Access Enabled</span>
                  <input
                    type="checkbox"
                    disabled={targetIsSuperAdmin}
                    checked={draftAccess.enabled}
                    onChange={(e) =>
                      setDraftAccess((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold text-slate-700">Max Autonomy Level</span>
                  <select
                    disabled={targetIsSuperAdmin}
                    value={draftAccess.maxAutonomyLevel}
                    onChange={(e) =>
                      setDraftAccess((prev) => ({
                        ...prev,
                        maxAutonomyLevel: Number(e.target.value) as AiAutonomyLevel,
                      }))
                    }
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold bg-white"
                  >
                    <option value={1}>Level 1 · Advisory Only</option>
                    <option value={2}>Level 2 · Draft &amp; Working Papers</option>
                    <option value={3}>Level 3 · Full Orchestration (Human Gate)</option>
                  </select>
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                  <span className="font-bold text-slate-900">Can Approve Stage 3 (Review)</span>
                  <input
                    type="checkbox"
                    disabled={targetIsSuperAdmin}
                    checked={draftAccess.canApproveStage3}
                    onChange={(e) =>
                      setDraftAccess((prev) => ({ ...prev, canApproveStage3: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                  <span className="font-bold text-slate-900">Can Authorize Stage 4 (Partner)</span>
                  <input
                    type="checkbox"
                    disabled={targetIsSuperAdmin}
                    checked={draftAccess.canAuthorizeStage4}
                    onChange={(e) =>
                      setDraftAccess((prev) => ({ ...prev, canAuthorizeStage4: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold text-slate-700">Daily AI Job Limit</span>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    disabled={targetIsSuperAdmin}
                    value={draftAccess.dailyJobLimit}
                    onChange={(e) =>
                      setDraftAccess((prev) => ({
                        ...prev,
                        dailyJobLimit: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold text-slate-700">Monthly Token Quota</span>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    disabled={targetIsSuperAdmin}
                    value={draftAccess.monthlyTokenQuota}
                    onChange={(e) =>
                      setDraftAccess((prev) => ({
                        ...prev,
                        monthlyTokenQuota: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>

              {/* 15 Specialized AI Departments */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0f2145]">
                    Authorized AI Departments ({draftAccess.allowedDepartments.length} / {AI_WORKFORCE_DEPARTMENTS.length})
                  </span>
                  {!targetIsSuperAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftAccess((prev) => ({
                            ...prev,
                            allowedDepartments: AI_WORKFORCE_DEPARTMENTS.map((d) => d.code),
                          }))
                        }
                        className="text-[11px] font-bold text-[#0f2145] hover:underline cursor-pointer"
                      >
                        Select All 15
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftAccess((prev) => ({
                            ...prev,
                            allowedDepartments: [],
                          }))
                        }
                        className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {AI_WORKFORCE_DEPARTMENTS.map((dept) => {
                    const checked = draftAccess.allowedDepartments.includes(dept.code);
                    return (
                      <label
                        key={dept.code}
                        className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition ${
                          checked
                            ? 'bg-[#eef3fa] border-[#0f2145]/40 text-[#0f2145]'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={targetIsSuperAdmin}
                          checked={checked}
                          onChange={() => toggleDepartment(dept.code)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <div className="font-bold truncate">
                            {dept.letter}. {dept.shortTitle}
                          </div>
                          <div className="text-[10px] opacity-75 truncate">{dept.linkedSuiteId}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* CA AI Office Email Controls */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="font-bold text-[#0f2145] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#881337]" />
                  <span>CA AI Office Unified Email Permissions</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {[
                    { key: 'enabled' as const, label: 'Email Office Access' },
                    { key: 'canReadInbox' as const, label: 'Read Assigned Inbox' },
                    { key: 'canDownloadAttachments' as const, label: 'Ingest Attachments' },
                    { key: 'canCreateDrafts' as const, label: 'AI Draft Generation' },
                    { key: 'canSendEmailWithoutApproval' as const, label: 'Direct Send (No CA Gate)' },
                    { key: 'canDeleteOrArchive' as const, label: 'Archive / Trash Emails' },
                  ].map((perm) => (
                    <label
                      key={perm.key}
                      className="flex items-center justify-between p-2 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                    >
                      <span className="font-semibold text-slate-800">{perm.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(draftEmailPerms[perm.key])}
                        onChange={(e) =>
                          setDraftEmailPerms((prev) => ({ ...prev, [perm.key]: e.target.checked }))
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={savingUserAccess || targetIsSuperAdmin}
                  onClick={() => void handleSaveUserAiAccess()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingUserAccess ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5 text-[#f5d061]" />
                  )}
                  <span>Save Operator AI &amp; Email Access</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* RIGHT: Firm-Wide AI Policy & DLP Guard */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-4 shadow-xs h-fit">
          <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px] flex items-center gap-1.5 border-b border-slate-100 pb-3">
            <Sliders className="w-4 h-4 text-[#881337]" /> Firm-Wide AI &amp; DLP Guardrail Policy
          </div>

          <div className="space-y-3">
            <label className="flex flex-col gap-1">
              <span className="font-bold text-slate-700">Firm Default Max Autonomy Level</span>
              <select
                value={draftPolicy.defaultMaxAutonomyLevel}
                onChange={(e) =>
                  setDraftPolicy((prev) => ({
                    ...prev,
                    defaultMaxAutonomyLevel: Number(e.target.value) as AiAutonomyLevel,
                  }))
                }
                className="border border-slate-300 rounded-lg px-2.5 py-2 font-bold bg-white"
              >
                <option value={1}>Level 1 · Advisory Only</option>
                <option value={2}>Level 2 · Draft &amp; Working Papers</option>
                <option value={3}>Level 3 · Full Multi-Agent Orchestration</option>
              </select>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={draftPolicy.requirePartnerStage4SignOff}
                onChange={(e) =>
                  setDraftPolicy((prev) => ({
                    ...prev,
                    requirePartnerStage4SignOff: e.target.checked,
                  }))
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-bold text-slate-900">Require Partner Stage-4 Final Sign-Off</div>
                <div className="text-[11px] text-slate-500">
                  Enforces 4-stage human sign-off gate before deliverables are marked Approved.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={draftPolicy.redactPiiBeforeModel}
                onChange={(e) =>
                  setDraftPolicy((prev) => ({
                    ...prev,
                    redactPiiBeforeModel: e.target.checked,
                  }))
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-bold text-slate-900">Mandatory DLP PII Masking Before Gemini</div>
                <div className="text-[11px] text-slate-500">
                  Masks PAN, Aadhaar, TAN, GSTIN, Bank Accounts &amp; isolates untrusted text before external LLM calls.
                </div>
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-bold text-slate-700">Daily Firm Token Budget</span>
              <input
                type="number"
                min={10000}
                step={50000}
                value={draftPolicy.dailyFirmTokenBudget}
                onChange={(e) =>
                  setDraftPolicy((prev) => ({
                    ...prev,
                    dailyFirmTokenBudget: Math.max(10000, Number(e.target.value) || 10000),
                  }))
                }
                className="border border-slate-300 rounded-lg px-2.5 py-2 font-mono"
              />
            </label>

            <div className="text-[10.5px] text-slate-500 font-mono">
              Last updated by {draftPolicy.updatedBy || currentUser?.name || 'Admin'} ·{' '}
              {draftPolicy.updatedAt ? new Date(draftPolicy.updatedAt).toLocaleString() : 'Default'}
            </div>

            <button
              type="button"
              disabled={savingPolicy}
              onClick={() => void handleSaveFirmPolicy()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {savingPolicy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#f5d061]" />
              )}
              <span>Save Firm AI Policy</span>
            </button>
          </div>
        </div>
      </div>

      {/* AI Workforce Immutable Audit Trail */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
        <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
          <Shield className="w-4 h-4 text-[#d4af37]" /> CA360 AI Workforce Activity &amp; Security Audit Trail ({auditLogs.length})
        </div>
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
          {auditLogs.map((log) => (
            <div key={log.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-[#0f2145] text-[#f5d061] font-mono text-[10px] font-bold">
                    {log.department}
                  </span>
                  <span className="font-bold text-slate-900">{log.action}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      log.outcome === 'Denied' || log.outcome === 'Failed' || log.outcome === 'Rejected'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {log.outcome}
                  </span>
                </div>
                <div className="text-slate-700">{log.summary}</div>
                <div className="text-[10.5px] font-mono text-slate-500">
                  {log.userName} ({log.userRole})
                  {log.clientCode ? ` · Client: ${log.clientCode}` : ''}
                  {log.fy ? ` · FY ${log.fy}` : ''}
                </div>
              </div>
              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                {new Date(log.timestamp).toLocaleString()}
              </span>
            </div>
          ))}
          {auditLogs.length === 0 && (
            <div className="p-6 text-center text-slate-400">
              No AI Workforce activity logs recorded yet. Run an engagement from the CA360 AI Workforce drawer to see live telemetry.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
