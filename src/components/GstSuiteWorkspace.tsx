import React, { useState, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  AppState,
  AppUser,
  DueDateCalendarItem,
  Gst2bReconItem,
  GstChallanRecord,
  GstJsonImportRecord,
  GstNoticeRecord,
  GstPartyMaster,
  GstRegistrationRecord,
  GstReturnRecord,
  HsnSacItem,
  PortalDiagnosticLog,
  StatutoryChecklistTask,
} from '../types';
import { GstSuiteTab } from './GstSuiteTab';
import { GstComplianceWorkbench } from './GstComplianceWorkbench';
import { PortalConnectivityWidget } from './PortalConnectivityWidget';
import { SuiteChecklistWidget } from './ComplianceChecklist';
import { SuiteKpiCard } from './ExecutiveDashboardKit';
import { getAuraCardProps } from '../utils/aura3d';
import {
  GST_FORM_DESCRIPTIONS,
  GST_RETURN_TYPES,
} from '../utils/practiceSuites';
import {
  exportGstReturnToJson,
  parseGstJsonFile,
} from '../utils/parsers';
import { decodeUploadedTextBuffer } from '../utils/xmlFinancialEngine';
import { aiAnalyzeNotice, checkPortalConnectivity } from '../utils/sync';
import { getEffectiveCalendarDate, PORTAL_URLS } from '../utils/dueDateCalendar';
import { fmtD, okGstin, todayISO, uid } from '../utils/tds';
import { validateGstin } from '../utils/validationEngine';
import { useUiFeedback } from './UiFeedback';
import { SmartSuiteDropzone } from './shared/SmartSuiteDropzone';
import { IntegratedChallanPaymentCenter } from './shared/IntegratedChallanPaymentCenter';
import {
  archiveSuiteFileToVault,
  decodeTextBufferSmart,
  unpackSuiteFiles,
  UploadQueueRow,
} from '../utils/suiteUploadKit';
import { registerRecognizedUploadIntoState } from '../utils/documentRepositoryEngine';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Gavel,
  Layers,
  LayoutDashboard,
  Plus,
  Printer,
  ReceiptText,
  Scale,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';

import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { SuiteSubAction } from '../config/suiteMenus';
import { StatutoryNoticeAiReplyPanel } from './StatutoryNoticeAiReplyPanel';
import { SuiteAiSpecialistBanner } from './ai/SuiteAiSpecialistBanner';

interface GstSuiteWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  activeTab: string;
  subFocus?: { subAction?: SuiteSubAction; seq: number } | null;
  onChangeTab: (tab: string) => void;
  onAddReturn: (rec: GstReturnRecord) => void;
  onUpdateReturn: (rec: GstReturnRecord) => void;
  onDeleteReturn: (id: string) => void;
  onAddRecon: (item: Gst2bReconItem) => void;
  onUpdateRecon: (item: Gst2bReconItem) => void;
  onDeleteRecon: (id: string) => void;
  onAddRegistration: (reg: GstRegistrationRecord) => void;
  onDeleteRegistration: (id: string) => void;
  onAddChallan: (ch: GstChallanRecord) => void;
  onDeleteChallan: (id: string) => void;
  onAddNotice: (n: GstNoticeRecord) => void;
  onDeleteNotice: (id: string) => void;
  onLogJsonImport: (imp: GstJsonImportRecord) => void;
  onLogPortalCheck: (log: PortalDiagnosticLog) => void;
  onPrintTab: () => void;
  onToggleChecklistItem: (id: string) => void;
  onAddChecklistItem: (task: StatutoryChecklistTask) => void;
  onManageChecklists?: () => void;
  onMutateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

const CHART_COLORS = ['#087F8C', '#48B8B1', '#102B60', '#D6B56D', '#16835B'];

export const GstSuiteWorkspace: React.FC<GstSuiteWorkspaceProps> = ({
  state,
  currentUser,
  activeTab,
  subFocus,
  onChangeTab,
  onAddReturn,
  onUpdateReturn,
  onDeleteReturn,
  onAddRecon,
  onUpdateRecon,
  onDeleteRecon,
  onAddRegistration,
  onDeleteRegistration,
  onAddChallan,
  onDeleteChallan,
  onAddNotice,
  onDeleteNotice,
  onLogJsonImport,
  onLogPortalCheck,
  onPrintTab,
  onToggleChecklistItem,
  onAddChecklistItem,
  onManageChecklists,
  onMutateState,
}) => {
  const { notify } = useUiFeedback();
  const { ui, deductors, clients = [] } = state;
  const gstReturns = state.gstReturns || [];
  const gstRecon = state.gstRecon || [];
  const gstRegistrations = state.gstRegistrations || [];
  const gstParties = state.gstParties || [];
  const hsnSacMaster = state.hsnSacMaster || [];
  const gstChallans = state.gstChallans || [];
  const gstNotices = state.gstNotices || [];
  const gstImports = state.gstImports || [];
  const gstCalendar: DueDateCalendarItem[] = (state.dueDateCalendar || []).filter(
    (c) => c.suite === 'GST' && c.fy === ui.fy
  );

  const gstClients = useMemo(() => {
    const gstCodes = new Set<string>([
      ...gstReturns.map((g) => g.code),
      ...gstRegistrations.map((g) => g.code),
    ]);
    const list = (clients.length > 0 ? clients : deductors.map((d) => ({ code: d.code, name: d.name, gstin: d.gstin || '', suitesActive: { gst: Boolean(d.gstin), incometax: false, tds: true } })))
      .filter((c) => c.suitesActive?.gst === true || Boolean(c.gstin) || gstCodes.has(c.code));
    return list;
  }, [clients, deductors, gstReturns, gstRegistrations]);

  const defaultClient = ui.client || gstClients[0]?.code || '';
  const today = todayISO();

  const [regModal, setRegModal] = useState<GstRegistrationRecord | null>(null);
  const [challanModal, setChallanModal] = useState<GstChallanRecord | null>(null);
  const [noticeModal, setNoticeModal] = useState<GstNoticeRecord | null>(null);
  const [jsonError, setJsonError] = useState<string>('');
  const [selectedImport, setSelectedImport] = useState<GstJsonImportRecord | null>(null);
  const [gstUploadBusy, setGstUploadBusy] = useState(false);
  const [gstUploadQueue, setGstUploadQueue] = useState<UploadQueueRow[]>([]);
  const [probingPortal, setProbingPortal] = useState(false);
  const [sec50Params, setSec50Params] = useState({ taxCash: 50000, daysLate: 12, isNil: false });
  const [aiNoticeAnalysis, setAiNoticeAnalysis] = useState<{
    noticeId: string;
    refNo: string;
    summary: string;
    applicableSections: string[];
    requiredEvidence: string[];
    draftReplyPoints: string[];
  } | null>(null);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);
  const [newParty, setNewParty] = useState<Partial<GstPartyMaster>>({
    partyType: 'Vendor',
    legalName: '',
    gstin: '',
    registrationType: 'Regular',
    msmeRegistered: false,
    creditDays: 30,
  });
  const [newHsn, setNewHsn] = useState<Partial<HsnSacItem>>({
    hsnSacCode: '',
    itemType: 'Services (SAC)',
    description: '',
    gstRate: 18,
    cessRate: 0,
    rcmApplicable: false,
    itcEligible: true,
  });
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const fyReturns = useMemo(
    () => gstReturns.filter((r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)),
    [gstReturns, ui.fy, ui.client]
  );

  const fyChallans = useMemo(
    () => gstChallans.filter((c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)),
    [gstChallans, ui.fy, ui.client]
  );

  const fyNotices = useMemo(
    () => gstNotices.filter((n) => n.fy === ui.fy && (!ui.client || n.code === ui.client)),
    [gstNotices, ui.fy, ui.client]
  );

  const statusChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    fyReturns.forEach((r) => {
      counts[r.status] = (counts[r.status] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [fyReturns]);

  const taxSummaryChartData = useMemo(() => {
    const byPeriod: Record<string, { period: string; outputTax: number; itc: number; cash: number }> = {};
    fyReturns.forEach((r) => {
      const k = r.period || r.returnType;
      if (!byPeriod[k]) byPeriod[k] = { period: k, outputTax: 0, itc: 0, cash: 0 };
      byPeriod[k].outputTax += r.outputTax || 0;
      byPeriod[k].itc += r.itcClaimed || 0;
      byPeriod[k].cash += r.cashPaid || 0;
    });
    return Object.values(byPeriod).slice(0, 12);
  }, [fyReturns]);

  const updateGstQueueRow = (id: string, patch: Partial<UploadQueueRow>) => {
    setGstUploadQueue((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleGstBatchUpload = async (fileList: File[]) => {
    if (!fileList || fileList.length === 0) return;
    setJsonError('');
    setGstUploadBusy(true);
    try {
      const { items, skipped } = await unpackSuiteFiles(fileList, {
        allowedExtensions: ['json'],
        unpackZip: true,
      });
      const skipRows: UploadQueueRow[] = skipped.map((s) => ({
        id: `gst-skip-${uid()}`,
        fileName: s.fileName,
        sizeBytes: 0,
        stage: 'error',
        stageLabel: 'Skipped',
        detail: s.reason,
        vaultStatus: 'skipped',
      }));
      if (items.length === 0) {
        if (skipRows.length > 0) setGstUploadQueue((prev) => [...skipRows, ...prev].slice(0, 40));
        setJsonError(skipped[0]?.reason || 'No valid .json files found in selection.');
        return;
      }

      const initialRows: UploadQueueRow[] = items.map((it, idx) => ({
        id: `gst-q-${Date.now()}-${idx}-${uid()}`,
        fileName: it.originalFileName,
        sizeBytes: it.sizeBytes,
        archivedFromZip: it.archivedFromZip,
        stage: 'queued',
        stageLabel: 'Queued',
      }));
      setGstUploadQueue([...initialRows, ...skipRows]);

      let totalReturns = 0;
      let totalRecon = 0;
      let lastImp: GstJsonImportRecord | null = null;
      let hasFailures = false;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const rowId = initialRows[i].id;
        updateGstQueueRow(rowId, { stage: 'vaulting', stageLabel: 'Archiving to Vault...' });

        const vaultRes = await archiveSuiteFileToVault({
          item,
          suite: 'GST',
          clientCode: defaultClient || 'GENERAL',
          fy: ui.fy,
        });

        updateGstQueueRow(rowId, {
          stage: 'parsing',
          stageLabel: 'Parsing GSTN JSON...',
          vaultFileId: vaultRes.meta?.fileId,
          vaultStatus: vaultRes.ok ? 'stored' : 'failed',
        });

        try {
          const text = decodeTextBufferSmart(item.bytes);
          const parsed = parseGstJsonFile(text, item.originalFileName, defaultClient, ui.fy);
          parsed.gstReturnsToAdd.forEach((r) => onAddReturn(r));
          parsed.gstReconToAdd.forEach((rec) => onAddRecon(rec));
          onLogJsonImport(parsed.importRecord);

          const detectedClientCode =
            parsed.importRecord.code && parsed.importRecord.code !== 'GENERAL'
              ? parsed.importRecord.code
              : defaultClient || undefined;
          onMutateState?.((prev) =>
            registerRecognizedUploadIntoState(prev, {
              fileName: item.originalFileName,
              mimeType: item.mimeType || 'application/json',
              bytes: item.bytes,
              sha256Hash: item.sha256Hash,
              serverFileId: vaultRes.meta?.fileId,
              originSuiteId: 'gst',
              sourceUploader: 'GST Batch JSON Uploader',
              clientCodeHint: detectedClientCode,
              fyHint: ui.fy,
              actorName: currentUser?.name || currentUser?.username || 'Practice Operator',
              actorUserId: currentUser?.id,
              hints: {
                gstin: parsed.importRecord.gstin || undefined,
              },
              remarks: parsed.importRecord.summary,
            }).nextState
          );

          lastImp = parsed.importRecord;
          setSelectedImport(parsed.importRecord);
          totalReturns += parsed.gstReturnsToAdd.length;
          totalRecon += parsed.gstReconToAdd.length;

          updateGstQueueRow(rowId, {
            stage: 'done',
            stageLabel: 'Imported',
            detail: `${parsed.importRecord.summary} · Mapped ${parsed.importRecord.mappedCount}`,
            vaultFileId: vaultRes.meta?.fileId,
            vaultStatus: vaultRes.ok ? 'stored' : 'failed',
          });
        } catch (err: any) {
          hasFailures = true;
          updateGstQueueRow(rowId, {
            stage: 'error',
            stageLabel: 'Parse Error',
            detail: err?.message || 'Unable to parse GST JSON file.',
            vaultFileId: vaultRes.meta?.fileId,
            vaultStatus: vaultRes.ok ? 'stored' : 'failed',
          });
        }
      }

      if (lastImp) {
        notify(
          `GST Batch Complete (${items.length} file${items.length === 1 ? '' : 's'})`,
          hasFailures ? 'warning' : 'success',
          `${totalReturns} return(s) & ${totalRecon} 2B recon item(s) imported.`
        );
        if (items.length === 1 && !hasFailures) {
          const destTab = totalRecon > 0 ? 'workspace' : 'returns_hub';
          onChangeTab(destTab);
        }
      }
    } catch (e: any) {
      setJsonError(e?.message || 'Unable to process GST JSON batch.');
    } finally {
      setGstUploadBusy(false);
    }
  };

  const handleGstJsonUpload = async (file: File) => {
    await handleGstBatchUpload([file]);
  };

  const handleDownloadReturnJson = (ret: GstReturnRecord) => {
    const cl = clients.find((c) => c.code === ret.code) || deductors.find((d) => d.code === ret.code);
    const json = exportGstReturnToJson(ret, cl as any);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ret.returnType}_${ret.gstin || ret.code}_${ret.period}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRunPortalProbe = async () => {
    setProbingPortal(true);
    const timeoutMs = (state.appSettings?.portalTimeoutSec || 6) * 1000;
    const res = await checkPortalConnectivity(PORTAL_URLS.GST, timeoutMs);
    onLogPortalCheck({
      id: uid(),
      timestamp: new Date().toISOString(),
      portal: 'GSTN',
      url: PORTAL_URLS.GST,
      status: res.reachable ? 'Reachable' : 'Error',
      httpStatus: res.httpStatus,
      latencyMs: res.latencyMs,
      message: res.message || res.error || (res.reachable ? 'Connected to GSTN Portal' : 'Probe failed'),
    });
    setProbingPortal(false);
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <SuiteSubTabStrip
        ariaLabel="GST Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={[
          { id: 'dashboard', group: 'Hub & Returns', label: 'GST 15-Module Hub', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
          { id: 'returns_hub', group: 'Hub & Returns', label: 'Returns Hub (GSTR-1..11)', icon: <Layers className="w-3.5 h-3.5" /> },
          { id: 'registers_ledgers', group: 'Hub & Returns', label: 'Sales / Pur / RCM & Ledgers', icon: <BookOpen className="w-3.5 h-3.5" /> },
          { id: 'workspace', group: 'Hub & Returns', label: '2B Recon & Register', icon: <ReceiptText className="w-3.5 h-3.5" /> },

          { id: 'registrations', group: 'Masters & Challans', label: 'Registrations', badge: gstRegistrations.length, icon: <Building2 className="w-3.5 h-3.5" /> },
          { id: 'masters', group: 'Masters & Challans', label: 'Parties & HSN', badge: `${gstParties.length}/${hsnSacMaster.length}`, icon: <Users className="w-3.5 h-3.5" /> },
          { id: 'challans', group: 'Masters & Challans', label: 'Challans & PMT-06', badge: fyChallans.length, icon: <Wallet className="w-3.5 h-3.5" /> },

          { id: 'notices', group: 'Notices, JSON & Portal', label: 'Notices', badge: fyNotices.length, icon: <Gavel className="w-3.5 h-3.5" /> },
          { id: 'json', group: 'Notices, JSON & Portal', label: 'GSTN JSON Import / Export', icon: <FileJson className="w-3.5 h-3.5" /> },
          { id: 'calendar', group: 'Notices, JSON & Portal', label: 'Due Dates & Portal', icon: <CalendarClock className="w-3.5 h-3.5" /> },
        ]}
        rightActions={
          <>
            <button
              type="button"
              onClick={() => {
                const wb = XLSX.utils.book_new();
                const rRows = [
                  ['Client', 'GSTIN', 'Return', 'Period', 'Due Date', 'Filed Date', 'ARN', 'Taxable Value', 'Output Tax', 'ITC Claimed', 'Cash Paid', 'Status'],
                  ...fyReturns.map((r) => [r.code, r.gstin, r.returnType, r.period, r.dueDate, r.filedDate, r.arn, r.taxableValue, r.outputTax, r.itcClaimed, r.cashPaid, r.status]),
                ];
                XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rRows), 'GST_Returns');
                const reconRows = [
                  ['Client', 'Supplier', 'Supplier GSTIN', 'Invoice No', 'Date', 'Books ITC', 'GSTR-2B ITC', 'Status'],
                  ...gstRecon.filter((x) => x.fy === ui.fy && (!ui.client || x.code === ui.client)).map((x) => [x.code, x.supplierName, x.supplierGstin, x.invoiceNo, x.invoiceDate, x.booksItc, x.gstr2bItc, x.status]),
                ];
                XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(reconRows), 'GSTR2B_Recon');
                XLSX.writeFile(wb, `GST_Compliance_Report_FY_${ui.fy}.xlsx`);
                notify('GST Excel Report Exported', 'success');
              }}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={onPrintTab}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF GST</span>
            </button>
          </>
        }
      />

      {/* 1. GST WELCOME & ANALYTICS */}
      {activeTab === 'dashboard' && (
        <div className="space-y-5 aura-stage">
          <SuiteAiSpecialistBanner
            suiteKind="gst"
            clientCode={defaultClient || 'GENERAL'}
            fy={ui.fy}
            currentUser={currentUser}
          />
          {/* Quick Actions */}
          <div
            {...getAuraCardProps(1.8, -2, 1.002)}
            className="aura-suite-card backdrop-blur-md bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 border-l-4 border-l-[#087F8C] text-[#18243A] dark:text-slate-100 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
          >
            <div className="aura-card-content">
              <h2 className="text-lg font-black text-[#087F8C] dark:text-[#48B8B1]">GST Compliance Command Center (FY {ui.fy})</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Dedicated Workbenches for All Statutory GST Forms (GSTR-1, 1A, 3B, 4, 5, 5A, 6, 7, 8, 9, 9C, 10, 11, CMP-08, ITC-04) · Invoices &amp; Rule 88A Electronic Ledgers
              </p>
            </div>
            <div className="aura-card-content flex flex-wrap gap-2 text-xs">
              <button onClick={() => onChangeTab('returns_hub')} className="px-3 py-2 rounded-lg bg-[#087F8C] hover:bg-[#066772] text-white font-bold cursor-pointer whitespace-nowrap">
                + Prepare GSTR Return
              </button>
              <button onClick={() => onChangeTab('registers_ledgers')} className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-[#EAF6F7] dark:hover:bg-slate-700 text-[#087F8C] dark:text-slate-200 font-bold cursor-pointer border border-[#48B8B1]/50 dark:border-slate-700 whitespace-nowrap">
                Sales / Pur / RCM &amp; Ledgers
              </button>
              <button onClick={() => onChangeTab('json')} className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer border border-[#DCE3EC] dark:border-slate-700 whitespace-nowrap">
                Import GSTN JSON
              </button>
              <button onClick={() => onChangeTab('challans')} className="px-3 py-2 rounded-lg bg-[#102B60] hover:bg-[#174EA6] text-white font-bold cursor-pointer whitespace-nowrap">
                + Log PMT-06 Challan
              </button>
            </div>
          </div>

          {/* GST Executive KPI Strip — Distinct Deep Teal (#087F8C) & Seafoam Teal (#48B8B1) */}
          {(() => {
            const filedGst = fyReturns.filter((r) => r.status === 'Filed' || r.status === 'Nil Filed').length;
            const pendingGst = fyReturns.filter((r) => r.status !== 'Filed' && r.status !== 'Nil Filed').length;
            const gstinCount = (state.gstRegistrations || []).filter((g) => !ui.client || g.code === ui.client).length;
            const totalItc = fyReturns.reduce((s, r) => s + (r.itcClaimed || 0), 0);
            const reconMatched = gstRecon.filter((r) => !ui.client || r.code === ui.client).filter((r) => r.status === 'Matched').length;
            const reconTotal = gstRecon.filter((r) => !ui.client || r.code === ui.client).length;
            const openNotices = fyNotices.filter((n) => n.status !== 'Dropped / Resolved' && n.status !== 'Order Passed').length;
            return (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <SuiteKpiCard
                    label={`GSTR-1 / 3B Returns (FY ${ui.fy})`}
                    value={fyReturns.length}
                    sublabel={`${filedGst} Filed / Nil · ${pendingGst} Pending`}
                    accentColor="#087F8C"
                    icon={<ReceiptText className="w-4 h-4" />}
                    onClick={() => onChangeTab('returns_hub')}
                  />
                  <SuiteKpiCard
                    label="2B Recon & Filing Completion"
                    value={fyReturns.length > 0 ? `${Math.round((filedGst / fyReturns.length) * 100)}%` : '0%'}
                    sublabel={`${reconMatched}/${reconTotal} 2B matched · ${filedGst} filed`}
                    accentColor="#48B8B1"
                    icon={<CheckCircle2 className="w-4 h-4" />}
                    onClick={() => onChangeTab('workspace')}
                  />
                  <SuiteKpiCard
                    label="Total ITC Claimed (FY)"
                    value={`₹ ${totalItc.toLocaleString('en-IN')}`}
                    sublabel={`${fyChallans.length} PMT-06 challan(s) · ${gstParties.length} parties`}
                    accentColor="#16835B"
                    icon={<Wallet className="w-4 h-4" />}
                    onClick={() => onChangeTab('challans')}
                  />
                  <SuiteKpiCard
                    label="GSTINs, Refunds & Notices"
                    value={`${gstinCount} GSTIN`}
                    sublabel={`${openNotices} open DRC/ASMT notices · ${gstCalendar.length} due dates`}
                    accentColor={openNotices > 0 ? '#963D59' : '#B17A27'}
                    icon={<Building2 className="w-4 h-4" />}
                    onClick={() => onChangeTab('notices')}
                  />
                </div>

                {/* GST Calendar, E-Invoice/EWB & Client Pending Strip */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#087F8C]">E-Invoice &amp; EWB Readiness</div>
                      <div className="text-xs font-semibold text-[#18243A] mt-0.5">
                        {hsnSacMaster.length} HSN/SAC masters · {gstImports.length} JSON batches
                      </div>
                    </div>
                    <button type="button" onClick={() => onChangeTab('registers_ledgers')} className="px-2.5 py-1 rounded-lg bg-[#EAF6F7] text-[#087F8C] font-bold cursor-pointer">
                      Registers →
                    </button>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#087F8C]">Upcoming GST Due Calendar</div>
                      <div className="text-xs font-semibold text-[#18243A] mt-0.5">
                        {gstCalendar[0] ? `${gstCalendar[0].returnType} · Due ${fmtD(getEffectiveCalendarDate(gstCalendar[0]))}` : 'GSTR-1 (11th) · GSTR-3B (20th)'}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#EAF6F7] text-[#087F8C] font-mono font-bold">
                      {gstCalendar.length} events
                    </span>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#087F8C]">Client Pending Work</div>
                      <div className="text-xs font-semibold text-[#18243A] mt-0.5">
                        {pendingGst} open returns across {gstClients.length} GST entities
                      </div>
                    </div>
                    <button type="button" onClick={() => onChangeTab('registrations')} className="px-2.5 py-1 rounded-lg bg-[#EAF6F7] text-[#087F8C] font-bold cursor-pointer">
                      Clients →
                    </button>
                  </div>
                </div>
              </>
            );
          })()}

          <GstComplianceWorkbench
            state={state}
            mode="dashboard"
            onNavigateTab={onChangeTab}
            onAddReturn={onAddReturn}
            onUpdateReturn={onUpdateReturn}
            onMutateState={onMutateState}
          />

          {/* Real-Time Portal Connectivity & Interactive GST Return Checklist */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7">
              <PortalConnectivityWidget highlightPortal="GSTN" />
            </div>
            <div className="xl:col-span-5">
              <SuiteChecklistWidget
                returnCategory="GST"
                items={state.complianceChecklists || []}
                onToggleTask={onToggleChecklistItem}
                onQuickAddTask={onAddChecklistItem}
                onManageInUtilities={onManageChecklists}
              />
            </div>
          </div>

          {/* Analytics Charts */}
          <div className="aura-stage grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div
              {...getAuraCardProps(2, -2, 1.003)}
              className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-[#DCE3EC] dark:border-slate-800 p-4 shadow-xs"
            >
              <div className="aura-card-content">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#087F8C] dark:text-[#48B8B1] mb-3">
                  Output Tax vs ITC Claimed vs Cash Paid (FY {ui.fy})
                </h3>
                {taxSummaryChartData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-lg">
                    Add GST returns or import GSTN JSON to populate tax analytics.
                  </div>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={taxSummaryChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="outputTax" name="Output Tax" fill="#087F8C" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="itc" name="ITC Claimed" fill="#48B8B1" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="cash" name="Cash Paid" fill="#102B60" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            <div
              {...getAuraCardProps(2, -2, 1.003)}
              className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs"
            >
              <div className="aura-card-content">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-3">
                  GST Return Filing Status Distribution
                </h3>
                {statusChartData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-lg">
                    No GST returns recorded for FY {ui.fy} yet.
                  </div>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={statusChartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} label>
                          {statusChartData.map((_, i) => (
                            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* All 17 Forms Matrix */}
          <div
            {...getAuraCardProps(1.8, -2, 1.002)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3"
          >
            <h3 className="aura-card-content text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
              Complete GST Return Directory (All 17 Statutory Forms)
            </h3>
            <div className="aura-card-content aura-stage grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {GST_RETURN_TYPES.map((f) => {
                const count = fyReturns.filter((r) => r.returnType === f).length;
                return (
                  <div
                    key={f}
                    {...getAuraCardProps(3, -2, 1.006)}
                    className="aura-suite-card backdrop-blur-md p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/85 dark:bg-slate-800/50 flex items-start justify-between gap-2"
                  >
                    <div className="aura-card-content">
                      <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">{f}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">{GST_FORM_DESCRIPTIONS[f]}</div>
                    </div>
                    <span className="aura-card-content px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] font-bold shrink-0">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 1B. DEDICATED GST RETURNS HUB (GSTR-1..11, CMP-08, ITC-04) */}
      {activeTab === 'returns_hub' && (
        <GstComplianceWorkbench
          state={state}
          mode="returns_hub"
          subFocus={subFocus}
          onNavigateTab={onChangeTab}
          onAddReturn={onAddReturn}
          onUpdateReturn={onUpdateReturn}
          onMutateState={onMutateState}
        />
      )}

      {/* 1C. SALES / PURCHASE / RCM REGISTERS & ELECTRONIC LEDGERS (RULE 88A) */}
      {activeTab === 'registers_ledgers' && (
        <GstComplianceWorkbench
          state={state}
          mode="registers_ledgers"
          subFocus={subFocus}
          onNavigateTab={onChangeTab}
          onAddReturn={onAddReturn}
          onUpdateReturn={onUpdateReturn}
          onMutateState={onMutateState}
        />
      )}

      {/* 2. EMBEDDED RETURNS & 2B RECON */}
      {activeTab === 'workspace' && (
        <GstSuiteTab
          state={state}
          onAddReturn={onAddReturn}
          onUpdateReturn={onUpdateReturn}
          onDeleteReturn={onDeleteReturn}
          onAddRecon={onAddRecon}
          onUpdateRecon={onUpdateRecon}
          onDeleteRecon={onDeleteRecon}
          onPrintTab={onPrintTab}
        />
      )}

      {/* 3. GST REGISTRATIONS */}
      {activeTab === 'registrations' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">GST Taxpayer Registrations Master</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">15-digit GSTIN format validation & filing frequency (Monthly / QRMP / Annual)</p>
            </div>
            <button
              onClick={() => {
                const cl = deductors.find((d) => d.code === defaultClient);
                setRegModal({
                  id: uid(),
                  code: defaultClient,
                  gstin: cl?.gstin || '',
                  legalName: cl?.name || '',
                  tradeName: cl?.short || '',
                  stateName: '',
                  stateCode: (cl?.gstin || '').slice(0, 2),
                  registrationType: 'Regular',
                  effectiveDate: today,
                  filingFrequency: 'Monthly',
                  status: 'Active',
                  remarks: '',
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Registration
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">GSTIN</th>
                  <th className="py-2.5 px-3">Legal / Trade Name</th>
                  <th className="py-2.5 px-3">Type &amp; Frequency</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {gstRegistrations.map((reg) => (
                  <tr key={reg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="py-2.5 px-3 font-bold">{reg.code}</td>
                    <td className="py-2.5 px-3 font-mono">
                      <span className={okGstin(reg.gstin) ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                        {reg.gstin || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{reg.legalName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{reg.tradeName}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {reg.registrationType} · {reg.filingFrequency}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold">{reg.status}</td>
                    <td className="py-2.5 px-3 text-center">
                      <button onClick={() => onDeleteRegistration(reg.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
                {gstRegistrations.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No GST registrations added yet. Click "Add Registration" to record taxpayer GSTINs.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3B. GST PARTIES (VENDORS / CUSTOMERS) & HSN/SAC MASTER */}
      {activeTab === 'masters' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs text-xs">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Vendor &amp; Customer GSTIN Master (Mod-36 Verified)</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!onMutateState) return;
                if (newParty.gstin) {
                  const gCheck = validateGstin(newParty.gstin, false);
                  if (!gCheck.valid) {
                    notify('GSTIN Validation Failed', 'error', gCheck.message);
                    return;
                  }
                }
                const item: GstPartyMaster = {
                  id: `gstp-${uid()}`,
                  code: defaultClient || 'GENERAL',
                  partyType: newParty.partyType || 'Vendor',
                  legalName: (newParty.legalName || '').trim(),
                  gstin: (newParty.gstin || '').toUpperCase().trim(),
                  pan: newParty.gstin ? newParty.gstin.slice(2, 12).toUpperCase() : '',
                  stateName: '',
                  stateCode: newParty.gstin ? newParty.gstin.slice(0, 2) : '',
                  registrationType: newParty.registrationType || 'Regular',
                  msmeRegistered: Boolean(newParty.msmeRegistered),
                  udyamNo: (newParty.udyamNo || '').toUpperCase(),
                  creditDays: Number(newParty.creditDays || 30),
                  email: newParty.email || '',
                  phone: newParty.phone || '',
                };
                onMutateState(
                  (prev) => ({ ...prev, gstParties: [item, ...(prev.gstParties || [])] }),
                  `Added GST Party ${item.legalName} (${item.gstin})`
                );
                setNewParty({ partyType: 'Vendor', legalName: '', gstin: '', registrationType: 'Regular', msmeRegistered: false, creditDays: 30 });
                notify('GST Party Added', 'success', item.legalName);
              }}
              className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <input required placeholder="Party Legal Name *" value={newParty.legalName || ''} onChange={(e) => setNewParty({ ...newParty, legalName: e.target.value })} className="border rounded px-2.5 py-1.5 bg-white" />
              <input maxLength={15} placeholder="15-char GSTIN" value={newParty.gstin || ''} onChange={(e) => setNewParty({ ...newParty, gstin: e.target.value.toUpperCase() })} className="border rounded px-2.5 py-1.5 font-mono uppercase bg-white" />
              <select value={newParty.partyType} onChange={(e) => setNewParty({ ...newParty, partyType: e.target.value as any })} className="border rounded px-2.5 py-1.5 bg-white">
                <option value="Vendor">Vendor (Inward)</option>
                <option value="Customer">Customer (Outward)</option>
                <option value="Both">Both</option>
              </select>
              <button type="submit" className="px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer">+ Add GST Party</button>
            </form>
            <div className="divide-y divide-slate-100">
              {gstParties.filter((p) => !ui.client || p.code === ui.client).map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-100">{p.legalName} · <span className="text-[#0f2145] dark:text-[#f5d061]">{p.partyType}</span></div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{p.gstin || 'Unregistered'} {p.msmeRegistered ? `· MSME ${p.udyamNo}` : ''}</div>
                  </div>
                  {onMutateState && (
                    <button
                      type="button"
                      onClick={() => onMutateState((prev) => ({ ...prev, gstParties: (prev.gstParties || []).filter((x) => x.id !== p.id) }))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {gstParties.length === 0 && <div className="py-4 text-center text-slate-500 dark:text-slate-400">No GST parties recorded yet.</div>}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs text-xs">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">HSN / SAC &amp; GST Tax Rate Master</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!onMutateState) return;
                const item: HsnSacItem = {
                  id: `hsn-${uid()}`,
                  hsnSacCode: (newHsn.hsnSacCode || '').trim(),
                  itemType: newHsn.itemType || 'Services (SAC)',
                  description: (newHsn.description || '').trim(),
                  gstRate: Number(newHsn.gstRate ?? 18),
                  cessRate: Number(newHsn.cessRate || 0),
                  rcmApplicable: Boolean(newHsn.rcmApplicable),
                  itcEligible: newHsn.itcEligible !== false,
                };
                onMutateState((prev) => ({ ...prev, hsnSacMaster: [item, ...(prev.hsnSacMaster || [])] }));
                setNewHsn({ hsnSacCode: '', itemType: 'Services (SAC)', description: '', gstRate: 18, cessRate: 0, rcmApplicable: false, itcEligible: true });
                notify('HSN/SAC Code Added', 'success');
              }}
              className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <input required placeholder="HSN / SAC Code (e.g. 998231) *" value={newHsn.hsnSacCode || ''} onChange={(e) => setNewHsn({ ...newHsn, hsnSacCode: e.target.value })} className="border rounded px-2.5 py-1.5 font-mono bg-white" />
              <select value={newHsn.gstRate} onChange={(e) => setNewHsn({ ...newHsn, gstRate: Number(e.target.value) })} className="border rounded px-2.5 py-1.5 bg-white">
                {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}% GST Slab</option>)}
              </select>
              <input required placeholder="Goods / Service Description *" value={newHsn.description || ''} onChange={(e) => setNewHsn({ ...newHsn, description: e.target.value })} className="col-span-2 border rounded px-2.5 py-1.5 bg-white" />
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={Boolean(newHsn.rcmApplicable)} onChange={(e) => setNewHsn({ ...newHsn, rcmApplicable: e.target.checked })} />
                <span>RCM u/s 9(3)</span>
              </label>
              <button type="submit" className="px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer">+ Add HSN/SAC</button>
            </form>
            <div className="divide-y divide-slate-100">
              {hsnSacMaster.map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">{h.hsnSacCode}</span> · <strong>{h.gstRate}%</strong> · {h.description}
                    {h.rcmApplicable && <span className="ml-1.5 text-[10px] font-bold text-amber-700">[RCM]</span>}
                  </div>
                  {onMutateState && (
                    <button
                      type="button"
                      onClick={() => onMutateState((prev) => ({ ...prev, hsnSacMaster: (prev.hsnSacMaster || []).filter((x) => x.id !== h.id) }))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {hsnSacMaster.length === 0 && <div className="py-4 text-center text-slate-500 dark:text-slate-400">No HSN/SAC tax rate items recorded yet.</div>}
            </div>
          </div>
        </div>
      )}

      {/* 4. GST CHALLANS (PMT-06) & ELECTRONIC LEDGERS + SEC 50 / 47 CALCULATOR */}
      {activeTab === 'challans' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs grid grid-cols-1 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">Cash Ledger Paid (FY)</div>
              <div className="text-lg font-bold font-mono text-emerald-700 mt-0.5">
                ₹ {fyChallans.filter((c) => c.status === 'Paid').reduce((s, c) => s + c.totalAmount, 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">Credit Ledger Claimed (ITC)</div>
              <div className="text-lg font-bold font-mono text-indigo-700 mt-0.5">
                ₹ {fyReturns.reduce((s, r) => s + (r.itcClaimed || 0), 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="lg:col-span-2 bg-amber-50/70 border border-amber-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">Sec 50 Interest (18% p.a.) &amp; Sec 47 Late Fee Estimator</div>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <input type="number" value={sec50Params.taxCash} onChange={(e) => setSec50Params({ ...sec50Params, taxCash: Number(e.target.value) || 0 })} className="w-24 border rounded px-2 py-1 bg-white font-mono" placeholder="Net Cash Tax" />
                  <input type="number" value={sec50Params.daysLate} onChange={(e) => setSec50Params({ ...sec50Params, daysLate: Number(e.target.value) || 0 })} className="w-16 border rounded px-2 py-1 bg-white font-mono" placeholder="Days" />
                  <label className="flex items-center gap-1"><input type="checkbox" checked={sec50Params.isNil} onChange={(e) => setSec50Params({ ...sec50Params, isNil: e.target.checked })} /> Nil Return</label>
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="font-bold">Int: ₹ {Math.round((sec50Params.taxCash * 0.18 * sec50Params.daysLate) / 365).toLocaleString('en-IN')}</div>
                <div className="text-rose-700 font-bold">Late Fee: ₹ {(sec50Params.daysLate * (sec50Params.isNil ? 20 : 50)).toLocaleString('en-IN')}</div>
              </div>
            </div>
          </div>

          <IntegratedChallanPaymentCenter
            state={state}
            currentUser={currentUser}
            suiteContext="gst"
            onMutateState={onMutateState}
            activeClientCode={ui.client}
            activeFy={ui.fy}
          />

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">GST Challans &amp; Tax Payments (PMT-06)</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Track IGST, CGST, SGST, Cess, Interest &amp; Late Fees</p>
            </div>
            <button
              onClick={() => {
                const cl = deductors.find((d) => d.code === defaultClient);
                setChallanModal({
                  id: uid(),
                  code: defaultClient,
                  fy: ui.fy,
                  gstin: cl?.gstin || '',
                  cpin: '',
                  challanDate: today,
                  period: 'Apr',
                  igst: 0,
                  cgst: 0,
                  sgst: 0,
                  cess: 0,
                  interest: 0,
                  lateFee: 0,
                  totalAmount: 0,
                  paymentMode: 'Net Banking',
                  status: 'Paid',
                  remarks: '',
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Challan
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Client / GSTIN</th>
                  <th className="py-2.5 px-3">CPIN &amp; Date</th>
                  <th className="py-2.5 px-3">Period</th>
                  <th className="py-2.5 px-3 text-right">IGST / CGST / SGST</th>
                  <th className="py-2.5 px-3 text-right">Total Paid</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {fyChallans.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="py-2.5 px-3">
                      <div className="font-bold">{c.code}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{c.gstin || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <div>{c.cpin || '—'}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{fmtD(c.challanDate)}</div>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{c.period}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                      ₹ {c.igst} / ₹ {c.cgst} / ₹ {c.sgst}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">
                      ₹ {c.totalAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold">{c.status}</td>
                    <td className="py-2.5 px-3 text-center">
                      <button onClick={() => onDeleteChallan(c.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
                {fyChallans.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No GST PMT-06 challans recorded for FY {ui.fy}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* 5. GST NOTICES & DEMANDS + AI NOTICE ANALYZER */}
      {activeTab === 'notices' && (
        <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">GST Scrutiny Notices &amp; Demands (ASMT-10 / DRC-01 / DRC-07)</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Track statutory show-cause timelines and draft AI-assisted CA replies</p>
            </div>
            <button
              onClick={() => {
                const cl = deductors.find((d) => d.code === defaultClient);
                setNoticeModal({
                  id: uid(),
                  code: defaultClient,
                  fy: ui.fy,
                  gstin: cl?.gstin || '',
                  formRef: 'DRC-01',
                  refNo: '',
                  issueDate: today,
                  dueDate: '',
                  demandTax: 0,
                  demandInterest: 0,
                  demandPenalty: 0,
                  status: 'Open',
                  remarks: '',
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add GST Notice
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Client / GSTIN</th>
                  <th className="py-2.5 px-3">Form &amp; Ref No</th>
                  <th className="py-2.5 px-3 text-center">Issue / Due Date</th>
                  <th className="py-2.5 px-3 text-right">Total Demand</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {fyNotices.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="py-2.5 px-3">
                      <div className="font-bold">{n.code}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{n.gstin || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">{n.formRef}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{n.refNo}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                      <div>Issue: {fmtD(n.issueDate)}</div>
                      <div className="text-rose-700 font-bold">Due: {fmtD(n.dueDate) || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      ₹ {(n.demandTax + n.demandInterest + n.demandPenalty).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold">{n.status}</td>
                    <td className="py-2.5 px-3 text-center space-x-2">
                      <button
                        type="button"
                        disabled={aiBusyId === n.id}
                        onClick={async () => {
                          setAiBusyId(n.id);
                          const res = await aiAnalyzeNotice({
                            suite: 'GST',
                            noticeRef: n.refNo || n.formRef,
                            noticeType: n.formRef,
                            demandAmount: n.demandTax + n.demandInterest + n.demandPenalty,
                            noticeText: `Form: ${n.formRef}, GSTIN: ${n.gstin}, Demand Tax: ${n.demandTax}, Interest: ${n.demandInterest}, Penalty: ${n.demandPenalty}, Remarks: ${n.remarks || 'Sec 73/74/16 ITC & GSTR mismatch scrutiny'}`,
                          });
                          setAiBusyId(null);
                          if (!res.success) {
                            notify('AI Notice Analyzer Unavailable', 'error', res.error);
                            return;
                          }
                          setAiNoticeAnalysis({
                            noticeId: n.id,
                            refNo: `${n.formRef} (${n.refNo || n.code})`,
                            summary: res.summary || '',
                            applicableSections: res.applicableSections || [],
                            requiredEvidence: res.requiredEvidence || [],
                            draftReplyPoints: res.draftReplyPoints || [],
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold text-[11px] cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" /> {aiBusyId === n.id ? 'Analyzing...' : 'AI Draft Reply'}
                      </button>
                      <button onClick={() => onDeleteNotice(n.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
                {fyNotices.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No GST notices recorded for FY {ui.fy}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        {aiNoticeAnalysis && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 text-xs space-y-2">
            <div className="flex justify-between items-center">
              <div className="font-bold text-indigo-900 flex items-center gap-1.5">
                <Bot className="w-4 h-4" /> AI Reply Brief — {aiNoticeAnalysis.refNo} (For CA Verification)
              </div>
              <button type="button" onClick={() => setAiNoticeAnalysis(null)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-indigo-950">{aiNoticeAnalysis.summary}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div>
                <div className="font-bold text-indigo-900">Sections &amp; Required Evidence:</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-indigo-950">
                  {aiNoticeAnalysis.applicableSections.map((s, i) => <li key={`s-${i}`}>{s}</li>)}
                  {aiNoticeAnalysis.requiredEvidence.map((e, i) => <li key={`e-${i}`}>{e}</li>)}
                </ul>
              </div>
              <div>
                <div className="font-bold text-indigo-900">Draft Reply Submission Points:</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-indigo-950">
                  {aiNoticeAnalysis.draftReplyPoints.map((p, i) => <li key={`p-${i}`}>{p}</li>)}
                </ul>
              </div>
            </div>
          </div>
        )}

        <StatutoryNoticeAiReplyPanel
          suite="GST"
          clientName={gstClients.find((c) => c.code === defaultClient)?.name || defaultClient || 'GST Taxpayer'}
          taxId={gstClients.find((c) => c.code === defaultClient)?.gstin}
          fy={ui.fy}
          notices={fyNotices.map((n) => ({
            id: n.id,
            reference: n.refNo || n.formRef,
            sectionOrForm: n.formRef,
            demandAmount: (n.demandTax || 0) + (n.demandInterest || 0) + (n.demandPenalty || 0),
            issueDate: n.issueDate,
            dueDate: n.dueDate,
            summary: n.remarks || '',
            taxId: n.gstin,
          }))}
          onSaveDraftReply={
            onMutateState
              ? (noticeId, draftText) => {
                  if (!noticeId) {
                    notify('Select a logged GST notice above or export draft via Download/Copy.', 'info');
                    return;
                  }
                  onMutateState(
                    (prev) => ({
                      ...prev,
                      gstNotices: (prev.gstNotices || []).map((x) =>
                        x.id === noticeId ? { ...x, remarks: draftText.slice(0, 600) } : x
                      ),
                    }),
                    `Saved AI Draft Reply to GST Notice ${noticeId}`
                  );
                  notify('AI Draft Reply saved to GST Notice register.', 'success');
                }
              : undefined
          }
        />
        </div>
      )}

      {/* 6. GSTN JSON IMPORT / EXPORT */}
      {activeTab === 'json' && (
        <div className="space-y-5">
          <SmartSuiteDropzone
            title="GSTN Offline JSON & Portal ZIP Importer (GSTR-1 / 3B / 2A / 2B)"
            description="Drop or select multiple GSTN portal .json files or .zip archives at once. Automatically unpacks ZIP archives, archives every source file in the Server Document Vault, and maps Returns & 2B Reconciliation without fabricating dummy rows."
            accept=".json,.zip"
            multiple
            busy={gstUploadBusy}
            buttonLabel="Select GSTN JSON / ZIP"
            scopeContext={`Client Scope: ${defaultClient || 'AUTO'} · FY ${ui.fy}`}
            supportedLabel="Official GSTN .json · Portal .zip archives (auto-unpacked) · Multi-file sequential batch"
            onFilesSelected={handleGstBatchUpload}
            queueRows={gstUploadQueue}
            onClearQueue={() => setGstUploadQueue([])}
          />
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
            {jsonError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{jsonError}</span>
              </div>
            )}

            {selectedImport && (
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-emerald-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    {selectedImport.summary}
                  </strong>
                  <span className="font-mono text-[11px] text-emerald-800">
                    Mapped: {selectedImport.mappedCount} · Unmapped Keys: {selectedImport.unmappedFields.length}
                  </span>
                </div>
                {selectedImport.unmappedFields.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-[11px] font-bold text-slate-700 mb-1">Unmapped Fields Preserved for Verification:</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 font-mono text-[11px]">
                      {selectedImport.unmappedFields.map((u, idx) => (
                        <div key={idx} className="truncate text-slate-600 dark:text-slate-300">
                          <span className="font-bold text-slate-800">{u.path}:</span> {u.valueSummary}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Export Return JSON Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
              Export GST Returns to Offline-Compatible JSON (FY {ui.fy})
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-700 text-[11px]">
                <tr>
                  <th className="py-2 px-3">Client</th>
                  <th className="py-2 px-3">GSTIN</th>
                  <th className="py-2 px-3">Form &amp; Period</th>
                  <th className="py-2 px-3 text-right">Output Tax</th>
                  <th className="py-2 px-3 text-center">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {fyReturns.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 px-3 font-bold">{r.code}</td>
                    <td className="py-2 px-3 font-mono">{r.gstin || '—'}</td>
                    <td className="py-2 px-3">{r.returnType} · {r.period}</td>
                    <td className="py-2 px-3 text-right font-mono">₹ {r.outputTax.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-center">
                      <button
                        onClick={() => handleDownloadReturnJson(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-[#0f2145] hover:text-white font-bold cursor-pointer"
                      >
                        <Download className="w-3 h-3" /> Export JSON
                      </button>
                    </td>
                  </tr>
                ))}
                {fyReturns.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      Add or import a GST return first to export JSON.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {gstImports.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2">
              <div className="font-bold text-slate-800">Recent GSTN JSON Import Logs ({gstImports.length})</div>
              <div className="divide-y divide-slate-100">
                {gstImports.slice(0, 8).map((imp) => (
                  <div key={imp.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">{imp.formType}</span> · {imp.fileName} ({imp.summary})
                    </div>
                    <button onClick={() => setSelectedImport(imp)} className="text-xs font-bold text-[#0f2145] hover:underline cursor-pointer">
                      Inspect Unmapped ({imp.unmappedFields.length})
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. GST DUE DATES & GSTN PORTAL DIAGNOSTICS */}
      {activeTab === 'calendar' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">GSTN Portal Connectivity &amp; Direct Link</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verifies live network reachability to <code>{PORTAL_URLS.GST}</code>. Login/OTP/Filing submission occurs securely on the official portal.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleRunPortalProbe}
                disabled={probingPortal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f2145] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Activity className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>{probingPortal ? 'Checking GSTN...' : 'Check GSTN Connectivity'}</span>
              </button>
              <a
                href={PORTAL_URLS.GST}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold"
              >
                <span>Open gst.gov.in</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {(state.portalLogs || []).filter((l) => l.portal === 'GSTN').length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2">
              <div className="font-bold text-slate-800">Latest GSTN Connectivity Diagnostics</div>
              {(state.portalLogs || []).filter((l) => l.portal === 'GSTN').slice(0, 4).map((l) => (
                <div key={l.id} className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded border border-slate-200">
                  <div>
                    <span className={`font-bold ${l.status === 'Reachable' ? 'text-emerald-700' : 'text-rose-700'}`}>{l.status}</span> · {l.message}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {l.httpStatus ? `HTTP ${l.httpStatus} · ` : ''}{l.latencyMs ? `${l.latencyMs}ms` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-[#0f2145] dark:text-[#f5d061]">
              GST Due Date Calendar (FY {ui.fy})
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2 px-3">Return</th>
                  <th className="py-2 px-3">Period</th>
                  <th className="py-2 px-3">Applicability</th>
                  <th className="py-2 px-3 text-center">Statutory Date</th>
                  <th className="py-2 px-3 text-center">Effective / Extended</th>
                  <th className="py-2 px-3">Notification Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {gstCalendar.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-3 font-bold text-[#0f2145] dark:text-[#f5d061]">{item.returnType}</td>
                    <td className="py-2.5 px-3">{item.quarterOrPeriod}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{item.clientApplicability}</td>
                    <td className="py-2.5 px-3 text-center font-mono">{fmtD(item.statutoryDueDate)}</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                      {fmtD(getEffectiveCalendarDate(item))}
                      {item.extendedDueDate && <span className="block text-[10px] text-amber-700">Extended</span>}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">{item.notificationRef}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals for Registration / Challan / Notice */}
      {regModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">Add GST Registration</strong>
              <button onClick={() => setRegModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); onAddRegistration(regModal); setRegModal(null); }} className="p-4 grid grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Client *</span>
                <select required value={regModal.code} onChange={(e) => setRegModal({ ...regModal, code: e.target.value })} className="border rounded p-2">
                  <option value="">Select GST Client</option>
                  {gstClients.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">GSTIN *</span>
                <input required maxLength={15} value={regModal.gstin} onChange={(e) => setRegModal({ ...regModal, gstin: e.target.value.toUpperCase() })} className="border rounded p-2 font-mono uppercase" />
              </label>
              <label className="col-span-2 flex flex-col gap-1">
                <span className="font-semibold">Legal Name *</span>
                <input required value={regModal.legalName} onChange={(e) => setRegModal({ ...regModal, legalName: e.target.value })} className="border rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Registration Type</span>
                <select value={regModal.registrationType} onChange={(e) => setRegModal({ ...regModal, registrationType: e.target.value as any })} className="border rounded p-2">
                  {['Regular', 'Composition', 'Casual Taxable', 'ISD', 'TDS Deductor', 'TCS E-Com', 'SEZ Unit', 'NRTP'].map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Filing Frequency</span>
                <select value={regModal.filingFrequency} onChange={(e) => setRegModal({ ...regModal, filingFrequency: e.target.value as any })} className="border rounded p-2">
                  <option>Monthly</option><option>QRMP (Quarterly)</option><option>Annual</option>
                </select>
              </label>
              <div className="col-span-2 flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setRegModal(null)} className="px-4 py-1.5 border rounded cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#0f2145] text-white font-bold rounded cursor-pointer">Save GSTIN</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {challanModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">Log GST PMT-06 Challan</strong>
              <button onClick={() => setChallanModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => {
              e.preventDefault();
              const tot = challanModal.igst + challanModal.cgst + challanModal.sgst + challanModal.cess + challanModal.interest + challanModal.lateFee;
              onAddChallan({ ...challanModal, totalAmount: tot });
              setChallanModal(null);
            }} className="p-4 grid grid-cols-3 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Client *</span>
                <select required value={challanModal.code} onChange={(e) => setChallanModal({ ...challanModal, code: e.target.value })} className="border rounded p-2">
                  <option value="">Select GST Client</option>
                  {gstClients.map((d) => <option key={d.code} value={d.code}>{d.code}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">CPIN</span>
                <input value={challanModal.cpin} onChange={(e) => setChallanModal({ ...challanModal, cpin: e.target.value })} className="border rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Period</span>
                <input value={challanModal.period} onChange={(e) => setChallanModal({ ...challanModal, period: e.target.value })} className="border rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">IGST (₹)</span>
                <input type="number" value={challanModal.igst} onChange={(e) => setChallanModal({ ...challanModal, igst: Number(e.target.value) || 0 })} className="border rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">CGST (₹)</span>
                <input type="number" value={challanModal.cgst} onChange={(e) => setChallanModal({ ...challanModal, cgst: Number(e.target.value) || 0 })} className="border rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">SGST (₹)</span>
                <input type="number" value={challanModal.sgst} onChange={(e) => setChallanModal({ ...challanModal, sgst: Number(e.target.value) || 0 })} className="border rounded p-2 font-mono" />
              </label>
              <div className="col-span-3 flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setChallanModal(null)} className="px-4 py-1.5 border rounded cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#0f2145] text-white font-bold rounded cursor-pointer">Save Challan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {noticeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">Add GST Notice / Demand</strong>
              <button onClick={() => setNoticeModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); onAddNotice(noticeModal); setNoticeModal(null); }} className="p-4 grid grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Client *</span>
                <select required value={noticeModal.code} onChange={(e) => setNoticeModal({ ...noticeModal, code: e.target.value })} className="border rounded p-2">
                  <option value="">Select GST Client</option>
                  {gstClients.map((d) => <option key={d.code} value={d.code}>{d.code}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Notice Form Ref</span>
                <input value={noticeModal.formRef} onChange={(e) => setNoticeModal({ ...noticeModal, formRef: e.target.value })} placeholder="ASMT-10 / DRC-01" className="border rounded p-2 font-bold" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">DIN / Reference No</span>
                <input value={noticeModal.refNo} onChange={(e) => setNoticeModal({ ...noticeModal, refNo: e.target.value })} className="border rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Reply Due Date</span>
                <input type="date" value={noticeModal.dueDate} onChange={(e) => setNoticeModal({ ...noticeModal, dueDate: e.target.value })} className="border rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Demand Tax (₹)</span>
                <input type="number" value={noticeModal.demandTax} onChange={(e) => setNoticeModal({ ...noticeModal, demandTax: Number(e.target.value) || 0 })} className="border rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Interest + Penalty (₹)</span>
                <input type="number" value={noticeModal.demandInterest} onChange={(e) => setNoticeModal({ ...noticeModal, demandInterest: Number(e.target.value) || 0 })} className="border rounded p-2 font-mono" />
              </label>
              <div className="col-span-2 flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setNoticeModal(null)} className="px-4 py-1.5 border rounded cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#0f2145] text-white font-bold rounded cursor-pointer">Save Notice</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
