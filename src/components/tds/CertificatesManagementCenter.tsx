import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  QuarterKey,
  TdsCertificateRecord,
  TdsCertificateType,
} from '../../types';
import { QK, money, okPan, todayISO, uid } from '../../utils/tds';
import { isPeriodGovernedByAct2025 } from '../../utils/tdsStatutoryMaster';
import {
  ACT_1961_CERTIFICATE_TYPES,
  ACT_2025_CERTIFICATE_TYPES,
  CERTIFICATE_FORM_META,
  exportCertificatesExcelReport,
  exportCertificatesPdfReport,
  generateStatutoryCertificatePdf,
  parseCertificateUploadFile,
  reconcileCertificateAgainstSystem,
  validateCertificatePeriodLock,
} from '../../utils/tdsCertificateEngine';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { useUiFeedback } from '../UiFeedback';

interface Props {
  state: AppState;
  currentUser?: AppUser | null;
  onAddCertificate: (cert: TdsCertificateRecord) => void;
  onDeleteCertificate: (id: string) => void;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
}

export const CertificatesManagementCenter: React.FC<Props> = ({
  state,
  currentUser,
  onAddCertificate,
  onDeleteCertificate,
  onMutateState,
}) => {
  const feedback = useUiFeedback();
  const { ui, deductors } = state;
  const certs = state.tdsCertificates || [];
  const act2025 = isPeriodGovernedByAct2025(ui.yearMode === 'ty' ? ui.ty : ui.fy, ui.yearMode || 'fy');
  const actorName = currentUser?.name || currentUser?.username || 'Practice Operator';

  const [regimeView, setRegimeView] = useState<'ACT_2025' | 'ACT_1961' | 'ALL'>(act2025 ? 'ACT_2025' : 'ACT_1961');
  const [formFilter, setFormFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [reportMode, setReportMode] = useState<'certificate_wise' | 'deductee_wise'>('certificate_wise');
  const [showAddModal, setShowAddModal] = useState(false);

  // Add / Issue modal fields
  const defaultClient = ui.client || deductors[0]?.code || 'GENERAL';
  const defaultType: TdsCertificateType = regimeView === 'ACT_1961' ? 'Form 16A' : 'Form 131';
  const [fCode, setFCode] = useState(defaultClient);
  const [fFy, setFFy] = useState(ui.fy || '2026-27');
  const [fQ, setFQ] = useState<QuarterKey | 'Annual'>(ui.qtab || 'Q1');
  const [fCertType, setFCertType] = useState<TdsCertificateType>(defaultType);
  const [fDeducteeName, setFDeducteeName] = useState('');
  const [fDeducteePan, setFDeducteePan] = useState('');
  const [fSection, setFSection] = useState(act2025 ? '393' : '194C');
  const [fLinkedReturn, setFLinkedReturn] = useState(CERTIFICATE_FORM_META[defaultType].defaultLinkedReturn);
  const [fForm141Ref, setFForm141Ref] = useState('');
  const [fAmountPaid, setFAmountPaid] = useState('0');
  const [fTdsAmount, setFTdsAmount] = useState('0');
  const [fDeposited, setFDeposited] = useState('0');
  const [fCin, setFCin] = useState('');
  const [fCertNo, setFCertNo] = useState(`CERT-${uid().slice(0, 6).toUpperCase()}`);
  const [fGrossSalary, setFGrossSalary] = useState('');
  const [fExemptions, setFExemptions] = useState('');
  const [fDeductions, setFDeductions] = useState('');
  const [fRemarks, setFRemarks] = useState('');

  // Secure upload & volatile password prompt
  const [uploading, setUploading] = useState(false);
  const [pendingProtectedFile, setPendingProtectedFile] = useState<{
    file: File;
    bytes: Uint8Array;
    vaultFileId?: string;
    wrongPassword?: boolean;
  } | null>(null);
  const [volatilePwd, setVolatilePwd] = useState('');

  const enrichedCerts = useMemo(() => {
    return certs.map((c) => {
      const recon = reconcileCertificateAgainstSystem(c, state);
      const meta = CERTIFICATE_FORM_META[c.certType];
      return {
        ...c,
        governingAct: c.governingAct || meta?.governingAct || 'ACT_1961',
        reconciliationStatus: c.reconciliationStatus && c.reconciliationStatus !== 'Unreconciled' ? c.reconciliationStatus : recon.status,
        _reconNote: recon.note,
      };
    });
  }, [certs, state]);

  const filteredCerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedCerts.filter((c) => {
      if (ui.client && c.code !== ui.client) return false;
      if (ui.fy && c.fy !== ui.fy) return false;
      if (regimeView !== 'ALL' && c.governingAct !== regimeView) return false;
      if (formFilter !== 'ALL' && c.certType !== formFilter) return false;
      if (!q) return true;
      return (
        c.certificateNo.toLowerCase().includes(q) ||
        c.deducteePan.toLowerCase().includes(q) ||
        c.deducteeName.toLowerCase().includes(q) ||
        (c.deductorTan || '').toLowerCase().includes(q) ||
        c.sectionCode.toLowerCase().includes(q)
      );
    });
  }, [enrichedCerts, ui.client, ui.fy, regimeView, formFilter, search]);

  const stats = useMemo(() => {
    const base = filteredCerts;
    return {
      total: base.length,
      act2025Count: base.filter((c) => c.governingAct === 'ACT_2025').length,
      legacyCount: base.filter((c) => c.governingAct === 'ACT_1961').length,
      verified: base.filter((c) => c.verificationStatus === 'Verified' || c.status === 'Signed & Issued').length,
      reconciled: base.filter((c) => c.reconciliationStatus === 'Matched').length,
      totalTax: base.reduce((s, c) => s + (c.tdsAmount || 0), 0),
    };
  }, [filteredCerts]);

  const openModalWithDefaults = (presetType?: TdsCertificateType) => {
    const chosen: TdsCertificateType =
      presetType || (isPeriodGovernedByAct2025(ui.fy, 'fy') ? 'Form 131' : 'Form 16A');
    const meta = CERTIFICATE_FORM_META[chosen];
    setFCode(ui.client || deductors[0]?.code || 'GENERAL');
    setFFy(ui.fy || '2026-27');
    setFQ(chosen === 'Form 130' || chosen === 'Form 16' ? 'Annual' : ui.qtab || 'Q1');
    setFCertType(chosen);
    setFLinkedReturn(meta.defaultLinkedReturn);
    setFDeducteeName('');
    setFDeducteePan('');
    setFSection(chosen === 'Form 130' ? '392' : chosen === 'Form 133' ? '394' : isPeriodGovernedByAct2025(ui.fy, 'fy') ? '393' : '194C');
    setFAmountPaid('0');
    setFTdsAmount('0');
    setFDeposited('0');
    setFCin('');
    setFForm141Ref('');
    setFCertNo(`CERT-${uid().slice(0, 6).toUpperCase()}`);
    setFGrossSalary('');
    setFExemptions('');
    setFDeductions('');
    setFRemarks('');
    setShowAddModal(true);
  };

  const handleSaveCert = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPan = fDeducteePan.trim().toUpperCase();
    if (!okPan(cleanPan)) {
      feedback.notify('Invalid Deductee PAN', 'error', 'Enter a valid 10-character PAN.');
      return;
    }

    const lock = validateCertificatePeriodLock(fCertType, fFy, fLinkedReturn);
    if (!lock.valid) {
      feedback.notify('Statutory Period / Mapping Lock', 'error', lock.reason || 'Period mismatch.');
      return;
    }

    const ded = deductors.find((d) => d.code === fCode);
    const paid = Number(fAmountPaid) || 0;
    const tds = Number(fTdsAmount) || 0;
    const dep = Number(fDeposited) || tds;
    const meta = CERTIFICATE_FORM_META[fCertType];

    const record: TdsCertificateRecord = {
      id: `cert-${uid()}`,
      code: fCode,
      fy: fFy,
      taxYear: isPeriodGovernedByAct2025(fFy, 'fy') ? fFy : 'N/A',
      q: fQ,
      certType: fCertType,
      governingAct: meta.governingAct,
      deductorTan: ded?.tan || '',
      deductorName: ded?.name || fCode,
      deducteePan: cleanPan,
      deducteeName: fDeducteeName.trim() || cleanPan,
      sectionCode: fSection.trim(),
      amountPaid: paid,
      tdsRate: paid > 0 ? Math.round((tds / paid) * 10000) / 100 : 0,
      tdsAmount: tds,
      taxDeposited: dep,
      certificateNo: fCertNo.trim().toUpperCase(),
      linkedReturnForm: fLinkedReturn,
      linkedChallanCin: fCin.trim().toUpperCase() || undefined,
      linkedForm141Ref: fCertType === 'Form 132' ? fForm141Ref.trim() || undefined : undefined,
      issueDate: todayISO(),
      status: 'Generated',
      verificationStatus: 'Verified',
      reconciliationStatus: 'Unreconciled',
      partAStatus: 'Available',
      partBStatus: fCertType === 'Form 130' || fCertType === 'Form 16' ? 'Available' : 'N/A',
      partASalaryBreakup:
        fCertType === 'Form 130' || fCertType === 'Form 16'
          ? {
              grossSalary: Number(fGrossSalary) || paid,
              exemptions: Number(fExemptions) || 0,
              deductions: Number(fDeductions) || 0,
              taxableSalary: Math.max(0, (Number(fGrossSalary) || paid) - (Number(fExemptions) || 0) - (Number(fDeductions) || 0)),
              taxPayable: tds,
            }
          : undefined,
      sourceUploadType: 'Generated',
      remarks: fRemarks.trim(),
    };

    onAddCertificate(record);
    setShowAddModal(false);
    feedback.notify('Certificate Issued', 'success', `${record.certType} (${record.certificateNo}) added.`);
  };

  const processCertFileUpload = async (file: File, bytes: Uint8Array, password?: string, existingVaultId?: string) => {
    setUploading(true);
    try {
      let vaultFileId = existingVaultId;
      if (!vaultFileId) {
        const up = await uploadFileToServerVault({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
          suite: 'TDS/TCS',
          clientCode: ui.client || deductors[0]?.code || 'GENERAL',
          fy: ui.fy || '2026-27',
          remarks: `TDS/TCS Certificate upload (${file.name})`,
        });
        if (up.ok && up.meta) vaultFileId = up.meta.fileId;
      }

      const parsed = await parseCertificateUploadFile({
        bytes,
        fileName: file.name,
        defaultClientCode: ui.client || deductors[0]?.code || 'GENERAL',
        defaultFy: ui.fy || '2026-27',
        volatilePassword: password,
        vaultFileId,
      });

      if (parsed.needsPassword) {
        setPendingProtectedFile({ file, bytes, vaultFileId, wrongPassword: parsed.wrongPassword });
        return;
      }

      if (!parsed.ok || parsed.records.length === 0) {
        feedback.notify('Certificate Upload Warning', 'error', parsed.error || 'No certificate records could be extracted.');
        return;
      }

      setPendingProtectedFile(null);
      setVolatilePwd('');

      for (const rec of parsed.records) {
        onAddCertificate(rec);
      }
      const firstRec = parsed.records[0];
      onMutateState?.((prev) =>
        registerRecognizedUploadIntoState(prev, {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
          serverFileId: vaultFileId,
          originSuiteId: 'tds',
          sourceUploader: 'TDS/TCS Certificate Manager',
          clientCodeHint: firstRec?.code && firstRec.code !== 'GENERAL' ? firstRec.code : undefined,
          fyHint: firstRec?.fy || ui.fy,
          actorName,
          actorUserId: currentUser?.id,
          hints: {
            tan: firstRec?.deductorTan || undefined,
            pan: firstRec?.deducteePan || undefined,
            entityName: firstRec?.deductorName || undefined,
          },
          remarks: `Extracted ${parsed.records.length} certificate(s) (${firstRec?.certType || 'TDS'})`,
        }).nextState
      );
      feedback.notify(
        'Certificates Extracted',
        'success',
        `Imported ${parsed.records.length} certificate record(s) from ${file.name}.`
      );
    } catch (err: any) {
      feedback.notify('Upload Error', 'error', err?.message || 'Unable to process certificate upload.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileInputChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await processCertFileUpload(file, bytes);
    }
  };

  const handleRunReconciliation = () => {
    if (!onMutateState) return;
    onMutateState((prev) => ({
      ...prev,
      tdsCertificates: (prev.tdsCertificates || []).map((c) => {
        const res = reconcileCertificateAgainstSystem(c, prev);
        return {
          ...c,
          reconciliationStatus: res.status,
          remarks: c.remarks ? c.remarks : res.note,
        };
      }),
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'TDS Control' as const,
          summary: `Reconciled TDS/TCS Certificates (130–133 & legacy 16/16A/27D) against FVU/Form 141 returns by ${actorName}`,
          code: ui.client || undefined,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    }));
    feedback.notify('Certificates Reconciled', 'success', 'Updated reconciliation statuses against FVU batches & Form 141 schedules.');
  };

  const allowedTypesForSelectedPeriod = isPeriodGovernedByAct2025(fFy, 'fy')
    ? [...ACT_2025_CERTIFICATE_TYPES, 'Form 15G', 'Form 15H'] as TdsCertificateType[]
    : ACT_1961_CERTIFICATE_TYPES;

  const clientDeductor = deductors.find((d) => d.code === ui.client);
  const exportMeta = {
    clientName: clientDeductor?.name || ui.client || 'All Clients',
    period: ui.fy || '2026-27',
    preparedBy: actorName,
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Award className="w-5 h-5" />
            <span>TDS/TCS CERTIFICATES – GENERATION, UPLOAD, VERIFICATION &amp; RECONCILIATION</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Act 2025 (Form 130 Salary, Form 131 Other TDS, Form 132 Special ↔ Form 141, Form 133 TCS) strictly segregated from Act 1961 Legacy (Form 16, 16A, 27D, 16B–E).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Processing...' : 'Upload PDF / ZIP / TRACES'}</span>
            <input
              type="file"
              multiple
              accept=".pdf,.zip,.txt,.csv,.json"
              className="hidden"
              onChange={(e) => {
                handleFileInputChange(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={handleRunReconciliation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Verify &amp; Reconcile</span>
          </button>
          <button
            type="button"
            onClick={() => openModalWithDefaults()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Issue Certificate</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Visible Certificates</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{stats.total}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Act 2025 (130–133)</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{stats.act2025Count}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-sky-700 dark:text-sky-400">Legacy (16 / 16A / 27D)</div>
          <div className="text-lg font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">{stats.legacyCount}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Verified</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{stats.verified}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Reconciled Matched</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{stats.reconciled}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Tax Covered</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{money(stats.totalTax)}</div>
        </div>
      </div>

      {/* Filters & Report Export Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ACT_2025', label: 'IT Act 2025 (130 / 131 / 132 / 133)' },
            { id: 'ACT_1961', label: 'Legacy Act 1961 (16 / 16A / 27D / 16B–E)' },
            { id: 'ALL', label: 'All Regimes (Tagged)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setRegimeView(tab.id as typeof regimeView);
                setFormFilter('ALL');
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer whitespace-nowrap ${
                regimeView === tab.id
                  ? 'bg-[#0f2145] text-white border-[#0f2145]'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <select
            value={formFilter}
            onChange={(e) => setFormFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="ALL">All Certificate Forms</option>
            {(regimeView === 'ACT_2025'
              ? ACT_2025_CERTIFICATE_TYPES
              : regimeView === 'ACT_1961'
              ? ACT_1961_CERTIFICATE_TYPES
              : [...ACT_2025_CERTIFICATE_TYPES, ...ACT_1961_CERTIFICATE_TYPES]
            ).map((ct) => (
              <option key={ct} value={ct}>{ct}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="PAN, Cert No, Name..."
              className="pl-7 pr-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-44"
            />
          </div>
          <select
            value={reportMode}
            onChange={(e) => setReportMode(e.target.value as typeof reportMode)}
            className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="certificate_wise">Certificate-wise Report</option>
            <option value="deductee_wise">Deductee-wise Report</option>
          </select>
          <button
            type="button"
            onClick={() => exportCertificatesExcelReport(filteredCerts, reportMode, exportMeta)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => exportCertificatesPdfReport(filteredCerts, reportMode, exportMeta)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
            <tr>
              <th className="py-2.5 px-3">Certificate &amp; Act</th>
              <th className="py-2.5 px-3">Cert No &amp; Issue Date</th>
              <th className="py-2.5 px-3">Deductee / Collectee &amp; PAN</th>
              <th className="py-2.5 px-3">Deductor TAN &amp; Linked Return</th>
              <th className="py-2.5 px-3">Period / Sec</th>
              <th className="py-2.5 px-3 text-right">Base / Tax / Deposited</th>
              <th className="py-2.5 px-3">Verification &amp; Recon</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredCerts.map((c) => {
              const ded = deductors.find((d) => d.code === c.code);
              return (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">{c.certType}</div>
                    <div className="text-[11px] text-slate-500">{c.governingAct}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{c.certificateNo}</div>
                    <div className="text-[11px] text-slate-500">{c.issueDate}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{c.deducteeName}</div>
                    <div className="font-mono text-[11px] text-slate-500">{c.deducteePan}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-mono text-[11px]">{c.deductorTan || ded?.tan || '—'}</div>
                    <div className="text-[11px] text-slate-500">
                      Form {c.linkedReturnForm || CERTIFICATE_FORM_META[c.certType]?.defaultLinkedReturn || '—'}
                      {c.linkedForm141Ref ? ` · ${c.linkedForm141Ref}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    <div>{c.fy} · {c.q}</div>
                    <div className="text-[11px] text-slate-500">Sec {c.sectionCode}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px]">
                    <div>Base: {money(c.amountPaid)}</div>
                    <div className="font-bold text-emerald-700 dark:text-emerald-400">Tax: {money(c.tdsAmount)}</div>
                    <div className="text-slate-500">Dep: {money(c.taxDeposited ?? c.tdsAmount)}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {c.verificationStatus || c.status}
                    </div>
                    <div
                      className={`text-[11px] font-semibold ${
                        c.reconciliationStatus === 'Matched'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : c.reconciliationStatus === 'Discrepancy'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                      title={c._reconNote}
                    >
                      {c.reconciliationStatus}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => generateStatutoryCertificatePdf(c, ded, state.firm.name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                      >
                        <Download className="w-3 h-3" /> PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCertificate(c.id)}
                        className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredCerts.length === 0 && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500 dark:text-slate-400">
                  No certificates matched for {ui.fy} ({regimeView}). Click &ldquo;Issue Certificate&rdquo; or upload PDF/ZIP departmental files.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Password prompt modal (strictly volatile in memory) */}
      {pendingProtectedFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="font-bold flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
                <KeyRound className="w-4 h-4 text-amber-600" />
                <span>Authorised Archive Password Required</span>
              </h4>
              <button
                type="button"
                onClick={() => {
                  setPendingProtectedFile(null);
                  setVolatilePwd('');
                }}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              <strong>{pendingProtectedFile.file.name}</strong> is encrypted. Enter password to extract certificates in memory. Password is never saved in database or logs.
            </p>
            {pendingProtectedFile.wrongPassword && (
              <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                Incorrect password — please try again.
              </div>
            )}
            <input
              type="password"
              autoFocus
              value={volatilePwd}
              onChange={(e) => setVolatilePwd(e.target.value)}
              placeholder="Enter archive / PDF password..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingProtectedFile(null);
                  setVolatilePwd('');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!volatilePwd}
                onClick={() => {
                  const target = pendingProtectedFile;
                  const pwd = volatilePwd;
                  setVolatilePwd('');
                  if (target) {
                    processCertFileUpload(target.file, target.bytes, pwd, target.vaultFileId);
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-[#0f2145] disabled:opacity-40 text-white font-semibold cursor-pointer"
              >
                Decrypt &amp; Extract
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ISSUE / ADD CERTIFICATE MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">Issue Statutory TDS / TCS Certificate</h4>
              <button type="button" onClick={() => setShowAddModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveCert} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Client / Deductor</label>
                  <select value={fCode} onChange={(e) => setFCode(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="GENERAL">GENERAL</option>
                    {deductors.map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">FY / Tax Year</label>
                  <input value={fFy} onChange={(e) => setFFy(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Certificate Form (Period-Locked)</label>
                  <select
                    value={fCertType}
                    onChange={(e) => {
                      const nextT = e.target.value as TdsCertificateType;
                      setFCertType(nextT);
                      setFLinkedReturn(CERTIFICATE_FORM_META[nextT].defaultLinkedReturn);
                    }}
                    className="w-full px-2.5 py-1.5 font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {allowedTypesForSelectedPeriod.map((ct) => <option key={ct} value={ct}>{ct}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Linked Statement</label>
                  <select
                    value={fLinkedReturn}
                    onChange={(e) => setFLinkedReturn(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {CERTIFICATE_FORM_META[fCertType].allowedReturnForms.map((rf) => (
                      <option key={rf} value={rf}>Form {rf}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Certificate No *</label>
                  <input required value={fCertNo} onChange={(e) => setFCertNo(e.target.value.toUpperCase())} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Quarter</label>
                  <select value={fQ} onChange={(e) => setFQ(e.target.value as QuarterKey | 'Annual')} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    {QK.map((q) => <option key={q} value={q}>{q}</option>)}
                    <option value="Annual">Annual</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">{fCertType === 'Form 133' || fCertType === 'Form 27D' ? 'Collectee PAN *' : 'Deductee / Employee PAN *'}</label>
                  <input required maxLength={10} value={fDeducteePan} onChange={(e) => setFDeducteePan(e.target.value.toUpperCase())} className="w-full px-2.5 py-1.5 font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{fCertType === 'Form 133' || fCertType === 'Form 27D' ? 'Collectee Name *' : 'Deductee / Employee Name *'}</label>
                  <input required value={fDeducteeName} onChange={(e) => setFDeducteeName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Section</label>
                  <input value={fSection} onChange={(e) => setFSection(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Base Amount (INR)</label>
                  <input type="number" value={fAmountPaid} onChange={(e) => setFAmountPaid(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tax Deducted (INR)</label>
                  <input type="number" value={fTdsAmount} onChange={(e) => setFTdsAmount(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Challan CIN</label>
                  <input value={fCin} onChange={(e) => setFCin(e.target.value.toUpperCase())} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>

              {(fCertType === 'Form 130' || fCertType === 'Form 16') && (
                <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <div>
                    <label className="block font-semibold mb-1">Gross Salary (INR)</label>
                    <input type="number" value={fGrossSalary} onChange={(e) => setFGrossSalary(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Exemptions (INR)</label>
                    <input type="number" value={fExemptions} onChange={(e) => setFExemptions(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Deductions (INR)</label>
                    <input type="number" value={fDeductions} onChange={(e) => setFDeductions(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  </div>
                </div>
              )}

              {fCertType === 'Form 132' && (
                <div>
                  <label className="block font-semibold mb-1">Linked Form 141 Challan-cum-Statement Reference *</label>
                  <input
                    value={fForm141Ref}
                    onChange={(e) => setFForm141Ref(e.target.value)}
                    placeholder="e.g. F141-REF001"
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">Remarks</label>
                <input value={fRemarks} onChange={(e) => setFRemarks(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer">Issue Certificate</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
