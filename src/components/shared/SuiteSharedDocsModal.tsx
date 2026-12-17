import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Lock,
  Search,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  CentralDocumentRecord,
  ManagedSuiteId,
  SuiteDocumentShareGrant,
} from '../../types';
import {
  formatFileSize,
  getSharedDocumentsForSuite,
  mapSuiteIdToClientMasterKey,
  recordCentralDocSuiteAction,
} from '../../utils/documentRepositoryEngine';
import {
  buildDocumentReconciliations,
  processMultiFileDocumentBatch,
  syncCleanBatchRecordsToState,
  UploadedRawFileInput,
} from '../../utils/documentIntelligenceEngine';
import { unpackSuiteFiles } from '../../utils/suiteUploadKit';
import { fetchServerVaultBlob } from '../../utils/fileVaultClient';
import { getSuiteRegistryEntry } from '../../config/suiteRegistry';
import { SmartSuiteDropzone } from './SmartSuiteDropzone';

interface SuiteSharedDocsModalProps {
  open: boolean;
  onClose: () => void;
  suiteId: ManagedSuiteId;
  suiteTitle: string;
  state: AppState;
  currentUser?: AppUser | null;
  activeClientCode?: string;
  onChangeClient?: (clientCode: string) => void;
  onOpenDocRepository?: () => void;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  initialMode?: 'shared' | 'upload';
}

export const SuiteSharedDocsModal: React.FC<SuiteSharedDocsModalProps> = ({
  open,
  onClose,
  suiteId,
  suiteTitle,
  state,
  currentUser,
  activeClientCode,
  onChangeClient,
  onOpenDocRepository,
  onMutateState,
  initialMode = 'shared',
}) => {
  const [modalMode, setModalMode] = useState<'shared' | 'upload'>(initialMode);
  const [includeAllClients, setIncludeAllClients] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewItem, setPreviewItem] = useState<{
    doc: CentralDocumentRecord;
    grant: SuiteDocumentShareGrant;
    blobUrl?: string;
    textSnippet?: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState('');
  const [uploadBusy, setUploadBusy] = useState(false);

  React.useEffect(() => {
    if (open) setModalMode(initialMode);
  }, [open, initialMode]);

  const actorName = currentUser?.name || currentUser?.username || 'Suite Operator';

  const sharedEntries = useMemo(
    () =>
      getSharedDocumentsForSuite(state, suiteId, {
        clientCode: activeClientCode,
        currentUser,
        includeAllClients,
      }),
    [state, suiteId, activeClientCode, currentUser, includeAllClients]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sharedEntries;
    return sharedEntries.filter(({ doc }) =>
      [
        doc.fileName,
        doc.title,
        doc.clientName,
        doc.clientCode,
        doc.docType,
        doc.analysisSummary,
        doc.detectedIdentifiers?.pan,
        doc.detectedIdentifiers?.tan,
        doc.detectedIdentifiers?.gstin,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [sharedEntries, searchQuery]);

  if (!open) return null;

  const handleUniversalFilesUpload = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList || []);
    if (arr.length === 0 || !onMutateState) return;
    setUploadBusy(true);
    setStatusNotice('');
    try {
      const unpacked = await unpackSuiteFiles(arr);
      const rawInputs: UploadedRawFileInput[] = unpacked.items.map((item) => ({
        fileName: item.originalFileName,
        mimeType: item.mimeType || 'application/octet-stream',
        sizeBytes: item.sizeBytes,
        buffer: item.bytes.buffer.slice(
          item.bytes.byteOffset,
          item.bytes.byteOffset + item.bytes.byteLength
        ) as ArrayBuffer,
      }));
      if (rawInputs.length === 0) {
        setStatusNotice('No readable files detected in selection or archive.');
        return;
      }
      const batchRes = await processMultiFileDocumentBatch(rawInputs, {
        uploaderName: actorName,
        clients: state.clients || [],
        existingRecords: state.documentIntelligenceRecords || [],
        selectedClientCode: activeClientCode && activeClientCode !== 'GENERAL' ? activeClientCode : undefined,
        defaultFy: state.ui?.fy || '2025-26',
      });
      onMutateState((prev) => {
        const nextDocs = [...batchRes.newRecords, ...(prev.documentIntelligenceRecords || [])];
        const withBatch: AppState = {
          ...prev,
          documentIntelligenceRecords: nextDocs,
          documentBatches: [batchRes.batch, ...(prev.documentBatches || [])],
          documentErrorLogs: [...batchRes.errorEntries, ...(prev.documentErrorLogs || [])],
          documentReconciliations: buildDocumentReconciliations(nextDocs, prev.taxComputations || []),
        };
        const cleanIds = batchRes.newRecords
          .filter((r) => !r.panMismatch && r.extractionStatus !== 'Failed' && r.extractionStatus !== 'Password Required')
          .map((r) => r.docId);
        if (cleanIds.length === 0) return withBatch;
        return syncCleanBatchRecordsToState({
          state: withBatch,
          docIds: cleanIds,
          actorName,
          autoCreateClientFromPan: true,
        }).nextState;
      });
      setStatusNotice(
        `Processed ${batchRes.newRecords.length} document(s) into Master Repository & Client Master (${batchRes.batch.extractedCount} extracted).`
      );
      setModalMode('shared');
    } finally {
      setUploadBusy(false);
    }
  };

  const logSuiteAction = (
    doc: CentralDocumentRecord,
    action: 'Viewed' | 'Downloaded' | 'Suite Imported',
    notes?: string
  ) => {
    onMutateState?.((prev) =>
      recordCentralDocSuiteAction(prev, {
        documentId: doc.id,
        suiteId,
        action,
        actorName,
        notes,
      })
    );
  };

  const handlePreview = async (doc: CentralDocumentRecord, grant: SuiteDocumentShareGrant) => {
    if (!grant.canView) return;
    setStatusNotice('');
    let blobUrl = doc.localPreviewDataUrl;
    let textSnippet: string | undefined;

    if (!blobUrl && doc.serverFileId) {
      const blob = await fetchServerVaultBlob(doc.serverFileId);
      if (blob) {
        if (
          doc.mimeType?.includes('json') ||
          doc.mimeType?.includes('text') ||
          doc.mimeType?.includes('xml') ||
          /\.(json|xml|csv|txt|fvu)$/i.test(doc.fileName)
        ) {
          textSnippet = (await blob.text()).slice(0, 8000);
        } else {
          blobUrl = URL.createObjectURL(blob);
        }
      }
    }
    setPreviewItem({ doc, grant, blobUrl, textSnippet });
    logSuiteAction(doc, 'Viewed');
  };

  const handleDownload = async (doc: CentralDocumentRecord, grant: SuiteDocumentShareGrant) => {
    if (!grant.canDownload) return;
    setStatusNotice('');
    let url: string | null = null;
    let shouldRevoke = false;

    if (doc.localPreviewDataUrl) {
      url = doc.localPreviewDataUrl;
    } else if (doc.serverFileId) {
      const blob = await fetchServerVaultBlob(doc.serverFileId);
      if (blob) {
        url = URL.createObjectURL(blob);
        shouldRevoke = true;
      }
    }

    if (!url) {
      // Fallback: download structured recognized metadata envelope cleanly
      const metaBlob = new Blob(
        [
          JSON.stringify(
            {
              documentId: doc.id,
              clientCode: doc.clientCode,
              clientName: doc.clientName,
              fileName: doc.fileName,
              subfolder: doc.subfolderName,
              fy: doc.fy,
              sha256Hash: doc.sha256Hash,
              detectedIdentifiers: doc.detectedIdentifiers,
              analysisSummary: doc.analysisSummary,
              sharedGrant: grant,
            },
            null,
            2
          ),
        ],
        { type: 'application/json' }
      );
      url = URL.createObjectURL(metaBlob);
      shouldRevoke = true;
    }

    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    a.click();
    if (shouldRevoke) {
      setTimeout(() => URL.revokeObjectURL(url!), 1500);
    }
    logSuiteAction(doc, 'Downloaded');
    setStatusNotice(`Downloaded "${doc.fileName}".`);
  };

  const handleUseInSuite = (doc: CentralDocumentRecord, grant: SuiteDocumentShareGrant) => {
    if (!grant.canImportData) return;
    const suiteKey = mapSuiteIdToClientMasterKey(suiteId);
    onMutateState?.((prev) => {
      let next = recordCentralDocSuiteAction(prev, {
        documentId: doc.id,
        suiteId,
        action: 'Suite Imported',
        actorName,
        notes: `Activated & focused inside ${suiteTitle}`,
      });
      if (suiteKey) {
        next = {
          ...next,
          clients: (next.clients || []).map((c) =>
            c.code === doc.clientCode
              ? {
                  ...c,
                  suitesActive: { ...c.suitesActive, [suiteKey]: true },
                  updatedAt: new Date().toISOString(),
                }
              : c
          ),
        };
      }
      return next;
    });
    if (onChangeClient && doc.clientCode && doc.clientCode !== 'GENERAL') {
      onChangeClient(doc.clientCode);
    }
    setStatusNotice(
      `Linked "${doc.fileName}" (${doc.clientName} · ${doc.clientCode}) into ${suiteTitle}. Active client scope updated.`
    );
  };

  const closePreview = () => {
    if (previewItem?.blobUrl && previewItem.blobUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewItem.blobUrl);
    }
    setPreviewItem(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl text-xs">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0f2145] text-[#f5d061] flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-white truncate">
                Shared Documents &amp; Access — {suiteTitle}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Central Repository &amp; Client Master documents shared explicitly to this Suite ({filteredEntries.length} available)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onMutateState && (
              <button
                type="button"
                onClick={() => setModalMode(modalMode === 'upload' ? 'shared' : 'upload')}
                className={`px-2.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
                  modalMode === 'upload'
                    ? 'bg-[#0f2145] text-white'
                    : 'bg-[#881337] hover:bg-[#6e0f2c] text-white'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{modalMode === 'upload' ? 'Back to Shared List' : 'Upload & Analyse Docs'}</span>
              </button>
            )}
            {onOpenDocRepository && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDocRepository();
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-[#0f2145] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#881337]" />
                <span>Open Central Repo</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shared file, client name, PAN, TAN, GSTIN..."
              className="w-full pl-8 pr-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          {activeClientCode && activeClientCode !== 'GENERAL' && (
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={includeAllClients}
                onChange={(e) => setIncludeAllClients(e.target.checked)}
                className="accent-[#0f2145]"
              />
              <span>Show all accessible clients (uncheck for {activeClientCode} only)</span>
            </label>
          )}
        </div>

        {statusNotice && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {modalMode === 'upload' && (
            <SmartSuiteDropzone
              title={`Universal AI Document Uploader — ${suiteTitle}`}
              description="Supports PDF, Excel, CSV, JSON, XML, Word, HTML, ZIP, Folder Upload & Camera Scan. Analysed data saves into Master Repository & Client Master."
              accept=".json,.pdf,.xlsx,.xlsm,.xls,.csv,.tsv,.xml,.html,.htm,.doc,.docx,.zip,.txt,.png,.jpg,.jpeg,.tif,.tiff,.bmp"
              busy={uploadBusy}
              onFilesSelected={(files) => {
                void handleUniversalFilesUpload(files);
              }}
            />
          )}
          {modalMode === 'shared' && previewItem ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-bold text-sm text-[#0f2145] dark:text-white">
                    {previewItem.doc.fileName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {previewItem.doc.clientName} ({previewItem.doc.clientCode}) · Access:{' '}
                    {previewItem.grant.accessLevel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closePreview}
                  className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                >
                  ← Back to List
                </button>
              </div>

              {previewItem.textSnippet ? (
                <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-96 whitespace-pre-wrap">
                  {previewItem.textSnippet}
                </pre>
              ) : previewItem.blobUrl && previewItem.doc.mimeType?.startsWith('image/') ? (
                <img
                  src={previewItem.blobUrl}
                  alt={previewItem.doc.fileName}
                  className="max-h-96 mx-auto rounded-lg border border-slate-200"
                />
              ) : previewItem.blobUrl ? (
                <iframe
                  title={previewItem.doc.fileName}
                  src={previewItem.blobUrl}
                  className="w-full h-96 rounded-lg border border-slate-200"
                />
              ) : (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Recognized Repository Metadata &amp; Extracted Analysis
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">
                    {previewItem.doc.analysisSummary || previewItem.doc.remarks}
                  </p>
                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                    <div>SHA-256: {previewItem.doc.sha256Hash}</div>
                    <div>Subfolder: {previewItem.doc.subfolderName} · FY {previewItem.doc.fy}</div>
                    {previewItem.doc.detectedIdentifiers?.pan && (
                      <div>PAN: {previewItem.doc.detectedIdentifiers.pan}</div>
                    )}
                    {previewItem.doc.detectedIdentifiers?.gstin && (
                      <div>GSTIN: {previewItem.doc.detectedIdentifiers.gstin}</div>
                    )}
                    {previewItem.doc.detectedIdentifiers?.tan && (
                      <div>TAN: {previewItem.doc.detectedIdentifiers.tan}</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2 text-slate-500">
              <FileText className="w-8 h-8 mx-auto text-slate-400" />
              <div className="font-bold text-slate-700 dark:text-slate-200">
                No documents are currently shared with {suiteTitle}
              </div>
              <p className="text-[11px] max-w-md mx-auto">
                Upload any document anywhere in the practice or open Master Data &amp; Document Repository / Client Master to select documents and share them to this Suite.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredEntries.map(({ doc, grant }) => {
                const originLabel = doc.originSuiteId
                  ? getSuiteRegistryEntry(doc.originSuiteId)?.shortName || doc.originSuiteId
                  : doc.suiteName;
                return (
                  <div
                    key={doc.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[#0f2145] dark:text-white truncate">
                          {doc.fileName}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#0f2145]/10 text-[#0f2145] dark:bg-sky-900/40 dark:text-sky-200 font-mono text-[10.5px] font-bold">
                          {doc.clientName} ({doc.clientCode})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            grant.accessLevel === 'Full Access'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                              : grant.accessLevel === 'Use & Import'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {grant.accessLevel}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        {doc.analysisSummary || doc.remarks}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500 font-mono">
                        <span>Origin: {doc.sourceUploader || originLabel}</span>
                        <span>Folder: {doc.subfolderCode}</span>
                        <span>FY: {doc.fy}</span>
                        <span>v{doc.versionNumber} · {formatFileSize(doc.fileSizeBytes)}</span>
                        {doc.detectedIdentifiers?.pan && <span>PAN: {doc.detectedIdentifiers.pan}</span>}
                        {doc.detectedIdentifiers?.gstin && <span>GSTIN: {doc.detectedIdentifiers.gstin}</span>}
                        {doc.detectedIdentifiers?.tan && <span>TAN: {doc.detectedIdentifiers.tan}</span>}
                        {grant.expiresAt && (
                          <span className="text-amber-700 dark:text-amber-300">
                            Expires: {grant.expiresAt}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Permission-gated actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {grant.canView ? (
                        <button
                          type="button"
                          onClick={() => void handlePreview(doc, grant)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#0f2145] dark:text-sky-300" />
                          <span>View</span>
                        </button>
                      ) : (
                        <span className="px-2 py-1 rounded bg-slate-100 text-slate-400 inline-flex items-center gap-1 text-[10px]">
                          <Lock className="w-3 h-3" /> View Locked
                        </span>
                      )}

                      {grant.canDownload && (
                        <button
                          type="button"
                          onClick={() => void handleDownload(doc, grant)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                          <span>Download</span>
                        </button>
                      )}

                      {grant.canImportData && (
                        <button
                          type="button"
                          onClick={() => handleUseInSuite(doc, grant)}
                          className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#6e0f2c] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowRightCircle className="w-3.5 h-3.5" />
                          <span>Use in {suiteTitle.split(' ')[0]}</span>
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
    </div>
  );
};
