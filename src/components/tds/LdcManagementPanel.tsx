import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  History,
  Link2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  LdcCertificateRecord,
  LdcVerificationStatus,
  QuarterKey,
} from '../../types';
import {
  diff,
  fmtD,
  getAllSectionsForRegime,
  getDualActSectionCodes,
  money,
  okPan,
  todayISO,
  uid,
} from '../../utils/tds';
import { hasSuiteFeaturePermission } from '../../utils/accessGovernanceEngine';
import { getServerVaultDownloadUrl, uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ReferenceLine,
} from 'recharts';
import {
  LDC_REPORT_META,
  LdcReportType,
  LdcSourceCandidate,
  LdcUtilisationChartPoint,
  UnlinkedLdcFvuRow,
  archiveLdcCertificateToRepo,
  buildLdcUtilisationChartData,
  exportLdcReportExcel,
  exportLdcReportPdf,
  extractExplicitLdcCandidatesFromFvu,
  extractUnlinkedLdcRowsFromFvu,
  linkLdcToFvuRow,
  recalculateLdcUtilisation,
  validateLdcApplication,
} from '../../utils/ldcEngine';
import { useUiFeedback } from '../UiFeedback';

interface Props {
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  onJumpToFvu?: () => void;
}

const REPORT_TYPES: LdcReportType[] = [
  'ldc_register',
  'deductee_ldc',
  'cert_utilisation',
  'expiry_alerts',
  'lower_nil_summary',
];

export const LdcManagementPanel: React.FC<Props> = ({
  state,
  currentUser,
  onMutateState,
  onJumpToFvu,
}) => {
  const feedback = useUiFeedback();
  const canManageLdc = hasSuiteFeaturePermission(currentUser, 'tds', 'manageLdcCertificates');
  const canExportReports = hasSuiteFeaturePermission(currentUser, 'tds', 'exportPaymentReports');
  const actorName = currentUser?.name || currentUser?.username || 'Operator';

  const [subTab, setSubTab] = useState<'register' | 'unlinked' | 'candidates' | 'validator' | 'reports'>('register');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | LdcVerificationStatus | 'EXPIRING_SOON'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedCertId, setSelectedCertId] = useState<string>('');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [linkTargetRow, setLinkTargetRow] = useState<UnlinkedLdcFvuRow | null>(null);
  const [linkCertId, setLinkCertId] = useState('');

  // Form state
  const [fCode, setFCode] = useState(state.ui.client || state.deductors[0]?.code || 'GENERAL');
  const [fFy, setFFy] = useState(state.ui.fy || '2026-27');
  const [fQuarter, setFQuarter] = useState<QuarterKey | 'ALL'>('ALL');
  const [fDeducteeName, setFDeducteeName] = useState('');
  const [fDeducteePan, setFDeducteePan] = useState('');
  const [fCertNo, setFCertNo] = useState('');
  const [fCertType, setFCertType] = useState<LdcCertificateRecord['certificateType']>('Sec 197 (Lower)');
  const [fAuthority, setFAuthority] = useState('ITO (TDS) / CPC-TDS TRACES');
  const [fSection, setFSection] = useState('194C');
  const [fIssueDate, setFIssueDate] = useState(todayISO());
  const [fValidFrom, setFValidFrom] = useState(`${(state.ui.fy || '2026-27').slice(0, 4)}-04-01`);
  const [fValidTo, setFValidTo] = useState(`${Number((state.ui.fy || '2026-27').slice(0, 4)) + 1}-03-31`);
  const [fRate, setFRate] = useState('0.5');
  const [fHasLimit, setFHasLimit] = useState(true);
  const [fLimit, setFLimit] = useState('2500000');
  const [fStatus, setFStatus] = useState<LdcVerificationStatus>('Verified');
  const [fRemarks, setFRemarks] = useState('');
  const [fFileName, setFFileName] = useState('');
  const [fVaultFileId, setFVaultFileId] = useState('');

  // Validation simulator state
  const [simCertId, setSimCertId] = useState('');
  const [simPan, setSimPan] = useState('');
  const [simDate, setSimDate] = useState(todayISO());
  const [simSection, setSimSection] = useState('194C');
  const [simAmount, setSimAmount] = useState('100000');
  const [simRate, setSimRate] = useState('0.5');

  const sectionOptions = useMemo(() => getAllSectionsForRegime(false), []);

  const certs = useMemo(() => {
    return recalculateLdcUtilisation(state.ldcCertificates || [], state);
  }, [state.ldcCertificates, state.fvuRecords, state.records]);

  const unlinkedRows = useMemo(
    () => extractUnlinkedLdcRowsFromFvu(state.fvuRecords || []),
    [state.fvuRecords]
  );

  const explicitCandidates = useMemo(() => {
    const all: LdcSourceCandidate[] = [];
    for (const batch of state.fvuRecords || []) {
      all.push(...extractExplicitLdcCandidatesFromFvu(batch, certs));
    }
    return all;
  }, [state.fvuRecords, certs]);

  const today = todayISO();

  const kpis = useMemo(() => {
    let active = 0;
    let expiringSoon = 0;
    let expiredOrExhausted = 0;
    let pending = 0;
    let totalUtilised = 0;
    for (const c of certs) {
      totalUtilised += Number(c.amountUtilised || 0);
      const days = c.validTo ? diff(c.validTo, today) : null;
      if (c.verificationStatus === 'Verified') active += 1;
      if (days !== null && days >= 0 && days <= 30) expiringSoon += 1;
      if (c.verificationStatus === 'Expired' || c.verificationStatus === 'Exhausted') {
        expiredOrExhausted += 1;
      }
      if (c.verificationStatus === 'Pending Verification' || c.verificationStatus === 'Mismatch / Flagged') {
        pending += 1;
      }
    }
    return {
      total: certs.length,
      active,
      expiringSoon,
      expiredOrExhausted,
      pending,
      unlinkedSourceRows: unlinkedRows.length,
      totalUtilised,
    };
  }, [certs, unlinkedRows.length, today]);

  const filteredCerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return certs.filter((c) => {
      if (state.ui.client && c.code !== state.ui.client && c.code !== 'GENERAL') return false;
      if (statusFilter === 'EXPIRING_SOON') {
        const d = c.validTo ? diff(c.validTo, today) : null;
        if (d === null || d < 0 || d > 30) return false;
      } else if (statusFilter !== 'ALL' && c.verificationStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.deducteeName.toLowerCase().includes(q) ||
        c.deducteePan.toLowerCase().includes(q) ||
        c.certificateNo.toLowerCase().includes(q) ||
        c.applicableSection.toLowerCase().includes(q) ||
        (c.applicableSection2025 || '').toLowerCase().includes(q) ||
        c.deductorTan.toLowerCase().includes(q)
      );
    });
  }, [certs, state.ui.client, statusFilter, search, today]);

  const pagedCerts = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredCerts.slice(start, start + pageSize);
  }, [filteredCerts, page, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredCerts.length / pageSize));
  const selectedCert = useMemo(
    () => certs.find((c) => c.id === selectedCertId) || null,
    [certs, selectedCertId]
  );

  const chartPoints = useMemo(
    () => buildLdcUtilisationChartData(filteredCerts),
    [filteredCerts]
  );
  const cappedChartPoints = useMemo(
    () => chartPoints.filter((p) => p.hasLimit && p.amountLimit > 0),
    [chartPoints]
  );
  const unlimitedCertCount = chartPoints.length - cappedChartPoints.length;

  const openAddModal = (prefill?: Partial<LdcSourceCandidate>) => {
    if (!canManageLdc) {
      feedback.notify('Access Denied', 'error', 'Your role does not have manageLdcCertificates permission.');
      return;
    }
    const defaultClient =
      prefill?.clientCode || state.ui.client || state.deductors[0]?.code || 'GENERAL';
    setEditingId(null);
    setFCode(defaultClient);
    setFFy(prefill?.fy || state.ui.fy || '2026-27');
    setFQuarter(prefill?.quarter || 'ALL');
    setFDeducteeName(prefill?.deducteeName || '');
    setFDeducteePan(prefill?.deducteePan || '');
    setFCertNo(prefill?.certificateNo || '');
    setFCertType('Sec 197 (Lower)');
    setFAuthority('ITO (TDS) / CPC-TDS TRACES');
    setFSection(prefill?.section || '194C');
    setFIssueDate(todayISO());
    const fyStart = (prefill?.fy || state.ui.fy || '2026-27').slice(0, 4);
    setFValidFrom(`${fyStart}-04-01`);
    setFValidTo(`${Number(fyStart) + 1}-03-31`);
    setFRate(
      prefill && typeof prefill.impliedRatePct === 'number'
        ? String(prefill.impliedRatePct)
        : '0.5'
    );
    setFHasLimit(true);
    setFLimit('2500000');
    setFStatus(prefill?.certificateNo ? 'Verified' : 'Pending Verification');
    setFRemarks(
      prefill?.fvuFileName
        ? `Extracted from ${prefill.fvuFileName} (${prefill.transactionCount || 1} source rows)`
        : ''
    );
    setFFileName('');
    setFVaultFileId('');
    setShowModal(true);
  };

  const openEditModal = (cert: LdcCertificateRecord) => {
    if (!canManageLdc) {
      feedback.notify('Access Denied', 'error', 'Your role does not have manageLdcCertificates permission.');
      return;
    }
    setEditingId(cert.id);
    setFCode(cert.code);
    setFFy(cert.fy);
    setFQuarter(cert.quarter || 'ALL');
    setFDeducteeName(cert.deducteeName);
    setFDeducteePan(cert.deducteePan);
    setFCertNo(cert.certificateNo);
    setFCertType(cert.certificateType);
    setFAuthority(cert.issuingAuthority);
    setFSection(cert.applicableSection);
    setFIssueDate(cert.issueDate);
    setFValidFrom(cert.validFrom);
    setFValidTo(cert.validTo);
    setFRate(String(cert.approvedRate));
    setFHasLimit(cert.hasLimit);
    setFLimit(String(cert.amountLimit));
    setFStatus(cert.verificationStatus);
    setFRemarks(cert.remarks || '');
    setFFileName(cert.fileName || '');
    setFVaultFileId(cert.vaultFileId || '');
    setShowModal(true);
  };

  const handleUploadAttachment = async (file: File | null) => {
    if (!file) return;
    setUploadingFile(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await uploadFileToServerVault({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        bytes: buf,
        suite: 'TDS',
        clientCode: fCode || 'GENERAL',
        fy: fFy || '2026-27',
        remarks: `LDC 197 Certificate ${fCertNo || ''}`.trim(),
      });
      setFFileName(file.name);
      const vaultId = res.ok && res.meta ? res.meta.fileId : undefined;
      if (vaultId) {
        setFVaultFileId(vaultId);
        feedback.notify('Certificate Attached', 'success', `${file.name} uploaded securely to Server Vault & Central Repo.`);
      } else {
        feedback.notify('Attachment Metadata Saved', 'info', `${file.name} recorded locally (vault offline: ${res.error || 'n/a'}).`);
      }
      onMutateState?.((prev) =>
        registerRecognizedUploadIntoState(prev, {
          fileName: file.name,
          mimeType: file.type || 'application/pdf',
          bytes: buf,
          serverFileId: vaultId,
          originSuiteId: 'tds',
          sourceUploader: 'LDC 197 Certificate Attachment',
          clientCodeHint: fCode && fCode !== 'GENERAL' ? fCode : undefined,
          fyHint: fFy,
          actorName,
          actorUserId: currentUser?.id,
          remarks: fCertNo ? `LDC Certificate ${fCertNo.trim().toUpperCase()}` : undefined,
          hints: {
            pan: fDeducteePan.trim().toUpperCase() || undefined,
          },
        }).nextState
      );
    } catch (err: any) {
      feedback.notify('Upload Error', 'error', err?.message || 'Unable to read selected certificate file.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSaveCertificate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageLdc || !onMutateState) return;
    const cleanPan = fDeducteePan.trim().toUpperCase();
    const cleanCert = fCertNo.trim().toUpperCase();
    if (!okPan(cleanPan)) {
      feedback.notify('Invalid PAN', 'error', 'Enter a valid 10-character Deductee PAN (e.g., AAAAA9999A).');
      return;
    }
    if (!cleanCert || cleanCert.length < 6) {
      feedback.notify('Invalid Certificate Number', 'error', 'Certificate No must be at least 6 alphanumeric characters.');
      return;
    }
    if (fValidFrom && fValidTo && fValidTo < fValidFrom) {
      feedback.notify('Invalid Validity Dates', 'error', 'Valid To date cannot be earlier than Valid From date.');
      return;
    }

    const ded = state.deductors.find((d) => d.code === fCode);
    const dual = getDualActSectionCodes(fSection);
    const rateNum = Math.max(0, Math.min(100, Number(fRate) || 0));
    const limitNum = fHasLimit ? Math.max(0, Number(fLimit) || 0) : 0;
    const now = new Date().toISOString();

    const record: LdcCertificateRecord = {
      id: editingId || `ldc-${uid()}`,
      code: fCode || 'GENERAL',
      fy: fFy,
      quarter: fQuarter,
      deductorTan: ded?.tan || '',
      deductorName: ded?.name || fCode || 'Practice Client',
      deducteeName: fDeducteeName.trim() || cleanPan,
      deducteePan: cleanPan,
      certificateNo: cleanCert,
      certificateType: fCertType,
      issuingAuthority: fAuthority.trim() || 'AO (TDS)',
      applicableSection: dual.sec1961 || fSection,
      applicableSection2025: dual.sec2025,
      issueDate: fIssueDate || today,
      validFrom: fValidFrom,
      validTo: fValidTo,
      approvedRate: rateNum,
      isNilRate: rateNum === 0,
      hasLimit: fHasLimit,
      amountLimit: limitNum,
      amountUtilised: 0,
      remainingLimit: limitNum,
      verificationStatus: fStatus,
      sourceType: fVaultFileId || fFileName ? 'Uploaded Certificate' : 'Manual Entry',
      fileName: fFileName || undefined,
      vaultFileId: fVaultFileId || undefined,
      remarks: fRemarks.trim(),
      createdBy: actorName,
      createdAt: now,
      updatedAt: now,
    };

    onMutateState((prev) => {
      const existing = prev.ldcCertificates || [];
      const nextList = editingId
        ? existing.map((c) => (c.id === editingId ? { ...c, ...record, createdBy: c.createdBy, createdAt: c.createdAt } : c))
        : [record, ...existing];
      const recalculated = recalculateLdcUtilisation(nextList, prev);
      let nextState: AppState = {
        ...prev,
        ldcCertificates: recalculated,
        auditLogs: [
          {
            id: uid(),
            timestamp: now,
            module: 'TDS Control' as const,
            summary: `${editingId ? 'Updated' : 'Registered'} LDC ${record.certificateNo} (${record.deducteePan}, ${record.approvedRate}% u/s ${record.applicableSection}, Status: ${record.verificationStatus}) by ${actorName}`,
            code: record.code,
          },
          ...(prev.auditLogs || []),
        ].slice(0, 200),
      };
      nextState = archiveLdcCertificateToRepo(nextState, record, actorName);
      return nextState;
    });

    setShowModal(false);
    feedback.notify('LDC Saved', 'success', `Certificate ${cleanCert} saved and utilisation recalculated.`);
  };

  const handleRecalculateAll = () => {
    if (!onMutateState) return;
    onMutateState((prev) => ({
      ...prev,
      ldcCertificates: recalculateLdcUtilisation(prev.ldcCertificates || [], prev),
    }));
    feedback.notify('Utilisation Synced', 'success', 'Recalculated LDC limits across all uploaded FVU batches & filings.');
  };

  const handleDeleteCert = (cert: LdcCertificateRecord) => {
    if (!canManageLdc || !onMutateState) return;
    onMutateState((prev) => ({
      ...prev,
      ldcCertificates: (prev.ldcCertificates || []).filter((c) => c.id !== cert.id),
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'TDS Control' as const,
          summary: `Removed LDC ${cert.certificateNo} (${cert.deducteePan}) by ${actorName}`,
          code: cert.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    }));
    if (selectedCertId === cert.id) setSelectedCertId('');
  };

  const handleConfirmLinkRow = () => {
    if (!linkTargetRow || !linkCertId || !onMutateState) return;
    let errorMsg = '';
    onMutateState((prev) => {
      const res = linkLdcToFvuRow(prev, {
        fvuId: linkTargetRow.fvuId,
        srNo: linkTargetRow.srNo,
        lineNo: linkTargetRow.lineNo,
        pan: linkTargetRow.pan,
        certId: linkCertId,
        actor: actorName,
      });
      errorMsg = res.error || '';
      return res.nextState;
    });
    if (errorMsg) {
      feedback.notify('Certificate Validation Blocked', 'error', errorMsg);
      return;
    }
    setLinkTargetRow(null);
    setLinkCertId('');
    feedback.notify('LDC Linked', 'success', 'Validated certificate linked to source transaction row.');
  };

  const simResult = useMemo(() => {
    const cert = certs.find((c) => c.id === simCertId);
    if (!cert) return null;
    return validateLdcApplication(cert, {
      deducteePan: simPan || undefined,
      paymentDate: simDate || undefined,
      section: simSection || undefined,
      transactionAmount: Number(simAmount) || 0,
      proposedRate: simRate === '' ? undefined : Number(simRate),
    });
  }, [certs, simCertId, simPan, simDate, simSection, simAmount, simRate]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Award className="w-5 h-5" />
            <span>Lower / Nil Deduction Certificate (LDC) Management · Sec 197 / 195(3) / Cl. 395</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Dedicated certificate register, FVU source verification (zero fabrication), limit utilisation, expiry alerts &amp; statutory validation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRecalculateAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync Utilisation</span>
          </button>
          {onJumpToFvu && (
            <button
              type="button"
              onClick={onJumpToFvu}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span>Back to FVU Audit</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canExportReports}
            onClick={() => {
              const targetList = filteredCerts.length > 0 ? filteredCerts : certs;
              exportLdcReportPdf('ldc_register', targetList, state);
              feedback.notify(
                'LDC Register PDF Exported',
                'success',
                `Downloaded PDF register (${targetList.length} certificate${targetList.length === 1 ? '' : 's'}) with validity dates & limit utilisation.`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Export LDC Register PDF</span>
          </button>
          <button
            type="button"
            disabled={!canManageLdc}
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add / Upload Certificate</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Certificates</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{kpis.total}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Verified Active</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">{kpis.active}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">Expiring ≤ 30d</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">{kpis.expiringSoon}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] font-medium text-rose-700 dark:text-rose-400">Expired / Exhausted</div>
          <div className="text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-0.5">{kpis.expiredOrExhausted}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Unlinked FVU Rows</div>
          <div className="text-lg font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-400 mt-0.5">{kpis.unlinkedSourceRows}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Utilised</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{money(kpis.totalUtilised)}</div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'register', label: `LDC Register (${certs.length})` },
          { id: 'unlinked', label: `Unlinked "Not available in source" (${unlinkedRows.length})` },
          { id: 'candidates', label: `FVU Extracted Certs (${explicitCandidates.length})` },
          { id: 'validator', label: 'Validation Guard Check' },
          { id: 'reports', label: 'LDC Reports (Excel & PDF)' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border ${
              subTab === t.id
                ? 'bg-[#0f2145] text-white border-[#0f2145]'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: LDC REGISTER */}
      {subTab === 'register' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search PAN, Certificate No, Deductee, Section, TAN..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as typeof statusFilter);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">All Statuses</option>
                <option value="Verified">Verified</option>
                <option value="EXPIRING_SOON">Expiring Within 30 Days</option>
                <option value="Pending Verification">Pending Verification</option>
                <option value="Expired">Expired</option>
                <option value="Exhausted">Limit Exhausted</option>
                <option value="Mismatch / Flagged">Mismatch / Flagged</option>
                <option value="Revoked">Revoked</option>
              </select>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Deductee &amp; PAN</th>
                  <th className="py-2.5 px-3 font-semibold">Certificate No &amp; Authority</th>
                  <th className="py-2.5 px-3 font-semibold">Section (1961 / 2025)</th>
                  <th className="py-2.5 px-3 font-semibold">Validity</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Rate</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Limit / Utilised / Bal</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedCerts.map((c) => {
                  const days = c.validTo ? diff(c.validTo, today) : null;
                  const soon = days !== null && days >= 0 && days <= 30;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{c.deducteeName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{c.deducteePan} · {c.code}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{c.certificateNo}</div>
                        <div className="text-[11px] text-slate-500">{c.issuingAuthority || 'AO (TDS)'}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        <div>{c.applicableSection}</div>
                        <div className="text-[11px] text-slate-500">Act 2025: {c.applicableSection2025 || getDualActSectionCodes(c.applicableSection).sec2025}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        <div>{fmtD(c.validFrom) || c.validFrom || '—'} → {fmtD(c.validTo) || c.validTo || '—'}</div>
                        {soon && (
                          <div className="text-amber-700 dark:text-amber-400 font-semibold">
                            Expires in {days}d
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {c.approvedRate}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px]">
                        <div>Lim: {c.hasLimit ? money(c.amountLimit) : 'Unlimited'}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Used: {money(c.amountUtilised)}
                          {c.hasLimit && c.amountLimit > 0 && (
                            <span className="ml-1 font-semibold text-slate-700 dark:text-slate-200">
                              ({((Number(c.amountUtilised || 0) / Number(c.amountLimit)) * 100).toFixed(1)}%)
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                          Bal: {c.hasLimit ? money(c.remainingLimit) : 'Unlimited'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                            c.verificationStatus === 'Verified'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : c.verificationStatus === 'Expired' || c.verificationStatus === 'Exhausted' || c.verificationStatus === 'Revoked'
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {c.verificationStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedCertId(selectedCertId === c.id ? '' : c.id)}
                            title="Transaction History"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {c.vaultFileId && (
                            <a
                              href={getServerVaultDownloadUrl(c.vaultFileId, true)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="View Uploaded Certificate"
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {canManageLdc && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(c)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCert(c)}
                                className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {pagedCerts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No Lower Deduction Certificates recorded. Upload an FVU/TXT with explicit certificates or click &ldquo;Add / Upload Certificate&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {filteredCerts.length > pageSize && (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredCerts.length)} of {filteredCerts.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span className="font-mono">{page} / {totalPages}</span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* Selected Certificate Utilisation History Drawer */}
          {selectedCert && (
            <div className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Transaction History · {selectedCert.certificateNo} ({selectedCert.deducteePan})
                </h4>
                <button
                  type="button"
                  onClick={() => setSelectedCertId('')}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Close
                </button>
              </div>
              {(selectedCert.utilisationHistory || []).length === 0 ? (
                <p className="text-xs text-slate-500">No FVU or filing transactions matched to this certificate yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-1.5 pr-3">Date</th>
                        <th className="py-1.5 pr-3">Qtr</th>
                        <th className="py-1.5 pr-3">Section</th>
                        <th className="py-1.5 pr-3 text-right">Amount Paid</th>
                        <th className="py-1.5 pr-3 text-right">TDS</th>
                        <th className="py-1.5 pr-3 text-right">Eff. Rate</th>
                        <th className="py-1.5">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {(selectedCert.utilisationHistory || []).map((u) => (
                        <tr key={u.id}>
                          <td className="py-1.5 pr-3 font-mono">{u.date}</td>
                          <td className="py-1.5 pr-3">{u.quarter}</td>
                          <td className="py-1.5 pr-3 font-mono">{u.section}</td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{money(u.transactionAmount)}</td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{money(u.tdsDeducted)}</td>
                          <td className="py-1.5 pr-3 text-right font-mono">{u.effectiveRate}%</td>
                          <td className="py-1.5">
                            {u.validationPassed ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">Valid</span>
                            ) : (
                              <span className="text-rose-700 dark:text-rose-400 font-medium">{u.validationNote || 'Flagged'}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Graphical Certificate Utilization (%) Across Deductees */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Certificate Utilization (%) Across Deductees
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tracks consumed limit ratio against approved Sec 197 / 206C(9) thresholds ({cappedChartPoints.length} capped certificate{cappedChartPoints.length === 1 ? '' : 's'}
                  {unlimitedCertCount > 0 ? ` · ${unlimitedCertCount} unlimited excluded from % bar` : ''})
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" /> &lt; 75%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-600 inline-block" /> 75%–94%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-600 inline-block" /> ≥ 95%
                </span>
              </div>
            </div>

            {cappedChartPoints.length === 0 ? (
              <div className="h-44 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Add or select capped Lower Deduction Certificates to visualize deductee-wise utilization percentages.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={cappedChartPoints.slice(0, 18)}
                    margin={{ top: 10, right: 16, left: 0, bottom: 26 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                      height={48}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      width={42}
                    />
                    <ReferenceLine
                      y={100}
                      stroke="#e11d48"
                      strokeDasharray="4 4"
                      label={{ value: '100% Cap', position: 'insideTopRight', fill: '#e11d48', fontSize: 10 }}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const pt = payload[0].payload as LdcUtilisationChartPoint;
                        return (
                          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 shadow-lg text-[11px] space-y-1 text-slate-800 dark:text-slate-100">
                            <div className="font-bold">{pt.deducteeName}</div>
                            <div className="font-mono text-slate-500 dark:text-slate-400">
                              {pt.deducteePan} · Cert {pt.certificateNo} · u/s {pt.section}
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">
                              Validity: {pt.validFrom} → {pt.validTo} · Rate {pt.approvedRate}%
                            </div>
                            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
                              <div>
                                <div className="text-[10px] text-slate-400">Limit</div>
                                <div>{money(pt.amountLimit)}</div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-400">Utilised</div>
                                <div>{money(pt.amountUtilised)}</div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-400">Used %</div>
                                <div className="font-bold">{pt.utilisationPct.toFixed(1)}%</div>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="cappedChartPct" radius={[4, 4, 0, 0]} maxBarSize={42}>
                      {cappedChartPoints.slice(0, 18).map((entry) => {
                        const color =
                          entry.utilisationPct >= 95
                            ? '#e11d48'
                            : entry.utilisationPct >= 75
                            ? '#d97706'
                            : '#059669';
                        return <Cell key={entry.certId} fill={color} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: UNLINKED FVU ROWS ("Not available in source") */}
      {subTab === 'unlinked' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Lower / Nil Rows With Certificate &ldquo;Not available in source&rdquo;
              </h3>
              <p className="text-xs text-slate-500">
                The parser never guesses or fabricates missing certificate numbers. Link an existing validated certificate below or register a new one.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3">FVU File &amp; Line</th>
                  <th className="py-2 px-3">Deductee PAN &amp; Name</th>
                  <th className="py-2 px-3">Section</th>
                  <th className="py-2 px-3">Source Cert Status</th>
                  <th className="py-2 px-3 text-right">Amount Paid</th>
                  <th className="py-2 px-3 text-right">TDS / Rate</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {unlinkedRows.slice(0, 100).map((r) => (
                  <tr key={r.key}>
                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-800 dark:text-slate-100">{r.fvuFileName}</div>
                      <div className="font-mono text-[11px] text-slate-500">Line {r.lineNo || r.srNo} · {r.fy} {r.quarter}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-mono font-semibold">{r.pan}</div>
                      <div className="text-[11px] text-slate-500">{r.name}</div>
                    </td>
                    <td className="py-2 px-3 font-mono">{r.section} / {r.section2025}</td>
                    <td className="py-2 px-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                        Not available in source (Reason {r.reasonCode})
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{money(r.amountPaid)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {money(r.tdsAmount)} ({r.impliedRatePct}%)
                    </td>
                    <td className="py-2 px-3 text-right">
                      {canManageLdc ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLinkTargetRow(r);
                              const matching = certs.find(
                                (c) => c.deducteePan.toUpperCase() === r.pan.toUpperCase() && c.verificationStatus === 'Verified'
                              );
                              setLinkCertId(matching?.id || certs[0]?.id || '');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Link Cert</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openAddModal({
                                clientCode: r.clientCode,
                                fy: r.fy,
                                quarter: r.quarter,
                                deducteePan: r.pan,
                                deducteeName: r.name,
                                section: r.section,
                                impliedRatePct: r.impliedRatePct,
                                fvuFileName: r.fvuFileName,
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer"
                          >
                            Register New
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Read-only</span>
                      )}
                    </td>
                  </tr>
                ))}
                {unlinkedRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      All lower/nil FVU rows either contain explicit source certificate numbers or have already been manually linked.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: EXPLICIT FVU EXTRACTED CERTIFICATES */}
      {subTab === 'candidates' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Certificates Explicitly Present in Uploaded FVU / TXT Files
            </h3>
            <p className="text-xs text-slate-500">
              Only certificate tokens actually present in source deductee lines are listed here. Register them into the LDC Master to track limits, expiry, and verification.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3">Certificate No</th>
                  <th className="py-2 px-3">Deductee PAN &amp; Name</th>
                  <th className="py-2 px-3">Source File &amp; Period</th>
                  <th className="py-2 px-3">Section</th>
                  <th className="py-2 px-3 text-right">Rows / Paid / Implied Rate</th>
                  <th className="py-2 px-3 text-right">Status / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {explicitCandidates.map((cand) => (
                  <tr key={`${cand.fvuId}|${cand.key}`}>
                    <td className="py-2 px-3 font-mono font-semibold">{cand.certificateNo}</td>
                    <td className="py-2 px-3">
                      <div className="font-mono font-semibold">{cand.deducteePan}</div>
                      <div className="text-[11px] text-slate-500">{cand.deducteeName}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div>{cand.fvuFileName}</div>
                      <div className="text-[11px] text-slate-500">{cand.fy} {cand.quarter}</div>
                    </td>
                    <td className="py-2 px-3 font-mono">{cand.section} / {cand.section2025}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {cand.transactionCount} row(s) · {money(cand.totalAmountPaid)} · {cand.impliedRatePct}%
                    </td>
                    <td className="py-2 px-3 text-right">
                      {cand.alreadyRegistered ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Registered
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canManageLdc}
                          onClick={() => openAddModal(cand)}
                          className="px-2.5 py-1 rounded bg-[#0f2145] disabled:opacity-40 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Add to LDC Register
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {explicitCandidates.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No explicit certificate numbers detected in currently uploaded FVU/TXT files.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: VALIDATION GUARD CHECK */}
      {subTab === 'validator' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              <span>LDC Statutory Validation &amp; Auto-Apply Guard</span>
            </h3>
            <p className="text-xs text-slate-500">
              Simulates statutory validation before applying any LDC. Expired, limit-exhausted, PAN/section-mismatched, or unverified certificates are strictly blocked.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Certificate</label>
              <select
                value={simCertId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSimCertId(id);
                  const found = certs.find((c) => c.id === id);
                  if (found) {
                    setSimPan(found.deducteePan);
                    setSimSection(found.applicableSection);
                    setSimRate(String(found.approvedRate));
                  }
                }}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Select Certificate...</option>
                {certs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.certificateNo} · {c.deducteePan} ({c.approvedRate}% u/s {c.applicableSection}) [{c.verificationStatus}]
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Transaction PAN</label>
              <input
                type="text"
                value={simPan}
                onChange={(e) => setSimPan(e.target.value.toUpperCase())}
                placeholder="AAAAA9999A"
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Payment Date</label>
              <input
                type="date"
                value={simDate}
                onChange={(e) => setSimDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Section</label>
              <input
                type="text"
                value={simSection}
                onChange={(e) => setSimSection(e.target.value)}
                placeholder="194C / 393"
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Amount (INR)</label>
              <input
                type="number"
                value={simAmount}
                onChange={(e) => setSimAmount(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {simResult && (
            <div
              className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                simResult.valid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                {simResult.valid ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span>Validation Passed — Safe to Apply (Remaining Limit: {money(simResult.remainingLimit)})</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-rose-700" />
                    <span>Blocked — Certificate Cannot Be Auto-Applied</span>
                  </>
                )}
              </div>
              {simResult.blockReasons.map((r, i) => (
                <div key={i} className="pl-5">• {r}</div>
              ))}
              {simResult.warnings.map((w, i) => (
                <div key={i} className="pl-5 text-amber-800">Warning: {w}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: 5 LDC REPORTS (EXCEL & PDF) */}
      {subTab === 'reports' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {REPORT_TYPES.map((rt) => {
            const meta = LDC_REPORT_META[rt];
            return (
              <div
                key={rt}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">{meta.title}</h4>
                  <p className="text-[11px] text-slate-500 mt-1">{meta.subtitle}</p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={!canExportReports}
                    onClick={() => {
                      exportLdcReportExcel(rt, certs, state);
                      feedback.notify('Excel Downloaded', 'success', `${meta.sheetName} exported (.xlsx).`);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canExportReports}
                    onClick={() => {
                      exportLdcReportPdf(rt, certs, state);
                      feedback.notify('PDF Downloaded', 'success', `${meta.sheetName} exported (.pdf).`);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-800 dark:text-slate-100 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>PDF (.pdf)</span>
                  </button>
                </div>
              </div>
            );
          })}
          {!canExportReports && (
            <div className="col-span-full flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <Lock className="w-4 h-4" />
              <span>Exporting LDC reports requires the `exportPaymentReports` permission. Contact your Admin.</span>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT CERTIFICATE MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Lower Deduction Certificate' : 'Register / Upload Lower Deduction Certificate'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCertificate} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Client / Deductor</label>
                  <select
                    value={fCode}
                    onChange={(e) => setFCode(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="GENERAL">GENERAL</option>
                    {state.deductors.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name} ({d.tan})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">FY</label>
                  <input
                    type="text"
                    value={fFy}
                    onChange={(e) => setFFy(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Verification Status</label>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as LdcVerificationStatus)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Pending Verification">Pending Verification</option>
                    <option value="Mismatch / Flagged">Mismatch / Flagged</option>
                    <option value="Expired">Expired</option>
                    <option value="Exhausted">Exhausted</option>
                    <option value="Revoked">Revoked</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Deductee PAN *</label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={fDeducteePan}
                    onChange={(e) => setFDeducteePan(e.target.value.toUpperCase())}
                    placeholder="AAAAA9999A"
                    className="w-full px-2.5 py-1.5 font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Deductee Name *</label>
                  <input
                    type="text"
                    required
                    value={fDeducteeName}
                    onChange={(e) => setFDeducteeName(e.target.value)}
                    placeholder="Deductee Legal Name"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Certificate No (10 chars) *</label>
                  <input
                    type="text"
                    required
                    value={fCertNo}
                    onChange={(e) => setFCertNo(e.target.value.toUpperCase())}
                    placeholder="197CERT001"
                    className="w-full px-2.5 py-1.5 font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Certificate Type</label>
                  <select
                    value={fCertType}
                    onChange={(e) => setFCertType(e.target.value as LdcCertificateRecord['certificateType'])}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Sec 197 (Lower)">Sec 197 (Lower)</option>
                    <option value="Sec 195(3) / 197 (Nil)">Sec 195(3) / 197 (Nil)</option>
                    <option value="Sec 206C(9) (TCS Lower)">Sec 206C(9) (TCS Lower)</option>
                    <option value="Cl. 395 IT Act 2025">Cl. 395 IT Act 2025</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Applicable Section</label>
                  <select
                    value={fSection}
                    onChange={(e) => setFSection(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {sectionOptions.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={fIssueDate}
                    onChange={(e) => setFIssueDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Valid From</label>
                  <input
                    type="date"
                    value={fValidFrom}
                    onChange={(e) => setFValidFrom(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Valid To</label>
                  <input
                    type="date"
                    value={fValidTo}
                    onChange={(e) => setFValidTo(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Approved Rate (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={fRate}
                    onChange={(e) => setFRate(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Limit Enforcement</label>
                  <select
                    value={fHasLimit ? 'YES' : 'NO'}
                    onChange={(e) => setFHasLimit(e.target.value === 'YES')}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="YES">Capped Monetary Limit</option>
                    <option value="NO">Unlimited Threshold</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Amount Limit (INR)</label>
                  <input
                    type="number"
                    disabled={!fHasLimit}
                    value={fLimit}
                    onChange={(e) => setFLimit(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Issuing Authority</label>
                  <input
                    type="text"
                    value={fAuthority}
                    onChange={(e) => setFAuthority(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Upload Certificate PDF / Copy (Archived in Vault 07)</label>
                  <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <span className="truncate text-slate-600 dark:text-slate-300">
                      {uploadingFile ? 'Uploading...' : fFileName || 'Choose PDF / Image...'}
                    </span>
                    <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => handleUploadAttachment(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Remarks</label>
                <input
                  type="text"
                  value={fRemarks}
                  onChange={(e) => setFRemarks(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer"
                >
                  Save Certificate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANUAL LINK TO FVU ROW MODAL */}
      {linkTargetRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="font-bold text-slate-900 dark:text-slate-100">Link Existing LDC to Source Row</h4>
              <button type="button" onClick={() => setLinkTargetRow(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg space-y-1">
              <div><span className="font-semibold">Deductee:</span> {linkTargetRow.name} ({linkTargetRow.pan})</div>
              <div><span className="font-semibold">FVU File:</span> {linkTargetRow.fvuFileName} · Line #{linkTargetRow.lineNo || linkTargetRow.srNo}</div>
              <div><span className="font-semibold">Section &amp; Amount:</span> u/s {linkTargetRow.section} · {money(linkTargetRow.amountPaid)}</div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Select Verified LDC Certificate</label>
              <select
                value={linkCertId}
                onChange={(e) => setLinkCertId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Choose certificate...</option>
                {certs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.certificateNo} · {c.deducteePan} · {c.approvedRate}% u/s {c.applicableSection} [{c.verificationStatus}]
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLinkTargetRow(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!linkCertId}
                onClick={handleConfirmLinkRow}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] disabled:opacity-40 text-white font-semibold cursor-pointer"
              >
                Validate &amp; Link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
