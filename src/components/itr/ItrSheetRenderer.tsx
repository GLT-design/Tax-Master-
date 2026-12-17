import React, { useMemo, useState } from 'react';
import {
  CanonicalBankAccountItem,
  CanonicalHousePropertyItem,
  CanonicalItrReturnRecord,
  CanonicalShareholderRow,
  FieldProvenanceEntry,
  Schedule112ARow,
  ScheduleAdvanceTaxRow,
  ScheduleTcsCreditRow,
  ScheduleTdsCreditRow,
  ScheduleVdaRow,
} from '../../types';
import {
  CanonicalComputedTaxSummary,
  evaluateReturnValidationRules,
} from '../../utils/cbdtValidationRules';
import {
  OFFICIAL_ITR_FORMS_CATALOG,
  SCHEDULE_CSV_TEMPLATES,
  ScheduleCsvTemplateId,
  UTILITY_COUNTRY_CODES,
  UTILITY_NATURE_OF_BUSINESS_CODES,
  UTILITY_STATE_CODES,
} from '../../utils/itrFormCatalog';
import {
  importScheduleCsvChunked,
  updateCanonicalFieldWithProvenance,
} from '../../utils/itrPrefillPipeline';
import { computeSec140BAdditionalTax } from '../../utils/practiceSuites';
import { uid } from '../../utils/tds';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FileSpreadsheet,
  Lock,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

interface ProvenanceFieldProps {
  label: string;
  path: string;
  value: string | number | boolean;
  type?: 'text' | 'number' | 'date' | 'select' | 'checkbox';
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  provenance?: FieldProvenanceEntry;
  readOnly?: boolean;
  onCommit: (path: string, label: string, newValue: string | number | boolean, reason?: string) => string | void;
}

const SOURCE_SHORT_LABEL: Record<string, string> = {
  portal_prefill: 'Portal Prefill',
  ais: 'AIS',
  form_26as: '26AS',
  imported_schedule: 'CSV Import',
  books: 'Books',
  computed: 'Computed',
  manual: 'Manual',
};

function getProvenanceInputTone(source?: string, readOnly?: boolean): string {
  if (readOnly || source === 'computed') {
    return 'bg-teal-50/70 dark:bg-teal-950/25 border-teal-300 dark:border-teal-800 text-teal-950 dark:text-teal-100 font-mono tabular-nums';
  }
  if (source === 'ais' || source === 'form_26as') {
    return 'bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-100';
  }
  if (source === 'portal_prefill') {
    return 'bg-indigo-50/75 dark:bg-indigo-950/25 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-100';
  }
  if (source === 'books' || source === 'imported_schedule') {
    return 'bg-sky-50/75 dark:bg-sky-950/25 border-sky-300 dark:border-sky-700 text-sky-950 dark:text-sky-100';
  }
  return 'bg-[#fefce8] dark:bg-amber-950/20 border-amber-300 dark:border-amber-700 text-blue-950 dark:text-amber-100';
}

export const ProvenanceField: React.FC<ProvenanceFieldProps> = ({
  label,
  path,
  value,
  type = 'text',
  options,
  placeholder,
  provenance,
  readOnly,
  onCommit,
}) => {
  const [draftVal, setDraftVal] = useState<string>(String(value ?? ''));
  const [reasonInput, setReasonInput] = useState('');
  const [needsReasonFor, setNeedsReasonFor] = useState<string | number | boolean | null>(null);
  const [errMsg, setErrMsg] = useState('');

  React.useEffect(() => {
    setDraftVal(String(value ?? ''));
  }, [value, path]);

  const isPrefilled = provenance?.source === 'portal_prefill';
  const inputToneClass = getProvenanceInputTone(provenance?.source, readOnly);

  const submitChange = (nextVal: string | number | boolean, overrideReason?: string) => {
    setErrMsg('');
    const err = onCommit(path, label, nextVal, overrideReason);
    if (err) {
      setErrMsg(err);
      if (isPrefilled && !overrideReason) {
        setNeedsReasonFor(nextVal);
      }
      return;
    }
    setNeedsReasonFor(null);
    setReasonInput('');
  };

  if (type === 'checkbox') {
    return (
      <div className="space-y-1">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={Boolean(value)}
            onChange={(e) => submitChange(e.target.checked, isPrefilled ? 'Reviewer toggle' : undefined)}
            className="rounded border-slate-300 text-[#881337] focus:ring-[#881337]"
          />
          <span>{label}</span>
          {provenance && (
            <span className="text-[10px] font-mono text-slate-500">
              [{SOURCE_SHORT_LABEL[provenance.source] || provenance.source}]
            </span>
          )}
        </label>
        {errMsg && <div className="text-[11px] text-rose-700">{errMsg}</div>}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate">
          {label}
        </label>
        {provenance && (
          <span
            className={`text-[10px] font-mono shrink-0 ${
              isPrefilled
                ? 'text-indigo-700 dark:text-indigo-300 font-semibold'
                : provenance.source === 'ais' || provenance.source === 'form_26as'
                ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                : provenance.source === 'books' || provenance.source === 'imported_schedule'
                ? 'text-sky-700 dark:text-sky-300 font-semibold'
                : 'text-slate-500'
            }`}
            title={
              provenance.originalPrefillValue !== undefined
                ? `Original prefill value: ${provenance.originalPrefillValue}`
                : provenance.fileName
                ? `Source file: ${provenance.fileName}`
                : undefined
            }
          >
            {SOURCE_SHORT_LABEL[provenance.source] || provenance.source}
          </span>
        )}
      </div>

      {type === 'select' && options ? (
        <select
          disabled={readOnly}
          value={String(value ?? '')}
          onChange={(e) => {
            if (isPrefilled && e.target.value !== String(value ?? '')) {
              setNeedsReasonFor(e.target.value);
            } else {
              submitChange(e.target.value);
            }
          }}
          className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#881337] disabled:bg-slate-100 ${inputToneClass}`}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type === 'number' ? 'number' : type === 'date' ? 'date' : 'text'}
          readOnly={readOnly}
          value={draftVal}
          placeholder={placeholder}
          onChange={(e) => setDraftVal(e.target.value)}
          onBlur={() => {
            const parsed: string | number =
              type === 'number' ? Number(draftVal || 0) : draftVal;
            if (String(parsed) === String(value ?? '')) return;
            if (isPrefilled) {
              setNeedsReasonFor(parsed);
            } else {
              submitChange(parsed);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              (e.target as HTMLInputElement).blur();
            }
          }}
          className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#881337] ${inputToneClass} ${
            type === 'number' ? 'font-mono tabular-nums text-right' : ''
          }`}
        />
      )}

      {isPrefilled && provenance?.originalPrefillValue !== undefined && String(provenance.originalPrefillValue) !== String(value ?? '') && (
        <div className="text-[10.5px] text-amber-800 dark:text-amber-300 font-mono">
          Original Prefill: {String(provenance.originalPrefillValue)}
          {provenance.overrideReason ? ` · Reason: ${provenance.overrideReason}` : ''}
        </div>
      )}

      {needsReasonFor !== null && (
        <div className="p-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 space-y-1.5 text-[11px]">
          <div className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1">
            <Lock className="w-3 h-3 shrink-0" />
            <span>Portal Prefill Protected — Reason required to change to "{String(needsReasonFor)}"</span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              placeholder="Enter statutory/reconcile reason (min 3 chars)..."
              className="flex-1 border border-amber-300 rounded px-2 py-1 text-[11px] bg-white dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={() => submitChange(needsReasonFor, reasonInput)}
              className="px-2 py-1 rounded bg-[#881337] text-white font-bold cursor-pointer whitespace-nowrap"
            >
              Confirm Override
            </button>
            <button
              type="button"
              onClick={() => {
                setNeedsReasonFor(null);
                setDraftVal(String(value ?? ''));
                setErrMsg('');
              }}
              className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {errMsg && <div className="text-[11px] text-rose-700 font-medium">{errMsg}</div>}
    </div>
  );
};

interface SheetValidationBannerProps {
  record: CanonicalItrReturnRecord;
  computed: CanonicalComputedTaxSummary;
  sheetName: string;
}

export const SheetValidationBanner: React.FC<SheetValidationBannerProps> = ({
  record,
  computed,
  sheetName,
}) => {
  const { findings } = useMemo(
    () => evaluateReturnValidationRules(record, computed),
    [record, computed]
  );

  const relevant = findings.filter(
    (f) =>
      f.schedule.toLowerCase().includes(sheetName.toLowerCase().slice(0, 5)) ||
      sheetName === 'Home' ||
      sheetName === 'Summary'
  );

  if (relevant.length === 0) return null;

  return (
    <div className="space-y-1.5">
      {relevant.slice(0, 5).map((f) => (
        <div
          key={f.ruleId}
          className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
            f.category === 'A'
              ? 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-200'
              : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-200'
          }`}
        >
          {f.category === 'A' ? (
            <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 flex-1">
            <span className="font-bold">
              [Cat {f.category} · {f.ruleId}]
            </span>{' '}
            <span>{f.message}</span>
            <div className="text-[10.5px] opacity-80 mt-0.5">
              {f.consequence} · Source: {f.sourcePage}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

interface ItrSheetRendererProps {
  record: CanonicalItrReturnRecord;
  activeSheetId: string;
  computed: CanonicalComputedTaxSummary;
  actor: string;
  onUpdateRecord: (next: CanonicalItrReturnRecord, summary?: string) => void;
  onOpenPrefillDrawer: () => void;
  onOpenRulesModal: (tab?: 'rules' | 'gaps' | 'audit') => void;
  onDownloadJson: () => void;
  onDownloadWord: () => void;
  onRegisterUploadedFile?: (payload: {
    fileName: string;
    mimeType?: string;
    bytes: Uint8Array;
    sourceUploader: string;
    hints?: { pan?: string; entityName?: string };
  }) => void;
}

export const ItrSheetRenderer: React.FC<ItrSheetRendererProps> = ({
  record,
  activeSheetId,
  computed,
  actor,
  onUpdateRecord,
  onOpenPrefillDrawer,
  onOpenRulesModal,
  onDownloadJson,
  onDownloadWord,
  onRegisterUploadedFile,
}) => {
  const spec = OFFICIAL_ITR_FORMS_CATALOG[record.formType];
  const sheetDef = spec.sheets.find((s) => s.id === activeSheetId) || spec.sheets[0];
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState<string | null>(null);
  const [inlineImportMsg, setInlineImportMsg] = useState('');

  const commitPath = (
    path: string,
    label: string,
    newValue: string | number | boolean,
    reason?: string
  ): string | void => {
    const res = updateCanonicalFieldWithProvenance({
      record,
      path,
      label,
      newValue,
      actor,
      overrideReason: reason,
    });
    if (res.error) return res.error;
    onUpdateRecord(res.nextRecord, `Updated ${label}`);
  };

  const handleInlineScheduleCsv = async (scheduleId: ScheduleCsvTemplateId, file: File) => {
    setInlineImportMsg('');
    const buffer = await file.arrayBuffer();
    const res = await importScheduleCsvChunked({
      scheduleId,
      fileName: file.name,
      buffer,
      record,
    });
    if (res.headerError) {
      setInlineImportMsg(res.headerError);
      return;
    }
    onUpdateRecord(
      res.nextRecord,
      `Schedule ${scheduleId}: imported ${res.importedCount} row(s), quarantined ${res.quarantinedCount}`
    );
    onRegisterUploadedFile?.({
      fileName: file.name,
      mimeType: file.type || 'text/csv',
      bytes: new Uint8Array(buffer),
      sourceUploader: `${record.formType} Inline Schedule ${scheduleId}`,
      hints: {
        pan: res.nextRecord.personalInfo?.pan || undefined,
        entityName:
          [
            res.nextRecord.personalInfo?.firstName,
            res.nextRecord.personalInfo?.middleName,
            res.nextRecord.personalInfo?.surNameOrOrgName,
          ]
            .filter(Boolean)
            .join(' ') || undefined,
      },
    });
    setInlineImportMsg(`Imported ${res.importedCount} row(s) (${res.quarantinedCount} quarantined).`);
  };

  const handlePasteRows = (kind: 'hp' | '112a' | 'vda' | 'tds' | 'tcs' | 'it') => {
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const next = JSON.parse(JSON.stringify(record)) as CanonicalItrReturnRecord;
    let added = 0;

    lines.forEach((line) => {
      const cols = line.split(/\t|,/).map((c) => c.trim());
      if (kind === '112a' && cols.length >= 4) {
        const shares = Number(cols[2]) || 0;
        const salePrice = Number(cols[3]) || 0;
        const cost = Number(cols[4]) || 0;
        const fmv = Number(cols[5]) || 0;
        const exp = Number(cols[6]) || 0;
        const fullVal = shares * salePrice;
        const effectiveCost = Math.max(cost, Math.min(fmv * shares, fullVal));
        next.capitalGains.schedule112ARows.push({
          id: `112a-${uid()}`,
          isin: (cols[0] || 'INE000A01000').toUpperCase(),
          shareName: cols[1] || 'Listed Equity',
          noOfShares: shares,
          salePricePerShare: salePrice,
          fullValueConsideration: fullVal,
          costOfAcquisitionWithoutIndex: cost,
          fmvAsOn31Jan2018: fmv,
          expenditureWholly: exp,
          totalDeductions: effectiveCost + exp,
          balanceGain: fullVal - effectiveCost - exp,
          source: 'manual',
        });
        added++;
      } else if (kind === 'tds' && cols.length >= 4) {
        next.tdsRows.push({
          id: `tds-${uid()}`,
          tan: (cols[0] || '').toUpperCase(),
          deductorName: cols[1] || 'Deductor',
          section: cols[2] || '194J',
          headOfIncome: 'Other Sources',
          grossReceipt: Number(cols[3]) || 0,
          tdsDeducted: Number(cols[4]) || 0,
          tdsClaimedThisYear: Number(cols[5] ?? cols[4]) || 0,
          unclaimedBroughtForward: 0,
          source: 'manual',
        });
        added++;
      } else if (kind === 'it' && cols.length >= 3) {
        next.advanceAndSelfTaxRows.push({
          id: `it-${uid()}`,
          bsrCode: cols[0] || '',
          dateOfDeposit: cols[1] || '',
          challanSerialNo: cols[2] || '',
          amount: Number(cols[3]) || 0,
          source: 'manual',
        });
        added++;
      } else if (kind === 'hp' && cols.length >= 2) {
        next.houseProperties.push({
          id: `hp-${uid()}`,
          address: cols[0] || '',
          pinCode: cols[1] || '',
          ownershipType: 'Let-Out',
          grossRentReceived: Number(cols[2]) || 0,
          unrealizedRent: 0,
          municipalTaxPaid: Number(cols[3]) || 0,
          interestBorrowed24b: Number(cols[4]) || 0,
          arrearsReceived25A: 0,
        });
        added++;
      }
    });

    if (kind === '112a') {
      next.capitalGains.ltcg112A_computed = next.capitalGains.schedule112ARows.reduce(
        (s, r) => s + r.balanceGain,
        0
      );
    }

    onUpdateRecord(next, `Pasted ${added} row(s) into ${sheetDef.utilityName}`);
    setPasteText('');
    setShowPasteBox(null);
  };

  // Helper to update complex row arrays cleanly
  const mutateRecord = (mutator: (draft: CanonicalItrReturnRecord) => void, msg: string) => {
    const draft = JSON.parse(JSON.stringify(record)) as CanonicalItrReturnRecord;
    mutator(draft);
    draft.lastSavedAt = new Date().toISOString();
    onUpdateRecord(draft, msg);
  };

  const headerCard = (
    <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="text-[11px] font-mono uppercase tracking-wide text-[#881337] dark:text-amber-300 font-semibold">
          {record.formType} · AY {record.ay} · {sheetDef.group}
        </div>
        <h3 className="text-base font-bold text-[#0f2145] dark:text-slate-100 mt-0.5">
          {sheetDef.utilityName}
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">{sheetDef.description}</p>
      </div>
      {sheetDef.csvScheduleId && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Import {sheetDef.csvScheduleId} CSV</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f && sheetDef.csvScheduleId) void handleInlineScheduleCsv(sheetDef.csvScheduleId, f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      )}
      <div className="w-full flex flex-wrap items-center gap-2 text-[10.5px] pt-1">
        <span className="font-semibold text-slate-500">Field Source Legend:</span>
        <span className="px-2 py-0.5 rounded bg-[#fefce8] border border-amber-300 text-blue-950 font-medium">Yellow/Blue = Manual Input</span>
        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-900 font-medium">Emerald = Doc Intel / 26AS / AIS</span>
        <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-300 text-indigo-900 font-medium">Indigo = Portal Prefill</span>
        <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-300 text-sky-900 font-medium">Sky = Books / CSV Import</span>
        <span className="px-2 py-0.5 rounded bg-teal-50 border border-teal-300 text-teal-900 font-medium">Teal = Auto Computed</span>
      </div>
    </div>
  );

  // =========================================================================
  // SHEET SECTION ROUTING (Covering all sheets in OFFICIAL_ITR_FORMS_CATALOG)
  // =========================================================================
  const renderSheetBody = () => {
    // 1. HOME / READINESS OVERVIEW
    if (activeSheetId === 'home') {
      const valRes = evaluateReturnValidationRules(record, computed);
      return (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500">Gross Total Income</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#0f2145] dark:text-slate-100 mt-0.5">
                ₹ {computed.grossTotalIncome.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500">Total Tax Liability</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#881337] dark:text-amber-300 mt-0.5">
                ₹ {computed.totalTaxLiability.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500">Taxes Paid (TDS/TCS/IT)</div>
              <div className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                ₹ {computed.totalTaxesPaid.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500">
                {computed.netPayableOrRefund >= 0 ? 'Net Tax Payable' : 'Refund Due'}
              </div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                ₹ {Math.abs(computed.netPayableOrRefund).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-bold text-slate-900 dark:text-slate-100">
              Return Metadata &amp; Prefill Structure Status
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11.5px] text-slate-600 dark:text-slate-300">
              <div>Utility Version: <strong>{spec.utilityVersion}</strong></div>
              <div>Schema Version: <strong>{spec.schemaVersion}</strong> ({record.prefillStructureStatus})</div>
              <div>CBDT Validation Rules PDF: <strong>{spec.validationPdfPages} pages</strong></div>
              <div>Category A Blocking Errors: <strong className={valRes.blockingErrors.length > 0 ? 'text-rose-700' : 'text-emerald-700'}>{valRes.blockingErrors.length}</strong></div>
              <div>Uploaded Prefill / AIS / 26AS Files: <strong>{record.uploadArchives.length}</strong></div>
              <div>Preserved Root JSON Keys: <strong>{record.preservedRootJson ? 'Active (Lossless Round-Trip)' : 'Created fresh (Upload prefill to preserve portal keys)'}</strong></div>
            </div>
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenPrefillDrawer}
                className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
              >
                Upload Prefill JSON / AIS / 26AS / CSV
              </button>
              <button
                type="button"
                onClick={() => onOpenRulesModal('gaps')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Inspect Gap Register &amp; Official Schema Upload
              </button>
            </div>
          </div>
        </div>
      );
    }

    // 2. GENERAL / PERSONAL INFO / PI / 139(8A) / AUDIT / SUBSIDIARY / NATURE OF BUSINESS
    if (
      activeSheetId === 'part_a_general' ||
      activeSheetId === 'part_a_general_p1' ||
      activeSheetId === 'part_a_general_p2' ||
      activeSheetId === 'general_2' ||
      activeSheetId === 'subsidiary_details' ||
      activeSheetId === 'pi' ||
      activeSheetId === 'income_details' ||
      activeSheetId === 'nature_of_business'
    ) {
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ProvenanceField
              label="First Name"
              path="personalInfo.firstName"
              value={record.personalInfo.firstName}
              provenance={record.fieldProvenance['personalInfo.firstName']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="Middle Name"
              path="personalInfo.middleName"
              value={record.personalInfo.middleName}
              provenance={record.fieldProvenance['personalInfo.middleName']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="Last Name / Organisation Name *"
              path="personalInfo.surNameOrOrgName"
              value={record.personalInfo.surNameOrOrgName}
              provenance={record.fieldProvenance['personalInfo.surNameOrOrgName']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="PAN (10-char) *"
              path="personalInfo.pan"
              value={record.personalInfo.pan}
              provenance={record.fieldProvenance['personalInfo.pan']}
              onCommit={(p, l, v, r) => commitPath(p, l, String(v).toUpperCase(), r)}
            />
            <ProvenanceField
              label="Aadhaar No. (12-digit)"
              path="personalInfo.aadhaarNo"
              value={record.personalInfo.aadhaarNo}
              provenance={record.fieldProvenance['personalInfo.aadhaarNo']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="DOB / Date of Incorporation"
              path="personalInfo.dobOrDoi"
              type="date"
              value={record.personalInfo.dobOrDoi}
              provenance={record.fieldProvenance['personalInfo.dobOrDoi']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="Residential Status"
              path="personalInfo.residentialStatus"
              type="select"
              options={[
                { value: 'RES', label: 'RES — Resident & Ordinarily Resident' },
                { value: 'RNOR', label: 'RNOR — Resident Not Ordinarily Resident' },
                { value: 'NR', label: 'NR — Non-Resident' },
              ]}
              value={record.personalInfo.residentialStatus}
              provenance={record.fieldProvenance['personalInfo.residentialStatus']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="Filing Section u/s 139"
              path="personalInfo.filingSection"
              type="select"
              options={[
                { value: '139(1)', label: '139(1) — Original On-Time Return' },
                { value: '139(4)', label: '139(4) — Belated Return' },
                { value: '139(5)', label: '139(5) — Revised Return' },
                { value: '139(8A)', label: '139(8A) — Updated Return (ITR-U)' },
                { value: '142(1)', label: '142(1) — Notice Return' },
                { value: '148', label: '148 — Reassessment Notice' },
              ]}
              value={record.personalInfo.filingSection}
              provenance={record.fieldProvenance['personalInfo.filingSection']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="Tax Regime Opted"
              path="personalInfo.regimeOpted"
              type="select"
              options={[
                { value: 'New', label: 'New Regime u/s 115BAC (Default)' },
                { value: 'Old', label: 'Old Regime (Opt-Out via Form 10-IEA)' },
              ]}
              value={record.personalInfo.regimeOpted}
              provenance={record.fieldProvenance['personalInfo.regimeOpted']}
              onCommit={commitPath}
            />
            <ProvenanceField
              label="Employer Category"
              path="personalInfo.employerCategory"
              type="select"
              options={[
                { value: 'Others', label: 'Others / Private Sector' },
                { value: 'Central Govt', label: 'Central Government' },
                { value: 'State Govt', label: 'State Government' },
                { value: 'PSU', label: 'Public Sector Undertaking (PSU)' },
                { value: 'Pensioners', label: 'Pensioners' },
              ]}
              value={record.personalInfo.employerCategory}
              onCommit={commitPath}
            />
            {record.personalInfo.regimeOpted === 'Old' && (
              <>
                <ProvenanceField
                  label="Form 10-IEA Ack No."
                  path="personalInfo.form10IeaAckNo"
                  value={record.personalInfo.form10IeaAckNo}
                  provenance={record.fieldProvenance['personalInfo.form10IeaAckNo']}
                  onCommit={commitPath}
                />
                <ProvenanceField
                  label="Form 10-IEA Filing Date"
                  path="personalInfo.form10IeaDate"
                  type="date"
                  value={record.personalInfo.form10IeaDate}
                  onCommit={commitPath}
                />
              </>
            )}
            {record.personalInfo.filingSection === '139(5)' && (
              <ProvenanceField
                label="Revised Return Fee u/s 234-I (D10a / 13da)"
                path="personalInfo.revisedReturn234IFee"
                type="number"
                value={record.personalInfo.revisedReturn234IFee ?? 0}
                provenance={record.fieldProvenance['personalInfo.revisedReturn234IFee']}
                onCommit={commitPath}
              />
            )}
            {(record.formType === 'ITR-6' || activeSheetId === 'general_2' || activeSheetId === 'subsidiary_details') && (
              <>
                <ProvenanceField
                  label="MCA CIN (21-char)"
                  path="personalInfo.cin"
                  value={record.personalInfo.cin}
                  provenance={record.fieldProvenance['personalInfo.cin']}
                  onCommit={(p, l, v, r) => commitPath(p, l, String(v).toUpperCase(), r)}
                />
                <ProvenanceField
                  label="Company Tax Regime"
                  path="corporateAndTrust.companyType"
                  type="select"
                  options={[
                    { value: 'Domestic 115BAA', label: 'Domestic u/s 115BAA (22%)' },
                    { value: 'Domestic 115BAB', label: 'New Mfg u/s 115BAB (15%)' },
                    { value: 'Domestic Regular', label: 'Domestic Regular (25%/30% + MAT)' },
                    { value: 'Foreign', label: 'Foreign Company (35%)' },
                  ]}
                  value={record.corporateAndTrust.companyType}
                  onCommit={commitPath}
                />
                <ProvenanceField
                  label="Holding / Subsidiary Count"
                  path="corporateAndTrust.subsidiaryCount"
                  type="number"
                  value={record.corporateAndTrust.subsidiaryCount}
                  onCommit={commitPath}
                />
                <ProvenanceField
                  label="Safe Harbour Rule 10TIA Exercised"
                  path="corporateAndTrust.rule10TiaSafeHarbour"
                  type="checkbox"
                  value={Boolean(record.corporateAndTrust.rule10TiaSafeHarbour)}
                  onCommit={commitPath}
                />
              </>
            )}
            {(record.formType === 'ITR-7' || activeSheetId === 'pi') && (
              <>
                <ProvenanceField
                  label="12AB / 10(23C) Registration URN *"
                  path="corporateAndTrust.trustReg12AbUrn"
                  value={record.corporateAndTrust.trustReg12AbUrn}
                  onCommit={commitPath}
                />
                <ProvenanceField
                  label="NITI Aayog DARPAN ID"
                  path="corporateAndTrust.darpanId"
                  value={record.corporateAndTrust.darpanId ?? ''}
                  onCommit={commitPath}
                />
                <ProvenanceField
                  label="FCRA Registration No."
                  path="corporateAndTrust.fcraRegNo"
                  value={record.corporateAndTrust.fcraRegNo ?? ''}
                  onCommit={commitPath}
                />
                <ProvenanceField
                  label="A29 Sec 13(3) Specified Persons"
                  path="corporateAndTrust.specifiedPersons13_3"
                  value={record.corporateAndTrust.specifiedPersons13_3 ?? ''}
                  onCommit={commitPath}
                />
              </>
            )}
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
              Address, Contact &amp; Nature of Business (CBDT Official Dropdowns)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <ProvenanceField
                label="Flat / Door / Building"
                path="personalInfo.flatDoorBuilding"
                value={record.personalInfo.flatDoorBuilding}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Road / Street"
                path="personalInfo.roadStreet"
                value={record.personalInfo.roadStreet}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Area / Locality"
                path="personalInfo.localityArea"
                value={record.personalInfo.localityArea}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Town / City"
                path="personalInfo.townCity"
                value={record.personalInfo.townCity}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="State Code"
                path="personalInfo.stateCode"
                type="select"
                options={UTILITY_STATE_CODES.map((s) => ({ value: s.code, label: `${s.code} — ${s.name}` }))}
                value={record.personalInfo.stateCode}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Country Code"
                path="personalInfo.countryCode"
                type="select"
                options={UTILITY_COUNTRY_CODES.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
                value={record.personalInfo.countryCode}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="PIN Code"
                path="personalInfo.pinCode"
                value={record.personalInfo.pinCode}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Mobile Number"
                path="personalInfo.mobile"
                value={record.personalInfo.mobile}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Email Address"
                path="personalInfo.email"
                value={record.personalInfo.email}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Nature of Business Code"
                path="personalInfo.natureOfBusinessCode"
                type="select"
                options={UTILITY_NATURE_OF_BUSINESS_CODES.map((n) => ({
                  value: n.code,
                  label: `${n.code} — ${n.desc}`,
                }))}
                value={record.personalInfo.natureOfBusinessCode}
                onCommit={commitPath}
              />
            </div>
          </div>

          {activeSheetId === 'income_details' && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                ITR-1 / ITR-4 Salary &amp; Other Income Block
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <ProvenanceField label="Gross Salary u/s 17(1)" path="salary.salary17_1" type="number" value={record.salary.salary17_1} provenance={record.fieldProvenance['salary.salary17_1']} onCommit={commitPath} />
                <ProvenanceField label="Value of Perquisites 17(2)" path="salary.perquisites17_2" type="number" value={record.salary.perquisites17_2} provenance={record.fieldProvenance['salary.perquisites17_2']} onCommit={commitPath} />
                <ProvenanceField label="Profits in lieu 17(3)" path="salary.profitsInLieu17_3" type="number" value={record.salary.profitsInLieu17_3} onCommit={commitPath} />
                <ProvenanceField label="HRA Exempt 10(13A)" path="salary.hraExempt10_13A" type="number" value={record.salary.hraExempt10_13A} onCommit={commitPath} />
                <ProvenanceField label="Savings Bank Interest" path="otherSources.savingsInterest" type="number" value={record.otherSources.savingsInterest} onCommit={commitPath} />
                <ProvenanceField label="FD / Deposit Interest" path="otherSources.fdInterest" type="number" value={record.otherSources.fdInterest} provenance={record.fieldProvenance['otherSources.fdInterest']} onCommit={commitPath} />
              </div>
            </div>
          )}
        </div>
      );
    }

    // 3. PART A GEN 139(8A) & AUDIT DETAILS
    if (activeSheetId === 'part_a_gen_139_8a' || activeSheetId === 'audit') {
      return (
        <div className="space-y-4">
          {activeSheetId === 'part_a_gen_139_8a' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-2">
                  <ProvenanceField label="Filing Updated Return u/s 139(8A)" path="filing139_8A.applicable" type="checkbox" value={record.filing139_8A.applicable} onCommit={commitPath} />
                  <button
                    type="button"
                    onClick={() => {
                      const baseTaxDue = Math.max(0, (computed.totalTaxLiability - (record.filing139_8A.additionalTax140B || 0)) - computed.totalTaxesPaid);
                      const { additionalTax, ratePct } = computeSec140BAdditionalTax(baseTaxDue, record.filing139_8A.windowSlab);
                      mutateRecord((d) => {
                        d.filing139_8A.applicable = true;
                        d.personalInfo.filingSection = '139(8A)';
                        d.filing139_8A.additionalTax140B = additionalTax;
                      }, `Auto-computed Sec 140B Additional Tax @ ${ratePct}% = ₹ ${additionalTax.toLocaleString('en-IN')}`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold cursor-pointer"
                  >
                    Auto-Compute Sec 140B Additional Tax ({record.filing139_8A.windowSlab})
                  </button>
                </div>
                <ProvenanceField label="Original Ack No." path="filing139_8A.originalAckNo" value={record.filing139_8A.originalAckNo} onCommit={commitPath} />
                <ProvenanceField label="Original Filing Date" path="filing139_8A.originalFilingDate" type="date" value={record.filing139_8A.originalFilingDate} onCommit={commitPath} />
                <ProvenanceField
                  label="140B Additional Tax Slab"
                  path="filing139_8A.windowSlab"
                  type="select"
                  options={[
                    { value: '0-12m (25%)', label: '0–12 Months (25% Additional Tax)' },
                    { value: '12-24m (50%)', label: '12–24 Months (50% Additional Tax)' },
                    { value: '24-36m (60%)', label: '24–36 Months (60% Additional Tax)' },
                    { value: '36-48m (70%)', label: '36–48 Months (70% Additional Tax)' },
                  ]}
                  value={record.filing139_8A.windowSlab}
                  onCommit={commitPath}
                />
                <ProvenanceField label="Additional Tax Payable u/s 140B" path="filing139_8A.additionalTax140B" type="number" value={record.filing139_8A.additionalTax140B} onCommit={commitPath} />
                <ProvenanceField label="Reason Code / Remarks" path="filing139_8A.reasonCode" value={record.filing139_8A.reasonCode} onCommit={commitPath} />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <ProvenanceField label="Liable for Tax Audit u/s 44AB" path="auditDetails.liable44AB" type="checkbox" value={record.auditDetails.liable44AB} onCommit={commitPath} />
              <ProvenanceField
                label="Audit Report Form"
                path="auditDetails.auditForm"
                type="select"
                options={[
                  { value: 'None', label: 'None / Not Applicable' },
                  { value: '3CA-3CD', label: 'Form 3CA-3CD' },
                  { value: '3CB-3CD', label: 'Form 3CB-3CD' },
                  { value: '10B', label: 'Form 10B (Charitable Trust)' },
                  { value: '10BB', label: 'Form 10BB' },
                ]}
                value={record.auditDetails.auditForm}
                onCommit={commitPath}
              />
              <ProvenanceField label="Auditor Name" path="auditDetails.auditorName" value={record.auditDetails.auditorName} onCommit={commitPath} />
              <ProvenanceField label="ICAI Membership No." path="auditDetails.auditorMembershipNo" value={record.auditDetails.auditorMembershipNo} onCommit={commitPath} />
              <ProvenanceField label="FRN (Firm Reg No.)" path="auditDetails.auditorFirmRegNo" value={record.auditDetails.auditorFirmRegNo} onCommit={commitPath} />
              <ProvenanceField label="Date of Audit Report" path="auditDetails.auditDate" type="date" value={record.auditDetails.auditDate} onCommit={commitPath} />
              <ProvenanceField label="UDIN (18 chars)" path="auditDetails.udin" value={record.auditDetails.udin} onCommit={commitPath} />
            </div>
          )}
        </div>
      );
    }

    // 4. SCHEDULE S / SALARY
    if (activeSheetId === 'schedule_s') {
      return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ProvenanceField label="Salary u/s 17(1)" path="salary.salary17_1" type="number" value={record.salary.salary17_1} provenance={record.fieldProvenance['salary.salary17_1']} onCommit={commitPath} />
          <ProvenanceField label="Perquisites u/s 17(2)" path="salary.perquisites17_2" type="number" value={record.salary.perquisites17_2} provenance={record.fieldProvenance['salary.perquisites17_2']} onCommit={commitPath} />
          <ProvenanceField label="Profits in lieu u/s 17(3)" path="salary.profitsInLieu17_3" type="number" value={record.salary.profitsInLieu17_3} onCommit={commitPath} />
          <ProvenanceField label="HRA Exemption u/s 10(13A)" path="salary.hraExempt10_13A" type="number" value={record.salary.hraExempt10_13A} onCommit={commitPath} />
          <ProvenanceField label="Other Sec 10 Allowances Exempt" path="salary.otherExempt10" type="number" value={record.salary.otherExempt10} onCommit={commitPath} />
          <ProvenanceField label="Professional Tax u/s 16(iii)" path="salary.professionalTax16iii" type="number" value={record.salary.professionalTax16iii} onCommit={commitPath} />
          <ProvenanceField label="Employer NPS 80CCD(2)" path="salary.employerNps80CCD2" type="number" value={record.salary.employerNps80CCD2} onCommit={commitPath} />
          <ProvenanceField label="Computed Net Salary (after Std Ded)" path="_computed.netSalary" type="number" value={computed.netSalary} readOnly onCommit={() => {}} />
        </div>
      );
    }

    // 5. HOUSE PROPERTY (Interactive CRUD + TSV Paste)
    if (activeSheetId === 'hp' || activeSheetId === 'house_property' || activeSheetId === 'ea_10_13a' || activeSheetId === 'sch_24b') {
      return (
        <div className="space-y-4">
          {activeSheetId === 'ea_10_13a' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <ProvenanceField label="HRA Exempt Claimed u/s 10(13A)" path="salary.hraExempt10_13A" type="number" value={record.salary.hraExempt10_13A} onCommit={commitPath} />
              <ProvenanceField label="Other Exempt Allowances u/s 10" path="salary.otherExempt10" type="number" value={record.salary.otherExempt10} onCommit={commitPath} />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Properties ({record.houseProperties.length}) · Computed Net HP Income: ₹ {computed.hpNetIncome.toLocaleString('en-IN')}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(showPasteBox === 'hp' ? null : 'hp')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste from Excel</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  mutateRecord((d) => {
                    d.houseProperties.push({
                      id: `hp-${uid()}`,
                      address: '',
                      pinCode: '',
                      ownershipType: 'Self-Occupied',
                      grossRentReceived: 0,
                      unrealizedRent: 0,
                      municipalTaxPaid: 0,
                      interestBorrowed24b: 0,
                      arrearsReceived25A: 0,
                    });
                  }, 'Added House Property row')
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Property</span>
              </button>
            </div>
          </div>

          {showPasteBox === 'hp' && (
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2 text-xs">
              <div className="text-[11px] text-slate-600">Paste tab/comma rows: Address, PIN, Gross Rent, Municipal Tax, Interest 24(b)</div>
              <textarea
                rows={3}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                className="w-full border border-slate-300 rounded p-2 font-mono text-xs bg-white"
              />
              <button type="button" onClick={() => handlePasteRows('hp')} className="px-3 py-1 rounded bg-[#881337] text-white font-bold cursor-pointer">
                Import Rows
              </button>
            </div>
          )}

          {record.houseProperties.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
              No House Properties entered. Click "Add Property" to add Self-Occupied or Let-Out property details.
            </div>
          ) : (
            <div className="space-y-3">
              {record.houseProperties.map((hp: CanonicalHousePropertyItem, idx: number) => (
                <div key={hp.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Property #{idx + 1}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          mutateRecord((d) => {
                            d.houseProperties.push({ ...hp, id: `hp-${uid()}` });
                          }, `Duplicated Property #${idx + 1}`)
                        }
                        className="text-slate-600 hover:text-slate-900 cursor-pointer"
                        title="Duplicate property"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          mutateRecord((d) => {
                            d.houseProperties = d.houseProperties.filter((x) => x.id !== hp.id);
                          }, `Removed Property #${idx + 1}`)
                        }
                        className="text-rose-700 hover:text-rose-900 cursor-pointer"
                        title="Delete property"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                    <input
                      type="text"
                      value={hp.address}
                      placeholder="Property Address"
                      onChange={(e) => mutateRecord((d) => { d.houseProperties[idx].address = e.target.value; }, 'Updated HP address')}
                      className="border border-slate-300 rounded px-2 py-1.5"
                    />
                    <select
                      value={hp.ownershipType}
                      onChange={(e) => mutateRecord((d) => { d.houseProperties[idx].ownershipType = e.target.value as any; }, 'Updated HP type')}
                      className="border border-slate-300 rounded px-2 py-1.5"
                    >
                      <option value="Self-Occupied">Self-Occupied</option>
                      <option value="Let-Out">Let-Out</option>
                      <option value="Deemed Let-Out">Deemed Let-Out</option>
                    </select>
                    <input
                      type="number"
                      value={hp.grossRentReceived}
                      placeholder="Gross Rent"
                      onChange={(e) => mutateRecord((d) => { d.houseProperties[idx].grossRentReceived = Number(e.target.value) || 0; }, 'Updated HP rent')}
                      className="border border-slate-300 rounded px-2 py-1.5 font-mono text-right"
                    />
                    <input
                      type="number"
                      value={hp.municipalTaxPaid}
                      placeholder="Municipal Taxes"
                      onChange={(e) => mutateRecord((d) => { d.houseProperties[idx].municipalTaxPaid = Number(e.target.value) || 0; }, 'Updated HP municipal tax')}
                      className="border border-slate-300 rounded px-2 py-1.5 font-mono text-right"
                    />
                    <input
                      type="number"
                      value={hp.interestBorrowed24b}
                      placeholder="Interest u/s 24(b)"
                      onChange={(e) => mutateRecord((d) => { d.houseProperties[idx].interestBorrowed24b = Number(e.target.value) || 0; }, 'Updated HP 24(b) interest')}
                      className="border border-slate-300 rounded px-2 py-1.5 font-mono text-right"
                    />
                    <input
                      type="number"
                      value={hp.arrearsReceived25A}
                      placeholder="Arrears u/s 25A"
                      onChange={(e) => mutateRecord((d) => { d.houseProperties[idx].arrearsReceived25A = Number(e.target.value) || 0; }, 'Updated HP arrears')}
                      className="border border-slate-300 rounded px-2 py-1.5 font-mono text-right"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // 6. BUSINESS / PGBP / BALANCE SHEET / P&L / DEP / 44AE
    if (
      activeSheetId === 'bp' ||
      activeSheetId === 's44ae' ||
      activeSheetId === 'balance_sheet' ||
      activeSheetId === 'ind_as_bs' ||
      activeSheetId === 'part_a_bs' ||
      activeSheetId === 'manufacturing' ||
      activeSheetId === 'trading' ||
      activeSheetId === 'pnl' ||
      activeSheetId === 'ind_as_pnl' ||
      activeSheetId === 'part_a_oi' ||
      activeSheetId === 'quantitative_details' ||
      activeSheetId === 'part_a_ol' ||
      activeSheetId === 'dpm_doa' ||
      activeSheetId === 'dep_dcg' ||
      activeSheetId === 'esr' ||
      activeSheetId === 'icds' ||
      activeSheetId === 'oa'
    ) {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ProvenanceField
              label="Computation Mode"
              path="pgbp.mode"
              type="select"
              options={[
                { value: 'Regular', label: 'Regular Books (Sec 28–43D)' },
                { value: '44AD', label: 'Presumptive Business u/s 44AD' },
                { value: '44ADA', label: 'Presumptive Profession u/s 44ADA' },
                { value: '44AE', label: 'Goods Carriage u/s 44AE' },
              ]}
              value={record.pgbp.mode}
              onCommit={commitPath}
            />
            <ProvenanceField label="Gross Turnover / Receipts" path="pgbp.turnoverGross" type="number" value={record.pgbp.turnoverGross} provenance={record.fieldProvenance['pgbp.turnoverGross']} onCommit={commitPath} />
            <ProvenanceField label="Presumptive Profit (44AD/ADA)" path="pgbp.presumptiveProfit" type="number" value={record.pgbp.presumptiveProfit} onCommit={commitPath} />
            <ProvenanceField label="Net Profit as per P&L Books" path="pgbp.netProfitBooks" type="number" value={record.pgbp.netProfitBooks} onCommit={commitPath} />
            <ProvenanceField label="IT Act Depreciation u/s 32 (DPM/DOA)" path="pgbp.depreciation32" type="number" value={record.pgbp.depreciation32} onCommit={commitPath} />
            <ProvenanceField label="MSME Sec 43B(h) Disallowance" path="pgbp.disallowances43BhMsme" type="number" value={record.pgbp.disallowances43BhMsme} onCommit={commitPath} />
            <ProvenanceField label="Sec 40(a)/37 Disallowances" path="pgbp.disallowances40a_37" type="number" value={record.pgbp.disallowances40a_37} onCommit={commitPath} />
            <ProvenanceField label="Partner Remuneration u/s 40(b)" path="pgbp.partnerRemun40b" type="number" value={record.pgbp.partnerRemun40b} onCommit={commitPath} />
            <ProvenanceField label="Balance Sheet Total (Sources/Application)" path="pgbp.balanceSheetTotal" type="number" value={record.pgbp.balanceSheetTotal} onCommit={commitPath} />
            <ProvenanceField label="Manufacturing Direct Cost" path="pgbp.manufacturingDirectCost" type="number" value={record.pgbp.manufacturingDirectCost} onCommit={commitPath} />
            <ProvenanceField label="Trading Gross Profit" path="pgbp.tradingGrossProfit" type="number" value={record.pgbp.tradingGrossProfit} onCommit={commitPath} />
            <ProvenanceField label="44AE Vehicles (Heavy / Light)" path="pgbp.sec44aeIncome" type="number" value={record.pgbp.sec44aeIncome} onCommit={commitPath} />
            {(record.formType === 'ITR-3' || record.formType === 'ITR-5' || record.formType === 'ITR-6' || activeSheetId === 'part_a_oi') && (
              <>
                <ProvenanceField label="Part A-OI Sec 43B(h) MSME Disallow" path="pgbp.audit43BhDisallow" type="number" value={record.pgbp.audit43BhDisallow ?? 0} onCommit={commitPath} />
                <ProvenanceField label="Sec 92CE(2A) Secondary Adj." path="pgbp.tps92Ce2A" type="number" value={record.pgbp.tps92Ce2A ?? 0} onCommit={commitPath} />
              </>
            )}
            <ProvenanceField label="Computed PGBP Net Income" path="_computed.pgbpNetIncome" type="number" value={computed.pgbpNetIncome} readOnly onCommit={() => {}} />
          </div>
          {record.formType === 'ITR-4' && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                ITR-4 Financial Particulars of Business (E11–E25 No-Account Presumptive Case)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <ProvenanceField label="E11 Partners / Members Own Capital" path="pgbp.itr4Financials.partnersOwnCapital" type="number" value={record.pgbp.itr4Financials?.partnersOwnCapital ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E12 Secured Loans" path="pgbp.itr4Financials.securedLoans" type="number" value={record.pgbp.itr4Financials?.securedLoans ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E13 Unsecured Loans" path="pgbp.itr4Financials.unsecuredLoans" type="number" value={record.pgbp.itr4Financials?.unsecuredLoans ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E16 Fixed Assets" path="pgbp.itr4Financials.fixedAssets" type="number" value={record.pgbp.itr4Financials?.fixedAssets ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E17 Inventories / Stock-in-Trade" path="pgbp.itr4Financials.stockInTrade" type="number" value={record.pgbp.itr4Financials?.stockInTrade ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E18 Sundry Debtors" path="pgbp.itr4Financials.sundryDebtors" type="number" value={record.pgbp.itr4Financials?.sundryDebtors ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E19 Balance with Banks" path="pgbp.itr4Financials.bankBalance" type="number" value={record.pgbp.itr4Financials?.bankBalance ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E20 Cash-in-Hand" path="pgbp.itr4Financials.cashBalance" type="number" value={record.pgbp.itr4Financials?.cashBalance ?? 0} onCommit={commitPath} />
                <ProvenanceField label="E23 Sundry Creditors" path="pgbp.itr4Financials.sundryCreditors" type="number" value={record.pgbp.itr4Financials?.sundryCreditors ?? 0} onCommit={commitPath} />
              </div>
            </div>
          )}
          <ProvenanceField label="Ind AS Applicable (ITR-6 Schedule III)" path="pgbp.indAsApplicable" type="checkbox" value={record.pgbp.indAsApplicable} onCommit={commitPath} />
        </div>
      );
    }

    // 7. SCHEDULE 112A / 115AD / CG / CGOLD
    if (activeSheetId === 'sch_112a' || activeSheetId === 'sch_115ad' || activeSheetId === 'cg' || activeSheetId === 'cgold') {
      const rows = activeSheetId === 'sch_115ad' ? record.capitalGains.schedule115ADRows : record.capitalGains.schedule112ARows;
      return (
        <div className="space-y-4">
          {activeSheetId === 'cg' || activeSheetId === 'cgold' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <ProvenanceField label="STCG u/s 111A (Equity @ 20%)" path="capitalGains.stcg111A" type="number" value={record.capitalGains.stcg111A} provenance={record.fieldProvenance['capitalGains.stcg111A']} onCommit={commitPath} />
              <ProvenanceField label="STCG Other Assets (Slab Rate)" path="capitalGains.stcgOthers" type="number" value={record.capitalGains.stcgOthers} provenance={record.fieldProvenance['capitalGains.stcgOthers']} onCommit={commitPath} />
              <ProvenanceField label="LTCG u/s 112A (From Schedule 112A)" path="capitalGains.ltcg112A_computed" type="number" value={record.capitalGains.ltcg112A_computed} provenance={record.fieldProvenance['capitalGains.ltcg112A_computed']} onCommit={commitPath} />
              <ProvenanceField label="LTCG u/s 112 (@ 12.5%)" path="capitalGains.ltcg112_125pct" type="number" value={record.capitalGains.ltcg112_125pct} provenance={record.fieldProvenance['capitalGains.ltcg112_125pct']} onCommit={commitPath} />
              <ProvenanceField label="LTCG u/s 112 (@ 20% Grandfathered)" path="capitalGains.ltcg112_20pct" type="number" value={record.capitalGains.ltcg112_20pct} onCommit={commitPath} />
              <ProvenanceField label="Exemption u/s 54 / 54F" path="capitalGains.exemption54_54F" type="number" value={record.capitalGains.exemption54_54F} onCommit={commitPath} />
              <ProvenanceField label="Exemption u/s 54EC" path="capitalGains.exemption54EC" type="number" value={record.capitalGains.exemption54EC} onCommit={commitPath} />
              <ProvenanceField label="Share Buyback Capital Loss u/s 46A" path="capitalGains.buybackLoss46A" type="number" value={record.capitalGains.buybackLoss46A ?? 0} onCommit={commitPath} />
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-bold">
              {activeSheetId === 'sch_115ad' ? 'Schedule 115AD(1)(iii)' : 'Schedule 112A Scrip-Wise Details'} ({rows.length} rows)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(showPasteBox === '112a' ? null : '112a')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste TSV / CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  mutateRecord((d) => {
                    const arr = activeSheetId === 'sch_115ad' ? d.capitalGains.schedule115ADRows : d.capitalGains.schedule112ARows;
                    arr.push({
                      id: `s112-${uid()}`,
                      isin: '',
                      shareName: '',
                      noOfShares: 0,
                      salePricePerShare: 0,
                      fullValueConsideration: 0,
                      costOfAcquisitionWithoutIndex: 0,
                      fmvAsOn31Jan2018: 0,
                      expenditureWholly: 0,
                      totalDeductions: 0,
                      balanceGain: 0,
                      source: 'manual',
                    });
                    d.capitalGains.ltcg112A_computed = d.capitalGains.schedule112ARows.reduce((s, r) => s + r.balanceGain, 0);
                  }, 'Added blank Schedule 112A scrip row')
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Scrip</span>
              </button>
            </div>
          </div>

          {showPasteBox === '112a' && (
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2 text-xs">
              <div className="text-[11px] text-slate-600">Paste columns: ISIN, Share Name, Qty, Sale Price, Cost, FMV 31-Jan-2018, Expenditure</div>
              <textarea rows={3} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className="w-full border border-slate-300 rounded p-2 font-mono text-xs bg-white" />
              <button type="button" onClick={() => handlePasteRows('112a')} className="px-3 py-1 rounded bg-[#881337] text-white font-bold cursor-pointer">
                Import Scrips
              </button>
            </div>
          )}

          {rows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2">ISIN</th>
                    <th className="py-2 px-2">Share Name</th>
                    <th className="py-2 px-2 text-right">Shares</th>
                    <th className="py-2 px-2 text-right">Full Value</th>
                    <th className="py-2 px-2 text-right">Cost / FMV</th>
                    <th className="py-2 px-2 text-right">Balance Gain</th>
                    <th className="py-2 px-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rows.slice(0, 100).map((r: Schedule112ARow, i: number) => (
                    <tr key={r.id}>
                      <td className="py-1.5 px-2 font-mono">{r.isin}</td>
                      <td className="py-1.5 px-2">{r.shareName}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">{r.noOfShares}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">₹ {r.fullValueConsideration.toLocaleString('en-IN')}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">₹ {r.totalDeductions.toLocaleString('en-IN')}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold">₹ {r.balanceGain.toLocaleString('en-IN')}</td>
                      <td className="py-1.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            mutateRecord((d) => {
                              d.capitalGains.schedule112ARows.splice(i, 1);
                              d.capitalGains.ltcg112A_computed = d.capitalGains.schedule112ARows.reduce((s, x) => s + x.balanceGain, 0);
                            }, 'Removed Schedule 112A row')
                          }
                          className="text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 100 && (
                <div className="p-2 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200">
                  Showing first 100 of {rows.length} rows (all {rows.length} rows included in JSON/Word export &amp; tax calculation).
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    // 8. VDA (Sec 115BBH @ 30%)
    if (activeSheetId === 'vda') {
      return (
        <div className="space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <span className="font-bold">Virtual Digital Assets u/s 115BBH ({record.vdaRows.length} transfers)</span>
            <button
              type="button"
              onClick={() =>
                mutateRecord((d) => {
                  d.vdaRows.push({
                    id: `vda-${uid()}`,
                    assetDescription: '',
                    dateOfAcquisition: '',
                    dateOfTransfer: '',
                    headOfIncome: 'Capital Gain',
                    costOfAcquisition: 0,
                    considerationReceived: 0,
                    incomeTaxable115BBH: 0,
                  });
                }, 'Added blank VDA transfer')
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add VDA Transfer</span>
            </button>
          </div>
          {record.vdaRows.map((v: ScheduleVdaRow, idx: number) => (
            <div key={v.id} className="grid grid-cols-1 md:grid-cols-5 gap-2 p-2.5 rounded-lg border border-slate-200">
              <input
                type="text"
                value={v.assetDescription}
                onChange={(e) => mutateRecord((d) => { d.vdaRows[idx].assetDescription = e.target.value; }, 'Updated VDA name')}
                className="border border-slate-300 rounded px-2 py-1"
              />
              <input
                type="number"
                value={v.considerationReceived}
                placeholder="Consideration"
                onChange={(e) =>
                  mutateRecord((d) => {
                    d.vdaRows[idx].considerationReceived = Number(e.target.value) || 0;
                    d.vdaRows[idx].incomeTaxable115BBH = Math.max(0, d.vdaRows[idx].considerationReceived - d.vdaRows[idx].costOfAcquisition);
                  }, 'Updated VDA consideration')
                }
                className="border border-slate-300 rounded px-2 py-1 font-mono text-right"
              />
              <input
                type="number"
                value={v.costOfAcquisition}
                placeholder="Cost"
                onChange={(e) =>
                  mutateRecord((d) => {
                    d.vdaRows[idx].costOfAcquisition = Number(e.target.value) || 0;
                    d.vdaRows[idx].incomeTaxable115BBH = Math.max(0, d.vdaRows[idx].considerationReceived - d.vdaRows[idx].costOfAcquisition);
                  }, 'Updated VDA cost')
                }
                className="border border-slate-300 rounded px-2 py-1 font-mono text-right"
              />
              <div className="px-2 py-1 bg-slate-50 border border-slate-200 rounded font-mono text-right font-bold">
                Gain: ₹ {v.incomeTaxable115BBH.toLocaleString('en-IN')}
              </div>
              <button
                type="button"
                onClick={() => mutateRecord((d) => { d.vdaRows.splice(idx, 1); }, 'Removed VDA row')}
                className="text-rose-700 justify-self-end cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      );
    }

    // 9. OTHER SOURCES
    if (activeSheetId === 'os') {
      return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ProvenanceField label="Savings Bank Interest" path="otherSources.savingsInterest" type="number" value={record.otherSources.savingsInterest} onCommit={commitPath} />
          <ProvenanceField label="Fixed Deposit / Bond Interest" path="otherSources.fdInterest" type="number" value={record.otherSources.fdInterest} provenance={record.fieldProvenance['otherSources.fdInterest']} onCommit={commitPath} />
          <ProvenanceField label="Dividend Income (194/Gross)" path="otherSources.dividendIncome" type="number" value={record.otherSources.dividendIncome} provenance={record.fieldProvenance['otherSources.dividendIncome']} onCommit={commitPath} />
          <ProvenanceField label="Share Buyback Deemed Dividend 2(22)(f)" path="otherSources.buybackDeemedDividend" type="number" value={record.otherSources.buybackDeemedDividend} onCommit={commitPath} />
          <ProvenanceField label="Family Pension" path="otherSources.familyPension" type="number" value={record.otherSources.familyPension} onCommit={commitPath} />
          <ProvenanceField label="Lottery / Online Games 115BB/115BBJ" path="otherSources.winnings115BB_BBJ" type="number" value={record.otherSources.winnings115BB_BBJ} onCommit={commitPath} />
          <ProvenanceField label="Other Misc Receipts" path="otherSources.otherMisc" type="number" value={record.otherSources.otherMisc} onCommit={commitPath} />
          <ProvenanceField label="Exempt Income (Schedule EI)" path="otherSources.exemptIncomeTotal" type="number" value={record.otherSources.exemptIncomeTotal} onCommit={commitPath} />
        </div>
      );
    }

    // 10. LOSSES (CYLA / BFLA / CFL / UD)
    if (activeSheetId === 'cyla_bfla' || activeSheetId === 'cyla' || activeSheetId === 'cfl' || activeSheetId === 'ud') {
      return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ProvenanceField label="B/F House Property Loss" path="losses.bfHpLoss" type="number" value={record.losses.bfHpLoss} onCommit={commitPath} />
          <ProvenanceField label="B/F Business Loss (Sec 72)" path="losses.bfBusinessLoss" type="number" value={record.losses.bfBusinessLoss} onCommit={commitPath} />
          <ProvenanceField label="Unabsorbed Depreciation u/s 32(2)" path="losses.bfUnabsorbedDep" type="number" value={record.losses.bfUnabsorbedDep} onCommit={commitPath} />
          <ProvenanceField label="B/F Short Term Capital Loss" path="losses.bfStcl" type="number" value={record.losses.bfStcl} onCommit={commitPath} />
          <ProvenanceField label="B/F Long Term Capital Loss" path="losses.bfLtcl" type="number" value={record.losses.bfLtcl} onCommit={commitPath} />
          <ProvenanceField label="CYLA Current Year Set-Off" path="losses.cylaSetOff" type="number" value={record.losses.cylaSetOff} onCommit={commitPath} />
          <ProvenanceField label="BFLA Brought Forward Set-Off" path="losses.bflaSetOff" type="number" value={record.losses.bflaSetOff} onCommit={commitPath} />
          <ProvenanceField label="CFL Losses Carried Forward" path="losses.cflCarryForward" type="number" value={record.losses.cflCarryForward} onCommit={commitPath} />
          <ProvenanceField label="CFL Col 5b — 115BAC(1A) Opt-Out Adj." path="losses.cfl115BacOptOut" type="number" value={record.losses.cfl115BacOptOut ?? 0} onCommit={commitPath} />
        </div>
      );
    }

    // 11. CHAPTER VI-A DEDUCTIONS & 10AA
    if (
      activeSheetId.startsWith('sch_80') ||
      activeSheetId === 'via' ||
      activeSheetId === 's10aa' ||
      activeSheetId === 'sch_ra'
    ) {
      return (
        <div className="space-y-3">
          {record.personalInfo.regimeOpted === 'New' && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              New Regime (115BAC) is active — only Employer NPS u/s 80CCD(2) applies; 80C/80D/80G/80TTA trigger Category D CPC disallowance warning.
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ProvenanceField label="Sec 80C (LIC / PPF / ELSS)" path="deductionsVia.sec80C" type="number" value={record.deductionsVia.sec80C} provenance={record.fieldProvenance['deductionsVia.sec80C']} onCommit={commitPath} />
            <ProvenanceField label="Sec 80CCC (Pension Annuity)" path="deductionsVia.sec80CCC" type="number" value={record.deductionsVia.sec80CCC} onCommit={commitPath} />
            <ProvenanceField label="Sec 80CCD(1) Employee NPS" path="deductionsVia.sec80CCD1" type="number" value={record.deductionsVia.sec80CCD1} onCommit={commitPath} />
            <ProvenanceField label="Sec 80CCD(1B) Self NPS" path="deductionsVia.sec80CCD1B" type="number" value={record.deductionsVia.sec80CCD1B} onCommit={commitPath} />
            <ProvenanceField label="Sec 80CCD(2) Employer NPS" path="deductionsVia.sec80CCD2" type="number" value={record.deductionsVia.sec80CCD2} onCommit={commitPath} />
            <ProvenanceField label="Sec 80D Health Insurance" path="deductionsVia.sec80D" type="number" value={record.deductionsVia.sec80D} provenance={record.fieldProvenance['deductionsVia.sec80D']} onCommit={commitPath} />
            <ProvenanceField label="Sec 80DD Dependant Disability" path="deductionsVia.sec80DD" type="number" value={record.deductionsVia.sec80DD} onCommit={commitPath} />
            <ProvenanceField label="Sec 80DDB Specified Disease" path="deductionsVia.sec80DDB" type="number" value={record.deductionsVia.sec80DDB} onCommit={commitPath} />
            <ProvenanceField label="Sec 80E Education Loan" path="deductionsVia.sec80E" type="number" value={record.deductionsVia.sec80E} onCommit={commitPath} />
            <ProvenanceField label="Sec 80EE Home Loan Interest" path="deductionsVia.sec80EE" type="number" value={record.deductionsVia.sec80EE} onCommit={commitPath} />
            <ProvenanceField label="Sec 80EEA Affordable Housing" path="deductionsVia.sec80EEA" type="number" value={record.deductionsVia.sec80EEA} onCommit={commitPath} />
            <ProvenanceField label="Sec 80EEB Electric Vehicle Loan" path="deductionsVia.sec80EEB" type="number" value={record.deductionsVia.sec80EEB} onCommit={commitPath} />
            <ProvenanceField label="Sec 80G Donations" path="deductionsVia.sec80G" type="number" value={record.deductionsVia.sec80G} onCommit={commitPath} />
            <ProvenanceField label="Sec 80GGA Scientific Research" path="deductionsVia.sec80GGA" type="number" value={record.deductionsVia.sec80GGA} onCommit={commitPath} />
            <ProvenanceField label="Sec 80GGB Company Pol. Contrib." path="deductionsVia.sec80GGB" type="number" value={record.deductionsVia.sec80GGB} onCommit={commitPath} />
            <ProvenanceField label="Sec 80GGC Political Contribution" path="deductionsVia.sec80GGC" type="number" value={record.deductionsVia.sec80GGC} onCommit={commitPath} />
            <ProvenanceField label="Sec 80-IAC Eligible Start-up" path="deductionsVia.sec80IAC" type="number" value={record.deductionsVia.sec80IAC} onCommit={commitPath} />
            <ProvenanceField label="Sec 80LA IFSC / OBU" path="deductionsVia.sec80LA" type="number" value={record.deductionsVia.sec80LA} onCommit={commitPath} />
            <ProvenanceField label="Sec 80M Inter-Corp Dividend" path="deductionsVia.sec80M" type="number" value={record.deductionsVia.sec80M} onCommit={commitPath} />
            <ProvenanceField label="Sec 80P Co-operative Society" path="deductionsVia.sec80P" type="number" value={record.deductionsVia.sec80P} onCommit={commitPath} />
            <ProvenanceField label="Sec 80TTA Savings Interest" path="deductionsVia.sec80TTA" type="number" value={record.deductionsVia.sec80TTA} onCommit={commitPath} />
            <ProvenanceField label="Sec 80TTB Senior Citizen Int." path="deductionsVia.sec80TTB" type="number" value={record.deductionsVia.sec80TTB} onCommit={commitPath} />
            <ProvenanceField label="Sec 80U Self Disability" path="deductionsVia.sec80U" type="number" value={record.deductionsVia.sec80U} onCommit={commitPath} />
            <ProvenanceField label="Sec 10AA SEZ Deduction" path="deductionsVia.sec10AA" type="number" value={record.deductionsVia.sec10AA} onCommit={commitPath} />
            <ProvenanceField label="Allowable Chapter VI-A Total" path="_computed.deductionsViaTotal" type="number" value={computed.deductionsViaTotal} readOnly onCommit={() => {}} />
          </div>
        </div>
      );
    }

    // 12. MAT / AMT / FOREIGN / AL / SH-1 / SH-2 / GST / TRUST SCHEDULES
    if (
      activeSheetId === 'mat' ||
      activeSheetId === 'matc' ||
      activeSheetId === 'amt_amtc' ||
      activeSheetId === 'al' ||
      activeSheetId === 'oldal' ||
      activeSheetId === 'al_1' ||
      activeSheetId === 'al_2' ||
      activeSheetId === 'sh_1' ||
      activeSheetId === 'sh_2' ||
      activeSheetId === 'sh' ||
      activeSheetId === 'fsi' ||
      activeSheetId === 'tr_fa' ||
      activeSheetId === 'tr' ||
      activeSheetId === 'fa' ||
      activeSheetId === 'gst' ||
      activeSheetId === 'pti' ||
      activeSheetId === 'ei' ||
      activeSheetId === 'bbs' ||
      activeSheetId === 'spi_si' ||
      activeSheetId === 'spi_si_if' ||
      activeSheetId === 'si' ||
      activeSheetId === 'sch_if' ||
      activeSheetId === 'sch_db' ||
      activeSheetId === 'tpsa' ||
      activeSheetId === 'sch_5a' ||
      activeSheetId.startsWith('sch_') ||
      activeSheetId === 'ie_1_to_4'
    ) {
      const shRows = activeSheetId === 'sh_2' ? record.corporateAndTrust.shareholdersSh2 : record.corporateAndTrust.shareholdersSh1;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ProvenanceField label="Book Profit u/s 115JB (MAT)" path="matAmt.bookProfit115JB" type="number" value={record.matAmt.bookProfit115JB} onCommit={commitPath} />
            <ProvenanceField label="MAT Credit Utilized 115JAA" path="matAmt.matCreditUtilized" type="number" value={record.matAmt.matCreditUtilized} onCommit={commitPath} />
            <ProvenanceField label="Adjusted Total Income 115JC (AMT)" path="matAmt.adjustedTotalIncome115JC" type="number" value={record.matAmt.adjustedTotalIncome115JC} onCommit={commitPath} />
            <ProvenanceField label="Immovable Assets (Schedule AL)" path="corporateAndTrust.alImmovableAssets" type="number" value={record.corporateAndTrust.alImmovableAssets} onCommit={commitPath} />
            <ProvenanceField label="Movable Assets (Schedule AL)" path="corporateAndTrust.alMovableAssets" type="number" value={record.corporateAndTrust.alMovableAssets} onCommit={commitPath} />
            <ProvenanceField label="Liabilities (Schedule AL)" path="corporateAndTrust.alLiabilities" type="number" value={record.corporateAndTrust.alLiabilities} onCommit={commitPath} />
            <ProvenanceField label="Foreign Income (Schedule FSI)" path="corporateAndTrust.foreignIncomeFsi" type="number" value={record.corporateAndTrust.foreignIncomeFsi} onCommit={commitPath} />
            <ProvenanceField label="Foreign Assets Closing Value (TR_FA)" path="corporateAndTrust.foreignAssetsValueTrFa" type="number" value={record.corporateAndTrust.foreignAssetsValueTrFa} onCommit={commitPath} />
            <ProvenanceField label="GST Reported Turnover (Schedule GST)" path="corporateAndTrust.gstReportedTurnover" type="number" value={record.corporateAndTrust.gstReportedTurnover} onCommit={commitPath} />
            {record.formType === 'ITR-7' && (
              <>
                <ProvenanceField label="Trust Receipts (Schedule AI)" path="corporateAndTrust.trustReceiptsAi" type="number" value={record.corporateAndTrust.trustReceiptsAi} onCommit={commitPath} />
                <ProvenanceField label="Voluntary Contributions (Schedule VC)" path="corporateAndTrust.trustVoluntaryVc" type="number" value={record.corporateAndTrust.trustVoluntaryVc} onCommit={commitPath} />
                <ProvenanceField label="Revenue Application (Schedule ER)" path="corporateAndTrust.trustApplicationRevenueEr" type="number" value={record.corporateAndTrust.trustApplicationRevenueEr} onCommit={commitPath} />
                <ProvenanceField label="Capital Application (Schedule EC)" path="corporateAndTrust.trustApplicationCapitalEc" type="number" value={record.corporateAndTrust.trustApplicationCapitalEc} onCommit={commitPath} />
                <ProvenanceField label="Accumulation Form 10 (Schedule I)" path="corporateAndTrust.trustAccumulationForm10" type="number" value={record.corporateAndTrust.trustAccumulationForm10} onCommit={commitPath} />
                <ProvenanceField label="Anonymous 115BBC / Specified 115BBI" path="corporateAndTrust.specifiedIncome115BBI" type="number" value={record.corporateAndTrust.specifiedIncome115BBI} onCommit={commitPath} />
              </>
            )}
          </div>

          {(activeSheetId === 'sh_1' || activeSheetId === 'sh_2' || activeSheetId === 'sh') && (
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="font-bold">Shareholding Rows ({shRows.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateRecord((d) => {
                      const target = activeSheetId === 'sh_2' ? d.corporateAndTrust.shareholdersSh2 : d.corporateAndTrust.shareholdersSh1;
                      target.push({
                        id: `sh-${uid()}`,
                        name: '',
                        panOrPassport: '',
                        category: 'Promoter',
                        faceValuePerShare: 0,
                        numberOfShares: 0,
                        amountPaidUp: 0,
                      });
                    }, 'Added blank shareholder row')
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Shareholder</span>
                </button>
              </div>
              {shRows.map((sh: CanonicalShareholderRow, idx: number) => (
                <div key={sh.id} className="grid grid-cols-1 md:grid-cols-4 gap-2 p-2 rounded border border-slate-200">
                  <input type="text" value={sh.name} onChange={(e) => mutateRecord((d) => { (activeSheetId === 'sh_2' ? d.corporateAndTrust.shareholdersSh2 : d.corporateAndTrust.shareholdersSh1)[idx].name = e.target.value; }, 'Updated shareholder')} className="border border-slate-300 rounded px-2 py-1" />
                  <input type="text" value={sh.panOrPassport} onChange={(e) => mutateRecord((d) => { (activeSheetId === 'sh_2' ? d.corporateAndTrust.shareholdersSh2 : d.corporateAndTrust.shareholdersSh1)[idx].panOrPassport = e.target.value.toUpperCase(); }, 'Updated shareholder PAN')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                  <input type="number" value={sh.numberOfShares} onChange={(e) => mutateRecord((d) => { (activeSheetId === 'sh_2' ? d.corporateAndTrust.shareholdersSh2 : d.corporateAndTrust.shareholdersSh1)[idx].numberOfShares = Number(e.target.value) || 0; }, 'Updated shares')} className="border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                  <input type="number" value={sh.amountPaidUp} onChange={(e) => mutateRecord((d) => { (activeSheetId === 'sh_2' ? d.corporateAndTrust.shareholdersSh2 : d.corporateAndTrust.shareholdersSh1)[idx].amountPaidUp = Number(e.target.value) || 0; }, 'Updated paid-up')} className="border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // 13. TAXES PAID (TDS / TCS / IT / ESOP / FD)
    if (activeSheetId === 'tds' || activeSheetId === 'tcs' || activeSheetId === 'it' || activeSheetId === 'esop' || activeSheetId === 'fd') {
      return (
        <div className="space-y-4 text-xs">
          {activeSheetId === 'esop' && (
            <ProvenanceField label="Deferred ESOP Tax u/s 80-IAC" path="corporateAndTrust.esopTaxDeferred" type="number" value={record.corporateAndTrust.esopTaxDeferred} onCommit={commitPath} />
          )}

          {(activeSheetId === 'tds' || activeSheetId === 'fd') && (
            <div className="space-y-2">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <span className="font-bold">Schedule TDS Credits ({record.tdsRows.length} entries)</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setShowPasteBox(showPasteBox === 'tds' ? null : 'tds')} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 font-semibold cursor-pointer">
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste Rows</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutateRecord((d) => {
                        d.tdsRows.push({
                          id: `tds-${uid()}`,
                          tan: '',
                          deductorName: '',
                          section: '194J',
                          headOfIncome: 'Other Sources',
                          grossReceipt: 0,
                          tdsDeducted: 0,
                          tdsClaimedThisYear: 0,
                          unclaimedBroughtForward: 0,
                          source: 'manual',
                        });
                      }, 'Added TDS credit row')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add TDS Row</span>
                  </button>
                </div>
              </div>
              {showPasteBox === 'tds' && (
                <div className="p-2.5 rounded border border-slate-200 bg-slate-50 space-y-2">
                  <div className="text-[11px] text-slate-600">Paste columns: TAN, Deductor Name, Section, Gross Receipt, Tax Deducted, Tax Claimed</div>
                  <textarea rows={3} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className="w-full border border-slate-300 rounded p-2 font-mono text-xs bg-white" />
                  <button type="button" onClick={() => handlePasteRows('tds')} className="px-3 py-1 rounded bg-[#881337] text-white font-bold cursor-pointer">Import TDS</button>
                </div>
              )}
              {record.tdsRows.map((row: ScheduleTdsCreditRow, idx: number) => (
                <div key={row.id} className="grid grid-cols-1 md:grid-cols-6 gap-2 p-2 rounded border border-slate-200">
                  <input type="text" placeholder="TAN" value={row.tan} onChange={(e) => mutateRecord((d) => { d.tdsRows[idx].tan = e.target.value.toUpperCase(); }, 'Updated TDS TAN')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                  <input type="text" placeholder="Deductor Name" value={row.deductorName} onChange={(e) => mutateRecord((d) => { d.tdsRows[idx].deductorName = e.target.value; }, 'Updated Deductor')} className="border border-slate-300 rounded px-2 py-1" />
                  <input type="text" placeholder="Sec" value={row.section} onChange={(e) => mutateRecord((d) => { d.tdsRows[idx].section = e.target.value; }, 'Updated TDS section')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                  <input type="number" placeholder="Gross" value={row.grossReceipt} onChange={(e) => mutateRecord((d) => { d.tdsRows[idx].grossReceipt = Number(e.target.value) || 0; }, 'Updated TDS gross')} className="border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                  <input type="number" placeholder="Deducted" value={row.tdsDeducted} onChange={(e) => mutateRecord((d) => { d.tdsRows[idx].tdsDeducted = Number(e.target.value) || 0; }, 'Updated TDS deducted')} className="border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                  <div className="flex items-center gap-1">
                    <input type="number" placeholder="Claimed" value={row.tdsClaimedThisYear} onChange={(e) => mutateRecord((d) => { d.tdsRows[idx].tdsClaimedThisYear = Number(e.target.value) || 0; }, 'Updated TDS claimed')} className="w-full border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                    <button type="button" onClick={() => mutateRecord((d) => { d.tdsRows.splice(idx, 1); }, 'Removed TDS row')} className="text-rose-700 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeSheetId === 'tcs' && (
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold">Schedule TCS Credits ({record.tcsRows.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateRecord((d) => {
                      d.tcsRows.push({
                        id: `tcs-${uid()}`,
                        tan: '',
                        collectorName: '',
                        section: '206C(1H)',
                        grossCollection: 0,
                        tcsCollected: 0,
                        tcsClaimedThisYear: 0,
                        source: 'manual',
                      });
                    }, 'Added TCS row')
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add TCS Row</span>
                </button>
              </div>
              {record.tcsRows.map((row: ScheduleTcsCreditRow, idx: number) => (
                <div key={row.id} className="grid grid-cols-1 md:grid-cols-5 gap-2 p-2 rounded border border-slate-200">
                  <input type="text" placeholder="TAN" value={row.tan} onChange={(e) => mutateRecord((d) => { d.tcsRows[idx].tan = e.target.value.toUpperCase(); }, 'Updated TCS TAN')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                  <input type="text" placeholder="Collector Name" value={row.collectorName} onChange={(e) => mutateRecord((d) => { d.tcsRows[idx].collectorName = e.target.value; }, 'Updated TCS Collector')} className="border border-slate-300 rounded px-2 py-1" />
                  <input type="number" placeholder="Collected" value={row.tcsCollected} onChange={(e) => mutateRecord((d) => { d.tcsRows[idx].tcsCollected = Number(e.target.value) || 0; }, 'Updated TCS collected')} className="border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                  <input type="number" placeholder="Claimed" value={row.tcsClaimedThisYear} onChange={(e) => mutateRecord((d) => { d.tcsRows[idx].tcsClaimedThisYear = Number(e.target.value) || 0; }, 'Updated TCS claimed')} className="border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                  <button type="button" onClick={() => mutateRecord((d) => { d.tcsRows.splice(idx, 1); }, 'Removed TCS row')} className="text-rose-700 justify-self-end cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          )}

          {activeSheetId === 'it' && (
            <div className="space-y-2">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <span className="font-bold">Schedule IT — Challan 280 Advance &amp; Self-Assessment Tax ({record.advanceAndSelfTaxRows.length})</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setShowPasteBox(showPasteBox === 'it' ? null : 'it')} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 font-semibold cursor-pointer">
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste Challans</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutateRecord((d) => {
                        d.advanceAndSelfTaxRows.push({
                          id: `it-${uid()}`,
                          bsrCode: '',
                          dateOfDeposit: '',
                          challanSerialNo: '',
                          amount: 0,
                          source: 'manual',
                        });
                      }, 'Added Challan 280 row')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Challan</span>
                  </button>
                </div>
              </div>
              {showPasteBox === 'it' && (
                <div className="p-2.5 rounded border border-slate-200 bg-slate-50 space-y-2">
                  <div className="text-[11px] text-slate-600">Paste columns: BSR Code (7 digits), Date (YYYY-MM-DD), Serial No, Amount</div>
                  <textarea rows={3} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className="w-full border border-slate-300 rounded p-2 font-mono text-xs bg-white" />
                  <button type="button" onClick={() => handlePasteRows('it')} className="px-3 py-1 rounded bg-[#881337] text-white font-bold cursor-pointer">Import Challans</button>
                </div>
              )}
              {record.advanceAndSelfTaxRows.map((row: ScheduleAdvanceTaxRow, idx: number) => (
                <div key={row.id} className="grid grid-cols-1 md:grid-cols-5 gap-2 p-2 rounded border border-slate-200">
                  <input type="text" placeholder="BSR Code (7 digits)" value={row.bsrCode} onChange={(e) => mutateRecord((d) => { d.advanceAndSelfTaxRows[idx].bsrCode = e.target.value; }, 'Updated BSR code')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                  <input type="date" value={row.dateOfDeposit} onChange={(e) => mutateRecord((d) => { d.advanceAndSelfTaxRows[idx].dateOfDeposit = e.target.value; }, 'Updated Deposit date')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                  <input type="text" placeholder="Challan Serial" value={row.challanSerialNo} onChange={(e) => mutateRecord((d) => { d.advanceAndSelfTaxRows[idx].challanSerialNo = e.target.value; }, 'Updated Challan serial')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                  <input type="number" placeholder="Amount" value={row.amount} onChange={(e) => mutateRecord((d) => { d.advanceAndSelfTaxRows[idx].amount = Number(e.target.value) || 0; }, 'Updated Challan amount')} className="border border-slate-300 rounded px-2 py-1 font-mono text-right" />
                  <button type="button" onClick={() => mutateRecord((d) => { d.advanceAndSelfTaxRows.splice(idx, 1); }, 'Removed Challan row')} className="text-rose-700 justify-self-end cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // 14. TAX COMPUTATION READ-ONLY SUMMARY (Part B TI-TTI / Tax / TaxCalc / Part B ATI)
    if (
      activeSheetId === 'part_b_ti_tti' ||
      activeSheetId === 'part_b_ati' ||
      activeSheetId === 'tax_calculated' ||
      activeSheetId === 'taxcalc' ||
      activeSheetId === 'tax'
    ) {
      const lines = [
        ['1. Income under the head Salaries (Net after Std Ded)', computed.netSalary],
        ['2. Income from House Property', computed.hpNetIncome],
        ['3. Profits & Gains of Business or Profession', computed.pgbpNetIncome],
        ['4. Capital Gains (STCG + LTCG)', computed.cgNetIncome],
        ['5. Income from Other Sources', computed.osNetIncome],
        ['6. Gross Total Income (After CYLA/BFLA)', computed.grossTotalIncome],
        ['7. Less: Deductions under Chapter VI-A', computed.deductionsViaTotal],
        ['8. Total Taxable Income (Rounded u/s 288A)', computed.totalIncome],
        ['9. Tax on Normal Slab / Corporate Income', computed.normalTax],
        ['10. Tax on Special Rate Incomes (111A/112A/112/115BBH)', computed.specialRateTax],
        ['11. Less: Rebate u/s 87A', -computed.rebate87A],
        ['12. Surcharge', computed.surcharge],
        ['13. Health & Education Cess @ 4%', computed.cess],
        ['14. Total Tax Liability (incl. 140B if any)', computed.totalTaxLiability],
        ['15. Less: Total Taxes Paid (TDS + TCS + Advance/SA)', -computed.totalTaxesPaid],
        [computed.netPayableOrRefund >= 0 ? '16. Net Self-Assessment Tax Payable' : '16. Net Refund Receivable', Math.abs(computed.netPayableOrRefund)],
      ] as Array<[string, number]>;

      return (
        <div className="space-y-3 text-xs">
          <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700">
            Read-only statutory engine output ({computed.citationSummary}). Values automatically recompute as schedules change.
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Part B-TI / Part B-TTI Statutory Line Item</th>
                  <th className="py-2 px-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {lines.map(([label, val], idx) => (
                  <tr
                    key={label}
                    className={
                      idx === 7 || idx === 13 || idx === 15
                        ? 'font-bold bg-slate-50/70 dark:bg-slate-800/40 text-[#0f2145] dark:text-slate-100'
                        : ''
                    }
                  >
                    <td className="py-2 px-3">{label}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      ₹ {Math.round(val).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // 15. BANK ACCOUNTS & VERIFICATION
    if (activeSheetId === 'taxes_paid_verif' || activeSheetId === 'verification') {
      return (
        <div className="space-y-5 text-xs">
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-bold">Bank Accounts for Refund / Direct Credit ({record.bankAccounts.length})</span>
              <button
                type="button"
                onClick={() =>
                  mutateRecord((d) => {
                    d.bankAccounts.push({
                      id: `bk-${uid()}`,
                      ifsc: '',
                      bankName: '',
                      accountNumber: '',
                      accountType: 'Savings',
                      useForRefund: d.bankAccounts.length === 0,
                      source: 'manual',
                    });
                  }, 'Added blank Bank Account row')
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Bank Account</span>
              </button>
            </div>
            {record.bankAccounts.map((bk: CanonicalBankAccountItem, idx: number) => (
              <div key={bk.id} className="grid grid-cols-1 md:grid-cols-5 gap-2 p-2.5 rounded-lg border border-slate-200">
                <input type="text" placeholder="IFSC (11-char)" value={bk.ifsc} onChange={(e) => mutateRecord((d) => { d.bankAccounts[idx].ifsc = e.target.value.toUpperCase(); }, 'Updated IFSC')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                <input type="text" placeholder="Bank Name" value={bk.bankName} onChange={(e) => mutateRecord((d) => { d.bankAccounts[idx].bankName = e.target.value; }, 'Updated Bank')} className="border border-slate-300 rounded px-2 py-1" />
                <input type="text" placeholder="Account Number" value={bk.accountNumber} onChange={(e) => mutateRecord((d) => { d.bankAccounts[idx].accountNumber = e.target.value; }, 'Updated Account No.')} className="border border-slate-300 rounded px-2 py-1 font-mono" />
                <label className="flex items-center gap-1.5 px-2">
                  <input type="checkbox" checked={bk.useForRefund} onChange={(e) => mutateRecord((d) => { d.bankAccounts[idx].useForRefund = e.target.checked; }, 'Toggled Refund Account')} />
                  <span>Nominate Refund</span>
                </label>
                <button type="button" onClick={() => mutateRecord((d) => { d.bankAccounts.splice(idx, 1); }, 'Removed Bank Account')} className="text-rose-700 justify-self-end cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="font-bold">Solemn Verification Block</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <ProvenanceField label="Assessee / Signatory Full Name *" path="verification.assesseeFullName" value={record.verification.assesseeFullName} onCommit={commitPath} />
              <ProvenanceField label="Father / Managing Signatory Name" path="verification.fatherOrRepName" value={record.verification.fatherOrRepName} onCommit={commitPath} />
              <ProvenanceField
                label="Capacity"
                path="verification.capacity"
                type="select"
                options={[
                  { value: 'Self', label: 'Self' },
                  { value: 'Representative', label: 'Representative Assessee' },
                  { value: 'Karta', label: 'Karta (HUF)' },
                  { value: 'Partner', label: 'Managing Partner' },
                  { value: 'Managing Director', label: 'Managing Director' },
                  { value: 'Authorised Signatory', label: 'Authorised Signatory' },
                ]}
                value={record.verification.capacity}
                onCommit={commitPath}
              />
              <ProvenanceField
                label="Verifier PAN *"
                path="verification.verifierPan"
                value={record.verification.verifierPan}
                onCommit={(p, l, v, r) => commitPath(p, l, String(v).toUpperCase(), r)}
              />
              <ProvenanceField label="Place of Verification *" path="verification.place" value={record.verification.place} onCommit={commitPath} />
              <ProvenanceField label="Verification Date" path="verification.date" type="date" value={record.verification.date} onCommit={commitPath} />
            </div>
          </div>
        </div>
      );
    }

    // 16. SUMMARY SHEET (Review, Rules, Export JSON & Editable Word)
    const valSummary = evaluateReturnValidationRules(record, computed);
    return (
      <div className="space-y-4 text-xs">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
          <div className="font-bold text-sm text-[#0f2145] dark:text-slate-100">
            Filing Readiness &amp; Export Packet Summary — {record.formType} (AY {record.ay})
          </div>
          <div className="text-slate-600 dark:text-slate-300">
            Review Status: <strong>{record.reviewStatus}</strong>
            <span className="mx-1.5">·</span>
            Category A Blocking Errors: <strong className={valSummary.blockingErrors.length > 0 ? 'text-rose-700' : 'text-emerald-700'}>{valSummary.blockingErrors.length}</strong>
            <span className="mx-1.5">·</span>
            Category B/D Warnings: <strong>{valSummary.defectWarnings.length + valSummary.disallowanceWarnings.length}</strong>
          </div>
          {spec.isProvisionalSchema && (
            <div className="p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900">
              <strong>Provisional Schema Notice:</strong> {spec.provisionalNote}
            </div>
          )}
          <div className="pt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onDownloadJson}
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
            >
              Export Official CBDT JSON
            </button>
            <button
              type="button"
              onClick={onDownloadWord}
              className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              Download Editable Word (.docx)
            </button>
            <button
              type="button"
              onClick={() => onOpenRulesModal('rules')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 font-semibold cursor-pointer"
            >
              Inspect Validation Coverage ({valSummary.portalGapCount} Portal-Only Gaps)
            </button>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
          <div className="font-bold text-slate-800 dark:text-slate-100">
            Archived Upload Index (SHA-256)
          </div>
          {record.uploadArchives.length === 0 ? (
            <div className="text-slate-500">No prefill or schedule files uploaded into this return yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {record.uploadArchives.map((u) => (
                <div key={u.id} className="py-1.5 flex flex-wrap justify-between gap-2 font-mono text-[11px]">
                  <span>{u.fileName} ({u.format} · {u.detectedForm})</span>
                  <span className="text-slate-500">{u.sha256.slice(0, 16)}... · {u.fieldsFilled} fields</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
      {headerCard}

      {inlineImportMsg && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{inlineImportMsg}</span>
        </div>
      )}

      <SheetValidationBanner
        record={record}
        computed={computed}
        sheetName={sheetDef.utilityName}
      />

      {renderSheetBody()}
    </section>
  );
};
