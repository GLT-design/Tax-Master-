import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  FvuProcessingRecord,
  FvuProcessingStatus,
  QuarterKey,
} from '../types';
import {
  FYS,
  QK,
  ayOf,
  fmtD,
  getDualActSectionCodes,
  is2025Act,
  normalizeTdsFormName,
} from '../utils/tds';
import { parseAndValidateNsdlTxt } from '../utils/parsers';
import { aiAuditAnomalies } from '../utils/sync';
import {
  ChallanAnalysisRow,
  DeducteeBreakupRow,
  TDS_REPORT_DEFINITIONS,
  TdsReconFilters,
  TdsReportType,
  analyzeTdsWorkspace,
  buildTdsReportPayload,
  exportTdsReportCsv,
  exportTdsReportExcel,
  exportTdsReportPdf,
} from '../utils/tdsReconciliation';
import { useUiFeedback } from './UiFeedback';
import { decodeTextBufferSmart, unpackSuiteFiles } from '../utils/suiteUploadKit';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  History,
  Layers,
  Printer,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';

export type FvuModuleSection = 'upload' | 'challans' | 'recon' | 'deductees' | 'reports';

interface TdsFvuReconciliationModuleProps {
  state: AppState;
  activeSection: FvuModuleSection;
  onChangeSection: (section: FvuModuleSection) => void;
  selectedFvuId: string;
  onSelectFvuId: (id: string) => void;
  onUploadFvuFile: (
    file: File,
    options: {
      mode: 'replace' | 'merge' | 'reimport';
      replacesId?: string;
      targetQuarter?: QuarterKey;
      targetFy?: string;
      targetCode?: string;
    }
  ) => Promise<FvuProcessingRecord>;
  onUploadFvuBatchAtomic?: (
    items: Array<{
      file: File;
      text: string;
      bytes?: Uint8Array;
      options: {
        mode: 'replace' | 'merge' | 'reimport';
        replacesId?: string;
        targetQuarter?: QuarterKey;
        targetFy?: string;
        targetCode?: string;
      };
    }>,
    postUploadDest: 'filing' | 'challans' | 'recon' | 'deductees' | 'stay'
  ) => Promise<{
    records: FvuProcessingRecord[];
    lastSyncedTarget: { id: string; code: string; q: QuarterKey; fy: string; form: string } | null;
  }>;
  onSyncBatchToFiling: (
    fvu: FvuProcessingRecord,
    target: { code: string; fy: string; q: QuarterKey; mode: 'replace' | 'merge' }
  ) => { id: string; code: string; q: QuarterKey; fy: string; form: string } | null;
  onDeleteFvuRecord?: (id: string) => void;
  onSelectQuarter: (q: QuarterKey) => void;
  onNavigateToFiling: (q: QuarterKey, clientId?: string, form?: string, recordId?: string, fy?: string) => void;
  onOpenPrintPreviewReport: (reportType: TdsReportType, filters?: TdsReconFilters) => void;
  onOpenLdcManager?: (pan?: string, section?: string) => void;
}

export const TdsFvuReconciliationModule: React.FC<TdsFvuReconciliationModuleProps> = ({
  state,
  activeSection,
  onChangeSection,
  selectedFvuId,
  onSelectFvuId,
  onUploadFvuFile,
  onUploadFvuBatchAtomic,
  onSyncBatchToFiling,
  onDeleteFvuRecord,
  onSelectQuarter,
  onNavigateToFiling,
  onOpenPrintPreviewReport,
  onOpenLdcManager,
}) => {
  const { notify } = useUiFeedback();
  const { ui, deductors } = state;
  const fvuRecords = state.fvuRecords || [];
  const fvuInputRef = useRef<HTMLInputElement>(null);

  // Shared strict scope filters (for Challans, Recon, Deductees, Reports)
  const [scopeFy, setScopeFy] = useState<string>(ui.fy);
  const [scopeQuarter, setScopeQuarter] = useState<QuarterKey | 'ALL'>('ALL');
  const [scopeForm, setScopeForm] = useState<string>('ALL');
  const [scopeClient, setScopeClient] = useState<string>(ui.client || '');

  useEffect(() => {
    setScopeFy(ui.fy);
  }, [ui.fy]);

  useEffect(() => {
    setScopeClient(ui.client || '');
  }, [ui.client]);

  // Upload & Re-Import workflow state
  const [uploadMode, setUploadMode] = useState<'replace' | 'merge' | 'reimport'>('merge');
  const [postUploadDestination, setPostUploadDestination] = useState<
    'filing' | 'challans' | 'recon' | 'deductees' | 'stay'
  >('filing');
  const [reimportTargetId, setReimportTargetId] = useState<string>('');
  const [dragOver, setDragOver] = useState(false);
  const [liveStatus, setLiveStatus] = useState<{
    status: FvuProcessingStatus;
    fileName: string;
    detail: string;
  } | null>(null);
  const [pendingReplaceFiles, setPendingReplaceFiles] = useState<File[] | null>(null);
  const [fvuPreviewSubTab, setFvuPreviewSubTab] = useState<'deductees' | 'challans' | 'issues' | 'discrepancies' | 'rejected' | 'raw' | 'history'>('deductees');
  const [batchSearch, setBatchSearch] = useState('');
  const [batchPage, setBatchPage] = useState(1);
  const [batchPageSize, setBatchPageSize] = useState(50);
  const [rawPage, setRawPage] = useState(1);
  const [rawPageSize, setRawPageSize] = useState(100);
  const [challanTabPage, setChallanTabPage] = useState(1);
  const [discTabPage, setDiscTabPage] = useState(1);
  const [dedTabPage, setDedTabPage] = useState(1);
  const [dedTabPageSize, setDedTabPageSize] = useState(50);
  const [reportTabPage, setReportTabPage] = useState(1);

  // Batch-to-Filing target controls
  const [syncDeductor, setSyncDeductor] = useState<string>(ui.client || deductors[0]?.code || '');
  const [syncQuarter, setSyncQuarter] = useState<QuarterKey>(ui.qtab || 'Q1');
  const [syncFy, setSyncFy] = useState<string>(ui.fy);
  const [syncMode, setSyncMode] = useState<'replace' | 'merge'>('replace');
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);
  const [syncBanner, setSyncBanner] = useState<{
    type: 'success' | 'error';
    text: string;
    target?: { id: string; code: string; q: QuarterKey; fy: string; form: string };
  } | null>(null);

  // AI Audit
  const [aiAuditBusy, setAiAuditBusy] = useState(false);
  const [aiAuditResult, setAiAuditResult] = useState<{
    risk: string;
    summary: string;
    findings: Array<{ title: string; severity: string; recommendation: string }>;
  } | null>(null);

  // Challan drilldown modal
  const [cinSearch, setCinSearch] = useState('');
  const [selectedChallanModal, setSelectedChallanModal] = useState<ChallanAnalysisRow | null>(null);

  // Recon Discrepancy category filter
  const [discCategoryFilter, setDiscCategoryFilter] = useState<string>('ALL');

  // Deductee Breakup controls
  const [dedSearch, setDedSearch] = useState('');
  const [dedFlagFilter, setDedFlagFilter] = useState<string>('ALL');
  const [dedSortBy, setDedSortBy] = useState<'name' | 'pan' | 'amountPaid' | 'tdsAmount' | 'paymentDate'>('name');
  const [dedSortDir, setDedSortDir] = useState<'asc' | 'desc'>('asc');
  const [dedGroupBy, setDedGroupBy] = useState<'none' | 'quarter' | 'section' | 'challan' | 'pan'>('none');
  const [selectedDeducteeModal, setSelectedDeducteeModal] = useState<DeducteeBreakupRow | null>(null);

  // Reports controls
  const [activeReportType, setActiveReportType] = useState<TdsReportType>('fy_summary');
  const [reportCinFilter, setReportCinFilter] = useState('');
  const [reportDedFilter, setReportDedFilter] = useState('');

  // Resolve active uploaded FVU batch
  const selectedFvuRaw = useMemo(
    () => fvuRecords.find((f) => f.id === selectedFvuId) || fvuRecords[0] || null,
    [fvuRecords, selectedFvuId]
  );

  const resolvedFvu = useMemo(() => {
    if (!selectedFvuRaw) return null;
    if (
      selectedFvuRaw.parsedChallans &&
      selectedFvuRaw.parsedDeductees &&
      selectedFvuRaw.parsedBatch?.normalizedForm
    ) {
      return selectedFvuRaw;
    }
    if (selectedFvuRaw.rawText) {
      const reparsed = parseAndValidateNsdlTxt(
        selectedFvuRaw.rawText,
        selectedFvuRaw.fileName,
        selectedFvuRaw.fy || ui.fy,
        ui.yearMode || 'fy'
      );
      return {
        ...selectedFvuRaw,
        ...reparsed,
        id: selectedFvuRaw.id,
        timestamp: selectedFvuRaw.timestamp,
        code: selectedFvuRaw.code,
        processingStatus: selectedFvuRaw.processingStatus,
        importMode: selectedFvuRaw.importMode,
        replacedRecordId: selectedFvuRaw.replacedRecordId,
      };
    }
    return selectedFvuRaw;
  }, [selectedFvuRaw, ui.fy, ui.yearMode]);

  useEffect(() => {
    if (!resolvedFvu) return;
    const matched =
      (resolvedFvu.tan && deductors.find((d) => (d.tan || '').toUpperCase() === resolvedFvu.tan.toUpperCase())) ||
      deductors.find((d) => d.code === (resolvedFvu.targetCode || resolvedFvu.code || ui.client)) ||
      deductors[0];
    setSyncDeductor(matched?.code || ui.client || '');
    setSyncQuarter(
      (QK.includes((resolvedFvu.targetQuarter || resolvedFvu.quarter) as QuarterKey)
        ? resolvedFvu.targetQuarter || resolvedFvu.quarter
        : ui.qtab) as QuarterKey
    );
    setSyncFy(resolvedFvu.targetFy || resolvedFvu.fy || ui.fy);
  }, [resolvedFvu?.id]);

  // Unified strictly quarter-isolated & FY-isolated analysis engine
  const reconFilters: TdsReconFilters = useMemo(
    () => ({
      fy: scopeFy,
      quarter: scopeQuarter,
      form: scopeForm,
      clientCode: scopeClient || undefined,
    }),
    [scopeFy, scopeQuarter, scopeForm, scopeClient]
  );

  const analysis = useMemo(() => analyzeTdsWorkspace(state, reconFilters), [state, reconFilters]);

  const reportPayload = useMemo(
    () =>
      buildTdsReportPayload(activeReportType, state, {
        ...reconFilters,
        challanCin: reportCinFilter,
        deducteeQuery: reportDedFilter,
      }),
    [activeReportType, state, reconFilters, reportCinFilter, reportDedFilter]
  );

  const executeFileUpload = async (rawFiles: File[], confirmedReplace = false) => {
    if (rawFiles.length === 0) return;

    const { items: unpackedItems, skipped } = await unpackSuiteFiles(rawFiles, {
      allowedExtensions: ['txt', 'fvu', 'csv'],
      unpackZip: true,
    });
    for (const s of skipped) {
      notify(`Skipped ${s.fileName}`, 'warning', s.reason);
    }
    const files = unpackedItems.map((it) => it.file);
    if (files.length === 0) return;

    const shouldAskReplaceConfirm =
      !confirmedReplace &&
      (uploadMode === 'replace' || uploadMode === 'reimport') &&
      fvuRecords.length > 0;

    if (shouldAskReplaceConfirm) {
      setPendingReplaceFiles(files);
      return;
    }

    let lastSyncedTarget: { id: string; code: string; q: QuarterKey; fy: string; form: string } | null = null;
    let lastRec: FvuProcessingRecord | null = null;

    if (onUploadFvuBatchAtomic) {
      setLiveStatus({
        status: 'Processing',
        fileName: files.map((f) => f.name).join(', '),
        detail: `Parsing ${files.length} file(s), validating TAN/PAN, Challan No, CIN & Act 1961/2025 sections...`,
      });
      const batchItems = await Promise.all(
        unpackedItems.map(async (it) => ({
          file: it.file,
          text: decodeTextBufferSmart(it.bytes),
          bytes: it.bytes,
          options: {
            mode: uploadMode,
            replacesId: uploadMode === 'reimport' ? reimportTargetId || resolvedFvu?.id : undefined,
            targetQuarter: scopeQuarter !== 'ALL' ? scopeQuarter : undefined,
            targetFy: scopeFy !== 'ALL' ? scopeFy : undefined,
            targetCode: scopeClient || undefined,
          },
        }))
      );
      const outcome = await onUploadFvuBatchAtomic(batchItems, postUploadDestination);
      lastRec = outcome.records[outcome.records.length - 1] || null;
      lastSyncedTarget = outcome.lastSyncedTarget;

      if (lastRec) {
        const finalStatus: FvuProcessingStatus =
          lastRec.errorCount > 0
            ? 'Validation Failed'
            : uploadMode === 'reimport'
            ? 'Re-imported'
            : 'Successfully Imported';
        setLiveStatus({
          status: finalStatus,
          fileName: lastRec.fileName,
          detail: `${lastRec.form} · ${lastRec.quarter} · FY ${lastRec.fy} — ${lastRec.challanCount} Challan(s), ${lastRec.deducteeCount} Deductee(s), Total TDS Rs. ${lastRec.totalTds.toLocaleString('en-IN')}.`,
        });
        onSelectFvuId(lastRec.id);
        setReimportTargetId('');
        const shortForm = normalizeTdsFormName(lastRec.form).replace(/.*\(([^)]+)\).*/, '$1');
        setScopeFy(lastSyncedTarget?.fy || lastRec.targetFy || lastRec.fy || ui.fy);
        setScopeQuarter((lastSyncedTarget?.q || lastRec.targetQuarter || lastRec.quarter) as QuarterKey);
        setScopeForm(shortForm || 'ALL');
        const nextClientVal = lastSyncedTarget?.code || lastRec.targetCode || lastRec.code || '';
        if (nextClientVal) {
          setScopeClient(nextClientVal);
        }
      }

      if (lastSyncedTarget) {
        setSyncBanner({
          type: 'success',
          text: `Auto-synced ${lastRec?.challanCount || 0} Challan(s) and ${lastRec?.deducteeCount || 0} Deductee(s) into ${lastSyncedTarget.form} (${lastSyncedTarget.q} · FY ${lastSyncedTarget.fy}) for ${lastSyncedTarget.code}.`,
          target: lastSyncedTarget,
        });
        notify(
          'Batch Imported & Synced',
          'success',
          postUploadDestination === 'filing'
            ? `Routed to ${lastSyncedTarget.form} (${lastSyncedTarget.q} · FY ${lastSyncedTarget.fy}) for ${lastSyncedTarget.code}.`
            : postUploadDestination === 'stay'
            ? `Synced to ${lastSyncedTarget.form} (${lastSyncedTarget.q} · FY ${lastSyncedTarget.fy}).`
            : `Opened ${postUploadDestination === 'challans' ? 'Challan CIN Mapping' : postUploadDestination === 'recon' ? 'Quarterly Reconciliation' : 'Deductee-Wise Breakup'} for ${lastSyncedTarget.q} · ${lastSyncedTarget.form}.`
        );
      } else if (lastRec && (lastRec.challanCount > 0 || lastRec.deducteeCount > 0)) {
        setSyncBanner({
          type: 'error',
          text: 'File parsed, but no matching Deductor profile was found to commit automatically. Select a Target Deductor below and click Commit Batch.',
        });
      }
      return;
    }

    for (const f of files) {
      setLiveStatus({
        status: 'Uploaded',
        fileName: f.name,
        detail: `File received (${Math.max(1, Math.round(f.size / 1024))} KB). Queued for RPU / FVU / CSV parser...`,
      });
      await new Promise((r) => setTimeout(r, 80));
      setLiveStatus({
        status: 'Processing',
        fileName: f.name,
        detail: 'Validating FH/BH/CD/DD or CSV records, TAN/PAN, Challan No, CIN & Act 1961/2025 sections...',
      });
      const rec = await onUploadFvuFile(f, {
        mode: uploadMode,
        replacesId: uploadMode === 'reimport' ? reimportTargetId || resolvedFvu?.id : undefined,
        targetQuarter: scopeQuarter !== 'ALL' ? scopeQuarter : undefined,
        targetFy: scopeFy !== 'ALL' ? scopeFy : undefined,
        targetCode: scopeClient || undefined,
      });
      const finalStatus: FvuProcessingStatus =
        rec.errorCount > 0
          ? 'Validation Failed'
          : uploadMode === 'reimport'
          ? 'Re-imported'
          : 'Successfully Imported';
      setLiveStatus({
        status: finalStatus,
        fileName: f.name,
        detail: `${rec.form} · ${rec.quarter} · FY ${rec.fy} — ${rec.challanCount} Challan(s), ${rec.deducteeCount} Deductee(s), Total TDS Rs. ${rec.totalTds.toLocaleString('en-IN')}.`,
      });
      onSelectFvuId(rec.id);
      setReimportTargetId('');
      lastRec = rec;

      const resolvedQ = (QK.includes((rec.targetQuarter || rec.quarter) as QuarterKey)
        ? rec.targetQuarter || rec.quarter
        : ui.qtab) as QuarterKey;
      const resolvedFy = rec.targetFy || rec.fy || ui.fy;
      const matchedDedObj =
        (rec.tan && deductors.find((d) => (d.tan || '').toUpperCase() === rec.tan.toUpperCase())) ||
        deductors.find((d) => d.code === (rec.targetCode || rec.code || scopeClient || ui.client)) ||
        deductors[0];
      const resolvedCode = matchedDedObj?.code || scopeClient || ui.client || '';
      const shortForm = normalizeTdsFormName(rec.form).replace(/.*\(([^)]+)\).*/, '$1');

      setScopeFy(resolvedFy);
      setScopeQuarter(resolvedQ);
      setScopeForm(shortForm || 'ALL');
      if (resolvedCode) setScopeClient(resolvedCode);

      if ((rec.challanCount > 0 || rec.deducteeCount > 0) && (resolvedCode || rec.tan || rec.parsedBatch?.deductorName)) {
        const synced = onSyncBatchToFiling(rec, {
          code: resolvedCode,
          fy: resolvedFy,
          q: resolvedQ,
          mode: uploadMode === 'merge' ? 'merge' : 'replace',
        });
        if (synced) {
          lastSyncedTarget = synced;
        }
      }
    }

    if (lastSyncedTarget) {
      setSyncBanner({
        type: 'success',
        text: `Auto-synced ${lastRec?.challanCount || 0} Challan(s) and ${lastRec?.deducteeCount || 0} Deductee(s) into ${lastSyncedTarget.form} (${lastSyncedTarget.q} · FY ${lastSyncedTarget.fy}) for ${lastSyncedTarget.code}.`,
        target: lastSyncedTarget,
      });

      if (postUploadDestination === 'filing') {
        notify(
          'Batch Imported & Synced',
          'success',
          `Routed to ${lastSyncedTarget.form} (${lastSyncedTarget.q} · FY ${lastSyncedTarget.fy}) for ${lastSyncedTarget.code}.`
        );
        onNavigateToFiling(
          lastSyncedTarget.q,
          lastSyncedTarget.code,
          lastSyncedTarget.form,
          lastSyncedTarget.id,
          lastSyncedTarget.fy
        );
      } else if (postUploadDestination !== 'stay') {
        notify(
          'Batch Imported & Synced',
          'success',
          `Opened ${postUploadDestination === 'challans' ? 'Challan CIN Mapping' : postUploadDestination === 'recon' ? 'Quarterly Reconciliation' : 'Deductee-Wise Breakup'} for ${lastSyncedTarget.q} · ${lastSyncedTarget.form}.`
        );
        onChangeSection(postUploadDestination);
      }
    } else if (lastRec && (lastRec.challanCount > 0 || lastRec.deducteeCount > 0)) {
      setSyncBanner({
        type: 'error',
        text: 'File parsed, but no matching Deductor profile was found to commit automatically. Select a Target Deductor below and click Commit Batch.',
      });
    }
  };

  // Filtered Challan rows (Challan tab)
  const visibleChallans = useMemo(() => {
    const q = cinSearch.trim().toLowerCase();
    if (!q) return analysis.challanRows;
    return analysis.challanRows.filter((c) =>
      [c.cin, c.bsrCode, c.challanNo, c.section, c.quarter, c.form, c.reconFlag, c.clientCode]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [analysis.challanRows, cinSearch]);

  // Filtered Discrepancies (Recon tab)
  const visibleDiscrepancies = useMemo(() => {
    if (discCategoryFilter === 'ALL') return analysis.discrepancies;
    return analysis.discrepancies.filter((d) => d.category === discCategoryFilter);
  }, [analysis.discrepancies, discCategoryFilter]);

  // Filtered & Sorted & Grouped Deductee Breakup (Deductees tab)
  const visibleDeductees = useMemo(() => {
    const q = dedSearch.trim().toLowerCase();
    const list = analysis.deducteeRows.filter((d) => {
      if (dedFlagFilter === 'EXCEPTIONS' && d.discrepancyFlags.length === 0) return false;
      if (dedFlagFilter !== 'ALL' && dedFlagFilter !== 'EXCEPTIONS' && !d.discrepancyFlags.includes(dedFlagFilter)) {
        return false;
      }
      if (!q) return true;
      return [d.name, d.pan, d.section, d.cin, d.challanNo, d.quarter, d.fy, d.form, d.clientCode, d.filingStatus]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (dedSortBy === 'amountPaid') cmp = a.amountPaid - b.amountPaid;
      else if (dedSortBy === 'tdsAmount') cmp = a.tdsAmount - b.tdsAmount;
      else if (dedSortBy === 'pan') cmp = a.pan.localeCompare(b.pan);
      else if (dedSortBy === 'paymentDate') cmp = a.paymentDate.localeCompare(b.paymentDate);
      else cmp = a.name.localeCompare(b.name);
      return dedSortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [analysis.deducteeRows, dedSearch, dedFlagFilter, dedSortBy, dedSortDir]);

  const groupedDeductees = useMemo(() => {
    if (dedGroupBy === 'none') return [{ groupLabel: '', rows: visibleDeductees }];
    const map = new Map<string, DeducteeBreakupRow[]>();
    visibleDeductees.forEach((r) => {
      const k =
        dedGroupBy === 'quarter'
          ? `${r.quarter} (FY ${r.fy})`
          : dedGroupBy === 'section'
          ? `Section ${r.section}`
          : dedGroupBy === 'challan'
          ? `CIN ${r.cin}`
          : `${r.pan} — ${r.name}`;
      const arr = map.get(k) || [];
      arr.push(r);
      map.set(k, arr);
    });
    return Array.from(map.entries()).map(([groupLabel, rows]) => ({ groupLabel, rows }));
  }, [visibleDeductees, dedGroupBy]);

  // Audit logs for TDS suite
  const tdsAuditTrail = useMemo(
    () =>
      (state.auditLogs || [])
        .filter((l) => /fvu|txt|tds|filing|recon|challan/i.test(`${l.module} ${l.summary}`))
        .slice(0, 60),
    [state.auditLogs]
  );

  // Batch preview rows inside Upload tab (memoized + O(1) challan map + client pagination across 10,000+ rows)
  const batchChallans = resolvedFvu?.parsedChallans || [];
  const batchDeductees = resolvedFvu?.parsedDeductees || [];
  const batchIssues = resolvedFvu?.issues || [];
  const batchRejected = resolvedFvu?.rejectedRecords || [];
  const batchDiscrepancies = resolvedFvu?.sourceDiscrepancies || [];
  const batchReconSummary = resolvedFvu?.reconciliationSummary;
  const batchRawLines = useMemo(
    () => (resolvedFvu?.rawText || '').split(/\r?\n/).filter((l) => l.trim().length > 0),
    [resolvedFvu?.rawText]
  );
  const batchChallanBySrNo = useMemo(() => {
    const m = new Map<number, (typeof batchChallans)[number]>();
    for (const c of batchChallans) m.set(c.srNo, c);
    return m;
  }, [batchChallans]);
  const normalizedBatchForm = resolvedFvu?.parsedBatch?.normalizedForm || normalizeTdsFormName(resolvedFvu?.form);
  const bq = batchSearch.trim().toLowerCase();
  const filteredBatchDeductees = useMemo(
    () =>
      !bq
        ? batchDeductees
        : batchDeductees.filter((d) =>
            [d.pan, d.name, d.section, d.challanNoRef || '', d.deductionFlag || '', d.certNo || '', d.paymentDate || '']
              .join(' ')
              .toLowerCase()
              .includes(bq)
          ),
    [batchDeductees, bq]
  );
  const filteredBatchChallans = useMemo(
    () =>
      !bq
        ? batchChallans
        : batchChallans.filter((c) =>
            [c.challanNo, c.bsrCode, c.section, c.depositDate].join(' ').toLowerCase().includes(bq)
          ),
    [batchChallans, bq]
  );

  useEffect(() => {
    setBatchPage(1);
    setRawPage(1);
  }, [resolvedFvu?.id, bq, fvuPreviewSubTab]);

  useEffect(() => {
    setChallanTabPage(1);
    setDiscTabPage(1);
    setDedTabPage(1);
  }, [scopeFy, scopeQuarter, scopeForm, scopeClient, cinSearch, discCategoryFilter, dedSearch, dedFlagFilter]);

  useEffect(() => {
    setReportTabPage(1);
  }, [activeReportType, reportCinFilter, reportDedFilter, scopeFy, scopeQuarter, scopeForm, scopeClient]);

  const batchDedTotalPages = Math.max(1, Math.ceil(filteredBatchDeductees.length / batchPageSize));
  const safeBatchDedPage = Math.min(batchPage, batchDedTotalPages);
  const pagedBatchDeductees = useMemo(() => {
    const start = (safeBatchDedPage - 1) * batchPageSize;
    return filteredBatchDeductees.slice(start, start + batchPageSize);
  }, [filteredBatchDeductees, safeBatchDedPage, batchPageSize]);

  const batchRawTotalPages = Math.max(1, Math.ceil(batchRawLines.length / rawPageSize));
  const safeRawPage = Math.min(rawPage, batchRawTotalPages);
  const pagedBatchRawLines = useMemo(() => {
    const start = (safeRawPage - 1) * rawPageSize;
    return batchRawLines.slice(start, start + rawPageSize);
  }, [batchRawLines, safeRawPage, rawPageSize]);

  const pagedVisibleChallans = useMemo(() => {
    const start = (challanTabPage - 1) * 50;
    return visibleChallans.slice(start, start + 50);
  }, [visibleChallans, challanTabPage]);

  const pagedVisibleDiscrepancies = useMemo(() => {
    const start = (discTabPage - 1) * 50;
    return visibleDiscrepancies.slice(start, start + 50);
  }, [visibleDiscrepancies, discTabPage]);

  const dedTabTotalPages = Math.max(1, Math.ceil(visibleDeductees.length / dedTabPageSize));
  const safeDedTabPage = Math.min(dedTabPage, dedTabTotalPages);
  const pagedGroupedDeductees = useMemo(() => {
    const start = (safeDedTabPage - 1) * dedTabPageSize;
    const pageRows = visibleDeductees.slice(start, start + dedTabPageSize);
    if (dedGroupBy === 'none') return [{ groupLabel: '', rows: pageRows }];
    const map = new Map<string, DeducteeBreakupRow[]>();
    pageRows.forEach((r) => {
      const k =
        dedGroupBy === 'quarter'
          ? `${r.quarter} (FY ${r.fy})`
          : dedGroupBy === 'section'
          ? `Section ${r.section}`
          : dedGroupBy === 'challan'
          ? `CIN ${r.cin}`
          : `${r.pan} — ${r.name}`;
      const arr = map.get(k) || [];
      arr.push(r);
      map.set(k, arr);
    });
    return Array.from(map.entries()).map(([groupLabel, rows]) => ({ groupLabel, rows }));
  }, [visibleDeductees, safeDedTabPage, dedTabPageSize, dedGroupBy]);

  const pagedReportRows = useMemo(() => {
    const start = (reportTabPage - 1) * 100;
    return reportPayload.rows.slice(start, start + 100);
  }, [reportPayload.rows, reportTabPage]);

  const renderPaginationControls = (
    page: number,
    totalItems: number,
    pageSize: number,
    onPageChange: (next: number) => void,
    onPageSizeChange?: (nextSize: number) => void,
    itemLabel = 'records'
  ) => {
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const fromIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
    const toIdx = Math.min(safePage * pageSize, totalItems);
    return (
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
          Showing <strong>{fromIdx.toLocaleString('en-IN')}–{toIdx.toLocaleString('en-IN')}</strong> of{' '}
          <strong>{totalItems.toLocaleString('en-IN')}</strong> {itemLabel}
        </span>
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          {onPageSizeChange && (
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={250}>250 / page</option>
            </select>
          )}
          <button type="button" disabled={safePage <= 1} onClick={() => onPageChange(1)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer">First</button>
          <button type="button" disabled={safePage <= 1} onClick={() => onPageChange(safePage - 1)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer">Prev</button>
          <span className="px-2 font-bold">Page {safePage} / {totalPages}</span>
          <button type="button" disabled={safePage >= totalPages} onClick={() => onPageChange(safePage + 1)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer">Next</button>
          <button type="button" disabled={safePage >= totalPages} onClick={() => onPageChange(totalPages)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer">Last</button>
        </div>
      </div>
    );
  };

  const performSyncToFiling = (confirmedReplace = false) => {
    if (!resolvedFvu) return;
    const existingFiling = state.records.find(
      (r) =>
        r.code === syncDeductor &&
        r.fy === syncFy &&
        r.q === syncQuarter &&
        (r.form === normalizedBatchForm || r.form.includes(resolvedFvu.form)) &&
        ((r.challans?.length || 0) > 0 || (r.deductees?.length || 0) > 0)
    );
    if (!confirmedReplace && syncMode === 'replace' && existingFiling) {
      setSyncConfirmOpen(true);
      return;
    }
    const target = onSyncBatchToFiling(resolvedFvu, {
      code: syncDeductor,
      fy: syncFy,
      q: syncQuarter,
      mode: syncMode,
    });
    if (!target) {
      setSyncBanner({
        type: 'error',
        text: 'Select a valid Deductor before syncing this batch to quarterly filings.',
      });
      return;
    }
    onSelectQuarter(syncQuarter);
    setSyncBanner({
      type: 'success',
      text: `Synced ${batchChallans.length} Challan(s) and ${batchDeductees.length} Deductee(s) into ${target.form} (${target.q} · FY ${target.fy}) for ${target.code}.`,
      target,
    });
  };

  const statusTone = (status?: FvuProcessingStatus) => {
    if (status === 'Successfully Imported' || status === 'Re-imported') {
      return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300';
    }
    if (status === 'Validation Failed') {
      return 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-[#f5d061]';
    }
    if (status === 'Processing' || status === 'Uploaded') {
      return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300';
    }
    return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
  };

  return (
    <div className="space-y-4">
      {/* Top FVU / Reconciliation Section Switcher */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { id: 'upload' as FvuModuleSection, label: '1. RPU / FVU Upload & Re-Import', count: fvuRecords.length, icon: <Upload className="w-3.5 h-3.5" /> },
            { id: 'challans' as FvuModuleSection, label: '2. Challan CIN Mapping', count: analysis.totals.challanCount, icon: <FileCheck2 className="w-3.5 h-3.5" /> },
            { id: 'recon' as FvuModuleSection, label: '3. Quarterly Reconciliation (Q1–Q4)', count: analysis.discrepancies.length, icon: <Scale className="w-3.5 h-3.5" /> },
            { id: 'deductees' as FvuModuleSection, label: '4. Deductee-Wise Breakup', count: analysis.totals.deducteeCount, icon: <Users className="w-3.5 h-3.5" /> },
            { id: 'reports' as FvuModuleSection, label: '5. TDS Reports, Print & Export', count: TDS_REPORT_DEFINITIONS.length, icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
          ].map((tab) => {
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition whitespace-nowrap ${
                  active
                    ? 'bg-[#0f2145] text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-700'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Strict Scope Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Filter className="w-3.5 h-3.5 text-[#0f2145] dark:text-amber-400 shrink-0" />
          <select
            value={scopeFy}
            onChange={(e) => setScopeFy(e.target.value)}
            className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-800 dark:text-slate-100"
            title="Filter by Financial Year"
          >
            {FYS.map((f) => (
              <option key={f} value={f}>FY {f}</option>
            ))}
            <option value="ALL">All FYs</option>
          </select>

          <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800">
            {(['ALL', ...QK] as const).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setScopeQuarter(q)}
                className={`px-2 py-1 font-bold text-[11px] cursor-pointer ${
                  scopeQuarter === q
                    ? 'bg-[#0f2145] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {q === 'ALL' ? 'All Qtr' : q}
              </button>
            ))}
          </div>

          <select
            value={scopeForm}
            onChange={(e) => setScopeForm(e.target.value)}
            className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">All Forms (24Q–27EQ)</option>
            <option value="24Q">Form 24Q (Salary)</option>
            <option value="26Q">Form 26Q (Non-Salary)</option>
            <option value="27Q">Form 27Q (Non-Res)</option>
            <option value="27EQ">Form 27EQ (TCS)</option>
          </select>

          <select
            value={scopeClient}
            onChange={(e) => setScopeClient(e.target.value)}
            className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-800 dark:text-slate-100 max-w-[175px]"
          >
            <option value="">All Deductors ({deductors.length})</option>
            {deductors.map((d) => (
              <option key={d.code} value={d.code}>{d.code} · {d.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SECTION 1: RPU / FVU UPLOAD, RE-IMPORT & BATCH VIEWER     */}
      {/* ========================================================= */}
      {activeSection === 'upload' && (
        <div className="space-y-5">
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl p-3.5 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong>Statutory FVU &amp; Quarter Isolation Guard:</strong> Uploaded <code>.txt</code> / <code>.fvu</code> / <code>.csv</code> RPU batches are strictly auto-classified by FY, Quarter (Q1–Q4), Form Type (24Q/26Q/27Q/27EQ), Challans (CD), and Deductees (DD) without mixing across quarters or financial years. Official cryptographic <code>.fvu</code> signing runs via the external Protean Java FVU utility.
            </div>
          </div>

          {liveStatus && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`px-2.5 py-1 rounded font-bold shrink-0 ${statusTone(liveStatus.status)}`}>
                  {liveStatus.status}
                </span>
                <div className="min-w-0">
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100 truncate">{liveStatus.fileName}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">{liveStatus.detail}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLiveStatus(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {syncBanner && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
                syncBanner.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-slate-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {syncBanner.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
                <span>{syncBanner.text}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {syncBanner.target && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateToFiling(
                        syncBanner.target!.q,
                        syncBanner.target!.code,
                        syncBanner.target!.form,
                        syncBanner.target!.id,
                        syncBanner.target!.fy
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                  >
                    <span>Open {syncBanner.target.q} Filing Record</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fvuInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#0f2145] dark:text-amber-400" />
                  <span>Re-Import / Upload New File</span>
                </button>
              </div>
            </div>
          )}

          {/* Upload & Re-Import Workflow Card + Import History */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                    <Terminal className="w-4 h-4" />
                    <span>Upload / Re-Import RPU TXT · FVU · CSV</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Direct inline workflow with Replace, Append, or Revised Re-Import options &amp; audit trail.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fvuInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white text-xs font-bold cursor-pointer shadow-xs"
                >
                  <Upload className="w-3.5 h-3.5 text-[#d4af37]" />
                  <span>{fvuRecords.length > 0 ? 'Upload New / Re-Import' : 'Upload RPU / FVU'}</span>
                </button>
                <input
                  ref={fvuInputRef}
                  type="file"
                  accept=".txt,.fvu,.csv,.zip"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    e.target.value = '';
                    await executeFileUpload(files, false);
                  }}
                />
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  { id: 'replace' as const, title: 'Replace Existing', desc: 'Overwrites prior batch for quarter' },
                  { id: 'merge' as const, title: 'Append / Merge', desc: 'Adds new batch alongside existing' },
                  { id: 'reimport' as const, title: 'Re-Import Revised', desc: 'Supersedes selected historical import' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setUploadMode(m.id)}
                    className={`p-2 rounded-lg border text-left cursor-pointer transition ${
                      uploadMode === m.id
                        ? 'border-[#0f2145] bg-slate-50 dark:bg-slate-900/60 dark:bg-rose-950/30 text-[#0f2145] dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold">{m.title}</div>
                    <div className="text-[10px] opacity-80 mt-0.5">{m.desc}</div>
                  </button>
                ))}
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={async (e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const files = Array.from(e.dataTransfer.files || []).filter((f) =>
                    /\.(txt|fvu|csv)$/i.test(f.name)
                  );
                  if (files.length === 0) {
                    notify('Unsupported file', 'warning', 'Drop a .txt, .fvu, or .csv TDS/TCS RPU file.');
                    return;
                  }
                  await executeFileUpload(files, false);
                }}
                onClick={() => fvuInputRef.current?.click()}
                className={`rounded-xl border-2 border-dashed px-4 py-5 text-center cursor-pointer transition text-xs ${
                  dragOver
                    ? 'border-[#0f2145] bg-slate-50 dark:bg-slate-900/60 dark:bg-rose-950/30 text-[#0f2145] dark:text-[#f5d061]'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 hover:border-[#0f2145]/60'
                }`}
              >
                <Upload className="w-5 h-5 mx-auto mb-1.5 text-[#0f2145] dark:text-amber-400" />
                <div className="font-bold">Drop RPU .txt / .fvu / .csv file(s) here or click to browse</div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
                  Auto-detects FH/BH/CD/DD &amp; CSV columns · Maps 1961 &amp; 2025 Section Codes + Challan No · Auto-routes to destination tab
                </div>
              </div>

              {/* Post-Import Auto-Route Selector */}
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
                <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">After Upload / Re-Import:</span>
                <select
                  value={postUploadDestination}
                  onChange={(e) => setPostUploadDestination(e.target.value as any)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-800 dark:text-slate-100"
                >
                  <option value="filing">Auto-Sync &amp; Go to Filings (24Q/26Q/27Q/27EQ)</option>
                  <option value="challans">Auto-Sync &amp; Go to Challan CIN Mapping</option>
                  <option value="recon">Auto-Sync &amp; Go to Quarterly Recon</option>
                  <option value="deductees">Auto-Sync &amp; Go to Deductee Breakup</option>
                  <option value="stay">Auto-Sync &amp; Stay on Batch Inspector</option>
                </select>
              </div>
            </div>

            {/* Import History & Processing Log */}
            <div className="xl:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                  <History className="w-4 h-4" />
                  <span>Import History &amp; File Processing Status ({fvuRecords.length})</span>
                </h3>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Click row to inspect or Re-import
                </span>
              </div>

              {fvuRecords.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-800/30">
                  No RPU / FVU files uploaded yet. Upload a caret (<code>^</code>) delimited file on the left to begin.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                  {fvuRecords.map((rec) => {
                    const active = resolvedFvu?.id === rec.id;
                    const pStatus: FvuProcessingStatus =
                      rec.processingStatus ||
                      (rec.errorCount > 0 ? 'Validation Failed' : 'Successfully Imported');
                    return (
                      <div
                        key={rec.id}
                        onClick={() => onSelectFvuId(rec.id)}
                        className={`p-2.5 flex items-center justify-between gap-2 cursor-pointer transition ${
                          active ? 'bg-slate-50 dark:bg-slate-900/60 dark:bg-rose-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061] truncate max-w-[190px]">
                              {rec.fileName}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${statusTone(pStatus)}`}>
                              {pStatus}
                            </span>
                            {rec.importMode && (
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase">
                                [{rec.importMode}]
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {rec.form} · {rec.quarter} · FY {rec.fy} · TAN {rec.tan || '—'} · {rec.challanCount} CD / {rec.deducteeCount} DD · ₹ {rec.totalTds.toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(rec.importedAt || rec.timestamp).toLocaleString()}</span>
                            {rec.fileSize && <span>· {rec.fileSize}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUploadMode('reimport');
                              setReimportTargetId(rec.id);
                              fvuInputRef.current?.click();
                            }}
                            title="Re-import revised version of this file"
                            className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-[#0f2145] hover:text-white text-[10.5px] font-bold cursor-pointer"
                          >
                            Re-import
                          </button>
                          {onDeleteFvuRecord && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteFvuRecord(rec.id);
                              }}
                              title="Delete import log"
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Active Batch Inspector */}
          {resolvedFvu && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden text-xs">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#0f2145] text-white font-bold text-[10.5px]">
                        {normalizedBatchForm} · {resolvedFvu.quarter} · FY {resolvedFvu.fy}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 font-bold text-[10.5px]">
                        {resolvedFvu.statementType || 'Regular'}
                      </span>
                      <span className={`px-2 py-0.5 rounded font-bold text-[10.5px] ${statusTone(resolvedFvu.processingStatus || (resolvedFvu.errorCount === 0 ? 'Successfully Imported' : 'Validation Failed'))}`}>
                        {resolvedFvu.processingStatus || (resolvedFvu.errorCount === 0 ? 'Successfully Imported' : 'Validation Failed')}
                      </span>
                      <strong className="font-mono text-slate-900 dark:text-slate-100">{resolvedFvu.fileName}</strong>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap gap-x-4 gap-y-1">
                      <span>Deductor: <strong>{resolvedFvu.parsedBatch?.deductorName || '—'}</strong></span>
                      <span>TAN: <strong className="font-mono">{resolvedFvu.tan || '—'}</strong></span>
                      <span>PAN: <strong className="font-mono">{resolvedFvu.parsedBatch?.pan || '—'}</strong></span>
                      <span>AY: <strong className="font-mono">{resolvedFvu.parsedBatch?.ay || ayOf(resolvedFvu.fy)}</strong></span>
                      <span>Governing Act: <strong>{is2025Act(resolvedFvu.fy, 'fy') ? 'IT Act 2025' : 'IT Act 1961'}</strong></span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadMode('reimport');
                        setReimportTargetId(resolvedFvu.id);
                        fvuInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#0f2145] dark:text-amber-400" />
                      <span>Re-Import Revised File</span>
                    </button>
                    <button
                      type="button"
                      disabled={aiAuditBusy}
                      onClick={async () => {
                        setAiAuditBusy(true);
                        const snapshot = {
                          form: resolvedFvu.form,
                          fy: resolvedFvu.fy,
                          quarter: resolvedFvu.quarter,
                          challanCount: batchChallans.length,
                          deducteeCount: batchDeductees.length,
                          totalTds: resolvedFvu.totalTds,
                          totalChallan: resolvedFvu.totalChallanAmount || resolvedFvu.parsedBatch?.totalChallanAmount || 0,
                          sampleDeductees: batchDeductees.slice(0, 30),
                          issues: batchIssues.slice(0, 20),
                        };
                        const res = await aiAuditAnomalies({
                          suite: 'TDS/TCS RPU FVU Batch',
                          fy: resolvedFvu.fy || ui.fy,
                          snapshotJson: JSON.stringify(snapshot),
                        });
                        setAiAuditBusy(false);
                        if (!res.success) {
                          notify('AI Audit Error', 'error', res.error);
                          return;
                        }
                        setAiAuditResult({
                          risk: res.riskScoreLabel || 'Low',
                          summary: res.summary || '',
                          findings: res.findings || [],
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{aiAuditBusy ? 'Auditing...' : 'AI Short-Deduction Audit'}</span>
                    </button>
                  </div>
                </div>

                {/* 6 Batch KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Challans (CD)</div>
                    <div className="text-sm font-black font-mono tabular-nums">{batchChallans.length}</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Deductees (DD)</div>
                    <div className="text-sm font-black font-mono tabular-nums">{batchDeductees.length}</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Challan Deposit</div>
                    <div className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                      ₹ {(resolvedFvu.totalChallanAmount || resolvedFvu.parsedBatch?.totalChallanAmount || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Deductee TDS</div>
                    <div className="text-sm font-black font-mono text-[#0f2145] dark:text-[#f5d061] tabular-nums">
                      ₹ {(resolvedFvu.totalTds || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Unallocated Bal</div>
                    <div className="text-sm font-black font-mono tabular-nums">
                      ₹ {((resolvedFvu.totalChallanAmount || resolvedFvu.parsedBatch?.totalChallanAmount || 0) - (resolvedFvu.totalTds || 0)).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Pre-FVU Check</div>
                    <div className="text-xs font-bold mt-0.5 font-mono">
                      <span className={resolvedFvu.errorCount > 0 ? 'text-rose-600' : 'text-emerald-600'}>{resolvedFvu.errorCount} Err</span>
                      <span className="text-slate-400 mx-1">/</span>
                      <span className="text-amber-600">{resolvedFvu.warningCount} Warn</span>
                    </div>
                  </div>
                </div>

                {/* 5-Metric Post-Upload Record-Count & Source Preservation Verification */}
                <div className="bg-slate-900 text-slate-100 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px]">
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <div>
                      <span className="text-slate-400 uppercase text-[9.5px] block">1. In Source File</span>
                      <strong className="text-white">{(batchReconSummary?.totalSourceDeductees ?? batchDeductees.length).toLocaleString('en-IN')}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 uppercase text-[9.5px] block">2. Imported</span>
                      <strong className="text-emerald-400">{(batchReconSummary?.importedDeductees ?? batchDeductees.length).toLocaleString('en-IN')}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 uppercase text-[9.5px] block">3. Displayed (Filter)</span>
                      <strong className="text-sky-300">{filteredBatchDeductees.length.toLocaleString('en-IN')}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 uppercase text-[9.5px] block">4. Needs Attention</span>
                      <strong className="text-amber-300">{(batchReconSummary?.attentionCount ?? (batchIssues.length + batchDiscrepancies.length)).toLocaleString('en-IN')}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 uppercase text-[9.5px] block">5. Rejected</span>
                      <strong className={batchRejected.length > 0 ? 'text-rose-400' : 'text-slate-300'}>{(batchReconSummary?.rejectedCount ?? batchRejected.length).toLocaleString('en-IN')}</strong>
                    </div>
                  </div>
                  <div className="font-mono text-[10.5px] text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Original Source Preserved Verbatim · Lines: {(resolvedFvu.rawLineCount || batchRawLines.length).toLocaleString('en-IN')}
                      {resolvedFvu.rawChecksumSha256 ? ` · SHA/Sig: ${resolvedFvu.rawChecksumSha256.slice(0, 12)}` : ''}
                    </span>
                  </div>
                </div>

                {/* Quarter Sync Bar */}
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 p-3 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 flex-1">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Target Deductor</span>
                      <select
                        value={syncDeductor}
                        onChange={(e) => setSyncDeductor(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold min-w-[180px]"
                      >
                        {deductors.map((d) => (
                          <option key={d.code} value={d.code}>{d.code} — {d.name} ({d.tan || 'No TAN'})</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Target Quarter</span>
                      <select
                        value={syncQuarter}
                        onChange={(e) => setSyncQuarter(e.target.value as QuarterKey)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0f2145] dark:text-[#f5d061]"
                      >
                        {QK.map((q) => (
                          <option key={q} value={q}>{q}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Financial Year</span>
                      <select
                        value={syncFy}
                        onChange={(e) => setSyncFy(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-semibold"
                      >
                        {FYS.map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Sync Mode</span>
                      <select
                        value={syncMode}
                        onChange={(e) => setSyncMode(e.target.value as 'replace' | 'merge')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                      >
                        <option value="replace">Replace Existing Records</option>
                        <option value="merge">Append / Merge Records</option>
                      </select>
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => performSyncToFiling(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold cursor-pointer shadow-xs"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>Commit Batch to {syncQuarter} ({normalizedBatchForm})</span>
                  </button>
                </div>
              </div>

              {aiAuditResult && (
                <div className="mx-5 mt-4 p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2">
                  <div className="flex justify-between items-center">
                    <div className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                      <Bot className="w-4 h-4" />
                      <span>AI Short-Deduction &amp; Sec 206AA Audit (Risk: {aiAuditResult.risk})</span>
                    </div>
                    <button type="button" onClick={() => setAiAuditResult(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <p className="text-indigo-950 dark:text-indigo-100">{aiAuditResult.summary}</p>
                  <div className="space-y-1">
                    {aiAuditResult.findings.map((f, idx) => (
                      <div key={idx} className="bg-white/80 dark:bg-slate-900/70 rounded p-2 border border-indigo-100 dark:border-indigo-800">
                        <span className="font-bold text-indigo-900 dark:text-indigo-300">[{f.severity}] {f.title}:</span> {f.recommendation}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sub-tabs for active batch */}
              <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'deductees', label: `Deductees (DD) (${batchDeductees.length.toLocaleString('en-IN')})` },
                    { id: 'challans', label: `Challans (CD) (${batchChallans.length.toLocaleString('en-IN')})` },
                    { id: 'issues', label: `System Checks (${batchIssues.length})` },
                    { id: 'discrepancies', label: `Source Discrepancies (${batchDiscrepancies.length})` },
                    { id: 'rejected', label: `Rejected (${batchRejected.length})` },
                    { id: 'raw', label: `Original Source Lines (${batchRawLines.length.toLocaleString('en-IN')})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFvuPreviewSubTab(tab.id as any)}
                      className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                        fvuPreviewSubTab === tab.id
                          ? 'bg-[#0f2145] text-white shadow-xs'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {(fvuPreviewSubTab === 'deductees' || fvuPreviewSubTab === 'challans') && (
                  <input
                    type="text"
                    value={batchSearch}
                    onChange={(e) => setBatchSearch(e.target.value)}
                    placeholder="Search PAN, Name, Section, Challan, Date..."
                    className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-xs w-64"
                  />
                )}
              </div>

              {fvuPreviewSubTab === 'deductees' && (
                <div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#0f2145] text-white text-[11px] sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Line / CH</th>
                        <th className="py-2 px-3">Challan No</th>
                        <th className="py-2 px-3">PAN</th>
                        <th className="py-2 px-3">Deductee Name</th>
                        <th className="py-2 px-3">Section (1961 / 2025 Act)</th>
                        <th className="py-2 px-3 text-center">Pay Date</th>
                        <th className="py-2 px-3 text-right">Amount Paid</th>
                        <th className="py-2 px-3 text-right">Rate %</th>
                        <th className="py-2 px-3 text-right">TDS Deducted</th>
                        <th className="py-2 px-3">Flag &amp; LDC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pagedBatchDeductees.map((d, idx) => {
                        const chMatch = batchChallanBySrNo.get(d.challanSrNo);
                        const chNoLabel = d.challanNoRef || chMatch?.challanNo || `CH-${d.challanSrNo}`;
                        const dual = getDualActSectionCodes(d.section && d.section !== '—' ? d.section : chMatch?.section);
                        const isLowerMissingCert =
                          (d.deductionFlag === 'Lower (197)' || d.deductionFlag === 'Nil (197A/194C)' || d.ldcStatus === 'Not available in source') &&
                          !d.certNo;
                        return (
                          <tr key={`${d.lineNo}-${d.srNo}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                            <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">L{d.lineNo} · CH#{d.challanSrNo}</td>
                            <td className="py-2 px-3 font-mono font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">{chNoLabel}</td>
                            <td className={`py-2 px-3 font-mono font-bold ${d.panValid === false ? 'text-rose-600' : 'text-[#0f2145] dark:text-[#f5d061]'}`}>
                              {d.pan || 'PANNOTAVBL'}
                            </td>
                            <td className="py-2 px-3 font-semibold">{d.name || '—'}</td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap">
                              <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">1961: {dual.sec1961}</div>
                              <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">2025: {dual.sec2025}</div>
                            </td>
                            <td className="py-2 px-3 text-center font-mono">{d.paymentDate || '—'}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {(d.exactAmountPaid ?? d.amountPaid).toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{d.rate ? `${d.rate}%` : '—'}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              ₹ {(d.exactTdsAmount ?? d.tdsAmount).toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-3 text-[10.5px] font-semibold">
                              <div>{d.deductionFlag || 'Normal'}</div>
                              {d.certNo ? (
                                <div className="font-mono text-sky-700 dark:text-sky-300">LDC: {d.certNo}</div>
                              ) : isLowerMissingCert ? (
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="text-amber-700 dark:text-amber-300">Not available in source</span>
                                  {onOpenLdcManager && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenLdcManager(d.pan, d.section)}
                                      className="underline text-[#0f2145] dark:text-amber-200 font-bold cursor-pointer"
                                    >
                                      Link LDC
                                    </button>
                                  )}
                                </div>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredBatchDeductees.length === 0 && (
                        <tr><td colSpan={10} className="py-8 text-center text-slate-400">No deductee records found.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {renderPaginationControls(
                  safeBatchDedPage,
                  filteredBatchDeductees.length,
                  batchPageSize,
                  setBatchPage,
                  (sz) => {
                    setBatchPageSize(sz);
                    setBatchPage(1);
                  },
                  'deductee records'
                )}
                </div>
              )}

              {fvuPreviewSubTab === 'challans' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#0f2145] text-white text-[11px] sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Sr</th>
                        <th className="py-2 px-3">Challan No</th>
                        <th className="py-2 px-3">BSR Code</th>
                        <th className="py-2 px-3 text-center">Deposit Date</th>
                        <th className="py-2 px-3">Section (1961 / 2025 Act)</th>
                        <th className="py-2 px-3 text-right">TDS Amt</th>
                        <th className="py-2 px-3 text-right">Int / 234E</th>
                        <th className="py-2 px-3 text-right">Total Challan</th>
                        <th className="py-2 px-3 text-center">DD Linked</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredBatchChallans.map((c, idx) => {
                        const dual = getDualActSectionCodes(c.section);
                        return (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-800/50">
                            <td className="py-2 px-3 font-mono">#{c.srNo}</td>
                            <td className="py-2 px-3 font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">{c.challanNo || c.srNo}</td>
                            <td className="py-2 px-3 font-mono">{c.bsrCode || '—'}</td>
                            <td className="py-2 px-3 text-center font-mono">{c.depositDate || '—'}</td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap">
                              <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">1961: {dual.sec1961}</div>
                              <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">2025: {dual.sec2025}</div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {c.tdsAmount.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {(c.interest + (c.fee234e || 0)).toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">₹ {c.totalAmount.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-center font-mono font-bold">{c.deducteeCount}</td>
                          </tr>
                        );
                      })}
                      {filteredBatchChallans.length === 0 && (
                        <tr><td colSpan={9} className="py-8 text-center text-slate-400">No challan records found.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {fvuPreviewSubTab === 'issues' && (
                <div className="p-4">
                  {batchIssues.length === 0 ? (
                    <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>All structural RPU pre-checks passed! Ready for external Protean Java FVU compilation.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {batchIssues.map((iss, idx) => (
                        <div key={idx} className="p-2.5 space-y-0.5">
                          <div className="flex justify-between">
                            <span className={`font-bold ${iss.severity === 'Error' ? 'text-rose-700 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}`}>
                              Line {iss.lineNo} [{iss.recordType}] · {iss.field}
                            </span>
                            <span className="font-mono text-[10px] uppercase">{iss.severity}</span>
                          </div>
                          <div>{iss.description}</div>
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Fix: {iss.suggestedFix}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {fvuPreviewSubTab === 'discrepancies' && (
                <div className="p-4 space-y-2">
                  {batchDiscrepancies.length === 0 ? (
                    <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Zero genuine source file discrepancies detected (Original Source Totals match Parsed Totals).</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {batchDiscrepancies.slice(0, 200).map((sd, idx) => (
                        <div key={sd.id || idx} className="p-2.5 space-y-0.5">
                          <div className="flex justify-between">
                            <span className="font-bold text-amber-800 dark:text-amber-300">
                              [{sd.severity}] {sd.recordType} · {sd.field} {sd.lineNo ? `· Line ${sd.lineNo}` : ''}
                            </span>
                            <span className="font-mono text-[10.5px]">Source: {sd.sourceValue} vs Computed: {sd.interpretedValue}</span>
                          </div>
                          <div>{sd.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {fvuPreviewSubTab === 'rejected' && (
                <div className="p-4 space-y-2">
                  {batchRejected.length === 0 ? (
                    <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>0 rejected records in this uploaded source file.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {batchRejected.slice(0, 200).map((rj, idx) => (
                        <div key={idx} className="p-2.5 space-y-1">
                          <div className="font-bold text-rose-700 dark:text-rose-400">
                            Line {rj.lineNo} [{rj.recordType}] — {rj.reason}
                          </div>
                          <div className="font-mono text-[10.5px] text-slate-600 dark:text-slate-300 break-all">{rj.rawLineText}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {fvuPreviewSubTab === 'raw' && (
                <div>
                <div className="p-4 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px] space-y-1 overflow-x-auto">
                  {pagedBatchRawLines.map((ln, idx) => {
                    const absLine = (safeRawPage - 1) * rawPageSize + idx + 1;
                    return (
                      <div key={absLine} className="whitespace-pre">
                        <span className="text-slate-500 select-none mr-3">{String(absLine).padStart(5, '0')}:</span>
                        <span>{ln}</span>
                      </div>
                    );
                  })}
                  {batchRawLines.length === 0 && <div className="text-slate-400">Raw text unavailable.</div>}
                </div>
                {renderPaginationControls(
                  safeRawPage,
                  batchRawLines.length,
                  rawPageSize,
                  setRawPage,
                  (sz) => {
                    setRawPageSize(sz);
                    setRawPage(1);
                  },
                  'original source lines'
                )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION 2: CHALLAN DETAILS & QUARTER-WISE CIN MAPPING     */}
      {/* ========================================================= */}
      {activeSection === 'challans' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0f2145]">
              <div className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Challans (CD)</div>
              <div className="text-xl font-black font-mono tabular-nums mt-1">{analysis.totals.challanCount}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-emerald-600">
              <div className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Tax Deposited</div>
              <div className="text-xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                ₹ {analysis.totals.totalChallanDeposited.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#d4af37]">
              <div className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">Allocated to Deductees</div>
              <div className="text-xl font-black font-mono tabular-nums mt-1">
                ₹ {analysis.totals.totalTdsDeducted.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-sky-600">
              <div className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">Unallocated Balance</div>
              <div className={`text-xl font-black font-mono tabular-nums mt-1 ${analysis.totals.unallocatedBalance < 0 ? 'text-rose-600' : 'text-sky-700 dark:text-sky-400'}`}>
                ₹ {analysis.totals.unallocatedBalance.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-rose-600">
              <div className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">Unmatched Challans</div>
              <div className="text-xl font-black font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-1">
                {analysis.totals.unmatchedChallanCount}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
                  Quarter-Wise Challan Register &amp; OLTAS CIN Mapping ({visibleChallans.length})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Strictly mapped by FY, Quarter, Form Type &amp; CIN (BSR7-DDMMYY-CH5). Click any row to inspect linked deductees.
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={cinSearch}
                  onChange={(e) => setCinSearch(e.target.value)}
                  placeholder="Search CIN, BSR, Challan No, Section..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-64"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#0f2145] text-white text-[11px]">
                  <tr>
                    <th className="py-2 px-3">Qtr · Form</th>
                    <th className="py-2 px-3">Client / Source</th>
                    <th className="py-2 px-3">Challan No</th>
                    <th className="py-2 px-3">CIN (BSR-Date-No)</th>
                    <th className="py-2 px-3 text-center">Deposit Date</th>
                    <th className="py-2 px-3">Section (1961 / 2025)</th>
                    <th className="py-2 px-3 text-right">TDS Tax (₹)</th>
                    <th className="py-2 px-3 text-right">Int / 234E (₹)</th>
                    <th className="py-2 px-3 text-right">Total Challan (₹)</th>
                    <th className="py-2 px-3 text-right">Allocated (₹)</th>
                    <th className="py-2 px-3 text-right">Unallocated Bal (₹)</th>
                    <th className="py-2 px-3 text-center">Recon Flag</th>
                    <th className="py-2 px-3 text-center">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedVisibleChallans.map((c) => (
                    <tr key={c.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-800/50">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">{c.quarter}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="font-semibold">{c.form.replace(/.*\(([^)]+)\).*/, '$1')}</span>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{c.clientCode}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">{c.source} · {c.filingStatus}</div>
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">{c.challanNo || '—'}</td>
                      <td className="py-2 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">{c.cin}</td>
                      <td className="py-2 px-3 text-center font-mono">{fmtD(c.depositDate) || c.depositDate || '—'}</td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">1961: {c.section1961 || c.section || '—'}</div>
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">2025: {c.section2025 || '—'}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {(c.tdsAmount + c.surcharge + c.cess).toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {(c.interest + c.fee234e).toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">₹ {c.totalDeposited.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                        ₹ {c.allocatedTds.toLocaleString('en-IN')} ({c.linkedDeducteeCount})
                      </td>
                      <td className={`py-2 px-3 text-right font-mono font-bold tabular-nums ${c.unallocatedBalance < 0 ? 'text-rose-600' : 'text-slate-800 dark:text-slate-200'}`}>
                        ₹ {c.unallocatedBalance.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                            c.reconFlag === 'Matched'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : c.reconFlag === 'Over-Allocated (Short)' || c.reconFlag === 'Unmatched Challan'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-[#f5d061]'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {c.reconFlag}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedChallanModal(c)}
                          className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-[#0f2145] hover:text-white cursor-pointer"
                          title="Inspect Linked Deductees"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {visibleChallans.length === 0 && (
                    <tr>
                      <td colSpan={13} className="py-10 text-center text-slate-500 dark:text-slate-400">
                        No challan records match FY {scopeFy} / Quarter {scopeQuarter} / Form {scopeForm}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {visibleChallans.length > 50 && renderPaginationControls(challanTabPage, visibleChallans.length, 50, setChallanTabPage, undefined, 'challans')}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION 3: QUARTERLY RECONCILIATION MATRIX & EXCEPTIONS   */}
      {/* ========================================================= */}
      {activeSection === 'recon' && (
        <div className="space-y-5">
          {/* Q1–Q4 + FY Total Reconciliation Matrix */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
                  Cross-Quarter Reconciliation Matrix (Q1 · Q2 · Q3 · Q4 · FY {scopeFy})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Opening unallocated balance carries forward strictly across quarters; reconciles Challans vs Deductee TDS vs Corrections &amp; 234E/201 Adjustments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveReportType('q_recon_stmt');
                  onChangeSection('reports');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] text-slate-950 font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Export Recon Statement</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#0f2145] text-white text-[11px]">
                  <tr>
                    <th className="py-2 px-3">Quarter</th>
                    <th className="py-2 px-3 text-right">Opening Bal (₹)</th>
                    <th className="py-2 px-3 text-right">Challan Tax Additions</th>
                    <th className="py-2 px-3 text-right">Deductee TDS Booked</th>
                    <th className="py-2 px-3 text-right">Corrections Delta</th>
                    <th className="py-2 px-3 text-right">Int / 234E Adj.</th>
                    <th className="py-2 px-3 text-right">Quarter Variance</th>
                    <th className="py-2 px-3 text-right">Closing Bal (₹)</th>
                    <th className="py-2 px-3 text-center">Returns Filed</th>
                    <th className="py-2 px-3 text-center">Exceptions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {analysis.quarterMatrix.map((q) => {
                    const isTotal = q.quarter === 'FY TOTAL';
                    return (
                      <tr
                        key={q.quarter}
                        className={isTotal ? 'bg-amber-50 dark:bg-amber-950/30 font-black border-t-2 border-slate-300 dark:border-slate-700' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-800/40'}
                      >
                        <td className="py-2.5 px-3 font-bold text-[#0f2145] dark:text-amber-300">{q.quarterLabel}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">₹ {q.openingBalance.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          ₹ {q.challanDeposited.toLocaleString('en-IN')} ({q.challanCount})
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          ₹ {q.deducteeTds.toLocaleString('en-IN')} ({q.deducteeCount})
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">₹ {q.correctionsDelta.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">₹ {q.adjustmentsInterestFee.toLocaleString('en-IN')}</td>
                        <td className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${q.variance < 0 ? 'text-rose-600' : 'text-slate-800 dark:text-slate-100'}`}>
                          ₹ {q.variance.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">₹ {q.closingBalance.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 text-center font-mono">{q.filedCount} / {q.filingCount}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10.5px] ${q.discrepancyCount > 0 ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-[#f5d061]' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'}`}>
                            {q.discrepancyCount}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Discrepancy & Exception Analyzer */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/40">
              <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
                Automated Discrepancy &amp; Exception Analyzer ({visibleDiscrepancies.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'ALL',
                  'Short Deduction',
                  'Excess Deduction',
                  'Duplicate Deductee',
                  'Invalid PAN',
                  'Unmatched Challan',
                  'Over-Allocated Challan',
                  'Unallocated Balance',
                ].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setDiscCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                      discCategoryFilter === cat
                        ? 'bg-[#0f2145] text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Severity &amp; Category</th>
                    <th className="py-2 px-3">Qtr · Form</th>
                    <th className="py-2 px-3">Party / Challan &amp; Ref</th>
                    <th className="py-2 px-3 text-right">Expected (₹)</th>
                    <th className="py-2 px-3 text-right">Actual (₹)</th>
                    <th className="py-2 px-3 text-right">Diff (₹)</th>
                    <th className="py-2 px-3">Statutory Recommendation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedVisibleDiscrepancies.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className={`px-1.5 py-0.5 rounded font-bold text-[10px] mr-1.5 ${
                          d.severity === 'High'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-[#f5d061]'
                            : d.severity === 'Medium'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        }`}>
                          {d.severity}
                        </span>
                        <span className="font-bold">{d.category}</span>
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">{d.quarter} · {d.form}</td>
                      <td className="py-2 px-3">
                        <div className="font-bold">{d.partyOrChallan}</div>
                        <div className="text-[10.5px] font-mono text-slate-500">{d.clientCode} · {d.reference}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {d.expectedAmount.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {d.actualAmount.toLocaleString('en-IN')}</td>
                      <td className={`py-2 px-3 text-right font-mono font-bold tabular-nums ${d.difference < 0 ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        ₹ {d.difference.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-300 max-w-sm">{d.recommendation}</td>
                    </tr>
                  ))}
                  {visibleDiscrepancies.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-emerald-700 dark:text-emerald-400 font-semibold">
                        Zero discrepancies detected for current filter criteria!
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {visibleDiscrepancies.length > 50 && renderPaginationControls(discTabPage, visibleDiscrepancies.length, 50, setDiscTabPage, undefined, 'discrepancies')}
          </div>

          {/* Audit Trail Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden text-xs">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center justify-between">
              <span>TDS Audit Trail &amp; Modification Log ({tdsAuditTrail.length})</span>
              <span className="text-[11px] font-mono text-slate-500">Chronological Event Trail</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {tdsAuditTrail.map((log) => (
                <div key={log.id} className="px-4 py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-mono text-[10.5px] font-bold text-[#0f2145] dark:text-amber-300 mr-2">[{log.module}]</span>
                    <span className="text-slate-800 dark:text-slate-200">{log.summary}</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-400 shrink-0">
                    {log.code ? `${log.code} · ` : ''}{new Date(log.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
              {tdsAuditTrail.length === 0 && (
                <div className="p-6 text-center text-slate-400">No TDS modification or import events logged yet.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION 4: DEDUCTEE-WISE DETAILED BREAKUP                 */}
      {/* ========================================================= */}
      {activeSection === 'deductees' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden text-xs">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
                  Deductee-Wise Transaction Breakup ({visibleDeductees.length} entries)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Strictly quarter-isolated view · Gross Paid: <strong className="font-mono">₹ {visibleDeductees.reduce((s, d) => s + d.amountPaid, 0).toLocaleString('en-IN')}</strong> · TDS: <strong className="font-mono text-emerald-700 dark:text-emerald-400">₹ {visibleDeductees.reduce((s, d) => s + d.tdsAmount, 0).toLocaleString('en-IN')}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={dedSearch}
                    onChange={(e) => setDedSearch(e.target.value)}
                    placeholder="Search Name, PAN, CIN, Section..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-56"
                  />
                </div>
                <select
                  value={dedFlagFilter}
                  onChange={(e) => setDedFlagFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="ALL">All Transactions</option>
                  <option value="EXCEPTIONS">Only Exceptions / Flags</option>
                  <option value="Short Deduction">Short Deduction</option>
                  <option value="Duplicate Deductee">Duplicate Entries</option>
                  <option value="Invalid PAN">Invalid PAN (206AA)</option>
                  <option value="Unmatched Challan">Unmatched Challan</option>
                </select>
                <select
                  value={`${dedSortBy}:${dedSortDir}`}
                  onChange={(e) => {
                    const [by, dir] = e.target.value.split(':') as any;
                    setDedSortBy(by);
                    setDedSortDir(dir);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="name:asc">Sort: Name (A–Z)</option>
                  <option value="pan:asc">Sort: PAN (A–Z)</option>
                  <option value="amountPaid:desc">Sort: Amount Paid (High–Low)</option>
                  <option value="tdsAmount:desc">Sort: TDS (High–Low)</option>
                  <option value="paymentDate:desc">Sort: Pay Date (Newest)</option>
                </select>
                <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1">
                  <Layers className="w-3.5 h-3.5 text-[#0f2145] dark:text-amber-400" />
                  <select
                    value={dedGroupBy}
                    onChange={(e) => setDedGroupBy(e.target.value as any)}
                    className="bg-transparent font-semibold focus:outline-none"
                  >
                    <option value="none">Group: None</option>
                    <option value="quarter">Group: Quarter</option>
                    <option value="section">Group: Section</option>
                    <option value="challan">Group: Challan CIN</option>
                    <option value="pan">Group: PAN</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] sticky top-0 z-10">
                <tr>
                  <th className="py-2 px-3">Qtr / FY</th>
                  <th className="py-2 px-3">Deductee Name</th>
                  <th className="py-2 px-3">PAN</th>
                  <th className="py-2 px-3">Section (1961 / 2025)</th>
                  <th className="py-2 px-3 text-center">Pay / Credit Date</th>
                  <th className="py-2 px-3 text-right">Amount Paid (₹)</th>
                  <th className="py-2 px-3 text-right">Rate</th>
                  <th className="py-2 px-3 text-right">TDS Amount (₹)</th>
                  <th className="py-2 px-3">Challan No</th>
                  <th className="py-2 px-3">Challan CIN</th>
                  <th className="py-2 px-3">Return Status</th>
                  <th className="py-2 px-3 text-center">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedGroupedDeductees.map((grp) => (
                  <React.Fragment key={grp.groupLabel || 'all'}>
                    {grp.groupLabel && (
                      <tr className="bg-amber-50/80 dark:bg-amber-950/30 font-black text-slate-900 dark:text-amber-300">
                        <td colSpan={5} className="py-1.5 px-3">{grp.groupLabel} ({grp.rows.length} rows on page)</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                          ₹ {grp.rows.reduce((s, r) => s + r.amountPaid, 0).toLocaleString('en-IN')}
                        </td>
                        <td />
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                          ₹ {grp.rows.reduce((s, r) => s + r.tdsAmount, 0).toLocaleString('en-IN')}
                        </td>
                        <td colSpan={4} />
                      </tr>
                    )}
                    {grp.rows.map((d) => (
                      <tr key={d.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-800/50">
                        <td className="py-2 px-3 font-mono whitespace-nowrap">
                          <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">{d.quarter}</span> · {d.fy}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{d.name}</div>
                          {d.discrepancyFlags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {d.discrepancyFlags.map((fl) => (
                                <span key={fl} className="px-1.5 py-0.2 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-[#f5d061] text-[9.5px] font-bold">
                                  {fl}
                                </span>
                              ))}
                            </div>
                          )}
                          {(d.deductionType === 'Lower Rate' || d.deductionType === 'Nil Rate') && !d.certNo && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5">
                              LDC: Not available in source{' '}
                              {onOpenLdcManager && (
                                <button type="button" onClick={() => onOpenLdcManager(d.pan, d.section)} className="underline font-bold cursor-pointer">
                                  Link Certificate
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className={`py-2 px-3 font-mono font-bold ${d.panValid ? 'text-slate-800 dark:text-slate-200' : 'text-rose-600'}`}>
                          {d.pan}
                        </td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">
                          <div className="font-bold text-[#0f2145] dark:text-amber-300">1961: {d.section1961 || d.section}</div>
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">2025: {d.section2025 || '—'}</div>
                        </td>
                        <td className="py-2 px-3 text-center font-mono">{fmtD(d.paymentDate) || d.paymentDate || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {d.amountPaid.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{d.rateLabel}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          ₹ {d.tdsAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">{d.challanNo || '—'}</td>
                        <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">{d.cin}</td>
                        <td className="py-2 px-3 text-[11px]">{d.filingStatus}</td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedDeducteeModal(d)}
                            className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-[#0f2145] hover:text-white cursor-pointer"
                            title="Inspect Full Transaction Particulars"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
                {visibleDeductees.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No deductee records found for FY {scopeFy} / Quarter {scopeQuarter} / Form {scopeForm}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {renderPaginationControls(
            safeDedTabPage,
            visibleDeductees.length,
            dedTabPageSize,
            setDedTabPage,
            (sz) => {
              setDedTabPageSize(sz);
              setDedTabPage(1);
            },
            'deductee transactions'
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION 5: 10 STATUTORY TDS REPORTS & EXPORT ENGINE       */}
      {/* ========================================================= */}
      {activeSection === 'reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {/* Left Selector of all 10 Statutory Reports */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-xs space-y-2 h-fit">
            <div className="px-2 py-1 text-[11px] font-black uppercase tracking-wider text-[#0f2145] dark:text-amber-300">
              10 Statutory TDS / FVU Reports
            </div>
            <div className="space-y-1">
              {TDS_REPORT_DEFINITIONS.map((def) => {
                const active = activeReportType === def.id;
                return (
                  <button
                    key={def.id}
                    type="button"
                    onClick={() => setActiveReportType(def.id)}
                    className={`w-full text-left p-2.5 rounded-lg border cursor-pointer transition ${
                      active
                        ? 'bg-[#0f2145] text-white border-[#0f2145] shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-[#0f2145]'
                    }`}
                  >
                    <div className="font-bold">{def.title}</div>
                    <div className={`text-[10.5px] mt-0.5 line-clamp-2 ${active ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                      {def.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Live Report Preview + Print / Preview / PDF / Excel / CSV */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={reportCinFilter}
                    onChange={(e) => setReportCinFilter(e.target.value)}
                    placeholder="Filter by CIN / Challan No..."
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs w-44 font-mono"
                  />
                  <input
                    type="text"
                    value={reportDedFilter}
                    onChange={(e) => setReportDedFilter(e.target.value)}
                    placeholder="Filter by Deductee / PAN..."
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs w-44"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenPrintPreviewReport(activeReportType, { ...reconFilters, challanCin: reportCinFilter, deducteeQuery: reportDedFilter })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold cursor-pointer border border-slate-300 dark:border-slate-700"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#0f2145] dark:text-amber-400" />
                    <span>Print Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenPrintPreviewReport(activeReportType, { ...reconFilters, challanCin: reportCinFilter, deducteeQuery: reportDedFilter });
                      setTimeout(() => window.print(), 250);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const file = exportTdsReportPdf(reportPayload, state.firm, state.signer);
                      notify('PDF Report Exported', 'success', `Downloaded ${file}`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportTdsReportExcel(reportPayload);
                      notify('Excel Report Exported', 'success', `Downloaded TDS_${activeReportType}_${reportPayload.fyLabel}.xlsx`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportTdsReportCsv(reportPayload);
                      notify('CSV Report Exported', 'success', `Downloaded TDS_${activeReportType}_${reportPayload.fyLabel}.csv`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              {/* Report Header & KPI Cards */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <div className="bg-gradient-to-r from-[#fffdf7] via-white to-[#f8fafc] text-slate-900 px-4 py-3 border-b-2 border-[#d4af37] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-black uppercase tracking-wide text-[#1e3a8a]">{reportPayload.title}</div>
                    <div className="text-[11px] text-slate-600">
                      {reportPayload.firmName} · {reportPayload.companyScope}
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-[#9a6b06] font-bold">
                    <div>FY {reportPayload.fyLabel} (AY {reportPayload.ayLabel}) · {reportPayload.quarterLabel}</div>
                    <div>{reportPayload.formLabel} · Generated {reportPayload.generatedAt}</div>
                  </div>
                </div>

                {reportPayload.summaryCards.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700">
                    {reportPayload.summaryCards.map((c) => (
                      <div key={c.label} className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                        <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">{c.label}</div>
                        <div className="text-sm font-black font-mono text-[#0f2145] dark:text-amber-300 tabular-nums mt-0.5">{c.value}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] sticky top-0">
                      <tr>
                        {reportPayload.headers.map((h, i) => (
                          <th
                            key={h}
                            className={`py-2 px-3 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap ${
                              reportPayload.rightAlignCols.includes(i) ? 'text-right' : 'text-left'
                            }`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pagedReportRows.map((r, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-800/40">
                          {r.map((cell, cIdx) => {
                            const right = reportPayload.rightAlignCols.includes(cIdx);
                            return (
                              <td
                                key={cIdx}
                                className={`py-2 px-3 ${right ? 'text-right font-mono tabular-nums whitespace-nowrap' : ''}`}
                              >
                                {cell}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {reportPayload.rows.length === 0 && (
                        <tr>
                          <td colSpan={reportPayload.headers.length} className="py-8 text-center text-slate-400">
                            No rows available for selected FY / Quarter / Form filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {reportPayload.totalsRow && (
                      <tfoot className="bg-amber-50 dark:bg-amber-950/30 border-t-2 border-slate-300 dark:border-slate-700 font-black">
                        <tr>
                          {reportPayload.totalsRow.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`py-2 px-3 ${
                                reportPayload.rightAlignCols.includes(cIdx) ? 'text-right font-mono tabular-nums whitespace-nowrap' : ''
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
                {reportPayload.rows.length > 100 && renderPaginationControls(reportTabPage, reportPayload.rows.length, 100, setReportTabPage, undefined, 'report rows')}

                {reportPayload.notes.length > 0 && (
                  <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 text-[10.5px] text-slate-500 dark:text-slate-400">
                    {reportPayload.notes.join(' · ')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* IN-APP CONFIRMATION MODALS (ZERO window.confirm USAGE)    */}
      {/* ========================================================= */}
      {pendingReplaceFiles && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full border-t-4 border-t-[#0f2145] shadow-2xl overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800 flex items-center justify-between">
              <strong className="text-sm text-[#0f2145] dark:text-amber-300">Confirm Replace / Re-Import</strong>
              <button onClick={() => setPendingReplaceFiles(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                You chose <strong>{uploadMode === 'reimport' ? 'Re-Import Revised File' : 'Replace Existing Batch'}</strong> for{' '}
                <strong className="font-mono">{pendingReplaceFiles.map((f) => f.name).join(', ')}</strong>. Existing imported batch logs matching the replaced batch/target will be updated in place without duplicating deductees.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingReplaceFiles(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const files = pendingReplaceFiles;
                    setPendingReplaceFiles(null);
                    void executeFileUpload(files, true);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  Proceed &amp; Process File
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {syncConfirmOpen && resolvedFvu && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full border-t-4 border-t-[#d4af37] shadow-2xl overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-amber-50/50 dark:bg-slate-800 flex items-center justify-between">
              <strong className="text-sm text-[#0f2145] dark:text-amber-300">Confirm Replacing Quarterly Filing Data</strong>
              <button onClick={() => setSyncConfirmOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-slate-700 dark:text-slate-200">
                A return for <strong>{syncDeductor} · {normalizedBatchForm} · {syncQuarter} · FY {syncFy}</strong> already contains challan/deductee records. Committing in <strong>Replace Mode</strong> will overwrite those return rows with this parsed batch ({batchChallans.length} CD / {batchDeductees.length} DD).
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setSyncConfirmOpen(false)} className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setSyncConfirmOpen(false);
                    performSyncToFiling(true);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  Confirm &amp; Replace
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Challan Drill-Down Modal */}
      {selectedChallanModal && (() => {
        const linkedDeds = analysis.deducteeRows.filter(
          (d) =>
            d.sourceRecordId === selectedChallanModal.sourceRecordId &&
            (d.challanMapping === selectedChallanModal.challanId || d.cin === selectedChallanModal.cin)
        );
        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-3xl w-full border-t-4 border-t-[#0f2145] shadow-2xl overflow-hidden text-xs">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-black text-[#0f2145] dark:text-amber-300">
                    Challan CIN {selectedChallanModal.cin} — Linked Deductees ({linkedDeds.length})
                  </h4>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {selectedChallanModal.clientCode} · {selectedChallanModal.quarter} · FY {selectedChallanModal.fy} · {selectedChallanModal.form}
                  </div>
                </div>
                <button onClick={() => setSelectedChallanModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg border border-slate-200 dark:border-slate-700 font-mono">
                  <div><div className="text-[10px] font-sans uppercase text-slate-500">BSR &amp; Challan</div><strong>{selectedChallanModal.bsrCode} / {selectedChallanModal.challanNo}</strong></div>
                  <div><div className="text-[10px] font-sans uppercase text-slate-500">Total Challan</div><strong className="text-emerald-700 dark:text-emerald-400">₹ {selectedChallanModal.totalDeposited.toLocaleString('en-IN')}</strong></div>
                  <div><div className="text-[10px] font-sans uppercase text-slate-500">Allocated TDS</div><strong>₹ {selectedChallanModal.allocatedTds.toLocaleString('en-IN')}</strong></div>
                  <div><div className="text-[10px] font-sans uppercase text-slate-500">Unallocated Bal</div><strong className={selectedChallanModal.unallocatedBalance < 0 ? 'text-rose-600' : ''}>₹ {selectedChallanModal.unallocatedBalance.toLocaleString('en-IN')}</strong></div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Deductee</th>
                        <th className="py-2 px-3">PAN</th>
                        <th className="py-2 px-3">Section (1961 / 2025)</th>
                        <th className="py-2 px-3 text-right">Amount Paid</th>
                        <th className="py-2 px-3 text-right">TDS Mapped</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {linkedDeds.map((d) => (
                        <tr key={d.uid}>
                          <td className="py-2 px-3 font-semibold">{d.name}</td>
                          <td className="py-2 px-3 font-mono">{d.pan}</td>
                          <td className="py-2 px-3 font-mono">1961: {d.section1961 || d.section} | 2025: {d.section2025 || '—'}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">₹ {d.amountPaid.toLocaleString('en-IN')}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">₹ {d.tdsAmount.toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                      {linkedDeds.length === 0 && (
                        <tr><td colSpan={5} className="py-6 text-center text-slate-400">No deductee transactions mapped to this challan yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end">
                  <button onClick={() => setSelectedChallanModal(null)} className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Deductee Transaction Detail Modal */}
      {selectedDeducteeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-xl w-full border-t-4 border-t-[#0f2145] shadow-2xl overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-[#0f2145] dark:text-amber-300">{selectedDeducteeModal.name}</h4>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  PAN: {selectedDeducteeModal.pan} · {selectedDeducteeModal.quarter} · FY {selectedDeducteeModal.fy} · {selectedDeducteeModal.form}
                </div>
              </div>
              <button onClick={() => setSelectedDeducteeModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3">
              {[
                ['Deductee Name', selectedDeducteeModal.name],
                ['PAN & Status', `${selectedDeducteeModal.pan} (${selectedDeducteeModal.panValid ? 'Valid PAN' : 'Invalid / 206AA'})`],
                ['Section Code (1961 / 2025 Act)', `1961 Act: ${selectedDeducteeModal.section1961 || selectedDeducteeModal.section} · 2025 Act: ${selectedDeducteeModal.section2025 || '—'} — ${selectedDeducteeModal.natureOfPayment || 'Standard'}`],
                ['Date of Payment / Credit', `${fmtD(selectedDeducteeModal.paymentDate) || selectedDeducteeModal.paymentDate || '—'} (Credit: ${fmtD(selectedDeducteeModal.creditDate) || '—'})`],
                ['Amount Paid / Credited', `₹ ${selectedDeducteeModal.amountPaid.toLocaleString('en-IN')}`],
                ['TDS Rate (Applied vs Expected)', `${selectedDeducteeModal.rateLabel} vs ${selectedDeducteeModal.expectedRateLabel}`],
                ['TDS Amount Deducted', `₹ ${selectedDeducteeModal.tdsAmount.toLocaleString('en-IN')} (Variance: ₹ ${selectedDeducteeModal.varianceTds.toLocaleString('en-IN')})`],
                ['Challan No & Reference (CIN)', `Challan No: ${selectedDeducteeModal.challanNo || '—'} · CIN: ${selectedDeducteeModal.cin}`],
                ['Quarter', `${selectedDeducteeModal.quarter} (Strict Isolated Bucket)`],
                ['Financial Year', `${selectedDeducteeModal.fy} (AY ${ayOf(selectedDeducteeModal.fy)})`],
                ['Return Filing Status', `${selectedDeducteeModal.filingStatus} (${selectedDeducteeModal.source})`],
                ['Audit Flags', selectedDeducteeModal.discrepancyFlags.join(', ') || 'No Discrepancies'],
              ].map(([k, v]) => (
                <div key={k} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">{k}</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 break-words">{v}</div>
                </div>
              ))}
              <div className="col-span-2 flex justify-end pt-2">
                <button onClick={() => setSelectedDeducteeModal(null)} className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
