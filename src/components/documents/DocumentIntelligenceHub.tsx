import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  AppUser,
  ClientMaster,
  ComplianceDocument,
  DocumentBatchRecord,
  DocumentIntelligenceCategory,
  DocumentIntelligenceRecord,
  DocumentProcessingErrorEntry,
  DocumentReconciliationItem,
  FieldProvenanceDetail,
  ItImportedRecord,
  NullableFinancial,
} from '../../types';
import {
  applyBatchManualCorrectionsToDocRecord,
  approveDocumentIntelligenceInState,
  BatchManualCorrectionUpdates,
  buildDocumentReconciliations,
  DOC_INTEL_PARSER_VERSION,
  formatFinancialValue,
  processMultiFileDocumentBatch,
  retryFailedDocumentRecord,
  syncCleanBatchRecordsToState,
  syncDocumentIntelligenceRecordToPracticeState,
  UploadedRawFileInput,
} from '../../utils/documentIntelligenceEngine';
import { resolve16StageProcessingStatus } from '../../utils/documentDomainVerificationEngine';
import { InvoiceDocumentCanvasViewer } from '../tds/InvoiceDocumentCanvasViewer';
import { MasterTaxReconciliationCenter } from '../shared/MasterTaxReconciliationCenter';
import { DocumentScannerCaptureModal } from './DocumentScannerCaptureModal';
import { ClientDocumentCompletenessPanel } from './ClientDocumentCompletenessPanel';
import { MasterIntelligenceReportModal } from './MasterIntelligenceReportModal';
import {
  FieldProvenanceLegendBar,
  ProvenanceFieldBadge,
  ProvenanceInspectorModal,
} from '../shared/ProvenanceFieldBadge';
import { computeOldVsNewTax } from '../../utils/practiceSuites';
import { buildAuthHeaders } from '../../utils/sync';
import { uid } from '../../utils/tds';
import { useUiFeedback } from '../UiFeedback';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  Calculator,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderCheck,
  FolderOpen,
  History,
  Layers,
  Lock,
  Printer,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Table2,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';

interface DocumentIntelligenceHubProps {
  state: AppState;
  currentUser?: AppUser | null;
  actorName: string;
  selectedClientCode?: string;
  defaultFy?: string;
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onOpenItrFiling?: (clientCode: string) => void;
  onOpenTaxEngine?: (clientCode: string) => void;
  onOpenMasterWorkbook?: (clientCode: string) => void;
  onOpenFormStudio?: (clientCode: string, formType?: string) => void;
  onOpenClientVault?: (clientCode: string) => void;
  onSelectClient?: (clientCode: string) => void;
  onAddLegacyItDocument?: () => void;
  onInspectLegacyImport?: (log: ItImportedRecord) => void;
  onDeleteLegacyImport?: (log: ItImportedRecord) => void;
  legacyDocuments?: ComplianceDocument[];
}

type HubSubView = 'all' | 'transactions' | 'ais_tis' | 'form26as' | 'form168' | 'reconcile' | 'master_recon' | 'completeness' | 'errors';

const CATEGORY_OPTIONS: Array<{ value: DocumentIntelligenceCategory | 'AUTO'; label: string }> = [
  { value: 'AUTO', label: 'Auto-Classify Each File' },
  { value: 'AIS', label: 'AIS (Annual Info Statement)' },
  { value: 'TIS', label: 'TIS (Taxpayer Info Summary)' },
  { value: 'Form26AS', label: 'Form 26AS (Act 1961 Tax Statement)' },
  { value: 'Form168', label: 'Form 168 (Act 2025 Annual Tax Statement)' },
  { value: 'PrefilledITR', label: 'Pre-filled ITR JSON' },
  { value: 'FiledITR', label: 'Filed ITR JSON / Ack' },
  { value: 'Form16', label: 'Form 16 (Salary TDS)' },
  { value: 'Form16A', label: 'Form 16A (Non-Salary TDS)' },
  { value: 'Form130', label: 'Form 130 (Act 2025 Salary TDS Cert)' },
  { value: 'Form131', label: 'Form 131 (Act 2025 Non-Salary TDS Cert)' },
  { value: 'Form132', label: 'Form 132 (Act 2025 Sec 141 Special Cert)' },
  { value: 'Form133', label: 'Form 133 (Act 2025 TCS Cert)' },
  { value: 'Form138', label: 'Form 138 (Act 2025 Salary TDS Return)' },
  { value: 'Form140', label: 'Form 140 (Act 2025 Resident TDS Return)' },
  { value: 'Form141', label: 'Form 141 (Act 2025 Special TDS Schedule)' },
  { value: 'Form142', label: 'Form 142 (Act 2025 VDA Statement)' },
  { value: 'Form143', label: 'Form 143 (Act 2025 TCS Statement)' },
  { value: 'Form144', label: 'Form 144 (Act 2025 Non-Resident Return)' },
  { value: 'ConsolidatedFile', label: 'TRACES Consolidated File (.conso / ZIP)' },
  { value: 'JustificationReport', label: 'TRACES Justification Report' },
  { value: 'InterestCertificate', label: 'Interest Certificate / 24(b)' },
  { value: 'CapitalGainsStatement', label: 'Capital Gains / Broker P&L' },
  { value: 'TaxChallan', label: 'Tax Challan 280 (Advance / SA)' },
  { value: 'SalarySlip', label: 'Salary Slip / Pay Advice' },
  { value: 'InvestmentProof', label: 'Deduction Proof (80C / 80D / 80G)' },
  { value: 'ForeignIncomeFTC', label: 'Foreign Income / Form 67 FTC' },
  { value: 'BankStatement', label: 'Bank Statement' },
  { value: 'PANCard', label: 'PAN Card' },
  { value: 'Audit3CD', label: 'Audit / Form 3CD Working Paper' },
  { value: 'GSTStatement', label: 'GST Statement / Return' },
  { value: 'Other', label: 'Other Supporting Doc' },
];

const CORRECTABLE_FIELDS: Array<{ path: string; label: string }> = [
  { path: 'clientCode', label: 'Assigned Client Code' },
  { path: 'pan', label: 'Taxpayer PAN' },
  { path: 'ay', label: 'Assessment Year (AY)' },
  { path: 'fy', label: 'Financial Year (FY)' },
  { path: 'salaryIncome', label: 'Salary Income (₹)' },
  { path: 'housePropertyIncome', label: 'House Property Income (₹)' },
  { path: 'businessIncome', label: 'Business / Profession Income (₹)' },
  { path: 'capitalGainsIncome', label: 'Capital Gains Income (₹)' },
  { path: 'otherSourcesIncome', label: 'Other Sources Income (₹)' },
  { path: 'interestIncome', label: 'Interest Income (₹)' },
  { path: 'dividendIncome', label: 'Dividend Income (₹)' },
  { path: 'grossTotalIncome', label: 'Gross Total Income (₹)' },
  { path: 'chapterViaDeductions', label: 'Chapter VI-A Deductions (₹)' },
  { path: 'taxableIncome', label: 'Taxable Income (₹)' },
  { path: 'tdsAmount', label: 'TDS Deposited / Credit (₹)' },
  { path: 'tcsAmount', label: 'TCS Collected (₹)' },
  { path: 'advanceSelfTax', label: 'Advance / Self-Assessment Tax (₹)' },
  { path: 'totalTaxLiability', label: 'Total Tax Liability (₹)' },
];

function statusTone(
  kind:
    | DocumentIntelligenceRecord['extractionStatus']
    | DocumentIntelligenceRecord['validationStatus']
    | DocumentIntelligenceRecord['reviewStatus']
    | DocumentReconciliationItem['status']
): string {
  switch (kind) {
    case 'Extracted':
    case 'Passed':
    case 'Approved':
    case 'Applied to Return':
    case 'Matched':
      return 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60';
    case 'Warning':
    case 'Pending Review':
    case 'Partial':
    case 'OCR / Review Required':
    case 'Password Required':
    case 'Missing':
      return 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60';
    case 'Failed':
    case 'Rejected':
    case 'PAN Mismatch Blocked':
    case 'PAN Mismatch':
    case 'AY Mismatch':
    case 'Amount Variance':
    case 'Duplicate':
      return 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60';
    default:
      return 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700';
  }
}

export const DocumentIntelligenceHub: React.FC<DocumentIntelligenceHubProps> = ({
  state,
  currentUser,
  actorName,
  selectedClientCode,
  defaultFy,
  onMutateState,
  onOpenItrFiling,
  onOpenTaxEngine,
  onOpenMasterWorkbook,
  onOpenFormStudio,
  onOpenClientVault,
  onSelectClient,
  onAddLegacyItDocument,
  onInspectLegacyImport,
  onDeleteLegacyImport,
  legacyDocuments = [],
}) => {
  const { notify } = useUiFeedback();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const retryFileInputRef = useRef<HTMLInputElement>(null);

  const [subView, setSubView] = useState<HubSubView>('all');
  const [uploadClientScope, setUploadClientScope] = useState<string>(selectedClientCode || 'AUTO');
  const [categoryOverride, setCategoryOverride] = useState<DocumentIntelligenceCategory | 'AUTO'>('AUTO');
  const [uploadYear, setUploadYear] = useState<string>(defaultFy || state.ui.fy || '2025-26');
  const [isDragging, setIsDragging] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [processingBatch, setProcessingBatch] = useState<{
    active: boolean;
    total: number;
    completed: number;
    currentFile: string;
    recentFiles: Array<{ fileName: string; category: string; status: string; totalMs?: number }>;
  } | null>(null);
  const [lastBatchResult, setLastBatchResult] = useState<DocumentBatchRecord | null>(null);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClient, setFilterClient] = useState<string>(selectedClientCode || 'ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [filterFormat, setFilterFormat] = useState<string>('ALL');
  const [txnPage, setTxnPage] = useState<number>(1);
  const [txnPageSize, setTxnPageSize] = useState<number>(100);

  // Detail Drawer state & in-session preview blobs + PDF unlock + jump-to-source
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [detailRightTab, setDetailRightTab] = useState<'extracted' | 'transactions' | 'mappings' | 'edit' | 'history'>('extracted');
  const [batchForm, setBatchForm] = useState<BatchManualCorrectionUpdates>({});
  const [editReason, setEditReason] = useState<string>('Practitioner review & verification');
  const [reviewComments, setReviewComments] = useState<string>('');
  const [retryTargetDocId, setRetryTargetDocId] = useState<string | null>(null);
  const [showLegacyPanel, setShowLegacyPanel] = useState(false);
  const [pdfUnlockTargetDocId, setPdfUnlockTargetDocId] = useState<string | null>(null);
  const [pdfUnlockPassword, setPdfUnlockPassword] = useState<string>('');
  const [synthesisClientOverride, setSynthesisClientOverride] = useState<string>(selectedClientCode || '');
  const [viewerJumpTarget, setViewerJumpTarget] = useState<{
    page?: number;
    sheetName?: string;
    cellRef?: string;
  } | null>(null);
  const [inspectedProvenance, setInspectedProvenance] = useState<FieldProvenanceDetail | null>(null);
  const sessionBlobsRef = useRef<Map<string, { blob: Blob; buffer: ArrayBuffer; mimeType: string }>>(new Map());

  const clients: ClientMaster[] = state.clients || [];
  const docRecords = state.documentIntelligenceRecords || [];
  const batches = state.documentBatches || [];
  const errorLogs = state.documentErrorLogs || [];
  const reconciliations = state.documentReconciliations || [];
  const legacyImports = state.itImports || [];

  useEffect(() => {
    if (selectedClientCode && selectedClientCode !== synthesisClientOverride) {
      setSynthesisClientOverride(selectedClientCode);
    }
  }, [selectedClientCode]);

  const activeDoc = useMemo(
    () => (activeDocId ? docRecords.find((d) => d.docId === activeDocId) || null : null),
    [docRecords, activeDocId]
  );

  useEffect(() => {
    if (!activeDoc) {
      setBatchForm({});
      return;
    }
    const numStr = (v: NullableFinancial | undefined) => (v === null || v === undefined ? '' : String(v));
    setBatchForm({
      clientCode: activeDoc.clientCode || 'UNMAPPED',
      pan: activeDoc.pan || '',
      extractedTaxpayerName: activeDoc.extractedTaxpayerName || '',
      tan: activeDoc.tan || '',
      gstin: activeDoc.gstin || '',
      ay: activeDoc.ay || '',
      fy: activeDoc.fy || '',
      itrFormType: activeDoc.itrExtract?.formType || '',
      itrRegime: activeDoc.itrExtract?.regime || '',
      itrAckNo: activeDoc.itrExtract?.ackNo || '',
      itrFilingDate: activeDoc.itrExtract?.filingDate || '',
      salaryIncome: numStr(activeDoc.extractedFinancials.salaryIncome),
      housePropertyIncome: numStr(activeDoc.extractedFinancials.housePropertyIncome),
      businessIncome: numStr(activeDoc.extractedFinancials.businessIncome),
      capitalGainsIncome: numStr(activeDoc.extractedFinancials.capitalGainsIncome),
      otherSourcesIncome: numStr(activeDoc.extractedFinancials.otherSourcesIncome),
      interestIncome: numStr(activeDoc.extractedFinancials.interestIncome),
      dividendIncome: numStr(activeDoc.extractedFinancials.dividendIncome),
      grossTotalIncome: numStr(activeDoc.extractedFinancials.grossTotalIncome),
      chapterViaDeductions: numStr(activeDoc.extractedFinancials.chapterViaDeductions),
      taxableIncome: numStr(activeDoc.extractedFinancials.taxableIncome),
      tdsAmount: numStr(activeDoc.extractedFinancials.tdsAmount),
      tcsAmount: numStr(activeDoc.extractedFinancials.tcsAmount),
      advanceSelfTax: numStr(activeDoc.extractedFinancials.advanceSelfTax),
      totalTaxPaidOrCredit: numStr(activeDoc.extractedFinancials.totalTaxPaidOrCredit),
      totalTaxLiability: numStr(activeDoc.extractedFinancials.totalTaxLiability),
      bankCreditsTotal: numStr(activeDoc.extractedFinancials.bankCreditsTotal),
      bankDebitsTotal: numStr(activeDoc.extractedFinancials.bankDebitsTotal),
    });
    setEditReason('Practitioner review & verification');
  }, [activeDoc]);

  // Server AI/OCR fallback for scanned PDFs / images when local text layer is sparse
  const ocrFallback = async (params: {
    fileName: string;
    mimeType: string;
    buffer: ArrayBuffer;
    textHint?: string;
  }) => {
    try {
      const bytes = new Uint8Array(params.buffer);
      if (bytes.byteLength > 4_000_000) return null;
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Data = btoa(binary);
      const resp = await fetch('/api/import/extract-document', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'include',
        body: JSON.stringify({
          fileName: params.fileName,
          mimeType: params.mimeType,
          base64Data,
          textContent: params.textHint,
          suiteHint: 'incometax',
          clientCode: uploadClientScope !== 'AUTO' ? uploadClientScope : undefined,
        }),
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      const payload = json?.extracted || (json?.rows || json?.summary || json?.extractedText ? json : null);
      if (!json?.success || !payload) return null;
      return {
        text: [payload.extractedText, payload.summary, JSON.stringify(payload.rows || [])].filter(Boolean).join('\n'),
        rows: payload.rows,
        summary: payload.summary,
        detectedPan: payload.detectedPan || undefined,
        detectedTan: payload.detectedTan || undefined,
        detectedAy: payload.detectedAy || undefined,
        detectedPeriod: payload.detectedPeriod || undefined,
      };
    } catch {
      return null;
    }
  };

  const handleIngestFiles = async (fileList: FileList | File[]) => {
    const fileArr = Array.from(fileList || []);
    if (fileArr.length === 0) return;

    setProcessingBatch({
      active: true,
      total: fileArr.length,
      completed: 0,
      currentFile: fileArr[0].name,
      recentFiles: [],
    });

    try {
      const rawInputs: UploadedRawFileInput[] = await Promise.all(
        fileArr.map(async (f) => {
          const buffer = await f.arrayBuffer();
          const blobMime = f.type || 'application/octet-stream';
          let previewDataUrl: string | undefined;
          if (f.size > 0 && f.size <= 1_800_000 && typeof FileReader !== 'undefined') {
            previewDataUrl = await new Promise<string | undefined>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
              reader.onerror = () => resolve(undefined);
              reader.readAsDataURL(f);
            });
          }
          return {
            fileName: f.name,
            mimeType: f.type,
            sizeBytes: f.size,
            buffer,
            previewDataUrl,
            _blobMime: blobMime,
          } as UploadedRawFileInput & { _blobMime: string };
        })
      );

      const buffersByName = new Map<string, { blob: Blob; buffer: ArrayBuffer; mimeType: string }>();
      for (const item of rawInputs as Array<UploadedRawFileInput & { _blobMime?: string }>) {
        const mime = item._blobMime || item.mimeType || 'application/octet-stream';
        buffersByName.set(item.fileName, {
          blob: new Blob([item.buffer], { type: mime }),
          buffer: item.buffer,
          mimeType: mime,
        });
      }

      const result = await processMultiFileDocumentBatch(rawInputs, {
        selectedClientCode: uploadClientScope !== 'AUTO' ? uploadClientScope : undefined,
        defaultFy: uploadYear,
        categoryOverride,
        uploaderName: actorName,
        clients,
        existingRecords: docRecords,
        concurrency: 4,
        onFileProgress: ({ completed, total, record }) => {
          setProcessingBatch((prev) => ({
            active: true,
            total,
            completed,
            currentFile: record.originalFileName,
            recentFiles: [
              {
                fileName: record.originalFileName,
                category: record.documentCategory,
                status: record.extractionStatus,
                totalMs: record.stageTimingsMs?.totalMs,
              },
              ...(prev?.recentFiles || []),
            ].slice(0, 6),
          }));
        },
        ocrFallback,
      });

      for (const rec of result.newRecords) {
        const entry = buffersByName.get(rec.originalFileName);
        if (entry) {
          sessionBlobsRef.current.set(rec.docId, entry);
        }
      }

      setLastBatchResult(result.batch);

      const mergedPreviewRecords = [...result.newRecords, ...(state.documentIntelligenceRecords || [])];
      const previewBatchState: AppState = {
        ...state,
        documentIntelligenceRecords: mergedPreviewRecords,
      };
      const syncPreview = syncCleanBatchRecordsToState({
        state: previewBatchState,
        docIds: result.newRecords.map((r) => r.docId),
        actorName,
        autoCreateClientFromPan: true,
      });

      onMutateState((prev) => {
        const mergedRecords = [...result.newRecords, ...(prev.documentIntelligenceRecords || [])];
        const mergedRecons = buildDocumentReconciliations(
          mergedRecords,
          prev.taxComputations || []
        );
        const withBatch: AppState = {
          ...prev,
          documentIntelligenceRecords: mergedRecords,
          documentBatches: [result.batch, ...(prev.documentBatches || [])],
          documentErrorLogs: [...result.errorEntries, ...(prev.documentErrorLogs || [])],
          documentReconciliations: mergedRecons,
        };
        const synced = syncCleanBatchRecordsToState({
          state: withBatch,
          docIds: result.newRecords.map((r) => r.docId),
          actorName,
          autoCreateClientFromPan: true,
        });
        return synced.nextState;
      }, `Processed & synced Document Intelligence Batch (${result.batch.totalFiles} file(s): ${result.batch.extractedCount} extracted, ${syncPreview.createdClients.length} client(s) created, ${result.batch.failedCount} failed)`);

      if (result.newRecords.length === 1) {
        setActiveDocId(result.newRecords[0].docId);
        setReviewComments(result.newRecords[0].reviewerComments || '');
      }

      if (syncPreview.syncedClientCodes.length === 1) {
        const primaryCode = syncPreview.syncedClientCodes[0];
        setSynthesisClientOverride(primaryCode);
        if (filterClient === 'UNMAPPED' || (filterClient !== 'ALL' && filterClient !== primaryCode)) {
          setFilterClient(primaryCode);
        }
        onSelectClient?.(primaryCode);
      } else if (syncPreview.syncedClientCodes.length > 0 && !synthesisClientOverride) {
        setSynthesisClientOverride(syncPreview.syncedClientCodes[0]);
      }

      notify(
        `Processed ${result.batch.totalFiles} file(s)`,
        result.batch.failedCount > 0 ? 'warning' : 'success',
        `Extracted: ${result.batch.extractedCount} · Synced to Direct Tax & Vault: ${syncPreview.syncedCount}${
          syncPreview.createdClients.length > 0
            ? ` · Auto-Created ${syncPreview.createdClients.length} Client(s)`
            : ''
        } · Warnings: ${result.batch.warningCount} · Failed: ${result.batch.failedCount}`
      );
    } catch (err: any) {
      notify('Batch ingestion failed', 'error', err?.message || 'Unexpected batch error');
    } finally {
      setProcessingBatch(null);
    }
  };

  const handleBatchSyncAllClean = () => {
    const eligibleIds = docRecords
      .filter(
        (d) =>
          !d.panMismatch &&
          d.extractionStatus === 'Extracted' &&
          d.validationStatus !== 'Failed' &&
          d.confidenceLevel !== 'Low' &&
          ((d.clientCode && d.clientCode !== 'UNMAPPED' && d.clientCode !== 'PAN_MISMATCH_REVIEW') ||
            Boolean(d.pan && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(d.pan.toUpperCase())))
      )
      .map((d) => d.docId);

    if (eligibleIds.length === 0) {
      notify(
        'Nothing Eligible to Sync',
        'info',
        'All extracted valid-PAN documents are already synced, or remaining files require password/OCR review.'
      );
      return;
    }

    const preview = syncCleanBatchRecordsToState({
      state,
      docIds: eligibleIds,
      actorName,
      autoCreateClientFromPan: true,
    });

    onMutateState(
      (prev) =>
        syncCleanBatchRecordsToState({
          state: prev,
          docIds: eligibleIds,
          actorName,
          autoCreateClientFromPan: true,
        }).nextState,
      `Batch synced ${preview.syncedCount} clean Document Intelligence file(s) & created ${preview.createdClients.length} client(s)`
    );

    if (preview.syncedClientCodes.length === 1) {
      setSynthesisClientOverride(preview.syncedClientCodes[0]);
      onSelectClient?.(preview.syncedClientCodes[0]);
    }
    notify(
      'All Clean Documents Synced',
      'success',
      `Synced ${preview.syncedCount} document(s) across Computation, ITR Studio & Vault.${
        preview.createdClients.length > 0
          ? ` Created ${preview.createdClients.length} client(s).`
          : ''
      }`
    );
  };

  const handleRetryRecord = async (
    doc: DocumentIntelligenceRecord,
    overrideBuffer?: ArrayBuffer,
    password?: string
  ) => {
    const cachedBuf = overrideBuffer || sessionBlobsRef.current.get(doc.docId)?.buffer;
    if (overrideBuffer) {
      sessionBlobsRef.current.set(doc.docId, {
        blob: new Blob([overrideBuffer], { type: doc.mimeType || 'application/octet-stream' }),
        buffer: overrideBuffer,
        mimeType: doc.mimeType || 'application/octet-stream',
      });
    }
    const res = await retryFailedDocumentRecord({
      record: doc,
      actorName,
      clients,
      overrideBuffer: cachedBuf,
      password,
    });
    onMutateState((prev) => {
      const nextDocs = (prev.documentIntelligenceRecords || []).map((r) =>
        r.docId === doc.docId ? res.updatedRecord : r
      );
      const nextErrors = res.newErrorEntry
        ? [res.newErrorEntry, ...(prev.documentErrorLogs || [])]
        : (prev.documentErrorLogs || []).map((e) =>
            e.docId === doc.docId
              ? { ...e, finalStatus: 'Resolved' as const, retryCount: res.updatedRecord.retryCount }
              : e
          );
      const withRetry: AppState = {
        ...prev,
        documentIntelligenceRecords: nextDocs,
        documentErrorLogs: nextErrors,
        documentReconciliations: buildDocumentReconciliations(nextDocs, prev.taxComputations || []),
      };
      if (res.updatedRecord.extractionStatus === 'Extracted') {
        return syncCleanBatchRecordsToState({
          state: withRetry,
          docIds: [doc.docId],
          actorName,
          autoCreateClientFromPan: true,
        }).nextState;
      }
      return withRetry;
    }, `Retried document extraction for ${doc.originalFileName}`);

    if (res.updatedRecord.extractionStatus === 'Extracted') {
      setPdfUnlockTargetDocId(null);
      setPdfUnlockPassword('');
    }

    notify(
      res.updatedRecord.extractionStatus === 'Failed' || res.updatedRecord.extractionStatus === 'Password Required'
        ? 'Retry requires attention'
        : 'Retry succeeded',
      res.updatedRecord.extractionStatus === 'Failed' || res.updatedRecord.extractionStatus === 'Password Required'
        ? 'warning'
        : 'success',
      `${doc.originalFileName} -> ${res.updatedRecord.extractionStatus}`
    );
  };

  const handleToggleTxnVerification = (docId: string, txnId: string, nextStatus: 'Verified' | 'Needs Review') => {
    onMutateState((prev) => {
      const nextDocs = (prev.documentIntelligenceRecords || []).map((d) => {
        if (d.docId !== docId || !d.interpretedTransactions) return d;
        return {
          ...d,
          interpretedTransactions: d.interpretedTransactions.map((tx) =>
            tx.id === txnId ? { ...tx, verificationStatus: nextStatus } : tx
          ),
          updatedAt: new Date().toISOString(),
        };
      });
      return { ...prev, documentIntelligenceRecords: nextDocs };
    }, `Marked extracted transaction ${txnId} as ${nextStatus}`);
  };

  const handleSaveMultiFieldEditAndSync = (e?: React.FormEvent, createClientIfMissing = false) => {
    if (e) e.preventDefault();
    if (!activeDoc) return;
    const reasonText = editReason.trim() || 'Practitioner review & verification';

    const batchRes = applyBatchManualCorrectionsToDocRecord({
      record: activeDoc,
      updates: batchForm,
      editedBy: actorName,
      reason: reasonText,
      clients,
    });

    const editedDoc = batchRes.updatedRecord;
    const canSyncNow =
      !editedDoc.panMismatch &&
      ((editedDoc.clientCode !== 'UNMAPPED' && editedDoc.clientCode !== 'PAN_MISMATCH_REVIEW') ||
        (createClientIfMissing && Boolean(editedDoc.pan && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(editedDoc.pan))));

    if (canSyncNow) {
      let syncedCode = editedDoc.clientCode;
      onMutateState((prev) => {
        const withEdited: AppState = {
          ...prev,
          documentIntelligenceRecords: (prev.documentIntelligenceRecords || []).map((r) =>
            r.docId === activeDoc.docId ? editedDoc : r
          ),
        };
        const synced = syncDocumentIntelligenceRecordToPracticeState({
          state: withEdited,
          docId: activeDoc.docId,
          actorName,
          markApproved: false,
          createClientIfMissing,
        });
        if (synced.syncedClientCode) syncedCode = synced.syncedClientCode;
        return synced.applied ? synced.nextState : withEdited;
      }, `Updated & synced ${activeDoc.originalFileName} (${batchRes.changedCount} field(s) modified)`);

      setDetailRightTab('extracted');
      notify(
        'Saved & Synced Across Direct Tax Suite',
        'success',
        `${batchRes.changedCount} field(s) saved and synced for client ${syncedCode}.`
      );
    } else {
      onMutateState((prev) => {
        const nextDocs = (prev.documentIntelligenceRecords || []).map((r) =>
          r.docId === activeDoc.docId ? editedDoc : r
        );
        return {
          ...prev,
          documentIntelligenceRecords: nextDocs,
          documentReconciliations: buildDocumentReconciliations(nextDocs, prev.taxComputations || []),
        };
      }, `Manual edit saved on ${activeDoc.originalFileName} (${batchRes.changedCount} field(s))`);

      setDetailRightTab('extracted');
      notify(
        'Field Changes Saved',
        editedDoc.panMismatch ? 'warning' : 'success',
        editedDoc.panMismatch
          ? 'Saved corrections; sync remains blocked until PAN mismatch is resolved.'
          : `${batchRes.changedCount} field(s) saved. Assign or create a Client to sync into Tax Computation & ITR.`
      );
    }
  };

  const handleCreateClientAndSync = (doc: DocumentIntelligenceRecord) => {
    const check = syncDocumentIntelligenceRecordToPracticeState({
      state,
      docId: doc.docId,
      actorName,
      markApproved: false,
      createClientIfMissing: true,
    });
    if (!check.applied) {
      notify('Cannot Create Client & Sync', 'warning', check.blockedReason || 'Valid 10-character PAN is required.');
      return;
    }
    onMutateState(
      (prev) =>
        syncDocumentIntelligenceRecordToPracticeState({
          state: prev,
          docId: doc.docId,
          actorName,
          markApproved: false,
          createClientIfMissing: true,
        }).nextState,
      `Created/linked client ${check.syncedClientCode} from PAN ${doc.pan} & synced ${doc.originalFileName}`
    );
    notify(
      `Synced to ${check.syncedClientCode}`,
      'success',
      check.createdClient
        ? `Created client ${check.createdClient.code} (${check.createdClient.name}) and populated ITR, Computation & Vault.`
        : `Linked to ${check.syncedClientCode} and synced across Direct Tax Suite.`
    );
  };

  const handleApproveDoc = (docId: string, applyToComputation: boolean) => {
    const check = approveDocumentIntelligenceInState({
      state,
      docId,
      actorName,
      comments: reviewComments,
      applyToComputation,
    });
    if (!check.applied) {
      notify('Approval / Apply Blocked', 'error', check.blockedReason || 'Validation constraint blocked approval.');
      return;
    }
    onMutateState(
      (prev) =>
        approveDocumentIntelligenceInState({
          state: prev,
          docId,
          actorName,
          comments: reviewComments,
          applyToComputation,
        }).nextState,
      applyToComputation
        ? `Approved & applied Document Intelligence record ${docId} across Direct Tax Suite`
        : `Approved Document Intelligence record ${docId}`
    );
    notify(
      applyToComputation ? 'Approved & Synced Everywhere' : 'Document Approved',
      'success',
      applyToComputation
        ? 'Verified figures committed to ITR Filings, Tax Computation, Form Studio & Vault.'
        : 'Extraction marked Approved.'
    );
  };

  const handleRefreshReconciliation = () => {
    onMutateState((prev) => ({
      ...prev,
      documentReconciliations: buildDocumentReconciliations(
        prev.documentIntelligenceRecords || [],
        prev.taxComputations || []
      ),
    }), 'Refreshed cross-source AIS/TIS/26AS/ITR reconciliation');
    notify('Reconciliation refreshed', 'success', 'Evaluated AIS, TIS, Form 26AS, ITR, Form 16, Bank & Computations.');
  };

  const handleDeleteDocRecord = (doc: DocumentIntelligenceRecord) => {
    onMutateState((prev) => {
      const nextDocs = (prev.documentIntelligenceRecords || []).filter((d) => d.docId !== doc.docId);
      return {
        ...prev,
        documentIntelligenceRecords: nextDocs,
        documentReconciliations: buildDocumentReconciliations(nextDocs, prev.taxComputations || []),
      };
    }, `Deleted document intelligence record ${doc.originalFileName}`);
    if (activeDocId === doc.docId) setActiveDocId(null);
    notify('Document record removed', 'info', doc.originalFileName);
  };

  const handleDownloadJsonSummary = (doc: DocumentIntelligenceRecord) => {
    const payload = {
      docId: doc.docId,
      batchId: doc.batchId,
      originalFileName: doc.originalFileName,
      storedFileName: doc.storedFileName,
      sha256Hash: doc.sha256Hash,
      documentCategory: doc.documentCategory,
      clientCode: doc.clientCode,
      clientName: doc.clientName,
      pan: doc.pan,
      ay: doc.ay,
      fy: doc.fy,
      taxYear: doc.taxYear,
      governingAct: doc.governingAct,
      statuses: {
        uploadStatus: doc.uploadStatus,
        extractionStatus: doc.extractionStatus,
        validationStatus: doc.validationStatus,
        reviewStatus: doc.reviewStatus,
      },
      extractedFinancials: doc.extractedFinancials,
      missingFields: doc.missingFields,
      manualCorrections: doc.manualCorrections,
      auditHistory: doc.auditHistory,
      rawJson: doc.rawJsonString ? JSON.parse(doc.rawJsonString) : undefined,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.originalFileName.replace(/\.[^.]+$/, '')}_extracted.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportErrorLogCsv = () => {
    const headers = ['Timestamp', 'Original File Name', 'Stage', 'Error Category', 'Description', 'Retry Count', 'Parser Version', 'User Action', 'Final Status'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = errorLogs.map((e) =>
      [e.timestamp, e.originalFileName, e.stage, e.errorCategory, e.errorDescription, e.retryCount, e.parserVersion, e.userAction, e.finalStatus]
        .map(esc)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Document_Error_Log_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Filtered rows
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    docRecords.forEach((d) => {
      if (d.ay) set.add(`AY ${d.ay}`);
      else if (d.fy) set.add(`FY ${d.fy}`);
    });
    return Array.from(set).sort().reverse();
  }, [docRecords]);

  const availableFormats = useMemo(() => {
    const set = new Set<string>();
    docRecords.forEach((d) => {
      if (d.detectedFormat) set.add(d.detectedFormat);
    });
    return Array.from(set).sort();
  }, [docRecords]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docRecords.filter((d) => {
      if (filterClient !== 'ALL' && d.clientCode !== filterClient) return false;
      if (filterCategory !== 'ALL' && d.documentCategory !== filterCategory) return false;
      if (filterFormat !== 'ALL' && d.detectedFormat !== filterFormat) return false;
      if (filterYear !== 'ALL') {
        const label = d.ay ? `AY ${d.ay}` : d.fy ? `FY ${d.fy}` : '';
        if (label !== filterYear) return false;
      }
      if (filterStatus !== 'ALL') {
        const matchesStatus =
          d.extractionStatus === filterStatus ||
          d.validationStatus === filterStatus ||
          d.reviewStatus === filterStatus ||
          d.uploadStatus === filterStatus;
        if (!matchesStatus) return false;
      }
      if (!q) return true;
      return (
        d.originalFileName.toLowerCase().includes(q) ||
        (d.pan || '').toLowerCase().includes(q) ||
        (d.clientName || '').toLowerCase().includes(q) ||
        (d.clientCode || '').toLowerCase().includes(q) ||
        (d.ay || '').toLowerCase().includes(q) ||
        d.documentCategory.toLowerCase().includes(q) ||
        (d.interpretedTransactions || []).some(
          (tx) =>
            tx.originalDescription.toLowerCase().includes(q) ||
            tx.interpretedDescription.toLowerCase().includes(q) ||
            tx.reportingEntity.toLowerCase().includes(q)
        )
      );
    });
  }, [docRecords, filterClient, filterCategory, filterStatus, filterYear, filterFormat, searchQuery]);

  const interpretedTxns = useMemo(
    () =>
      filteredDocs.flatMap((doc) =>
        (doc.interpretedTransactions || []).map((tx) => ({ doc, tx }))
      ),
    [filteredDocs]
  );

  const txnTotalPages = Math.max(1, Math.ceil(interpretedTxns.length / txnPageSize));
  const safeTxnPage = Math.min(txnPage, txnTotalPages);
  const pagedInterpretedTxns = useMemo(() => {
    const start = (safeTxnPage - 1) * txnPageSize;
    return interpretedTxns.slice(start, start + txnPageSize);
  }, [interpretedTxns, safeTxnPage, txnPageSize]);

  const aisTisDocs = useMemo(
    () => filteredDocs.filter((d) => d.documentCategory === 'AIS' || d.documentCategory === 'TIS'),
    [filteredDocs]
  );

  const form26AsDocs = useMemo(
    () => filteredDocs.filter((d) => d.documentCategory === 'Form26AS'),
    [filteredDocs]
  );

  const form168Docs = useMemo(
    () => filteredDocs.filter((d) => d.documentCategory === 'Form168'),
    [filteredDocs]
  );

  const metrics = useMemo(() => {
    const total = docRecords.length;
    const extracted = docRecords.filter((d) => d.extractionStatus === 'Extracted').length;
    const mismatchOrFailed = docRecords.filter((d) => d.panMismatch || d.extractionStatus === 'Failed').length;
    const pendingReview = docRecords.filter(
      (d) =>
        d.reviewStatus === 'Pending Review' ||
        d.reviewStatus === 'PAN Mismatch Blocked' ||
        d.extractionStatus === 'Password Required' ||
        d.extractionStatus === 'OCR / Review Required' ||
        d.extractionStatus === 'Partial'
    ).length;
    const reconIssues = reconciliations.filter((r) => r.status !== 'Matched').length;
    return { total, extracted, mismatchOrFailed, pendingReview, reconIssues };
  }, [docRecords, reconciliations]);

  const unsyncedCleanCount = useMemo(
    () =>
      docRecords.filter(
        (d) =>
          !d.panMismatch &&
          d.extractionStatus === 'Extracted' &&
          d.validationStatus !== 'Failed' &&
          d.confidenceLevel !== 'Low' &&
          (d.reviewStatus !== 'Applied to Return' ||
            d.clientCode === 'UNMAPPED' ||
            !clients.some((c) => c.code === d.clientCode))
      ).length,
    [docRecords, clients]
  );

  const synthesisClients = useMemo(() => {
    const codeSet = new Set<string>();
    docRecords.forEach((d) => {
      if (d.clientCode && d.clientCode !== 'UNMAPPED' && d.clientCode !== 'PAN_MISMATCH_REVIEW') {
        codeSet.add(d.clientCode);
      }
    });
    return Array.from(codeSet)
      .map((code) => clients.find((c) => c.code === code))
      .filter((c): c is ClientMaster => Boolean(c));
  }, [docRecords, clients]);

  const activeSynthesisClientCode = useMemo(() => {
    if (
      filterClient !== 'ALL' &&
      filterClient !== 'UNMAPPED' &&
      filterClient !== 'PAN_MISMATCH_REVIEW' &&
      clients.some((c) => c.code === filterClient)
    ) {
      return filterClient;
    }
    if (synthesisClientOverride && clients.some((c) => c.code === synthesisClientOverride)) {
      return synthesisClientOverride;
    }
    if (synthesisClients[0]) return synthesisClients[0].code;
    return selectedClientCode || '';
  }, [filterClient, synthesisClientOverride, synthesisClients, clients, selectedClientCode]);

  const synthesisSummary = useMemo(() => {
    if (!activeSynthesisClientCode) return null;
    const clientObj = clients.find((c) => c.code === activeSynthesisClientCode) || null;
    const clientDocs = docRecords.filter((d) => d.clientCode === activeSynthesisClientCode);
    const comps = (state.taxComputations || []).filter((c) => c.code === activeSynthesisClientCode);
    const activeComp =
      comps.find((c) => c.fy === (defaultFy || state.ui?.fy)) || comps[0] || null;
    const clientItrs = (state.itrFilings || []).filter((f) => f.code === activeSynthesisClientCode);
    const activeItr =
      clientItrs.find((f) => f.fy === (activeComp?.fy || defaultFy || state.ui?.fy)) ||
      clientItrs[0] ||
      null;
    const clientCanons = Object.values(state.canonicalItrReturns || {})
      .filter((r) => r.clientCode === activeSynthesisClientCode)
      .sort((a, b) => (b.lastSavedAt || '').localeCompare(a.lastSavedAt || ''));
    const activeCanon = clientCanons[0] || null;
    const clientChallans = (state.itChallans280 || []).filter(
      (c) => c.code === activeSynthesisClientCode
    );
    const clientVaultDocs = (state.centralDocuments || []).filter(
      (d) => d.clientCode === activeSynthesisClientCode && !d.isArchived
    );

    if (!clientObj && clientDocs.length === 0 && !activeComp) return null;

    const salary = activeComp?.salaryIncome ?? 0;
    const hp = activeComp?.housePropertyIncome ?? 0;
    const pgbp = activeComp?.businessIncome ?? 0;
    const cg = activeComp?.capitalGains ?? 0;
    const os = activeComp?.otherSources ?? 0;
    const gti = salary + hp + pgbp + cg + os;
    const via =
      (activeComp?.deductions80C ?? 0) +
      (activeComp?.deductions80D ?? 0) +
      (activeComp?.deductionsOther ?? 0);
    const taxableIncome = Math.max(0, gti - via);
    const tds = activeComp
      ? Math.max(
          0,
          (activeComp.tdsAndAdvanceTax || 0) -
            (activeComp.advanceTaxPaid || 0) -
            (activeComp.selfAssessmentTax || 0) -
            (activeComp.tcsCollected || 0) -
            (activeComp.foreignTaxCredit || 0)
        )
      : 0;
    const advSa = (activeComp?.advanceTaxPaid || 0) + (activeComp?.selfAssessmentTax || 0);
    const tcs = activeComp?.tcsCollected || 0;
    const ftc = activeComp?.foreignTaxCredit || 0;
    const totalCredits = tds + advSa + tcs + ftc;

    const regimeCompare =
      activeComp && (activeComp.oldRegimeTax > 0 || activeComp.newRegimeTax > 0)
        ? {
            oldTax: activeComp.oldRegimeTax,
            newTax: activeComp.newRegimeTax,
            recommended: activeComp.recommendedRegime,
            saving: Math.abs(activeComp.oldRegimeTax - activeComp.newRegimeTax),
          }
        : (() => {
            const calc = computeOldVsNewTax({
              category: activeComp?.category || 'Individual (<60)',
              salaryIncome: salary,
              housePropertyIncome: hp,
              businessIncome: pgbp,
              capitalGains: cg,
              otherSources: os,
              deductions80C: activeComp?.deductions80C || 0,
              deductions80D: activeComp?.deductions80D || 0,
              deductionsOther: activeComp?.deductionsOther || 0,
            });
            return {
              oldTax: calc.oldTotalTax,
              newTax: calc.newTotalTax,
              recommended: calc.recommended,
              saving: Math.abs(calc.oldTotalTax - calc.newTotalTax),
            };
          })();

    const preferredForm =
      activeCanon?.formType || activeItr?.itrForm || (pgbp !== 0 ? 'ITR-3' : cg !== 0 ? 'ITR-2' : 'ITR-1');

    return {
      clientCode: activeSynthesisClientCode,
      clientObj,
      clientDocs,
      activeComp,
      activeItr,
      activeCanon,
      clientChallans,
      clientVaultDocs,
      preferredForm,
      salary,
      hp,
      pgbp,
      cg,
      os,
      gti,
      via,
      taxableIncome,
      tds,
      tcs,
      advSa,
      ftc,
      totalCredits,
      regimeCompare,
    };
  }, [
    activeSynthesisClientCode,
    clients,
    docRecords,
    state.taxComputations,
    state.itrFilings,
    state.canonicalItrReturns,
    state.itChallans280,
    state.centralDocuments,
    defaultFy,
    state.ui?.fy,
  ]);

  return (
    <div className="space-y-5 text-xs">
      {/* Hidden Retry File Picker */}
      <input
        ref={retryFileInputRef}
        type="file"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f || !retryTargetDocId) return;
          const doc = docRecords.find((r) => r.docId === retryTargetDocId);
          setRetryTargetDocId(null);
          if (!doc) return;
          const buf = await f.arrayBuffer();
          await handleRetryRecord(doc, buf);
        }}
      />

      {/* TOP MULTI-FILE UPLOADER & CLIENT ISOLATION PANEL */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37]" />
              <span>Multi-File Pre-filled Data, Form 26AS &amp; Document Intelligence</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-3xl">
              Upload multiple AIS, TIS, Form 26AS, Form 168, ITR JSON, Form 16, Bank Statements, PAN Cards, or ZIP archives together.
              Analyzed documents automatically create/enrich Client Master profiles, populate full ITR Schedules &amp; Computation Workbooks, and archive into Client Document Vault.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unsyncedCleanCount > 0 && (
              <button
                type="button"
                onClick={handleBatchSyncAllClean}
                className="px-3 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>Sync All Clean Docs &amp; Create Clients ({unsyncedCleanCount})</span>
              </button>
            )}
            {onAddLegacyItDocument && (
              <button
                type="button"
                onClick={onAddLegacyItDocument}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold cursor-pointer whitespace-nowrap"
              >
                + Manual Working Paper
              </button>
            )}
            <button
              type="button"
              onClick={() => setSubView('completeness')}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#d4af37]" />
              <span>Completeness &amp; Requests</span>
            </button>
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-[#881337] dark:text-[#d4af37]" />
              <span>Master Report (A–G)</span>
            </button>
            <button
              type="button"
              onClick={handleRefreshReconciliation}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reconcile All Sources</span>
            </button>
          </div>
        </div>

        {/* Upload Configuration Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Client Scope (Per-File PAN Check)</span>
            <select
              value={uploadClientScope}
              onChange={(e) => setUploadClientScope(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="AUTO">Auto-Detect Client &amp; PAN per File</option>
              {clients.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name} ({c.pan})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Document Category Hint</span>
            <select
              value={categoryOverride}
              onChange={(e) => setCategoryOverride(e.target.value as any)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Fallback FY (If Missing in Doc)</span>
            <input
              type="text"
              value={uploadYear}
              onChange={(e) => setUploadYear(e.target.value)}
              placeholder="2025-26"
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono font-semibold"
            />
          </label>
        </div>

        {/* Multi-File Drop Zone */}
        <div
          onClick={() => !processingBatch?.active && fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!processingBatch?.active) setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
            if (!processingBatch?.active && e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
              void handleIngestFiles(e.dataTransfer.files);
            }
          }}
          className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition space-y-2 ${
            isDragging
              ? 'border-[#881337] bg-rose-50/60 dark:bg-rose-950/20'
              : 'border-slate-300 dark:border-slate-700 hover:border-[#0f2145] dark:hover:border-[#d4af37] bg-slate-50/50 dark:bg-slate-950/40'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-[#881337] text-white flex items-center justify-center mx-auto">
            <Upload className="w-5 h-5" />
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {processingBatch?.active
              ? `Parallel Engine: ${processingBatch.completed}/${processingBatch.total} done — "${processingBatch.currentFile}"`
              : 'Drop multiple files here or click to select (6, 10, or 25+ mixed tax files)'}
          </div>
          {processingBatch?.active && (
            <div className="max-w-xl mx-auto space-y-1.5 pt-1">
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#0f2145] dark:bg-[#d4af37] transition-all duration-200"
                  style={{
                    width: `${processingBatch.total > 0 ? Math.min(100, Math.round((processingBatch.completed / processingBatch.total) * 100)) : 0}%`,
                  }}
                />
              </div>
              {processingBatch.recentFiles.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  {processingBatch.recentFiles.map((rf, i) => (
                    <span key={i} className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      {rf.fileName} · {rf.category} · {rf.status}{rf.totalMs ? ` (${rf.totalMs}ms)` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          <p className="text-slate-500 dark:text-slate-400">
            Supports <code>.json</code> (ITR/AIS/TIS/26AS), <code>.pdf</code> (Searchable/Scanned/Encrypted Form 16/16A/26AS/PAN),{' '}
            <code>.xlsx</code>/<code>.xlsm</code>/<code>.xls</code>/<code>.csv</code>/<code>.tsv</code>, <code>.docx</code>/<code>.doc</code>,{' '}
            <code>.html</code>, <code>.xml</code>, <code>.zip</code>, folders, camera scans, and images (<code>.png</code>/<code>.jpg</code>/<code>.tiff</code>/<code>.bmp</code>).
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              disabled={Boolean(processingBatch?.active)}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#d4af37]" />
              <span>Select Multiple Files / ZIP</span>
            </button>
            <button
              type="button"
              disabled={Boolean(processingBatch?.active)}
              onClick={() => folderInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#d4af37]" />
              <span>Upload Entire Folder</span>
            </button>
            <button
              type="button"
              disabled={Boolean(processingBatch?.active)}
              onClick={() => setScannerOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Camera className="w-3.5 h-3.5 text-[#881337] dark:text-[#d4af37]" />
              <span>Scan / Camera Capture</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".json,.pdf,.xlsx,.xlsm,.xls,.csv,.tsv,.xml,.html,.htm,.doc,.docx,.zip,.txt,.png,.jpg,.jpeg,.tif,.tiff,.bmp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleIngestFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error non-standard folder selection attribute
            webkitdirectory=""
            directory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleIngestFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
        </div>

        {/* Last Batch Execution Summary */}
        {lastBatchResult && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11.5px]">
              <span className="font-sans font-bold text-slate-900 dark:text-slate-100">
                Latest Batch ({lastBatchResult.batchId}):
              </span>
              <span className="text-slate-700 dark:text-slate-300">{lastBatchResult.totalFiles} files uploaded</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">{lastBatchResult.extractedCount} extracted</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 dark:text-amber-400 font-bold">{lastBatchResult.warningCount} warnings</span>
              <span aria-hidden="true">·</span>
              <span className="text-rose-700 dark:text-rose-400 font-bold">{lastBatchResult.failedCount} failed</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-600 dark:text-slate-400">{lastBatchResult.duplicateCount} duplicates</span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {docRecords
                .filter((d) => lastBatchResult.docIds.includes(d.docId))
                .slice(0, 6)
                .map((d) => d.originalFileName)
                .join(' · ')}
            </div>
          </div>
        )}
      </div>

      {/* CLEAN WORKSPACE METRIC STRIP (Tabular Numerals, No Pill Clutter) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-slate-500 dark:text-slate-400 font-medium">Independent Documents</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {metrics.total}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-slate-500 dark:text-slate-400 font-medium">Cleanly Extracted</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {metrics.extracted}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-slate-500 dark:text-slate-400 font-medium">Pending Practitioner Review</div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {metrics.pendingReview}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-slate-500 dark:text-slate-400 font-medium">PAN Mismatches / Failed</div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-1">
            {metrics.mismatchOrFailed}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-slate-500 dark:text-slate-400 font-medium">Reconciliation Alerts</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {metrics.reconIssues}
          </div>
        </div>
      </div>

      {/* CROSS-DOCUMENT TAX & CLIENT INTELLIGENCE SYNTHESIS */}
      {synthesisSummary && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <span className="font-sans font-semibold text-[#881337] dark:text-[#f5d061]">
                  Cross-Document Client &amp; Tax Synthesis
                </span>
                <span aria-hidden="true">·</span>
                <span>{synthesisSummary.clientObj?.code || synthesisSummary.clientCode}</span>
                <span aria-hidden="true">·</span>
                <span>PAN {synthesisSummary.clientObj?.pan || synthesisSummary.activeComp?.pan || 'Pending'}</span>
                <span aria-hidden="true">·</span>
                <span>FY {synthesisSummary.activeComp?.fy || defaultFy || state.ui?.fy || '2025-26'}</span>
                <span aria-hidden="true">·</span>
                <span>{synthesisSummary.clientDocs.length} doc(s) analyzed</span>
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 truncate">
                <Building2 className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37] shrink-0" />
                <span className="truncate">
                  {synthesisSummary.clientObj?.name || synthesisSummary.activeComp?.assesseeName || synthesisSummary.clientCode}
                </span>
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                  ({synthesisSummary.clientObj?.constitution || synthesisSummary.activeComp?.category || 'Assessee'})
                </span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {synthesisClients.length > 1 && (
                <select
                  value={activeSynthesisClientCode}
                  onChange={(e) => {
                    setSynthesisClientOverride(e.target.value);
                    onSelectClient?.(e.target.value);
                  }}
                  aria-label="Select Client for Tax Synthesis"
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
                >
                  {synthesisClients.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              )}
              {onOpenMasterWorkbook && (
                <button
                  type="button"
                  onClick={() => onOpenMasterWorkbook(synthesisSummary.clientCode)}
                  className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Calculator className="w-3.5 h-3.5 text-[#d4af37]" />
                  <span>Open Master Workbook</span>
                </button>
              )}
              {onOpenFormStudio && (
                <button
                  type="button"
                  onClick={() => onOpenFormStudio(synthesisSummary.clientCode, synthesisSummary.preferredForm)}
                  className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Open {synthesisSummary.preferredForm} Studio</span>
                </button>
              )}
              {onOpenClientVault && (
                <button
                  type="button"
                  onClick={() => onOpenClientVault(synthesisSummary.clientCode)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FolderCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Open Client Vault ({synthesisSummary.clientVaultDocs.length})</span>
                </button>
              )}
              {onOpenTaxEngine && (
                <button
                  type="button"
                  onClick={() => onOpenTaxEngine(synthesisSummary.clientCode)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Tax Engine</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Aggregated 5-Head Matrix + Credits + Regime Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-3">Statutory Tax Head / Component</th>
                    <th className="py-2 px-3 text-right">Synced Amount (₹)</th>
                    <th className="py-2 px-3">Target Destination Module</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-[11.5px]">
                  <tr>
                    <td className="py-1.5 px-3 font-medium text-slate-800 dark:text-slate-200">Income from Salary (Net u/s 16)</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      ₹ {synthesisSummary.salary.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-3 text-slate-500 dark:text-slate-400">Workbook Page 1 · ITR Schedule S</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-medium text-slate-800 dark:text-slate-200">Income from House Property</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      ₹ {synthesisSummary.hp.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-3 text-slate-500 dark:text-slate-400">Schedule HP (24(b) / Let-out)</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-medium text-slate-800 dark:text-slate-200">Business / Profession (PGBP)</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      ₹ {synthesisSummary.pgbp.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-3 text-slate-500 dark:text-slate-400">Schedule BP / 44AD / 44ADA</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-medium text-slate-800 dark:text-slate-200">Capital Gains (STCG + LTCG)</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      ₹ {synthesisSummary.cg.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-3 text-slate-500 dark:text-slate-400">Schedule CG (111A / 112A / Sec 54)</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-medium text-slate-800 dark:text-slate-200">Income from Other Sources</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      ₹ {synthesisSummary.os.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-3 text-slate-500 dark:text-slate-400">Schedule OS (Interest · Dividend)</td>
                  </tr>
                  <tr className="bg-slate-50/70 dark:bg-slate-950/50">
                    <td className="py-1.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                      Gross Total Income / Ch. VI-A Deductions / Taxable Income
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-[#0f2145] dark:text-[#f5d061]">
                      ₹ {synthesisSummary.gti.toLocaleString('en-IN')} − ₹ {synthesisSummary.via.toLocaleString('en-IN')} = ₹ {synthesisSummary.taxableIncome.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-3 text-slate-600 dark:text-slate-300">
                      80C / 80D / 80CCD / 80G / 80TTA
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-semibold text-emerald-800 dark:text-emerald-300">
                      Tax Credits &amp; Challans (TDS + TCS + Adv/SA + FTC)
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                      ₹ {synthesisSummary.totalCredits.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-3 font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
                      TDS {synthesisSummary.tds.toLocaleString('en-IN')} · TCS {synthesisSummary.tcs.toLocaleString('en-IN')} · Adv/SA {synthesisSummary.advSa.toLocaleString('en-IN')} · FTC {synthesisSummary.ftc.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-4 space-y-3">
              {/* Old vs New Regime Impact */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2">
                <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                  <span>Old vs New Regime Comparison</span>
                  <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                    Optimal: {synthesisSummary.regimeCompare.recommended}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11.5px]">
                  <div className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <div className="font-sans text-[10.5px] text-slate-500 dark:text-slate-400">New Regime Tax</div>
                    <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      ₹ {Math.round(synthesisSummary.regimeCompare.newTax).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <div className="font-sans text-[10.5px] text-slate-500 dark:text-slate-400">Old Regime Tax</div>
                    <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      ₹ {Math.round(synthesisSummary.regimeCompare.oldTax).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  Regime Delta: <strong>₹ {Math.round(synthesisSummary.regimeCompare.saving).toLocaleString('en-IN')}</strong> saved under {synthesisSummary.regimeCompare.recommended} Regime
                </div>
              </div>

              {/* Destination Propagation Checklist */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-1.5 text-[11px]">
                <div className="font-bold text-slate-900 dark:text-slate-100 mb-1">
                  Destination Sync Coverage
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Client Master Profile</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {synthesisSummary.clientObj ? `Active (${synthesisSummary.clientObj.code})` : 'Pending'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Computation &amp; Workbook</span>
                  <span className={`font-semibold ${synthesisSummary.activeComp ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {synthesisSummary.activeComp ? `Synced (FY ${synthesisSummary.activeComp.fy})` : 'Awaiting clean doc'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">ITR Filing &amp; Form Studio</span>
                  <span className={`font-semibold ${synthesisSummary.activeCanon ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {synthesisSummary.activeCanon
                      ? `${synthesisSummary.activeCanon.formType} · AY ${synthesisSummary.activeCanon.ay}`
                      : synthesisSummary.activeItr
                      ? `${synthesisSummary.activeItr.itrForm} Tracked`
                      : 'Not yet generated'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Challan 280 Register</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                    {synthesisSummary.clientChallans.length} challan(s)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Client Document Vault</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                    {synthesisSummary.clientVaultDocs.length} active file(s)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SEGMENTED NAVIGATION BAR + FILTER TOOLBAR */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {[
              { id: 'all' as HubSubView, label: `All Documents (${filteredDocs.length})` },
              { id: 'transactions' as HubSubView, label: `Transactions & Descriptions (${interpretedTxns.length})` },
              { id: 'ais_tis' as HubSubView, label: `AIS / TIS View (${aisTisDocs.length})` },
              { id: 'form26as' as HubSubView, label: `Form 26AS (≤ AY 2026-27) (${form26AsDocs.length})` },
              { id: 'form168' as HubSubView, label: `Form 168 (Sec 510 / Rule 245) (${form168Docs.length})` },
              { id: 'reconcile' as HubSubView, label: `Reconciliation & Gaps (${reconciliations.length})` },
              { id: 'master_recon' as HubSubView, label: 'Master Recon Center' },
              { id: 'completeness' as HubSubView, label: 'Client Completeness & Requests' },
              { id: 'errors' as HubSubView, label: `Processing Error Log (${errorLogs.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`px-3 py-1.5 rounded-md font-semibold transition cursor-pointer whitespace-nowrap ${
                  subView === tab.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search file, description, PAN, entity..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-56"
              />
            </div>
            <select
              value={filterClient}
              onChange={(e) => setFilterClient(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="ALL">All Clients</option>
              <option value="UNMAPPED">Unmapped Only</option>
              <option value="PAN_MISMATCH_REVIEW">PAN Mismatch Alerts</option>
              {clients.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="ALL">All Document Types</option>
              {CATEGORY_OPTIONS.filter((c) => c.value !== 'AUTO').map((c) => (
                <option key={c.value} value={c.value}>
                  {c.value}
                </option>
              ))}
            </select>
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="ALL">All AY / FY</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <select
              value={filterFormat}
              onChange={(e) => setFilterFormat(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="ALL">All Formats</option>
              {availableFormats.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="ALL">All Statuses</option>
              <option value="Extracted">Extracted</option>
              <option value="Partial">Partial</option>
              <option value="OCR / Review Required">OCR / Review Required</option>
              <option value="Password Required">Password Required</option>
              <option value="Failed">Failed</option>
              <option value="PAN Mismatch Blocked">PAN Mismatch Blocked</option>
              <option value="Duplicate Detected">Duplicate Detected</option>
              <option value="Approved">Approved</option>
              <option value="Applied to Return">Applied to Return</option>
            </select>
          </div>
        </div>

        {/* UNMAPPED VALID-PAN QUICK SYNC BANNER */}
        {docRecords.some((d) => d.clientCode === 'UNMAPPED' && d.pan && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(d.pan)) && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-amber-900 dark:text-amber-200">
              <strong>Unmapped PAN Documents Detected:</strong>{' '}
              {docRecords.filter((d) => d.clientCode === 'UNMAPPED' && d.pan).length} uploaded file(s) have valid PANs not yet synced into Client Master.
            </div>
            <button
              type="button"
              onClick={handleBatchSyncAllClean}
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              Auto-Create Clients &amp; Sync All
            </button>
          </div>
        )}

        {/* SUB-VIEW 1: ALL DOCUMENTS (11-COLUMN TABLE) */}
        {subView === 'all' && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg">
            {filteredDocs.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 text-slate-500 dark:text-slate-400">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  No uploaded files in Document Intelligence queue yet
                </div>
                <p>
                  Upload one or multiple files above (AIS JSON, Form 26AS PDF, Pre-filled ITR JSON, Form 16 PDF, Bank Excel, or PAN PDF) to see independent file-by-file extraction and cross-source reconciliation.
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3 font-mono">Sl. No.</th>
                    <th className="py-2.5 px-3">Original File Name</th>
                    <th className="py-2.5 px-3">Document Type</th>
                    <th className="py-2.5 px-3">Client Name</th>
                    <th className="py-2.5 px-3">PAN</th>
                    <th className="py-2.5 px-3">AY / FY</th>
                    <th className="py-2.5 px-3">Upload Date</th>
                    <th className="py-2.5 px-3">Extraction Status</th>
                    <th className="py-2.5 px-3">Validation Status</th>
                    <th className="py-2.5 px-3">Review Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredDocs.map((doc, idx) => (
                    <tr
                      key={doc.docId}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${
                        doc.panMismatch ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 max-w-[230px]">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDocId(doc.docId);
                            setReviewComments(doc.reviewerComments || '');
                            setDetailRightTab('extracted');
                          }}
                          className="font-bold text-slate-900 dark:text-slate-100 hover:underline text-left truncate block w-full cursor-pointer"
                          title={doc.originalFileName}
                        >
                          {doc.originalFileName}
                        </button>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono truncate">
                          {doc.detectedFormat} · {(doc.fileSizeBytes / 1024).toFixed(1)} KB · v{doc.versionNumber}
                          {doc.uploadStatus === 'Duplicate Detected' ? ' · Duplicate SHA-256' : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        <div>{doc.documentCategory}</div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {doc.categoryConfidence} conf.
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 max-w-[160px] truncate">
                          {doc.clientName}
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                          {doc.clientCode}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {doc.pan || 'Not Available'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                        <div>{doc.ay ? `AY ${doc.ay}` : 'Not Available'}</div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {doc.fy ? `FY ${doc.fy}` : 'FY Not Available'}
                          {doc.governingAct === 'ACT_2025' ? ' · 2025 Act' : doc.governingAct === 'ACT_1961' ? ' · 1961 Act' : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {new Date(doc.uploadedAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold ${statusTone(doc.extractionStatus)}`}>
                          {doc.extractionStatus}
                        </span>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {doc.processingStage16 || resolve16StageProcessingStatus(doc)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold ${statusTone(doc.validationStatus)}`}>
                          {doc.validationStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold ${statusTone(doc.reviewStatus)}`}>
                          {doc.reviewStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDocId(doc.docId);
                              setReviewComments(doc.reviewerComments || '');
                              setDetailRightTab('extracted');
                            }}
                            title="View Original & Extracted Data Side-by-Side"
                            className="px-2 py-1 rounded bg-[#0f2145] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3 text-[#d4af37]" />
                            <span>Inspect</span>
                          </button>
                          {doc.extractionStatus === 'Password Required' && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveDocId(doc.docId);
                                setPdfUnlockTargetDocId(doc.docId);
                                setPdfUnlockPassword('');
                                setDetailRightTab('extracted');
                              }}
                              title="Provide PDF Password to Unlock & Extract"
                              className="px-2 py-1 rounded border border-amber-400 bg-amber-50 text-amber-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Unlock</span>
                            </button>
                          )}
                          {(doc.extractionStatus === 'Failed' || doc.extractionStatus === 'OCR / Review Required') && (
                            <button
                              type="button"
                              onClick={() => {
                                if (sessionBlobsRef.current.has(doc.docId) || doc.rawJsonString || doc.rawTextSnippet) {
                                  void handleRetryRecord(doc);
                                } else {
                                  setRetryTargetDocId(doc.docId);
                                  retryFileInputRef.current?.click();
                                }
                              }}
                              title="Retry Processing This File"
                              className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 font-semibold cursor-pointer"
                            >
                              Retry
                            </button>
                          )}
                          {!doc.panMismatch &&
                            doc.extractionStatus !== 'Failed' &&
                            doc.extractionStatus !== 'Password Required' &&
                            doc.clientCode === 'UNMAPPED' &&
                            doc.pan &&
                            /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(doc.pan) && (
                              <button
                                type="button"
                                onClick={() => handleCreateClientAndSync(doc)}
                                title={`Create Client Master for PAN ${doc.pan} & Sync Everywhere`}
                                className="px-2 py-1 rounded border border-amber-400 bg-amber-50 text-amber-900 font-semibold cursor-pointer"
                              >
                                Create Client &amp; Sync
                              </button>
                            )}
                          {!doc.panMismatch &&
                            doc.reviewStatus !== 'Applied to Return' &&
                            doc.extractionStatus !== 'Failed' &&
                            doc.extractionStatus !== 'Password Required' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleApproveDoc(
                                    doc.docId,
                                    doc.clientCode !== 'UNMAPPED' && doc.clientCode !== 'PAN_MISMATCH_REVIEW'
                                  )
                                }
                                title="Approve & Sync Across Direct Tax Suite"
                                className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold cursor-pointer"
                              >
                                Approve &amp; Sync
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => handleDownloadJsonSummary(doc)}
                            title="Download Extracted JSON"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              sessionBlobsRef.current.delete(doc.docId);
                              handleDeleteDocRecord(doc);
                            }}
                            title="Remove Record"
                            className="p-1.5 rounded border border-rose-200 dark:border-rose-900/50 hover:bg-rose-600 hover:text-white text-rose-700 dark:text-rose-400 cursor-pointer transition"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* SUB-VIEW 1B: INTERPRETED TRANSACTIONS & VERBATIM DESCRIPTIONS */}
        {subView === 'transactions' && (
          <div className="space-y-3">
            <div className="text-slate-600 dark:text-slate-400">
              Every line preserves the <strong>Original Description verbatim</strong> alongside its interpreted tax category, reporting entity, amount, and confidence level.
            </div>
            {interpretedTxns.length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                No extracted transaction lines match the current filter. Upload AIS, Form 26AS, Form 16/16A, Bank Statements, or Interest/Capital Gains statements above.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                  <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    Showing <strong>{(safeTxnPage - 1) * txnPageSize + 1}</strong>–
                    <strong>{Math.min(safeTxnPage * txnPageSize, interpretedTxns.length)}</strong> of{' '}
                    <strong>{interpretedTxns.length}</strong> extracted transactions (zero rows truncated)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1">
                      <span className="text-slate-500">Rows/Page:</span>
                      <select
                        value={txnPageSize}
                        onChange={(e) => {
                          setTxnPageSize(Number(e.target.value));
                          setTxnPage(1);
                        }}
                        className="border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 bg-white dark:bg-slate-900 font-mono"
                      >
                        {[50, 100, 250, 500].map((sz) => (
                          <option key={sz} value={sz}>{sz}</option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={safeTxnPage <= 1}
                      onClick={() => setTxnPage((p) => Math.max(1, p - 1))}
                      className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer font-semibold"
                    >
                      Prev
                    </button>
                    <span className="font-mono tabular-nums">
                      Page {safeTxnPage} / {txnTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeTxnPage >= txnTotalPages}
                      onClick={() => setTxnPage((p) => Math.min(txnTotalPages, p + 1))}
                      className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer font-semibold"
                    >
                      Next
                    </button>
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Source Document</th>
                        <th className="py-2 px-3">Original Description (Verbatim)</th>
                        <th className="py-2 px-3">Interpreted Description &amp; Category</th>
                        <th className="py-2 px-3">Reporting Entity</th>
                        <th className="py-2 px-3 text-right">Amount (₹)</th>
                        <th className="py-2 px-3 text-right">TDS (₹)</th>
                        <th className="py-2 px-3">Tax Head / Confidence</th>
                        <th className="py-2 px-3 text-right">Verification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {pagedInterpretedTxns.map(({ doc, tx }) => (
                        <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">{tx.transactionDate || 'N/A'}</td>
                          <td className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveDocId(doc.docId);
                                setViewerJumpTarget(null);
                                setDetailRightTab('transactions');
                              }}
                              className="font-semibold text-[#0f2145] dark:text-[#d4af37] hover:underline text-left cursor-pointer"
                            >
                              {tx.sourceDocumentName}
                            </button>
                            <div className="text-[10.5px] font-mono text-slate-500">{doc.clientCode}</div>
                          </td>
                          <td className="py-2 px-3 max-w-[240px] font-mono text-[11px] text-slate-700 dark:text-slate-300 break-words">
                            {tx.originalDescription}
                          </td>
                          <td className="py-2 px-3 max-w-[240px]">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{tx.interpretedDescription}</div>
                            <div className="text-[10.5px] text-slate-500">{tx.transactionCategory}</div>
                          </td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{tx.reportingEntity || 'Not Available'}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                            {formatFinancialValue(tx.amount)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatFinancialValue(tx.tdsAmount)}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">{tx.applicableTaxCategory}</div>
                            <div className="text-[10.5px] text-slate-500">{tx.confidence} conf.</div>
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleTxnVerification(
                                  doc.docId,
                                  tx.id,
                                  tx.verificationStatus === 'Verified' ? 'Needs Review' : 'Verified'
                                )
                              }
                              className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${
                                tx.verificationStatus === 'Verified'
                                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/40 dark:border-emerald-900'
                                  : 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-900'
                              }`}
                            >
                              {tx.verificationStatus}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SUB-VIEW 2: AIS / TIS STRUCTURED VIEW */}
        {subView === 'ais_tis' && (
          <div className="space-y-4">
            {aisTisDocs.length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                No AIS or TIS documents match the current filters. Upload AIS/TIS JSON files above to inspect independent SFT, TDS/TCS, and TIS summaries.
              </div>
            ) : (
              aisTisDocs.map((doc) => (
                <div key={doc.docId} className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {doc.originalFileName} · {doc.documentCategory} · PAN:{' '}
                      <span className="font-mono">{doc.pan || 'Not Available'}</span> ·{' '}
                      {doc.ay ? `AY ${doc.ay}` : 'AY Not Available'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveDocId(doc.docId)}
                      className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-semibold cursor-pointer"
                    >
                      Open Detail View
                    </button>
                  </div>
                  <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="font-sans text-slate-500 dark:text-slate-400">Salary Income</div>
                      <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatFinancialValue(doc.extractedFinancials.salaryIncome)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-slate-500 dark:text-slate-400">Interest Income</div>
                      <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatFinancialValue(doc.extractedFinancials.interestIncome)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-slate-500 dark:text-slate-400">Dividend / Securities</div>
                      <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatFinancialValue(doc.extractedFinancials.dividendIncome ?? doc.extractedFinancials.capitalGainsIncome)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-slate-500 dark:text-slate-400">TDS / Reported Total</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {formatFinancialValue(doc.extractedFinancials.tdsAmount ?? doc.extractedFinancials.grossTotalIncome)}
                      </div>
                    </div>
                  </div>
                  {doc.aisExtract && doc.aisExtract.lines.length > 0 && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        <tr>
                          <th className="py-2 px-3">Code</th>
                          <th className="py-2 px-3">Information Description</th>
                          <th className="py-2 px-3">Source / Reporting Entity</th>
                          <th className="py-2 px-3 text-right">Reported Value</th>
                          <th className="py-2 px-3 text-right">Modified Value</th>
                          <th className="py-2 px-3 text-right">TDS / TCS</th>
                          <th className="py-2 px-3">Feedback / Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {doc.aisExtract.lines.map((line) => (
                          <tr key={line.id}>
                            <td className="py-2 px-3 font-mono">{line.informationCode || line.category}</td>
                            <td className="py-2 px-3 font-semibold">{line.description}</td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{line.sourceName || 'Not Available'}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(line.reportedAmount)}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(line.modifiedAmount)}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(line.tdsOrTcsAmount)}</td>
                            <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-300">
                              {line.feedbackStatus || line.taxpayerFeedback || 'Active'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {doc.tisExtract && doc.tisExtract.categories.length > 0 && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        <tr>
                          <th className="py-2 px-3">TIS Information Category</th>
                          <th className="py-2 px-3 text-right">Reported Value</th>
                          <th className="py-2 px-3 text-right">Processed Value</th>
                          <th className="py-2 px-3 text-right">Derived Value</th>
                          <th className="py-2 px-3 text-right">Modified Value</th>
                          <th className="py-2 px-3 text-right">Accepted Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {doc.tisExtract.categories.map((catLine, catIdx) => (
                          <tr key={`${doc.docId}-tis-${catIdx}`}>
                            <td className="py-2 px-3 font-semibold">{catLine.category}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(catLine.reportedValue)}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(catLine.processedValue)}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(catLine.derivedValue)}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(catLine.modifiedValue)}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{formatFinancialValue(catLine.acceptedValue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* SUB-VIEW 3A: FORM 26AS STRUCTURED VIEW (<= AY 2026-27 / ACT 1961) */}
        {subView === 'form26as' && (
          <div className="space-y-4">
            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11.5px] text-slate-600 dark:text-slate-300">
              <strong>Form 26AS (Income-tax Act, 1961 · up to AY 2026-27):</strong> Statutory Part A TDS, Part B TCS, Part C Advance/Self-Assessment Challans, Part D Refunds &amp; Part E SFT items. For Tax Year 2026-27+ under the Income-tax Act, 2025, switch to the dedicated <strong>Form 168 (Sec 510 / Rule 245)</strong> tab.
            </div>
            {form26AsDocs.length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                No Form 26AS files uploaded yet. Upload PDF, JSON, Excel, HTML, or TRACES extracts above to view Part A Deductors, Part B TCS, Part C Challans, Part D Refunds &amp; Part E SFT.
              </div>
            ) : (
              form26AsDocs.map((doc) => (
                <div key={doc.docId} className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden space-y-0">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {doc.originalFileName} · Assessee: {doc.form26AsExtract?.assesseeName || doc.clientName} · PAN:{' '}
                      <span className="font-mono">{doc.pan || 'Not Available'}</span> ·{' '}
                      {doc.ay ? `AY ${doc.ay}` : 'AY Not Available'}
                    </div>
                    <div className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                      Part A TDS: {formatFinancialValue(doc.form26AsExtract?.totalTdsDeposited ?? doc.extractedFinancials.tdsAmount)} · Part C Tax: {formatFinancialValue(doc.form26AsExtract?.totalAdvanceSelfTax)}
                    </div>
                  </div>
                  {doc.form26AsExtract && doc.form26AsExtract.partARows.length > 0 ? (
                    <div className="overflow-x-auto max-h-96 overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          <tr>
                            <th className="py-2 px-3">Part A Deductor Name</th>
                            <th className="py-2 px-3">TAN</th>
                            <th className="py-2 px-3">Section</th>
                            <th className="py-2 px-3">Txn / Booking Date</th>
                            <th className="py-2 px-3">Booking Status</th>
                            <th className="py-2 px-3 text-right">Amount Paid / Credited</th>
                            <th className="py-2 px-3 text-right">Tax Deducted</th>
                            <th className="py-2 px-3 text-right">TDS Deposited</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {doc.form26AsExtract.partARows.map((row) => (
                            <tr key={row.id}>
                              <td className="py-2 px-3 font-semibold">{row.deductorName}</td>
                              <td className="py-2 px-3 font-mono">{row.deductorTan}</td>
                              <td className="py-2 px-3 font-mono">{row.sectionCode}</td>
                              <td className="py-2 px-3 font-mono text-[11px]">{row.transactionDate || row.bookingDate || 'N/A'}</td>
                              <td className="py-2 px-3 font-mono text-[11px]">{row.bookingStatus || 'F'}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(row.amountPaidCredited)}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(row.taxDeducted)}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{formatFinancialValue(row.tdsDeposited)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-4 text-slate-500 dark:text-slate-400">
                      No structured Part A deductor lines detected; open Detail View to inspect raw text or upload OCR PDF.
                    </div>
                  )}
                  {doc.form26AsExtract && (doc.form26AsExtract.partCChallanRows.length > 0 || (doc.form26AsExtract.partDRefunds?.length || 0) > 0 || (doc.form26AsExtract.partESftRows?.length || 0) > 0) && (
                    <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4">
                      <span>Part B TCS Rows: <strong>{doc.form26AsExtract.partBCollectorRows.length}</strong></span>
                      <span>Part C Tax Paid Challans: <strong>{doc.form26AsExtract.partCChallanRows.length}</strong> ({formatFinancialValue(doc.form26AsExtract.totalAdvanceSelfTax)})</span>
                      <span>Part D Refunds: <strong>{doc.form26AsExtract.partDRefunds?.length || 0}</strong></span>
                      <span>Part E SFT Transactions: <strong>{doc.form26AsExtract.partESftRows?.length || 0}</strong></span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* SUB-VIEW 3B: FORM 168 DEDICATED STATUTORY VIEW (INCOME-TAX ACT 2025 · SECTION 510 & RULE 245) */}
        {subView === 'form168' && (
          <div className="space-y-4">
            <div className="px-4 py-3 rounded-lg bg-[#0f2145]/5 dark:bg-[#0f2145]/40 border border-[#0f2145]/20 dark:border-[#d4af37]/30 text-[11.5px] text-slate-700 dark:text-slate-200">
              <strong>Form 168 · Annual Information / Tax Statement (Section 510 &amp; Rule 245, Income-tax Act, 2025 · Tax Year 2026-27 onwards):</strong> Tracks consolidated SFT/AIS reporting entities, TDS/TCS credits, Advance/Self-Assessment &amp; Regular Assessment taxes, Pending &amp; Completed Proceedings, Demands &amp; Refunds, Taxpayer Feedback, Duplicate Alerts, and Missing Information flags — kept strictly distinct from legacy Form 26AS and unrelated Rule 168.
            </div>
            {form168Docs.length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                No Form 168 Annual Tax Statement files uploaded yet. Upload Income Tax Portal Form 168 JSON, PDF, CSV, or HTML above.
              </div>
            ) : (
              form168Docs.map((doc) => {
                const f168 = doc.form168Extract;
                return (
                  <div key={doc.docId} className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden space-y-0">
                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {f168?.legalFramework || 'Section 510 & Rule 245'} · {doc.originalFileName} · Taxpayer: {f168?.assesseeName || doc.clientName} · PAN:{' '}
                        <span className="font-mono">{doc.pan || 'Not Available'}</span> · Tax Year:{' '}
                        <span className="font-mono">{f168?.taxYear || doc.taxYear || doc.fy || 'Not Available'}</span>
                      </div>
                      <div className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        TDS Credit: {formatFinancialValue(f168?.totalTdsDeposited ?? doc.extractedFinancials.tdsAmount)} · Self/Adv Tax: {formatFinancialValue(f168?.totalAdvanceSelfTax ?? doc.extractedFinancials.advanceSelfTax)}
                      </div>
                    </div>
                    {f168 && f168.tdsRows.length > 0 ? (
                      <div className="overflow-x-auto max-h-96 overflow-y-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            <tr>
                              <th className="py-2 px-3">Deductor / Reporting Source</th>
                              <th className="py-2 px-3">TAN</th>
                              <th className="py-2 px-3">Section</th>
                              <th className="py-2 px-3">Date / Period</th>
                              <th className="py-2 px-3">Status</th>
                              <th className="py-2 px-3 text-right">Amount Paid / Credited</th>
                              <th className="py-2 px-3 text-right">Tax Deducted</th>
                              <th className="py-2 px-3 text-right">TDS Deposited</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {f168.tdsRows.map((row) => (
                              <tr key={row.id}>
                                <td className="py-2 px-3 font-semibold">{row.deductorName}</td>
                                <td className="py-2 px-3 font-mono">{row.deductorTan}</td>
                                <td className="py-2 px-3 font-mono">{row.sectionCode}</td>
                                <td className="py-2 px-3 font-mono text-[11px]">{row.transactionDate || row.bookingDate || 'N/A'}</td>
                                <td className="py-2 px-3 font-mono text-[11px]">{row.bookingStatus || 'F'}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(row.amountPaidCredited)}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">{formatFinancialValue(row.taxDeducted)}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{formatFinancialValue(row.tdsDeposited)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-4 text-slate-500 dark:text-slate-400">
                        Form 168 Sec 510 metadata captured cleanly; inspect Detail Drawer for SFT/Proceeding breakdown.
                      </div>
                    )}
                    {f168 && (
                      <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-700 dark:text-slate-300 space-y-1.5">
                        <div className="flex flex-wrap gap-4">
                          <span>TCS Rows: <strong>{f168.tcsRows.length}</strong> ({formatFinancialValue(f168.totalTcsCollected)})</span>
                          <span>Adv/SA Tax Challans: <strong>{f168.taxesPaidRows.length}</strong> ({formatFinancialValue(f168.totalAdvanceSelfTax)})</span>
                          <span>Regular Assessment Tax: <strong>{f168.regularAssessmentTaxes?.length || 0}</strong></span>
                          <span>SFT Items: <strong>{f168.sftRows.length}</strong></span>
                          <span>Demands / Refunds: <strong>{f168.demandsRefundsRows.length}</strong></span>
                          <span>Pending Proceedings: <strong>{f168.pendingProceedings?.length || 0}</strong></span>
                          <span>Completed Proceedings: <strong>{f168.completedProceedings?.length || 0}</strong></span>
                          <span>Feedback: <strong>{f168.feedbackStatus || 'Not Available'}</strong></span>
                        </div>
                        {f168.duplicateAlerts && f168.duplicateAlerts.length > 0 && (
                          <div className="text-rose-700 dark:text-rose-400 font-semibold">
                            Duplicate Alerts: {f168.duplicateAlerts.join(' · ')}
                          </div>
                        )}
                        {f168.missingInformationFlags && f168.missingInformationFlags.length > 0 && (
                          <div className="text-amber-700 dark:text-amber-400 font-semibold">
                            Missing Info Flags: {f168.missingInformationFlags.join(' · ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* SUB-VIEW 4: CROSS-SOURCE RECONCILIATION & GAPS */}
        {subView === 'reconcile' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-slate-600 dark:text-slate-400">
                Cross-checks AIS vs TIS vs Form 26AS vs Pre-filled ITR vs Form 16/Bank vs Saved Computation strictly grouped by Client PAN &amp; AY.
              </div>
              <button
                type="button"
                onClick={handleRefreshReconciliation}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>Refresh Comparison</span>
              </button>
            </div>
            {reconciliations.length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                Upload at least one financial/tax document with numeric amounts to generate cross-source reconciliation lines.
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="py-2 px-3">Client / PAN / AY</th>
                      <th className="py-2 px-3">Metric</th>
                      <th className="py-2 px-3 text-right">AIS</th>
                      <th className="py-2 px-3 text-right">TIS</th>
                      <th className="py-2 px-3 text-right">Form 26AS</th>
                      <th className="py-2 px-3 text-right">ITR</th>
                      <th className="py-2 px-3 text-right">Form 16 / Bank</th>
                      <th className="py-2 px-3 text-right">Computation</th>
                      <th className="py-2 px-3 text-right">Variance</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {reconciliations.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          <div className="font-bold text-slate-900 dark:text-slate-100">{rec.clientCode}</div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {rec.pan || 'No PAN'} · {rec.ay ? `AY ${rec.ay}` : rec.fy || 'N/A'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{rec.metricLabel}</div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">{rec.sectionRef}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatFinancialValue(rec.aisAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatFinancialValue(rec.tisAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatFinancialValue(rec.form26AsAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatFinancialValue(rec.itrPrefillAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatFinancialValue(rec.form16OrBankAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatFinancialValue(rec.computationAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                          {rec.varianceAmount !== null ? `₹ ${rec.varianceAmount.toLocaleString('en-IN')}` : 'Not Available'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold whitespace-nowrap ${statusTone(rec.status)}`}>
                            {rec.status}
                          </span>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-[200px]">
                            {rec.remarks}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-VIEW 5: DEDICATED PROCESSING ERROR LOG */}
        {subView === 'errors' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-slate-600 dark:text-slate-400">
                Isolated per-file error log ensuring failed, corrupt, blocked, or PAN-mismatched files never affect sibling uploads.
              </div>
              {errorLogs.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportErrorLogCsv}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Error Log CSV</span>
                </button>
              )}
            </div>
            {errorLogs.length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                Zero processing errors recorded. Corrupt files, unsupported formats, or PAN conflicts appear here cleanly without interrupting healthy batch files.
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Original File Name</th>
                      <th className="py-2 px-3">Stage</th>
                      <th className="py-2 px-3">Error Category</th>
                      <th className="py-2 px-3">Description</th>
                      <th className="py-2 px-3 font-mono">Retries</th>
                      <th className="py-2 px-3 font-mono">Parser</th>
                      <th className="py-2 px-3">Final Status</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {errorLogs.map((err) => {
                      const linkedDoc = docRecords.find((d) => d.docId === err.docId);
                      return (
                        <tr key={err.id}>
                          <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                            {new Date(err.timestamp).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">
                            {err.originalFileName}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px]">{err.stage}</td>
                          <td className="py-2 px-3 font-semibold text-rose-700 dark:text-rose-400">
                            {err.errorCategory}
                          </td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-md">
                            {err.errorDescription}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums">{err.retryCount}</td>
                          <td className="py-2 px-3 font-mono text-[11px]">{err.parserVersion}</td>
                          <td className="py-2 px-3 font-semibold">{err.finalStatus}</td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            {linkedDoc && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setActiveDocId(linkedDoc.docId)}
                                  className="px-2 py-1 rounded bg-[#0f2145] text-white font-semibold cursor-pointer"
                                >
                                  Inspect
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (linkedDoc.rawJsonString || linkedDoc.rawTextSnippet) {
                                      void handleRetryRecord(linkedDoc);
                                    } else {
                                      setRetryTargetDocId(linkedDoc.docId);
                                      retryFileInputRef.current?.click();
                                    }
                                  }}
                                  className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 font-semibold cursor-pointer"
                                >
                                  Retry
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-VIEW 4B: MASTER TAX RECONCILIATION CENTER */}
        {subView === 'master_recon' && (
          <MasterTaxReconciliationCenter
            state={state}
            currentUser={currentUser}
            onMutateState={onMutateState}
            defaultClientCode={selectedClientCode}
            defaultFy={defaultFy}
          />
        )}

        {/* SUB-VIEW 5: CLIENT DOCUMENT COMPLETENESS & REQUESTS */}
        {subView === 'completeness' && (
          <ClientDocumentCompletenessPanel
            state={state}
            actorName={actorName}
            initialClientCode={selectedClientCode || synthesisClientOverride}
            onMutateState={onMutateState}
            onTriggerUploadForClient={(code) => {
              setUploadClientScope(code);
              fileInputRef.current?.click();
            }}
          />
        )}
      </div>

      {/* LEGACY HISTORICAL ARCHIVE DRAWER (ZERO DATA LOSS PRESERVATION) */}
      {(legacyImports.length > 0 || legacyDocuments.length > 0) && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                Historical IT Imports &amp; Working Papers Archive ({legacyImports.length} imports · {legacyDocuments.length} working papers)
              </span>
              <span className="text-slate-500 dark:text-slate-400 ml-2">
                Preserved read-safe from prior workspace sessions
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowLegacyPanel((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
            >
              {showLegacyPanel ? 'Hide Archive' : 'View Historical Archive'}
            </button>
          </div>
          {showLegacyPanel && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {legacyImports.map((log) => (
                <div key={log.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-slate-100">{log.fileName}</span>
                    <span className="text-slate-500 dark:text-slate-400 ml-2 font-mono">
                      {log.docType} · {log.code} · {log.pan || 'No PAN'} · AY {log.ay}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onInspectLegacyImport && (
                      <button
                        type="button"
                        onClick={() => onInspectLegacyImport(log)}
                        className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-semibold cursor-pointer"
                      >
                        Inspect
                      </button>
                    )}
                    {onDeleteLegacyImport && (
                      <button
                        type="button"
                        onClick={() => onDeleteLegacyImport(log)}
                        className="px-2.5 py-1 rounded border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SIDE-BY-SIDE DOCUMENT DETAIL DRAWER */}
      {activeDoc && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={`Document Detail: ${activeDoc.originalFileName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveDocId(null);
          }}
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-slate-200 dark:border-slate-800 shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {activeDoc.originalFileName}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {activeDoc.docId} · {activeDoc.documentCategory} · SHA-256 {activeDoc.sha256Hash.slice(0, 14)}… · v{activeDoc.versionNumber}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenItrFiling && activeDoc.clientCode !== 'UNMAPPED' && activeDoc.clientCode !== 'PAN_MISMATCH_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => onOpenItrFiling(activeDoc.clientCode)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Open ITR Tracker
                  </button>
                )}
                {onOpenMasterWorkbook && activeDoc.clientCode !== 'UNMAPPED' && activeDoc.clientCode !== 'PAN_MISMATCH_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => onOpenMasterWorkbook(activeDoc.clientCode)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Open Workbook
                  </button>
                )}
                {onOpenFormStudio && activeDoc.clientCode !== 'UNMAPPED' && activeDoc.clientCode !== 'PAN_MISMATCH_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => onOpenFormStudio(activeDoc.clientCode, activeDoc.itrExtract?.formType || undefined)}
                    className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Open Form Studio
                  </button>
                )}
                {onOpenClientVault && activeDoc.clientCode !== 'UNMAPPED' && activeDoc.clientCode !== 'PAN_MISMATCH_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => onOpenClientVault(activeDoc.clientCode)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Open Vault
                  </button>
                )}
                {onOpenTaxEngine && activeDoc.clientCode !== 'UNMAPPED' && activeDoc.clientCode !== 'PAN_MISMATCH_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => onOpenTaxEngine(activeDoc.clientCode)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Open Tax Engine
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownloadJsonSummary(activeDoc)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON Summary</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDocId(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close Detail View"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Split View */}
            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* LEFT PANE: ORIGINAL DOCUMENT VIEWER & IMMUTABLE METADATA */}
              <div className="lg:col-span-5 space-y-4">
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2">
                    <span>Original Document Preview</span>
                    {activeDoc.extensionMismatchNote && (
                      <span className="font-mono text-[10.5px] text-amber-700 dark:text-amber-400">
                        Signature Override ({activeDoc.detectedFormat})
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 bg-slate-50 dark:bg-slate-950">
                    {sessionBlobsRef.current.has(activeDoc.docId) ? (
                      <InvoiceDocumentCanvasViewer
                        blob={sessionBlobsRef.current.get(activeDoc.docId)?.blob || null}
                        fileName={activeDoc.originalFileName}
                        mimeType={activeDoc.mimeType}
                        fallbackText={activeDoc.rawJsonString || activeDoc.rawTextSnippet}
                        initialPage={viewerJumpTarget?.page}
                        initialSheetName={viewerJumpTarget?.sheetName}
                        highlightCellRef={viewerJumpTarget?.cellRef}
                        maxHeightClass="h-[380px]"
                      />
                    ) : activeDoc.previewDataUrl && activeDoc.mimeType.startsWith('image/') ? (
                      <img
                        src={activeDoc.previewDataUrl}
                        alt={activeDoc.originalFileName}
                        className="max-h-80 mx-auto rounded border border-slate-200 dark:border-slate-800 object-contain"
                      />
                    ) : activeDoc.previewDataUrl && activeDoc.mimeType === 'application/pdf' ? (
                      <iframe
                        title={activeDoc.originalFileName}
                        src={activeDoc.previewDataUrl}
                        className="w-full h-80 rounded border border-slate-200 dark:border-slate-800 bg-white"
                      />
                    ) : activeDoc.rawJsonString ? (
                      <pre className="p-3 rounded bg-slate-950 text-emerald-300 font-mono text-[11px] max-h-80 overflow-auto">
                        {activeDoc.rawJsonString.slice(0, 8000)}
                      </pre>
                    ) : activeDoc.rawTextSnippet ? (
                      <pre className="p-3 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] whitespace-pre-wrap max-h-80 overflow-auto">
                        {activeDoc.rawTextSnippet}
                      </pre>
                    ) : (
                      <div className="py-12 text-center text-slate-500 dark:text-slate-400">
                        Binary file stored safely ({activeDoc.detectedFormat} · {(activeDoc.fileSizeBytes / 1024).toFixed(1)} KB). Re-select file on Retry to render live canvas preview for prior-session uploads.
                      </div>
                    )}
                  </div>
                </div>

                {/* Extraction Quality Report Card */}
                {activeDoc.qualityReport && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-[11.5px] bg-slate-50/70 dark:bg-slate-950/60">
                    <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                      <span>Extraction Quality Report</span>
                      <span
                        className={`font-mono font-bold ${
                          activeDoc.qualityReport.mathValidationResult === 'Variance Detected'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        Confidence {activeDoc.qualityReport.overallConfidencePct}% · {activeDoc.qualityReport.mathValidationResult}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-y-1.5 gap-x-3">
                      <dt className="text-slate-500 dark:text-slate-400">Format Signature</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200">{activeDoc.qualityReport.actualSignatureDetected}</dd>
                      <dt className="text-slate-500 dark:text-slate-400">Extraction Method</dt>
                      <dd className="text-slate-800 dark:text-slate-200">{activeDoc.qualityReport.extractionMethod}</dd>
                      <dt className="text-slate-500 dark:text-slate-400">Parser Profile</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200">{activeDoc.qualityReport.parserProfileUsed}</dd>
                      <dt className="text-slate-500 dark:text-slate-400">Pages / Sheets</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {activeDoc.qualityReport.pagesOrSheetsProcessed} · {activeDoc.qualityReport.recordsIdentified} txns
                      </dd>
                    </dl>
                    {activeDoc.qualityReport.mathValidationDetail && (
                      <div className="pt-1 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                        • {activeDoc.qualityReport.mathValidationDetail}
                      </div>
                    )}
                    {activeDoc.qualityReport.autoPostBlockedReasons && activeDoc.qualityReport.autoPostBlockedReasons.length > 0 && (
                      <div className="pt-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        Return Auto-Commit Blocked: {activeDoc.qualityReport.autoPostBlockedReasons.join(' · ')}
                      </div>
                    )}
                    {typeof activeDoc.dlpRedactionsCount === 'number' && activeDoc.dlpRedactionsCount > 0 && (
                      <div className="pt-1 text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                        Security / DLP Protection: {activeDoc.dlpRedactionsCount} plaintext credential token(s) scrubbed prior to archiving.
                      </div>
                    )}
                  </div>
                )}

                {/* 5-Layer Verification Summary Card */}
                {activeDoc.verification5Layer && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-[11px] bg-white dark:bg-slate-900">
                    <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#d4af37]" />
                        <span>5-Layer Document Verification Gate</span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        Stage: {activeDoc.processingStage16 || resolve16StageProcessingStatus(activeDoc)}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {activeDoc.verification5Layer.layers.map((layer) => (
                        <div
                          key={layer.layerNumber}
                          className="flex items-start justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              L{layer.layerNumber}: {layer.layerName}
                            </div>
                            {layer.findings[0] && (
                              <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate" title={layer.findings.join(' · ')}>
                                {layer.findings[0]}
                              </div>
                            )}
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono shrink-0 ${
                              layer.status === 'Passed' || layer.status === 'Approved'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : layer.status === 'Failed'
                                ? 'border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                                : 'border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            }`}
                          >
                            {layer.status} ({layer.checksPassed}/{layer.checksTotal})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Permanent Metadata Table */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-[11.5px]">
                  <div className="font-bold text-slate-900 dark:text-slate-100">Permanent File &amp; Batch Metadata</div>
                  <dl className="grid grid-cols-2 gap-y-1.5 gap-x-3">
                    <dt className="text-slate-500 dark:text-slate-400">Original File Name</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">{activeDoc.originalFileName}</dd>
                    <dt className="text-slate-500 dark:text-slate-400">Internal Doc ID</dt>
                    <dd className="font-mono text-slate-800 dark:text-slate-200">{activeDoc.docId}</dd>
                    <dt className="text-slate-500 dark:text-slate-400">Batch ID</dt>
                    <dd className="font-mono text-slate-800 dark:text-slate-200">{activeDoc.batchId}</dd>
                    <dt className="text-slate-500 dark:text-slate-400">Stored Key</dt>
                    <dd className="font-mono text-slate-700 dark:text-slate-300 break-all">{activeDoc.storedFileName}</dd>
                    <dt className="text-slate-500 dark:text-slate-400">Uploaded By / Date</dt>
                    <dd className="text-slate-800 dark:text-slate-200">
                      {activeDoc.uploadedBy} · {new Date(activeDoc.uploadedAt).toLocaleString('en-IN')}
                    </dd>
                    <dt className="text-slate-500 dark:text-slate-400">Parser Engine</dt>
                    <dd className="font-mono text-slate-800 dark:text-slate-200">
                      {activeDoc.parserVersion || DOC_INTEL_PARSER_VERSION} ({activeDoc.confidenceLevel} confidence)
                    </dd>
                  </dl>
                </div>
              </div>

              {/* RIGHT PANE: STRUCTURED EXTRACTION, MANUAL EDIT & AUDIT TRAIL */}
              <div className="lg:col-span-7 space-y-4">
                {(activeDoc.extractionStatus === 'Password Required' || pdfUnlockTargetDocId === activeDoc.docId) && (
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 space-y-2.5">
                    <div className="font-bold flex items-center gap-1.5">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Password-Protected PDF — Enter Password to Decrypt &amp; Extract</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        value={pdfUnlockPassword}
                        onChange={(e) => setPdfUnlockPassword(e.target.value)}
                        placeholder="Enter PDF password (e.g. PAN+DOB)"
                        className="flex-1 min-w-[200px] border border-amber-300 dark:border-amber-700 rounded-lg px-3 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                      />
                      <button
                        type="button"
                        disabled={!pdfUnlockPassword.trim()}
                        onClick={() => {
                          if (sessionBlobsRef.current.has(activeDoc.docId)) {
                            void handleRetryRecord(activeDoc, undefined, pdfUnlockPassword.trim());
                          } else {
                            setRetryTargetDocId(activeDoc.docId);
                            retryFileInputRef.current?.click();
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5 text-[#d4af37]" />
                        <span>Unlock &amp; Extract</span>
                      </button>
                    </div>
                  </div>
                )}

                {activeDoc.panMismatch && (
                  <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-700 dark:text-rose-400" />
                    <div className="space-y-1">
                      <div className="font-bold">PAN Mismatch Blocked — Permanent Computation Protected</div>
                      <div>{activeDoc.panMismatchReason}</div>
                    </div>
                  </div>
                )}

                {activeDoc.validationErrors.length > 0 && !activeDoc.panMismatch && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200 space-y-1">
                    <div className="font-bold">Validation / Extraction Errors</div>
                    {activeDoc.validationErrors.map((e, i) => (
                      <div key={i}>• {e}</div>
                    ))}
                  </div>
                )}

                {activeDoc.validationWarnings.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200 space-y-1">
                    <div className="font-bold">Verification Warnings</div>
                    {activeDoc.validationWarnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
                  {[
                    { id: 'extracted' as const, label: 'Extracted Result' },
                    { id: 'transactions' as const, label: `Transactions (${activeDoc.interpretedTransactions?.length || 0})` },
                    { id: 'mappings' as const, label: `Destination Mapping (${activeDoc.destinationMappings?.length || 0})` },
                    { id: 'edit' as const, label: `Manual Correction (${activeDoc.manualCorrections.length})` },
                    { id: 'history' as const, label: `Audit & Versions (${activeDoc.auditHistory.length})` },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDetailRightTab(t.id)}
                      className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                        detailRightTab === t.id
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {detailRightTab === 'extracted' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Assigned Client</div>
                        <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {activeDoc.clientCode} · {activeDoc.clientName}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Taxpayer PAN</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {activeDoc.pan || 'Not Available'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">TAN / GSTIN</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {activeDoc.tan || activeDoc.gstin || 'Not Available'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Assessment Year (AY)</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {activeDoc.ay || 'Not Available'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Financial Year (FY)</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {activeDoc.fy || 'Not Available'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Governing Income-tax Act</div>
                        <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {activeDoc.governingAct === 'ACT_2025'
                            ? `Income-tax Act, 2025 (TY ${activeDoc.taxYear || activeDoc.fy})`
                            : activeDoc.governingAct === 'ACT_1961'
                            ? 'Income-tax Act, 1961'
                            : 'Not Available'}
                        </div>
                      </div>
                    </div>

                    {/* Stage Timings + Client Identification & Contact Details */}
                    {(activeDoc.stageTimingsMs || activeDoc.clientContact) && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            Client Identification &amp; Contact Extract
                          </span>
                          {activeDoc.stageTimingsMs && (
                            <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                              Timings: Rec {activeDoc.stageTimingsMs.recognitionMs}ms · Ext {activeDoc.stageTimingsMs.extractionMs}ms · Val {activeDoc.stageTimingsMs.validationMs}ms · Total {activeDoc.stageTimingsMs.totalMs}ms
                            </span>
                          )}
                        </div>
                        {activeDoc.clientContact && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            <div><span className="text-slate-500">Constitution:</span> <span className="font-semibold">{activeDoc.clientContact.constitution || 'Not Available'}</span></div>
                            <div><span className="text-slate-500">DOB / DOI:</span> <span className="font-mono">{activeDoc.clientContact.dobOrIncorp || 'Not Available'}</span></div>
                            <div><span className="text-slate-500">Aadhaar (Masked):</span> <span className="font-mono">{activeDoc.clientContact.aadhaarMasked || 'Not Available'}</span></div>
                            <div><span className="text-slate-500">Email:</span> <span className="font-mono break-all">{activeDoc.clientContact.email || 'Not Available'}</span></div>
                            <div><span className="text-slate-500">Mobile / Phone:</span> <span className="font-mono">{activeDoc.clientContact.mobile || activeDoc.clientContact.phone || 'Not Available'}</span></div>
                            <div><span className="text-slate-500">Signatory / Ref:</span> <span className="font-semibold">{activeDoc.clientContact.authorisedSignatory || activeDoc.clientContact.ackOrRefNo || 'Not Available'}</span></div>
                            {activeDoc.clientContact.address && (
                              <div className="col-span-2 sm:col-span-3">
                                <span className="text-slate-500">Address:</span>{' '}
                                <span className="text-slate-800 dark:text-slate-200">{activeDoc.clientContact.address}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Extracted Financial Summary Table (Null strictly shows "Not Available" + 6-Color Provenance Badges) */}
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 font-bold text-slate-800 dark:text-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <span>Extracted Financial Values (Click Source Tag to Inspect Cell / Page)</span>
                        <span className="font-mono text-[11px]">Confidence: {activeDoc.confidenceLevel}</span>
                      </div>
                      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50">
                        <FieldProvenanceLegendBar />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-x-4 p-3.5">
                        {([
                          ['salaryIncome', 'Salary Income', activeDoc.extractedFinancials.salaryIncome],
                          ['housePropertyIncome', 'House Property Income', activeDoc.extractedFinancials.housePropertyIncome],
                          ['businessIncome', 'Business Income', activeDoc.extractedFinancials.businessIncome],
                          ['capitalGainsIncome', 'Capital Gains Income', activeDoc.extractedFinancials.capitalGainsIncome],
                          ['otherSourcesIncome', 'Other Sources Income', activeDoc.extractedFinancials.otherSourcesIncome],
                          ['interestIncome', 'Interest Income', activeDoc.extractedFinancials.interestIncome],
                          ['dividendIncome', 'Dividend Income', activeDoc.extractedFinancials.dividendIncome],
                          ['grossTotalIncome', 'Gross Total Income', activeDoc.extractedFinancials.grossTotalIncome],
                          ['chapterViaDeductions', 'Chapter VI-A Deductions', activeDoc.extractedFinancials.chapterViaDeductions],
                          ['taxableIncome', 'Taxable Income', activeDoc.extractedFinancials.taxableIncome],
                          ['tdsAmount', 'TDS Credit / Deposited', activeDoc.extractedFinancials.tdsAmount],
                          ['tcsAmount', 'TCS Collected', activeDoc.extractedFinancials.tcsAmount],
                          ['advanceSelfTax', 'Advance / Self-Assessment Tax', activeDoc.extractedFinancials.advanceSelfTax],
                          ['totalTaxLiability', 'Total Tax Liability', activeDoc.extractedFinancials.totalTaxLiability],
                          ['bankCreditsTotal', 'Bank Statement Credits', activeDoc.extractedFinancials.bankCreditsTotal],
                          ['bankDebitsTotal', 'Bank Statement Debits', activeDoc.extractedFinancials.bankDebitsTotal],
                        ] as Array<[string, string, NullableFinancial]>).map(([fieldKey, label, val]) => {
                          const prov = activeDoc.fieldProvenance?.[fieldKey];
                          const fallbackCode =
                            activeDoc.panMismatch
                              ? 'RED'
                              : val === null || val === undefined
                              ? 'GREY'
                              : activeDoc.extractionStatus === 'OCR / Review Required'
                              ? 'ORANGE'
                              : 'BLUE';
                          return (
                            <div key={fieldKey} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-600 dark:text-slate-400 truncate">{label}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <ProvenanceFieldBadge
                                  provenance={prov}
                                  fallbackCode={fallbackCode}
                                  compact
                                  onInspect={(p) => setInspectedProvenance(p)}
                                />
                                <span
                                  className={`font-mono tabular-nums font-bold ${
                                    val === null || val === undefined
                                      ? 'text-slate-400 dark:text-slate-500 font-normal'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {formatFinancialValue(val)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* STRUCTURED EXTRACT CARDS BY DOCUMENT CATEGORY */}
                    {activeDoc.itrExtract && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden space-y-3 p-3.5 bg-white dark:bg-slate-900">
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center justify-between gap-2">
                          <span>ITR Schedule &amp; Return Metadata ({activeDoc.itrExtract.formType || 'ITR'})</span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {activeDoc.itrExtract.regime || 'Regime N/A'} · Schema {activeDoc.itrExtract.schemaVersion || 'Standard'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 dark:bg-slate-950/60 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div>
                            <div className="text-slate-500">Ack No</div>
                            <div className="font-mono font-bold">{activeDoc.itrExtract.ackNo || 'Not Available'}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Filing Date</div>
                            <div className="font-mono font-bold">{activeDoc.itrExtract.filingDate || 'Not Available'}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Net Payable / Refund</div>
                            <div className="font-mono font-bold">{formatFinancialValue(activeDoc.itrExtract.netPayableOrRefund)}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Unmapped JSON Keys</div>
                            <div className="font-mono font-bold">{activeDoc.itrExtract.unmappedKeysCount}</div>
                          </div>
                        </div>

                        {activeDoc.itrExtract.deductionsBreakdown && (
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                            <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Sec 80C</div>
                              <div className="font-mono font-bold">{formatFinancialValue(activeDoc.itrExtract.deductionsBreakdown.sec80C)}</div>
                            </div>
                            <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Sec 80D</div>
                              <div className="font-mono font-bold">{formatFinancialValue(activeDoc.itrExtract.deductionsBreakdown.sec80D)}</div>
                            </div>
                            <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Sec 80CCD</div>
                              <div className="font-mono font-bold">{formatFinancialValue(activeDoc.itrExtract.deductionsBreakdown.sec80CCD)}</div>
                            </div>
                            <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Sec 80G</div>
                              <div className="font-mono font-bold">{formatFinancialValue(activeDoc.itrExtract.deductionsBreakdown.sec80G)}</div>
                            </div>
                            <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Other VI-A</div>
                              <div className="font-mono font-bold">{formatFinancialValue(activeDoc.itrExtract.deductionsBreakdown.other)}</div>
                            </div>
                          </div>
                        )}

                        {activeDoc.itrExtract.tdsSchedule && activeDoc.itrExtract.tdsSchedule.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                                <tr>
                                  <th className="py-1.5 px-2.5">Deductor</th>
                                  <th className="py-1.5 px-2.5">TAN</th>
                                  <th className="py-1.5 px-2.5">Sec</th>
                                  <th className="py-1.5 px-2.5 text-right">Gross</th>
                                  <th className="py-1.5 px-2.5 text-right">TDS Credit</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {activeDoc.itrExtract.tdsSchedule.map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    <td className="py-1.5 px-2.5 font-semibold">{row.deductorName}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{row.tan || 'N/A'}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{row.section}</td>
                                    <td className="py-1.5 px-2.5 text-right font-mono">{formatFinancialValue(row.grossAmount)}</td>
                                    <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatFinancialValue(row.tdsAmount)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {activeDoc.itrExtract.challans && activeDoc.itrExtract.challans.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                                <tr>
                                  <th className="py-1.5 px-2.5">Schedule IT Challan BSR</th>
                                  <th className="py-1.5 px-2.5">Date</th>
                                  <th className="py-1.5 px-2.5">Serial No</th>
                                  <th className="py-1.5 px-2.5 text-right">Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {activeDoc.itrExtract.challans.map((ch, cIdx) => (
                                  <tr key={cIdx}>
                                    <td className="py-1.5 px-2.5 font-mono">{ch.bsrCode || 'N/A'}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{ch.dateOfDeposit || 'N/A'}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{ch.challanSerialNo || 'N/A'}</td>
                                    <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatFinancialValue(ch.amount)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {activeDoc.itrExtract.bankAccounts && activeDoc.itrExtract.bankAccounts.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                                <tr>
                                  <th className="py-1.5 px-2.5">Bank Name</th>
                                  <th className="py-1.5 px-2.5">IFSC</th>
                                  <th className="py-1.5 px-2.5">Account Number</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {activeDoc.itrExtract.bankAccounts.map((bk, bIdx) => (
                                  <tr key={bIdx}>
                                    <td className="py-1.5 px-2.5 font-semibold">{bk.bankName}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{bk.ifsc || 'N/A'}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{bk.accountNo}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {activeDoc.form26AsExtract && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          Form 26AS Structured Schedule ({activeDoc.form26AsExtract.partARows.length} Part A · {activeDoc.form26AsExtract.partBCollectorRows.length} Part B · {activeDoc.form26AsExtract.partCChallanRows.length} Challans)
                        </div>
                        {activeDoc.form26AsExtract.partARows.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                                <tr>
                                  <th className="py-1.5 px-2.5">Deductor</th>
                                  <th className="py-1.5 px-2.5">TAN</th>
                                  <th className="py-1.5 px-2.5">Sec</th>
                                  <th className="py-1.5 px-2.5 text-right">Amount Paid</th>
                                  <th className="py-1.5 px-2.5 text-right">TDS Deposited</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {activeDoc.form26AsExtract.partARows.map((r) => (
                                  <tr key={r.id}>
                                    <td className="py-1.5 px-2.5 font-semibold">{r.deductorName}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{r.deductorTan}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{r.sectionCode}</td>
                                    <td className="py-1.5 px-2.5 text-right font-mono">{formatFinancialValue(r.amountPaidCredited)}</td>
                                    <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatFinancialValue(r.tdsDeposited)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {activeDoc.form26AsExtract.partCChallanRows.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                                <tr>
                                  <th className="py-1.5 px-2.5">Challan Minor Head</th>
                                  <th className="py-1.5 px-2.5">BSR</th>
                                  <th className="py-1.5 px-2.5">Date</th>
                                  <th className="py-1.5 px-2.5 text-right">Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {activeDoc.form26AsExtract.partCChallanRows.map((c) => (
                                  <tr key={c.id}>
                                    <td className="py-1.5 px-2.5 font-semibold">{c.minorHead}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{c.bsrCode}</td>
                                    <td className="py-1.5 px-2.5 font-mono">{c.challanDate || 'N/A'}</td>
                                    <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatFinancialValue(c.amountDeposited)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {activeDoc.aisExtract && activeDoc.aisExtract.lines.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          AIS Reported Lines ({activeDoc.aisExtract.lines.length})
                        </div>
                        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                              <tr>
                                <th className="py-1.5 px-2.5">Code / Description</th>
                                <th className="py-1.5 px-2.5">Source</th>
                                <th className="py-1.5 px-2.5 text-right">Reported</th>
                                <th className="py-1.5 px-2.5 text-right">TDS</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {activeDoc.aisExtract.lines.map((l) => (
                                <tr key={l.id}>
                                  <td className="py-1.5 px-2.5 font-semibold">{l.informationCode ? `${l.informationCode} · ` : ''}{l.description}</td>
                                  <td className="py-1.5 px-2.5">{l.sourceName || 'N/A'}</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">{formatFinancialValue(l.reportedAmount)}</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatFinancialValue(l.tdsOrTcsAmount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {activeDoc.tisExtract && activeDoc.tisExtract.categories.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                        <div className="font-bold text-slate-900 dark:text-slate-100">TIS Category Summary</div>
                        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                              <tr>
                                <th className="py-1.5 px-2.5">Category</th>
                                <th className="py-1.5 px-2.5 text-right">Reported</th>
                                <th className="py-1.5 px-2.5 text-right">Accepted</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {activeDoc.tisExtract.categories.map((c, idx) => (
                                <tr key={idx}>
                                  <td className="py-1.5 px-2.5 font-semibold">{c.category}</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">{formatFinancialValue(c.reportedValue)}</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatFinancialValue(c.acceptedValue)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {activeDoc.form16Extract && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5 text-[11px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center justify-between gap-2">
                          <span>Form 16 Salary Certificate ({activeDoc.form16Extract.certificateNo || 'Cert N/A'})</span>
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            Part A: {activeDoc.form16Extract.partAPresent ? 'Yes' : 'No'} · Part B: {activeDoc.form16Extract.partBPresent ? 'Yes' : 'No'} · Cross-Check: {activeDoc.form16Extract.panCrossCheckStatus || 'N/A'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <div><span className="text-slate-500">Employer:</span> <span className="font-semibold">{activeDoc.form16Extract.employerName || 'N/A'}</span></div>
                          <div><span className="text-slate-500">TAN:</span> <span className="font-mono font-semibold">{activeDoc.form16Extract.employerTan || 'N/A'}</span></div>
                          <div><span className="text-slate-500">Sec 17(1):</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.form16Extract.grossSalarySec17_1)}</span></div>
                          <div><span className="text-slate-500">Perquisites 17(2):</span> <span className="font-mono">{formatFinancialValue(activeDoc.form16Extract.perquisitesSec17_2)}</span></div>
                          <div><span className="text-slate-500">Sec 10 Exempt:</span> <span className="font-mono">{formatFinancialValue(activeDoc.form16Extract.exemptAllowancesSec10)}</span></div>
                          <div><span className="text-slate-500">Std Ded 16(ia):</span> <span className="font-mono">{formatFinancialValue(activeDoc.form16Extract.standardDeduction16ia)}</span></div>
                          <div><span className="text-slate-500">Chapter VI-A:</span> <span className="font-mono">{formatFinancialValue(activeDoc.form16Extract.chapterViaTotal)}</span></div>
                          <div><span className="text-slate-500">Rebate 87A / Cess:</span> <span className="font-mono">{formatFinancialValue(activeDoc.form16Extract.rebate87A)} / {formatFinancialValue(activeDoc.form16Extract.healthEducationCess)}</span></div>
                          <div><span className="text-slate-500">Tax Liability / TDS:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.form16Extract.totalTaxLiability)} / {formatFinancialValue(activeDoc.form16Extract.totalTaxDeducted)}</span></div>
                        </div>
                      </div>
                    )}

                    {activeDoc.form16AExtract && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-[11px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          Form 16A Non-Salary TDS Certificate ({activeDoc.form16AExtract.certificateNo || 'Cert N/A'})
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <div><span className="text-slate-500">Deductor:</span> <span className="font-semibold">{activeDoc.form16AExtract.deductorName || 'N/A'}</span></div>
                          <div><span className="text-slate-500">Deductor TAN:</span> <span className="font-mono">{activeDoc.form16AExtract.deductorTan || 'N/A'}</span></div>
                          <div><span className="text-slate-500">Section / Quarter:</span> <span className="font-mono">{activeDoc.form16AExtract.sectionCode || 'N/A'} · {activeDoc.form16AExtract.quarter || 'N/A'}</span></div>
                          <div><span className="text-slate-500">Gross Paid:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.form16AExtract.totalAmountPaidCredited)}</span></div>
                          <div><span className="text-slate-500">TDS Deducted:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.form16AExtract.totalTdsDeducted)}</span></div>
                          <div><span className="text-slate-500">TDS Deposited:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.form16AExtract.totalTdsDeposited)}</span></div>
                        </div>
                      </div>
                    )}

                    {activeDoc.supportingExtract && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-[11px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          Supporting Schedule: {activeDoc.supportingExtract.subType} ({activeDoc.supportingExtract.issuerName || 'Entity N/A'})
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <div><span className="text-slate-500">Gross Amount:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.supportingExtract.grossAmount)}</span></div>
                          <div><span className="text-slate-500">Housing Int 24(b):</span> <span className="font-mono">{formatFinancialValue(activeDoc.supportingExtract.housingLoanInterest24b)}</span></div>
                          <div><span className="text-slate-500">Taxable Amount:</span> <span className="font-mono">{formatFinancialValue(activeDoc.supportingExtract.taxableAmount)}</span></div>
                          <div><span className="text-slate-500">STCG / LTCG:</span> <span className="font-mono">{formatFinancialValue(activeDoc.supportingExtract.stcgAmount)} / {formatFinancialValue(activeDoc.supportingExtract.ltcgAmount)}</span></div>
                          <div><span className="text-slate-500">Exempt / Deduction:</span> <span className="font-mono">{formatFinancialValue(activeDoc.supportingExtract.exemptOrDeductionAmount)}</span></div>
                          <div><span className="text-slate-500">Tax Paid / FTC:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.supportingExtract.taxDeductedOrPaid ?? activeDoc.supportingExtract.foreignTaxPaid)}</span></div>
                        </div>
                      </div>
                    )}

                    {activeDoc.bankExtract && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-[11px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          Bank Statement ({activeDoc.bankExtract.bankName || 'Bank'} · {activeDoc.bankExtract.accountNumberMasked || 'A/c N/A'} · IFSC {activeDoc.bankExtract.ifscCode || 'N/A'})
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div><span className="text-slate-500">Opening:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.bankExtract.openingBalance)}</span></div>
                          <div><span className="text-slate-500">Closing:</span> <span className="font-mono font-bold">{formatFinancialValue(activeDoc.bankExtract.closingBalance)}</span></div>
                          <div><span className="text-slate-500">Interest:</span> <span className="font-mono">{formatFinancialValue(activeDoc.bankExtract.interestEarnedDetected)}</span></div>
                          <div><span className="text-slate-500">Dividend:</span> <span className="font-mono">{formatFinancialValue(activeDoc.bankExtract.dividendDetected)}</span></div>
                        </div>
                        {activeDoc.bankExtract.sampleTransactions.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                                <tr>
                                  <th className="py-1 px-2">Date</th>
                                  <th className="py-1 px-2">Narration</th>
                                  <th className="py-1 px-2 text-right">Debit</th>
                                  <th className="py-1 px-2 text-right">Credit</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {activeDoc.bankExtract.sampleTransactions.slice(0, 12).map((tx, txIdx) => (
                                  <tr key={txIdx}>
                                    <td className="py-1 px-2 font-mono">{tx.date}</td>
                                    <td className="py-1 px-2">{tx.narration}</td>
                                    <td className="py-1 px-2 text-right font-mono">{formatFinancialValue(tx.debit)}</td>
                                    <td className="py-1 px-2 text-right font-mono">{formatFinancialValue(tx.credit)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {activeDoc.extractedTables && activeDoc.extractedTables.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-[11px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          Extracted Sheets / HTML / Word Tables ({activeDoc.extractedTables.length})
                        </div>
                        {activeDoc.extractedTables.slice(0, 3).map((tbl) => (
                          <div key={tbl.id} className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                            <div className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200">
                              {tbl.sheetOrSectionName} ({tbl.totalRowCount} rows)
                            </div>
                            <table className="w-full text-left border-collapse">
                              <thead className="bg-slate-50 dark:bg-slate-900 font-bold">
                                <tr>
                                  {tbl.headers.slice(0, 8).map((h, hIdx) => (
                                    <th key={hIdx} className="py-1 px-2">{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {tbl.rows.slice(0, 8).map((r, rIdx) => (
                                  <tr key={rIdx}>
                                    {tbl.headers.slice(0, 8).map((_, cIdx) => (
                                      <td key={cIdx} className="py-1 px-2 font-mono text-[10.5px]">{r[cIdx] || ''}</td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeDoc.panCardExtract && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 text-[11px] grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div><div className="text-slate-500">PAN Holder</div><div className="font-bold">{activeDoc.panCardExtract.name || 'Not Available'}</div></div>
                        <div><div className="text-slate-500">Category</div><div className="font-semibold">{activeDoc.panCardExtract.holderCategory || 'Not Available'}</div></div>
                        <div><div className="text-slate-500">Father Name</div><div className="font-semibold">{activeDoc.panCardExtract.fatherName || 'Not Available'}</div></div>
                        <div><div className="text-slate-500">DOB / DOI</div><div className="font-mono font-semibold">{activeDoc.panCardExtract.dateOfBirthOrIncorp || 'Not Available'}</div></div>
                      </div>
                    )}

                    {activeDoc.missingFields.length > 0 && (
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
                        <span className="font-bold text-slate-700 dark:text-slate-300">Missing / Unextracted Fields: </span>
                        <span className="text-slate-600 dark:text-slate-400">{activeDoc.missingFields.join(' · ')}</span>
                      </div>
                    )}

                    {/* Controlled Approval & Apply Box */}
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        Practitioner Verification &amp; Sync Gate
                      </div>
                      <textarea
                        rows={2}
                        value={reviewComments}
                        onChange={(e) => setReviewComments(e.target.value)}
                        placeholder="Reviewer remarks (recorded in approval audit log)..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">
                          Current status: <strong>{activeDoc.reviewStatus}</strong>
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailRightTab('edit')}
                            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                          >
                            Edit / Fill Figures
                          </button>
                          {!activeDoc.panMismatch && activeDoc.clientCode === 'UNMAPPED' && activeDoc.pan && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(activeDoc.pan) && (
                            <button
                              type="button"
                              onClick={() => handleCreateClientAndSync(activeDoc)}
                              className="px-3 py-2 rounded-lg border border-amber-500 bg-amber-50 text-amber-900 font-bold cursor-pointer"
                            >
                              Create Client &amp; Sync Everywhere
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={activeDoc.panMismatch || activeDoc.extractionStatus === 'Password Required'}
                            onClick={() => handleApproveDoc(activeDoc.docId, false)}
                            className="px-3 py-2 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 font-bold disabled:opacity-40 cursor-pointer"
                          >
                            Approve Extraction
                          </button>
                          <button
                            type="button"
                            disabled={
                              activeDoc.panMismatch ||
                              activeDoc.extractionStatus === 'Password Required' ||
                              activeDoc.clientCode === 'UNMAPPED' ||
                              activeDoc.clientCode === 'PAN_MISMATCH_REVIEW'
                            }
                            onClick={() => handleApproveDoc(activeDoc.docId, true)}
                            className="px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold disabled:opacity-40 cursor-pointer"
                          >
                            Approve &amp; Sync to Tax Return
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {detailRightTab === 'mappings' && (
                  <div className="space-y-3">
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      Explicit field-level mapping preview comparing raw document values/descriptions against standardized system destination fields prior to commitment.
                    </div>
                    {(!activeDoc.destinationMappings || activeDoc.destinationMappings.length === 0) ? (
                      <div className="p-6 text-center text-slate-500 border border-slate-200 dark:border-slate-800 rounded-xl">
                        No structured destination field mappings generated for this file yet.
                      </div>
                    ) : (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                            <tr>
                              <th className="py-2 px-2.5">Source Field</th>
                              <th className="py-2 px-2.5">Original vs Standardized</th>
                              <th className="py-2 px-2.5">Target Suite &amp; Field</th>
                              <th className="py-2 px-2.5">Proposed Value</th>
                              <th className="py-2 px-2.5 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {activeDoc.destinationMappings.map((m) => (
                              <tr key={m.id}>
                                <td className="py-2 px-2.5 font-semibold text-slate-900 dark:text-slate-100">{m.sourceField}</td>
                                <td className="py-2 px-2.5">
                                  <div className="font-mono text-[10.5px] text-slate-500">{m.originalDescription}</div>
                                  <div className="font-semibold text-slate-800 dark:text-slate-200">→ {m.standardizedDescription}</div>
                                </td>
                                <td className="py-2 px-2.5">
                                  <div className="font-semibold">{m.targetSuite}</div>
                                  <div className="font-mono text-[10.5px] text-slate-500">{m.targetModuleField}</div>
                                </td>
                                <td className="py-2 px-2.5 font-mono font-bold">{m.proposedValue}</td>
                                <td className="py-2 px-2.5 text-right whitespace-nowrap">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${
                                      m.mappingStatus === 'Mapped'
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                        : m.mappingStatus === 'Conflict'
                                        ? 'border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                                        : 'border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                    }`}
                                  >
                                    {m.mappingStatus}
                                  </span>
                                  {m.notes && <div className="text-[10px] text-slate-500 mt-0.5">{m.notes}</div>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {detailRightTab === 'transactions' && (
                  <div className="space-y-3">
                    {(!activeDoc.interpretedTransactions || activeDoc.interpretedTransactions.length === 0) ? (
                      <div className="p-6 text-center text-slate-500 border border-slate-200 dark:border-slate-800 rounded-xl">
                        No interpreted line-item transactions extracted for this document.
                      </div>
                    ) : (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-slate-100 dark:bg-slate-800 font-bold">
                            <tr>
                              <th className="py-2 px-2.5">Date</th>
                              <th className="py-2 px-2.5">Original Description</th>
                              <th className="py-2 px-2.5">Interpreted Description &amp; Head</th>
                              <th className="py-2 px-2.5 text-right">Amount</th>
                              <th className="py-2 px-2.5 text-right">TDS</th>
                              <th className="py-2 px-2.5 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {activeDoc.interpretedTransactions.map((tx) => (
                              <tr key={tx.id}>
                                <td className="py-1.5 px-2.5 font-mono">{tx.transactionDate || 'N/A'}</td>
                                <td className="py-1.5 px-2.5 font-mono max-w-[180px] break-words">{tx.originalDescription}</td>
                                <td className="py-1.5 px-2.5">
                                  <div className="font-semibold">{tx.interpretedDescription}</div>
                                  <div className="text-[10.5px] text-slate-500">{tx.transactionCategory} · {tx.applicableTaxCategory}</div>
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatFinancialValue(tx.amount)}</td>
                                <td className="py-1.5 px-2.5 text-right font-mono">{formatFinancialValue(tx.tdsAmount)}</td>
                                <td className="py-1.5 px-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleTxnVerification(
                                        activeDoc.docId,
                                        tx.id,
                                        tx.verificationStatus === 'Verified' ? 'Needs Review' : 'Verified'
                                      )
                                    }
                                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                                  >
                                    {tx.verificationStatus}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {detailRightTab === 'edit' && (
                  <div className="space-y-4">
                    <form
                      onSubmit={(e) => handleSaveMultiFieldEditAndSync(e, false)}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-4"
                    >
                      <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Edit3 className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37]" />
                        <span>Multi-Field Edit, Fill Missing Values &amp; Sync Everywhere</span>
                      </div>

                      {/* Identity & Return Metadata Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11.5px]">
                        <label className="flex flex-col gap-1 sm:col-span-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Assigned Client Master</span>
                          <select
                            value={batchForm.clientCode || 'UNMAPPED'}
                            onChange={(e) => setBatchForm((f) => ({ ...f, clientCode: e.target.value }))}
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                          >
                            <option value="UNMAPPED">-- Unmapped (Use Create Client &amp; Sync) --</option>
                            {clients.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code} · {c.name} ({c.pan})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Taxpayer PAN</span>
                          <input
                            type="text"
                            maxLength={10}
                            value={batchForm.pan ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, pan: e.target.value.toUpperCase() }))}
                            placeholder="ABCDE1234F"
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono uppercase"
                          />
                        </label>
                        <label className="flex flex-col gap-1 sm:col-span-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Taxpayer / Entity Name</span>
                          <input
                            type="text"
                            value={batchForm.extractedTaxpayerName ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, extractedTaxpayerName: e.target.value }))}
                            placeholder="Full Name as per PAN"
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">TAN (if applicable)</span>
                          <input
                            type="text"
                            maxLength={10}
                            value={batchForm.tan ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, tan: e.target.value.toUpperCase() }))}
                            placeholder="MUMX12345A"
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono uppercase"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Assessment Year (AY)</span>
                          <input
                            type="text"
                            value={batchForm.ay ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, ay: e.target.value }))}
                            placeholder="2026-27"
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Financial Year (FY)</span>
                          <input
                            type="text"
                            value={batchForm.fy ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, fy: e.target.value }))}
                            placeholder="2025-26"
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">ITR Form</span>
                          <select
                            value={batchForm.itrFormType ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, itrFormType: e.target.value }))}
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                          >
                            <option value="">Auto / None</option>
                            {['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'ITR-U'].map((fm) => (
                              <option key={fm} value={fm}>{fm}</option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Tax Regime</span>
                          <select
                            value={batchForm.itrRegime ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, itrRegime: e.target.value }))}
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                          >
                            <option value="">Auto Recommended</option>
                            <option value="New Regime (115BAC)">New Regime (115BAC)</option>
                            <option value="Old Regime">Old Regime</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Ack No</span>
                          <input
                            type="text"
                            value={batchForm.itrAckNo ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, itrAckNo: e.target.value }))}
                            placeholder="15-digit Ack No"
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Filing Date</span>
                          <input
                            type="text"
                            value={batchForm.itrFilingDate ?? ''}
                            onChange={(e) => setBatchForm((f) => ({ ...f, itrFilingDate: e.target.value }))}
                            placeholder="YYYY-MM-DD"
                            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </label>
                      </div>

                      {/* Financial Figures Editable Grid */}
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
                          Income Heads, Deductions &amp; Tax Credits (Leave blank for &quot;Not Available&quot;)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
                          {(
                            [
                              ['salaryIncome', 'Salary Income (₹)'],
                              ['housePropertyIncome', 'House Property (₹)'],
                              ['businessIncome', 'Business / PGBP (₹)'],
                              ['capitalGainsIncome', 'Capital Gains (₹)'],
                              ['otherSourcesIncome', 'Other Sources (₹)'],
                              ['interestIncome', 'Interest Income (₹)'],
                              ['dividendIncome', 'Dividend Income (₹)'],
                              ['grossTotalIncome', 'Gross Total Income (₹)'],
                              ['chapterViaDeductions', 'Ch. VI-A Deductions (₹)'],
                              ['taxableIncome', 'Taxable Income (₹)'],
                              ['tdsAmount', 'TDS Credit (₹)'],
                              ['tcsAmount', 'TCS Collected (₹)'],
                              ['advanceSelfTax', 'Advance / SA Tax (₹)'],
                              ['totalTaxLiability', 'Total Tax Liability (₹)'],
                              ['bankCreditsTotal', 'Bank Credits (₹)'],
                              ['bankDebitsTotal', 'Bank Debits (₹)'],
                            ] as Array<[keyof BatchManualCorrectionUpdates, string]>
                          ).map(([fieldKey, label]) => (
                            <label key={fieldKey} className="flex flex-col gap-0.5">
                              <span className="text-slate-600 dark:text-slate-400 font-medium">{label}</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={(batchForm[fieldKey] as string) ?? ''}
                                onChange={(e) =>
                                  setBatchForm((f) => ({ ...f, [fieldKey]: e.target.value }))
                                }
                                placeholder="Not Available"
                                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                              />
                            </label>
                          ))}
                        </div>
                      </div>

                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">Audit Trail Reason</span>
                        <input
                          type="text"
                          value={editReason}
                          onChange={(e) => setEditReason(e.target.value)}
                          placeholder="e.g. Verified against Form 16 Part B / TRACES 26AS"
                          className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
                        >
                          Save Changes &amp; Sync Everywhere
                        </button>
                        {((batchForm.clientCode || activeDoc.clientCode) === 'UNMAPPED') &&
                          Boolean((batchForm.pan || activeDoc.pan) && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test((batchForm.pan || activeDoc.pan || '').toUpperCase())) && (
                            <button
                              type="button"
                              onClick={() => handleSaveMultiFieldEditAndSync(undefined, true)}
                              className="px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                            >
                              Create Client &amp; Sync Everywhere
                            </button>
                          )}
                      </div>
                    </form>

                    {activeDoc.manualCorrections.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 font-bold">
                          Recorded Manual Field Corrections ({activeDoc.manualCorrections.length})
                        </div>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {activeDoc.manualCorrections.map((mc) => (
                            <div key={mc.id} className="p-3 space-y-0.5">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {mc.fieldLabel}:{' '}
                                <span className="font-mono text-rose-700 dark:text-rose-400">{mc.previousValue}</span> →{' '}
                                <span className="font-mono text-emerald-700 dark:text-emerald-400">{mc.newValue}</span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Edited by {mc.editedBy} on {new Date(mc.editedAt).toLocaleString('en-IN')} · Reason: {mc.reason}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {detailRightTab === 'history' && (
                  <div className="space-y-4">
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 font-bold">
                        Processing &amp; Review Audit Timeline
                      </div>
                      <div className="divide-y divide-slate-200 dark:divide-slate-800">
                        {activeDoc.auditHistory.map((h) => (
                          <div key={h.id} className="p-3 flex flex-wrap justify-between gap-2">
                            <div>
                              <span className="font-bold text-slate-900 dark:text-slate-100">{h.stage}</span>
                              <span className="text-slate-600 dark:text-slate-300 ml-2">{h.summary}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {h.actor} · {new Date(h.timestamp).toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    {activeDoc.versionHistory.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 font-bold">
                          SHA-256 Duplicate &amp; File Version History
                        </div>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {activeDoc.versionHistory.map((v) => (
                            <div key={`${v.versionNumber}-${v.sha256Hash}`} className="p-3 font-mono text-[11px]">
                              v{v.versionNumber} · {v.originalFileName} · {v.sha256Hash.slice(0, 16)}… · {v.uploadedBy} ({new Date(v.uploadedAt).toLocaleString('en-IN')})
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <DocumentScannerCaptureModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSubmitScannedFiles={(files: File[]) => {
          void handleIngestFiles(files);
        }}
      />

      <ProvenanceInspectorModal
        provenance={inspectedProvenance}
        onClose={() => setInspectedProvenance(null)}
        onJumpToSource={(prov) => {
          if (prov.originalDocId) setActiveDocId(prov.originalDocId);
          setViewerJumpTarget({
            page: prov.pageNumber,
            sheetName: prov.sheetName,
            cellRef: prov.cellRef,
          });
        }}
      />

      <MasterIntelligenceReportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        clientCode={
          selectedClientCode ||
          synthesisClientOverride ||
          (filterClient !== 'ALL' ? filterClient : 'ALL')
        }
        state={state}
        actorName={actorName}
      />
    </div>
  );
};
