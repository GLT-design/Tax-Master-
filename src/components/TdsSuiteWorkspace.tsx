import React, { useState, useMemo, useEffect } from 'react';
import {
  AppState,
  AppUser,
  ChallanRow,
  ComplianceDocument,
  DeducteeRow,
  Deductor,
  FilingRecord,
  FvuProcessingRecord,
  FvuProcessingStatus,
  ImportExportHistoryItem,
  NavTab,
  NoticeRecord,
  QuarterKey,
  StatutoryChecklistTask,
  TdsCertificateRecord,
  TdsReconRecord,
} from '../types';
import {
  FORMS,
  QK,
  ayOf,
  calcDeducteeTdsRate,
  fmtD,
  getAllSectionsForRegime,
  getNatureOfPaymentForSection,
  is2025Act,
  isOpen,
  isOverdue,
  normalizeTdsFormName,
  tdsDue,
  todayISO,
  uid,
} from '../utils/tds';
import {
  buildFilingSyncFromFvuBatch,
  parseAndValidateNsdlTxt,
} from '../utils/parsers';
import { syncClientsAndDeductors } from '../utils/masterSync';
import { decodeUploadedTextBuffer } from '../utils/xmlFinancialEngine';
import { uploadFileToServerVault } from '../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../utils/documentRepositoryEngine';
import { TdsReconFilters, TdsReportType } from '../utils/tdsReconciliation';
import { OverviewTab } from './OverviewTab';
import { FilingTab } from './FilingTab';
import { DeductorsTab } from './DeductorsTab';
import { DocsReconTab } from './DocsReconTab';
import { ClientSummaryTab } from './ClientSummaryTab';
import { NotificationsTab } from './NotificationsTab';
import { PortalConnectivityWidget } from './PortalConnectivityWidget';
import { SuiteChecklistWidget } from './ComplianceChecklist';
import { ComplianceAnalyticsCard } from './ComplianceAnalyticsCard';
import {
  FvuModuleSection,
  TdsFvuReconciliationModule,
} from './TdsFvuReconciliationModule';
import { TdsAiInsightsPanel } from './tds/TdsAiInsightsPanel';
import { TdsControlCentrePanel } from './tds/TdsControlCentrePanel';
import { TdsRateChartFy2627Panel } from './tds/TdsRateChartFy2627Panel';
import { TdsInvoiceAnalyzerWorkspace } from './tds/TdsInvoiceAnalyzerWorkspace';
import { LdcManagementPanel } from './tds/LdcManagementPanel';
import { StatutoryReturnsCentre } from './tds/StatutoryReturnsCentre';
import { CertificatesManagementCenter } from './tds/CertificatesManagementCenter';
import { ConsolidatedFileWorkspace } from './tds/ConsolidatedFileWorkspace';
import { JustificationReportWorkspace } from './tds/JustificationReportWorkspace';
import { IntegratedChallanPaymentCenter } from './shared/IntegratedChallanPaymentCenter';
import { MasterTaxReconciliationCenter } from './shared/MasterTaxReconciliationCenter';
import { getAuraCardProps } from '../utils/aura3d';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useUiFeedback } from './UiFeedback';
import {
  Archive,
  Award,
  Bell,
  BookOpen,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  FolderKanban,
  GitCompare,
  Layers,
  LayoutDashboard,
  Printer,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Users,
  Wallet,
} from 'lucide-react';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { SuiteSubAction } from '../config/suiteMenus';
import { SuiteAiSpecialistBanner } from './ai/SuiteAiSpecialistBanner';

interface TdsSuiteWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  activeView: string;
  subFocus?: { subAction?: SuiteSubAction; seq: number } | null;
  onChangeView: (view: string) => void;
  onOpenPrintPreview: (tab?: NavTab) => void;
  onOpenPrintPreviewReport?: (reportType: TdsReportType, filters?: TdsReconFilters) => void;
  onNavigateToClientFilings: (clientCode: string) => void;
  onAddFiling: () => void;
  onQuickAddStandard: () => void;
  onBulkAddForm: (form: string) => void;
  onEditFiling: (r: FilingRecord, tab?: 'details' | 'calculator' | 'notes') => void;
  onDuplicateFiling: (r: FilingRecord) => void;
  onDeleteFiling: (id: string) => void;
  onSaveFiling: (r: FilingRecord) => void;
  onBulkUpdateStatus: (recordIds: string[], newStatus: string, options?: any) => void;
  onChangeClient: (clientCode: string) => void;
  highlightedFilingId: string | null;
  onClearHighlight: () => void;
  // Deductors
  onSearchDeductors: (q: string) => void;
  onTogglePasswords: (show: boolean) => void;
  onAddDeductor: () => void;
  onAutoCreateDeductor?: (ded: Deductor) => void;
  onEditDeductor: (d: Deductor) => void;
  onDeleteDeductor: (code: string) => void;
  onImportExcelClick: () => void;
  onExportExcel: () => void;
  // Filing filters
  onSelectQuarter: (q: QuarterKey) => void;
  onSelectFy?: (fy: string) => void;
  onFilterForm: (form: string) => void;
  onFilterStatus: (status: string) => void;
  onSearchFilings: (q: string) => void;
  // Docs & Recon & Notices
  onAddDocument: (doc: ComplianceDocument) => void;
  onUpdateDocument: (doc: ComplianceDocument) => void;
  onDeleteDocument: (id: string) => void;
  onBulkCreateDocsChecklist: (docs: ComplianceDocument[]) => void;
  onAddRecon: (item: TdsReconRecord) => void;
  onUpdateRecon: (item: TdsReconRecord) => void;
  onDeleteRecon: (id: string) => void;
  onBulkPullRecon: (items: TdsReconRecord[]) => void;
  onAddNotice: (notice: NoticeRecord) => void;
  onUpdateNotice: (notice: NoticeRecord) => void;
  onDeleteNotice: (id: string) => void;
  onAddAuditNote: (summary: string) => void;
  // Notifications
  onQuickMarkStatus: (id: string, status: 'Prepared' | 'Filed') => void;
  onNavigateToFiling: (q: QuarterKey, clientId?: string, form?: string, recordId?: string, fy?: string) => void;
  // New Certificates & FVU Processor
  onAddCertificate: (cert: TdsCertificateRecord) => void;
  onDeleteCertificate: (id: string) => void;
  onLogFvuResult: (rec: FvuProcessingRecord) => void;
  onDeleteFvuRecord?: (id: string) => void;
  onLogImportExport: (item: ImportExportHistoryItem) => void;
  onToggleChecklistItem: (id: string) => void;
  onAddChecklistItem: (task: StatutoryChecklistTask) => void;
  onManageChecklists?: () => void;
  onMutateState?: (
    updater: (prev: AppState) => AppState,
    options?: { highlightedFilingId?: string | null }
  ) => void;
}

export const TdsSuiteWorkspace: React.FC<TdsSuiteWorkspaceProps> = (props) => {
  const { notify } = useUiFeedback();
  const { state, activeView, onChangeView } = props;
  const { ui, deductors, records } = state;
  const certs = state.tdsCertificates || [];
  const fvuRecords = state.fvuRecords || [];
  const act2025 = is2025Act(ui.yearMode === 'ty' ? ui.ty : ui.fy, ui.yearMode || 'fy');
  const defaultClient = ui.client || deductors[0]?.code || '';
  const today = todayISO();

  const [selectedFvuId, setSelectedFvuId] = useState<string>(fvuRecords[0]?.id || '');
  const [fvuSection, setFvuSection] = useState<FvuModuleSection>('upload');

  // Sections Directory filters
  const [secFormFilter, setSecFormFilter] = useState<'ALL' | '24Q' | '26Q' | '27Q' | '27EQ'>('ALL');
  const [secSearch, setSecSearch] = useState('');
  const [secOnlyLatest, setSecOnlyLatest] = useState(false);
  const [secViewAct2025, setSecViewAct2025] = useState<boolean>(act2025);

  useEffect(() => {
    if (activeView === 'fvu_challans') setFvuSection('challans');
    else if (activeView === 'fvu_recon') setFvuSection('recon');
    else if (activeView === 'fvu_deductees') setFvuSection('deductees');
    else if (activeView === 'fvu_reports') setFvuSection('reports');
  }, [activeView]);

  useEffect(() => {
    if (props.subFocus?.subAction?.kind === 'tds_fvu') {
      setFvuSection(props.subFocus.subAction.value as FvuModuleSection);
    }
  }, [props.subFocus]);

  const isFvuActiveView =
    activeView === 'fvu' ||
    activeView === 'fvu_challans' ||
    activeView === 'fvu_recon' ||
    activeView === 'fvu_deductees' ||
    activeView === 'fvu_reports';

  const fyRecords = useMemo(
    () => records.filter((r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)),
    [records, ui.fy, ui.client]
  );
  const filedCount = fyRecords.filter((r) => r.status === 'Filed').length;
  const pendingCount = fyRecords.filter(isOpen).length;
  const overdueCount = fyRecords.filter(isOverdue).length;

  const quarterChartData = useMemo(
    () =>
      QK.map((q) => {
        const list = fyRecords.filter((r) => r.q === q);
        return {
          quarter: q,
          Filed: list.filter((r) => r.status === 'Filed').length,
          Pending: list.filter((r) => isOpen(r) && !isOverdue(r)).length,
          Overdue: list.filter(isOverdue).length,
        };
      }),
    [fyRecords]
  );

  const activeSections = useMemo(
    () => getAllSectionsForRegime(act2025),
    [act2025]
  );

  const directorySections = useMemo(() => {
    const base = getAllSectionsForRegime(secViewAct2025);
    const q = secSearch.trim().toLowerCase();
    return base.filter((sec) => {
      if (secFormFilter !== 'ALL' && sec.formKey !== secFormFilter) return false;
      if (secOnlyLatest && !sec.latestAmendment) return false;
      if (!q) return true;
      return [
        sec.code,
        sec.correspondingCode,
        sec.name,
        sec.description,
        sec.formKey,
        sec.threshold,
        sec.defaultRate,
        sec.latestAmendment || '',
        sec.cbdtNotification,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [secViewAct2025, secFormFilter, secSearch, secOnlyLatest]);

  const handleUploadFvuBatchAtomic = async (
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
  ): Promise<{
    records: FvuProcessingRecord[];
    lastSyncedTarget: { id: string; code: string; q: QuarterKey; fy: string; form: string } | null;
  }> => {
    const vaultUploads = await Promise.all(
      items.map(async ({ file, bytes: providedBytes, options }) => {
        try {
          const bytes = providedBytes || new Uint8Array(await file.arrayBuffer());
          const res = await uploadFileToServerVault({
            fileName: file.name,
            mimeType: file.type || 'text/plain',
            bytes,
            suite: 'TDS/TCS',
            clientCode: options.targetCode || ui.client || defaultClient || 'GENERAL',
            fy: options.targetFy || ui.fy || '2026-27',
          });
          return res.ok ? res.meta?.fileId : undefined;
        } catch {
          return undefined;
        }
      })
    );

    const preParsed = items.map(({ file, text, bytes, options }, idx) => {
      const baseFy = options.targetFy || ui.fy;
      const res = parseAndValidateNsdlTxt(text, file.name, baseFy, ui.yearMode || 'fy');
      const effectiveFy = res.fy || baseFy;
      const effectiveQ = (QK.includes(res.quarter as QuarterKey)
        ? res.quarter
        : options.targetQuarter || ui.qtab) as QuarterKey;
      const processingStatus: FvuProcessingStatus =
        res.errorCount > 0 && res.challanCount === 0 && res.deducteeCount === 0
          ? 'Validation Failed'
          : options.mode === 'reimport'
          ? 'Re-imported'
          : 'Successfully Imported';
      return { file, text, bytes, options, res, effectiveFy, effectiveQ, processingStatus, serverFileId: vaultUploads[idx] };
    });

    let computedRecords: FvuProcessingRecord[] = [];
    let lastSyncedTarget: { id: string; code: string; q: QuarterKey; fy: string; form: string } | null = null;

    if (props.onMutateState) {
      let highlightedIdForUi: string | null = null;
      const tempEnriched: FvuProcessingRecord[] = [];

      // Compute deterministically once for immediate UI return values as well
      const computeAtomicNext = (prev: AppState): { nextState: AppState; enrichedList: FvuProcessingRecord[]; syncedTarget: typeof lastSyncedTarget } => {
        let nextFvuRecords = [...(prev.fvuRecords || [])];
        let nextImportHistory = [...(prev.importHistory || [])];
        let nextDeductors = [...(prev.deductors || [])];
        let nextClients = [...(prev.clients || [])];
        let nextRecords = [...(prev.records || [])];
        let nextAuditLogs = [...(prev.auditLogs || [])];
        let nextUi = { ...prev.ui };
        const enrichedList: FvuProcessingRecord[] = [];
        let latestSync: typeof lastSyncedTarget = null;

        for (const item of preParsed) {
          const { file, options, res, effectiveFy, effectiveQ, processingStatus, serverFileId } = item;
          const matchedDed =
            (options.targetCode && nextDeductors.find((d) => d.code === options.targetCode)) ||
            (res.tan && nextDeductors.find((d) => (d.tan || '').toUpperCase() === res.tan.toUpperCase())) ||
            nextDeductors.find((d) => d.code === (nextUi.client || defaultClient));
          const effectiveCode = matchedDed?.code || nextUi.client || defaultClient;

          const enriched: FvuProcessingRecord = {
            ...res,
            code: effectiveCode,
            fy: effectiveFy,
            quarter: effectiveQ,
            fileSize: `${Math.max(1, Math.round(file.size / 1024))} KB`,
            processingStatus,
            importMode: options.mode,
            replacedRecordId: options.replacesId,
            importedAt: new Date().toISOString(),
            targetQuarter: effectiveQ,
            targetFy: effectiveFy,
            targetCode: effectiveCode,
            serverFileId,
          };

          const canSync =
            (enriched.challanCount > 0 || enriched.deducteeCount > 0) &&
            Boolean(options.targetCode || effectiveCode || enriched.tan || enriched.parsedBatch?.deductorName);

          if (canSync) {
            const outcome = buildFilingSyncFromFvuBatch({
              fvuInput: enriched,
              deductors: nextDeductors,
              existingRecords: nextRecords,
              targetCode: options.targetCode || effectiveCode || undefined,
              targetFy: effectiveFy,
              targetQuarter: effectiveQ,
              mode: options.mode === 'merge' ? 'merge' : 'replace',
              yearMode: nextUi.yearMode || 'fy',
              defaultClient: nextUi.client || defaultClient,
            });
            if (outcome) {
              enriched.code = outcome.resolvedCode;
              enriched.targetCode = outcome.resolvedCode;
              enriched.targetFy = outcome.resolvedFy;
              enriched.targetQuarter = outcome.resolvedQ;
              if (outcome.autoCreatedDeductor) {
                const syncedPair = syncClientsAndDeductors(
                  [outcome.autoCreatedDeductor, ...nextDeductors],
                  nextClients
                );
                nextDeductors = syncedPair.deductors;
                nextClients = syncedPair.clients;
              }
              const exists = nextRecords.some((r) => r.id === outcome.filingRecord.id);
              nextRecords = exists
                ? nextRecords.map((r) => (r.id === outcome.filingRecord.id ? outcome.filingRecord : r))
                : [outcome.filingRecord, ...nextRecords];
              nextUi = {
                ...nextUi,
                qtab: outcome.resolvedQ,
                fy: outcome.resolvedFy,
                ty: outcome.resolvedFy,
                yearMode: is2025Act(outcome.resolvedFy, nextUi.yearMode || 'fy') ? 'ty' : 'fy',
                client: outcome.resolvedCode,
              };
              latestSync = {
                id: outcome.recordId,
                code: outcome.resolvedCode,
                q: outcome.resolvedQ,
                fy: outcome.resolvedFy,
                form: outcome.normalizedForm,
              };
            }
          }

          // Never overwrite prior FVU record names or IDs in place; preserve historical entries independently
          const mappedPrev = enriched.replacedRecordId
            ? nextFvuRecords.map((f) =>
                f.id === enriched.replacedRecordId
                  ? { ...f, supersededById: enriched.id }
                  : f
              )
            : nextFvuRecords;
          nextFvuRecords = [enriched, ...mappedPrev.filter((f) => f.id !== enriched.id)];

          nextImportHistory = [
            {
              id: uid(),
              timestamp: new Date().toISOString(),
              direction: 'Import',
              suite: 'TDS/TCS',
              format: file.name.toLowerCase().endsWith('.fvu') ? 'FVU' : 'TXT',
              fileName: file.name,
              recordCount: enriched.deducteeCount + enriched.challanCount,
              status: enriched.errorCount > 0 ? 'With Warnings' : 'Success',
              notes: `[${processingStatus} · ${options.mode}] Form ${enriched.form} (${enriched.quarter} · FY ${enriched.fy}) | Challans: ${enriched.challanCount}, Deductees: ${enriched.deducteeCount}, Errors: ${enriched.errorCount}, Total TDS Rs. ${enriched.totalTds.toLocaleString('en-IN')}`,
            },
            ...nextImportHistory,
          ];

          nextAuditLogs = [
            {
              id: uid(),
              timestamp: new Date().toISOString(),
              module: 'FVU / TXT',
              summary: `${processingStatus} [${options.mode}] ${enriched.fileName} · ${enriched.form} ${enriched.quarter} FY ${enriched.fy} (Errors: ${enriched.errorCount}, Warnings: ${enriched.warningCount})${latestSync ? ` -> Auto-synced to ${latestSync.form} ${latestSync.q}` : ''}`,
              code: enriched.code,
            },
            ...nextAuditLogs,
          ];

          enrichedList.push(enriched);
        }

        if (latestSync && postUploadDest === 'filing') {
          nextUi = {
            ...nextUi,
            suite: 'tds',
            tdsSubView: 'filing',
            tab: 'filing',
            form: latestSync.form || 'all',
            status: '',
          };
        } else if (postUploadDest === 'challans' || postUploadDest === 'recon' || postUploadDest === 'deductees') {
          const destMap: Record<'challans' | 'recon' | 'deductees', string> = {
            challans: 'fvu_challans',
            recon: 'fvu_recon',
            deductees: 'fvu_deductees',
          };
          nextUi = {
            ...nextUi,
            suite: 'tds',
            tdsSubView: destMap[postUploadDest],
          };
        }

        let nextState: AppState = {
          ...prev,
          fvuRecords: nextFvuRecords.slice(0, 30),
          importHistory: nextImportHistory.slice(0, 100),
          deductors: nextDeductors,
          clients: nextClients,
          records: nextRecords,
          auditLogs: nextAuditLogs.slice(0, 200),
          ui: nextUi,
        };

        for (let i = 0; i < preParsed.length; i += 1) {
          const rawItem = preParsed[i];
          const enrichedItem = enrichedList[i];
          if (!rawItem || !enrichedItem) continue;
          const rawBytes = rawItem.bytes || new TextEncoder().encode(rawItem.text || '');
          nextState = registerRecognizedUploadIntoState(nextState, {
            fileName: rawItem.file.name,
            mimeType: rawItem.file.type || 'text/plain',
            bytes: rawBytes,
            textSample: rawItem.text,
            serverFileId: rawItem.serverFileId,
            originSuiteId: 'tds',
            sourceUploader: 'TDS FVU / TXT Batch Audit',
            clientCodeHint: enrichedItem.code && enrichedItem.code !== 'GENERAL' ? enrichedItem.code : undefined,
            fyHint: enrichedItem.fy || rawItem.effectiveFy,
            actorName: props.currentUser?.name,
            actorUserId: props.currentUser?.id,
            hints: {
              tan: enrichedItem.tan || undefined,
              entityName: enrichedItem.parsedBatch?.deductorName || undefined,
            },
          }).nextState;
        }

        return {
          nextState,
          enrichedList,
          syncedTarget: latestSync,
        };
      };

      const preview = computeAtomicNext(state);
      computedRecords = preview.enrichedList;
      lastSyncedTarget = preview.syncedTarget;
      highlightedIdForUi = postUploadDest === 'filing' ? lastSyncedTarget?.id || null : null;

      props.onMutateState(
        (prev) => computeAtomicNext(prev).nextState,
        highlightedIdForUi ? { highlightedFilingId: highlightedIdForUi } : undefined
      );

      if (computedRecords.length > 0) {
        setSelectedFvuId(computedRecords[computedRecords.length - 1].id);
      }
      if (lastSyncedTarget && postUploadDest === 'filing') {
        onChangeView('filing');
      } else if (postUploadDest === 'challans' || postUploadDest === 'recon' || postUploadDest === 'deductees') {
        setFvuSection(postUploadDest);
      }
      return { records: computedRecords, lastSyncedTarget };
    }

    // Fallback sequential path if onMutateState is unavailable
    const tempEnriched: FvuProcessingRecord[] = [];
    for (const { file, options } of items) {
      const rec = await handleUploadFvuFile(file, options);
      tempEnriched.push(rec);
    }
    return { records: tempEnriched, lastSyncedTarget };
  };

  const handleUploadFvuFile = async (
    file: File,
    options: {
      mode: 'replace' | 'merge' | 'reimport';
      replacesId?: string;
      targetQuarter?: QuarterKey;
      targetFy?: string;
      targetCode?: string;
    }
  ): Promise<FvuProcessingRecord> => {
    const rawBuffer = await file.arrayBuffer();
    const rawBytes = new Uint8Array(rawBuffer);
    const text = decodeUploadedTextBuffer(rawBuffer);
    const baseFy = options.targetFy || ui.fy;
    const res = parseAndValidateNsdlTxt(text, file.name, baseFy, ui.yearMode || 'fy');
    const matchedDed =
      (options.targetCode && deductors.find((d) => d.code === options.targetCode)) ||
      (res.tan && deductors.find((d) => (d.tan || '').toUpperCase() === res.tan.toUpperCase())) ||
      deductors.find((d) => d.code === defaultClient);
    const effectiveCode = matchedDed?.code || defaultClient;
    const effectiveFy = res.fy || baseFy;
    const effectiveQ = (QK.includes(res.quarter as QuarterKey)
      ? res.quarter
      : options.targetQuarter || ui.qtab) as QuarterKey;

    let serverFileId: string | undefined;
    try {
      const uploaded = await uploadFileToServerVault({
        fileName: file.name,
        mimeType: file.type || 'text/plain',
        bytes: rawBytes,
        suite: 'TDS/TCS',
        clientCode: effectiveCode || 'GENERAL',
        fy: effectiveFy || '2026-27',
      });
      if (uploaded.ok) serverFileId = uploaded.meta?.fileId;
    } catch {
      // keep non-blocking fallback if offline
    }

    const processingStatus: FvuProcessingStatus =
      res.errorCount > 0 && res.challanCount === 0 && res.deducteeCount === 0
        ? 'Validation Failed'
        : options.mode === 'reimport'
        ? 'Re-imported'
        : 'Successfully Imported';

    const enriched: FvuProcessingRecord = {
      ...res,
      code: effectiveCode,
      fy: effectiveFy,
      quarter: effectiveQ,
      fileSize: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      processingStatus,
      importMode: options.mode,
      replacedRecordId: options.replacesId,
      importedAt: new Date().toISOString(),
      targetQuarter: effectiveQ,
      targetFy: effectiveFy,
      targetCode: effectiveCode,
      serverFileId,
    };

    props.onLogFvuResult(enriched);
    props.onMutateState?.((prev) =>
      registerRecognizedUploadIntoState(prev, {
        fileName: file.name,
        mimeType: file.type || 'text/plain',
        bytes: rawBytes,
        textSample: text,
        serverFileId,
        originSuiteId: 'tds',
        sourceUploader: 'TDS FVU / TXT File Processor',
        clientCodeHint: effectiveCode && effectiveCode !== 'GENERAL' ? effectiveCode : undefined,
        fyHint: effectiveFy,
        actorName: props.currentUser?.name,
        actorUserId: props.currentUser?.id,
        hints: {
          tan: enriched.tan || undefined,
          entityName: enriched.parsedBatch?.deductorName || undefined,
        },
      }).nextState
    );
    props.onLogImportExport({
      id: uid(),
      timestamp: new Date().toISOString(),
      direction: 'Import',
      suite: 'TDS/TCS',
      format: file.name.toLowerCase().endsWith('.fvu') ? 'FVU' : 'TXT',
      fileName: file.name,
      recordCount: enriched.deducteeCount + enriched.challanCount,
      status: enriched.errorCount > 0 ? 'With Warnings' : 'Success',
      notes: `[${processingStatus} · ${options.mode}] Form ${enriched.form} (${enriched.quarter} · FY ${enriched.fy}) | Challans: ${enriched.challanCount}, Deductees: ${enriched.deducteeCount}, Errors: ${enriched.errorCount}, Total TDS Rs. ${enriched.totalTds.toLocaleString('en-IN')}`,
    });
    setSelectedFvuId(enriched.id);
    return enriched;
  };

  const handleSyncBatchToFiling = (
    fvuInput: FvuProcessingRecord,
    target: { code: string; fy: string; q: QuarterKey; mode: 'replace' | 'merge' }
  ): { id: string; code: string; q: QuarterKey; fy: string; form: string } | null => {
    const resolved =
      fvuInput.parsedChallans && fvuInput.parsedDeductees
        ? fvuInput
        : fvuInput.rawText
        ? {
            ...fvuInput,
            ...parseAndValidateNsdlTxt(
              fvuInput.rawText,
              fvuInput.fileName,
              target.fy || fvuInput.fy || ui.fy,
              ui.yearMode || 'fy'
            ),
          }
        : fvuInput;

    const outcome = buildFilingSyncFromFvuBatch({
      fvuInput: resolved,
      deductors,
      existingRecords: records,
      targetCode: target.code,
      targetFy: target.fy || resolved.fy || ui.fy,
      targetQuarter: target.q,
      mode: target.mode,
      yearMode: ui.yearMode || 'fy',
      defaultClient,
    });

    if (!outcome) {
      notify(
        'Deductor Required',
        'warning',
        'Add or select a TDS Deductor first so this parsed batch can be attached to a quarterly return.'
      );
      return null;
    }

    if (props.onMutateState) {
      props.onMutateState((prev) => {
        const syncedPair = outcome.autoCreatedDeductor
          ? syncClientsAndDeductors([outcome.autoCreatedDeductor, ...prev.deductors], prev.clients || [])
          : { deductors: prev.deductors, clients: prev.clients || [] };
        const exists = prev.records.some((r) => r.id === outcome.filingRecord.id);
        const nextRecords = exists
          ? prev.records.map((r) => (r.id === outcome.filingRecord.id ? outcome.filingRecord : r))
          : [outcome.filingRecord, ...prev.records];
        return {
          ...prev,
          deductors: syncedPair.deductors,
          clients: syncedPair.clients,
          records: nextRecords,
          ui: {
            ...prev.ui,
            qtab: outcome.resolvedQ,
            fy: outcome.resolvedFy,
            ty: outcome.resolvedFy,
            yearMode: is2025Act(outcome.resolvedFy, prev.ui.yearMode || 'fy') ? 'ty' : 'fy',
            client: outcome.resolvedCode,
          },
        };
      }, { highlightedFilingId: outcome.recordId });
    } else {
      if (outcome.autoCreatedDeductor) {
        props.onAutoCreateDeductor?.(outcome.autoCreatedDeductor);
      }
      props.onSaveFiling(outcome.filingRecord);
      props.onSelectQuarter(outcome.resolvedQ);
      if (props.onSelectFy && outcome.resolvedFy !== ui.fy) {
        props.onSelectFy(outcome.resolvedFy);
      }
      if (ui.client !== outcome.resolvedCode) {
        props.onChangeClient(outcome.resolvedCode);
      }
    }

    return {
      id: outcome.recordId,
      code: outcome.resolvedCode,
      q: outcome.resolvedQ,
      fy: outcome.resolvedFy,
      form: outcome.normalizedForm,
    };
  };

  return (
    <div className="space-y-5">
      <SuiteAiSpecialistBanner
        suiteKind="tds"
        clientCode={defaultClient || 'GENERAL'}
        fy={ui.fy}
        currentUser={props.currentUser}
      />
      {/* Dual IT Act TDS / TCS Governing Law Banner */}
      <div className="bg-gradient-to-r from-[#fffdf7] via-white to-[#f8fafc] text-slate-900 rounded-xl border border-amber-200 border-b-2 border-b-[#d4af37] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs shadow-xs">
        <div>
          <span className="font-extrabold uppercase tracking-wider text-[#9a6b06]">
            {act2025
              ? 'Income-tax Act, 2025 & Rules, 2026 Active (Clauses 392–394)'
              : 'Income-tax Act, 1961 & Rules, 1962 Active (Sec 192–206C)'}
          </span>
          <span className="text-slate-600 ml-2">
            · {act2025
              ? `Tax Year ${ui.ty || ui.fy} — Consolidated Cl. 392 (Salary), Cl. 393 (TDS Tables) & Cl. 394 (TCS) mapped to legacy 24Q/26Q/27Q/27EQ`
              : `FY ${ui.fy} (AY ${ayOf(ui.fy)}) — Quarterly 24Q, 26Q, 27Q & 27EQ under Rules 31A / 31AA`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setSecViewAct2025(!secViewAct2025);
            onChangeView('sections');
          }}
          className="px-3 py-1 rounded-lg bg-[#f5d061] text-slate-900 border border-[#d4af37] font-bold hover:bg-[#e5c158] cursor-pointer"
        >
          Compare 1961 ↔ 2025 Sections
        </button>
      </div>

      {/* Sub-navigation Strip (Grouped 5-Domain Architecture) */}
      <SuiteSubTabStrip
        ariaLabel="TDS / TCS Modules"
        activeId={activeView}
        onSelect={(id) => {
          if (id === 'fvu') {
            setFvuSection('upload');
            onChangeView('fvu');
          } else if (id === 'fvu_recon') {
            setFvuSection('recon');
            onChangeView('fvu_recon');
          } else if (id === 'fvu_deductees') {
            setFvuSection('deductees');
            onChangeView('fvu_deductees');
          } else if (id === 'fvu_reports') {
            setFvuSection('reports');
            onChangeView('fvu_reports');
          } else {
            onChangeView(id);
          }
        }}
        items={[
          { id: 'welcome', group: 'Command & Filings', label: 'TDS Welcome', icon: <LayoutDashboard className="w-3.5 h-3.5" />, active: activeView === 'welcome' },
          { id: 'overview', group: 'Command & Filings', label: 'Overview & KPIs', icon: <FileSpreadsheet className="w-3.5 h-3.5" />, active: activeView === 'overview' },
          { id: 'filing', group: 'Command & Filings', label: 'Filings', badge: fyRecords.length, icon: <FileCheck2 className="w-3.5 h-3.5" />, active: activeView === 'filing' },
          { id: 'control_centre', group: 'Command & Filings', label: 'Control Centre', icon: <ClipboardCheck className="w-3.5 h-3.5" />, active: activeView === 'control_centre' },

          { id: 'invoice_tds', group: 'AI & Processing', label: 'AI Invoice TDS', badge: (state.tdsInvoices || []).length, icon: <Sparkles className="w-3.5 h-3.5" />, active: activeView === 'invoice_tds' },
          { id: 'fvu', group: 'AI & Processing', label: 'FVU / TXT & AI Audit', icon: <Terminal className="w-3.5 h-3.5" />, active: isFvuActiveView && fvuSection === 'upload' },
          { id: 'ai_insights', group: 'AI & Processing', label: 'AI Insights & Savings', icon: <Sparkles className="w-3.5 h-3.5" />, active: activeView === 'ai_insights' },

          { id: 'deductors', group: 'Deductors & Challans', label: 'Deductors', badge: deductors.length, icon: <Users className="w-3.5 h-3.5" />, active: activeView === 'deductors' },
          { id: 'certificates', group: 'Deductors & Challans', label: 'Certificates', badge: certs.length, icon: <Award className="w-3.5 h-3.5" />, active: activeView === 'certificates' },
          { id: 'ldc', group: 'Deductors & Challans', label: 'LDC 197', badge: (state.ldcCertificates || []).length, icon: <Award className="w-3.5 h-3.5" />, active: activeView === 'ldc' },
          {
            id: 'challans',
            group: 'Deductors & Challans',
            label: 'Challan 281 & Pay',
            badge: (state.unifiedChallans || []).filter((c) => c.module === 'TDS / TCS (Challan 281)').length,
            icon: <Wallet className="w-3.5 h-3.5" />,
            active: activeView === 'challans',
          },

          { id: 'documents', group: 'TRACES & Recon', label: 'Docs & 26AS Recon', icon: <FolderKanban className="w-3.5 h-3.5" />, active: activeView === 'documents' },
          { id: 'consolidated', group: 'TRACES & Recon', label: 'Conso Files', badge: (state.tracesConsolidatedFiles || []).length, icon: <Archive className="w-3.5 h-3.5" />, active: activeView === 'consolidated' },
          { id: 'justification', group: 'TRACES & Recon', label: 'Justification', badge: (state.justificationReports || []).length, icon: <ShieldAlert className="w-3.5 h-3.5" />, active: activeView === 'justification' },
          { id: 'master_recon', group: 'TRACES & Recon', label: 'Master Recon', icon: <GitCompare className="w-3.5 h-3.5" />, active: activeView === 'master_recon' },
          { id: 'fvu_recon', group: 'TRACES & Recon', label: 'Challan & Q-Recon', icon: <Scale className="w-3.5 h-3.5" />, active: isFvuActiveView && (fvuSection === 'recon' || fvuSection === 'challans') },

          { id: 'fvu_deductees', group: 'Reports & Law', label: 'Deductee Breakup', icon: <Users className="w-3.5 h-3.5" />, active: isFvuActiveView && fvuSection === 'deductees' },
          { id: 'fvu_reports', group: 'Reports & Law', label: 'TDS Reports', badge: 10, icon: <Printer className="w-3.5 h-3.5" />, active: isFvuActiveView && fvuSection === 'reports' },
          { id: 'statutory_centre', group: 'Reports & Law', label: 'Statutory Centre', icon: <Layers className="w-3.5 h-3.5" />, active: activeView === 'statutory_centre' },
          { id: 'sections', group: 'Reports & Law', label: 'All Sections', badge: activeSections.length, icon: <BookOpen className="w-3.5 h-3.5" />, active: activeView === 'sections' },
          { id: 'summary', group: 'Reports & Law', label: 'Client Dossier', icon: <Users className="w-3.5 h-3.5" />, active: activeView === 'summary' },
          { id: 'notifications', group: 'Reports & Law', label: 'Alerts', icon: <Bell className="w-3.5 h-3.5" />, active: activeView === 'notifications' },
        ]}
        rightActions={
          <button
            type="button"
            onClick={() =>
              props.onOpenPrintPreviewReport
                ? props.onOpenPrintPreviewReport('fy_summary', { fy: ui.fy, quarter: ui.qtab || 'ALL', form: 'ALL', clientCode: ui.client || '' })
                : props.onOpenPrintPreview('filing')
            }
            className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF TDS</span>
          </button>
        }
      />

      {/* 1. DEDICATED TDS/TCS WELCOME SCREEN */}
      {activeView === 'welcome' && (
        <div className="space-y-5">
          {/* Executive Suite Header + Single Primary CTA */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  TDS / TCS Compliance Suite · {act2025 ? 'Income-tax Act, 2025 (TY)' : 'Income-tax Act, 1961 (FY)'}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                  <span>Forms {act2025 ? '138, 140, 143 & 144' : '24Q, 26Q, 27Q & 27EQ'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Filed: {filedCount}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Pending: {pendingCount}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-mono tabular-nums ${overdueCount > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}`}>
                    Overdue: {overdueCount}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                <button
                  type="button"
                  onClick={props.onAddDeductor}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold cursor-pointer border border-slate-300 dark:border-slate-700 whitespace-nowrap"
                >
                  + Add Deductor
                </button>
                <button
                  type="button"
                  onClick={props.onExportExcel}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold cursor-pointer border border-slate-300 dark:border-slate-700 whitespace-nowrap"
                >
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={props.onAddFiling}
                  className="min-h-[36px] px-4 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#17336b] text-white font-bold cursor-pointer whitespace-nowrap"
                >
                  + Add Quarterly Return
                </button>
              </div>
            </div>

            {/* 4-Column Uniform Workflow Launchpad */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs">
              <button
                type="button"
                onClick={() => onChangeView('invoice_tds')}
                className="p-4 text-left hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#881337] dark:text-[#f5d061]" />
                    <span>AI Invoice TDS Analyzer</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {(state.tdsInvoices || []).length}
                  </span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  OCR extraction &amp; Dual-Act 1961/2025 deduction math
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFvuSection('upload');
                  onChangeView('fvu');
                }}
                className="p-4 text-left hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-[#174EA6] dark:text-sky-400" />
                    <span>FVU / TXT &amp; AI Audit</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">10k+ rows</span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  Full deductee register, challan recon &amp; 10 formal reports
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeView('certificates')}
                className="p-4 text-left hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-[#9a6b06] dark:text-[#f5d061]" />
                    <span>Form 16 / 16A &amp; LDC 197</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {certs.length} / {(state.ldcCertificates || []).length}
                  </span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  Lower deduction certificates, utilization chart &amp; registers
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeView('control_centre')}
                className="p-4 text-left hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>5-Stage Control &amp; Insights</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">206AA · 234E</span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  Pre-filing sign-off checkpoints &amp; penalty savings scan
                </span>
              </button>
            </div>
          </div>

          {/* Real-Time Portal Connectivity & Interactive TDS Return Checklist */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-7">
              <PortalConnectivityWidget highlightPortal="TRACES" />
            </div>
            <div className="xl:col-span-5">
              <SuiteChecklistWidget
                returnCategory="TDS"
                items={state.complianceChecklists || []}
                onToggleTask={props.onToggleChecklistItem}
                onQuickAddTask={props.onAddChecklistItem}
                onManageInUtilities={props.onManageChecklists}
              />
            </div>
          </div>

          <ComplianceAnalyticsCard
            state={state}
            onOpenOverview={() => onChangeView('overview')}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-3">
                Quarter-Wise Filing Status ({ui.fy})
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={quarterChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="quarter" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Filed" fill="#059669" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Pending" fill="#d4af37" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Overdue" fill="#e11d48" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                    Active Statutory Sections ({act2025 ? 'IT Act 2025' : 'IT Act 1961'})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    All {activeSections.length} sections across 24Q, 26Q, 27Q &amp; 27EQ (incl. Finance Act 2024–2026)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeView('sections')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Full Directory</span>
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs">
                {activeSections.map((sec) => (
                  <div
                    key={`${sec.formKey}-${sec.code}`}
                    className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono font-bold text-[#881337] dark:text-[#f5d061] shrink-0">
                          {sec.formKey} · Sec {sec.code}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">—</span>
                        <span className="text-slate-800 dark:text-slate-200 truncate font-medium">
                          {sec.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {act2025 ? `1961: ${sec.correspondingCode}` : `2025: ${sec.correspondingCode}`} · Rate:{' '}
                        <strong className="text-slate-700 dark:text-slate-200 font-mono tabular-nums">{sec.defaultRate}</strong>
                      </div>
                    </div>
                    <span
                      className="font-mono tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0 text-right max-w-[140px] truncate"
                      title={sec.threshold}
                    >
                      {sec.threshold}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2..7 EXISTING TDS TABS PRESERVED 100% */}
      {activeView === 'overview' && (
        <OverviewTab
          state={state}
          onPrintTab={() => props.onOpenPrintPreview('overview')}
          onNavigateToClientFilings={props.onNavigateToClientFilings}
          onAddFiling={props.onAddFiling}
          onAddDeductor={props.onAddDeductor}
          onExportExcel={props.onExportExcel}
        />
      )}

      {activeView === 'filing' && (
        <FilingTab
          ui={ui}
          records={records}
          deductors={deductors}
          onSelectQuarter={props.onSelectQuarter}
          onFilterForm={props.onFilterForm}
          onFilterStatus={props.onFilterStatus}
          onSearchChange={props.onSearchFilings}
          onAddFiling={props.onAddFiling}
          onQuickAddStandard={props.onQuickAddStandard}
          onBulkAddForm={props.onBulkAddForm}
          onEditFiling={props.onEditFiling}
          onDuplicateFiling={props.onDuplicateFiling}
          onDeleteFiling={props.onDeleteFiling}
          onPrintTab={() => props.onOpenPrintPreview('filing')}
          onSaveRecord={props.onSaveFiling}
          onChangeClient={props.onChangeClient}
          onBulkUpdateStatus={props.onBulkUpdateStatus}
          highlightedFilingId={props.highlightedFilingId}
          onClearHighlight={props.onClearHighlight}
        />
      )}

      {activeView === 'deductors' && (
        <DeductorsTab
          deductors={deductors}
          records={records}
          fy={ui.fy}
          dueDateCalendar={state.dueDateCalendar}
          searchQuery={ui.dsearch}
          onSearchChange={props.onSearchDeductors}
          showPasswords={ui.showPw}
          onTogglePasswords={props.onTogglePasswords}
          onAddDeductor={props.onAddDeductor}
          onEditDeductor={props.onEditDeductor}
          onDeleteDeductor={props.onDeleteDeductor}
          onEditFiling={props.onEditFiling}
          onNavigateToClientFilings={props.onNavigateToClientFilings}
          onImportClick={props.onImportExcelClick}
          onPrintTab={() => props.onOpenPrintPreview('deductors')}
        />
      )}

      {activeView === 'documents' && (
        <DocsReconTab
          state={state}
          onAddDocument={props.onAddDocument}
          onUpdateDocument={props.onUpdateDocument}
          onDeleteDocument={props.onDeleteDocument}
          onBulkCreateDocsChecklist={props.onBulkCreateDocsChecklist}
          onAddRecon={props.onAddRecon}
          onUpdateRecon={props.onUpdateRecon}
          onDeleteRecon={props.onDeleteRecon}
          onBulkPullRecon={props.onBulkPullRecon}
          onAddNotice={props.onAddNotice}
          onUpdateNotice={props.onUpdateNotice}
          onDeleteNotice={props.onDeleteNotice}
          onAddAuditNote={props.onAddAuditNote}
          onMutateState={(u) => props.onMutateState?.(u)}
          onPrintTab={() => props.onOpenPrintPreview('documents')}
        />
      )}

      {activeView === 'summary' && (
        <ClientSummaryTab
          state={state}
          onSelectClient={props.onChangeClient}
          showPasswords={ui.showPw}
          onTogglePasswords={props.onTogglePasswords}
          onPrint={() => props.onOpenPrintPreview('summary')}
        />
      )}

      {activeView === 'notifications' && (
        <NotificationsTab
          state={state}
          currentUser={props.currentUser}
          onMutateState={(u) => props.onMutateState?.(u)}
          onEditFiling={props.onEditFiling}
          onQuickMarkStatus={props.onQuickMarkStatus}
          onNavigateToFiling={props.onNavigateToFiling}
          onNavigateTab={(t) => onChangeView(t)}
          onPrintTab={() => props.onOpenPrintPreview('notifications')}
        />
      )}

      {/* 8. CERTIFICATES & STATEMENTS MANAGER (FORMS 130–133 & LEGACY 16–27D) */}
      {activeView === 'certificates' && (
        <CertificatesManagementCenter
          state={state}
          currentUser={props.currentUser}
          onAddCertificate={props.onAddCertificate}
          onDeleteCertificate={props.onDeleteCertificate}
          onMutateState={(u) => props.onMutateState?.(u)}
        />
      )}

      {/* 8B. STATUTORY RETURNS CENTRE (ACT 2025/2026 & ACT 1961/1962) */}
      {activeView === 'statutory_centre' && (
        <StatutoryReturnsCentre
          state={state}
          currentUser={props.currentUser}
          onMutateState={(u) => props.onMutateState?.(u)}
          onOpenFiling={() => onChangeView('filing')}
          onOpenCertificates={() => onChangeView('certificates')}
          onOpenFvu={() => {
            setFvuSection('upload');
            onChangeView('fvu');
          }}
          onOpenMasterRecon={() => onChangeView('master_recon')}
        />
      )}

      {/* 8C. TRACES CONSOLIDATED FILE EXTRACTION & CORRECTION WORKSPACE */}
      {activeView === 'consolidated' && (
        <ConsolidatedFileWorkspace
          state={state}
          currentUser={props.currentUser}
          onMutateState={(u) => props.onMutateState?.(u)}
        />
      )}

      {/* 8D. TDS/TCS JUSTIFICATION REPORT & DEFAULT RECTIFICATION */}
      {activeView === 'justification' && (
        <JustificationReportWorkspace
          state={state}
          currentUser={props.currentUser}
          onMutateState={(u) => props.onMutateState?.(u)}
        />
      )}

      {/* 8E. MASTER AUTOMATED TAX RECONCILIATION CENTRE */}
      {activeView === 'master_recon' && (
        <MasterTaxReconciliationCenter
          state={state}
          currentUser={props.currentUser}
          onMutateState={(u) => props.onMutateState?.(u)}
          defaultClientCode={defaultClient}
          defaultFy={ui.fy}
        />
      )}

      {/* 9. FVU / NSDL TXT PROCESSOR, CHALLAN CIN MAPPING, Q-RECON, DEDUCTEE BREAKUP & 10 REPORTS */}
      {isFvuActiveView && (
        <TdsFvuReconciliationModule
          state={state}
          activeSection={fvuSection}
          onChangeSection={(sec) => {
            setFvuSection(sec);
            if (sec === 'upload') onChangeView('fvu');
            else if (sec === 'challans') onChangeView('fvu_challans');
            else if (sec === 'recon') onChangeView('fvu_recon');
            else if (sec === 'deductees') onChangeView('fvu_deductees');
            else if (sec === 'reports') onChangeView('fvu_reports');
          }}
          selectedFvuId={selectedFvuId}
          onSelectFvuId={setSelectedFvuId}
          onUploadFvuFile={handleUploadFvuFile}
          onUploadFvuBatchAtomic={handleUploadFvuBatchAtomic}
          onSyncBatchToFiling={handleSyncBatchToFiling}
          onDeleteFvuRecord={props.onDeleteFvuRecord}
          onSelectQuarter={props.onSelectQuarter}
          onNavigateToFiling={props.onNavigateToFiling}
          onOpenLdcManager={() => onChangeView('ldc')}
          onOpenPrintPreviewReport={(reportType, filters) => {
            if (props.onOpenPrintPreviewReport) {
              props.onOpenPrintPreviewReport(reportType, filters);
            } else {
              props.onOpenPrintPreview('filing');
            }
          }}
        />
      )}

      {/* 9A-2. DEDICATED LOWER / NIL DEDUCTION CERTIFICATE (LDC) MODULE */}
      {activeView === 'ldc' && (
        <LdcManagementPanel
          state={state}
          currentUser={props.currentUser}
          onMutateState={props.onMutateState}
          onJumpToFvu={() => {
            setFvuSection('upload');
            onChangeView('fvu');
          }}
        />
      )}

      {/* 9A-3. INTEGRATED CHALLAN 281 GENERATION & OFFICIAL PORTAL PAYMENT CENTRE */}
      {activeView === 'challans' && (
        <IntegratedChallanPaymentCenter
          state={state}
          currentUser={props.currentUser}
          suiteContext="tds"
          onMutateState={props.onMutateState}
          activeClientCode={ui.client}
          activeFy={ui.fy}
        />
      )}

      {/* 9B. AI-POWERED TDS INSIGHTS & TAX OPTIMISATION PANEL */}
      {activeView === 'ai_insights' && (
        <TdsAiInsightsPanel
          state={state}
          fy={ui.fy}
          quarter={ui.qtab}
          clientCode={ui.client}
          onJumpToFiling={() => onChangeView('filing')}
          onJumpToFvu={() => {
            setFvuSection('upload');
            onChangeView('fvu');
          }}
        />
      )}

      {/* 9C. 5-STAGE TDS & TCS COMPLIANCE CONTROL CENTRE */}
      {activeView === 'control_centre' && (
        <TdsControlCentrePanel
          state={state}
          fy={ui.fy}
          quarter={ui.qtab}
          onUpdateControlItems={(items, auditNote) => {
            props.onMutateState?.((prev) => ({
              ...prev,
              tdsControlItems: items,
              auditLogs: auditNote
                ? [
                    {
                      id: uid(),
                      timestamp: new Date().toISOString(),
                      module: 'TDS Control' as const,
                      summary: auditNote,
                      code: prev.ui.client || undefined,
                    },
                    ...(prev.auditLogs || []),
                  ].slice(0, 150)
                : prev.auditLogs,
            }));
          }}
        />
      )}

      {/* 9D. AI-POWERED TDS INVOICE READING, STATUTORY CALCULATION & WORKING PAPER MODULE */}
      {activeView === 'invoice_tds' && (
        <TdsInvoiceAnalyzerWorkspace
          state={state}
          currentUser={props.currentUser}
          onMutateState={props.onMutateState}
          onNavigateToFiling={props.onNavigateToFiling}
        />
      )}

      {/* 10. FULL STATUTORY SECTIONS MASTER DIRECTORY (24Q / 26Q / 27Q / 27EQ · 1961 ↔ 2025 + LATEST AMENDMENTS) */}
      {activeView === 'sections' && (
        <div className="space-y-4">
          <TdsRateChartFy2627Panel fy={ui.fy} />

          <div
            {...getAuraCardProps(2, -1)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4"
          >
            <div className="aura-card-content flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                  <BookOpen className="w-5 h-5" />
                  <span>Complete TDS / TCS Statutory Sections Master ({directorySections.length} sections)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Exhaustive ICAI-aligned reference across Forms 24Q, 26Q, 27Q &amp; 27EQ covering Income-tax Act, 1961 ↔ Income-tax Act, 2025 and Finance Act 2024 / 2025 / 2026 amendments (Sec 194T, LRS ₹10L, 194A/194D/194H/194O rate cuts, Luxury Goods TCS &amp; 206C(1H) sunset).
                </p>
              </div>
              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setSecViewAct2025(false)}
                  className={`px-3 py-1 rounded-md font-bold cursor-pointer transition ${
                    !secViewAct2025 ? 'bg-[#0f2145] text-white' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  IT Act 1961 (FY ≤ 2025-26)
                </button>
                <button
                  type="button"
                  onClick={() => setSecViewAct2025(true)}
                  className={`px-3 py-1 rounded-md font-bold cursor-pointer transition ${
                    secViewAct2025 ? 'bg-emerald-700 text-white' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  IT Act 2025 (TY 2026-27+)
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(['ALL', '24Q', '26Q', '27Q', '27EQ'] as const).map((fk) => (
                  <button
                    key={fk}
                    type="button"
                    onClick={() => setSecFormFilter(fk)}
                    className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                      secFormFilter === fk
                        ? 'bg-[#0f2145] text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-700'
                    }`}
                  >
                    {fk === 'ALL' ? 'All Forms' : fk === '24Q' ? '24Q (Salary)' : fk === '26Q' ? '26Q (Resident)' : fk === '27Q' ? '27Q (Non-Res)' : '27EQ (TCS)'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSecOnlyLatest(!secOnlyLatest)}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition inline-flex items-center gap-1 ${
                    secOnlyLatest
                      ? 'bg-[#d4af37] text-slate-950'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  }`}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Latest Finance Act Updates</span>
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={secSearch}
                  onChange={(e) => setSecSearch(e.target.value)}
                  placeholder="Search section code, payment nature, rate..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-72"
                />
              </div>
            </div>
          </div>

          <div className="aura-stage grid grid-cols-1 lg:grid-cols-2 gap-4">
            {directorySections.map((sec) => (
              <div
                key={`${sec.formKey}-${sec.code}`}
                {...getAuraCardProps(2.5, -2, 1.005)}
                className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-2.5 text-xs"
              >
                <div className="aura-card-content flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-[#0f2145] text-white font-mono font-bold text-[10.5px]">
                        Form {sec.formKey}
                      </span>
                      <span className="font-mono font-black text-sm text-[#0f2145] dark:text-[#f5d061]">
                        Sec {sec.code}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[10.5px]">
                        {sec.act === 'ACT_2025' ? `1961: Sec ${sec.correspondingCode}` : `2025: Sec ${sec.correspondingCode}`}
                      </span>
                      {sec.lowerDeductionEligible && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-[10px] font-bold">
                          197 Eligible
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm mt-1">{sec.name}</h4>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 font-mono font-black text-xs shrink-0">
                    {sec.defaultRate}
                  </span>
                </div>

                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{sec.description}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Threshold Limit</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{sec.threshold}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-slate-400">No-PAN Penal Rate (206AA/CC)</div>
                    <div className="font-semibold text-rose-700 dark:text-rose-400 mt-0.5">{sec.sec206aaRate || '20%'}</div>
                  </div>
                </div>

                {sec.deducteeCategoryRates && (
                  <div className="text-[11px] text-slate-700 dark:text-slate-300">
                    <strong>Category Rates:</strong> {sec.deducteeCategoryRates}
                  </div>
                )}
                {sec.surchargeCessNotes && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    <strong>Surcharge &amp; Cess:</strong> {sec.surchargeCessNotes}
                  </div>
                )}
                {sec.formRequirement && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    <strong>Forms &amp; Certs:</strong> {sec.formRequirement} · <span className="font-mono">{sec.chapter}</span>
                  </div>
                )}
                {sec.latestAmendment && (
                  <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-950 dark:text-amber-200">
                    <strong>Latest Amendment:</strong> {sec.latestAmendment}
                  </div>
                )}
                <div className="text-[10.5px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span>{sec.cbdtNotification}</span>
                  <span className="font-mono shrink-0">{sec.effectivePeriod}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
