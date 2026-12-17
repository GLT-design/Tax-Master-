import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  PayrollAssetItem,
  PayrollDepartment,
  PayrollDesignation,
  PayrollEmployeeDocument,
  PayrollEmployeeRecord,
  PayrollOnboardingItem,
  PayrollResignationRecord,
} from '../../types';
import {
  generateDeterministicQrMatrix,
  hasUserPermission,
} from '../../utils/payrollEnterpriseEngine';
import { money, okPan, uid } from '../../utils/tds';
import { aiAskPayrollCopilot, PayrollCopilotApiResponse } from '../../utils/sync';
import { usePayrollCloudSync } from '../../hooks/usePayrollCloudSync';
import {
  deleteEmployeeFromCloud,
  deleteVaultDocFromCloud,
} from '../../services/payrollCloudSync';
import { deriveSafeCloudId } from '../../utils/payrollCloudHelpers';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { CloudSyncErrorBoundary } from './CloudSyncErrorBoundary';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import {
  Building2,
  CheckCircle2,
  Cloud,
  CloudOff,
  CreditCard,
  Download,
  FileText,
  GitBranch,
  Laptop,
  Loader2,
  LogIn,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';

export type EmployeeAdminSubKey =
  | 'emp_master'
  | 'emp_profile'
  | 'emp_id_card'
  | 'emp_docs'
  | 'emp_departments'
  | 'emp_designations'
  | 'emp_hierarchy'
  | 'emp_onboarding'
  | 'emp_exit'
  | 'emp_assets';

interface EmployeeAdminPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: EmployeeAdminSubKey;
  onChangeSub: (sub: EmployeeAdminSubKey) => void;
  activeClient: string;
  onSaveEmployee: (emp: PayrollEmployeeRecord) => void;
  onDeleteEmployee: (id: string) => void;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onCreateLoginForEmployee: (emp: PayrollEmployeeRecord) => void;
}

const SUB_TABS: Array<{ id: EmployeeAdminSubKey; label: string }> = [
  { id: 'emp_master', label: '1. Employee Master' },
  { id: 'emp_profile', label: '2. Profile & Photo' },
  { id: 'emp_id_card', label: '3. ID Card & QR' },
  { id: 'emp_docs', label: '4. Documents Vault' },
  { id: 'emp_departments', label: '5. Departments' },
  { id: 'emp_designations', label: '6. Designations' },
  { id: 'emp_hierarchy', label: '7. Hierarchy' },
  { id: 'emp_onboarding', label: '8. Onboarding' },
  { id: 'emp_exit', label: '9. Resignation & Exit' },
  { id: 'emp_assets', label: '10. Asset Register' },
];

export const EmployeeAdminPanel: React.FC<EmployeeAdminPanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  activeClient,
  onSaveEmployee,
  onDeleteEmployee,
  onUpdateState,
  onCreateLoginForEmployee,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const canAdd = hasUserPermission(currentUser, 'add');
  const canEdit = hasUserPermission(currentUser, 'edit');
  const canDelete = hasUserPermission(currentUser, 'delete');
  const canSalary = hasUserPermission(currentUser, 'salaryAccess');

  const employees = state.payrollEmployees || [];
  const departments = state.payrollDepartments || [];
  const designations = state.payrollDesignations || [];
  const docs = state.payrollEmployeeDocs || [];
  const onboardings = state.payrollOnboardingList || [];
  const resignations = state.payrollResignations || [];
  const assets = state.payrollAssets || [];
  const users = state.appUsers || [];

  const {
    isConnected: isCloudConnected,
    cloudEmployees,
    cloudVaultDocs,
    cloudWorkspace,
    connecting: cloudConnecting,
    syncing: cloudSyncing,
    cloudError,
    connectGoogle,
    syncWorkspaceNow,
  } = usePayrollCloudSync(state, activeClient);

  const cloudEmpIdSet = useMemo(
    () => new Set(cloudEmployees.map((ce) => ce.employeeId)),
    [cloudEmployees]
  );
  const cloudDocIdSet = useMemo(
    () => new Set(cloudVaultDocs.map((cd) => cd.docId)),
    [cloudVaultDocs]
  );

  const [kycAuditLoading, setKycAuditLoading] = useState(false);
  const [kycAuditError, setKycAuditError] = useState<string | null>(null);
  const [kycAuditResult, setKycAuditResult] = useState<PayrollCopilotApiResponse | null>(null);

  const [selectedEmpId, setSelectedEmpId] = useState<string>(employees[0]?.id || '');
  const selectedEmp = useMemo(
    () => employees.find((e) => e.id === selectedEmpId) || employees[0] || null,
    [employees, selectedEmpId]
  );

  const [empDraft, setEmpDraft] = useState<Partial<PayrollEmployeeRecord>>({
    empCode: `EMP-${String(employees.length + 1).padStart(3, '0')}`,
    fullName: '',
    pan: '',
    email: '',
    phone: '',
    designation: designations[0]?.title || 'CA Article Assistant',
    department: departments[0]?.name || 'Direct & International Tax',
    doj: new Date().toISOString().slice(0, 10),
    employmentType: 'Full-Time',
    workMode: 'Office',
    status: 'Active',
    taxRegime: 'New',
    monthlyBasic: 30000,
    monthlyHra: 12000,
    monthlyAllowances: 8000,
    specialAllowance: 0,
    perquisitesAnnual: 0,
    pfApplicable: true,
    esiApplicable: false,
    lwfApplicable: false,
    ptMonthly: 200,
    declared80C: 150000,
    declared80D: 25000,
    active: true,
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [vaultScope, setVaultScope] = useState<'ALL' | 'SELECTED'>('ALL');
  const [deptDraft, setDeptDraft] = useState<Partial<PayrollDepartment>>({ deptCode: '', name: '', costCentre: '' });
  const [desigDraft, setDesigDraft] = useState<Partial<PayrollDesignation>>({
    title: '',
    grade: 'L3',
    roleCategory: 'Team Leader',
    defaultBasePay: 35000,
  });
  const [docDraft, setDocDraft] = useState<Partial<PayrollEmployeeDocument>>({
    docCategory: 'Appointment Letter',
    title: '',
    fileName: '',
  });
  const [assetDraft, setAssetDraft] = useState<Partial<PayrollAssetItem>>({
    assetTag: `AST-${String(assets.length + 1).padStart(3, '0')}`,
    assetType: 'Laptop',
    brandModel: '',
    serialNo: '',
    condition: 'New',
  });
  const [exitDraft, setExitDraft] = useState<Partial<PayrollResignationRecord>>({
    resignationDate: new Date().toISOString().slice(0, 10),
    noticePeriodDays: 30,
    reason: '',
  });

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return employees.filter((e) => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      const effStatus = e.status || (e.active ? 'Active' : 'Relieved');
      if (statusFilter !== 'ALL' && effStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.empCode.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.pan.toLowerCase().includes(q)
      );
    });
  }, [employees, searchTerm, deptFilter, statusFilter]);

  const masterMetrics = useMemo(() => {
    const activeCount = employees.filter((e) => (e.status || (e.active ? 'Active' : 'Relieved')) === 'Active').length;
    const withPhoto = employees.filter((e) => Boolean(e.photoDataUrl)).length;
    const linkedLogins = employees.filter((e) =>
      users.some((u) => u.employeeId === e.id || u.id === e.linkedUserId)
    ).length;
    return {
      total: employees.length,
      activeCount,
      withPhoto,
      docsTotal: docs.length,
      linkedLogins,
    };
  }, [employees, users, docs]);

  const visibleVaultDocs = useMemo(() => {
    if (vaultScope === 'SELECTED' && selectedEmp) {
      return docs.filter((d) => d.employeeId === selectedEmp.id || d.empCode === selectedEmp.empCode);
    }
    return docs;
  }, [docs, vaultScope, selectedEmp]);

  const handlePhotoUpload = (file: File | undefined, onLoaded: (dataUrl: string) => void) => {
    if (!file) return;
    if (file.size > 1500 * 1024) {
      notify('Please upload a photograph smaller than 1.5 MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      notify('Unable to read image file. Please try another photograph.', 'error');
    };
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveNewOrEditEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdd && !canEdit) {
      notify('Permission Denied: You do not have add/edit authority on Employee Master.', 'warning');
      return;
    }
    if (!empDraft.fullName?.trim()) {
      notify('Employee full name is required.', 'warning');
      return;
    }
    const panClean = (empDraft.pan || '').toUpperCase().trim();
    if (panClean && !okPan(panClean)) {
      notify('Enter a valid 10-character PAN (e.g. ABCDE1234F).', 'warning');
      return;
    }
    const id = empDraft.id || uid();
    const record: PayrollEmployeeRecord = {
      id,
      code: empDraft.code || activeClient || 'GENERAL',
      empCode: (empDraft.empCode || `EMP-${employees.length + 1}`).toUpperCase().trim(),
      fullName: empDraft.fullName.trim(),
      pan: panClean || 'PENDINGPAN',
      aadhaarMasked: empDraft.aadhaarMasked,
      email: empDraft.email?.trim() || '',
      phone: empDraft.phone?.trim() || '',
      dob: empDraft.dob,
      anniversaryDate: empDraft.anniversaryDate,
      gender: empDraft.gender || 'Male',
      bloodGroup: empDraft.bloodGroup || '',
      emergencyContact: empDraft.emergencyContact || '',
      address: empDraft.address || '',
      photoDataUrl: empDraft.photoDataUrl,
      designation: empDraft.designation || 'Executive',
      department: empDraft.department || 'Operations',
      reportingManagerId: empDraft.reportingManagerId || '',
      branchName: empDraft.branchName || 'Head Office',
      employmentType: empDraft.employmentType || 'Full-Time',
      workMode: empDraft.workMode || 'Office',
      doj: empDraft.doj || new Date().toISOString().slice(0, 10),
      status: empDraft.status || 'Active',
      taxRegime: empDraft.taxRegime || 'New',
      monthlyBasic: Number(empDraft.monthlyBasic) || 0,
      monthlyHra: Number(empDraft.monthlyHra) || 0,
      monthlyAllowances: Number(empDraft.monthlyAllowances) || 0,
      specialAllowance: Number(empDraft.specialAllowance) || 0,
      perquisitesAnnual: Number(empDraft.perquisitesAnnual) || 0,
      pfApplicable: Boolean(empDraft.pfApplicable),
      esiApplicable: Boolean(empDraft.esiApplicable),
      lwfApplicable: Boolean(empDraft.lwfApplicable),
      ptMonthly: Number(empDraft.ptMonthly) || 0,
      declared80C: Number(empDraft.declared80C) || 0,
      declared80D: Number(empDraft.declared80D) || 0,
      uanNo: empDraft.uanNo || '',
      esicNo: empDraft.esicNo || '',
      bankName: empDraft.bankName || '',
      bankAccountNo: empDraft.bankAccountNo || '',
      ifscCode: empDraft.ifscCode?.toUpperCase() || '',
      linkedUserId: empDraft.linkedUserId,
      qrToken: empDraft.qrToken || `TMPRO-${(empDraft.empCode || id).toUpperCase()}`,
      active: empDraft.status !== 'Relieved',
    };
    onSaveEmployee(record);
    setSelectedEmpId(record.id);

    // Auto-create onboarding item for brand new joiner if not present
    if (!empDraft.id) {
      const obItem: PayrollOnboardingItem = {
        id: uid(),
        employeeId: record.id,
        empCode: record.empCode,
        employeeName: record.fullName,
        joiningDate: record.doj,
        mentorName:
          employees.find((m) => m.id === record.reportingManagerId)?.fullName || 'Principal Partner',
        docsCollected: false,
        bankVerified: Boolean(record.bankAccountNo && record.ifscCode),
        loginProvisioned: Boolean(record.linkedUserId),
        idCardIssued: Boolean(record.qrToken),
        assetAssigned: false,
        orientationDone: false,
        status: 'In Progress',
      };
      onUpdateState((prev) => ({
        ...prev,
        payrollOnboardingList: [obItem, ...(prev.payrollOnboardingList || [])],
      }));
    }

    setEmpDraft({
      empCode: `EMP-${String(employees.length + 2).padStart(3, '0')}`,
      fullName: '',
      pan: '',
      email: '',
      phone: '',
      designation: designations[0]?.title || 'CA Article Assistant',
      department: departments[0]?.name || 'Direct & International Tax',
      doj: new Date().toISOString().slice(0, 10),
      employmentType: 'Full-Time',
      workMode: 'Office',
      status: 'Active',
      taxRegime: 'New',
      monthlyBasic: 30000,
      monthlyHra: 12000,
      monthlyAllowances: 8000,
      perquisitesAnnual: 0,
      pfApplicable: true,
      esiApplicable: false,
      ptMonthly: 200,
      declared80C: 150000,
      declared80D: 25000,
      active: true,
    });
    notify(`Saved Employee Master record for ${record.fullName} (${record.empCode}).`, 'success');
  };

  const qrMatrix = useMemo(() => {
    if (!selectedEmp) return [];
    const payload = `${selectedEmp.empCode}|${selectedEmp.fullName}|${selectedEmp.department}|${selectedEmp.qrToken || selectedEmp.id}`;
    return generateDeterministicQrMatrix(payload, 21);
  }, [selectedEmp]);

  const handlePrintIdCard = () => {
    if (!selectedEmp) return;
    window.print();
  };

  const handleDownloadQrSvg = () => {
    if (!selectedEmp || qrMatrix.length === 0) return;
    const rects = qrMatrix
      .flatMap((row, r) =>
        row.map((cell, c) =>
          cell ? `<rect x="${c}" y="${r}" width="1" height="1" fill="#0f2145" />` : ''
        )
      )
      .filter(Boolean)
      .join('');
    const svgContent = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="252" height="252" viewBox="0 0 21 21" shape-rendering="crispEdges"><rect width="21" height="21" fill="#ffffff" />${rects}</svg>`;
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedEmp.empCode}-QR-ID.svg`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Downloaded QR verification badge for ${selectedEmp.empCode}.`, 'success');
  };

  const handleCloudSyncStaffMaster = async () => {
    try {
      if (!isCloudConnected) {
        await connectGoogle();
      }
      const res = await syncWorkspaceNow();
      notify(
        `Cloud Sync complete (Rev #${res.syncRevision}): ${res.syncedEmployees} employees & ${res.syncedVaultDocs} vault docs synchronized.`,
        'success'
      );
    } catch (err: any) {
      notify(err?.message || 'Employee Master Cloud Sync failed.', 'error');
    }
  };

  const handleRunKycCopilotAudit = async () => {
    setKycAuditLoading(true);
    setKycAuditError(null);
    const snapshot = {
      activeClient,
      centralMasterSummary: {
        totalEmployees: employees.length,
        withPhotoCount: employees.filter((e) => Boolean(e.photoDataUrl)).length,
        missingPanOrPending: employees.filter((e) => !e.pan || e.pan === 'PENDINGPAN').length,
        missingBankIfsc: employees.filter((e) => !e.bankAccountNo || !e.ifscCode).length,
        missingQrToken: employees.filter((e) => !e.qrToken).length,
        linkedLogins: employees.filter((e) => users.some((u) => u.employeeId === e.id || u.id === e.linkedUserId)).length,
      },
      documentVaultSummary: {
        totalDocs: docs.length,
        verifiedDocs: docs.filter((d) => d.verified).length,
        unverifiedDocs: docs.filter((d) => !d.verified).length,
        employeesWithoutAnyDoc: employees.filter(
          (e) => !docs.some((d) => d.employeeId === e.id || d.empCode === e.empCode)
        ).length,
      },
      cloudSyncStatus: {
        connected: isCloudConnected,
        cloudEmployeeCount: cloudEmployees.length,
        cloudVaultDocCount: cloudVaultDocs.length,
        syncRevision: cloudWorkspace?.syncRevision ?? 0,
      },
    };
    const res = await aiAskPayrollCopilot({
      prompt:
        'Audit Employee Master completeness, photograph coverage, Document Vault verification backlog, ID card QR readiness, and bank/PAN KYC gaps.',
      focusArea: 'Employee Master & Document Vault Readiness',
      fy: state.ui?.fy || '2026-27',
      payrollSnapshotJson: JSON.stringify(snapshot),
    });
    setKycAuditLoading(false);
    if (!res.success) {
      setKycAuditError(res.error || 'AI KYC & Vault Audit failed.');
      return;
    }
    setKycAuditResult(res);
  };

  return (
    <div className="space-y-4">
      {/* Inner Submodule Switcher */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap items-center gap-1 text-xs">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeSub(t.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold whitespace-nowrap cursor-pointer transition ${
              activeSub === t.id
                ? 'bg-[#881337] text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-[#fff1f2] hover:text-[#881337] dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Employee Master Cloud Sync & AI Copilot KYC Strip */}
      <CloudSyncErrorBoundary>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-col gap-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isCloudConnected ? (
                <Cloud className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              ) : (
                <CloudOff className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <div className="min-w-0">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  Central Employee ID Cloud Sync &amp; AI KYC Copilot
                </span>
                <span className="text-slate-500 dark:text-slate-400 ml-2">
                  {isCloudConnected
                    ? `Firestore Rev #${cloudWorkspace?.syncRevision ?? 0} · ${cloudEmployees.length}/${employees.length} Staff · ${cloudVaultDocs.length}/${docs.length} Docs Synced`
                    : 'Local Mode — Connect Google to replicate Employee Master & Document Vault to Firestore'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={cloudConnecting || cloudSyncing}
                onClick={handleCloudSyncStaffMaster}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3366] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {cloudConnecting || cloudSyncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isCloudConnected ? (
                  <RefreshCw className="w-3.5 h-3.5" />
                ) : (
                  <LogIn className="w-3.5 h-3.5" />
                )}
                {isCloudConnected ? 'Sync Master & Vault to Cloud' : 'Connect Google Cloud Sync'}
              </button>
              <button
                type="button"
                disabled={kycAuditLoading}
                onClick={handleRunKycCopilotAudit}
                className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {kycAuditLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                AI KYC &amp; Vault Audit
              </button>
            </div>
          </div>

          {cloudError && (
            <div className="p-2 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 font-mono text-[11px] break-all">
              {cloudError}
            </div>
          )}

          {kycAuditError && (
            <div className="p-2 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 text-[11px]">
              {kycAuditError}
            </div>
          )}

          {kycAuditResult && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#881337] dark:text-rose-300">
                  AI KYC &amp; Vault Readiness ({kycAuditResult.riskLevel || 'Low'} Risk)
                </span>
                <button
                  type="button"
                  onClick={() => setKycAuditResult(null)}
                  className="text-[11px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p className="text-slate-700 dark:text-slate-300">{kycAuditResult.summary}</p>
              {kycAuditResult.actionItems && kycAuditResult.actionItems.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {kycAuditResult.actionItems.slice(0, 4).map((a, idx) => (
                    <div key={idx} className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {a.title} <span className="text-[10px] text-[#881337]">({a.priority})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{a.rationale}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </CloudSyncErrorBoundary>

      {/* A.1 EMPLOYEE MASTER */}
      {activeSub === 'emp_master' && (
        <div className="space-y-4">
          {(canAdd || canEdit) && (
            <SuiteSectionCard
              title={empDraft.id ? `Edit Employee: ${empDraft.empCode}` : 'Add New Employee to Central Master'}
              subtitle="Single authoritative Employee Master linked across Logins, Attendance, Leaves, Payroll, Statutory & Tasks"
            >
              <form onSubmit={handleSaveNewOrEditEmployee} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Employee Code *</span>
                    <input required value={empDraft.empCode || ''} onChange={(e) => setEmpDraft({ ...empDraft, empCode: e.target.value.toUpperCase() })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono font-bold" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Full Name *</span>
                    <input required value={empDraft.fullName || ''} onChange={(e) => setEmpDraft({ ...empDraft, fullName: e.target.value })} placeholder="e.g. CA Rohan Deshmukh" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">PAN (10-digit)</span>
                    <input maxLength={10} value={empDraft.pan || ''} onChange={(e) => setEmpDraft({ ...empDraft, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono uppercase" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Department</span>
                    <select value={empDraft.department || ''} onChange={(e) => setEmpDraft({ ...empDraft, department: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold">
                      {departments.map((d) => (
                        <option key={d.id} value={d.name}>{d.name}</option>
                      ))}
                      <option value="Operations">Operations</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Designation</span>
                    <select value={empDraft.designation || ''} onChange={(e) => setEmpDraft({ ...empDraft, designation: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold">
                      {designations.map((d) => (
                        <option key={d.id} value={d.title}>{d.title} ({d.roleCategory})</option>
                      ))}
                      <option value="Executive">Executive</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Reporting Manager</span>
                    <select value={empDraft.reportingManagerId || ''} onChange={(e) => setEmpDraft({ ...empDraft, reportingManagerId: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900">
                      <option value="">-- Principal Partner / Top Level --</option>
                      {employees.filter((m) => m.id !== empDraft.id).map((m) => (
                        <option key={m.id} value={m.id}>{m.empCode} – {m.fullName} ({m.designation})</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Email</span>
                    <input type="email" value={empDraft.email || ''} onChange={(e) => setEmpDraft({ ...empDraft, email: e.target.value })} placeholder="employee@firm.local" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Mobile / Phone</span>
                    <input value={empDraft.phone || ''} onChange={(e) => setEmpDraft({ ...empDraft, phone: e.target.value })} placeholder="+91 98..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Date of Joining</span>
                    <input type="date" value={empDraft.doj || ''} onChange={(e) => setEmpDraft({ ...empDraft, doj: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Date of Birth</span>
                    <input type="date" value={empDraft.dob || ''} onChange={(e) => setEmpDraft({ ...empDraft, dob: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Employment Type</span>
                    <select value={empDraft.employmentType || 'Full-Time'} onChange={(e) => setEmpDraft({ ...empDraft, employmentType: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold">
                      <option value="Full-Time">Full-Time</option>
                      <option value="Article Assistant">Article Assistant</option>
                      <option value="Consultant">Consultant</option>
                      <option value="Contract">Contract</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Employment Status</span>
                    <select value={empDraft.status || 'Active'} onChange={(e) => setEmpDraft({ ...empDraft, status: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold">
                      <option value="Active">Active</option>
                      <option value="Onboarding">Onboarding</option>
                      <option value="Notice Period">Notice Period</option>
                      <option value="Resigned">Resigned</option>
                      <option value="Relieved">Relieved</option>
                    </select>
                  </label>
                </div>

                {canSalary && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Monthly Basic (₹)</span>
                      <input type="number" value={empDraft.monthlyBasic ?? 0} onChange={(e) => setEmpDraft({ ...empDraft, monthlyBasic: Number(e.target.value) })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Monthly HRA (₹)</span>
                      <input type="number" value={empDraft.monthlyHra ?? 0} onChange={(e) => setEmpDraft({ ...empDraft, monthlyHra: Number(e.target.value) })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Allowances (₹)</span>
                      <input type="number" value={empDraft.monthlyAllowances ?? 0} onChange={(e) => setEmpDraft({ ...empDraft, monthlyAllowances: Number(e.target.value) })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Bank Account No</span>
                      <input value={empDraft.bankAccountNo || ''} onChange={(e) => setEmpDraft({ ...empDraft, bankAccountNo: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">IFSC Code</span>
                      <input value={empDraft.ifscCode || ''} onChange={(e) => setEmpDraft({ ...empDraft, ifscCode: e.target.value.toUpperCase() })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono uppercase" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">IT Tax Regime</span>
                      <select value={empDraft.taxRegime || 'New'} onChange={(e) => setEmpDraft({ ...empDraft, taxRegime: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-bold">
                        <option value="New">New Regime (Default)</option>
                        <option value="Old">Old Regime</option>
                      </select>
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input type="checkbox" checked={Boolean(empDraft.pfApplicable)} onChange={(e) => setEmpDraft({ ...empDraft, pfApplicable: e.target.checked })} />
                      EPF (12%)
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input type="checkbox" checked={Boolean(empDraft.esiApplicable)} onChange={(e) => setEmpDraft({ ...empDraft, esiApplicable: e.target.checked })} />
                      ESI (0.75%/3.25%)
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input type="checkbox" checked={Boolean(empDraft.lwfApplicable)} onChange={(e) => setEmpDraft({ ...empDraft, lwfApplicable: e.target.checked })} />
                      LWF Applicable
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      <Upload className="w-3.5 h-3.5 text-[#881337]" />
                      <span>{empDraft.photoDataUrl ? 'Change Photo' : 'Upload Photo'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; handlePhotoUpload(f, (url) => setEmpDraft({ ...empDraft, photoDataUrl: url })); }} />
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    {empDraft.id && (
                      <button type="button" onClick={() => setEmpDraft({ empCode: `EMP-${String(employees.length + 1).padStart(3, '0')}`, fullName: '', pan: '', active: true })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                        Clear Edit
                      </button>
                    )}
                    <button type="submit" className="min-h-[38px] px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
                      <Plus className="w-4 h-4" />
                      {empDraft.id ? 'Update Employee Master' : 'Save to Employee Master'}
                    </button>
                  </div>
                </div>
              </form>
            </SuiteSectionCard>
          )}

          {/* Central Employee Master Database Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">Total Staff</div>
              <div className="text-xl font-black font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061] mt-0.5">{masterMetrics.total}</div>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">Active On Rolls</div>
              <div className="text-xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">{masterMetrics.activeCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">Photos Uploaded</div>
              <div className="text-xl font-black font-mono tabular-nums text-[#881337] dark:text-rose-300 mt-0.5">{masterMetrics.withPhoto}</div>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">Vault Documents</div>
              <div className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{masterMetrics.docsTotal}</div>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 col-span-2 sm:col-span-1">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">Logins Linked</div>
              <div className="text-xl font-black font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061] mt-0.5">{masterMetrics.linkedLogins}</div>
            </div>
          </div>

          <SuiteSectionCard
            title={`Centralized Employee Directory (${filteredEmployees.length})`}
            subtitle="Uses central Employee ID schema across Profiles, ID Cards, Document Vault, Assets & User Logins"
            rightSlot={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  aria-label="Filter by Department"
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by Employment Status"
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Onboarding">Onboarding</option>
                  <option value="Notice Period">Notice Period</option>
                  <option value="Resigned">Resigned</option>
                  <option value="Relieved">Relieved</option>
                </select>
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search code, name, dept, PAN..."
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900"
                />
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                    <th className="p-2.5 font-bold">Central ID / Code</th>
                    <th className="p-2.5 font-bold">Employee</th>
                    <th className="p-2.5 font-bold">Dept / Designation</th>
                    <th className="p-2.5 font-bold">DOJ &amp; Status</th>
                    <th className="p-2.5 font-bold">Dossier &amp; Login</th>
                    {canSalary && <th className="p-2.5 font-bold text-right">Monthly Gross</th>}
                    <th className="p-2.5 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">
                        No employees in the centralized master match your filter. Add your first Partner, Manager, Team Leader, or Article Assistant above.
                      </td>
                    </tr>
                  ) : (
                    filteredEmployees.map((emp) => {
                      const linkedUser = users.find((u) => u.employeeId === emp.id || u.id === emp.linkedUserId);
                      const empDocsCount = docs.filter((d) => d.employeeId === emp.id || d.empCode === emp.empCode).length;
                      const empAssetsCount = assets.filter((a) => a.assignedEmployeeId === emp.id && a.status === 'Assigned').length;
                      const gross = (emp.monthlyBasic || 0) + (emp.monthlyHra || 0) + (emp.monthlyAllowances || 0) + (emp.specialAllowance || 0);
                      const isSyncedToCloud = isCloudConnected && cloudEmpIdSet.has(deriveSafeCloudId(emp.id || emp.empCode, 'emp'));
                      return (
                        <tr key={emp.id} className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 ${selectedEmp?.id === emp.id ? 'bg-[#fff1f2]/50 dark:bg-slate-800/70' : ''}`}>
                          <td className="p-2.5">
                            <div className="font-mono font-bold text-[#881337]">{emp.empCode}</div>
                            <div className="text-[10px] font-mono text-slate-400 truncate max-w-[110px]" title={`Central Schema ID: ${emp.id}`}>
                              {emp.id}
                            </div>
                          </td>
                          <td className="p-2.5">
                            <div className="flex items-center gap-2">
                              {emp.photoDataUrl ? (
                                <img src={emp.photoDataUrl} alt={emp.fullName} referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover border border-slate-300" />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-[#0f2145] text-white flex items-center justify-center text-[10px] font-bold">
                                  {emp.fullName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <div className="font-bold text-slate-900 dark:text-slate-100">{emp.fullName}</div>
                                <div className="text-[11px] text-slate-500 font-mono">{emp.pan} · {emp.email || emp.phone || '—'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold">{emp.designation}</div>
                            <div className="text-[11px] text-slate-500">{emp.department}</div>
                          </td>
                          <td className="p-2.5">
                            <div className="font-mono">{emp.doj}</div>
                            <div className={`text-[11px] font-bold ${emp.status === 'Active' || !emp.status ? 'text-emerald-700' : 'text-amber-700'}`}>
                              {emp.status || (emp.active ? 'Active' : 'Inactive')}
                            </div>
                          </td>
                          <td className="p-2.5 space-y-1">
                            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums flex items-center gap-1.5">
                              <span>{empDocsCount} Docs · {empAssetsCount} Assets</span>
                              {isCloudConnected && (
                                <span
                                  className={`text-[10px] font-bold ${
                                    isSyncedToCloud ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {isSyncedToCloud ? '· Cloud OK' : '· Unsynced'}
                                </span>
                              )}
                            </div>
                            {linkedUser ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold font-mono">
                                @{linkedUser.username} ({linkedUser.roleCategory || linkedUser.role})
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onCreateLoginForEmployee(emp)}
                                className="px-2 py-0.5 rounded bg-[#0f2145] text-white font-bold text-[10.5px] cursor-pointer"
                              >
                                + Provision Login
                              </button>
                            )}
                          </td>
                          {canSalary && <td className="p-2.5 text-right font-mono font-bold tabular-nums">{money(gross)}</td>}
                          <td className="p-2.5 text-right whitespace-nowrap space-x-1">
                            <button type="button" onClick={() => { setSelectedEmpId(emp.id); onChangeSub('emp_profile'); }} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-[#fff1f2] font-semibold cursor-pointer">Profile</button>
                            <button type="button" onClick={() => { setSelectedEmpId(emp.id); onChangeSub('emp_id_card'); }} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-[#fff1f2] font-semibold cursor-pointer">ID Card</button>
                            <button type="button" onClick={() => { setSelectedEmpId(emp.id); setVaultScope('SELECTED'); onChangeSub('emp_docs'); }} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-[#fff1f2] font-semibold cursor-pointer">Docs</button>
                            {canEdit && (
                              <button type="button" onClick={() => setEmpDraft(emp)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 font-semibold cursor-pointer">Edit</button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirmAction({
                                    title: 'Delete Employee?',
                                    message: `Remove ${emp.fullName} (${emp.empCode}) from centralized Employee Master?`,
                                    confirmLabel: 'Remove',
                                  });
                                  if (ok) {
                                    onDeleteEmployee(emp.id);
                                    if (isCloudConnected) {
                                      void deleteEmployeeFromCloud(activeClient, emp.id || emp.empCode).catch(() => {});
                                    }
                                  }
                                }}
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* A.2 PROFILE & PHOTOGRAPH */}
      {activeSub === 'emp_profile' && (
        <SuiteSectionCard
          title="Employee Profile & Photograph Management"
          subtitle="Select an employee to view dossier, emergency contacts, KYC, bank details & upload/update photograph"
          rightSlot={
            <select value={selectedEmp?.id || ''} onChange={(e) => setSelectedEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
          }
        >
          {!selectedEmp ? (
            <div className="p-6 text-center text-xs text-slate-400">Select or add an employee in Employee Master first.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-xs">
              <div className="md:col-span-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex flex-col items-center text-center gap-3">
                {selectedEmp.photoDataUrl ? (
                  <img src={selectedEmp.photoDataUrl} alt={selectedEmp.fullName} referrerPolicy="no-referrer" className="w-32 h-32 rounded-xl object-cover border-2 border-[#881337]" />
                ) : (
                  <div className="w-32 h-32 rounded-xl bg-[#0f2145] text-white flex items-center justify-center text-3xl font-black">
                    {selectedEmp.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">{selectedEmp.fullName}</div>
                  <div className="text-[#881337] font-bold">{selectedEmp.designation}</div>
                  <div className="text-slate-500 font-mono">{selectedEmp.empCode} · {selectedEmp.department}</div>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      {selectedEmp.photoDataUrl ? 'Replace Photo' : 'Upload Photograph'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          handlePhotoUpload(f, (url) => {
                            onSaveEmployee({ ...selectedEmp, photoDataUrl: url });
                            onUpdateState((prev) => ({
                              ...prev,
                              appUsers: (prev.appUsers || []).map((u) =>
                                u.employeeId === selectedEmp.id ? { ...u, photoDataUrl: url } : u
                              ),
                            }));
                            notify('Employee photograph updated across profile, ID card & login.', 'success');
                          });
                        }}
                      />
                    </label>
                    {selectedEmp.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          onSaveEmployee({ ...selectedEmp, photoDataUrl: undefined });
                          notify('Removed employee photograph.', 'info');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer"
                      >
                        Clear Photo
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Identity & Statutory</div>
                  <dl className="mt-2 space-y-1">
                    <div className="flex justify-between"><dt className="text-slate-500">Central ID:</dt><dd className="font-mono text-[11px]">{selectedEmp.id}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">PAN:</dt><dd className="font-mono font-bold">{selectedEmp.pan}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">UAN (EPF):</dt><dd className="font-mono">{selectedEmp.uanNo || 'Not Provided'}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">ESIC No:</dt><dd className="font-mono">{selectedEmp.esicNo || 'N/A'}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">Tax Regime:</dt><dd className="font-bold">{selectedEmp.taxRegime}</dd></div>
                  </dl>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Personal & Emergency</div>
                  <dl className="mt-2 space-y-1">
                    <div className="flex justify-between"><dt className="text-slate-500">DOB:</dt><dd className="font-mono">{selectedEmp.dob || '—'}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">Blood Group:</dt><dd className="font-bold">{selectedEmp.bloodGroup || '—'}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">Phone:</dt><dd className="font-mono">{selectedEmp.phone || '—'}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">Email:</dt><dd>{selectedEmp.email || '—'}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-500">Emergency:</dt><dd>{selectedEmp.emergencyContact || 'Firm HR Desk'}</dd></div>
                  </dl>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Bank & Disbursement Account</div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmpDraft(selectedEmp);
                          onChangeSub('emp_master');
                        }}
                        className="text-[11px] font-bold text-[#881337] hover:underline cursor-pointer"
                      >
                        Edit Full Profile &amp; Bank KYC →
                      </button>
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 font-mono">
                    <div><span className="text-slate-500 block font-sans">Bank</span>{selectedEmp.bankName || '—'}</div>
                    <div><span className="text-slate-500 block font-sans">Account No</span>{selectedEmp.bankAccountNo || '—'}</div>
                    <div><span className="text-slate-500 block font-sans">IFSC</span>{selectedEmp.ifscCode || '—'}</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </SuiteSectionCard>
      )}

      {/* A.3 DIGITAL EMPLOYEE ID CARD WITH QR CODE */}
      {activeSub === 'emp_id_card' && (
        <SuiteSectionCard
          title="Digital Employee ID Card Generator (With QR Verification)"
          subtitle="Printable corporate identity badge & verifiable QR token auto-populated from central Employee Master"
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              <select value={selectedEmp?.id || ''} onChange={(e) => setSelectedEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 font-bold">
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
                ))}
              </select>
              {selectedEmp && canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const nextToken = `TMPRO-${selectedEmp.empCode}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
                    onSaveEmployee({ ...selectedEmp, qrToken: nextToken });
                    notify(`Issued fresh QR verification token ${nextToken}.`, 'success');
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#fff1f2]"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#0f2145]" />
                  Rotate QR Token
                </button>
              )}
              <button type="button" onClick={handleDownloadQrSvg} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#fff1f2]">
                <Download className="w-3.5 h-3.5 text-[#881337]" />
                Download QR SVG
              </button>
              <button type="button" onClick={handlePrintIdCard} className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Printer className="w-3.5 h-3.5" />
                Print ID Card
              </button>
            </div>
          }
        >
          {!selectedEmp ? (
            <div className="p-6 text-center text-xs text-slate-400">Add an employee first to render their Digital ID Card.</div>
          ) : (
            <div className="flex flex-col md:flex-row items-center justify-center gap-6 py-4">
              {/* Front Side */}
              <div className="w-[320px] rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-md">
                <div className="bg-[#881337] text-white p-3 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-amber-200 font-bold">Employee Identity Card</div>
                    <div className="text-sm font-black truncate max-w-[210px]">{state.firm?.name || 'TAXMASTER PRO PRACTICE'}</div>
                  </div>
                  <ShieldCheck className="w-6 h-6 text-[#d4af37]" />
                </div>
                <div className="h-1 bg-[#d4af37]" />
                <div className="p-4 flex flex-col items-center text-center gap-2.5">
                  {selectedEmp.photoDataUrl ? (
                    <img src={selectedEmp.photoDataUrl} alt={selectedEmp.fullName} referrerPolicy="no-referrer" className="w-24 h-24 rounded-xl object-cover border-2 border-[#0f2145]" />
                  ) : (
                    <div className="w-24 h-24 rounded-xl bg-[#0f2145] text-white flex items-center justify-center text-2xl font-black">
                      {selectedEmp.fullName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="text-base font-black text-slate-900 dark:text-slate-100">{selectedEmp.fullName}</div>
                    <div className="text-xs font-bold text-[#881337]">{selectedEmp.designation}</div>
                    <div className="text-[11px] text-slate-500">{selectedEmp.department}</div>
                  </div>
                  <div className="w-full grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-200 dark:border-slate-800 text-left">
                    <div><span className="text-slate-400 block">Emp ID</span><strong className="font-mono">{selectedEmp.empCode}</strong></div>
                    <div><span className="text-slate-400 block">DOJ</span><strong className="font-mono">{selectedEmp.doj}</strong></div>
                    <div><span className="text-slate-400 block">Blood Group</span><strong>{selectedEmp.bloodGroup || 'O+'}</strong></div>
                    <div><span className="text-slate-400 block">Status</span><strong className="text-emerald-700">{selectedEmp.status || 'Active'}</strong></div>
                  </div>
                </div>
                <div className="bg-[#0f2145] text-white text-[10px] px-4 py-2 flex items-center justify-between">
                  <span>{state.firm?.frn ? `ICAI FRN: ${state.firm.frn}` : 'Authorized Firm Personnel'}</span>
                  <span className="font-mono">{selectedEmp.branchName || 'HO'}</span>
                </div>
              </div>

              {/* Back Side with Deterministic QR */}
              <div className="w-[320px] rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-md">
                <div className="bg-[#0f2145] text-white p-3 text-center">
                  <div className="text-xs font-bold tracking-wider">VERIFICATION &amp; EMERGENCY DETAILS</div>
                </div>
                <div className="p-4 flex flex-col items-center gap-3 text-xs">
                  <div className="p-2 bg-white rounded-lg border border-slate-200">
                    <svg width="112" height="112" viewBox="0 0 21 21" shapeRendering="crispEdges" aria-label={`QR Code for ${selectedEmp.empCode}`}>
                      <rect width="21" height="21" fill="#ffffff" />
                      {qrMatrix.map((row, r) =>
                        row.map((cell, c) =>
                          cell ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0f2145" /> : null
                        )
                      )}
                    </svg>
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    Token: {selectedEmp.qrToken || `TMPRO-${selectedEmp.empCode}`}
                  </div>
                  <div className="w-full text-[11px] space-y-1 border-t border-slate-200 dark:border-slate-800 pt-2">
                    <div><strong>Phone:</strong> {selectedEmp.phone || '—'}</div>
                    <div><strong>Emergency:</strong> {selectedEmp.emergencyContact || 'Firm HR Desk'}</div>
                    <div><strong>Office:</strong> {state.firm?.address || 'Practice Head Office'}</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </SuiteSectionCard>
      )}

      {/* A.4 EMPLOYEE DOCUMENTS VAULT */}
      {activeSub === 'emp_docs' && (
        <SuiteSectionCard
          title="Employee Document Vault"
          subtitle="Appointment letters, PAN, Aadhaar KYC, Qualification certificates & Relieving records linked to central Employee ID"
          rightSlot={
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setVaultScope('ALL')}
                className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                  vaultScope === 'ALL'
                    ? 'bg-[#881337] text-white border-[#881337]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                All Staff ({docs.length})
              </button>
              <button
                type="button"
                onClick={() => setVaultScope('SELECTED')}
                className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                  vaultScope === 'SELECTED'
                    ? 'bg-[#881337] text-white border-[#881337]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {selectedEmp ? `${selectedEmp.empCode} Only` : 'Selected Only'}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 mb-4 text-xs">
            <select value={selectedEmp?.id || ''} onChange={(e) => setSelectedEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <select value={docDraft.docCategory} onChange={(e) => setDocDraft({ ...docDraft, docCategory: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900">
              {['Appointment Letter', 'PAN Card', 'Aadhaar Card', 'Qualification', 'Experience', 'Offer Letter', 'Relieving Letter', 'KYC / Bank', 'Other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input value={docDraft.title || ''} onChange={(e) => setDocDraft({ ...docDraft, title: e.target.value })} placeholder="Document label / reference..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <label className="min-h-[38px] px-3 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Attach &amp; Save Doc
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f || !selectedEmp) return;
                  const bytesPromise = f
                    .arrayBuffer()
                    .then((buf) => new Uint8Array(buf))
                    .catch(() => undefined);
                  const reader = new FileReader();
                  reader.onerror = () => {
                    notify(`Unable to read document "${f.name}".`, 'error');
                  };
                  reader.onload = async () => {
                    const rawBytes = await bytesPromise;
                    const item: PayrollEmployeeDocument = {
                      id: uid(),
                      employeeId: selectedEmp.id,
                      empCode: selectedEmp.empCode,
                      employeeName: selectedEmp.fullName,
                      docCategory: docDraft.docCategory || 'Other',
                      title: docDraft.title?.trim() || f.name,
                      fileName: f.name,
                      dataUrl: typeof reader.result === 'string' && f.size < 1024 * 1024 ? reader.result : undefined,
                      verified: false,
                      uploadedAt: new Date().toISOString(),
                    };
                    const empClientHint =
                      selectedEmp.code && selectedEmp.code !== 'GENERAL'
                        ? selectedEmp.code
                        : activeClient && activeClient !== 'GENERAL' && activeClient !== 'ALL'
                        ? activeClient
                        : undefined;
                    onUpdateState((prev) => {
                      const withDoc: AppState = {
                        ...prev,
                        payrollEmployeeDocs: [item, ...(prev.payrollEmployeeDocs || [])],
                      };
                      return registerRecognizedUploadIntoState(withDoc, {
                        fileName: f.name,
                        mimeType: f.type || 'application/octet-stream',
                        bytes: rawBytes,
                        fileSizeBytes: f.size,
                        localPreviewDataUrl: item.dataUrl,
                        originSuiteId: 'payroll',
                        sourceUploader: 'Payroll Employee Document Vault',
                        clientCodeHint: empClientHint,
                        fyHint: prev.ui?.fy,
                        actorName: currentUser?.name,
                        actorUserId: currentUser?.id,
                        title: item.title,
                        remarks: `${item.docCategory} for ${selectedEmp.fullName} (${selectedEmp.empCode})`,
                        hints: {
                          pan: selectedEmp.pan || undefined,
                        },
                      }).nextState;
                    });
                    setDocDraft({ ...docDraft, title: '' });
                    notify(`Uploaded ${item.docCategory} for ${selectedEmp.fullName}.`, 'success');
                  };
                  reader.readAsDataURL(f);
                }}
              />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee (ID)</th>
                  <th className="p-2">Category</th>
                  <th className="p-2">Document</th>
                  <th className="p-2">Verification</th>
                  <th className="p-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibleVaultDocs.length === 0 ? (
                  <tr><td colSpan={5} className="p-4 text-center text-slate-400">No employee documents archived for this filter yet.</td></tr>
                ) : (
                  visibleVaultDocs.map((d) => {
                    const isDocCloudSynced = isCloudConnected && cloudDocIdSet.has(deriveSafeCloudId(d.id, 'doc'));
                    return (
                    <tr key={d.id}>
                      <td className="p-2">
                        <div className="font-bold">{d.empCode} – {d.employeeName}</div>
                        <div className="text-[10px] font-mono text-slate-400">{d.employeeId}</div>
                      </td>
                      <td className="p-2">{d.docCategory}</td>
                      <td className="p-2">{d.title} <span className="text-slate-400 font-mono">({d.fileName})</span></td>
                      <td className="p-2 space-y-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              payrollEmployeeDocs: (prev.payrollEmployeeDocs || []).map((x) =>
                                x.id === d.id ? { ...x, verified: !x.verified, verifiedBy: currentUser?.name || 'Admin' } : x
                              ),
                            }))
                          }
                          className={`font-bold cursor-pointer block ${d.verified ? 'text-emerald-700' : 'text-amber-700'}`}
                        >
                          {d.verified ? `Verified (${d.verifiedBy || 'Admin'})` : 'Mark Verified'}
                        </button>
                        {isCloudConnected && (
                          <span className={`text-[10px] font-bold ${isDocCloudSynced ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                            {isDocCloudSynced ? 'Cloud Synced' : 'Pending Sync'}
                          </span>
                        )}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap space-x-2">
                        {d.dataUrl && (
                          <a
                            href={d.dataUrl}
                            download={d.fileName}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 font-semibold text-slate-700 dark:text-slate-200"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </a>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateState((prev) => ({
                                ...prev,
                                payrollEmployeeDocs: (prev.payrollEmployeeDocs || []).filter((x) => x.id !== d.id),
                              }));
                              if (isCloudConnected) {
                                void deleteVaultDocFromCloud(activeClient, d.id).catch(() => {});
                              }
                            }}
                            className="text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* A.5 DEPARTMENT MASTER */}
      {activeSub === 'emp_departments' && (
        <SuiteSectionCard title="Department Master" subtitle="Manage firm practice verticals & cost centres">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-4 text-xs">
            <input value={deptDraft.deptCode || ''} onChange={(e) => setDeptDraft({ ...deptDraft, deptCode: e.target.value.toUpperCase() })} placeholder="Dept Code (e.g. ROC)" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input value={deptDraft.name || ''} onChange={(e) => setDeptDraft({ ...deptDraft, name: e.target.value })} placeholder="Department Name..." className="sm:col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <button
              type="button"
              onClick={() => {
                if (!deptDraft.name?.trim()) return;
                const d: PayrollDepartment = {
                  id: uid(),
                  code: activeClient || 'GENERAL',
                  deptCode: deptDraft.deptCode || 'DEP',
                  name: deptDraft.name.trim(),
                  costCentre: deptDraft.costCentre || `CC-${deptDraft.deptCode || 'GEN'}`,
                  active: true,
                };
                onUpdateState((prev) => ({ ...prev, payrollDepartments: [...(prev.payrollDepartments || []), d] }));
                setDeptDraft({ deptCode: '', name: '', costCentre: '' });
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              + Add Department
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {departments.map((d) => {
              const count = employees.filter((e) => e.department === d.name).length;
              return (
                <div key={d.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-100">{d.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{d.deptCode} · {d.costCentre} · {count} staff</div>
                  </div>
                  {canDelete && (
                    <button type="button" onClick={() => onUpdateState((prev) => ({ ...prev, payrollDepartments: (prev.payrollDepartments || []).filter((x) => x.id !== d.id) }))} className="text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              );
            })}
          </div>
        </SuiteSectionCard>
      )}

      {/* A.6 DESIGNATION MASTER */}
      {activeSub === 'emp_designations' && (
        <SuiteSectionCard title="Designation Master" subtitle="Designations mapped to role categories & salary bands">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 mb-4 text-xs">
            <input value={desigDraft.title || ''} onChange={(e) => setDesigDraft({ ...desigDraft, title: e.target.value })} placeholder="Designation Title..." className="sm:col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <input value={desigDraft.grade || ''} onChange={(e) => setDesigDraft({ ...desigDraft, grade: e.target.value })} placeholder="Grade (e.g. L2)" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <select value={desigDraft.roleCategory} onChange={(e) => setDesigDraft({ ...desigDraft, roleCategory: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold">
              <option value="Admin">Admin</option>
              <option value="Manager">Manager</option>
              <option value="Team Leader">Team Leader</option>
              <option value="Articles">Articles</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!desigDraft.title?.trim()) return;
                const d: PayrollDesignation = {
                  id: uid(),
                  code: activeClient || 'GENERAL',
                  title: desigDraft.title.trim(),
                  grade: desigDraft.grade || 'L3',
                  roleCategory: desigDraft.roleCategory || 'Team Leader',
                  defaultBasePay: Number(desigDraft.defaultBasePay) || 25000,
                  active: true,
                };
                onUpdateState((prev) => ({ ...prev, payrollDesignations: [...(prev.payrollDesignations || []), d] }));
                setDesigDraft({ title: '', grade: 'L3', roleCategory: 'Team Leader', defaultBasePay: 30000 });
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              + Add Designation
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Title</th>
                  <th className="p-2">Grade</th>
                  <th className="p-2">Mapped Role Category</th>
                  <th className="p-2 text-right">Headcount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {designations.map((d) => (
                  <tr key={d.id}>
                    <td className="p-2 font-bold">{d.title}</td>
                    <td className="p-2 font-mono">{d.grade}</td>
                    <td className="p-2 text-[#881337] font-semibold">{d.roleCategory}</td>
                    <td className="p-2 text-right font-mono">{employees.filter((e) => e.designation === d.title).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* A.7 REPORTING HIERARCHY */}
      {activeSub === 'emp_hierarchy' && (
        <SuiteSectionCard title="Reporting Hierarchy & Org Tree" subtitle="Partner → Manager → Team Leader → Articles reporting structure">
          {employees.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">Add employees and assign Reporting Managers to visualize hierarchy.</div>
          ) : (
            <div className="space-y-3 text-xs">
              {employees
                .filter((e) => !e.reportingManagerId)
                .map((lead) => {
                  const directReports = employees.filter((r) => r.reportingManagerId === lead.id);
                  return (
                    <div key={lead.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                      <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                        <GitBranch className="w-4 h-4 text-[#881337]" />
                        <span>{lead.fullName}</span>
                        <span className="font-mono text-slate-500">({lead.empCode} · {lead.designation})</span>
                      </div>
                      {directReports.length > 0 && (
                        <div className="mt-2 pl-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {directReports.map((sub) => (
                            <div key={sub.id} className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                              <div className="font-bold">{sub.fullName}</div>
                              <div className="text-[11px] text-slate-500">{sub.empCode} · {sub.designation} · {sub.department}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </SuiteSectionCard>
      )}

      {/* A.8 EMPLOYEE JOINING & ONBOARDING */}
      {activeSub === 'emp_onboarding' && (
        <SuiteSectionCard title="Employee Joining & Onboarding Checklists" subtitle="Track documents, bank KYC, login provisioning, QR ID card & asset assignment">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2">DOJ</th>
                  <th className="p-2">Docs</th>
                  <th className="p-2">Bank</th>
                  <th className="p-2">Login</th>
                  <th className="p-2">ID Card</th>
                  <th className="p-2">Asset</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {onboardings.length === 0 ? (
                  <tr><td colSpan={8} className="p-4 text-center text-slate-400">New joiners added to Employee Master appear here automatically.</td></tr>
                ) : (
                  onboardings.map((ob) => {
                    const toggleField = (field: 'docsCollected' | 'bankVerified' | 'loginProvisioned' | 'idCardIssued' | 'assetAssigned') => {
                      onUpdateState((prev) => ({
                        ...prev,
                        payrollOnboardingList: (prev.payrollOnboardingList || []).map((x) => {
                          if (x.id !== ob.id) return x;
                          const next = { ...x, [field]: !x[field] };
                          const done = next.docsCollected && next.bankVerified && next.loginProvisioned && next.idCardIssued && next.assetAssigned;
                          return { ...next, status: done ? 'Completed' : 'In Progress' };
                        }),
                      }));
                    };
                    return (
                      <tr key={ob.id}>
                        <td className="p-2 font-bold">{ob.empCode} – {ob.employeeName}</td>
                        <td className="p-2 font-mono">{ob.joiningDate}</td>
                        {(['docsCollected', 'bankVerified', 'loginProvisioned', 'idCardIssued', 'assetAssigned'] as const).map((f) => (
                          <td key={f} className="p-2">
                            <input type="checkbox" checked={ob[f]} onChange={() => toggleField(f)} className="cursor-pointer" />
                          </td>
                        ))}
                        <td className="p-2 font-bold text-emerald-700">{ob.status}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* A.9 EMPLOYEE RESIGNATION & EXIT */}
      {activeSub === 'emp_exit' && (
        <SuiteSectionCard title="Employee Resignation & Exit Clearance" subtitle="Notice period tracking, asset handover, login deactivation & relieving workflow">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-4 text-xs">
            <select value={selectedEmp?.id || ''} onChange={(e) => setSelectedEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <input type="date" value={exitDraft.resignationDate || ''} onChange={(e) => setExitDraft({ ...exitDraft, resignationDate: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input value={exitDraft.reason || ''} onChange={(e) => setExitDraft({ ...exitDraft, reason: e.target.value })} placeholder="Resignation / Exit reason..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <button
              type="button"
              onClick={() => {
                if (!selectedEmp) return;
                const notice = Number(exitDraft.noticePeriodDays) || 30;
                const base = new Date(exitDraft.resignationDate || new Date().toISOString().slice(0, 10));
                base.setDate(base.getDate() + notice);
                const lwd = base.toISOString().slice(0, 10);
                const rec: PayrollResignationRecord = {
                  id: uid(),
                  employeeId: selectedEmp.id,
                  empCode: selectedEmp.empCode,
                  employeeName: selectedEmp.fullName,
                  department: selectedEmp.department,
                  resignationDate: exitDraft.resignationDate || new Date().toISOString().slice(0, 10),
                  noticePeriodDays: notice,
                  proposedLwd: lwd,
                  approvedLwd: lwd,
                  reason: exitDraft.reason || 'Personal / Career Progression',
                  assetHandoverDone: false,
                  loginRevoked: false,
                  relievingLetterIssued: false,
                  fnfSettled: false,
                  status: 'Notice Period',
                };
                onUpdateState((prev) => ({
                  ...prev,
                  payrollResignations: [rec, ...(prev.payrollResignations || [])],
                  payrollEmployees: (prev.payrollEmployees || []).map((e) =>
                    e.id === selectedEmp.id ? { ...e, status: 'Notice Period', resignationDate: rec.resignationDate, lastWorkingDate: lwd } : e
                  ),
                }));
                notify(`Logged exit/notice workflow for ${selectedEmp.fullName} (LWD: ${lwd}).`, 'success');
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              + Initiate Exit
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2">Resigned / LWD</th>
                  <th className="p-2">Asset Handover</th>
                  <th className="p-2">Login Revoked</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {resignations.length === 0 ? (
                  <tr><td colSpan={5} className="p-4 text-center text-slate-400">No resignation or exit requests logged.</td></tr>
                ) : (
                  resignations.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2 font-bold">{r.empCode} – {r.employeeName}</td>
                      <td className="p-2 font-mono">{r.resignationDate} → {r.approvedLwd}</td>
                      <td className="p-2">
                        <input
                          type="checkbox"
                          checked={r.assetHandoverDone}
                          onChange={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              payrollResignations: (prev.payrollResignations || []).map((x) =>
                                x.id === r.id ? { ...x, assetHandoverDone: !x.assetHandoverDone } : x
                              ),
                            }))
                          }
                        />
                      </td>
                      <td className="p-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              payrollResignations: (prev.payrollResignations || []).map((x) =>
                                x.id === r.id ? { ...x, loginRevoked: true, status: 'Relieved' } : x
                              ),
                              appUsers: (prev.appUsers || []).map((u) =>
                                u.employeeId === r.employeeId ? { ...u, canLogin: false, active: false } : u
                              ),
                            }))
                          }
                          className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${r.loginRevoked ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}
                        >
                          {r.loginRevoked ? 'Login Revoked' : 'Revoke Login & Mark Relieved'}
                        </button>
                      </td>
                      <td className="p-2 font-bold">{r.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* A.10 EMPLOYEE ASSET REGISTER */}
      {activeSub === 'emp_assets' && (
        <SuiteSectionCard title="Employee Asset Register" subtitle="Track laptops, desktops, monitors, scanners & DSC tokens issued to staff">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 mb-4 text-xs">
            <input value={assetDraft.assetTag || ''} onChange={(e) => setAssetDraft({ ...assetDraft, assetTag: e.target.value })} placeholder="Asset Tag (AST-001)" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <select value={assetDraft.assetType} onChange={(e) => setAssetDraft({ ...assetDraft, assetType: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900">
              {['Laptop', 'Desktop', 'Monitor', 'Scanner', 'Mobile', 'Access Card', 'DSC Token', 'Other'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input value={assetDraft.brandModel || ''} onChange={(e) => setAssetDraft({ ...assetDraft, brandModel: e.target.value })} placeholder="Brand / Model / Serial..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <select value={selectedEmp?.id || ''} onChange={(e) => setSelectedEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (!assetDraft.brandModel?.trim()) return;
                const a: PayrollAssetItem = {
                  id: uid(),
                  assetTag: assetDraft.assetTag || `AST-${assets.length + 1}`,
                  assetType: assetDraft.assetType || 'Laptop',
                  brandModel: assetDraft.brandModel.trim(),
                  serialNo: assetDraft.serialNo || 'N/A',
                  assignedEmployeeId: selectedEmp?.id,
                  assignedEmployeeName: selectedEmp?.fullName,
                  assignedDate: new Date().toISOString().slice(0, 10),
                  condition: assetDraft.condition || 'Good',
                  status: selectedEmp ? 'Assigned' : 'In Stock',
                };
                onUpdateState((prev) => ({ ...prev, payrollAssets: [a, ...(prev.payrollAssets || [])] }));
                setAssetDraft({ assetTag: `AST-${String(assets.length + 2).padStart(3, '0')}`, assetType: 'Laptop', brandModel: '', serialNo: '', condition: 'Good' });
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              + Assign Asset
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Tag</th>
                  <th className="p-2">Type & Model</th>
                  <th className="p-2">Assigned To</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Status</th>
                  <th className="p-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {assets.length === 0 ? (
                  <tr><td colSpan={6} className="p-4 text-center text-slate-400">No firm assets recorded yet.</td></tr>
                ) : (
                  assets.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2 font-mono font-bold">{a.assetTag}</td>
                      <td className="p-2">{a.assetType} · {a.brandModel}</td>
                      <td className="p-2 font-semibold">{a.assignedEmployeeName || 'In Stock'}</td>
                      <td className="p-2 font-mono">{a.assignedDate}</td>
                      <td className="p-2 font-bold text-[#881337]">{a.status}</td>
                      <td className="p-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              payrollAssets: (prev.payrollAssets || []).map((x) =>
                                x.id === a.id ? { ...x, status: 'Returned', returnDate: new Date().toISOString().slice(0, 10) } : x
                              ),
                            }))
                          }
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                        >
                          Mark Returned
                        </button>
                      </td>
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
