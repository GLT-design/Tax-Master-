import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AppState,
  AppUser,
  DeducteeRow,
  FilingRecord,
  QuarterKey,
  TdsDeducteeMasterProfile,
  TdsInvoiceAiExtraction,
  TdsInvoiceRecord,
  TdsInvoiceSemanticNatureKey,
  TdsInvoiceStatutoryRule,
  TdsStatutoryUpdateLog,
} from '../../types';
import {
  FORMS,
  QK,
  ayOf,
  mkRec,
  normalizeTdsFormName,
  tdsDue,
  todayISO,
  uid,
} from '../../utils/tds';
import { buildAuthHeaders } from '../../utils/sync';
import { uploadFileToServerVault, fetchServerVaultBlob } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import {
  buildDeterministicFallbackExtraction,
  detectDuplicateTdsInvoice,
  unpackInvoiceFilesForBatch,
} from '../../utils/tdsInvoiceParser';
import {
  DEFAULT_TDS_INVOICE_STATUTORY_RULES,
  buildTdsInvoiceWorkingPaper,
  buildVerifiedDeducteeRowFromInvoice,
  evaluateTdsInvoiceStatutory,
  mergeStatutoryMasterRules,
} from '../../utils/tdsInvoiceStatutoryEngine';
import {
  exportSingleWorkingPaperPdf,
  exportSummaryRegisterPdf,
  exportTdsInvoiceCsv,
  exportTdsInvoiceJson,
  exportTdsInvoiceRegisterExcel,
} from '../../utils/tdsInvoiceReports';
import { useUiFeedback } from '../UiFeedback';
import { SmartSuiteDropzone } from '../shared/SmartSuiteDropzone';
import { UploadQueueRow } from '../../utils/suiteUploadKit';
import { InvoiceDocumentCanvasViewer } from './InvoiceDocumentCanvasViewer';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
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
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';

if (typeof (Promise as any).try !== 'function') {
  (Promise as any).try = function (fn: any, ...args: any[]) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}
if ((pdfjsLib as any)?.GlobalWorkerOptions && !(pdfjsLib as any).GlobalWorkerOptions.workerSrc) {
  (pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;
}

type InvoiceAnalyzerTab =
  | 'upload'
  | 'analysis'
  | 'classification'
  | 'calculation'
  | 'working_paper'
  | 'review_queue'
  | 'deductees'
  | 'reports'
  | 'statutory_rules'
  | 'audit';

interface TdsInvoiceAnalyzerWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  onNavigateToFiling?: (q: QuarterKey, clientId?: string, form?: string, recordId?: string, fy?: string) => void;
}

const NATURE_LABELS: Record<TdsInvoiceSemanticNatureKey, string> = {
  professional_services: 'Professional Services (CA / Legal / Audit / Medical / Architect)',
  technical_fts: 'Technical Services / IT Consultancy / FTS',
  contractor_work: 'Works / Service Contractor / Event / Civil / Printing',
  labour_manpower: 'Labour Supply / Manpower / Security / Housekeeping',
  rent_land_building: 'Rent — Land, Building, Office or Furniture',
  rent_plant_machinery: 'Rent — Plant, Machinery or Equipment (Control Transferred)',
  equipment_hire_with_crew: 'Equipment Hire Operated With Crew / Operator (Contract)',
  commission: 'Commission / Agency Fee',
  brokerage: 'Brokerage',
  transportation_gta: 'Freight / Road Transport / GTA',
  software_license_commercial: 'Commercial Off-the-Shelf Software Licence',
  software_custom_development: 'Custom Software Development',
  saas_subscription: 'Cloud SaaS / Platform Subscription',
  maintenance_amc: 'Annual Maintenance Contract (AMC) & Repairs',
  sale_of_goods: 'Purchase / Sale of Tangible Goods',
  pure_reimbursement: 'Pure Agent Reimbursement (Actuals w/ 3rd-Party Bills)',
  director_remuneration: 'Director Sitting Fees / Non-Salary Remuneration',
  interest_other_than_sec: 'Interest Other Than Interest on Securities',
  non_resident_remittance: 'Non-Resident / Foreign Remittance',
  salary: 'Salary / Payroll',
  ambiguous_insufficient: 'Ambiguous / Insufficient Description — Review Required',
};

const OUTCOME_BADGE: Record<string, string> = {
  'TDS Applicable': 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  'Lower / Nil Deduction Certificate Applicable': 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  'Threshold Not Crossed': 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  'TDS Not Applicable': 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  'Exempt / Statutory Exception': 'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
  'Requires Additional Information': 'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  'Professional Review Required': 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
};

const STATUS_BADGE: Record<string, string> = {
  'Verified / Approved': 'bg-emerald-600 text-white',
  'Exported to Return': 'bg-[#0f2145] text-[#f5d061]',
  'Pending Review': 'bg-rose-100 text-rose-900 border border-rose-300',
  'AI Extracted': 'bg-indigo-100 text-indigo-900 border border-indigo-300',
  'Manually Edited': 'bg-amber-100 text-amber-900 border border-amber-300',
  Rejected: 'bg-slate-200 text-slate-600',
  Uploaded: 'bg-slate-100 text-slate-700',
};

export const TdsInvoiceAnalyzerWorkspace: React.FC<TdsInvoiceAnalyzerWorkspaceProps> = ({
  state,
  currentUser,
  onMutateState,
  onNavigateToFiling,
}) => {
  const { notify } = useUiFeedback();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const deductors = state.deductors || [];
  const clients = state.clients || [];
  const allInvoices = state.tdsInvoices || [];
  const statutoryMaster = useMemo(
    () => mergeStatutoryMasterRules(state.tdsInvoiceStatutoryMaster),
    [state.tdsInvoiceStatutoryMaster]
  );
  const statutoryUpdates = state.tdsInvoiceStatutoryUpdates || [];
  const deducteeProfiles = state.tdsInvoiceDeductees || [];

  const [activeTab, setActiveTab] = useState<InvoiceAnalyzerTab>('upload');
  const [selectedClientCode, setSelectedClientCode] = useState<string>(
    state.ui.client || deductors[0]?.code || clients[0]?.code || ''
  );
  const [buyerTurnoverAbove10Cr, setBuyerTurnoverAbove10Cr] = useState<boolean>(true);
  const [buyerAuditApplicable, setBuyerAuditApplicable] = useState<boolean>(true);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(allInvoices[0]?.id || '');
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueRow[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Edit / Manual Override form state
  const [editMode, setEditMode] = useState(false);
  const [editDraft, setEditDraft] = useState<TdsInvoiceAiExtraction | null>(null);
  const [editReason, setEditReason] = useState('');
  const [reviewComment, setReviewComment] = useState('');

  // Statutory Rule Update Proposal state
  const [statActFilter, setStatActFilter] = useState<'ALL' | 'ACT_2025' | 'ACT_1961'>('ALL');
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [newStatUpdate, setNewStatUpdate] = useState({
    source: 'Finance Act / CBDT Notification',
    notificationOrCircularNo: '',
    effectiveDate: todayISO(),
    act: 'ACT_2025' as 'ACT_1961' | 'ACT_2025',
    sectionOrTableItem: '',
    previousRateOrThreshold: '',
    newRateOrThreshold: '',
    impactSummary: '',
    targetRuleId: '',
    newRateIndHufPct: '',
    newRateOthersPct: '',
    newAnnualThreshold: '',
  });

  // Session source blob cache + split-screen canvas preview state
  const sessionBlobsRef = useRef<Map<string, Blob>>(new Map());
  const [showSourceSplit, setShowSourceSplit] = useState<boolean>(true);
  const [activeSourceBlob, setActiveSourceBlob] = useState<Blob | null>(null);
  const [activeSourceLoading, setActiveSourceLoading] = useState<boolean>(false);
  const [previewModalData, setPreviewModalData] = useState<{
    blob: Blob | null;
    title: string;
    fileName: string;
    mimeType?: string;
    fallbackText?: string;
  } | null>(null);

  const actorName = currentUser?.name || currentUser?.username || 'Practice Operator';
  const actorRole = currentUser?.role || 'Staff';
  const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Admin';

  const clientOptions = useMemo(() => {
    const map = new Map<string, { code: string; name: string; tan: string; pan: string; gstin: string; category: string }>();
    for (const d of deductors) {
      map.set(d.code, {
        code: d.code,
        name: d.name || d.short || d.code,
        tan: d.tan || '',
        pan: d.pan || '',
        gstin: d.gstin || '',
        category: d.entityType || 'Company',
      });
    }
    for (const c of clients) {
      if (!map.has(c.code)) {
        map.set(c.code, {
          code: c.code,
          name: c.name || c.tradeName || c.code,
          tan: c.tan || '',
          pan: c.pan || '',
          gstin: c.gstin || '',
          category: c.constitutionCategory || c.category || 'Company',
        });
      }
    }
    return Array.from(map.values());
  }, [deductors, clients]);

  const activeClientObj = useMemo(
    () => clientOptions.find((c) => c.code === selectedClientCode) || clientOptions[0],
    [clientOptions, selectedClientCode]
  );

  const clientFilteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allInvoices.filter((inv) => {
      if (selectedClientCode && inv.clientCode !== selectedClientCode) return false;
      if (outcomeFilter !== 'ALL' && inv.applicabilityOutcome !== outcomeFilter) return false;
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return [
        inv.docId,
        inv.originalFileName,
        inv.effectiveExtraction.payeeName,
        inv.effectiveExtraction.payeePan,
        inv.effectiveExtraction.invoiceNumber,
        inv.statutoryResult.sectionCode,
        inv.statutoryResult.governingActLabel,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allInvoices, selectedClientCode, outcomeFilter, statusFilter, searchQuery]);

  const selectedInvoice = useMemo(
    () =>
      allInvoices.find((i) => i.id === selectedInvoiceId) ||
      clientFilteredInvoices[0] ||
      allInvoices[0] ||
      null,
    [allInvoices, selectedInvoiceId, clientFilteredInvoices]
  );

  // KPI metrics for current client scope
  const kpis = useMemo(() => {
    const list = selectedClientCode
      ? allInvoices.filter((i) => i.clientCode === selectedClientCode && i.status !== 'Rejected')
      : allInvoices.filter((i) => i.status !== 'Rejected');
    const totalTaxable = list.reduce((s, i) => s + (i.statutoryResult.netTaxableBaseForTds || 0), 0);
    const totalTds = list.reduce((s, i) => s + (i.statutoryResult.totalTdsDeductible || 0), 0);
    const pendingReview = list.filter(
      (i) =>
        i.status === 'Pending Review' ||
        i.status === 'AI Extracted' ||
        i.status === 'Manually Edited' ||
        i.applicabilityOutcome === 'Professional Review Required'
    ).length;
    const verifiedReady = list.filter((i) => i.status === 'Verified / Approved' || i.status === 'Exported to Return').length;
    return {
      count: list.length,
      totalTaxable,
      totalTds,
      pendingReview,
      verifiedReady,
    };
  }, [allInvoices, selectedClientCode]);

  const getCachedOrVaultBlob = async (inv: TdsInvoiceRecord): Promise<Blob | null> => {
    const cached =
      sessionBlobsRef.current.get(inv.id) ||
      (inv.sha256Hash ? sessionBlobsRef.current.get(inv.sha256Hash) : undefined);
    if (cached) return cached;
    if (!inv.vaultFileId) return null;
    const blob = await fetchServerVaultBlob(inv.vaultFileId);
    if (blob) {
      sessionBlobsRef.current.set(inv.id, blob);
      if (inv.sha256Hash) sessionBlobsRef.current.set(inv.sha256Hash, blob);
    }
    return blob;
  };

  useEffect(() => {
    let cancelled = false;
    if (!selectedInvoice || !showSourceSplit || (activeTab !== 'analysis' && activeTab !== 'working_paper')) {
      setActiveSourceBlob(null);
      setActiveSourceLoading(false);
      return;
    }
    const cached =
      sessionBlobsRef.current.get(selectedInvoice.id) ||
      (selectedInvoice.sha256Hash ? sessionBlobsRef.current.get(selectedInvoice.sha256Hash) : undefined);
    if (cached) {
      setActiveSourceBlob(cached);
      setActiveSourceLoading(false);
      return;
    }
    if (!selectedInvoice.vaultFileId) {
      setActiveSourceBlob(null);
      setActiveSourceLoading(false);
      return;
    }
    setActiveSourceLoading(true);
    void fetchServerVaultBlob(selectedInvoice.vaultFileId)
      .then((blob) => {
        if (cancelled) return;
        if (blob) {
          sessionBlobsRef.current.set(selectedInvoice.id, blob);
          if (selectedInvoice.sha256Hash) sessionBlobsRef.current.set(selectedInvoice.sha256Hash, blob);
        }
        setActiveSourceBlob(blob);
      })
      .finally(() => {
        if (!cancelled) setActiveSourceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedInvoice, showSourceSplit, activeTab]);

  const handleOpenOriginalPreview = async (inv: TdsInvoiceRecord) => {
    const blob = await getCachedOrVaultBlob(inv);
    if (!blob && !inv.effectiveExtraction.extractedRawSnippet) {
      notify('Preview Unavailable', 'warning', 'Original file is not in session memory or Server Vault.');
      return;
    }
    setPreviewModalData({
      blob,
      title: `${inv.docId} · ${inv.originalFileName}`,
      fileName: inv.originalFileName,
      mimeType: inv.mimeType,
      fallbackText: inv.effectiveExtraction.extractedRawSnippet || inv.effectiveExtraction.narration,
    });
  };

  const updateQueueRow = (rowId: string, patch: Partial<UploadQueueRow>) => {
    setUploadQueue((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  };

  const handleProcessUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const targetCode = activeClientObj?.code || selectedClientCode || 'GENERAL';
    const targetName = activeClientObj?.name || targetCode;
    const targetTan = activeClientObj?.tan || '';

    setIsProcessingBatch(true);

    try {
      const { items, skipped } = await unpackInvoiceFilesForBatch(files);
      const skippedRows: UploadQueueRow[] = skipped.map((s) => ({
        id: `q-skip-${uid()}`,
        fileName: s.fileName,
        sizeBytes: 0,
        stage: 'error',
        stageLabel: 'Skipped',
        detail: s.reason,
        vaultStatus: 'skipped',
      }));
      for (const s of skipped) {
        notify(`Skipped ${s.fileName}`, 'warning', s.reason);
      }
      if (items.length === 0) {
        if (skippedRows.length > 0) setUploadQueue((prev) => [...skippedRows, ...prev].slice(0, 40));
        setIsProcessingBatch(false);
        return;
      }

      const initialRows: UploadQueueRow[] = items.map((item, i) => ({
        id: `q-inv-${Date.now()}-${i}-${uid()}`,
        fileName: item.originalFileName,
        sizeBytes: item.sizeBytes,
        archivedFromZip: item.archivedFromZip,
        stage: 'queued',
        stageLabel: 'Queued',
        detail: `${item.fileFormat} · Client ${targetCode}`,
      }));
      setUploadQueue([...initialRows, ...skippedRows]);

      const createdRecords: TdsInvoiceRecord[] = [];
      const uploadedRepoPayloads: Array<{
        rec: TdsInvoiceRecord;
        bytes: Uint8Array;
        mimeType: string;
        textSample?: string;
      }> = [];
      let runningExisting = [...allInvoices];

      const processSingleItem = async (item: (typeof items)[number], idx: number) => {
        const rowId = initialRows[idx].id;
        const startedAt = Date.now();
        try {
          updateQueueRow(rowId, {
            stage: 'parsing',
            stageLabel: 'Vault + AI Analysis...',
            detail: item.isScannedOrImage
              ? 'Archiving & running Vision OCR + Dual-Act engine'
              : 'Archiving & extracting Act 1961 / 2025 fields',
          });

          const vaultPromise = (async () => {
            try {
              const vRes = await uploadFileToServerVault({
                fileName: item.originalFileName,
                mimeType: item.mimeType,
                bytes: item.bytes,
                suite: 'TDS/TCS',
                clientCode: targetCode,
                fy: state.ui.fy || '2026-27',
                remarks: item.archivedFromZip ? `Unpacked from ${item.archivedFromZip}` : 'TDS Invoice Analyzer Upload',
              });
              if (vRes.ok && vRes.meta?.fileId) {
                return {
                  vaultFileId: vRes.meta.fileId,
                  vaultStatus: 'stored' as const,
                  vaultErrorNote: '',
                };
              }
              const errNote = vRes.error || 'Vault unavailable';
              if (/HTTP 401|Authentication|login/i.test(errNote)) {
                return {
                  vaultFileId: undefined,
                  vaultStatus: 'skipped' as const,
                  vaultErrorNote: 'Local session mode',
                };
              }
              return { vaultFileId: undefined, vaultStatus: 'failed' as const, vaultErrorNote: errNote };
            } catch (err: any) {
              return {
                vaultFileId: undefined,
                vaultStatus: 'failed' as const,
                vaultErrorNote: err?.message || 'Vault unavailable',
              };
            }
          })();

          const aiPromise = (async () => {
            let extraction: TdsInvoiceAiExtraction | null = null;
            let aiErrorNote = '';
            const aiController = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const aiTimer = aiController ? setTimeout(() => aiController.abort(), 16000) : null;
            try {
              const resp = await fetch('/api/tds-invoice/analyze', {
                method: 'POST',
                credentials: 'include',
                signal: aiController?.signal,
                headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({
                  fileName: item.originalFileName,
                  mimeType: item.mimeType,
                  textContent: item.textContent,
                  base64Data: item.base64ForAi,
                  clientCode: targetCode,
                  clientContext: {
                    clientCode: targetCode,
                    clientName: targetName,
                    deductorPan: activeClientObj?.pan || '',
                    deductorTan: targetTan,
                    deductorGstin: activeClientObj?.gstin || '',
                    deductorCategory: activeClientObj?.category || 'Company',
                  },
                }),
              });
              const json = await resp.json().catch(() => null);
              if (resp.ok && json?.success && json?.extraction) {
                extraction = {
                  ...(json.extraction as TdsInvoiceAiExtraction),
                  deductorTurnoverAbove10Cr: buyerTurnoverAbove10Cr,
                  deductorAuditTurnoverAboveLimit: buyerAuditApplicable,
                };
              } else {
                aiErrorNote = json?.error || `AI endpoint returned HTTP ${resp.status}`;
              }
            } catch (err: any) {
              aiErrorNote =
                err?.name === 'AbortError'
                  ? 'AI analysis timed out after 16s — deterministic local parser applied'
                  : err?.message || 'Network/AI extraction error';
            } finally {
              if (aiTimer) clearTimeout(aiTimer);
            }
            return { extraction, aiErrorNote };
          })();

          const [vaultInfo, aiRes] = await Promise.all([vaultPromise, aiPromise]);
          const { vaultFileId, vaultStatus, vaultErrorNote } = vaultInfo;
          let { extraction } = aiRes;
          const { aiErrorNote } = aiRes;

          if (!extraction) {
            extraction = buildDeterministicFallbackExtraction({
              fileName: item.originalFileName,
              textContent: item.textContent,
              isScannedOrImage: item.isScannedOrImage,
              clientName: targetName,
              deductorTan: targetTan,
              deductorPan: activeClientObj?.pan || '',
              aiUnavailableReason: aiErrorNote,
            });
            extraction.deductorTurnoverAbove10Cr = buyerTurnoverAbove10Cr;
            extraction.deductorAuditTurnoverAboveLimit = buyerAuditApplicable;
          }

          // Deterministic Statutory Engine Evaluation
          const docId = `TDSINV-${Date.now().toString(36).toUpperCase().slice(-5)}-${idx + 1}`;
          const recId = uid();
          const dup = detectDuplicateTdsInvoice(
            {
              sha256Hash: item.sha256Hash,
              clientCode: targetCode,
              invoiceNumber: extraction.invoiceNumber,
              payeePan: extraction.payeePan,
              payeeGstin: extraction.payeeGstin,
              grossInvoiceTotal: extraction.grossInvoiceTotal,
            },
            runningExisting
          );

          const statutoryResult = evaluateTdsInvoiceStatutory({
            extraction,
            clientCode: targetCode,
            currentInvoiceId: recId,
            existingInvoices: runningExisting,
            deducteeProfiles,
            statutoryRulesMaster: statutoryMaster,
          });

          const initialStatus =
            statutoryResult.applicabilityOutcome === 'Professional Review Required' ||
            statutoryResult.applicabilityOutcome === 'Requires Additional Information' ||
            extraction.confidenceScore < 70 ||
            Boolean(dup.duplicateWarning)
              ? 'Pending Review'
              : 'AI Extracted';

          const workingPaper = buildTdsInvoiceWorkingPaper({
            docId,
            originalFileName: item.originalFileName,
            clientCode: targetCode,
            clientName: targetName,
            deductorTan: targetTan,
            effectiveExtraction: extraction,
            statutoryResult,
            status: initialStatus,
          });

          const nowIso = new Date().toISOString();
          const newRec: TdsInvoiceRecord = {
            id: recId,
            docId,
            originalFileName: item.originalFileName,
            fileFormat: item.fileFormat,
            mimeType: item.mimeType,
            sizeBytes: item.sizeBytes,
            sha256Hash: item.sha256Hash,
            vaultFileId,
            clientCode: targetCode,
            clientName: targetName,
            deductorTan: targetTan,
            fy: statutoryResult.fy,
            taxYear: statutoryResult.taxYear,
            quarter: statutoryResult.returnQuarter,
            status: initialStatus,
            applicabilityOutcome: statutoryResult.applicabilityOutcome,
            duplicateOfId: dup.duplicateOfId,
            duplicateWarning: dup.duplicateWarning,
            archivedFromZip: item.archivedFromZip,
            aiExtraction: extraction,
            effectiveExtraction: extraction,
            statutoryResult,
            workingPaper,
            uploadedBy: actorName,
            uploadedAt: nowIso,
            versions: [
              {
                versionNo: 1,
                createdAt: nowIso,
                createdBy: actorName,
                reason: 'Initial AI/Parser Extraction & Statutory Computation',
                extractionSnapshot: extraction,
                statutorySnapshot: statutoryResult,
              },
            ],
            auditEvents: [
              {
                id: uid(),
                timestamp: nowIso,
                actorName,
                actorRole,
                action: 'UPLOADED',
                summary: `Uploaded ${item.originalFileName} (${item.fileFormat}, ${Math.max(1, Math.round(item.sizeBytes / 1024))} KB) in ${Date.now() - startedAt}ms${item.archivedFromZip ? ` from ${item.archivedFromZip}` : ''}`,
              },
              {
                id: uid(),
                timestamp: nowIso,
                actorName,
                actorRole,
                action: 'STATUTORY_COMPUTED',
                summary: `${statutoryResult.governingActLabel} | ${statutoryResult.sectionCode} | ${statutoryResult.applicabilityOutcome} | TDS ₹${statutoryResult.totalTdsDeductible.toLocaleString('en-IN')}`,
              },
            ],
          };

          const blobCopy = new Blob([item.bytes.slice()], { type: item.mimeType || 'application/octet-stream' });
          sessionBlobsRef.current.set(recId, blobCopy);
          if (item.sha256Hash) sessionBlobsRef.current.set(item.sha256Hash, blobCopy);

          createdRecords.push(newRec);
          uploadedRepoPayloads.push({
            rec: newRec,
            bytes: item.bytes,
            mimeType: item.mimeType,
            textSample: item.textContent,
          });
          runningExisting = [newRec, ...runningExisting];
          const elapsedMs = Date.now() - startedAt;
          const needsReview = initialStatus === 'Pending Review';
          updateQueueRow(rowId, {
            stage: needsReview ? 'warning' : 'done',
            stageLabel: needsReview ? 'Review Required' : 'Computed',
            vaultFileId,
            vaultStatus,
            detail: `${docId} · ${statutoryResult.sectionCode} · TDS ₹${statutoryResult.totalTdsDeductible.toLocaleString('en-IN')} (${elapsedMs}ms)${
              dup.duplicateWarning ? ' · Duplicate warning' : ''
            }${vaultErrorNote ? ` · Vault: ${vaultErrorNote}` : ''}`,
          });
        } catch (fileErr: any) {
          updateQueueRow(rowId, {
            stage: 'error',
            stageLabel: 'Failed',
            detail: fileErr?.message || 'Unexpected error processing file',
          });
        }
      };

      // Run up to 3 files concurrently so large multi-file batches complete rapidly without hanging
      let cursor = 0;
      const limit = Math.min(3, items.length);
      await Promise.all(
        Array.from({ length: limit }, async () => {
          while (true) {
            const idx = cursor++;
            if (idx >= items.length) break;
            await processSingleItem(items[idx], idx);
          }
        })
      );

      if (onMutateState && createdRecords.length > 0) {
        onMutateState((prev) => {
          const nextInvoices = [...createdRecords, ...(prev.tdsInvoices || [])];
          // Auto-upsert deductee master profiles cleanly
          const profileMap = new Map<string, TdsDeducteeMasterProfile>(
            (prev.tdsInvoiceDeductees || []).map((p) => [`${p.clientCode}|${p.pan}`, p])
          );
          for (const rec of createdRecords) {
            const ext = rec.effectiveExtraction;
            if (ext.payeePan && ext.payeePanFormatValid) {
              const key = `${rec.clientCode}|${ext.payeePan}`;
              if (!profileMap.has(key)) {
                profileMap.set(key, {
                  id: uid(),
                  clientCode: rec.clientCode,
                  pan: ext.payeePan,
                  name: ext.payeeName || rec.originalFileName,
                  category: ext.payeeCategory,
                  residentialStatus: ext.payeeResidentialStatus,
                  gstin: ext.payeeGstin,
                  email: ext.payeeEmail,
                  lowerDeductionCertNo: ext.lowerDeductionCertNo,
                  lowerDeductionCertSection: ext.lowerDeductionCertSection,
                  lowerDeductionCertRate: ext.lowerDeductionCertRate,
                  lowerDeductionCertValidFrom: ext.lowerDeductionCertValidFrom,
                  lowerDeductionCertValidTo: ext.lowerDeductionCertValidTo,
                  trcAvailable: ext.trcAvailable,
                  form10FAvailable: ext.form10FAvailable,
                  updatedAt: new Date().toISOString(),
                });
              }
            }
          }
          let nextState: AppState = {
            ...prev,
            tdsInvoices: nextInvoices,
            tdsInvoiceDeductees: Array.from(profileMap.values()),
            auditLogs: [
              {
                id: uid(),
                timestamp: new Date().toISOString(),
                module: 'AI Assistant' as const,
                summary: `Processed ${createdRecords.length} TDS invoice file(s) independently for ${targetCode}.`,
                code: targetCode,
              },
              ...(prev.auditLogs || []),
            ].slice(0, 200),
          };
          for (const payload of uploadedRepoPayloads) {
            const { rec, bytes, mimeType, textSample } = payload;
            nextState = registerRecognizedUploadIntoState(nextState, {
              fileName: rec.originalFileName,
              mimeType: mimeType || 'application/octet-stream',
              bytes,
              textSample,
              sha256Hash: rec.sha256Hash,
              serverFileId: rec.vaultFileId,
              originSuiteId: 'tds',
              sourceUploader: 'AI Invoice TDS Analyzer',
              clientCodeHint: rec.clientCode !== 'GENERAL' ? rec.clientCode : undefined,
              fyHint: rec.fy,
              actorName,
              actorUserId: currentUser?.id,
              hints: {
                pan: activeClientObj?.pan || undefined,
                tan: rec.deductorTan || undefined,
                gstin: activeClientObj?.gstin || undefined,
                entityName: rec.clientName && rec.clientName !== 'GENERAL' ? rec.clientName : undefined,
              },
            }).nextState;
          }
          return nextState;
        });
        setSelectedInvoiceId(createdRecords[0].id);
        notify(
          'Batch Analysis Complete',
          'success',
          `${createdRecords.length} invoice file(s) processed independently as separate statutory records.`
        );
      }
    } finally {
      setIsProcessingBatch(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveManualEdit = () => {
    if (!selectedInvoice || !editDraft || !onMutateState) return;
    if (!editReason.trim()) {
      notify('Edit Reason Required', 'warning', 'Enter a short audit reason before saving manual corrections.');
      return;
    }

    const updatedExt: TdsInvoiceAiExtraction = {
      ...editDraft,
      payeePan: (editDraft.payeePan || '').trim().toUpperCase(),
      payeePanFormatValid: /^[A-Z]{5}[0-9]{4}[A-Z]$/.test((editDraft.payeePan || '').trim().toUpperCase()),
      ambiguityFlag:
        editDraft.semanticNatureKey === 'ambiguous_insufficient'
          ? true
          : Boolean(editDraft.ambiguityFlag && editDraft.semanticNatureKey === selectedInvoice.effectiveExtraction.semanticNatureKey ? false : editDraft.ambiguityFlag),
    };
    if (updatedExt.semanticNatureKey !== 'ambiguous_insufficient' && updatedExt.grossTaxableValue > 0) {
      updatedExt.ambiguityFlag = false;
      updatedExt.ambiguityReason = '';
    }

    const recalcResult = evaluateTdsInvoiceStatutory({
      extraction: updatedExt,
      clientCode: selectedInvoice.clientCode,
      currentInvoiceId: selectedInvoice.id,
      existingInvoices: allInvoices,
      deducteeProfiles,
      statutoryRulesMaster: statutoryMaster,
    });

    const nowIso = new Date().toISOString();
    const nextStatus = 'Manually Edited' as const;
    const wp = buildTdsInvoiceWorkingPaper({
      docId: selectedInvoice.docId,
      originalFileName: selectedInvoice.originalFileName,
      clientCode: selectedInvoice.clientCode,
      clientName: selectedInvoice.clientName,
      deductorTan: selectedInvoice.deductorTan,
      effectiveExtraction: updatedExt,
      statutoryResult: recalcResult,
      status: nextStatus,
      reviewedBy: selectedInvoice.reviewedBy,
      reviewedAt: selectedInvoice.reviewedAt,
      reviewNotes: editReason,
    });

    onMutateState((prev) => ({
      ...prev,
      tdsInvoices: (prev.tdsInvoices || []).map((inv) =>
        inv.id === selectedInvoice.id
          ? {
              ...inv,
              fy: recalcResult.fy,
              taxYear: recalcResult.taxYear,
              quarter: recalcResult.returnQuarter,
              manualOverrides: updatedExt,
              effectiveExtraction: updatedExt,
              statutoryResult: recalcResult,
              workingPaper: wp,
              status: nextStatus,
              applicabilityOutcome: recalcResult.applicabilityOutcome,
              versions: [
                {
                  versionNo: (inv.versions?.length || 1) + 1,
                  createdAt: nowIso,
                  createdBy: actorName,
                  reason: `Manual Correction: ${editReason.trim()}`,
                  extractionSnapshot: updatedExt,
                  statutorySnapshot: recalcResult,
                },
                ...(inv.versions || []),
              ],
              auditEvents: [
                {
                  id: uid(),
                  timestamp: nowIso,
                  actorName,
                  actorRole,
                  action: 'MANUALLY_EDITED',
                  summary: `Edited & recalculated (${recalcResult.sectionCode}, TDS ₹${recalcResult.totalTdsDeductible.toLocaleString('en-IN')}). Reason: ${editReason.trim()}`,
                },
                ...(inv.auditEvents || []),
              ],
            }
          : inv
      ),
    }));

    setEditMode(false);
    setEditDraft(null);
    setEditReason('');
    notify('Corrections Applied & Recalculated', 'success', `Updated statutory TDS calculation for ${selectedInvoice.docId}.`);
  };

  const handleReviewDecision = (inv: TdsInvoiceRecord, decision: 'Verified / Approved' | 'Rejected') => {
    if (!onMutateState) return;
    if (decision === 'Verified / Approved' && inv.applicabilityOutcome === 'Professional Review Required') {
      notify(
        'Cannot Approve Indeterminate Record',
        'error',
        'Please resolve missing/ambiguous classification details in AI Analysis & Edit before approving.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    onMutateState((prev) => ({
      ...prev,
      tdsInvoices: (prev.tdsInvoices || []).map((item) => {
        if (item.id !== inv.id) return item;
        const nextWp = buildTdsInvoiceWorkingPaper({
          docId: item.docId,
          originalFileName: item.originalFileName,
          clientCode: item.clientCode,
          clientName: item.clientName,
          deductorTan: item.deductorTan,
          effectiveExtraction: item.effectiveExtraction,
          statutoryResult: item.statutoryResult,
          status: decision,
          reviewedBy: actorName,
          reviewedAt: nowIso,
          reviewNotes: reviewComment || item.reviewNotes || decision,
        });
        return {
          ...item,
          status: decision,
          reviewedBy: actorName,
          reviewedAt: nowIso,
          approvedBy: decision === 'Verified / Approved' ? actorName : undefined,
          approvedAt: decision === 'Verified / Approved' ? nowIso : undefined,
          reviewNotes: reviewComment || item.reviewNotes || decision,
          workingPaper: nextWp,
          auditEvents: [
            {
              id: uid(),
              timestamp: nowIso,
              actorName,
              actorRole,
              action: decision === 'Verified / Approved' ? 'APPROVED' : 'REJECTED',
              summary: `${decision}${reviewComment ? ` — ${reviewComment}` : ''}`,
            },
            ...(item.auditEvents || []),
          ],
        };
      }),
    }));
    setReviewComment('');
    notify(`Invoice ${decision}`, decision === 'Verified / Approved' ? 'success' : 'warning', `${inv.docId} marked ${decision}.`);
  };

  const handleExportVerifiedToTdsReturn = (targetInvoices: TdsInvoiceRecord[]) => {
    if (!onMutateState) return;
    const eligible = targetInvoices.filter(
      (i) => i.status === 'Verified / Approved' && i.statutoryResult.returnForm !== 'N/A'
    );
    if (eligible.length === 0) {
      notify(
        'No Verified Invoices Eligible',
        'warning',
        'Unverified, Rejected, or Exempt invoices cannot post to TDS quarterly returns. Approve eligible invoices in Review & Approval first.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    let lastSyncedRecord: { id: string; code: string; q: QuarterKey; fy: string; form: string } | null = null;

    onMutateState((prev) => {
      let nextRecords = [...(prev.records || [])];
      const exportedMap = new Map<string, string>();

      // Group eligible invoices by clientCode + fy + quarter + form
      const groups = new Map<string, TdsInvoiceRecord[]>();
      for (const inv of eligible) {
        const normForm = normalizeTdsFormName(inv.statutoryResult.returnForm);
        const gk = `${inv.clientCode}|${inv.statutoryResult.fy}|${inv.statutoryResult.returnQuarter}|${normForm}`;
        groups.set(gk, [...(groups.get(gk) || []), inv]);
      }

      groups.forEach((groupItems, gk) => {
        const [code, fy, qRaw, form] = gk.split('|');
        const q = qRaw as QuarterKey;
        const existingIdx = nextRecords.findIndex(
          (r) => r.code === code && r.fy === fy && r.q === q && normalizeTdsFormName(r.form) === form
        );
        const dedRowsToAdd: DeducteeRow[] = groupItems.map(buildVerifiedDeducteeRowFromInvoice);

        let targetRec: FilingRecord;
        if (existingIdx >= 0) {
          const cur = nextRecords[existingIdx];
          const existingIds = new Set(dedRowsToAdd.map((d) => d.id));
          const mergedDeds = [...dedRowsToAdd, ...(cur.deductees || []).filter((d) => !existingIds.has(d.id))];
          const totalAmt = mergedDeds.reduce((s, d) => s + (Number(d.amountPaid) || 0), 0);
          targetRec = {
            ...cur,
            deductees: mergedDeds,
            x: {
              ...(cur.x || {}),
              cnt: String(mergedDeds.length),
              amt: String(Math.round(totalAmt)),
            },
          };
          nextRecords[existingIdx] = targetRec;
        } else {
          const fyNum = parseInt(fy, 10) || 2026;
          const totalAmt = dedRowsToAdd.reduce((s, d) => s + (Number(d.amountPaid) || 0), 0);
          targetRec = mkRec({
            id: uid(),
            code,
            fy,
            q,
            form,
            due: tdsDue(q, fyNum, form),
            status: 'Prepared',
            prep: todayISO(),
            remarks: 'Auto-populated from Verified TDS Invoice Analyzer Register',
            deductees: dedRowsToAdd,
            x: {
              cnt: String(dedRowsToAdd.length),
              amt: String(Math.round(totalAmt)),
              secCode: groupItems[0].statutoryResult.sectionCode,
            },
          });
          nextRecords = [targetRec, ...nextRecords];
        }

        lastSyncedRecord = { id: targetRec.id, code, q, fy, form };
        for (const inv of groupItems) {
          exportedMap.set(inv.id, targetRec.id);
        }
      });

      const nextInvoices = (prev.tdsInvoices || []).map((inv) => {
        const fid = exportedMap.get(inv.id);
        if (!fid) return inv;
        return {
          ...inv,
          status: 'Exported to Return' as const,
          exportedToFilingId: fid,
          exportedAt: nowIso,
          auditEvents: [
            {
              id: uid(),
              timestamp: nowIso,
              actorName,
              actorRole,
              action: 'EXPORTED_TO_RETURN' as const,
              summary: `Exported verified deduction (₹${inv.statutoryResult.totalTdsDeductible.toLocaleString('en-IN')}) to ${inv.statutoryResult.returnForm} (${inv.statutoryResult.returnQuarter} FY ${inv.statutoryResult.fy}).`,
            },
            ...(inv.auditEvents || []),
          ],
        };
      });

      return {
        ...prev,
        records: nextRecords,
        tdsInvoices: nextInvoices,
      };
    });

    notify(
      'Verified Invoices Exported to TDS Returns',
      'success',
      `${eligible.length} verified invoice(s) posted into Quarterly Return Deductee Register.`
    );
    if (lastSyncedRecord && onNavigateToFiling) {
      const target = lastSyncedRecord as { id: string; code: string; q: QuarterKey; fy: string; form: string };
      onNavigateToFiling(target.q, target.code, target.form, target.id, target.fy);
    }
  };

  const handleProposeStatutoryUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStatUpdate.notificationOrCircularNo.trim() || !newStatUpdate.sectionOrTableItem.trim()) {
      notify('Required Fields Missing', 'warning', 'Enter Circular/Notification No. and Section/Table Item.');
      return;
    }

    try {
      const resp = await fetch('/api/tds-invoice/statutory-update', {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'propose',
          update: newStatUpdate,
        }),
      });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.success && json?.update && onMutateState) {
        onMutateState((prev) => ({
          ...prev,
          tdsInvoiceStatutoryUpdates: [json.update as TdsStatutoryUpdateLog, ...(prev.tdsInvoiceStatutoryUpdates || [])],
        }));
        setShowUpdateModal(false);
        notify('Statutory Update Logged', 'success', 'Pending Admin review & approval before applying to new transactions.');
      } else {
        notify('Statutory Update Failed', 'error', json?.error || 'Could not log statutory update.');
      }
    } catch (err: any) {
      notify('Network Error', 'error', err?.message || 'Failed submitting statutory update.');
    }
  };

  const handleApproveStatutoryUpdate = async (upd: TdsStatutoryUpdateLog, approve: boolean) => {
    if (!isAdmin) {
      notify('Admin Permission Required', 'error', 'Only Admin or Super Admin can approve statutory master updates.');
      return;
    }
    try {
      const resp = await fetch('/api/tds-invoice/statutory-update', {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: approve ? 'approve' : 'reject',
          updateId: upd.id,
        }),
      });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.success && onMutateState) {
        onMutateState((prev) => ({
          ...prev,
          tdsInvoiceStatutoryUpdates: (prev.tdsInvoiceStatutoryUpdates || []).map((u) =>
            u.id === upd.id
              ? {
                  ...u,
                  approvalStatus: approve ? 'Approved & Applied' : 'Rejected',
                  approvedBy: actorName,
                  approvedAt: new Date().toISOString(),
                }
              : u
          ),
        }));
        notify(
          approve ? 'Statutory Update Approved' : 'Statutory Update Rejected',
          approve ? 'success' : 'warning',
          `${upd.notificationOrCircularNo} marked ${approve ? 'Approved & Applied' : 'Rejected'}. Historical approved invoices remain locked.`
        );
      } else {
        notify('Action Failed', 'error', json?.error || 'Failed updating statutory status.');
      }
    } catch (err: any) {
      notify('Network Error', 'error', err?.message || 'Could not update statutory log.');
    }
  };

  // Aggregated Deductee Register
  const deducteeSummaryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        clientCode: string;
        payeeName: string;
        payeePan: string;
        category: string;
        section: string;
        form: string;
        invoiceCount: number;
        taxableTotal: number;
        gstExcluded: number;
        tdsTotal: number;
        verifiedCount: number;
      }
    >();
    for (const inv of clientFilteredInvoices) {
      if (inv.status === 'Rejected') continue;
      const ext = inv.effectiveExtraction;
      const st = inv.statutoryResult;
      const key = `${inv.clientCode}|${ext.payeePan || ext.payeeName || inv.docId}|${st.sectionCode}`;
      const cur = map.get(key) || {
        key,
        clientCode: inv.clientCode,
        payeeName: ext.payeeName || inv.originalFileName,
        payeePan: ext.payeePan || 'NOT AVAILABLE',
        category: ext.payeeCategory,
        section: st.sectionCode,
        form: st.returnForm,
        invoiceCount: 0,
        taxableTotal: 0,
        gstExcluded: 0,
        tdsTotal: 0,
        verifiedCount: 0,
      };
      cur.invoiceCount += 1;
      cur.taxableTotal += st.netTaxableBaseForTds || 0;
      cur.gstExcluded += st.gstExcludedAmount || 0;
      cur.tdsTotal += st.totalTdsDeductible || 0;
      if (inv.status === 'Verified / Approved' || inv.status === 'Exported to Return') cur.verifiedCount += 1;
      map.set(key, cur);
    }
    return Array.from(map.values());
  }, [clientFilteredInvoices]);

  const TABS: Array<{ id: InvoiceAnalyzerTab; label: string; badge?: number }> = [
    { id: 'upload', label: '1. Upload & Batch', badge: clientFilteredInvoices.length },
    { id: 'analysis', label: '2. AI Analysis & Edit' },
    { id: 'classification', label: '3. Law & Classification' },
    { id: 'calculation', label: '4. 12-Step Calculation' },
    { id: 'working_paper', label: '5. CA Working Paper' },
    { id: 'review_queue', label: '6. Review & Approve', badge: kpis.pendingReview },
    { id: 'deductees', label: '7. Deductee Register' },
    { id: 'reports', label: '8. Summary & Reports' },
    { id: 'statutory_rules', label: '9. Statutory Rate Master' },
    { id: 'audit', label: '10. Audit & Versions' },
  ];

  return (
    <div className="space-y-4">
      {/* Enterprise SaaS Workspace Header & 5-Metric Tabular Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              AI-Powered TDS Invoice Analysis &amp; Statutory Calculation Engine
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
              <span>Income-tax Act, 1961 (≤ 31-Mar-2026)</span>
              <span aria-hidden="true">·</span>
              <span>Income-tax Act, 2025 Sec 392/393 (≥ 01-Apr-2026)</span>
              <span aria-hidden="true">·</span>
              <span>AI Semantic Extraction + Deterministic Statutory Math</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <label className="flex items-center gap-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-2">
              <span className="text-slate-500 dark:text-slate-400 font-semibold whitespace-nowrap">Deductor:</span>
              <select
                value={selectedClientCode}
                onChange={(e) => setSelectedClientCode(e.target.value)}
                className="bg-transparent text-slate-900 dark:text-slate-100 font-semibold outline-none cursor-pointer max-w-[260px]"
              >
                <option value="">All Authorized Clients</option>
                {clientOptions.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name} {c.tan ? `(${c.tan})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-2 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={buyerTurnoverAbove10Cr}
                onChange={(e) => setBuyerTurnoverAbove10Cr(e.target.checked)}
                className="accent-[#0f2145] dark:accent-[#f5d061]"
              />
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Turnover &gt; ₹10 Cr (194Q / 393(1)(8)(ii))
              </span>
            </label>

            <button
              type="button"
              onClick={() => {
                setActiveTab('upload');
                fileInputRef.current?.click();
              }}
              className="px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#17336b] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-[#f5d061]" />
              <span>Upload Invoices</span>
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.tiff,.tif,.webp,.xls,.xlsx,.csv,.doc,.docx,.xml,.json,.txt,.zip"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleProcessUploadFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />

        {/* Flat 5-Column Tabular KPI Strip (Single-Elevation, Zero Nested Cards) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs">
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Invoices Processed</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {kpis.count}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Net Taxable Base</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              ₹{Math.round(kpis.totalTaxable).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">TDS Deductible</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061] mt-0.5">
              ₹{Math.round(kpis.totalTds).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Pending CA Review</div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
              {kpis.pendingReview}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Verified / Exported</div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {kpis.verifiedReady}
            </div>
          </div>
        </div>
      </div>

      {/* Balanced 5x2 Stage Tab Grid (Zero Wrapping Clutter) */}
      <div
        role="tablist"
        aria-label="TDS Invoice Analysis Workflow Stages"
        className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
      >
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[36px] w-full px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                active
                  ? 'bg-white dark:bg-slate-800 text-[#0f2145] dark:text-[#f5d061] shadow-xs border border-slate-200 dark:border-slate-700 font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="truncate">{t.label}</span>
              {t.badge !== undefined && t.badge > 0 && (
                <span
                  className={`font-mono tabular-nums text-[11px] shrink-0 ${
                    active ? 'text-[#881337] dark:text-[#f5d061] font-bold' : 'text-slate-500'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Global Search / Invoice Selector Bar when viewing single-invoice tabs */}
      {activeTab !== 'upload' && activeTab !== 'reports' && activeTab !== 'statutory_rules' && activeTab !== 'deductees' && allInvoices.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 flex-1 min-w-[260px]">
            <span className="font-semibold text-slate-500 whitespace-nowrap">Active Invoice:</span>
            <select
              value={selectedInvoice?.id || ''}
              onChange={(e) => {
                setSelectedInvoiceId(e.target.value);
                setEditMode(false);
                setEditDraft(null);
              }}
              className="flex-1 max-w-xl border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-semibold"
            >
              {clientFilteredInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.docId} · {inv.originalFileName} · {inv.effectiveExtraction.payeeName || 'Payee Pending'} · TDS ₹{inv.statutoryResult.totalTdsDeductible.toLocaleString('en-IN')} ({inv.status})
                </option>
              ))}
            </select>
          </div>
          {selectedInvoice && (
            <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{selectedInvoice.applicabilityOutcome}</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="font-semibold text-[#0f2145] dark:text-[#f5d061]">{selectedInvoice.status}</span>
              {selectedInvoice.vaultFileId && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <button
                    type="button"
                    onClick={() => void handleOpenOriginalPreview(selectedInvoice)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview Original
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 1: UPLOAD & MULTI-FILE QUEUE                           */}
      {/* ========================================================= */}
      {activeTab === 'upload' && (
        <div className="space-y-4">
          <SmartSuiteDropzone
            title="Multi-Format Invoice, Fee Note, Credit Note & ZIP Archive Uploader"
            description="Drop or select one or multiple bills together. Every file preserves its exact original filename, uploads securely to the Server Document Vault, runs AI Vision/OCR & semantic extraction, and evaluates Dual-Act (1961 / 2025) TDS applicability automatically."
            accept=".pdf,.jpg,.jpeg,.png,.tiff,.tif,.webp,.xls,.xlsx,.csv,.doc,.docx,.xml,.json,.txt,.zip"
            multiple
            busy={isProcessingBatch}
            buttonLabel="Select Invoices / ZIP"
            scopeContext={`Active Deductor: ${activeClientObj?.code || selectedClientCode || 'GENERAL'}${activeClientObj?.name ? ` (${activeClientObj.name})` : ''}${activeClientObj?.tan ? ` · TAN ${activeClientObj.tan}` : ''}`}
            supportedLabel="PDF (Digital/Scanned) · JPG/PNG/TIFF/WebP · XLS/XLSX/CSV · DOC/DOCX · XML/JSON · ZIP (auto-unpacked)"
            onFilesSelected={handleProcessUploadFiles}
            queueRows={uploadQueue}
            onClearQueue={() => setUploadQueue([])}
          />

          {/* Filter & Processed Invoices Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search file, vendor, PAN, invoice #, section..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 w-64"
                  />
                </div>
                <select
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="ALL">All Applicability Outcomes</option>
                  <option value="TDS Applicable">TDS Applicable</option>
                  <option value="Threshold Not Crossed">Threshold Not Crossed</option>
                  <option value="Lower / Nil Deduction Certificate Applicable">Lower / Nil Deduction Cert</option>
                  <option value="Exempt / Statutory Exception">Exempt / Exception</option>
                  <option value="TDS Not Applicable">TDS Not Applicable</option>
                  <option value="Professional Review Required">Professional Review Required</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="ALL">All Workflow Statuses</option>
                  <option value="AI Extracted">AI Extracted</option>
                  <option value="Pending Review">Pending Review</option>
                  <option value="Manually Edited">Manually Edited</option>
                  <option value="Verified / Approved">Verified / Approved</option>
                  <option value="Exported to Return">Exported to Return</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportTdsInvoiceRegisterExcel(clientFilteredInvoices, selectedClientCode || 'All')}
                  disabled={clientFilteredInvoices.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel Workbook
                </button>
              </div>
            </div>

            {clientFilteredInvoices.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500">
                No TDS invoices uploaded yet for this client filter. Upload PDFs, scans, spreadsheets, or ZIP archives above to analyze.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      <th className="py-2 px-2.5">Doc ID &amp; Original File</th>
                      <th className="py-2 px-2.5">Payee / Vendor &amp; PAN</th>
                      <th className="py-2 px-2.5">Trigger Date &amp; Act</th>
                      <th className="py-2 px-2.5">Section &amp; Outcome</th>
                      <th className="py-2 px-2.5 text-right">Taxable Base</th>
                      <th className="py-2 px-2.5 text-right">Rate</th>
                      <th className="py-2 px-2.5 text-right">TDS (₹)</th>
                      <th className="py-2 px-2.5">Status</th>
                      <th className="py-2 px-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {clientFilteredInvoices.map((inv) => {
                      const ext = inv.effectiveExtraction;
                      const st = inv.statutoryResult;
                      return (
                        <tr
                          key={inv.id}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                            selectedInvoice?.id === inv.id ? 'bg-amber-50/50 dark:bg-amber-950/15' : ''
                          }`}
                        >
                          <td className="py-2 px-2.5">
                            <div className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">{inv.docId}</div>
                            <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[190px]" title={inv.originalFileName}>
                              {inv.originalFileName}
                            </div>
                            {inv.duplicateWarning && (
                              <div className="text-[10px] text-rose-600 font-semibold mt-0.5 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" /> Duplicate Warning
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {ext.payeeName || 'Vendor Name Pending'}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {ext.payeePan ? ext.payeePan : <span className="text-rose-600 font-bold">NO PAN ({st.applicableAct === 'ACT_2025' ? '397(1)(b)' : '206AA'})</span>} · #{ext.invoiceNumber || '—'}
                            </div>
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="font-mono font-semibold">{st.eventDateUsed || 'Pending'}</div>
                            <div className="text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300">
                              {st.applicableAct === 'ACT_2025' ? 'IT Act 2025' : 'IT Act 1961'} ({st.returnQuarter})
                            </div>
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{st.sectionCode}</div>
                            <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold ${OUTCOME_BADGE[inv.applicabilityOutcome] || ''}`}>
                              {inv.applicabilityOutcome}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono">
                            ₹{Math.round(st.netTaxableBaseForTds).toLocaleString('en-IN')}
                            {st.gstExcludedAmount > 0 && (
                              <div className="text-[10px] text-slate-400">Excl. GST ₹{Math.round(st.gstExcludedAmount).toLocaleString('en-IN')}</div>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono font-bold">
                            {st.totalEffectiveRatePct}%
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono font-black text-[#0f2145] dark:text-[#f5d061]">
                            ₹{st.totalTdsDeductible.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-2.5">
                            <span className={`px-2 py-0.5 rounded text-[10.5px] font-bold whitespace-nowrap ${STATUS_BADGE[inv.status] || ''}`}>
                              {inv.status}
                            </span>
                            <div className="text-[10px] text-slate-400 mt-0.5">AI Conf: {ext.confidenceScore}%</div>
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedInvoiceId(inv.id);
                                  setActiveTab('analysis');
                                }}
                                className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold cursor-pointer"
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => exportSingleWorkingPaperPdf(inv, state.firm.name)}
                                title="Download CA Working Paper PDF"
                                className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: AI INVOICE ANALYSIS & MANUAL OVERRIDE              */}
      {/* ========================================================= */}
      {activeTab === 'analysis' && selectedInvoice && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                <span>AI Extracted ({selectedInvoice.effectiveExtraction.extractionMethod})</span>
                <span aria-hidden="true">·</span>
                <span>Rule {selectedInvoice.statutoryResult.ruleVersion}</span>
                {selectedInvoice.manualOverrides && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-amber-700 dark:text-amber-400">Manually Corrected</span>
                  </>
                )}
                {selectedInvoice.approvedBy && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      CA Approved by {selectedInvoice.approvedBy}
                    </span>
                  </>
                )}
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Extracted Fields, Line-Item TDS Mapping &amp; Source Verification — {selectedInvoice.originalFileName}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSourceSplit((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  showSourceSplit
                    ? 'border-[#0f2145] bg-[#0f2145]/5 text-[#0f2145] dark:border-[#f5d061]/60 dark:text-[#f5d061]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showSourceSplit ? 'Hide Source Bill' : 'Show Source Bill'}</span>
              </button>
              {!editMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditDraft(JSON.parse(JSON.stringify(selectedInvoice.effectiveExtraction)));
                    setEditMode(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#f5d061]" /> Edit &amp; Recalculate
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditMode(false);
                      setEditDraft(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveManualEdit}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Save &amp; Recalculate TDS
                  </button>
                </>
              )}
            </div>
          </div>

          <div className={showSourceSplit ? 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-start' : 'space-y-4'}>
            <div className={showSourceSplit ? 'xl:col-span-7 space-y-4 min-w-0' : 'space-y-4'}>

          {selectedInvoice.duplicateWarning && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span><strong>Duplicate Detection Guard:</strong> {selectedInvoice.duplicateWarning}</span>
            </div>
          )}

          {editMode && editDraft && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800">
              <label className="block font-bold text-amber-950 dark:text-amber-200 mb-1">
                Mandatory Audit Reason for Manual Correction *
              </label>
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g., Corrected vendor PAN from master, added accounting credit date, reclassified AMC under 194C"
                className="w-full px-3 py-1.5 rounded border border-amber-400 bg-white dark:bg-slate-800"
              />
            </div>
          )}

          {(() => {
            const view = editMode && editDraft ? editDraft : selectedInvoice.effectiveExtraction;
            const updateDraft = <K extends keyof TdsInvoiceAiExtraction>(key: K, val: TdsInvoiceAiExtraction[K]) => {
              if (!editDraft) return;
              setEditDraft({ ...editDraft, [key]: val });
            };

            return (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Section A: Vendor / Payee */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="font-black text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider text-[11px]">
                    A. Supplier / Vendor / Payee Details
                  </div>
                  {[
                    { label: 'Vendor / Payee Name', key: 'payeeName' as const, val: view.payeeName },
                    { label: 'Vendor PAN', key: 'payeePan' as const, val: view.payeePan },
                    { label: 'Vendor GSTIN', key: 'payeeGstin' as const, val: view.payeeGstin || '' },
                    { label: 'Country', key: 'payeeCountry' as const, val: view.payeeCountry || 'India' },
                    { label: 'LDC / Nil Cert No.', key: 'lowerDeductionCertNo' as const, val: view.lowerDeductionCertNo || '' },
                  ].map((f) => (
                    <div key={f.key}>
                      <div className="text-[10.5px] font-bold text-slate-500">{f.label}</div>
                      {editMode ? (
                        <input
                          value={f.val}
                          onChange={(e) => updateDraft(f.key, e.target.value as any)}
                          className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                        />
                      ) : (
                        <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{f.val || '—'}</div>
                      )}
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="text-[10.5px] font-bold text-slate-500">Entity Category</div>
                      {editMode ? (
                        <select
                          value={view.payeeCategory}
                          onChange={(e) => updateDraft('payeeCategory', e.target.value as any)}
                          className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          {['Individual', 'HUF', 'Proprietorship', 'Partnership', 'LLP', 'Company', 'Trust', 'Government', 'Non-Resident', 'Unknown'].map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      ) : (
                        <div className="font-semibold mt-0.5">{view.payeeCategory}</div>
                      )}
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold text-slate-500">Residential Status</div>
                      {editMode ? (
                        <select
                          value={view.payeeResidentialStatus}
                          onChange={(e) => updateDraft('payeeResidentialStatus', e.target.value as any)}
                          className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="Resident">Resident</option>
                          <option value="Non-Resident">Non-Resident</option>
                          <option value="Unknown">Unknown</option>
                        </select>
                      ) : (
                        <div className="font-semibold mt-0.5">{view.payeeResidentialStatus}</div>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        disabled={!editMode}
                        checked={Boolean(view.trcAvailable)}
                        onChange={(e) => updateDraft('trcAvailable', e.target.checked)}
                      />
                      <span>TRC Available</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        disabled={!editMode}
                        checked={Boolean(view.form10FAvailable)}
                        onChange={(e) => updateDraft('form10FAvailable', e.target.checked)}
                      />
                      <span>Form 10F Available</span>
                    </label>
                  </div>
                </div>

                {/* Section B & C Dates + Classification */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="font-black text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider text-[11px]">
                    B &amp; C. Document, Dates &amp; Substance
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="text-[10.5px] font-bold text-slate-500">Document Type</div>
                      {editMode ? (
                        <select
                          value={view.documentType}
                          onChange={(e) => updateDraft('documentType', e.target.value as any)}
                          className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          {['Tax Invoice', 'Proforma Invoice', 'Debit Note', 'Credit Note', 'Fee Note', 'Voucher', 'Agreement', 'Other'].map((d) => (
                            <option key={d}>{d}</option>
                          ))}
                        </select>
                      ) : (
                        <div className="font-semibold mt-0.5">{view.documentType}</div>
                      )}
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold text-slate-500">Invoice Number</div>
                      {editMode ? (
                        <input
                          value={view.invoiceNumber}
                          onChange={(e) => updateDraft('invoiceNumber', e.target.value)}
                          className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                        />
                      ) : (
                        <div className="font-mono font-semibold mt-0.5">{view.invoiceNumber || '—'}</div>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Invoice Date', key: 'invoiceDate' as const, val: view.invoiceDate },
                      { label: 'Credit Date', key: 'accountingCreditDate' as const, val: view.accountingCreditDate },
                      { label: 'Payment Date', key: 'paymentDate' as const, val: view.paymentDate },
                    ].map((dt) => (
                      <div key={dt.key}>
                        <div className="text-[10px] font-bold text-slate-500">{dt.label}</div>
                        {editMode ? (
                          <input
                            type="date"
                            value={dt.val}
                            onChange={(e) => updateDraft(dt.key, e.target.value)}
                            className="w-full mt-0.5 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-[11px]"
                          />
                        ) : (
                          <div className="font-mono font-semibold mt-0.5">{dt.val || '—'}</div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="text-[10.5px] font-bold text-slate-500">Semantic Commercial Nature</div>
                    {editMode ? (
                      <select
                        value={view.semanticNatureKey}
                        onChange={(e) => updateDraft('semanticNatureKey', e.target.value as any)}
                        className="w-full mt-0.5 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                      >
                        {(Object.keys(NATURE_LABELS) as TdsInvoiceSemanticNatureKey[]).map((k) => (
                          <option key={k} value={k}>
                            {NATURE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="font-semibold text-indigo-900 dark:text-indigo-300 mt-0.5">
                        {NATURE_LABELS[view.semanticNatureKey]}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[10.5px] font-bold text-slate-500">Description / Narration</div>
                    {editMode ? (
                      <textarea
                        rows={3}
                        value={view.narration}
                        onChange={(e) => updateDraft('narration', e.target.value)}
                        className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    ) : (
                      <div className="text-slate-700 dark:text-slate-300 mt-0.5">{view.narration || '—'}</div>
                    )}
                  </div>
                </div>

                {/* Financial Breakup */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="font-black text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider text-[11px]">
                    C2. Financial Breakup &amp; Overrides
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Taxable Base (Excl. GST)', key: 'grossTaxableValue' as const, val: view.grossTaxableValue },
                      { label: 'Total GST Amount', key: 'totalGstAmount' as const, val: view.totalGstAmount },
                      { label: 'Reimbursement Amount', key: 'reimbursementAmount' as const, val: view.reimbursementAmount },
                      { label: 'LDC Rate (%)', key: 'lowerDeductionCertRate' as const, val: view.lowerDeductionCertRate || 0 },
                      { label: 'Advance Adjusted', key: 'advanceAdjusted' as const, val: view.advanceAdjusted },
                      { label: 'Gross Invoice Total', key: 'grossInvoiceTotal' as const, val: view.grossInvoiceTotal },
                    ].map((num) => (
                      <div key={num.key}>
                        <div className="text-[10px] font-bold text-slate-500">{num.label}</div>
                        {editMode ? (
                          <input
                            type="number"
                            step="0.01"
                            value={num.val}
                            onChange={(e) => updateDraft(num.key, Number(e.target.value) || 0)}
                            className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                          />
                        ) : (
                          <div className="font-mono font-bold mt-0.5">
                            {num.key === 'lowerDeductionCertRate' ? `${num.val}%` : `₹${Number(num.val || 0).toLocaleString('en-IN')}`}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1.5 pt-1">
                    <input
                      type="checkbox"
                      disabled={!editMode}
                      checked={Boolean(view.pureAgentReimbursement)}
                      onChange={(e) => updateDraft('pureAgentReimbursement', e.target.checked)}
                    />
                    <span>Pure Agent Reimbursement (Backed by 3rd-Party Actual Vouchers)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!editMode}
                      checked={view.deductorTurnoverAbove10Cr ?? true}
                      onChange={(e) => updateDraft('deductorTurnoverAbove10Cr', e.target.checked)}
                    />
                    <span>Deductor Turnover &gt; ₹10 Cr (194Q / 393(1)(8)(ii))</span>
                  </label>
                </div>
              </div>
            );
          })()}

          {/* Line Items + Per-Line TDS Section & Payment Code Mapping */}
          {(editMode ? editDraft?.lineItems : selectedInvoice.effectiveExtraction.lineItems)?.length ? (
            <div className="overflow-x-auto pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Invoice Line Items &amp; Dual-Act TDS Section Mapping
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {selectedInvoice.statutoryResult.governingActLabel} · Payment Codes mapped per line nature
                </div>
              </div>
              <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    <th className="py-2 px-2.5 text-left">#</th>
                    <th className="py-2 px-2.5 text-left">Line Description</th>
                    <th className="py-2 px-2.5 text-left">HSN/SAC</th>
                    <th className="py-2 px-2.5 text-left">Pay Code · 1961 ↔ 2025 Sec 393</th>
                    <th className="py-2 px-2.5 text-right">Taxable</th>
                    <th className="py-2 px-2.5 text-right">Rate</th>
                    <th className="py-2 px-2.5 text-right">Line TDS (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {(editMode && editDraft ? editDraft.lineItems : selectedInvoice.effectiveExtraction.lineItems).map((li, idx) => {
                    const calcRow = selectedInvoice.statutoryResult.lineItemBreakdown?.find((c) => c.lineNo === li.lineNo);
                    return (
                      <tr key={li.lineNo} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-2.5 text-slate-500">{li.lineNo}</td>
                        <td className="py-2 px-2.5 font-sans">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{li.description}</div>
                          {editMode && editDraft && (
                            <select
                              value={li.suggestedNatureKey || editDraft.semanticNatureKey}
                              onChange={(e) => {
                                const nextLines = editDraft.lineItems.map((row, rIdx) =>
                                  rIdx === idx
                                    ? {
                                        ...row,
                                        suggestedNatureKey: e.target.value as TdsInvoiceSemanticNatureKey,
                                        isReimbursement: e.target.value === 'pure_reimbursement',
                                      }
                                    : row
                                );
                                setEditDraft({ ...editDraft, lineItems: nextLines });
                              }}
                              className="mt-1 w-full max-w-xs px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-sans"
                            >
                              {(Object.keys(NATURE_LABELS) as TdsInvoiceSemanticNatureKey[]).map((k) => (
                                <option key={k} value={k}>
                                  {NATURE_LABELS[k]}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="py-2 px-2.5">{li.hsnOrSac || '—'}</td>
                        <td className="py-2 px-2.5 font-sans">
                          <div className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">
                            {calcRow?.paymentCode || '—'} · {calcRow?.sectionCode || selectedInvoice.statutoryResult.sectionCode}
                          </div>
                          {(calcRow?.section1961 || calcRow?.section2025) && (
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              1961: {calcRow.section1961 || '—'} · 2025: {calcRow.section2025 || '—'}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right">₹{li.taxableValue.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-2.5 text-right font-bold">{calcRow?.ratePct ?? selectedInvoice.statutoryResult.totalEffectiveRatePct}%</td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#0f2145] dark:text-[#f5d061]">
                          ₹{(calcRow?.tdsAmount ?? 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
            </div>

            {showSourceSplit && (
              <div className="xl:col-span-5 xl:sticky xl:top-3">
                <InvoiceDocumentCanvasViewer
                  blob={activeSourceBlob}
                  fileName={selectedInvoice.originalFileName}
                  mimeType={selectedInvoice.mimeType}
                  fallbackText={
                    selectedInvoice.effectiveExtraction.extractedRawSnippet ||
                    selectedInvoice.effectiveExtraction.narration
                  }
                  loading={activeSourceLoading}
                  hasVaultFile={Boolean(selectedInvoice.vaultFileId)}
                  onRequestVaultFetch={() => {
                    if (!selectedInvoice.vaultFileId) return;
                    setActiveSourceLoading(true);
                    void getCachedOrVaultBlob(selectedInvoice)
                      .then((b) => setActiveSourceBlob(b))
                      .finally(() => setActiveSourceLoading(false));
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: TRANSACTION CLASSIFICATION & REJECTED ALTERNATIVES */}
      {/* ========================================================= */}
      {activeTab === 'classification' && selectedInvoice && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <Scale className="w-4 h-4" /> Statutory Act Transition &amp; Classification Reasoning
            </h3>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div><strong>Governing Law:</strong> {selectedInvoice.statutoryResult.governingActLabel}</div>
              <div><strong>Event Date Basis:</strong> {selectedInvoice.statutoryResult.eventDateBasis} ({selectedInvoice.statutoryResult.eventDateUsed || 'Provisional'})</div>
              <div><strong>Applied Section:</strong> <span className="font-mono font-bold">{selectedInvoice.statutoryResult.sectionCode}</span> (1961: {selectedInvoice.statutoryResult.sectionEquivalent1961} ↔ 2025: {selectedInvoice.statutoryResult.sectionEquivalent2025})</div>
              <div><strong>2025 Table Ref:</strong> {selectedInvoice.statutoryResult.tableReference2025}</div>
              <div><strong>Legal Source:</strong> {selectedInvoice.statutoryResult.legalCitation}</div>
            </div>
            <div>
              <div className="font-bold text-slate-700 dark:text-slate-300 mb-1">Commercial Substance Reasoning</div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                {selectedInvoice.statutoryResult.explanationSummary}
              </p>
            </div>
            {(selectedInvoice.effectiveExtraction.missingInformation?.length > 0 ||
              selectedInvoice.effectiveExtraction.conflictingIndicators?.length > 0 ||
              selectedInvoice.effectiveExtraction.ambiguityFlag) && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 space-y-1">
                <div className="font-bold">Missing Information / Ambiguity Flags</div>
                {selectedInvoice.effectiveExtraction.ambiguityReason && (
                  <div>{selectedInvoice.effectiveExtraction.ambiguityReason}</div>
                )}
                {selectedInvoice.effectiveExtraction.missingInformation.map((m, i) => (
                  <div key={i}>• Missing: {m}</div>
                ))}
                {selectedInvoice.effectiveExtraction.conflictingIndicators.map((c, i) => (
                  <div key={i}>• Conflict: {c}</div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              Evaluated Candidates &amp; Rejected Alternatives
            </h3>
            {selectedInvoice.effectiveExtraction.candidateCategories?.length > 0 && (
              <div className="space-y-2">
                <div className="font-bold text-slate-600 dark:text-slate-400">Candidate Categories Considered</div>
                {selectedInvoice.effectiveExtraction.candidateCategories.map((c, i) => (
                  <div key={i} className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800">
                    <div className="flex justify-between font-bold">
                      <span>{c.label}</span>
                      <span>{c.confidence}%</span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-400 mt-0.5">{c.reasoning}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2">
              <div className="font-bold text-slate-600 dark:text-slate-400">Why Alternative Sections Were Rejected</div>
              {selectedInvoice.effectiveExtraction.rejectedAlternatives?.length > 0 ? (
                selectedInvoice.effectiveExtraction.rejectedAlternatives.map((r, i) => (
                  <div key={i} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                    <div className="font-bold text-slate-800 dark:text-slate-200">{r.sectionLabel}</div>
                    <div className="text-slate-600 dark:text-slate-400 mt-0.5">{r.reasonRejected}</div>
                  </div>
                ))
              ) : (
                <div className="text-slate-500">
                  Single clear statutory mapping established under {selectedInvoice.statutoryResult.sectionCode}.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 4: 12-STEP TDS CALCULATION BREAKDOWN                  */}
      {/* ========================================================= */}
      {activeTab === 'calculation' && selectedInvoice && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <Calculator className="w-4 h-4" /> Step-by-Step Statutory TDS Computation Ledger
            </h3>
            <div className="font-mono font-bold text-slate-600 dark:text-slate-300">
              Deposit Due: {selectedInvoice.statutoryResult.depositDueDate || 'N/A'} · Return Due: {selectedInvoice.statutoryResult.returnDueDate || 'N/A'} ({selectedInvoice.statutoryResult.returnForm})
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2 px-3 text-left">Step</th>
                  <th className="py-2 px-3 text-left">Computation Parameter</th>
                  <th className="py-2 px-3 text-left">Statutory Rule / Formula Applied</th>
                  <th className="py-2 px-3 text-right">Computed Output</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {selectedInvoice.statutoryResult.calculationSteps.map((s) => (
                  <tr key={s.stepNo}>
                    <td className="py-2 px-3 font-mono font-bold text-slate-500">{s.stepNo}</td>
                    <td className="py-2 px-3 font-bold text-slate-900 dark:text-slate-100">{s.label}</td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{s.formulaOrRule}</td>
                    <td className="py-2 px-3 text-right font-mono font-black text-[#0f2145] dark:text-[#f5d061]">{s.valueDisplay}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 5: 8-PART CA WORKING PAPER                            */}
      {/* ========================================================= */}
      {activeTab === 'working_paper' && selectedInvoice && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs print:border-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0f2145] pb-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {state.firm.name || 'TAXMASTER PRO PRACTICE HUB'} · Statutory Audit Working Paper
              </div>
              <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061]">
                {selectedInvoice.workingPaper.workingPaperRef} — TDS Compliance Assessment
              </h3>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print HTML
              </button>
              <button
                type="button"
                onClick={() => exportSingleWorkingPaperPdf(selectedInvoice, state.firm.name)}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#f5d061]" /> Export PDF Working Paper
              </button>
              <button
                type="button"
                onClick={() => exportTdsInvoiceJson([selectedInvoice], `${selectedInvoice.workingPaper.workingPaperRef}.json`)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                JSON
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { title: 'Part A: Client & Invoice Identity', data: selectedInvoice.workingPaper.partA_ClientAndInvoiceIdentity },
              { title: 'Part B: Payee Profile & Certificates', data: selectedInvoice.workingPaper.partB_PayeeProfileAndComplianceStatus },
              { title: 'Part C: Extracted Invoice Value Breakup', data: selectedInvoice.workingPaper.partC_ExtractedInvoiceBreakup },
              { title: 'Part E: Threshold & Annual Aggregate Check', data: selectedInvoice.workingPaper.partE_ThresholdAndPriorAggregateCheck },
              { title: 'Part G: Compliance Schedule & Register Impact', data: selectedInvoice.workingPaper.partG_ComplianceScheduleAndRegisterImpact },
            ].map((part) => (
              <div key={part.title} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-black text-[#0f2145] dark:text-[#f5d061] border-b border-slate-100 dark:border-slate-800 pb-1">
                  {part.title}
                </div>
                {Object.entries(part.data).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <span className="text-slate-500 font-semibold">{k}:</span>
                    <span className="font-mono font-bold text-right text-slate-900 dark:text-slate-100">
                      {typeof v === 'number' ? `₹${v.toLocaleString('en-IN')}` : String(v)}
                    </span>
                  </div>
                ))}
              </div>
            ))}

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-black text-[#0f2145] dark:text-[#f5d061] border-b border-slate-100 dark:border-slate-800 pb-1">
                Part D: Classification Reasoning
              </div>
              <div><strong>Selected Nature:</strong> {selectedInvoice.workingPaper.partD_TransactionClassificationReasoning.selectedNature}</div>
              <div><strong>Act &amp; Section:</strong> {selectedInvoice.workingPaper.partD_TransactionClassificationReasoning.selectedActAndSection}</div>
              <div className="text-slate-600 dark:text-slate-400">{selectedInvoice.workingPaper.partD_TransactionClassificationReasoning.aiReasoning}</div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <div className="font-black text-[#0f2145] dark:text-[#f5d061] mb-1">
              Part H: Reviewer Sign-Off &amp; Professional Safeguard
            </div>
            <div>
              <strong>Status:</strong> {selectedInvoice.workingPaper.partH_ReviewerSignOffAuditNotes.status} · <strong>AI Confidence:</strong> {selectedInvoice.workingPaper.partH_ReviewerSignOffAuditNotes.aiConfidenceScore}% · <strong>Reviewer:</strong> {selectedInvoice.workingPaper.partH_ReviewerSignOffAuditNotes.reviewerName || 'Pending CA Sign-off'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {selectedInvoice.workingPaper.partH_ReviewerSignOffAuditNotes.disclaimer}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 6: REVIEW QUEUE & MAKER-CHECKER APPROVAL              */}
      {/* ========================================================= */}
      {activeTab === 'review_queue' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4" /> Maker-Checker Review &amp; Professional Approval Queue
            </h3>
            <input
              type="text"
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Optional sign-off note applied on Approve / Reject..."
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 w-80"
            />
          </div>

          <div className="space-y-2.5">
            {clientFilteredInvoices.map((inv) => (
              <div key={inv.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-[#0f2145] dark:text-[#f5d061]">{inv.docId}</span>
                    <span className="font-bold">{inv.originalFileName}</span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${OUTCOME_BADGE[inv.applicabilityOutcome] || ''}`}>
                      {inv.applicabilityOutcome}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STATUS_BADGE[inv.status] || ''}`}>
                      {inv.status}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 mt-1">
                    {inv.effectiveExtraction.payeeName || 'Vendor Pending'} ({inv.effectiveExtraction.payeePan || 'NO PAN'}) · {inv.statutoryResult.governingActLabel} · <strong>{inv.statutoryResult.sectionCode}</strong> · Base ₹{inv.statutoryResult.netTaxableBaseForTds.toLocaleString('en-IN')} · <strong>TDS ₹{inv.statutoryResult.totalTdsDeductible.toLocaleString('en-IN')}</strong>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInvoiceId(inv.id);
                      setActiveTab('analysis');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
                  >
                    Inspect / Edit
                  </button>
                  {inv.status !== 'Verified / Approved' && inv.status !== 'Exported to Return' && (
                    <button
                      type="button"
                      onClick={() => handleReviewDecision(inv, 'Verified / Approved')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                  )}
                  {inv.status !== 'Rejected' && inv.status !== 'Exported to Return' && (
                    <button
                      type="button"
                      onClick={() => handleReviewDecision(inv, 'Rejected')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 7: DEDUCTEE REGISTER & EXPORT TO TDS RETURN           */}
      {/* ========================================================= */}
      {activeTab === 'deductees' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                <Users className="w-4 h-4" /> Deductee-Wise TDS Register &amp; Return Export Gate
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Only invoices explicitly marked <strong>Verified / Approved</strong> can post into TDS Quarterly Returns (24Q / 26Q / 27Q). Unverified AI drafts are blocked.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleExportVerifiedToTdsReturn(clientFilteredInvoices)}
              className="px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#173267] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4 text-[#f5d061]" />
              <span>Export Verified Invoices to TDS Return</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2 px-2.5 text-left">Client</th>
                  <th className="py-2 px-2.5 text-left">Vendor / Deductee</th>
                  <th className="py-2 px-2.5 text-left">PAN</th>
                  <th className="py-2 px-2.5 text-left">Section &amp; Form</th>
                  <th className="py-2 px-2.5 text-right">Invoices</th>
                  <th className="py-2 px-2.5 text-right">Taxable Base (₹)</th>
                  <th className="py-2 px-2.5 text-right">GST Excluded (₹)</th>
                  <th className="py-2 px-2.5 text-right">Total TDS (₹)</th>
                  <th className="py-2 px-2.5 text-right">Verified</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {deducteeSummaryRows.map((row) => (
                  <tr key={row.key}>
                    <td className="py-2 px-2.5 font-mono font-bold">{row.clientCode}</td>
                    <td className="py-2 px-2.5 font-semibold">{row.payeeName}</td>
                    <td className="py-2 px-2.5 font-mono">{row.payeePan}</td>
                    <td className="py-2 px-2.5 font-mono">{row.section} ({row.form})</td>
                    <td className="py-2 px-2.5 text-right font-mono">{row.invoiceCount}</td>
                    <td className="py-2 px-2.5 text-right font-mono">₹{Math.round(row.taxableTotal).toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2.5 text-right font-mono">₹{Math.round(row.gstExcluded).toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2.5 text-right font-mono font-black text-[#0f2145] dark:text-[#f5d061]">₹{Math.round(row.tdsTotal).toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2.5 text-right font-mono">{row.verifiedCount} / {row.invoiceCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 8: REPORTS & EXPORTS CENTRE                           */}
      {/* ========================================================= */}
      {activeTab === 'reports' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
          <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4" /> Reports &amp; Multi-Format Statutory Exports
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => exportTdsInvoiceRegisterExcel(clientFilteredInvoices, selectedClientCode || 'All')}
              className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/20 text-left hover:shadow-sm cursor-pointer"
            >
              <div className="font-black text-emerald-900 dark:text-emerald-300">5-Sheet CA Excel Workbook (.xlsx)</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                Invoice Register + Deductee Summary + Section Summary + Non-Applicable + Audit Trail
              </div>
            </button>
            <button
              type="button"
              onClick={() => exportSummaryRegisterPdf(clientFilteredInvoices, state.firm.name)}
              className="p-3.5 rounded-xl border border-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/20 text-left hover:shadow-sm cursor-pointer"
            >
              <div className="font-black text-indigo-900 dark:text-indigo-300">Landscape Register PDF</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                Client-ready formatted TDS deduction register across all processed bills
              </div>
            </button>
            <button
              type="button"
              onClick={() => exportTdsInvoiceCsv(clientFilteredInvoices)}
              className="p-3.5 rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/20 text-left hover:shadow-sm cursor-pointer"
            >
              <div className="font-black text-amber-900 dark:text-amber-300">CSV Data Extract</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                Clean flat tabular CSV for Tally / Zoho / ERP reconciliation
              </div>
            </button>
            <button
              type="button"
              onClick={() => exportTdsInvoiceJson(clientFilteredInvoices)}
              className="p-3.5 rounded-xl border border-slate-300 bg-slate-50 dark:bg-slate-800/50 text-left hover:shadow-sm cursor-pointer"
            >
              <div className="font-black text-slate-900 dark:text-slate-200">Structured JSON Archive</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                Full extracted line items, rules, working papers &amp; audit trail
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 9: STATUTORY RATE MASTER & UPDATES WORKFLOW           */}
      {/* ========================================================= */}
      {activeTab === 'statutory_rules' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                  <BookOpen className="w-4 h-4" /> Version-Controlled Statutory Rate &amp; Threshold Master
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  All rates, thresholds &amp; effective dates are read dynamically from this versioned statutory store—never hardcoded inside UI forms.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'ACT_2025', 'ACT_1961'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setStatActFilter(a)}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      statActFilter === a
                        ? 'bg-[#0f2145] text-[#f5d061]'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {a === 'ALL' ? 'Both Acts' : a === 'ACT_2025' ? 'IT Act 2025 (≥ Apr 2026)' : 'IT Act 1961 (≤ Mar 2026)'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowUpdateModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#d4af37] text-slate-950 font-bold cursor-pointer"
                >
                  + Log Statutory Update
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2 px-2 text-left">Act &amp; Ver</th>
                    <th className="py-2 px-2 text-left">Section / 2025 Table Ref</th>
                    <th className="py-2 px-2 text-left">Nature</th>
                    <th className="py-2 px-2 text-right">Ind/HUF</th>
                    <th className="py-2 px-2 text-right">Others</th>
                    <th className="py-2 px-2 text-right">No-PAN</th>
                    <th className="py-2 px-2 text-right">Single Limit</th>
                    <th className="py-2 px-2 text-right">Annual Limit</th>
                    <th className="py-2 px-2 text-left">Effective From</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {statutoryMaster
                    .filter((r) => statActFilter === 'ALL' || r.act === statActFilter)
                    .map((r) => (
                      <tr key={r.id}>
                        <td className="py-1.5 px-2 font-mono font-bold">
                          {r.act === 'ACT_2025' ? '2025' : '1961'} <span className="text-slate-400">v{r.version}</span>
                        </td>
                        <td className="py-1.5 px-2 font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">{r.sectionCode}</td>
                        <td className="py-1.5 px-2">{r.natureLabel}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{r.rateIndHufPct}%</td>
                        <td className="py-1.5 px-2 text-right font-mono">{r.rateOthersPct}%</td>
                        <td className="py-1.5 px-2 text-right font-mono text-rose-700 dark:text-rose-400">{r.rateNoPanPct}%</td>
                        <td className="py-1.5 px-2 text-right font-mono">₹{r.singleThreshold.toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-2 text-right font-mono">₹{r.annualThreshold.toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-2 font-mono">{r.effectiveFrom}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {statutoryUpdates.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="font-black text-slate-900 dark:text-slate-100">Statutory Updates &amp; Admin Approval Log</h4>
              {statutoryUpdates.map((u) => (
                <div key={u.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">
                      {u.notificationOrCircularNo} · {u.sectionOrTableItem} ({u.act})
                    </div>
                    <div className="text-slate-600 dark:text-slate-400">
                      Effective {u.effectiveDate} · {u.previousRateOrThreshold} → {u.newRateOrThreshold} · {u.impactSummary}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold">{u.approvalStatus}</span>
                    {u.approvalStatus === 'Pending Approval' && isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleApproveStatutoryUpdate(u, true)}
                          className="px-2.5 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleApproveStatutoryUpdate(u, false)}
                          className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 10: AUDIT TRAIL & VERSION SNAPSHOTS                   */}
      {/* ========================================================= */}
      {activeTab === 'audit' && selectedInvoice && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <History className="w-4 h-4" /> Immutable Audit Trail ({selectedInvoice.docId})
            </h3>
            {selectedInvoice.auditEvents.map((ev) => (
              <div key={ev.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <div className="flex justify-between font-bold">
                  <span>{ev.action}</span>
                  <span className="font-mono text-[10.5px] text-slate-500">{new Date(ev.timestamp).toLocaleString()}</span>
                </div>
                <div className="text-slate-700 dark:text-slate-300 mt-0.5">{ev.summary}</div>
                <div className="text-[10.5px] text-slate-400 mt-0.5">By {ev.actorName} ({ev.actorRole})</div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4" /> Extraction &amp; Recalculation Version History
            </h3>
            {selectedInvoice.versions.map((v) => (
              <div key={v.versionNo} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <div className="flex justify-between font-bold">
                  <span>Version #{v.versionNo}</span>
                  <span className="font-mono text-[10.5px] text-slate-500">{new Date(v.createdAt).toLocaleString()}</span>
                </div>
                <div className="text-slate-600 dark:text-slate-400 mt-0.5">{v.reason}</div>
                <div className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061] mt-1">
                  {v.statutorySnapshot.sectionCode} · Base ₹{v.statutorySnapshot.netTaxableBaseForTds.toLocaleString('en-IN')} · TDS ₹{v.statutorySnapshot.totalTdsDeductible.toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Statutory Update Proposal Modal */}
      {showUpdateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto border-t-4 border-t-[#d4af37] p-4 shadow-xl text-xs space-y-3">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">Log CBDT / Finance Act Statutory Update</strong>
              <button type="button" onClick={() => setShowUpdateModal(false)} className="cursor-pointer font-bold">✕</button>
            </div>
            <form onSubmit={handleProposeStatutoryUpdate} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-bold">Circular / Notification No. *</span>
                  <input required value={newStatUpdate.notificationOrCircularNo} onChange={(e) => setNewStatUpdate({ ...newStatUpdate, notificationOrCircularNo: e.target.value })} className="w-full mt-1 p-1.5 border rounded dark:bg-slate-800" />
                </label>
                <label className="block">
                  <span className="font-bold">Effective Date *</span>
                  <input type="date" required value={newStatUpdate.effectiveDate} onChange={(e) => setNewStatUpdate({ ...newStatUpdate, effectiveDate: e.target.value })} className="w-full mt-1 p-1.5 border rounded dark:bg-slate-800" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-bold">Governing Act *</span>
                  <select value={newStatUpdate.act} onChange={(e) => setNewStatUpdate({ ...newStatUpdate, act: e.target.value as any })} className="w-full mt-1 p-1.5 border rounded dark:bg-slate-800">
                    <option value="ACT_2025">Income-tax Act, 2025</option>
                    <option value="ACT_1961">Income-tax Act, 1961</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-bold">Section / Table Item *</span>
                  <input required value={newStatUpdate.sectionOrTableItem} onChange={(e) => setNewStatUpdate({ ...newStatUpdate, sectionOrTableItem: e.target.value })} placeholder="e.g., 393(1) Sl. 6(i)" className="w-full mt-1 p-1.5 border rounded dark:bg-slate-800" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-bold">Previous Rate / Threshold</span>
                  <input value={newStatUpdate.previousRateOrThreshold} onChange={(e) => setNewStatUpdate({ ...newStatUpdate, previousRateOrThreshold: e.target.value })} className="w-full mt-1 p-1.5 border rounded dark:bg-slate-800" />
                </label>
                <label className="block">
                  <span className="font-bold">New Rate / Threshold</span>
                  <input value={newStatUpdate.newRateOrThreshold} onChange={(e) => setNewStatUpdate({ ...newStatUpdate, newRateOrThreshold: e.target.value })} className="w-full mt-1 p-1.5 border rounded dark:bg-slate-800" />
                </label>
              </div>
              <label className="block">
                <span className="font-bold">Impact Summary</span>
                <textarea rows={2} value={newStatUpdate.impactSummary} onChange={(e) => setNewStatUpdate({ ...newStatUpdate, impactSummary: e.target.value })} className="w-full mt-1 p-1.5 border rounded dark:bg-slate-800" />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowUpdateModal(false)} className="px-3 py-1.5 border rounded cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#0f2145] text-white font-bold rounded cursor-pointer">Submit for Admin Approval</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Vault / Canvas Document Preview Modal */}
      {previewModalData && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="px-4 py-2.5 bg-[#0f2145] text-white flex justify-between items-center text-xs">
              <strong className="truncate">{previewModalData.title}</strong>
              <button
                type="button"
                onClick={() => setPreviewModalData(null)}
                className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer font-semibold"
              >
                Close
              </button>
            </div>
            <div className="p-3 bg-slate-100 dark:bg-slate-950 overflow-auto">
              <InvoiceDocumentCanvasViewer
                blob={previewModalData.blob}
                fileName={previewModalData.fileName}
                mimeType={previewModalData.mimeType}
                fallbackText={previewModalData.fallbackText}
                maxHeightClass="h-[74vh]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
