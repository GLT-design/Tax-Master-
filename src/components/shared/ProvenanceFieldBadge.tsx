import React from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileSearch,
  History,
  Info,
  MinusCircle,
  ShieldAlert,
  X,
} from 'lucide-react';
import { FieldProvenanceDetail, ProvenanceColorCode } from '../../types';

export const PROVENANCE_STYLES: Record<
  ProvenanceColorCode,
  {
    shortLabel: string;
    fullLabel: string;
    swatchClass: string;
    badgeClass: string;
  }
> = {
  BLUE: {
    shortLabel: 'Imported Document',
    fullLabel: 'Imported Document (Extracted from File / OCR)',
    swatchClass: 'bg-blue-600 border-blue-700',
    badgeClass:
      'bg-blue-50 text-blue-900 border-blue-300 dark:bg-blue-950/50 dark:text-blue-200 dark:border-blue-800',
  },
  YELLOW: {
    shortLabel: 'Manual Entry',
    fullLabel: 'Manual User Entry / Practitioner Override',
    swatchClass: 'bg-amber-400 border-amber-600',
    badgeClass:
      'bg-amber-50 text-amber-950 border-amber-400 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700',
  },
  GREEN: {
    shortLabel: 'Calculated',
    fullLabel: 'Calculated / System Formula',
    swatchClass: 'bg-emerald-600 border-emerald-700',
    badgeClass:
      'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
  },
  ORANGE: {
    shortLabel: 'Needs Review',
    fullLabel: 'Needs Review / OCR or Confidence Alert',
    swatchClass: 'bg-orange-500 border-orange-700',
    badgeClass:
      'bg-orange-50 text-orange-900 border-orange-300 dark:bg-orange-950/50 dark:text-orange-200 dark:border-orange-800',
  },
  RED: {
    shortLabel: 'Error / Mismatch',
    fullLabel: 'Validation Error / Mismatch Blocked',
    swatchClass: 'bg-rose-600 border-rose-700',
    badgeClass:
      'bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800',
  },
  GREY: {
    shortLabel: 'N/A',
    fullLabel: 'Not Available / Missing in Document',
    swatchClass: 'bg-slate-400 border-slate-500',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export const FieldProvenanceLegendBar: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <div
    className={`flex flex-wrap items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 ${className}`}
    role="note"
    aria-label="Source Provenance Color Key"
  >
    <span className="font-bold uppercase tracking-wider text-[10px] text-slate-500 dark:text-slate-400 mr-1">
      Source Provenance:
    </span>
    {(['BLUE', 'YELLOW', 'GREEN', 'ORANGE', 'RED', 'GREY'] as ProvenanceColorCode[]).map(
      (code) => {
        const spec = PROVENANCE_STYLES[code];
        return (
          <span
            key={code}
            title={spec.fullLabel}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-semibold ${spec.badgeClass}`}
          >
            <span className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${spec.swatchClass}`} />
            <span>{spec.shortLabel}</span>
          </span>
        );
      }
    )}
  </div>
);

interface ProvenanceFieldBadgeProps {
  provenance?: FieldProvenanceDetail | null;
  fallbackCode?: ProvenanceColorCode;
  compact?: boolean;
  onInspect?: (provenance: FieldProvenanceDetail) => void;
}

export const ProvenanceFieldBadge: React.FC<ProvenanceFieldBadgeProps> = ({
  provenance,
  fallbackCode = 'GREY',
  compact = false,
  onInspect,
}) => {
  const code = provenance?.colorCode || fallbackCode;
  const spec = PROVENANCE_STYLES[code];

  const Icon =
    code === 'BLUE'
      ? FileSearch
      : code === 'YELLOW'
      ? Edit3
      : code === 'GREEN'
      ? Calculator
      : code === 'ORANGE'
      ? AlertTriangle
      : code === 'RED'
      ? ShieldAlert
      : MinusCircle;

  if (!provenance || !onInspect) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${spec.badgeClass}`}
        title={provenance?.confidenceNote || spec.fullLabel}
      >
        <Icon className="w-3 h-3 shrink-0" />
        <span>{compact ? spec.shortLabel : provenance?.sourceType || spec.shortLabel}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onInspect(provenance)}
      title={`Inspect provenance for ${provenance.fieldLabel}`}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap cursor-pointer hover:brightness-95 transition ${spec.badgeClass}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{compact ? spec.shortLabel : provenance.sourceType}</span>
      {provenance.cellRef && (
        <span className="font-mono opacity-80">· {provenance.cellRef}</span>
      )}
      {!provenance.cellRef && provenance.pageNumber && (
        <span className="font-mono opacity-80">· p.{provenance.pageNumber}</span>
      )}
    </button>
  );
};

interface ProvenanceInspectorModalProps {
  provenance: FieldProvenanceDetail | null;
  onClose: () => void;
  onJumpToSource?: (provenance: FieldProvenanceDetail) => void;
}

export const ProvenanceInspectorModal: React.FC<ProvenanceInspectorModalProps> = ({
  provenance,
  onClose,
  onJumpToSource,
}) => {
  if (!provenance) return null;
  const spec = PROVENANCE_STYLES[provenance.colorCode];

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/65 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-xl shadow-2xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10.5px] font-bold ${spec.badgeClass}`}
              >
                <span className={`w-2.5 h-2.5 rounded-xs border ${spec.swatchClass}`} />
                <span>{spec.shortLabel}</span>
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {provenance.fieldLabel}
              </h3>
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
              Field Path: {provenance.fieldPath}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Provenance Inspector"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10.5px] uppercase tracking-wider font-bold text-slate-500">
                Current Value
              </div>
              <div className="text-lg font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {provenance.displayValue || 'Not Available'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10.5px] uppercase tracking-wider font-bold text-slate-500">
                Approval &amp; Confidence
              </div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                {provenance.approvalStatus || 'Pending Review'}
                {provenance.confidenceLevel ? ` · ${provenance.confidenceLevel} conf.` : ''}
              </div>
            </div>
          </div>

          {provenance.isHiddenRow && (
            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Source cell originated from a hidden row/column in the uploaded Excel worksheet. Verify visibility &amp; audit trail before finalizing computation.
              </span>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-[11.5px] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
            <dt className="text-slate-500 dark:text-slate-400">Source File</dt>
            <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
              {provenance.originalFileName || 'Workspace Input / Computation'}
            </dd>

            <dt className="text-slate-500 dark:text-slate-400">Worksheet / Page / Cell</dt>
            <dd className="font-mono text-slate-800 dark:text-slate-200">
              {[
                provenance.sheetName ? `Sheet: ${provenance.sheetName}` : '',
                provenance.cellRef ? `Cell: ${provenance.cellRef}` : '',
                provenance.pageNumber ? `Page: ${provenance.pageNumber}` : '',
              ]
                .filter(Boolean)
                .join(' · ') || 'Document Root / Computed'}
            </dd>

            {provenance.formula && (
              <>
                <dt className="text-slate-500 dark:text-slate-400">Excel Formula</dt>
                <dd className="font-mono text-emerald-700 dark:text-emerald-400 break-all">
                  ={provenance.formula.replace(/^=/, '')}
                  {provenance.evaluatedValue ? ` → ${provenance.evaluatedValue}` : ''}
                </dd>
              </>
            )}

            <dt className="text-slate-500 dark:text-slate-400">Destination Module</dt>
            <dd className="font-semibold text-slate-800 dark:text-slate-200">
              {provenance.destinationModule || 'Tax Computation / ITR'}
            </dd>

            <dt className="text-slate-500 dark:text-slate-400">Validation Result</dt>
            <dd className="text-slate-800 dark:text-slate-200">
              {provenance.validationResult || 'Checked'}
            </dd>

            {provenance.extractionDate && (
              <>
                <dt className="text-slate-500 dark:text-slate-400">Captured At</dt>
                <dd className="font-mono text-slate-700 dark:text-slate-300">
                  {new Date(provenance.extractionDate).toLocaleString('en-IN')}
                </dd>
              </>
            )}
          </dl>

          {provenance.originalDescription && (
            <div className="space-y-1">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Info className="w-3.5 h-3.5" />
                <span>Original Description / Audit Note</span>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {provenance.originalDescription}
              </div>
            </div>
          )}

          {provenance.confidenceNote && (
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-300 flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
              <span>{provenance.confidenceNote}</span>
            </div>
          )}

          {provenance.editHistory && provenance.editHistory.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <History className="w-3.5 h-3.5" />
                <span>Manual Edit Audit Trail ({provenance.editHistory.length})</span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {provenance.editHistory.map((eh, idx) => (
                  <div key={idx} className="p-2.5 text-[11px] space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-rose-700 dark:text-rose-400">{eh.previousValue}</span>
                      {' → '}
                      <span className="font-mono text-amber-700 dark:text-amber-300">{eh.newValue}</span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {eh.editedBy} · {new Date(eh.editedAt).toLocaleString('en-IN')} · {eh.reason}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Click &quot;Jump to Source Preview&quot; to inspect the originating page or Excel cell.
          </span>
          <div className="flex items-center gap-2">
            {onJumpToSource && provenance.originalDocId && (
              <button
                type="button"
                onClick={() => {
                  onJumpToSource(provenance);
                  onClose();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>Jump to Source Preview</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
