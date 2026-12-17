import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { formatBytesCompact, UploadQueueRow } from '../../utils/suiteUploadKit';
import { DocumentScannerCaptureModal } from '../documents/DocumentScannerCaptureModal';

export interface SmartSuiteDropzoneProps {
  title: string;
  description: string;
  accept: string;
  multiple?: boolean;
  busy?: boolean;
  buttonLabel?: string;
  scopeContext?: string;
  supportedLabel?: string;
  onFilesSelected: (files: File[]) => void | Promise<void>;
  queueRows?: UploadQueueRow[];
  onClearQueue?: () => void;
  onRetryRow?: (row: UploadQueueRow) => void;
  secondaryActions?: React.ReactNode;
  compact?: boolean;
  allowFolder?: boolean;
  allowScanner?: boolean;
}

const STAGE_STYLE: Record<UploadQueueRow['stage'], string> = {
  queued: 'text-slate-600 dark:text-slate-400',
  reading: 'text-sky-700 dark:text-sky-300',
  vaulting: 'text-indigo-700 dark:text-indigo-300',
  parsing: 'text-amber-700 dark:text-amber-300',
  done: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
  error: 'text-rose-700 dark:text-rose-400',
};

export const SmartSuiteDropzone: React.FC<SmartSuiteDropzoneProps> = ({
  title,
  description,
  accept,
  multiple = true,
  busy = false,
  buttonLabel = 'Select Files / ZIP',
  scopeContext,
  supportedLabel,
  onFilesSelected,
  queueRows = [],
  onClearQueue,
  onRetryRow,
  secondaryActions,
  compact = false,
  allowFolder = true,
  allowScanner = true,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const handlePick = (list: FileList | null) => {
    if (!list || list.length === 0 || busy) return;
    const files = Array.from(list);
    void onFilesSelected(files);
  };

  const completedCount = queueRows.filter((r) => r.stage === 'done').length;
  const warningCount = queueRows.filter((r) => r.stage === 'warning').length;
  const errorCount = queueRows.filter((r) => r.stage === 'error').length;
  const activeCount = queueRows.filter(
    (r) => r.stage === 'queued' || r.stage === 'reading' || r.stage === 'vaulting' || r.stage === 'parsing'
  ).length;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!busy) setIsDragging(true);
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
          if (!busy && e.dataTransfer?.files?.length) {
            void onFilesSelected(Array.from(e.dataTransfer.files));
          }
        }}
        className={`transition-colors ${compact ? 'p-4' : 'p-5 sm:p-6'} ${
          isDragging
            ? 'bg-amber-50/70 dark:bg-amber-950/25 ring-2 ring-inset ring-[#d4af37]'
            : 'bg-slate-50/50 dark:bg-slate-950/30'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple={multiple}
          accept={accept}
          className="hidden"
          onChange={(e) => {
            handlePick(e.target.files);
            e.target.value = '';
          }}
        />
        {allowFolder && (
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is supported by Chromium/Firefox/Safari browsers
            webkitdirectory=""
            directory=""
            className="hidden"
            onChange={(e) => {
              handlePick(e.target.files);
              e.target.value = '';
            }}
          />
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#0f2145] text-[#f5d061] flex items-center justify-center shrink-0">
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {title}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                {description}
              </p>
              {(scopeContext || supportedLabel) && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-500 dark:text-slate-400 pt-0.5 font-medium">
                  {scopeContext && (
                    <span className="text-slate-700 dark:text-slate-300 font-semibold">{scopeContext}</span>
                  )}
                  {scopeContext && supportedLabel && <span aria-hidden="true">·</span>}
                  {supportedLabel && <span>{supportedLabel}</span>}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {secondaryActions}
            {allowScanner && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setScannerOpen(true)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                <span>Scan / Camera</span>
              </button>
            )}
            {allowFolder && multiple && (
              <button
                type="button"
                disabled={busy}
                onClick={() => folderInputRef.current?.click()}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                <span>Upload Folder</span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#17336b] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 text-[#f5d061] animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[#f5d061]" />
              )}
              <span>{busy ? 'Processing Batch...' : buttonLabel}</span>
            </button>
          </div>
        </div>
      </div>

      {queueRows.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-[11.5px]">
              <span className="font-sans font-semibold text-slate-800 dark:text-slate-200">
                Upload Batch ({queueRows.length} file{queueRows.length === 1 ? '' : 's'})
              </span>
              {activeCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">{activeCount} in progress</span>
                </>
              )}
              {completedCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{completedCount} completed</span>
                </>
              )}
              {warningCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">{warningCount} review</span>
                </>
              )}
              {errorCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-rose-700 dark:text-rose-400 font-semibold">{errorCount} failed</span>
                </>
              )}
            </div>

            {onClearQueue && !busy && (
              <button
                type="button"
                onClick={onClearQueue}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear Log</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
            {queueRows.map((row) => (
              <div
                key={row.id}
                className="px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {row.stage === 'done' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : row.stage === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : row.stage === 'error' ? (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : row.stage === 'queued' ? (
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061] animate-spin shrink-0" />
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-medium">
                      <span className="truncate">{row.fileName}</span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        {formatBytesCompact(row.sizeBytes)}
                      </span>
                      {row.archivedFromZip && (
                        <span className="text-[11px] text-slate-500 truncate">
                          from {row.archivedFromZip}
                        </span>
                      )}
                    </div>
                    {row.detail && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {row.detail}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-[11px] shrink-0">
                  {row.vaultStatus === 'stored' && (
                    <span className="text-slate-500 dark:text-slate-400 font-mono">Vault Saved</span>
                  )}
                  {row.vaultStatus === 'skipped' && row.stage !== 'error' && (
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Local Session</span>
                  )}
                  {row.vaultStatus === 'failed' && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">Vault Unavailable</span>
                  )}
                  <span className={`font-semibold whitespace-nowrap ${STAGE_STYLE[row.stage]}`}>
                    {row.stageLabel}
                  </span>
                  {onRetryRow && (row.stage === 'error' || row.stage === 'warning') && !busy && (
                    <button
                      type="button"
                      onClick={() => onRetryRow(row)}
                      className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <DocumentScannerCaptureModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSubmitScannedFiles={(scanned) => onFilesSelected(scanned)}
      />
    </div>
  );
};
