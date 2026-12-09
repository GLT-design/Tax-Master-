import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  PayrollRoleCategory,
  UserActionPermissions,
} from '../../types';
import { SUITE_REGISTRY } from '../../config/suiteRegistry';
import { SUITE_MENU_BLUEPRINTS } from '../../config/suiteMenus';
import {
  getDefaultActionPermissions,
  getDefaultPayrollAllowedMenus,
  isUserPermissionExpired,
  normalizeRoleCategory,
  validateAdminPermissionMutation,
} from '../../utils/payrollEnterpriseEngine';
import {
  revokeOperatorSessionApi,
  saveGovernanceUserApi,
  updateOperatorPasswordApi,
} from '../../utils/sync';
import {
  createEmptySuiteAccess,
  isAdminUser,
  resolveEffectiveAllowedClientCodes,
} from '../../utils/accessGovernanceEngine';
import { uid } from '../../utils/tds';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';

export type LoginAccessSubKey =
  | 'usr_admin'
  | 'usr_manager'
  | 'usr_team_leader'
  | 'usr_articles'
  | 'usr_create'
  | 'usr_credentials'
  | 'usr_login_hist'
  | 'usr_logout_hist'
  | 'usr_sessions'
  | 'usr_failed_logins'
  | 'usr_roles'
  | 'usr_suite_access'
  | 'usr_module_access'
  | 'usr_client_access'
  | 'usr_audit_trail';

interface UserLoginAccessPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: LoginAccessSubKey;
  onChangeSub: (sub: LoginAccessSubKey) => void;
  preselectedEmployeeId?: string | null;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

const SUB_TABS: Array<{ id: LoginAccessSubKey; label: string }> = [
  { id: 'usr_admin', label: '1. Admin Logins' },
  { id: 'usr_manager', label: '2. Manager Logins' },
  { id: 'usr_team_leader', label: '3. Team Leader Logins' },
  { id: 'usr_articles', label: '4. Articles Logins' },
  { id: 'usr_create', label: '5. Create New User' },
  { id: 'usr_credentials', label: '6. Credentials & Reset' },
  { id: 'usr_login_hist', label: '7. Login History' },
  { id: 'usr_logout_hist', label: '8. Logout History' },
  { id: 'usr_sessions', label: '9. Active Sessions' },
  { id: 'usr_failed_logins', label: '10. Failed Logins' },
  { id: 'usr_roles', label: '11. Action Permissions' },
  { id: 'usr_suite_access', label: '12. Suite Access' },
  { id: 'usr_module_access', label: '13. Module Access' },
  { id: 'usr_client_access', label: '14. Client Access' },
  { id: 'usr_audit_trail', label: '15. Activity Audit Trail' },
];

export const UserLoginAccessPanel: React.FC<UserLoginAccessPanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  preselectedEmployeeId,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const isAdmin = isAdminUser(currentUser);
  const users = state.appUsers || [];
  const employees = state.payrollEmployees || [];
  const clients = state.clients || [];
  const loginEvents = state.authLoginEvents || [];
  const activeSessions = state.activeAuthSessions || [];
  const failedLogins = state.failedLoginAttempts || [];
  const activityAudit = state.userActivityAudit || [];

  const [selectedUserId, setSelectedUserId] = useState<string>(users[0]?.id || '');
  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) || users[0] || null,
    [users, selectedUserId]
  );

  // Create New User linked strictly to Employee Master
  const [empLinkId, setEmpLinkId] = useState<string>(preselectedEmployeeId || employees[0]?.id || '');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [newRoleCat, setNewRoleCat] = useState<PayrollRoleCategory>('Articles');
  const [newPermDuration, setNewPermDuration] = useState<'Permanent' | 'Temporary'>('Permanent');
  const [newPermExpiry, setNewPermExpiry] = useState('');

  // Credential reset
  const [resetPw, setResetPw] = useState('');

  const appendSecurityAudit = (
    prev: AppState,
    action: 'CREATE' | 'UPDATE' | 'DELETE' | 'PERMISSION_CHANGE',
    summary: string
  ) => [
    {
      id: uid(),
      timestamp: new Date().toISOString(),
      userId: currentUser?.id || 'admin',
      userName: currentUser?.name || 'Administrator',
      role: currentUser?.role || 'Admin',
      module: 'Login & RBAC Control',
      action,
      targetSummary: summary,
    },
    ...(prev.userActivityAudit || []),
  ].slice(0, 500);

  const guardAdmin = (): boolean => {
    const chk = validateAdminPermissionMutation(currentUser);
    if (!chk.allowed) {
      notify(chk.reason || 'Admin privileges required.', 'warning');
      return false;
    }
    return true;
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardAdmin()) return;
    const emp = employees.find((x) => x.id === empLinkId);
    if (!emp) {
      notify('Select an employee from the Centralized Employee Master first (no duplicate employee records).', 'warning');
      return;
    }
    const uname = newUsername.trim().toLowerCase() || emp.empCode.toLowerCase();
    if (users.some((u) => (u.username || '').toLowerCase() === uname)) {
      notify(`Username "@${uname}" already exists. Choose a unique Login ID.`, 'warning');
      return;
    }
    if (newPassword.trim().length < 6) {
      notify('Password must be at least 6 characters.', 'warning');
      return;
    }
    const newId = `usr-${uid()}`;
    const emptySuites = createEmptySuiteAccess();

    const userRecord: AppUser = {
      id: newId,
      name: emp.fullName,
      username: uname,
      email: emp.email || `${uname}@firm.local`,
      password: newPassword,
      role: newRoleCat,
      roleCategory: newRoleCat,
      employeeId: emp.id,
      empCode: emp.empCode,
      designation: emp.designation,
      department: emp.department,
      photoDataUrl: emp.photoDataUrl,
      active: false,
      canLogin: false,
      accountStatus: 'Pending Setup',
      mustChangePassword: true,
      permissionDuration: newPermDuration,
      permissionExpiresAt: newPermDuration === 'Temporary' ? newPermExpiry : undefined,
      lockTimeoutMinutes: 20,
      suiteAccess: emptySuites,
      suitePermissions: {},
      allowedMenus: {
        payroll: [],
      },
      actionPermissions: getDefaultActionPermissions(newRoleCat),
      clientAllocation: {
        mode: 'selected',
        clientCodes: [],
        clientGroupIds: [],
        departments: [],
        includeNewClientsInScope: false,
      },
      allowedClientCodes: [],
      lastLoginAt: '',
      createdBy: currentUser?.name || 'Admin',
      updatedAt: new Date().toISOString(),
    };

    const govRes = await saveGovernanceUserApi(userRecord);
    const persistedUser = govRes.success && govRes.user ? govRes.user : userRecord;

    onUpdateState((prev) => ({
      ...prev,
      appUsers: [...(prev.appUsers || []), persistedUser],
      ...(govRes.dashboardConfig
        ? {
            dashboardConfigs: {
              ...(prev.dashboardConfigs || {}),
              [persistedUser.id]: govRes.dashboardConfig,
            },
          }
        : {}),
      ...(govRes.auditEntry
        ? {
            governanceAuditLogs: [govRes.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 500),
          }
        : {}),
      payrollEmployees: (prev.payrollEmployees || []).map((x) =>
        x.id === emp.id ? { ...x, linkedUserId: newId } : x
      ),
      userActivityAudit: appendSecurityAudit(
        prev,
        'CREATE',
        `Provisioned ${newRoleCat} login @${uname} (Pending Setup · Zero-Trust default deny) linked to ${emp.empCode} (${emp.fullName})`
      ),
    }));
    setSelectedUserId(newId);
    setNewUsername('');
    setNewPassword('');
    notify(
      `Created @${uname} in Pending Setup with zero default suites/clients. Allocate access in Users & Security or tabs below before activating.`,
      'success'
    );
  };

  const renderRoleUserTable = (targetRole: PayrollRoleCategory) => {
    const filtered = users.filter((u) => normalizeRoleCategory(u.roleCategory || u.role) === targetRole);
    return (
      <SuiteSectionCard
        title={`${targetRole} Login Management (${filtered.length})`}
        subtitle={`Manage ${targetRole} accounts linked to centralized Employee Master`}
        rightSlot={
          isAdmin && (
            <button
              type="button"
              onClick={() => {
                setNewRoleCat(targetRole);
                onChangeSub('usr_create');
              }}
              className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create {targetRole} Login
            </button>
          )
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                <th className="p-2.5">Operator / Emp ID</th>
                <th className="p-2.5">Username & Email</th>
                <th className="p-2.5">Access Duration</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={5} className="p-5 text-center text-slate-400">No {targetRole} accounts provisioned yet.</td></tr>
              ) : (
                filtered.map((u) => {
                  const expired = isUserPermissionExpired(u);
                  return (
                    <tr key={u.id}>
                      <td className="p-2.5">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{u.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{u.empCode || 'Standalone'} · {u.designation || targetRole}</div>
                      </td>
                      <td className="p-2.5">
                        <div className="font-mono font-bold text-[#881337]">@{u.username}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="p-2.5">
                        <div className="font-semibold">{u.permissionDuration || 'Permanent'}</div>
                        {u.permissionDuration === 'Temporary' && (
                          <div className={`text-[11px] font-mono ${expired ? 'text-rose-600 font-bold' : 'text-slate-500'}`}>
                            Expires: {u.permissionExpiresAt || '—'} {expired ? '(EXPIRED)' : ''}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        <span className={`font-bold ${u.active && u.canLogin !== false && !expired ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {!u.active || u.canLogin === false ? 'Suspended' : expired ? 'Expired' : 'Active'}
                        </span>
                      </td>
                      <td className="p-2.5 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUserId(u.id);
                            onChangeSub('usr_roles');
                          }}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                        >
                          Permissions
                        </button>
                        {isAdmin && u.id !== currentUser?.id && !(u.role === 'Super Admin' && currentUser?.role !== 'Super Admin') && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                appUsers: (prev.appUsers || []).map((x) =>
                                  x.id === u.id ? { ...x, canLogin: x.canLogin === false, active: x.canLogin === false } : x
                                ),
                                userActivityAudit: appendSecurityAudit(prev, 'PERMISSION_CHANGE', `Toggled login status for @${u.username}`),
                              }))
                            }
                            className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 font-semibold cursor-pointer"
                          >
                            {u.canLogin !== false && u.active ? 'Suspend' : 'Enable'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SuiteSectionCard>
    );
  };

  return (
    <div className="space-y-4">
      {!isAdmin && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Read-Only RBAC View: Only Practice Administrators can create logins or modify user permissions.</span>
        </div>
      )}

      {/* Inner 15-Module Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap items-center gap-1.5 text-xs">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeSub(t.id)}
            className={`min-h-[34px] px-3 py-1.5 rounded-lg font-bold whitespace-nowrap cursor-pointer transition ${
              activeSub === t.id
                ? 'bg-[#881337] text-white shadow-xs ring-1 ring-[#d4af37]/40'
                : 'bg-slate-50 dark:bg-slate-800/60 text-[#0f2145] dark:text-slate-200 hover:bg-[#fff1f2] hover:text-[#881337] dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeSub === 'usr_admin' && renderRoleUserTable('Admin')}
      {activeSub === 'usr_manager' && renderRoleUserTable('Manager')}
      {activeSub === 'usr_team_leader' && renderRoleUserTable('Team Leader')}
      {activeSub === 'usr_articles' && renderRoleUserTable('Articles')}

      {/* B.5 CREATE NEW USER */}
      {activeSub === 'usr_create' && (
        <SuiteSectionCard
          title="Create New User Login (Linked to Centralized Employee Master)"
          subtitle="Select an existing employee to issue credentials, role category & default-deny access rules"
        >
          {employees.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Create the employee in <strong>A.1 Employee Master</strong> first so every login maps 1:1 with no duplicate employee records.
            </div>
          ) : (
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Link to Employee Master *</span>
                  <select value={empLinkId} onChange={(e) => setEmpLinkId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.empCode} – {e.fullName} ({e.designation})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Login Role Category *</span>
                  <select value={newRoleCat} onChange={(e) => setNewRoleCat(e.target.value as PayrollRoleCategory)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
                    <option value="Admin">Admin (Administrator)</option>
                    <option value="Manager">Manager</option>
                    <option value="Team Leader">Team Leader</option>
                    <option value="Articles">Articles / Article Assistant</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Login Username *</span>
                  <input required value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="e.g. rohan.tax" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Initial Password (min 6 chars) *</span>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 pr-8 bg-white dark:bg-slate-900 font-mono"
                    />
                    <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-2 top-2 text-slate-400 cursor-pointer">
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Permission Duration</span>
                  <select value={newPermDuration} onChange={(e) => setNewPermDuration(e.target.value as any)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold">
                    <option value="Permanent">Permanent</option>
                    <option value="Temporary">Temporary (Auto-Expires)</option>
                  </select>
                </label>
                {newPermDuration === 'Temporary' && (
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Expiry Date *</span>
                    <input type="date" required value={newPermExpiry} onChange={(e) => setNewPermExpiry(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
                  </label>
                )}
              </div>
              <button type="submit" disabled={!isAdmin} className="px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <UserCheck className="w-4 h-4" />
                Provision Employee Login (Default-Deny)
              </button>
            </form>
          )}
        </SuiteSectionCard>
      )}

      {/* B.6 CREDENTIALS & PASSWORD MANAGEMENT */}
      {activeSub === 'usr_credentials' && (
        <SuiteSectionCard title="User ID & Password Management" subtitle="Server-side scrypt password reset & account suspension">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <select value={selectedUser?.id || ''} onChange={(e) => setSelectedUserId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {users.map((u) => (
                <option key={u.id} value={u.id}>@{u.username} – {u.name} ({u.roleCategory || u.role})</option>
              ))}
            </select>
            <input type="password" value={resetPw} onChange={(e) => setResetPw(e.target.value)} placeholder="New password (min 6 chars)..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <button
              type="button"
              disabled={!isAdmin || !selectedUser}
              onClick={async () => {
                if (!guardAdmin() || !selectedUser) return;
                if (resetPw.trim().length < 6) {
                  notify('New password must be at least 6 characters.', 'warning');
                  return;
                }
                const res = await updateOperatorPasswordApi(selectedUser.id, resetPw);
                if (!res.success) {
                  notify(res.error || 'Password reset failed.', 'error');
                  return;
                }
                onUpdateState((prev) => ({
                  ...prev,
                  appUsers: (prev.appUsers || []).map((u) =>
                    u.id === selectedUser.id ? { ...u, password: res.passwordHash || '••••••••', mustChangePassword: true } : u
                  ),
                  userActivityAudit: appendSecurityAudit(prev, 'UPDATE', `Reset password for @${selectedUser.username}`),
                }));
                setResetPw('');
                notify(`Password reset and securely hashed for @${selectedUser.username}.`, 'success');
              }}
              className="px-3 py-2 rounded-lg bg-[#0f2145] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Reset &amp; Hash Password
            </button>
          </div>
        </SuiteSectionCard>
      )}

      {/* B.7 & B.8 LOGIN / LOGOUT HISTORY */}
      {(activeSub === 'usr_login_hist' || activeSub === 'usr_logout_hist') && (
        <SuiteSectionCard
          title={activeSub === 'usr_login_hist' ? 'Operator Login History' : 'Operator Logout & Session End History'}
          subtitle="Real server-recorded sign-in and sign-out events"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Timestamp</th>
                  <th className="p-2">User</th>
                  <th className="p-2">Role</th>
                  <th className="p-2">Event</th>
                  <th className="p-2">Origin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {loginEvents
                  .filter((e) => (activeSub === 'usr_login_hist' ? e.eventType === 'Login' : e.eventType !== 'Login'))
                  .map((e) => (
                    <tr key={e.id}>
                      <td className="p-2 font-mono">{new Date(e.timestamp).toLocaleString()}</td>
                      <td className="p-2 font-bold">{e.userName} <span className="text-slate-400 font-mono">(@{e.username})</span></td>
                      <td className="p-2">{e.role}</td>
                      <td className="p-2 font-bold text-[#881337]">{e.eventType}</td>
                      <td className="p-2 font-mono text-slate-500">{e.ipAddress || 'local'}</td>
                    </tr>
                  ))}
                {loginEvents.filter((e) => (activeSub === 'usr_login_hist' ? e.eventType === 'Login' : e.eventType !== 'Login')).length === 0 && (
                  <tr><td colSpan={5} className="p-4 text-center text-slate-400">Events appear automatically as operators sign in/out.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* B.9 ACTIVE SESSIONS */}
      {activeSub === 'usr_sessions' && (
        <SuiteSectionCard title={`Active Authenticated Sessions (${activeSessions.length})`} subtitle="Live operator sessions with Administrator Force Terminate">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">User</th>
                  <th className="p-2">Role</th>
                  <th className="p-2">Login Time</th>
                  <th className="p-2">Expires</th>
                  <th className="p-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {activeSessions.length === 0 ? (
                  <tr><td colSpan={5} className="p-4 text-center text-slate-400">No external active sessions tracked in buffer.</td></tr>
                ) : (
                  activeSessions.map((s) => (
                    <tr key={s.sessionId}>
                      <td className="p-2 font-bold">{s.userName} <span className="font-mono text-slate-400">(@{s.username})</span></td>
                      <td className="p-2">{s.role}</td>
                      <td className="p-2 font-mono">{new Date(s.loginAt).toLocaleString()}</td>
                      <td className="p-2 font-mono">{new Date(s.expiresAt).toLocaleString()}</td>
                      <td className="p-2 text-right">
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={async () => {
                              await revokeOperatorSessionApi(s.sessionId);
                              onUpdateState((prev) => ({
                                ...prev,
                                activeAuthSessions: (prev.activeAuthSessions || []).filter((x) => x.sessionId !== s.sessionId),
                                userActivityAudit: appendSecurityAudit(prev, 'UPDATE', `Force-terminated session for @${s.username}`),
                              }));
                              notify(`Session revoked for @${s.username}.`, 'success');
                            }}
                            className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-3 h-3" />
                            Force Logout
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* B.10 FAILED LOGIN ATTEMPTS */}
      {activeSub === 'usr_failed_logins' && (
        <SuiteSectionCard title="Failed Login Attempts" subtitle="Invalid username, wrong password, expired temporary access & suspended login alerts">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Timestamp</th>
                  <th className="p-2">Attempted Login ID</th>
                  <th className="p-2">Failure Reason</th>
                  <th className="p-2">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {failedLogins.length === 0 ? (
                  <tr><td colSpan={4} className="p-4 text-center text-slate-400">Zero failed login attempts recorded.</td></tr>
                ) : (
                  failedLogins.map((f) => (
                    <tr key={f.id}>
                      <td className="p-2 font-mono">{new Date(f.timestamp).toLocaleString()}</td>
                      <td className="p-2 font-mono font-bold text-rose-700">{f.loginId}</td>
                      <td className="p-2">{f.reason}</td>
                      <td className="p-2 font-mono text-slate-500">{f.ipAddress || 'local'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* B.11, B.12, B.13, B.14 RBAC PERMISSION CONTROL MATRICES */}
      {(activeSub === 'usr_roles' || activeSub === 'usr_suite_access' || activeSub === 'usr_module_access' || activeSub === 'usr_client_access') && (
        <SuiteSectionCard
          title="Default-Deny Role & Granular Access Control Matrix"
          subtitle="Select an operator to configure Action Permissions, Suites, Payroll Submenus, Clients & Temporary Expiry (Admin Only)"
          rightSlot={
            <select value={selectedUser?.id || ''} onChange={(e) => setSelectedUserId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 font-bold">
              {users.map((u) => (
                <option key={u.id} value={u.id}>@{u.username} – {u.name} ({u.roleCategory || u.role})</option>
              ))}
            </select>
          }
        >
          {selectedUser && (
            <div className="space-y-4 text-xs">
              {/* Role & Expiry Selector */}
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Role Category</span>
                  <select
                    disabled={!isAdmin || selectedUser.id === 'usr-admin-1'}
                    value={normalizeRoleCategory(selectedUser.roleCategory || selectedUser.role)}
                    onChange={(e) => {
                      if (!guardAdmin()) return;
                      const cat = e.target.value as PayrollRoleCategory;
                      onUpdateState((prev) => ({
                        ...prev,
                        appUsers: (prev.appUsers || []).map((u) =>
                          u.id === selectedUser.id
                            ? {
                                ...u,
                                role: cat,
                                roleCategory: cat,
                                actionPermissions: getDefaultActionPermissions(cat),
                                allowedMenus: { ...(u.allowedMenus || {}), payroll: getDefaultPayrollAllowedMenus(cat) },
                              }
                            : u
                        ),
                        userActivityAudit: appendSecurityAudit(prev, 'PERMISSION_CHANGE', `Changed role of @${selectedUser.username} to ${cat}`),
                      }));
                    }}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-bold"
                  >
                    <option value="Admin">Admin</option>
                    <option value="Manager">Manager</option>
                    <option value="Team Leader">Team Leader</option>
                    <option value="Articles">Articles</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Permission Validity</span>
                  <select
                    disabled={!isAdmin || selectedUser.id === 'usr-admin-1'}
                    value={selectedUser.permissionDuration || 'Permanent'}
                    onChange={(e) => {
                      if (!guardAdmin()) return;
                      onUpdateState((prev) => ({
                        ...prev,
                        appUsers: (prev.appUsers || []).map((u) =>
                          u.id === selectedUser.id ? { ...u, permissionDuration: e.target.value as any } : u
                        ),
                      }));
                    }}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    <option value="Permanent">Permanent</option>
                    <option value="Temporary">Temporary</option>
                  </select>
                </label>
                {selectedUser.permissionDuration === 'Temporary' && (
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Expires On</span>
                    <input
                      type="date"
                      disabled={!isAdmin}
                      value={selectedUser.permissionExpiresAt || ''}
                      onChange={(e) => {
                        if (!guardAdmin()) return;
                        onUpdateState((prev) => ({
                          ...prev,
                          appUsers: (prev.appUsers || []).map((u) =>
                            u.id === selectedUser.id ? { ...u, permissionExpiresAt: e.target.value } : u
                          ),
                        }));
                      }}
                      className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono"
                    />
                  </label>
                )}
              </div>

              {/* Action Permissions (B.11) */}
              {activeSub === 'usr_roles' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                  {([
                    { key: 'view', label: 'View Records' },
                    { key: 'add', label: 'Add / Create' },
                    { key: 'edit', label: 'Edit / Modify' },
                    { key: 'delete', label: 'Delete Records' },
                    { key: 'approve', label: 'Approve Workflows' },
                    { key: 'print', label: 'Print Reports' },
                    { key: 'download', label: 'Export / Download' },
                    { key: 'salaryAccess', label: 'Salary & Pay Access' },
                    { key: 'statutoryAccess', label: 'Statutory Access' },
                  ] as Array<{ key: keyof UserActionPermissions; label: string }>).map((perm) => {
                    const currentVal = Boolean((selectedUser.actionPermissions || getDefaultActionPermissions(selectedUser.role))[perm.key]);
                    return (
                      <label key={perm.key} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-2 font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                        <input
                          type="checkbox"
                          disabled={!isAdmin || isAdminUser(selectedUser)}
                          checked={currentVal}
                          onChange={(e) => {
                            if (!guardAdmin()) return;
                            const nextPerms = {
                              ...(selectedUser.actionPermissions || getDefaultActionPermissions(selectedUser.role)),
                              [perm.key]: e.target.checked,
                            };
                            onUpdateState((prev) => ({
                              ...prev,
                              appUsers: (prev.appUsers || []).map((u) =>
                                u.id === selectedUser.id ? { ...u, actionPermissions: nextPerms } : u
                              ),
                              userActivityAudit: appendSecurityAudit(prev, 'PERMISSION_CHANGE', `Set ${perm.label}=${e.target.checked} for @${selectedUser.username}`),
                            }));
                          }}
                        />
                        <span>{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* Suite-wise Access Control (B.12) */}
              {activeSub === 'usr_suite_access' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {SUITE_REGISTRY.map((s) => {
                    const checked = Boolean((selectedUser.suiteAccess as any)?.[s.accessPermissionKey]);
                    return (
                      <label key={s.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                        <div>
                          <div className="font-bold">{s.shortName}</div>
                          <div className="text-[11px] text-slate-500">{s.name}</div>
                        </div>
                        <input
                          type="checkbox"
                          disabled={!isAdmin || selectedUser.id === 'usr-admin-1'}
                          checked={checked}
                          onChange={(e) => {
                            if (!guardAdmin()) return;
                            onUpdateState((prev) => ({
                              ...prev,
                              appUsers: (prev.appUsers || []).map((u) =>
                                u.id === selectedUser.id
                                  ? { ...u, suiteAccess: { ...u.suiteAccess, [s.accessPermissionKey]: e.target.checked } }
                                  : u
                              ),
                              userActivityAudit: appendSecurityAudit(prev, 'PERMISSION_CHANGE', `Set suite ${s.shortName}=${e.target.checked} for @${selectedUser.username}`),
                            }));
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              )}

              {/* Module-wise Payroll Access Control (B.13) */}
              {activeSub === 'usr_module_access' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {(SUITE_MENU_BLUEPRINTS.payroll || []).map((m) => {
                    const list = selectedUser.allowedMenus?.payroll || getDefaultPayrollAllowedMenus(selectedUser.role);
                    const checked = isAdminUser(selectedUser) || list.includes(m.id);
                    return (
                      <label key={m.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                        <div>
                          <div className="font-bold">{m.label}</div>
                          <div className="text-[11px] text-slate-500">{m.description}</div>
                        </div>
                        <input
                          type="checkbox"
                          disabled={!isAdmin || isAdminUser(selectedUser)}
                          checked={checked}
                          onChange={(e) => {
                            if (!guardAdmin()) return;
                            const nextList = e.target.checked
                              ? Array.from(new Set([...list, m.id]))
                              : list.filter((x) => x !== m.id);
                            onUpdateState((prev) => ({
                              ...prev,
                              appUsers: (prev.appUsers || []).map((u) =>
                                u.id === selectedUser.id
                                  ? { ...u, allowedMenus: { ...(u.allowedMenus || {}), payroll: nextList } }
                                  : u
                              ),
                              userActivityAudit: appendSecurityAudit(prev, 'PERMISSION_CHANGE', `Set payroll module ${m.id}=${e.target.checked} for @${selectedUser.username}`),
                            }));
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              )}

              {/* Client-wise Access Control (B.14) */}
              {activeSub === 'usr_client_access' && (() => {
                const effectiveScope = resolveEffectiveAllowedClientCodes(selectedUser, state);
                const isAllScope = effectiveScope === 'ALL';
                return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800">
                    <span>
                      {isAllScope
                        ? 'Currently authorized for ALL Firm Clients.'
                        : effectiveScope.size === 0
                        ? 'Zero clients allocated (Default-Deny isolation active).'
                        : `Restricted to ${effectiveScope.size} selected client(s).`}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateState((prev) => ({
                            ...prev,
                            appUsers: (prev.appUsers || []).map((u) =>
                              u.id === selectedUser.id
                                ? {
                                    ...u,
                                    allowedClientCodes: [],
                                    clientAllocation: {
                                      mode: 'all',
                                      clientCodes: [],
                                      clientGroupIds: [],
                                      departments: [],
                                      includeNewClientsInScope: true,
                                    },
                                  }
                                : u
                            ),
                          }))
                        }
                        className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                      >
                        Allow All Clients
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {clients.map((c) => {
                      const checked = isAllScope || effectiveScope.has(c.code.toUpperCase());
                      return (
                        <label key={c.code} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between cursor-pointer">
                          <div>
                            <div className="font-bold">{c.name}</div>
                            <div className="text-[11px] font-mono text-slate-500">{c.code} · {c.pan}</div>
                          </div>
                          <input
                            type="checkbox"
                            disabled={!isAdmin}
                            checked={checked}
                            onChange={(e) => {
                              if (!guardAdmin()) return;
                              const base = isAllScope
                                ? clients.map((x) => x.code)
                                : Array.from(effectiveScope);
                              const next = e.target.checked
                                ? Array.from(new Set([...base, c.code]))
                                : base.filter((x) => x.toUpperCase() !== c.code.toUpperCase());
                              onUpdateState((prev) => ({
                                ...prev,
                                appUsers: (prev.appUsers || []).map((u) =>
                                  u.id === selectedUser.id
                                    ? {
                                        ...u,
                                        allowedClientCodes: next,
                                        clientAllocation: {
                                          ...(u.clientAllocation || {
                                            mode: 'selected',
                                            clientCodes: [],
                                            clientGroupIds: [],
                                            departments: [],
                                            includeNewClientsInScope: false,
                                          }),
                                          mode: 'selected',
                                          clientCodes: next,
                                        },
                                      }
                                    : u
                                ),
                              }));
                            }}
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
                );
              })()}
            </div>
          )}
        </SuiteSectionCard>
      )}

      {/* B.15 USER ACTIVITY AUDIT TRAIL */}
      {activeSub === 'usr_audit_trail' && (
        <SuiteSectionCard title={`User Activity & RBAC Audit Trail (${activityAudit.length})`} subtitle="Tamper-evident chronological audit log">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Timestamp</th>
                  <th className="p-2">Operator</th>
                  <th className="p-2">Module & Action</th>
                  <th className="p-2">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {activityAudit.length === 0 ? (
                  <tr><td colSpan={4} className="p-4 text-center text-slate-400">No security or activity events logged yet.</td></tr>
                ) : (
                  activityAudit.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2 font-mono">{new Date(a.timestamp).toLocaleString()}</td>
                      <td className="p-2 font-bold">{a.userName} ({a.role})</td>
                      <td className="p-2 font-mono text-[#881337] font-bold">{a.module} · {a.action}</td>
                      <td className="p-2">{a.targetSummary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}
    </div>
  );
};
