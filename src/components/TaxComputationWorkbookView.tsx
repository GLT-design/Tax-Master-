import React, { useMemo, useState, useEffect } from 'react';
import {
  AppState,
  FieldProvenanceDetail,
  ItrPrefillSource,
  ProvenanceColorCode,
  SuiteId,
  TaxComputationRecord,
} from '../types';
import {
  computeMasterTaxWorkbook,
  createDefaultMasterWorkbookInput,
  EVIDENCE_CHECKLIST_ITEMS,
  MASTER_ENTITY_RULES,
  MASTER_ENTITY_TYPES,
  MasterEntityType,
  MasterResidentialStatus,
  MasterWorkbookInput,
  masterWorkbookToTaxComputationRecord,
  StatutoryRateConfigCard,
  TraceableLineRow,
} from '../utils/masterTaxWorkbookEngine';
import {
  exportMasterWorkbookAsCsv,
  exportMasterWorkbookAsExcel,
  exportMasterWorkbookAsJpeg,
  exportMasterWorkbookAsJson,
  exportMasterWorkbookAsPdf,
} from '../utils/masterWorkbookExport';
import {
  hydrateMasterWorkbookFromDocIntel,
  REFERENCE_WORKBOOK_SHEETS,
} from '../utils/taxWorkbookReferenceCatalog';
import {
  ReferenceSheetId,
  TaxComputationReferenceSheetsView,
} from './tax/TaxComputationReferenceSheetsView';
import { useUiFeedback } from './UiFeedback';
import { TaxWorkbookSupplementalSchedules } from './tax/TaxWorkbookSupplementalSchedules';
import { getAuraCardProps } from '../utils/aura3d';
import {
  FieldProvenanceLegendBar,
  ProvenanceFieldBadge,
  ProvenanceInspectorModal,
} from './shared/ProvenanceFieldBadge';
import {
  AlertTriangle,
  ArrowDown,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Download,
  FileCheck2,
  FileJson,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Info,
  Landmark,
  Layers,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Scale,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
  Users,
} from 'lucide-react';

interface TaxComputationWorkbookViewProps {
  state: AppState;
  onSaveComputation: (comp: TaxComputationRecord) => void;
  onNavigateInternalTab?: (tab: string) => void;
  onNavigateSuite?: (suiteId: SuiteId, subTab?: string) => void;
  onOpenFormStudio?: () => void;
  initialSubView?: WorkbookSubView;
}

type WorkbookSubView = 'page1' | 'page2' | 'working_paper' | 'workflow' | 'rate_engine' | 'schedules_2025';

const fmtInr = (val: number | null | undefined): string => {
  if (val === null || val === undefined) return '—';
  const rounded = Math.round(val);
  const absStr = Math.abs(rounded).toLocaleString('en-IN');
  return rounded < 0 ? `(₹ ${absStr})` : `₹ ${absStr}`;
};

export const TaxComputationWorkbookView: React.FC<TaxComputationWorkbookViewProps> = ({
  state,
  onSaveComputation,
  onNavigateInternalTab,
  onNavigateSuite,
  onOpenFormStudio,
  initialSubView,
}) => {
  const { notify } = useUiFeedback();
  const clients = state.clients || [];
  const taxComputations = state.taxComputations || [];

  const [subView, setSubView] = useState<WorkbookSubView>(initialSubView || 'page1');
  const [workbookMode, setWorkbookMode] = useState<'working' | 'reference'>('working');
  const [activeRefSheet, setActiveRefSheet] = useState<ReferenceSheetId>('ref_dashboard');
  const [sourceTags, setSourceTags] = useState<Record<string, ItrPrefillSource>>({});
  const [editOtherSourcesInWp, setEditOtherSourcesInWp] = useState<boolean>(true);
  const [editLossSetOffInWp, setEditLossSetOffInWp] = useState<boolean>(true);
  const [editDeductionsInWp, setEditDeductionsInWp] = useState<boolean>(true);
  const [editCreditsInWp, setEditCreditsInWp] = useState<boolean>(true);

  useEffect(() => {
    if (initialSubView) {
      setSubView(initialSubView);
      setWorkbookMode('working');
    }
  }, [initialSubView]);

  const [selectedClientCode, setSelectedClientCode] = useState<string>(
    state.ui.client || clients[0]?.code || ''
  );
  const [traceRowId, setTraceRowId] = useState<string | null>(null);
  const [manualEditedKeys, setManualEditedKeys] = useState<Record<string, boolean>>({});
  const [inspectedProvenance, setInspectedProvenance] = useState<FieldProvenanceDetail | null>(null);
  const [workflowEntityFocus, setWorkflowEntityFocus] = useState<MasterEntityType>('Individual');
  const [customRateOverride, setCustomRateOverride] =
    useState<Partial<StatutoryRateConfigCard> | null>(null);

  const activeClient = useMemo(
    () => clients.find((c) => c.code === selectedClientCode) || null,
    [clients, selectedClientCode]
  );

  const matchingSavedComp = useMemo(
    () =>
      taxComputations.find(
        (c) => c.code === selectedClientCode && c.fy === state.ui.fy
      ) || null,
    [taxComputations, selectedClientCode, state.ui.fy]
  );

  const tdsCreditSumForClient = useMemo(() => {
    if (!selectedClientCode) return undefined;
    const sum = (state.records || [])
      .filter((r) => r.code === selectedClientCode && r.fy === state.ui.fy)
      .reduce((acc, r) => acc + (parseFloat(String(r.x?.amt || '0')) || 0), 0);
    return sum > 0 ? Math.round(sum) : undefined;
  }, [state.records, selectedClientCode, state.ui.fy]);

  const buildHydratedInput = (code: string, prevPrep?: string, prevRev?: string): MasterWorkbookInput => {
    const hydration = hydrateMasterWorkbookFromDocIntel(state, code, state.ui.fy);
    setSourceTags(hydration.sourceFieldTags);
    return {
      ...hydration.input,
      preparedBy: prevPrep ?? hydration.input.preparedBy,
      reviewedBy: prevRev ?? hydration.input.reviewedBy,
    };
  };

  const [wbInput, setWbInput] = useState<MasterWorkbookInput>(() => {
    const initCode = state.ui.client || clients[0]?.code || '';
    const hydration = hydrateMasterWorkbookFromDocIntel(state, initCode, state.ui.fy);
    return hydration.input;
  });

  // Sync automatically when user switches header Client or FY/TY
  useEffect(() => {
    if (state.ui.client && state.ui.client !== selectedClientCode) {
      setSelectedClientCode(state.ui.client);
    }
  }, [state.ui.client]);

  const reloadFromClientAndYear = (code: string) => {
    setWbInput(buildHydratedInput(code, wbInput.preparedBy, wbInput.reviewedBy));
  };

  const handleSyncFromDocIntel = () => {
    const hydration = hydrateMasterWorkbookFromDocIntel(state, selectedClientCode, state.ui.fy);
    setWbInput({
      ...hydration.input,
      preparedBy: wbInput.preparedBy || hydration.input.preparedBy,
      reviewedBy: wbInput.reviewedBy || hydration.input.reviewedBy,
    });
    setSourceTags(hydration.sourceFieldTags);
    notify(
      hydration.hydratedRecordsCount > 0 || hydration.syncedSources.length > 0
        ? `Hydrated from ${hydration.hydratedRecordsCount} Doc Intel / ${hydration.syncedSources.join(', ') || 'Practice Registers'}.`
        : 'No additional Document Intelligence / Challan 280 records matched this client & FY.',
      hydration.hydratedRecordsCount > 0 || hydration.syncedSources.length > 0 ? 'success' : 'info'
    );
  };

  useEffect(() => {
    const hydration = hydrateMasterWorkbookFromDocIntel(state, selectedClientCode, state.ui.fy);
    setSourceTags(hydration.sourceFieldTags);
    setWbInput((prev) => ({
      ...hydration.input,
      preparedBy: prev.preparedBy,
      reviewedBy: prev.reviewedBy,
    }));
  }, [
    selectedClientCode,
    matchingSavedComp?.id,
    matchingSavedComp?.updatedAt,
    activeClient?.updatedAt,
    state.ui.fy,
    state.ui.ty,
    state.ui.yearMode,
    tdsCreditSumForClient,
    state.documentIntelligenceRecords?.length,
    state.itChallans280?.length,
  ]);

  const workbook = useMemo(
    () => computeMasterTaxWorkbook(wbInput, customRateOverride),
    [wbInput, customRateOverride]
  );

  // Sync selected entity into Workflow Entity showcase
  useEffect(() => {
    setWorkflowEntityFocus(wbInput.entityType);
  }, [wbInput.entityType]);

  const updateNestedNumeric = (editableKey: string, num: number) => {
    const [group, field] = editableKey.split('.');
    setManualEditedKeys((prev) => ({ ...prev, [editableKey]: true }));
    setWbInput((prev) => {
      const currentSection = (prev as unknown as Record<string, Record<string, unknown>>)[group];
      if (!currentSection) return prev;
      return {
        ...prev,
        [group]: {
          ...currentSection,
          [field]: num,
        },
      };
    });
  };

  const clientDocProvenanceLookup = useMemo(() => {
    const map: Record<string, FieldProvenanceDetail> = {};
    const docs = (state.documentIntelligenceRecords || []).filter(
      (d) =>
        (!selectedClientCode || d.clientCode === selectedClientCode) &&
        (!d.fy || d.fy === state.ui.fy)
    );
    for (const d of docs) {
      if (d.fieldProvenance) {
        Object.entries(d.fieldProvenance).forEach(([k, v]) => {
          if (!map[k]) map[k] = v;
        });
      }
    }
    return map;
  }, [state.documentIntelligenceRecords, selectedClientCode, state.ui.fy]);

  const resolveRowProvenance = (r: TraceableLineRow): FieldProvenanceDetail => {
    const k = r.editableKey || '';
    const isManual = k ? Boolean(manualEditedKeys[k]) : false;
    const tag = k ? sourceTags[k] : undefined;

    const mapEditableToDocField = (ek: string): string | null => {
      if (ek.startsWith('salary.')) return 'salaryIncome';
      if (ek.startsWith('hp.')) return 'housePropertyIncome';
      if (ek.startsWith('pgbp.')) return 'businessIncome';
      if (ek.startsWith('cg.')) return 'capitalGainsIncome';
      if (ek.startsWith('os.interest')) return 'interestIncome';
      if (ek.startsWith('os.dividend')) return 'dividendIncome';
      if (ek.startsWith('os.')) return 'otherSourcesIncome';
      if (ek.startsWith('deductions.')) return 'chapterViaDeductions';
      if (ek.includes('tds')) return 'tdsAmount';
      if (ek.includes('tcs')) return 'tcsAmount';
      if (ek.includes('advanceTax') || ek.includes('selfAssessment')) return 'advanceSelfTax';
      return null;
    };

    const docProvKey = k ? mapEditableToDocField(k) : null;
    const matchedDocProv = docProvKey ? clientDocProvenanceLookup[docProvKey] : undefined;

    if (isManual) {
      const val = readNestedNumeric(k);
      return {
        fieldPath: k,
        fieldLabel: r.label,
        colorCode: 'YELLOW',
        sourceType: 'Manual User Entry',
        extractedValue: val,
        displayValue: fmtInr(val),
        originalFileName: matchedDocProv?.originalFileName,
        destinationModule: `Tax Computation Workbook · ${r.sectionRef}`,
        approvalStatus: 'Manual Override',
        confidenceNote: 'Edited directly by practitioner inside Tax Computation Workbook.',
      };
    }

    if (matchedDocProv && tag) {
      return {
        ...matchedDocProv,
        fieldLabel: r.label,
        destinationModule: `Tax Computation Workbook · ${r.sectionRef}`,
      };
    }

    if (tag) {
      const val = k ? readNestedNumeric(k) : r.amount;
      return {
        fieldPath: k || r.id,
        fieldLabel: r.label,
        colorCode: 'BLUE',
        sourceType: 'Imported Document',
        extractedValue: val ?? null,
        displayValue: fmtInr(val),
        originalDescription: `Hydrated from ${tag}`,
        destinationModule: `Tax Computation Workbook · ${r.sectionRef}`,
        approvalStatus: 'Hydrated from Registered Source',
      };
    }

    if (r.editableKey) {
      const val = readNestedNumeric(r.editableKey);
      const color: ProvenanceColorCode = val !== 0 ? 'YELLOW' : 'GREY';
      return {
        fieldPath: r.editableKey,
        fieldLabel: r.label,
        colorCode: color,
        sourceType: color === 'YELLOW' ? 'Manual User Entry' : 'Not Available',
        extractedValue: val,
        displayValue: val !== 0 ? fmtInr(val) : 'Not Available',
        destinationModule: `Tax Computation Workbook · ${r.sectionRef}`,
        approvalStatus: color === 'YELLOW' ? 'Workbook Entry' : 'Not Supplied',
      };
    }

    const amt = r.amount;
    if (amt === null || amt === undefined) {
      return {
        fieldPath: r.id,
        fieldLabel: r.label,
        colorCode: 'GREY',
        sourceType: 'Not Available',
        extractedValue: null,
        displayValue: 'Not Available',
        destinationModule: `Tax Computation Workbook · ${r.sectionRef}`,
      };
    }

    return {
      fieldPath: r.id,
      fieldLabel: r.label,
      colorCode: 'GREEN',
      sourceType: 'System Formula',
      extractedValue: amt,
      displayValue: fmtInr(amt),
      formula: r.formulaTrace,
      evaluatedValue: fmtInr(amt),
      destinationModule: `Tax Computation Workbook · ${r.sectionRef}`,
      approvalStatus: 'System Computed',
    };
  };

  const readNestedNumeric = (editableKey?: string): number => {
    if (!editableKey) return 0;
    const [group, field] = editableKey.split('.');
    const currentSection = (wbInput as unknown as Record<string, Record<string, unknown>>)[group];
    const v = currentSection?.[field];
    return typeof v === 'number' ? v : 0;
  };

  const handleSaveToRegister = () => {
    const rec = masterWorkbookToTaxComputationRecord(workbook, matchingSavedComp?.id);
    onSaveComputation(rec);
    notify(
      `Saved ${wbInput.entityType} computation (${workbook.recommendedItr}) for ${wbInput.assesseeName}.`,
      'success'
    );
  };

  const is2025 = workbook.actResolution.governingAct === 'ACT_2025';
  const passCount = workbook.validations.filter((v) => v.status === 'Pass').length;

  const renderHeadBox = (
    boxTitle: string,
    rows: TraceableLineRow[],
    extraToolbar?: React.ReactNode
  ) => (
    <div className="bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden shadow-xs flex flex-col">
      <div className="bg-[#0b3266] text-white px-3 py-2 flex items-center justify-between gap-2">
        <span className="font-bold text-xs tracking-wide uppercase">{boxTitle}</span>
        {extraToolbar}
      </div>
      <div className="grid grid-cols-12 bg-[#e7f1fb] dark:bg-slate-800 border-b border-[#9bb5d3] dark:border-slate-700 text-[11px] font-bold text-[#0b3266] dark:text-slate-200 px-2.5 py-1.5">
        <div className="col-span-8">Particulars</div>
        <div className="col-span-4 text-right">Amount (₹)</div>
      </div>
      <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs flex-1">
        {rows.map((r) => {
          const isTotal = r.rowType === 'total';
          const isSub = r.rowType === 'subtotal';
          const showTrace = traceRowId === r.id;
          return (
            <div key={r.id}>
              <div
                className={`grid grid-cols-12 items-center px-2.5 py-1.5 gap-1.5 ${
                  isTotal
                    ? 'bg-[#dbeafe] dark:bg-[#13294b] font-bold text-[#0b3266] dark:text-white'
                    : isSub
                    ? 'bg-[#f0f6fc] dark:bg-slate-800/70 font-semibold text-slate-900 dark:text-slate-100'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-800 dark:text-slate-200'
                }`}
              >
                <div className="col-span-8 flex items-start gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => setTraceRowId(showTrace ? null : r.id)}
                    title="Inspect statutory citation & formula trace"
                    className="mt-0.5 text-slate-400 hover:text-[#0b3266] dark:hover:text-sky-300 shrink-0 cursor-pointer"
                  >
                    <Info className="w-3 h-3" />
                  </button>
                  <div className="min-w-0">
                    <div className="leading-snug truncate" title={r.label}>
                      {r.label}
                    </div>
                    {r.textValue ? (
                      <div className="text-[10.5px] text-slate-600 dark:text-slate-400 truncate">
                        {r.textValue}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {r.sectionRef}
                      </div>
                    )}
                  </div>
                </div>
                <div className="col-span-4 text-right font-mono tabular-nums flex items-center justify-end gap-1.5">
                  <ProvenanceFieldBadge
                    provenance={resolveRowProvenance(r)}
                    compact
                    onInspect={(p) => setInspectedProvenance(p)}
                  />
                  {r.editableKey ? (
                    <input
                      type="number"
                      aria-label={r.label}
                      value={readNestedNumeric(r.editableKey)}
                      onChange={(e) =>
                        updateNestedNumeric(r.editableKey!, Number(e.target.value) || 0)
                      }
                      className={`w-28 text-right font-mono tabular-nums text-xs px-1.5 py-0.5 rounded border focus:outline-none focus:border-[#0b3266] ${
                        manualEditedKeys[r.editableKey]
                          ? 'border-amber-400 bg-amber-50 text-amber-950 font-semibold'
                          : sourceTags[r.editableKey]
                          ? 'border-blue-400 bg-blue-50/80 dark:bg-blue-950/30 text-blue-950 dark:text-blue-200 font-semibold'
                          : 'border-amber-300 bg-[#fefce8] dark:bg-amber-950/20 text-[#0b3b8c] dark:text-sky-300 font-semibold'
                      }`}
                    />
                  ) : r.amount !== null ? (
                    <span className={r.amount < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-teal-900 dark:text-teal-300'}>
                      {fmtInr(r.amount)}
                    </span>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>
              </div>
              {showTrace && (
                <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800/90 text-[11px] text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-slate-700">
                  <strong>{r.sectionRef}:</strong> {r.formulaTrace}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Persistent Top Configuration & Multi-Format Export Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0b3266] dark:text-white tracking-tight">
              Master Tax Computation Workbook &amp; Compliance Engine
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
              <span>{workbook.actResolution.actTitle}</span>
              <span aria-hidden="true">·</span>
              <span>{workbook.actResolution.yearLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                Entity: <strong className="text-slate-900 dark:text-slate-200">{wbInput.entityType}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Return: <strong className="text-[#0b3266] dark:text-sky-300">{workbook.recommendedItr}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Controls: <strong>{passCount}/{workbook.validations.length}</strong> Passed
              </span>
            </p>
          </div>

          {/* Net Tax Metric + 5 Export Formats + Persist Computation */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Net Tax / Refund:</span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  workbook.page2.activeTaxSummary.netTaxPayableOrRefund >= 0
                    ? 'text-[#0b3266] dark:text-sky-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {workbook.page2.activeTaxSummary.netTaxPayableOrRefund >= 0 ? 'Pay ' : 'Refund '}
                {fmtInr(Math.abs(workbook.page2.activeTaxSummary.netTaxPayableOrRefund))}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                exportMasterWorkbookAsPdf(workbook);
                notify('Exported Master Computation PDF (Page 1 & Page 2).', 'success');
              }}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0b3266] hover:bg-[#0f3f80] text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportMasterWorkbookAsJpeg(workbook);
                notify('Exported Master Working Sheet as JPEG.', 'success');
              }}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold cursor-pointer whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
              <span>JPEG</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportMasterWorkbookAsExcel(workbook);
                notify('Exported Multi-Sheet Excel Workbook (.xlsx).', 'success');
              }}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportMasterWorkbookAsJson(workbook);
                notify('Exported Computation Schema (.json).', 'success');
              }}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportMasterWorkbookAsCsv(workbook);
                notify('Exported Traceable Schedule (.csv).', 'success');
              }}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleSaveToRegister}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e0bc46] text-slate-950 font-bold cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Computation</span>
            </button>
          </div>
        </div>

        {/* Assessee, All 15 Entity Status & Statutory Control Selectors (Full 12-Col Non-Truncating Grid) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 text-xs">
          <label className="lg:col-span-3 flex flex-col gap-1">
            <span className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Load Client Master
            </span>
            <select
              value={selectedClientCode}
              onChange={(e) => {
                setSelectedClientCode(e.target.value);
                reloadFromClientAndYear(e.target.value);
              }}
              className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="">Custom / Draft Working</option>
              {clients.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="lg:col-span-2 flex flex-col gap-1">
            <span className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Entity Status (15)
            </span>
            <select
              value={wbInput.entityType}
              onChange={(e) =>
                setWbInput((prev) => ({
                  ...prev,
                  entityType: e.target.value as MasterEntityType,
                  corporateOpt115BAA: e.target.value === 'Domestic Company',
                  trustRegistered12AB:
                    e.target.value === 'Charitable Trust' ||
                    e.target.value === 'Public Trust' ||
                    e.target.value === 'Religious Trust',
                }))
              }
              className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              {MASTER_ENTITY_TYPES.map((ent) => (
                <option key={ent} value={ent}>
                  {ent}
                </option>
              ))}
            </select>
          </label>

          <label className="lg:col-span-3 flex flex-col gap-1">
            <span className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Residential Status
            </span>
            <select
              value={wbInput.residentialStatus}
              onChange={(e) =>
                setWbInput((prev) => ({
                  ...prev,
                  residentialStatus: e.target.value as MasterResidentialStatus,
                }))
              }
              className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
            >
              <option value="ROR">Resident &amp; Ordinarily Resident (ROR)</option>
              <option value="RNOR">Resident Not Ordinarily Resident (RNOR)</option>
              <option value="NR">Non-Resident (NR)</option>
            </select>
          </label>

          <label className="lg:col-span-2 flex flex-col gap-1">
            <span className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Age Bracket
            </span>
            <select
              value={wbInput.ageCategory}
              onChange={(e) =>
                setWbInput((prev) => ({
                  ...prev,
                  ageCategory: e.target.value as MasterWorkbookInput['ageCategory'],
                }))
              }
              disabled={wbInput.entityType !== 'Individual' && wbInput.entityType !== 'Sole Proprietorship'}
              className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold disabled:opacity-50"
            >
              <option value="Below 60">Individual (&lt; 60 yrs)</option>
              <option value="Senior (60-80)">Senior Citizen (60–80 yrs)</option>
              <option value="Super Senior (80+)">Super Senior (80+ yrs)</option>
            </select>
          </label>

          <label className="lg:col-span-2 flex flex-col gap-1">
            <span className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Tax Regime
            </span>
            <select
              value={wbInput.selectedRegime}
              onChange={(e) =>
                setWbInput((prev) => ({
                  ...prev,
                  selectedRegime: e.target.value as 'New' | 'Old',
                  corporateOpt115BAA:
                    prev.entityType === 'Domestic Company'
                      ? e.target.value === 'New'
                      : prev.corporateOpt115BAA,
                  coopOpt115BAD:
                    prev.entityType === 'Co-operative Society'
                      ? e.target.value === 'New'
                      : prev.coopOpt115BAD,
                }))
              }
              className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-bold"
            >
              <option value="New">
                {is2025 ? 'Default 2025 (Cl. 202)' : 'New (115BAC / 115BAA)'}
              </option>
              <option value="Old">Old / Regular Regime</option>
            </select>
          </label>
        </div>

        {/* Mode Switcher + Source Colour Legend + Sync Action */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => setWorkbookMode('working')}
              className={`px-3 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap transition-colors ${
                workbookMode === 'working'
                  ? 'bg-[#0b3266] text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              Master Working Views (6)
            </button>
            <button
              type="button"
              onClick={() => setWorkbookMode('reference')}
              className={`px-3 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap transition-colors ${
                workbookMode === 'reference'
                  ? 'bg-[#0b3266] text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              9-Sheet Reference Workbook (Excel Parity)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <FieldProvenanceLegendBar />
            <button
              type="button"
              onClick={handleSyncFromDocIntel}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Sync Doc Intel / 26AS / Challans</span>
            </button>
          </div>
        </div>

        {/* Single-Row Balanced Tab Strip (No Uneven Wrapping) */}
        {workbookMode === 'working' ? (
          <div
            role="tablist"
            aria-label="Master Tax Workbook Sections"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs"
          >
            {[
              { id: 'page1' as WorkbookSubView, label: '1. Five Heads', icon: <Layers className="w-3.5 h-3.5" /> },
              { id: 'page2' as WorkbookSubView, label: '2. Deductions & Tax', icon: <Calculator className="w-3.5 h-3.5" /> },
              { id: 'working_paper' as WorkbookSubView, label: '3. Working Paper', icon: <FileText className="w-3.5 h-3.5" /> },
              { id: 'schedules_2025' as WorkbookSubView, label: '4. Schedules', icon: <Landmark className="w-3.5 h-3.5" /> },
              { id: 'workflow' as WorkbookSubView, label: '5. Tax Workflow', icon: <GitBranch className="w-3.5 h-3.5" /> },
              { id: 'rate_engine' as WorkbookSubView, label: '6. Rate Engine', icon: <Sliders className="w-3.5 h-3.5" /> },
            ].map((tab) => {
              const isTabActive = subView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isTabActive}
                  onClick={() => setSubView(tab.id)}
                  className={`min-h-[34px] w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    isTabActive
                      ? 'bg-[#0b3266] text-white shadow-xs'
                      : 'bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70'
                  }`}
                >
                  <span className="shrink-0">{tab.icon}</span>
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            role="tablist"
            aria-label="9-Sheet Reference Workbook Tabs"
            className="grid grid-cols-3 lg:grid-cols-9 gap-1 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-[11px]"
          >
            {REFERENCE_WORKBOOK_SHEETS.map((sheet) => {
              const active = activeRefSheet === sheet.id;
              return (
                <button
                  key={sheet.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveRefSheet(sheet.id)}
                  className={`min-h-[32px] w-full px-2 py-1 rounded-lg font-bold cursor-pointer transition-colors whitespace-nowrap truncate ${
                    active
                      ? 'bg-[#0b3266] text-white shadow-xs'
                      : 'bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70'
                  }`}
                >
                  {sheet.shortLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ==================== 9-SHEET REFERENCE WORKBOOK VIEW ==================== */}
      {workbookMode === 'reference' && (
        <TaxComputationReferenceSheetsView
          activeSheet={activeRefSheet}
          wbInput={wbInput}
          workbook={workbook}
          sourceTags={sourceTags}
          setWbInput={setWbInput}
        />
      )}

      {/* ==================== VIEW 1: PAGE 1 MASTER WORKING SHEET ==================== */}
      {workbookMode === 'working' && subView === 'page1' && (
        <div
          {...getAuraCardProps(2, -1)}
          className="aura-suite-card backdrop-blur-md bg-[#f4f8fd]/95 dark:bg-slate-950/95 border-2 border-[#6b91bc] dark:border-slate-700 rounded-xl overflow-hidden shadow-xs"
        >
          {/* Official Page 1 Navy Banner */}
          <div className="bg-[#0b3266] text-white text-center py-2.5 px-4 font-bold tracking-wide text-sm md:text-base">
            INDIAN INCOME-TAX COMPUTATION – MASTER WORKING | PAGE 1: FIVE HEADS OF INCOME
          </div>

          {/* 4-Panel Metadata Header Strip */}
          <div className="grid grid-cols-1 md:grid-cols-12 border-b border-[#89a8c9] dark:border-slate-700 bg-[#edf4fc] dark:bg-slate-900 text-xs">
            <div className="md:col-span-3 p-2.5 border-b md:border-b-0 md:border-r border-[#89a8c9] dark:border-slate-700 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300 w-24 shrink-0">Assessee Name :</span>
                <input
                  type="text"
                  value={wbInput.assesseeName}
                  onChange={(e) => setWbInput({ ...wbInput, assesseeName: e.target.value })}
                  className="flex-1 min-w-0 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 font-semibold"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300 w-24 shrink-0">PAN :</span>
                <input
                  type="text"
                  maxLength={10}
                  value={wbInput.pan}
                  onChange={(e) => setWbInput({ ...wbInput, pan: e.target.value.toUpperCase() })}
                  className="flex-1 min-w-0 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 font-mono uppercase"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300 w-24 shrink-0">Status :</span>
                <span className="font-semibold text-[#0b3266] dark:text-sky-300 truncate">
                  {wbInput.entityType} ({workbook.recommendedItr})
                </span>
              </div>
            </div>

            <div className="md:col-span-3 p-2.5 border-b md:border-b-0 md:border-r border-[#89a8c9] dark:border-slate-700 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-slate-700 dark:text-slate-300">Tax Year / AY :</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {workbook.actResolution.yearLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-slate-700 dark:text-slate-300">Residential Status :</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {wbInput.residentialStatus}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-slate-700 dark:text-slate-300">Accounting Period :</span>
                <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {wbInput.accountingPeriod}
                </span>
              </div>
            </div>

            <div className="md:col-span-4 p-2.5 border-b md:border-b-0 md:border-r border-[#89a8c9] dark:border-slate-700 space-y-1">
              <div className="font-bold text-[#0b3266] dark:text-sky-300">
                Applicable Act / Rules: {workbook.actResolution.actTitle}
              </div>
              <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                {workbook.actResolution.rulesTitle} · {workbook.actResolution.legalBasis}
              </div>
            </div>

            <div className="md:col-span-2 p-2.5 space-y-1">
              <div className="flex items-center gap-1">
                <span className="font-bold text-slate-700 dark:text-slate-300 w-20 shrink-0">Prepared By:</span>
                <input
                  type="text"
                  value={wbInput.preparedBy}
                  onChange={(e) => setWbInput({ ...wbInput, preparedBy: e.target.value })}
                  className="flex-1 min-w-0 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 text-[11px]"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="font-bold text-slate-700 dark:text-slate-300 w-20 shrink-0">Reviewed By:</span>
                <input
                  type="text"
                  value={wbInput.reviewedBy}
                  onChange={(e) => setWbInput({ ...wbInput, reviewedBy: e.target.value })}
                  className="flex-1 min-w-0 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 text-[11px]"
                />
              </div>
            </div>
          </div>

          {/* 3-Column x 2-Row Five Heads + Total Income Working Grid */}
          <div className="p-3 grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* Box 1: Salary */}
            {renderHeadBox(
              '1. SALARY',
              workbook.page1.salaryRows,
              <span className="text-[10px] font-semibold opacity-90">
                NPS 80CCD(2):{' '}
                <input
                  type="number"
                  aria-label="Employer NPS 80CCD(2)"
                  value={wbInput.salary.employerNps80CCD2}
                  onChange={(e) =>
                    setWbInput({
                      ...wbInput,
                      salary: { ...wbInput.salary, employerNps80CCD2: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-20 ml-1 px-1 py-0.5 rounded bg-white text-slate-900 font-mono text-[10.5px] text-right"
                />
              </span>
            )}

            {/* Box 2: House Property */}
            {renderHeadBox(
              '2. HOUSE PROPERTY',
              workbook.page1.housePropertyRows,
              <select
                aria-label="Property Category"
                value={wbInput.houseProperty.propertyCategory}
                onChange={(e) =>
                  setWbInput({
                    ...wbInput,
                    houseProperty: {
                      ...wbInput.houseProperty,
                      propertyCategory: e.target.value as MasterWorkbookInput['houseProperty']['propertyCategory'],
                    },
                  })
                }
                className="bg-white text-slate-900 rounded px-1.5 py-0.5 text-[10.5px] font-semibold"
              >
                <option value="Self Occupied">Self Occupied</option>
                <option value="Let Out">Let Out</option>
                <option value="Deemed Let Out">Deemed Let Out</option>
                <option value="Co-Owned">Co-Owned</option>
                <option value="Multiple Properties">Multiple Properties</option>
              </select>
            )}

            {/* Box 3: Business or Profession */}
            {renderHeadBox(
              '3. BUSINESS OR PROFESSION',
              workbook.page1.businessRows,
              <select
                aria-label="Business Mode"
                value={wbInput.business.mode}
                onChange={(e) =>
                  setWbInput({
                    ...wbInput,
                    business: {
                      ...wbInput.business,
                      mode: e.target.value as MasterWorkbookInput['business']['mode'],
                    },
                  })
                }
                className="bg-white text-slate-900 rounded px-1.5 py-0.5 text-[10.5px] font-semibold max-w-[165px]"
              >
                <option value="Regular Books">Regular Books</option>
                <option value="Presumptive Business (44AD / Cl.58)">Presumptive 44AD / Cl.58</option>
                <option value="Presumptive Profession (44ADA / Cl.58)">Presumptive 44ADA / Cl.58</option>
                <option value="Presumptive Carriage (44AE / Cl.58)">Presumptive 44AE / Cl.58</option>
              </select>
            )}

            {/* Box 4: Capital Gains */}
            {renderHeadBox('4. CAPITAL GAINS', workbook.page1.capitalGainsRows)}

            {/* Box 5: Other Sources */}
            {renderHeadBox('5. OTHER SOURCES', workbook.page1.otherSourcesRows)}

            {/* Box 6: Computation of Total Income */}
            {renderHeadBox(
              'COMPUTATION OF TOTAL INCOME',
              workbook.page1.totalIncomeRows,
              <button
                type="button"
                onClick={() => setSubView('page2')}
                className="text-[10.5px] font-bold bg-[#d4af37] text-slate-950 px-2 py-0.5 rounded cursor-pointer hover:bg-[#e5c158]"
              >
                Go to Page 2 →
              </button>
            )}
          </div>

          {/* Bottom Panels: Key Evidence Checklist & Important Notes */}
          <div className="px-3 pb-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#0b3266] text-white px-3 py-1.5 font-bold text-xs uppercase tracking-wide">
                KEY CHECKLIST – EVIDENCE &amp; SUPPORTING DOCUMENTS
              </div>
              <div className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {EVIDENCE_CHECKLIST_ITEMS.map((item) => {
                  const checked = Boolean(wbInput.evidenceChecked[item.key]);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setWbInput((prev) => ({
                          ...prev,
                          evidenceChecked: {
                            ...prev.evidenceChecked,
                            [item.key]: !checked,
                          },
                        }))
                      }
                      className="flex items-center gap-2 text-left text-slate-800 dark:text-slate-200 hover:text-[#0b3266] dark:hover:text-sky-300 cursor-pointer"
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#0b3266] dark:text-sky-400 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className="leading-tight">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#0b3266] text-white px-3 py-1.5 font-bold text-xs uppercase tracking-wide">
                IMPORTANT NOTES
              </div>
              <ol className="p-3 text-xs text-slate-800 dark:text-slate-200 space-y-1.5 list-decimal list-inside leading-snug">
                <li>
                  Working strictly follows <strong>{workbook.actResolution.actTitle}</strong> &amp;{' '}
                  {workbook.actResolution.rulesTitle} (zero cross-Act provision mixing).
                </li>
                <li>
                  Entity rules applied for <strong>{wbInput.entityType}</strong>:{' '}
                  {workbook.entityRule.entitySpecificRules[0]}
                </li>
                <li>
                  Deductions, slab/corporate/trust rates, MAT/AMT, Interest 234A/B/C &amp; Mandatory Validation
                  Controls are computed on Page 2.
                </li>
                <li>
                  Click the info icon beside any line item above to inspect exact statutory section/clause
                  citation and calculation formula traceability.
                </li>
              </ol>
            </div>
          </div>

          <div className="bg-[#0b3266] text-white text-center py-2 px-4 text-xs italic font-medium">
            Working template only. Populate only provisions and schedules applicable to the selected taxpayer, tax year and statute. Verify current notified law before filing.
          </div>
        </div>
      )}

      {/* ==================== VIEW 2: PAGE 2 DEDUCTIONS, TAX & VALIDATIONS ==================== */}
      {workbookMode === 'working' && subView === 'page2' && (
        <div className="space-y-4">
          {/* Entity Specific Controls (e.g. Trust 85% / Company 115JB / Tax Credits & 234 Interest) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="bg-[#0b3266] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide">
                  Deductions Schedule — Strictly {workbook.actResolution.actTitle} (
                  {is2025 ? 'Chapter VIII Clauses' : 'Chapter VI-A Sections'})
                </span>
                <span className="text-[11px] font-mono">
                  Old: {fmtInr(workbook.page2.totalDeductionsOld)} · New: {fmtInr(workbook.page2.totalDeductionsNew)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#e7f1fb] dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] text-[#0b3266] dark:text-slate-200">
                    <tr>
                      <th className="py-2 px-3">Section / Clause</th>
                      <th className="py-2 px-3">Deduction Head</th>
                      <th className="py-2 px-3 text-right">Claimed (₹)</th>
                      <th className="py-2 px-3 text-right">Old Reg.</th>
                      <th className="py-2 px-3 text-right">Active Eligible</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {workbook.page2.deductionRows.map((d) => {
                      const fieldMap: Record<string, keyof MasterWorkbookInput['deductions'] | null> = {
                        via_80c: 'sec80C',
                        via_80ccc: 'sec80CCC',
                        via_80ccd: 'sec80CCD1B',
                        via_80d: 'sec80D',
                        via_80dd: 'sec80DD',
                        via_80ddb: 'sec80DDB',
                        via_80e: 'sec80E',
                        via_80g: 'sec80G',
                        via_80gg: 'sec80GG',
                        via_80gga: 'sec80GGA',
                        via_80ggc: 'sec80GGC',
                        via_80tta: 'sec80TTA_TTB',
                        via_80ttb: 'sec80TTA_TTB',
                        via_80u: 'sec80U',
                        via_80p: 'sec80P_Other',
                      };
                      const inputField = fieldMap[d.key];
                      return (
                        <tr key={d.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-2 px-3 font-semibold text-[#0b3266] dark:text-sky-300 whitespace-nowrap">
                            {d.sectionOrClause}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{d.title}</div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {d.eligibilityStatus} · {d.reason}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {inputField ? (
                              <input
                                type="number"
                                aria-label={d.sectionOrClause}
                                value={wbInput.deductions[inputField]}
                                onChange={(e) =>
                                  setWbInput((prev) => ({
                                    ...prev,
                                    deductions: {
                                      ...prev.deductions,
                                      [inputField]: Number(e.target.value) || 0,
                                    },
                                  }))
                                }
                                className="w-24 text-right font-mono tabular-nums px-1.5 py-0.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                              />
                            ) : (
                              fmtInr(d.claimed)
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {fmtInr(d.admissibleOld)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            {fmtInr(d.admissibleSelected)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Column: Tax Liability Waterfall + Entity Inputs + Credits */}
            <div className="lg:col-span-5 space-y-4">
              {/* Trust / Company Special Inputs when relevant */}
              {(wbInput.entityType.includes('Trust') || wbInput.entityType === 'Domestic Company') && (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                  <div className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                    {wbInput.entityType} Statutory Parameters
                  </div>
                  {wbInput.entityType === 'Domestic Company' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Sec 115JB Book Profit (MAT)
                        </span>
                        <input
                          type="number"
                          value={wbInput.business.bookProfitMat115JB}
                          onChange={(e) =>
                            setWbInput({
                              ...wbInput,
                              business: {
                                ...wbInput.business,
                                bookProfitMat115JB: Number(e.target.value) || 0,
                              },
                            })
                          }
                          className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-white dark:bg-slate-950"
                        />
                      </label>
                      <label className="flex items-center gap-2 pt-4 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={wbInput.corporateOpt115BAA}
                          onChange={(e) =>
                            setWbInput({ ...wbInput, corporateOpt115BAA: e.target.checked })
                          }
                        />
                        <span>Opt Sec 115BAA / Cl. 200 (22%)</span>
                      </label>
                    </div>
                  )}
                  {wbInput.entityType.includes('Trust') && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Voluntary Receipts &amp; Trust Income
                        </span>
                        <input
                          type="number"
                          value={wbInput.trust.voluntaryReceiptsAndIncome}
                          onChange={(e) =>
                            setWbInput({
                              ...wbInput,
                              trust: {
                                ...wbInput.trust,
                                voluntaryReceiptsAndIncome: Number(e.target.value) || 0,
                              },
                            })
                          }
                          className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-white dark:bg-slate-950"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          85% Charitable Application
                        </span>
                        <input
                          type="number"
                          value={wbInput.trust.actualApplication85Pct}
                          onChange={(e) =>
                            setWbInput({
                              ...wbInput,
                              trust: {
                                ...wbInput.trust,
                                actualApplication85Pct: Number(e.target.value) || 0,
                              },
                            })
                          }
                          className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-white dark:bg-slate-950"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Corpus Donations (11(1)(d))
                        </span>
                        <input
                          type="number"
                          value={wbInput.trust.corpusDonations11_1_d}
                          onChange={(e) =>
                            setWbInput({
                              ...wbInput,
                              trust: {
                                ...wbInput.trust,
                                corpusDonations11_1_d: Number(e.target.value) || 0,
                              },
                            })
                          }
                          className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-white dark:bg-slate-950"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Anonymous (Sec 115BBC)
                        </span>
                        <input
                          type="number"
                          value={wbInput.trust.anonymousDonations115BBC}
                          onChange={(e) =>
                            setWbInput({
                              ...wbInput,
                              trust: {
                                ...wbInput.trust,
                                anonymousDonations115BBC: Number(e.target.value) || 0,
                              },
                            })
                          }
                          className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-white dark:bg-slate-950"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Tax Liability Summary Card */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
                <div className="bg-[#0b3266] text-white px-4 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide">
                    Tax Liability &amp; Credits Summary
                  </span>
                  <span className="text-[11px] font-semibold">
                    Best: {workbook.page2.activeTaxSummary.recommendedRegime} (Saves{' '}
                    {fmtInr(workbook.page2.activeTaxSummary.regimeSavings)})
                  </span>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {[
                    ['Active Regime', workbook.page2.activeTaxSummary.regimeLabel, false],
                    ['Total Income (Rounded 288A)', fmtInr(workbook.page2.activeTaxSummary.taxableIncome), true],
                    ['Normal Slab / Entity Tax', fmtInr(workbook.page2.activeTaxSummary.normalTax), false],
                    ['Special-Rate Tax (111A / 112A / 112 / VDA)', fmtInr(workbook.page2.activeTaxSummary.specialRateTax), false],
                    ['Less: Sec 87A / Cl. 156 Rebate & Relief', fmtInr(-workbook.page2.activeTaxSummary.rebateApplied), false],
                    ['Add: Surcharge + MAT / AMT Additional', fmtInr(workbook.page2.activeTaxSummary.surcharge + workbook.page2.activeTaxSummary.matOrAmtAdditional), false],
                    ...(workbook.page2.activeTaxSummary.marginalReliefSurcharge > 0
                      ? [['  (Includes Surcharge Marginal Relief)', fmtInr(-workbook.page2.activeTaxSummary.marginalReliefSurcharge), false]]
                      : []),
                    [`Add: Health & Education Cess @ ${workbook.rateCard.cessRatePct}%`, fmtInr(workbook.page2.activeTaxSummary.healthEduCess), false],
                    ['Gross Tax Liability', fmtInr(workbook.page2.activeTaxSummary.grossTaxLiability), true],
                    ...(workbook.page2.activeTaxSummary.reliefSec89_90_91 > 0
                      ? [['Less: Relief u/s 89 / 90 / 91', fmtInr(-workbook.page2.activeTaxSummary.reliefSec89_90_91), false]]
                      : []),
                    ['Add: Interest 234A / 234B / 234C', fmtInr(workbook.page2.activeTaxSummary.totalInterest), false],
                    ['Less: TDS / TCS / Advance / SAT / FTC Credits', fmtInr(-workbook.page2.activeTaxSummary.totalTaxPaidCredits), false],
                  ].map(([lbl, val, bold], idx) => (
                    <div
                      key={idx}
                      className={`px-3.5 py-2 flex items-center justify-between gap-2 ${
                        bold ? 'bg-[#f0f6fc] dark:bg-slate-800/70 font-bold' : ''
                      }`}
                    >
                      <span className="text-slate-700 dark:text-slate-200">{lbl}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {val}
                      </span>
                    </div>
                  ))}
                  <div className="px-3.5 py-2.5 bg-[#dbeafe] dark:bg-[#13294b] flex items-center justify-between font-bold text-sm text-[#0b3266] dark:text-white">
                    <span>
                      {workbook.page2.activeTaxSummary.netTaxPayableOrRefund >= 0
                        ? 'NET TAX PAYABLE'
                        : 'NET REFUND RECEIVABLE'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {fmtInr(Math.abs(workbook.page2.activeTaxSummary.netTaxPayableOrRefund))}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tax Credits, Reliefs 89/90/91 & 234A/B/C Inputs */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 text-xs">
                <div className="font-bold uppercase tracking-wide text-[#0b3266] dark:text-sky-300">
                  Tax Credits, Reliefs (89/90/91) &amp; Interest 234A/B/C
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    ['TDS (26AS)', 'tdsDeducted'],
                    ['TCS Collected', 'tcsCollected'],
                    ['Advance Tax', 'advanceTaxPaid'],
                    ['Self-Asst Tax', 'selfAssessmentTaxPaid'],
                    ['FTC Form 67', 'foreignTaxCreditForm67'],
                    ['234C Interest', 'defermentInterest234C'],
                  ].map(([lbl, key]) => (
                    <label key={key} className="flex flex-col gap-1">
                      <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">
                        {lbl}
                      </span>
                      <input
                        type="number"
                        value={
                          wbInput.creditsAndInterest[
                            key as keyof MasterWorkbookInput['creditsAndInterest']
                          ]
                        }
                        onChange={(e) =>
                          setWbInput((prev) => ({
                            ...prev,
                            creditsAndInterest: {
                              ...prev.creditsAndInterest,
                              [key]: Number(e.target.value) || 0,
                            },
                          }))
                        }
                        className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono tabular-nums bg-white dark:bg-slate-950"
                      />
                    </label>
                  ))}
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">
                      {is2025 ? 'Cl. 157 Arrears Relief' : 'Sec 89 Arrears Relief'}
                    </span>
                    <input
                      type="number"
                      value={wbInput.reliefs?.sec89SalaryArrearsRelief || 0}
                      onChange={(e) =>
                        setWbInput((prev) => ({
                          ...prev,
                          reliefs: {
                            sec89SalaryArrearsRelief: Number(e.target.value) || 0,
                            sec90_91DtaaRelief: prev.reliefs?.sec90_91DtaaRelief || 0,
                          },
                        }))
                      }
                      className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono tabular-nums bg-white dark:bg-slate-950"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">
                      {is2025 ? 'Cl. 159 DTAA Relief' : 'Sec 90/91 DTAA Relief'}
                    </span>
                    <input
                      type="number"
                      value={wbInput.reliefs?.sec90_91DtaaRelief || 0}
                      onChange={(e) =>
                        setWbInput((prev) => ({
                          ...prev,
                          reliefs: {
                            sec89SalaryArrearsRelief: prev.reliefs?.sec89SalaryArrearsRelief || 0,
                            sec90_91DtaaRelief: Number(e.target.value) || 0,
                          },
                        }))
                      }
                      className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono tabular-nums bg-white dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>

              {/* Mandatory Validation Controls */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
                <div className="bg-slate-900 dark:bg-slate-800 text-white px-4 py-2 font-bold text-xs uppercase tracking-wide flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Mandatory Statutory Validation Controls</span>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {workbook.validations.map((v) => (
                    <div key={v.id} className="p-2.5 flex items-start gap-2">
                      {v.status === 'Pass' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {v.controlName} ·{' '}
                          <span
                            className={
                              v.status === 'Pass' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {v.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">{v.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 2B: EXHAUSTIVE STEP-BY-STEP WORKING PAPER (ALL STEPS) ==================== */}
      {workbookMode === 'working' && subView === 'working_paper' && (
        <div className="bg-white dark:bg-slate-950 border border-[#6b91bc] dark:border-slate-700 rounded-xl overflow-hidden shadow-xs text-xs">
          {/* Working Paper Masthead */}
          <div className="bg-[#0b3266] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold tracking-wide uppercase">
                Detailed Income Tax Working Paper — Complete Step-by-Step Computation
              </h3>
              <p className="text-[11px] text-sky-200 mt-0.5">
                {wbInput.assesseeName} · PAN: <span className="font-mono">{wbInput.pan}</span> ·{' '}
                {wbInput.entityType} ({wbInput.residentialStatus}) · {workbook.actResolution.yearLabel} ·{' '}
                {workbook.actResolution.actTitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg overflow-hidden border border-sky-400/40 bg-[#0f2145]">
                {(['New', 'Old'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setWbInput((prev) => ({ ...prev, selectedRegime: r }))}
                    className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                      wbInput.selectedRegime === r
                        ? 'bg-[#d4af37] text-slate-950'
                        : 'text-sky-100 hover:bg-white/10'
                    }`}
                  >
                    {r} Regime
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSaveToRegister}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-[11px] cursor-pointer"
              >
                <Save className="w-3 h-3" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  exportMasterWorkbookAsPdf(workbook);
                  notify('Exported Detailed Working Paper PDF.', 'success');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold text-[11px] cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>PDF</span>
              </button>
              <div className="text-right font-mono tabular-nums pl-1">
                <div className="text-[10px] text-sky-200 uppercase">Recommended · Active</div>
                <div className="font-bold text-xs">
                  {workbook.recommendedItr} · {workbook.page2.activeTaxSummary.regimeLabel}
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-5">
            {/* SECTION 1: OPENING INFO & VERIFIED SOURCE DOCUMENTS */}
            <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                  1. Opening Information, Statutory Context &amp; Source Document Verification
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-300">
                  {workbook.workingPaper.openingDocumentsSummary.verifiedCount} /{' '}
                  {workbook.workingPaper.openingDocumentsSummary.totalCount} Verified
                </span>
              </div>
              <div className="p-3 grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50/50 dark:bg-slate-900/40">
                <div>
                  <div className="text-[10.5px] font-bold uppercase text-slate-500">Taxpayer &amp; Period</div>
                  <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{wbInput.assesseeName}</div>
                  <div className="text-slate-600 dark:text-slate-400 font-mono">{wbInput.accountingPeriod}</div>
                </div>
                <div>
                  <div className="text-[10.5px] font-bold uppercase text-slate-500">Applicable Law &amp; Rules</div>
                  <div className="mt-1 font-semibold text-[#0b3266] dark:text-sky-300">{workbook.actResolution.actTitle}</div>
                  <div className="text-slate-600 dark:text-slate-400">{workbook.actResolution.rulesTitle}</div>
                </div>
                <div>
                  <div className="text-[10.5px] font-bold uppercase text-slate-500">Verified Source Documents</div>
                  <div className="mt-1 text-emerald-700 dark:text-emerald-400">
                    {workbook.workingPaper.openingDocumentsSummary.verifiedLabels.length > 0
                      ? workbook.workingPaper.openingDocumentsSummary.verifiedLabels.join(', ')
                      : 'None marked yet'}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-bold uppercase text-slate-500">Pending Checklist Items</div>
                  <div className="mt-1 text-amber-700 dark:text-amber-400">
                    {workbook.workingPaper.openingDocumentsSummary.pendingLabels.slice(0, 5).join(', ')}
                    {workbook.workingPaper.openingDocumentsSummary.pendingLabels.length > 5 ? ' ...' : ''}
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION 2: HEAD A - DETAILED SALARY SCHEDULE */}
            <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                  2. Head A — Detailed Salary Working ({is2025 ? 'Cl. 15–19' : 'Sec 15–17'})
                </span>
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(wbInput.salaryDetail?.useDetailedSchedule)}
                    onChange={(e) =>
                      setWbInput((prev) => ({
                        ...prev,
                        salaryDetail: {
                          ...(prev.salaryDetail || createDefaultMasterWorkbookInput().salaryDetail!),
                          useDetailedSchedule: e.target.checked,
                        },
                      }))
                    }
                  />
                  <span>Enable Detailed Component Editor</span>
                </label>
              </div>
              {wbInput.salaryDetail?.useDetailedSchedule && (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                  {[
                    ['Basic Salary', 'basicSalary'],
                    ['Dearness Allowance', 'dearnessAllowance'],
                    ['Bonus / Commission', 'bonusCommission'],
                    ['HRA Received', 'hraReceived'],
                    ['LTA & Other Allow.', 'ltaAndOtherAllowances'],
                    ['Perquisites (12BA)', 'perqRentFreeMotorEsop'],
                    ['PF/NPS > 7.5L (17(2))', 'perqEmployerPfExcess7_5L'],
                    ['Gratuity Received', 'gratuityReceived'],
                    ['Gratuity Exempt', 'gratuityExempt'],
                    ['Leave Encash. Recd', 'leaveEncashmentReceived'],
                    ['Leave Encash. Exempt', 'leaveEncashmentExempt'],
                    ['Commuted Pension', 'commutedPensionReceived'],
                    ['Commuted Exempt', 'commutedPensionExempt'],
                    ['Uncommuted Pension', 'uncommutedPension'],
                    ['HRA Exempt (10(13A))', 'hraExempt'],
                    ['LTA/Other Exempt', 'ltaOtherExempt'],
                    ['Employee PF (Memo)', 'pfEmployeeContribution'],
                    ['Employer PF (Memo)', 'pfEmployerContribution'],
                  ].map(([lbl, key]) => (
                    <label key={key} className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">{lbl}</span>
                      <input
                        type="number"
                        value={Number((wbInput.salaryDetail as Record<string, unknown>)[key] || 0)}
                        onChange={(e) =>
                          setWbInput((prev) => ({
                            ...prev,
                            salaryDetail: {
                              ...prev.salaryDetail!,
                              [key]: Number(e.target.value) || 0,
                            },
                          }))
                        }
                        className="border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 font-mono tabular-nums bg-white dark:bg-slate-950 text-right"
                      />
                    </label>
                  ))}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-3">Salary Particular</th>
                      <th className="py-1.5 px-3">Provision</th>
                      <th className="py-1.5 px-3 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {[
                      ['Basic Salary + Dearness Allowance + Bonus', is2025 ? 'Cl. 16' : 'Sec 17(1)', workbook.workingPaper.salarySchedule.basicSalary + workbook.workingPaper.salarySchedule.dearnessAllowance + workbook.workingPaper.salarySchedule.bonusCommission],
                      ['HRA, LTA & Other Allowances Received', is2025 ? 'Cl. 16' : 'Sec 17(1)', workbook.workingPaper.salarySchedule.hraReceived + workbook.workingPaper.salarySchedule.ltaAndOtherAllowances],
                      ['Perquisites (Form 12BA + Excess Employer PF > ₹7.5L)', is2025 ? 'Cl. 17' : 'Sec 17(2)', workbook.workingPaper.salarySchedule.perqRentFreeMotorEsop + workbook.workingPaper.salarySchedule.perqEmployerPfExcess7_5L],
                      ['Retirement Benefits (Gratuity, Leave Encashment, Pension)', is2025 ? 'Cl. 16(2)' : 'Sec 17(3)', workbook.workingPaper.salarySchedule.gratuityReceived + workbook.workingPaper.salarySchedule.leaveEncashmentReceived + workbook.workingPaper.salarySchedule.commutedPensionReceived + workbook.workingPaper.salarySchedule.uncommutedPension],
                      ['Gross Salary (Before Exemptions)', 'Sum', workbook.workingPaper.salarySchedule.grossSalaryBeforeExempt, true],
                      ['Less: Exempt Allowances & Retirement Exemptions (HRA/LTA/Gratuity/Leave/Pension)', is2025 ? 'Sch. II / III' : 'Sec 10', -workbook.workingPaper.salarySchedule.totalExemptionsSec10],
                      ['Net Gross Salary', 'Gross - Exempt', workbook.workingPaper.salarySchedule.netGrossSalary, true],
                      ['Less: Standard Deduction', is2025 ? 'Cl. 19(a)' : 'Sec 16(ia)', -workbook.workingPaper.salarySchedule.standardDeduction],
                      ['Less: Entertainment Allowance & Professional Tax', is2025 ? 'Cl. 19(b)-(c)' : 'Sec 16(ii)/(iii)', -(workbook.workingPaper.salarySchedule.entertainmentAllowance + workbook.workingPaper.salarySchedule.professionalTax)],
                      ['Net Taxable Income under Head Salary', is2025 ? 'Head I' : 'Sec 15 Net', workbook.workingPaper.salarySchedule.taxableSalary, true],
                    ].map(([lbl, ref, amt, bold], i) => (
                      <tr key={i} className={bold ? 'bg-slate-50 dark:bg-slate-900 font-bold' : ''}>
                        <td className="py-1.5 px-3">{lbl}</td>
                        <td className="py-1.5 px-3 text-slate-500">{ref}</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(Number(amt))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(workbook.workingPaper.salarySchedule.pfEmployeeContribution > 0 || workbook.workingPaper.salarySchedule.pfEmployerContribution > 0) && (
                <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  PF Memo: Employee Contribution {fmtInr(workbook.workingPaper.salarySchedule.pfEmployeeContribution)} · Employer Contribution {fmtInr(workbook.workingPaper.salarySchedule.pfEmployerContribution)}
                </div>
              )}
            </section>

            {/* SECTION 3: HEAD B - PROPERTY-WISE HOUSE PROPERTY SCHEDULE */}
            <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                  3. Head B — Property-Wise House Property Working ({is2025 ? 'Cl. 20–23' : 'Sec 22–27'})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setWbInput((prev) => ({
                      ...prev,
                      hpProperties: [
                        ...(prev.hpProperties || []),
                        {
                          id: `hp_${Date.now()}`,
                          propertyName: `Property ${(prev.hpProperties?.length || 0) + 1}`,
                          propertyCategory: 'Let Out',
                          ownershipPct: 100,
                          municipalValuation: 0,
                          fairRentalValue: 0,
                          standardRent: 0,
                          actualRentReceived: 0,
                          vacancyLoss: 0,
                          municipalTaxesPaid: 0,
                          interestBorrowedCapital: 0,
                          preConstructionInterestTotal: 0,
                          preConstructionYearNo: 1,
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0b3266] text-white font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Property Row</span>
                </button>
              </div>
              {(wbInput.hpProperties?.length || 0) > 0 && (
                <div className="p-2 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="text-slate-600 dark:text-slate-400">
                        <th className="p-1">Property</th>
                        <th className="p-1">Type</th>
                        <th className="p-1">Share%</th>
                        <th className="p-1">Mun. Val</th>
                        <th className="p-1">Fair Rent</th>
                        <th className="p-1">Std Rent</th>
                        <th className="p-1">Actual Rent</th>
                        <th className="p-1">Vacancy</th>
                        <th className="p-1">Mun. Tax</th>
                        <th className="p-1">Int. Cap</th>
                        <th className="p-1">Pre-Const Tot</th>
                        <th className="p-1" />
                      </tr>
                    </thead>
                    <tbody>
                      {wbInput.hpProperties!.map((p, idx) => (
                        <tr key={p.id}>
                          <td className="p-1">
                            <input
                              type="text"
                              value={p.propertyName}
                              onChange={(e) =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  hpProperties: prev.hpProperties!.map((x, i) => (i === idx ? { ...x, propertyName: e.target.value } : x)),
                                }))
                              }
                              className="w-28 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="p-1">
                            <select
                              value={p.propertyCategory}
                              onChange={(e) =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  hpProperties: prev.hpProperties!.map((x, i) =>
                                    i === idx ? { ...x, propertyCategory: e.target.value as 'Self Occupied' | 'Let Out' | 'Deemed Let Out' | 'Co-Owned' } : x
                                  ),
                                }))
                              }
                              className="border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 bg-white dark:bg-slate-950"
                            >
                              <option value="Self Occupied">Self Occupied</option>
                              <option value="Let Out">Let Out</option>
                              <option value="Deemed Let Out">Deemed Let Out</option>
                              <option value="Co-Owned">Co-Owned</option>
                            </select>
                          </td>
                          {(
                            [
                              'ownershipPct',
                              'municipalValuation',
                              'fairRentalValue',
                              'standardRent',
                              'actualRentReceived',
                              'vacancyLoss',
                              'municipalTaxesPaid',
                              'interestBorrowedCapital',
                              'preConstructionInterestTotal',
                            ] as const
                          ).map((field) => (
                            <td key={field} className="p-1">
                              <input
                                type="number"
                                value={p[field]}
                                onChange={(e) =>
                                  setWbInput((prev) => ({
                                    ...prev,
                                    hpProperties: prev.hpProperties!.map((x, i) =>
                                      i === idx ? { ...x, [field]: Number(e.target.value) || 0 } : x
                                    ),
                                  }))
                                }
                                className="w-20 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-mono tabular-nums text-right bg-white dark:bg-slate-950"
                              />
                            </td>
                          ))}
                          <td className="p-1">
                            <button
                              type="button"
                              onClick={() =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  hpProperties: prev.hpProperties!.filter((_, i) => i !== idx),
                                }))
                              }
                              className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                              title="Remove Property"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5">Property</th>
                      <th className="py-1.5 px-2.5">Category</th>
                      <th className="py-1.5 px-2.5 text-right">Expected Rent</th>
                      <th className="py-1.5 px-2.5 text-right">GAV</th>
                      <th className="py-1.5 px-2.5 text-right">Mun. Tax</th>
                      <th className="py-1.5 px-2.5 text-right">NAV</th>
                      <th className="py-1.5 px-2.5 text-right">30% Std Ded</th>
                      <th className="py-1.5 px-2.5 text-right">Int + 1/5 Pre</th>
                      <th className="py-1.5 px-2.5 text-right">Net HP Income</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {workbook.workingPaper.housePropertySchedule.properties.map((hpRow) => (
                      <tr key={hpRow.id}>
                        <td className="py-1.5 px-2.5 font-semibold">{hpRow.propertyName} ({hpRow.ownershipPct}%)</td>
                        <td className="py-1.5 px-2.5">{hpRow.propertyCategory}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(hpRow.expectedRent)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(hpRow.grossAnnualValue)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(-hpRow.municipalTaxesPaid)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold">{fmtInr(hpRow.netAnnualValue)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(-hpRow.standardDeduction30Pct)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(-hpRow.interestEligibleAfterRegimeCap)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold">{fmtInr(hpRow.netIncomeOrLoss)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-2 font-mono tabular-nums">
                <span>Raw Aggregate HP Income/Loss: {fmtInr(workbook.workingPaper.housePropertySchedule.totalRawHpIncome)}</span>
                <span>Taxable After -{fmtInr(workbook.workingPaper.housePropertySchedule.interHeadCapApplied)} Cap: <strong>{fmtInr(workbook.workingPaper.housePropertySchedule.taxableHouseProperty)}</strong></span>
                <span className="text-amber-700 dark:text-amber-400">Carry Forward (8 Yrs): {fmtInr(workbook.workingPaper.housePropertySchedule.carriedForwardHpLoss)}</span>
              </div>
            </section>

            {/* SECTION 4: HEAD C - BUSINESS TRADING, P&L & BOOK-TO-TAX BRIDGE */}
            <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                  4. Head C — Business Trading, P&amp;L &amp; Tax Reconciliation Bridge ({is2025 ? 'Cl. 26–63' : 'Sec 28–44AD'})
                </span>
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(wbInput.businessDetail?.useDetailedSchedule)}
                    onChange={(e) =>
                      setWbInput((prev) => ({
                        ...prev,
                        businessDetail: {
                          ...(prev.businessDetail || createDefaultMasterWorkbookInput().businessDetail!),
                          useDetailedSchedule: e.target.checked,
                        },
                      }))
                    }
                  />
                  <span>Enable Trading COGS &amp; Itemized 3CD Disallowances</span>
                </label>
              </div>
              {wbInput.businessDetail?.useDetailedSchedule && (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {[
                    ['Opening Stock', 'openingStock'],
                    ['Purchases', 'purchases'],
                    ['Direct Expenses', 'directExpenses'],
                    ['Closing Stock', 'closingStock'],
                    ['Employee Costs', 'employeeCosts'],
                    ['Finance Exp.', 'financeExpenses'],
                    ['Indirect Admin', 'indirectAdminExpenses'],
                    ['Sec 35/35AD Ded.', 'sec35_35adDeduction'],
                    ['Disallow: 37 Pers.', 'disallowPersonalSec37'],
                    ['Disallow: CapEx', 'disallowCapitalExp'],
                    ['Disallow: 43B Tax', 'disallowStatutory43B'],
                    ['Disallow: 43B(h) MSE', 'disallowMsme43Bh'],
                    ['Disallow: 40(a) TDS', 'disallowTds40a'],
                    ['Disallow: 40A(3) Cash', 'disallowCash40A3'],
                    ['Disallow: 3CD Oth.', 'disallow3CDOther'],
                  ].map(([lbl, key]) => (
                    <label key={key} className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">{lbl}</span>
                      <input
                        type="number"
                        value={Number((wbInput.businessDetail as Record<string, unknown>)[key] || 0)}
                        onChange={(e) =>
                          setWbInput((prev) => ({
                            ...prev,
                            businessDetail: {
                              ...prev.businessDetail!,
                              [key]: Number(e.target.value) || 0,
                            },
                          }))
                        }
                        className="border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 font-mono tabular-nums bg-white dark:bg-slate-950 text-right"
                      />
                    </label>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                <div className="p-3 space-y-1">
                  <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1">Trading &amp; Profit / Loss Derivation</div>
                  {[
                    ['Gross Turnover / Receipts', workbook.workingPaper.businessSchedule.turnoverGross, false],
                    ['  Opening Stock + Purchases + Direct Exp - Closing Stock = COGS', workbook.workingPaper.businessSchedule.costOfGoodsSold, false],
                    ['Gross Profit', workbook.workingPaper.businessSchedule.grossProfit, true],
                    ['Less: Employee, Finance, Admin & Book Dep', -(workbook.workingPaper.businessSchedule.employeeCosts + workbook.workingPaper.businessSchedule.financeExpenses + workbook.workingPaper.businessSchedule.indirectAdminExpenses + workbook.workingPaper.businessSchedule.depreciationBooks), false],
                    ['Books Profit Before Tax (PBT)', workbook.workingPaper.businessSchedule.booksProfitPbt, true],
                  ].map(([lbl, val, bold], i) => (
                    <div key={i} className={`flex justify-between py-0.5 ${bold ? 'font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800 pt-1' : 'text-slate-700 dark:text-slate-300'}`}>
                      <span>{lbl}</span>
                      <span className="font-mono tabular-nums">{fmtInr(Number(val))}</span>
                    </div>
                  ))}
                </div>
                <div className="p-3 space-y-1">
                  <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1">Statutory Book-to-Tax Adjustments</div>
                  {[
                    ['Add Back: Book Depreciation', workbook.workingPaper.businessSchedule.depreciationBooks, false],
                    ['Add: Disallowances (37 / CapEx / 43B / 43B(h) / 40(a) / 40A(3))', workbook.workingPaper.businessSchedule.disallowances.totalDisallowances, false],
                    ['Less: IT WDV Tax Depreciation (Sec 32 / Cl. 33)', -workbook.workingPaper.businessSchedule.taxDepSec32, false],
                    ['Less: Sec 35 / 35AD & Partner Remun 40(b)', -(workbook.workingPaper.businessSchedule.sec35_35adDeduction + workbook.workingPaper.businessSchedule.partnerRemun40b), false],
                    ['Taxable Business Income (' + workbook.workingPaper.businessSchedule.mode + ')', workbook.workingPaper.businessSchedule.taxableBusinessIncome, true],
                  ].map(([lbl, val, bold], i) => (
                    <div key={i} className={`flex justify-between py-0.5 ${bold ? 'font-bold text-[#0b3266] dark:text-sky-300 border-t border-slate-200 dark:border-slate-800 pt-1' : 'text-slate-700 dark:text-slate-300'}`}>
                      <span>{lbl}</span>
                      <span className="font-mono tabular-nums">{fmtInr(Number(val))}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* SECTION 5: HEAD D - ASSET-WISE CAPITAL GAINS SCHEDULE */}
            <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                  5. Head D — Asset-Wise Capital Gains Schedule ({is2025 ? 'Cl. 67–86, 196–198' : 'Sec 45–55, 111A, 112, 112A'})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setWbInput((prev) => ({
                      ...prev,
                      cgAssets: [
                        ...(prev.cgAssets || []),
                        {
                          id: `cg_${Date.now()}`,
                          assetDescription: `Capital Asset ${(prev.cgAssets?.length || 0) + 1}`,
                          assetCategory: 'Listed Equity / Eq. MF',
                          acquisitionDate: '2022-05-10',
                          transferDate: '2026-08-18',
                          holdingPeriodMonths: 51,
                          fullValueConsideration: 0,
                          transferExpenses: 0,
                          costOfAcquisition: 0,
                          improvementCost: 0,
                          fmvJan2018Grandfathered: 0,
                          useIndexation: false,
                          indexedCostOverride: 0,
                          exemptionSection: 'None',
                          exemptionAmount: 0,
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0b3266] text-white font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Capital Asset Row</span>
                </button>
              </div>
              {(wbInput.cgAssets?.length || 0) > 0 && (
                <div className="p-2 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="text-slate-600 dark:text-slate-400">
                        <th className="p-1">Asset Desc</th>
                        <th className="p-1">Class</th>
                        <th className="p-1">Hold (M)</th>
                        <th className="p-1">Sale Value</th>
                        <th className="p-1">Trf Exp</th>
                        <th className="p-1">Cost Acq</th>
                        <th className="p-1">Impr.</th>
                        <th className="p-1">Exempt Sec</th>
                        <th className="p-1">Exempt Amt</th>
                        <th className="p-1" />
                      </tr>
                    </thead>
                    <tbody>
                      {wbInput.cgAssets!.map((a, idx) => (
                        <tr key={a.id}>
                          <td className="p-1">
                            <input
                              type="text"
                              value={a.assetDescription}
                              onChange={(e) =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  cgAssets: prev.cgAssets!.map((x, i) => (i === idx ? { ...x, assetDescription: e.target.value } : x)),
                                }))
                              }
                              className="w-32 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="p-1">
                            <select
                              value={a.assetCategory}
                              onChange={(e) =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  cgAssets: prev.cgAssets!.map((x, i) =>
                                    i === idx ? { ...x, assetCategory: e.target.value as 'Listed Equity / Eq. MF' | 'Immovable Property' | 'Unlisted Shares / Bonds' | 'Gold / Debt / Other' } : x
                                  ),
                                }))
                              }
                              className="border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 bg-white dark:bg-slate-950"
                            >
                              <option value="Listed Equity / Eq. MF">Listed Equity / Eq. MF</option>
                              <option value="Immovable Property">Immovable Property</option>
                              <option value="Unlisted Shares / Bonds">Unlisted Shares / Bonds</option>
                              <option value="Gold / Debt / Other">Gold / Debt / Other</option>
                            </select>
                          </td>
                          {(
                            [
                              'holdingPeriodMonths',
                              'fullValueConsideration',
                              'transferExpenses',
                              'costOfAcquisition',
                              'improvementCost',
                            ] as const
                          ).map((field) => (
                            <td key={field} className="p-1">
                              <input
                                type="number"
                                value={a[field]}
                                onChange={(e) =>
                                  setWbInput((prev) => ({
                                    ...prev,
                                    cgAssets: prev.cgAssets!.map((x, i) =>
                                      i === idx ? { ...x, [field]: Number(e.target.value) || 0 } : x
                                    ),
                                  }))
                                }
                                className="w-20 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-mono tabular-nums text-right bg-white dark:bg-slate-950"
                              />
                            </td>
                          ))}
                          <td className="p-1">
                            <select
                              value={a.exemptionSection}
                              onChange={(e) =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  cgAssets: prev.cgAssets!.map((x, i) =>
                                    i === idx ? { ...x, exemptionSection: e.target.value as 'None' | 'Sec 54' | 'Sec 54B' | 'Sec 54EC' | 'Sec 54F' } : x
                                  ),
                                }))
                              }
                              className="border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 bg-white dark:bg-slate-950"
                            >
                              <option value="None">None</option>
                              <option value="Sec 54">Sec 54</option>
                              <option value="Sec 54B">Sec 54B</option>
                              <option value="Sec 54EC">Sec 54EC</option>
                              <option value="Sec 54F">Sec 54F</option>
                            </select>
                          </td>
                          <td className="p-1">
                            <input
                              type="number"
                              value={a.exemptionAmount}
                              onChange={(e) =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  cgAssets: prev.cgAssets!.map((x, i) =>
                                    i === idx ? { ...x, exemptionAmount: Number(e.target.value) || 0 } : x
                                  ),
                                }))
                              }
                              className="w-20 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-mono tabular-nums text-right bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="p-1">
                            <button
                              type="button"
                              onClick={() =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  cgAssets: prev.cgAssets!.filter((_, i) => i !== idx),
                                }))
                              }
                              className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                              title="Remove Asset"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {workbook.workingPaper.capitalGainsSchedule.assets.length > 0 && (
                <div className="border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300">
                      <tr>
                        <th className="py-1.5 px-2.5">Asset</th>
                        <th className="py-1.5 px-2.5">Nature &amp; Bucket</th>
                        <th className="py-1.5 px-2.5 text-right">Sale FVC</th>
                        <th className="py-1.5 px-2.5 text-right">Eff. Cost + Exp</th>
                        <th className="py-1.5 px-2.5 text-right">Gross Gain</th>
                        <th className="py-1.5 px-2.5 text-right">Exemption</th>
                        <th className="py-1.5 px-2.5 text-right">Net Gain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {workbook.workingPaper.capitalGainsSchedule.assets.map((cgRow) => (
                        <tr key={cgRow.id}>
                          <td className="py-1.5 px-2.5 font-semibold">{cgRow.assetDescription} ({cgRow.holdingPeriodMonths}m)</td>
                          <td className="py-1.5 px-2.5">{cgRow.gainType} · {cgRow.taxBucket}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(cgRow.fullValueConsideration)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(cgRow.costOfAcquisitionEffective + cgRow.transferExpenses + cgRow.improvementCost)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(cgRow.grossGainOrLoss)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{fmtInr(-cgRow.exemptionAllowed)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold">{fmtInr(cgRow.netTaxableGain)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900 flex flex-wrap justify-between gap-2 font-mono tabular-nums">
                <span>STCG 111A: {fmtInr(workbook.workingPaper.capitalGainsSchedule.stcg111ANet)}</span>
                <span>STCG Slab: {fmtInr(workbook.workingPaper.capitalGainsSchedule.stcgOtherNet)}</span>
                <span>LTCG 112A: {fmtInr(workbook.workingPaper.capitalGainsSchedule.ltcg112ANet)}</span>
                <span>LTCG Other: {fmtInr(workbook.workingPaper.capitalGainsSchedule.ltcgOtherNet)}</span>
                <span>Taxable Net CG: <strong>{fmtInr(workbook.workingPaper.capitalGainsSchedule.taxableCapitalGains)}</strong></span>
              </div>
            </section>

            {/* SECTION 6 & 7: OTHER SOURCES + LOSS SET-OFF MATRIX */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                    6. Head E — Other Sources (Normal vs 30% Special Rate)
                  </span>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editOtherSourcesInWp}
                      onChange={(e) => setEditOtherSourcesInWp(e.target.checked)}
                    />
                    <span>Edit Schedule</span>
                  </label>
                </div>
                {editOtherSourcesInWp && (
                  <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {(
                      [
                        ['Savings Int.', 'savingsInterest'],
                        ['FD / Bonds Int.', 'fdBondsInterest'],
                        ['Dividend Inc.', 'dividendIncome'],
                        ['Family Pension', 'familyPension'],
                        ['Taxable Gifts', 'giftsTaxable'],
                        ['Winnings / Gaming', 'winningsAndGaming'],
                        ['VDA / Crypto', 'vdaCrypto'],
                        ['Other Receipts', 'otherReceipts'],
                        ['Foreign (ROR)', 'foreignSourcedIncome'],
                        ['Sec 57 Expenses', 'permittedExpensesSec57'],
                      ] as const
                    ).map(([lbl, key]) => (
                      <label key={key} className="flex flex-col gap-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">{lbl}</span>
                        <input
                          type="number"
                          value={wbInput.otherSources[key]}
                          onChange={(e) =>
                            setWbInput((prev) => ({
                              ...prev,
                              otherSources: {
                                ...prev.otherSources,
                                [key]: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          className="border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 font-mono tabular-nums bg-white dark:bg-slate-950 text-right"
                        />
                      </label>
                    ))}
                  </div>
                )}
                <div className="p-3 space-y-1">
                  {[
                    ['Savings & FD / Bonds Interest', workbook.workingPaper.otherSourcesSchedule.savingsInterest + workbook.workingPaper.otherSourcesSchedule.fdBondsInterest, false],
                    ['Dividend Income (incl. 2(22)(f) Buyback)', workbook.workingPaper.otherSourcesSchedule.dividendIncome, false],
                    ['Family Pension Gross (Less 1/3rd or ₹25k u/s 57(iia))', workbook.workingPaper.otherSourcesSchedule.familyPensionGross - workbook.workingPaper.otherSourcesSchedule.familyPensionDed57iia, false],
                    ['Taxable Gifts (56(2)(x)), Misc & Foreign (if ROR)', workbook.workingPaper.otherSourcesSchedule.gifts56_2_x + workbook.workingPaper.otherSourcesSchedule.otherNormalReceipts + workbook.workingPaper.otherSourcesSchedule.foreignIncome, false],
                    ['Normal Other Sources (After Sec 57 Expenses)', workbook.workingPaper.otherSourcesSchedule.normalOtherSourcesTaxable, true],
                    ['Special 30% Winnings / Gaming (115BB/115BBJ) & VDA (115BBH)', workbook.workingPaper.otherSourcesSchedule.winnings115BB_BBJ + workbook.workingPaper.otherSourcesSchedule.vdaCrypto115BBH, false],
                    ['Total Taxable Income from Other Sources', workbook.workingPaper.otherSourcesSchedule.taxableOtherSources, true],
                  ].map(([lbl, val, bold], i) => (
                    <div key={i} className={`flex justify-between py-0.5 ${bold ? 'font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800 pt-1' : 'text-slate-700 dark:text-slate-300'}`}>
                      <span>{lbl}</span>
                      <span className="font-mono tabular-nums">{fmtInr(Number(val))}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                    7. Loss Set-Off Matrix, Carry-Forward &amp; GTI Aggregation
                  </span>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editLossSetOffInWp}
                      onChange={(e) => setEditLossSetOffInWp(e.target.checked)}
                    />
                    <span>Edit Set-Off</span>
                  </label>
                </div>
                {editLossSetOffInWp && (
                  <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        ['Intra-Head (Sec 70)', 'intraHeadSetOff'],
                        ['Inter-Head (Sec 71)', 'interHeadSetOff'],
                        ['B/F HP (Sec 71B)', 'bfHpLoss71B'],
                        ['B/F Non-Spec Bus (72)', 'bfNonSpecBusLoss72'],
                        ['B/F Spec Bus (Sec 73)', 'bfSpecBusLoss73'],
                        ['B/F STCL (Sec 74)', 'bfStcl74'],
                        ['B/F LTCL (Sec 74)', 'bfLtcl74'],
                        ['C/F Unabsorbed Memo', 'unabsorbedLossCarryForwardNote'],
                      ] as const
                    ).map(([lbl, key]) => (
                      <label key={key} className="flex flex-col gap-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">{lbl}</span>
                        <input
                          type="number"
                          value={Number((wbInput.lossSetOff as Record<string, unknown>)[key] || 0)}
                          onChange={(e) =>
                            setWbInput((prev) => ({
                              ...prev,
                              lossSetOff: {
                                ...prev.lossSetOff,
                                [key]: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          className="border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 font-mono tabular-nums bg-white dark:bg-slate-950 text-right"
                        />
                      </label>
                    ))}
                  </div>
                )}
                <div className="p-3 space-y-1">
                  {[
                    ['Aggregate of 5 Heads (Before Set-off)', workbook.workingPaper.lossSetOffMatrix.sumFiveHeadsBeforeSetOff, false],
                    ['Less: Intra-Head Loss Set-off (Sec 70 / Cl. 108)', -workbook.workingPaper.lossSetOffMatrix.intraHeadSetOff, false],
                    ['Less: Inter-Head Loss Set-off (Sec 71 / Cl. 109)', -workbook.workingPaper.lossSetOffMatrix.interHeadSetOff, false],
                    ['Less: B/F HP (71B) & Business Losses (72/73)', -(workbook.workingPaper.lossSetOffMatrix.bfHpLoss71B + workbook.workingPaper.lossSetOffMatrix.bfNonSpecBusLoss72 + workbook.workingPaper.lossSetOffMatrix.bfSpecBusLoss73), false],
                    ['Less: B/F Capital Losses (74) / Lump-sum B/F', -(workbook.workingPaper.lossSetOffMatrix.bfStcl74 + workbook.workingPaper.lossSetOffMatrix.bfLtcl74 || Math.max(0, workbook.workingPaper.lossSetOffMatrix.broughtForwardLossSetOff - workbook.workingPaper.lossSetOffMatrix.bfHpLoss71B - workbook.workingPaper.lossSetOffMatrix.bfNonSpecBusLoss72 - workbook.workingPaper.lossSetOffMatrix.bfSpecBusLoss73)), false],
                    ['Gross Total Income (GTI after Set-off)', workbook.workingPaper.lossSetOffMatrix.gtiAfterSetOff, true],
                    ['Less: Eligible Chapter Deductions (Capped at Normal GTI)', -workbook.page1.eligibleChapterDeductionsSelected, false],
                    ['Total Taxable Income (Sec 288A Rounded)', workbook.page2.activeTaxSummary.taxableIncome, true],
                    ['Unabsorbed Losses Carried Forward (Memo · 8 Yrs)', workbook.workingPaper.lossSetOffMatrix.unabsorbedCarryForwardTotal, false],
                  ].map(([lbl, val, bold], i) => (
                    <div key={i} className={`flex justify-between py-0.5 ${bold ? 'font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800 pt-1' : 'text-slate-700 dark:text-slate-300'}`}>
                      <span>{lbl}</span>
                      <span className="font-mono tabular-nums">{fmtInr(Number(val))}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* SECTION 7B: CHAPTER VI-A / CHAPTER VIII DEDUCTIONS SCHEDULE */}
            <section className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-900 px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0b3266] dark:text-sky-300 uppercase tracking-wide">
                  7B. {is2025 ? 'Chapter VIII Deductions Schedule (Income-tax Act, 2025)' : 'Chapter VI-A Deductions Schedule (Sec 80C to 80U)'}
                </span>
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editDeductionsInWp}
                    onChange={(e) => setEditDeductionsInWp(e.target.checked)}
                  />
                  <span>Edit Chapter Deductions</span>
                </label>
              </div>
              {editDeductionsInWp && (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-8 gap-2">
                  {(
                    [
                      ['80C (LIC/PPF/ELSS)', 'deductions.sec80C'],
                      ['80CCC (Pension)', 'deductions.sec80CCC'],
                      ['80CCD(1B) NPS', 'deductions.sec80CCD1B'],
                      ['80CCD(2) Empr NPS', 'salary.employerNps80CCD2'],
                      ['80D (Health Ins.)', 'deductions.sec80D'],
                      ['80DD (Dep. Disab.)', 'deductions.sec80DD'],
                      ['80DDB (Spec. Dis.)', 'deductions.sec80DDB'],
                      ['80E (Edu Loan)', 'deductions.sec80E'],
                      ['80G (Donations)', 'deductions.sec80G'],
                      ['80GG (Rent Paid)', 'deductions.sec80GG'],
                      ['80GGA (Research)', 'deductions.sec80GGA'],
                      ['80GGC (Pol. Party)', 'deductions.sec80GGC'],
                      ['80TTA / 80TTB Int.', 'deductions.sec80TTA_TTB'],
                      ['80U (Self Disab.)', 'deductions.sec80U'],
                      ['80P / 80JJAA Oth.', 'deductions.sec80P_Other'],
                    ] as const
                  ).map(([lbl, pathKey]) => (
                    <label key={pathKey} className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">{lbl}</span>
                      <input
                        type="number"
                        value={readNestedNumeric(pathKey)}
                        onChange={(e) => updateNestedNumeric(pathKey, Number(e.target.value) || 0)}
                        className="border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 font-mono tabular-nums bg-white dark:bg-slate-950 text-right"
                      />
                    </label>
                  ))}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-3">Section / Clause</th>
                      <th className="py-1.5 px-3">Description</th>
                      <th className="py-1.5 px-3 text-right">Claimed (₹)</th>
                      <th className="py-1.5 px-3 text-right">Old Regime Adm.</th>
                      <th className="py-1.5 px-3 text-right">New Regime Adm.</th>
                      <th className="py-1.5 px-3 text-right">Active Admissible</th>
                      <th className="py-1.5 px-3">Rule Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {workbook.page2.deductionRows
                      .filter((r) => r.claimed > 0 || r.admissibleSelected > 0 || r.key === 'via_80ccd' || r.key === 'via_80c' || r.key === 'via_80d')
                      .map((r) => (
                        <tr key={r.key}>
                          <td className="py-1.5 px-3 font-semibold text-[#0b3266] dark:text-sky-300">{r.sectionOrClause}</td>
                          <td className="py-1.5 px-3 text-slate-700 dark:text-slate-300">{r.title}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(r.claimed)}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(r.admissibleOld)}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(r.admissibleNew)}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold">{fmtInr(r.admissibleSelected)}</td>
                          <td className="py-1.5 px-3">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                r.eligibilityStatus === 'Allowed'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : r.eligibilityStatus === 'Capped'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              }`}
                            >
                              {r.eligibilityStatus}
                            </span>
                          </td>
                        </tr>
                      ))}
                    <tr className="bg-slate-50 dark:bg-slate-900 font-bold">
                      <td className="py-1.5 px-3" colSpan={3}>Total Eligible Chapter Deductions (Capped at Normal GTI)</td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(workbook.page2.totalDeductionsOld)}</td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(workbook.page2.totalDeductionsNew)}</td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#0b3266] dark:text-sky-300">{fmtInr(workbook.page1.eligibleChapterDeductionsSelected)}</td>
                      <td className="py-1.5 px-3 text-[10.5px] text-slate-500">Taxable Income: {fmtInr(workbook.page2.activeTaxSummary.taxableIncome)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* SECTION 8: COMPLETE SLAB-BY-SLAB TAX PROOF, TAX CREDITS & FINAL LIABILITY */}
            <section className="border border-[#6b91bc] dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#0b3266] text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wide">
                  8. Complete Tax Proof — Slab Working, Special Rates, Credits, Interest 234A/B/C &amp; Final Payable
                </span>
                <label className="inline-flex items-center gap-1.5 font-semibold text-sky-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editCreditsInWp}
                    onChange={(e) => setEditCreditsInWp(e.target.checked)}
                  />
                  <span>Edit Tax Credits, Reliefs &amp; Interest</span>
                </label>
              </div>
              {editCreditsInWp && (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                  {(
                    [
                      ['TDS Deducted (26AS)', 'creditsAndInterest.tdsDeducted'],
                      ['TCS Collected', 'creditsAndInterest.tcsCollected'],
                      ['Advance Tax Paid', 'creditsAndInterest.advanceTaxPaid'],
                      ['Self-Assessment Tax (140A)', 'creditsAndInterest.selfAssessmentTaxPaid'],
                      ['FTC (Form 67)', 'creditsAndInterest.foreignTaxCreditForm67'],
                      ['MAT / AMT Credit (115JAA)', 'creditsAndInterest.matOrAmtCreditUtilised'],
                      ['Sec 89 Salary Relief', 'reliefs.sec89SalaryArrearsRelief'],
                      ['Sec 90/91 DTAA Relief', 'reliefs.sec90_91DtaaRelief'],
                      ['234A Delay Months', 'creditsAndInterest.delayMonths234A'],
                      ['234B Months', 'creditsAndInterest.months234B'],
                      ['234C Interest (₹)', 'creditsAndInterest.defermentInterest234C'],
                    ] as const
                  ).map(([lbl, pathKey]) => (
                    <label key={pathKey} className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">{lbl}</span>
                      <input
                        type="number"
                        value={readNestedNumeric(pathKey)}
                        onChange={(e) => updateNestedNumeric(pathKey, Number(e.target.value) || 0)}
                        className="border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 font-mono tabular-nums bg-white dark:bg-slate-950 text-right"
                      />
                    </label>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                <div>
                  <div className="bg-slate-100 dark:bg-slate-800 px-3 py-1.5 font-bold text-slate-800 dark:text-slate-200">
                    Slab-by-Slab Normal Tax Breakdown ({workbook.page2.activeTaxSummary.regimeLabel})
                  </div>
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-1.5 px-3">Slab Range</th>
                        <th className="py-1.5 px-3 text-right">Income in Slab</th>
                        <th className="py-1.5 px-3 text-right">Rate</th>
                        <th className="py-1.5 px-3 text-right">Tax (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {workbook.workingPaper.taxProof.slabBreakdownActive.map((sb, i) => (
                        <tr key={i}>
                          <td className="py-1.5 px-3">{sb.rangeLabel}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(sb.incomeInSlab)}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">{sb.ratePct}%</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">{fmtInr(sb.taxAmount)}</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 dark:bg-slate-900 font-bold">
                        <td className="py-1.5 px-3" colSpan={3}>Total Normal Slab / Entity Tax</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(workbook.page2.activeTaxSummary.normalTax)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="p-3 space-y-1">
                  <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1">
                    Special Rates, Surcharge Marginal Relief &amp; Final Settlement Proof
                  </div>
                  {[
                    [`STCG u/s 111A @ ${workbook.rateCard.stcg111ARatePct}%`, workbook.page2.activeTaxSummary.stcg111ATax, false],
                    [`LTCG u/s 112A @ ${workbook.rateCard.ltcg112ARatePct}% (after ₹1.25L exempt)`, workbook.page2.activeTaxSummary.ltcg112ATax, false],
                    [`LTCG Other u/s 112 @ ${workbook.rateCard.ltcgOtherRatePct}% & Winnings/VDA @ ${workbook.rateCard.vdaGamingRatePct}%`, workbook.page2.activeTaxSummary.ltcgOtherTax + workbook.page2.activeTaxSummary.vdaGamingTax, false],
                    ['Less: Rebate u/s 87A / Cl. 156 (incl. Rebate Marginal Relief)', -workbook.page2.activeTaxSummary.rebateApplied, false],
                    [`Surcharge Before Marginal Relief (${workbook.workingPaper.taxProof.surchargeRatePct}%)`, workbook.workingPaper.taxProof.surchargeBeforeMarginalRelief, false],
                    ['Less: Surcharge Marginal Relief', -workbook.workingPaper.taxProof.marginalReliefSurcharge, false],
                    ['Net Surcharge Payable + MAT/AMT Additional', workbook.workingPaper.taxProof.surchargeAfterMarginalRelief + workbook.page2.activeTaxSummary.matOrAmtAdditional, false],
                    [`Add: Health & Education Cess @ ${workbook.rateCard.cessRatePct}%`, workbook.page2.activeTaxSummary.healthEduCess, false],
                    ['Gross Tax Liability', workbook.page2.activeTaxSummary.grossTaxLiability, true],
                    ['Less: Relief u/s 89 / 90 / 91', -workbook.page2.activeTaxSummary.reliefSec89_90_91, false],
                    [`Add: Interest u/s 234A (${fmtInr(workbook.page2.activeTaxSummary.interest234A)}) + 234B (${fmtInr(workbook.page2.activeTaxSummary.interest234B)}) + 234C (${fmtInr(workbook.page2.activeTaxSummary.interest234C)})`, workbook.page2.activeTaxSummary.totalInterest, false],
                    [`Less: TDS/TCS (${fmtInr(workbook.page2.activeTaxSummary.tdsTcsCredits)}) + Adv/SAT (${fmtInr(workbook.page2.activeTaxSummary.advanceAndSatCredits)}) + FTC/MAT (${fmtInr(workbook.page2.activeTaxSummary.ftcAndMatCredits)})`, -workbook.page2.activeTaxSummary.totalTaxPaidCredits, false],
                    [workbook.page2.activeTaxSummary.netTaxPayableOrRefund >= 0 ? 'NET TAX PAYABLE' : 'NET REFUND RECEIVABLE', Math.abs(workbook.page2.activeTaxSummary.netTaxPayableOrRefund), true],
                  ].map(([lbl, val, bold], i) => (
                    <div key={i} className={`flex justify-between py-0.5 ${bold ? 'font-bold text-[#0b3266] dark:text-sky-300 border-t border-slate-200 dark:border-slate-800 pt-1' : 'text-slate-700 dark:text-slate-300'}`}>
                      <span>{lbl}</span>
                      <span className="font-mono tabular-nums">{fmtInr(Number(val))}</span>
                    </div>
                  ))}
                  <div className="pt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {workbook.workingPaper.taxProof.marginalReliefNote}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== VIEW 3: COMPLETE TAX COMPLIANCE WORKFLOW (IMAGE 2) ==================== */}
      {workbookMode === 'working' && subView === 'workflow' && (
        <div className="bg-[#f4f8fd] dark:bg-slate-950 border-2 border-[#6b91bc] dark:border-slate-700 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-[#0b3266] text-white text-center py-3 px-4">
            <div className="text-base md:text-lg font-bold tracking-tight">
              Complete Tax Compliance Workflow – Income Tax, GST &amp; TDS
            </div>
            <div className="text-xs text-sky-200 mt-0.5">
              Computation · Taxation · Deductions · Forms · Returns – for All 15 Entities and Statuses (
              {workbook.actResolution.actTitle})
            </div>
          </div>

          {/* Main 3 Columns Matching Infographic Layout */}
          <div className="p-3 grid grid-cols-1 xl:grid-cols-12 gap-3">
            {/* Section 1: Income Heads & 7-Step Flow */}
            <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden flex flex-col">
              <div className="bg-[#0b3266] text-white px-3 py-2 font-bold text-xs uppercase tracking-wide">
                1. Income Heads &amp; Computation (5 Heads)
              </div>
              <div className="p-3 grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 text-xs">
                <div className="md:col-span-7 space-y-2.5">
                  {[
                    {
                      title: '1. Salary Income',
                      amount: workbook.page1.taxableSalary,
                      bullets: ['Gross Salary, Allowances, Perquisites', `Standard Ded / Relief (${wbInput.selectedRegime})`, 'Retirement Benefits, Gratuity'],
                    },
                    {
                      title: '2. House Property',
                      amount: workbook.page1.taxableHouseProperty,
                      bullets: ['Annual Value & Municipal Taxes', 'Standard Deduction (30%)', 'Housing Loan Interest & Loss Cap'],
                    },
                    {
                      title: '3. Business / Profession',
                      amount: workbook.page1.taxableBusiness,
                      bullets: ['Gross Receipts & Expenses', 'Tax Depreciation & 43B(h) MSME', 'Regular Books vs 44AD / 44ADA / 44AE'],
                    },
                    {
                      title: '4. Capital Gains',
                      amount: workbook.page1.taxableCapitalGains,
                      bullets: ['STCG (111A 20%) / LTCG (112A 12.5%)', 'Cost / Indexation Grandfathering', 'Exemptions u/s 54–54F & Loss Set-off'],
                    },
                    {
                      title: '5. Other Sources',
                      amount: workbook.page1.taxableOtherSources,
                      bullets: ['Interest, Dividend, Family Pension', 'Winnings & VDA (30% Special)', 'Permitted Deductions u/s 57'],
                    },
                  ].map((h) => (
                    <div key={h.title} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
                      <div className="flex items-center justify-between font-bold text-[#0b3266] dark:text-sky-300">
                        <span>{h.title}</span>
                        <span className="font-mono tabular-nums">{fmtInr(h.amount)}</span>
                      </div>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {h.bullets.map((b) => (
                          <li key={b}>• {b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* Vertical 7-Step Flow */}
                <div className="md:col-span-5 bg-[#eef5fc] dark:bg-slate-800/70 rounded-lg p-2.5 border border-[#a5c1de] dark:border-slate-700 flex flex-col justify-between">
                  <div className="text-[11px] font-bold text-center text-[#0b3266] dark:text-sky-300 uppercase mb-1">
                    Computation Steps
                  </div>
                  <div className="space-y-1">
                    {[
                      '1. Collect Income Details',
                      '2. Compute Each Head',
                      '3. Set-off Losses',
                      `4. Apply ${is2025 ? 'Ch. VIII Clauses' : 'Deductions 80C–80U'}`,
                      '5. Compute Gross Total Income',
                      `6. Apply ${is2025 ? 'Cl. 156' : '87A'} Relief`,
                      '7. Compute Taxable Income',
                    ].map((step, i, arr) => (
                      <div key={step} className="flex flex-col items-center">
                        <div className="w-full text-center py-1.5 px-1.5 rounded border border-[#7ea3cc] dark:border-slate-600 bg-white dark:bg-slate-900 font-semibold text-[11px] text-slate-900 dark:text-slate-100">
                          {step}
                        </div>
                        {i < arr.length - 1 && (
                          <ArrowDown className="w-3.5 h-3.5 text-[#0b3266] dark:text-sky-400 my-0.5" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Deduction & Tax Calculation + Live Summary */}
            <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden flex flex-col">
              <div className="bg-[#0b3266] text-white px-3 py-2 font-bold text-xs uppercase tracking-wide">
                2. Deduction &amp; Tax Calculation ({is2025 ? '2025 Act' : '1961 Act'})
              </div>
              <div className="p-3 space-y-3 text-xs flex-1">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50/70 dark:bg-slate-800/40">
                    <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1.5">
                      {is2025 ? 'Major Chapter VIII Clauses' : 'Deductions (Major Sections)'}
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                      {workbook.page2.deductionRows.slice(0, 7).map((d) => (
                        <li key={d.key} className="flex items-start gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{d.sectionOrClause}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50/70 dark:bg-slate-800/40">
                    <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1.5">
                      Tax Calculation Steps
                    </div>
                    <ol className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 list-decimal list-inside">
                      <li>Compute Total Income</li>
                      <li>Apply Special Rate (111A / 112A)</li>
                      <li>Apply Slab + Surcharge</li>
                      <li>Add Health &amp; Edu. Cess ({workbook.rateCard.cessRatePct}%)</li>
                      <li>Apply {is2025 ? 'Cl. 156' : '87A'} Rebate</li>
                      <li>Adjust TDS / TCS / Adv Tax</li>
                      <li>Compute Net Refund / Demand</li>
                    </ol>
                  </div>
                </div>

                {/* Regimes Box */}
                <div className="border border-[#89a8c9] dark:border-slate-700 rounded-lg overflow-hidden">
                  <div className="bg-[#dfeaf7] dark:bg-slate-800 text-[#0b3266] dark:text-sky-300 font-bold text-center py-1 text-[11px]">
                    Tax Regimes Comparator ({workbook.rateCard.act === 'ACT_2025' ? 'IT Act 2025' : 'IT Act 1961'})
                  </div>
                  <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-700 p-2 text-[11px]">
                    <div className="pr-2 space-y-1">
                      <div className="font-bold text-slate-900 dark:text-white">
                        Old Regime — {fmtInr(workbook.page2.oldRegime.totalTax)}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        All Ch. VI-A / Exemptions · Std Ded ₹ {(workbook.rateCard.oldStandardDeductionSalary / 1000).toFixed(0)}k
                      </div>
                    </div>
                    <div className="pl-2 space-y-1">
                      <div className="font-bold text-[#0b3266] dark:text-sky-300">
                        New / Default — {fmtInr(workbook.page2.newRegime.totalTax)}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        Lower Slabs · Rebate up to ₹ {(workbook.rateCard.newRebate87AThreshold / 100000).toFixed(0)}L · Std Ded ₹ {(workbook.rateCard.newStandardDeductionSalary / 1000).toFixed(0)}k
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Tax Summary Table */}
                <div className="border border-[#89a8c9] dark:border-slate-700 rounded-lg overflow-hidden">
                  <div className="bg-[#dfeaf7] dark:bg-slate-800 text-[#0b3266] dark:text-sky-300 font-bold text-center py-1 text-[11px]">
                    Tax Summary (Live Active Assessee)
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-[11.5px]">
                    {[
                      ['Gross Total Income (after Set-off)', fmtInr(workbook.page1.gtiAfterSetOff)],
                      ['Less: Eligible Deductions', fmtInr(-workbook.page1.eligibleChapterDeductionsSelected)],
                      ['Total Taxable Income (288A Rounded)', fmtInr(workbook.page2.activeTaxSummary.taxableIncome)],
                      ['Tax on Normal + Special Rates (Net of 87A)', fmtInr(Math.max(0, workbook.page2.activeTaxSummary.normalTax + workbook.page2.activeTaxSummary.specialRateTax - workbook.page2.activeTaxSummary.rebateApplied))],
                      [`Add: Surcharge + Cess @ ${workbook.rateCard.cessRatePct}%`, fmtInr(workbook.page2.activeTaxSummary.surcharge + workbook.page2.activeTaxSummary.healthEduCess)],
                      ['Total Gross Tax Payable', fmtInr(workbook.page2.activeTaxSummary.grossTaxLiability)],
                    ].map(([k, v], i) => (
                      <div key={i} className={`px-2.5 py-1 flex justify-between ${i === 5 ? 'bg-[#dbeafe] dark:bg-[#13294b] font-bold' : ''}`}>
                        <span>{k}</span>
                        <span className="font-mono tabular-nums font-semibold">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: GST & TDS Compliance */}
            <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden flex flex-col">
              <div className="bg-[#0b3266] text-white px-3 py-2 font-bold text-xs uppercase tracking-wide">
                3. GST &amp; TDS Compliance
              </div>
              <div className="p-3 space-y-3 text-xs flex-1">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50/70 dark:bg-slate-800/40">
                    <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1.5">
                      A. GST – Key Steps
                    </div>
                    <ol className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 list-decimal list-inside">
                      <li>Collect GST Details &amp; Registration</li>
                      <li>Prepare Outward/Inward per Portal</li>
                      <li>GSTR-1 – Outward Supplies</li>
                      <li>GSTR-3B – Summary Return</li>
                      <li>GSTR-9 – Annual Return</li>
                      <li>GSTR-9C – Reconciliation</li>
                      <li>Reconcile GSTR-2B ITC &amp; File</li>
                    </ol>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50/70 dark:bg-slate-800/40">
                    <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1.5">
                      B. TDS – Key Steps
                    </div>
                    <ol className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 list-decimal list-inside">
                      <li>Identify {is2025 ? 'Cl. 392–394' : 'Sec 192–206C'}</li>
                      <li>Calculate TDS / TCS Liability</li>
                      <li>Deposit via Challan 281</li>
                      <li>File 24Q / 26Q / 27Q / 27EQ</li>
                      <li>Generate Form 16 / 16A / 27D</li>
                      <li>Reconcile with 26AS &amp; Books</li>
                      <li>File Corrections if Short</li>
                    </ol>
                  </div>
                </div>

                {/* C. Important Forms & Returns */}
                <div className="border border-[#89a8c9] dark:border-slate-700 rounded-lg overflow-hidden">
                  <div className="bg-[#dfeaf7] dark:bg-slate-800 text-[#0b3266] dark:text-sky-300 font-bold text-center py-1 text-[11px]">
                    C. Important Forms &amp; Returns
                  </div>
                  <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-700 p-2 text-[11px] text-slate-700 dark:text-slate-300">
                    <ul className="space-y-0.5 pr-2">
                      <li className="font-bold text-slate-900 dark:text-white">Income Tax Forms</li>
                      <li>• ITR-1 to ITR-7 &amp; ITR-U</li>
                      <li>• Form 3CA/3CB-3CD &amp; 10B/10BB</li>
                      <li>• Form 15CA / 15CB &amp; Form 67</li>
                      <li>• Form 26AS, AIS, TIS &amp; 16/16A</li>
                    </ul>
                    <ul className="space-y-0.5 pl-2">
                      <li className="font-bold text-slate-900 dark:text-white">GST Forms</li>
                      <li>• GSTR-1, 1A, 2A, 2B, 3B</li>
                      <li>• GSTR-4, CMP-08, 9, 9C, 10, 11</li>
                      <li>• GSTR-5, 5A, 6, 7, 8 &amp; ITC-04</li>
                      <li>• E-Invoice &amp; E-Way Bill</li>
                    </ul>
                  </div>
                </div>

                {/* D. Compliance Checklist */}
                <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-[#eef5fc] dark:bg-slate-800/60">
                  <div className="font-bold text-[#0b3266] dark:text-sky-300 text-[11px] mb-1">
                    D. Statutory Compliance Checklist
                  </div>
                  <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-800 dark:text-slate-200">
                    <div>✓ File Income Tax, GST &amp; TDS Returns before Due Date</div>
                    <div>✓ Reconcile AIS/TIS/26AS, GSTR-2B &amp; 43B(h) MSME Creditors</div>
                    <div>✓ Archive Signed Working Papers &amp; Acknowledgements for 8 Years (ICAI SQC-1)</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Entity-Wise Detailed Workflow (6 Core Cards + Full 15-Entity Switcher) */}
          <div className="mx-3 mb-3 bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden">
            <div className="bg-[#0b3266] text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-xs uppercase tracking-wide">
                4. Entity-Wise Detailed Workflow (All 15 Statutory Entities)
              </span>
              <select
                aria-label="Inspect Workflow for Specific Entity"
                value={workflowEntityFocus}
                onChange={(e) => setWorkflowEntityFocus(e.target.value as MasterEntityType)}
                className="bg-white text-slate-900 rounded px-2 py-0.5 text-xs font-bold"
              >
                {MASTER_ENTITY_TYPES.map((ent) => (
                  <option key={ent} value={ent}>
                    Inspect Entity: {ent}
                  </option>
                ))}
              </select>
            </div>

            {/* 6 Summary Cards mirroring A–F */}
            <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              {[
                { label: 'A. Individual', entity: 'Individual' as MasterEntityType, steps: ['Compute Income (5 Heads)', 'Apply Deductions (80C–80U / Ch.VIII)', 'Calculate Tax & 87A Relief', 'File ITR-1 to ITR-4'] },
                { label: 'B. HUF', entity: 'HUF' as MasterEntityType, steps: ['Verify Clubbing (Salary N/A)', 'Compute HP / Biz / CG / OS', 'Apply Eligible Deductions', 'File ITR-2 / ITR-3 / ITR-4'] },
                { label: 'C. Partnership Firm / Proprietor', entity: 'Partnership Firm' as MasterEntityType, steps: ['Compute Business Books Profit', 'Apply 40(b) / Cl.35(e) Cap', 'Set-off Losses & AMT 18.5%', 'File ITR-3 / ITR-4 / ITR-5'] },
                { label: 'D. LLP', entity: 'LLP' as MasterEntityType, steps: ['Reconcile MCA LLP Form 8', '44AD Prohibited — Regular Books', 'Compute Flat 30% + Sur + Cess', 'File ITR-5 & 3CD if Audited'] },
                { label: 'E. Company (Dom. / For.)', entity: 'Domestic Company' as MasterEntityType, steps: ['Schedule III PBT -> ICDS Adj.', '115BAA (22%) vs MAT (15%) / 35% For.', 'Tax Audit 3CA-3CD & ROC AOC-4', 'File ITR-6 with DSC'] },
                { label: 'F. Trusts (Pvt/Pub/Char/Rel)', entity: 'Charitable Trust' as MasterEntityType, steps: ['85% Application & 11(5) Modes', 'Anonymous 115BBC / MMR Check', 'Form 10B / 10BB Audit Report', 'File ITR-7 / ITR-5'] },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  onClick={() => setWorkflowEntityFocus(card.entity)}
                  className={`text-left p-2.5 rounded-lg border transition cursor-pointer ${
                    workflowEntityFocus === card.entity
                      ? 'border-[#0b3266] bg-[#e7f1fb] dark:bg-[#13294b] dark:border-sky-400'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-[#7ea3cc]'
                  }`}
                >
                  <div className="font-bold text-[#0b3266] dark:text-sky-300 mb-1.5">
                    {card.label}
                  </div>
                  <ol className="space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300 list-decimal list-inside">
                    {card.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                </button>
              ))}
            </div>

            {/* Active Selected Entity Detailed Rules Card (covers AOP, BOI, Co-op, Foreign Co, Private Trust, etc.) */}
            {(() => {
              const r = MASTER_ENTITY_RULES[workflowEntityFocus];
              return (
                <div className="mx-3 mb-3 p-3 rounded-lg border border-[#9bb5d3] dark:border-slate-700 bg-[#eef5fc] dark:bg-slate-800/70 text-xs grid grid-cols-1 lg:grid-cols-3 gap-3">
                  <div>
                    <div className="font-bold text-[#0b3266] dark:text-sky-300">
                      {r.entity} — Return &amp; Rate Framework
                    </div>
                    <div className="mt-1 text-slate-800 dark:text-slate-200">
                      <strong>Default Return:</strong> {r.defaultItr} (Alternates: {r.alternateItrs.join(', ')})
                    </div>
                    <div className="mt-0.5 text-slate-700 dark:text-slate-300">
                      <strong>Minimum Tax / Regime:</strong>{' '}
                      {is2025 ? r.minimumTaxFramework2025 : r.minimumTaxFramework1961}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      {r.entitySpecificRules.join(' ')}
                    </div>
                  </div>
                  <div>
                    <div className="font-bold text-[#0b3266] dark:text-sky-300">
                      Mandatory Workflow Steps
                    </div>
                    <ol className="mt-1 space-y-0.5 list-decimal list-inside text-slate-800 dark:text-slate-200">
                      {r.workflowSteps.map((ws) => (
                        <li key={ws}>{ws}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <div className="font-bold text-[#0b3266] dark:text-sky-300">
                      Required Schedules &amp; Evidence
                    </div>
                    <div className="mt-1 text-slate-800 dark:text-slate-200">
                      <strong>Schedules:</strong> {r.keySchedules.join(' · ')}
                    </div>
                    <div className="mt-1 text-slate-700 dark:text-slate-300">
                      <strong>Documents:</strong> {r.supportingDocHints.join(', ')}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setWbInput((p) => ({ ...p, entityType: workflowEntityFocus }));
                        setSubView('page1');
                      }}
                      className="mt-2 px-2.5 py-1 rounded bg-[#0b3266] text-white font-bold text-[11px] cursor-pointer"
                    >
                      Apply {workflowEntityFocus} to Master Working →
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Footer 4 Action Panels Wired to Live App Modules */}
          <div className="px-3 pb-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#0b3266] text-white px-3 py-1.5 font-bold">Key Schedules &amp; Reports</div>
              <div className="p-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateSuite?.('accounting', 'financials')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Landmark className="w-3 h-3 text-[#0b3266] dark:text-sky-400" />
                  <span>Balance Sheet &amp; P&amp;L</span>
                </button>
                <button
                  type="button"
                  onClick={() => (onOpenFormStudio ? onOpenFormStudio() : onNavigateInternalTab?.('dashboard'))}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileCheck2 className="w-3 h-3 text-[#0b3266] dark:text-sky-400" />
                  <span>ITR Schedules</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSuite?.('audit', 'dashboard')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold cursor-pointer"
                >
                  Tax Audit Report (3CD)
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#0b3266] text-white px-3 py-1.5 font-bold">Reconciliation</div>
              <div className="p-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateInternalTab?.('imports')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold cursor-pointer"
                >
                  26AS, AIS, TIS Import
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSuite?.('tds', 'fvu_recon')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Users className="w-3 h-3 text-[#0b3266] dark:text-sky-400" />
                  <span>TDS Challan &amp; 26AS</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSuite?.('gst', 'reconcile')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Receipt className="w-3 h-3 text-[#0b3266] dark:text-sky-400" />
                  <span>GSTR-2B Recon</span>
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#0b3266] text-white px-3 py-1.5 font-bold">Utilities</div>
              <div className="p-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubView('rate_engine')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold cursor-pointer"
                >
                  Statutory Rate Engine
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateInternalTab?.('dashboard')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold cursor-pointer"
                >
                  Interest 234A/B/C
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateInternalTab?.('calendar')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CalendarClock className="w-3 h-3 text-[#0b3266] dark:text-sky-400" />
                  <span>Due Date Calendar</span>
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-[#7ea3cc] dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#0b3266] text-white px-3 py-1.5 font-bold">Final Steps</div>
              <div className="p-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateInternalTab?.('tracker')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold cursor-pointer"
                >
                  File Returns (ITR)
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateInternalTab?.('notices')}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-semibold cursor-pointer"
                >
                  Track Acknowledgement
                </button>
                <button
                  type="button"
                  onClick={() => exportMasterWorkbookAsPdf(workbook)}
                  className="px-2 py-1 rounded bg-[#0b3266] text-white font-semibold cursor-pointer"
                >
                  Download Pack
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 4: CONFIGURABLE STATUTORY RATE ENGINE ==================== */}
      {workbookMode === 'working' && subView === 'rate_engine' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-[#0b3266] dark:text-white flex items-center gap-1.5">
                <Scale className="w-4 h-4" />
                <span>Configurable Year-Wise Statutory Rate Engine ({workbook.rateCard.id})</span>
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                Effective: {workbook.rateCard.effectiveFrom} to {workbook.rateCard.effectiveTo} ·{' '}
                {workbook.rateCard.legalCitation}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCustomRateOverride(null);
                notify('Reset statutory rate card to notified Finance Act defaults.', 'info');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset to Notified Rates</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {[
              ['Health & Edu Cess %', 'cessRatePct', workbook.rateCard.cessRatePct],
              ['New Std Deduction (Salary)', 'newStandardDeductionSalary', workbook.rateCard.newStandardDeductionSalary],
              ['Old Std Deduction (Salary)', 'oldStandardDeductionSalary', workbook.rateCard.oldStandardDeductionSalary],
              ['New 87A/Cl.156 Rebate Threshold', 'newRebate87AThreshold', workbook.rateCard.newRebate87AThreshold],
              ['New Rebate Max (₹)', 'newRebate87AMax', workbook.rateCard.newRebate87AMax],
              ['STCG 111A Special Rate %', 'stcg111ARatePct', workbook.rateCard.stcg111ARatePct],
              ['LTCG 112A Special Rate %', 'ltcg112ARatePct', workbook.rateCard.ltcg112ARatePct],
              ['LTCG 112A Annual Exemption', 'ltcg112AAnnualExemption', workbook.rateCard.ltcg112AAnnualExemption],
              ['Firm / LLP Flat Rate %', 'firmLlpRatePct', workbook.rateCard.firmLlpRatePct],
              ['Domestic Co. 115BAA Rate %', 'domesticCoConcessional115BAAPct', workbook.rateCard.domesticCoConcessional115BAAPct],
              ['Foreign Co. Base Rate %', 'foreignCoRatePct', workbook.rateCard.foreignCoRatePct],
              ['Inter-Head HP Loss Cap (₹)', 'hpLossInterHeadCap', workbook.rateCard.hpLossInterHeadCap],
            ].map(([lbl, key, val]) => (
              <label key={String(key)} className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">{lbl}</span>
                <input
                  type="number"
                  step="0.5"
                  value={Number(val)}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCustomRateOverride((prev) => ({
                      ...(prev || {}),
                      [key as string]: isNaN(n) ? 0 : n,
                    }));
                  }}
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-950 font-semibold"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-800 px-3 py-1.5 font-bold text-[#0b3266] dark:text-sky-300">
                New / Default Tax Regime Slab Table (Configurable)
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {workbook.rateCard.newSlabs.map((b, i) => (
                  <div key={i} className="px-3 py-1.5 flex justify-between font-mono tabular-nums">
                    <span>
                      ₹ {b.from.toLocaleString('en-IN')} –{' '}
                      {b.to === null ? 'Above' : `₹ ${b.to.toLocaleString('en-IN')}`}
                    </span>
                    <span className="font-bold">{b.ratePct}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="bg-[#e7f1fb] dark:bg-slate-800 px-3 py-1.5 font-bold text-[#0b3266] dark:text-sky-300 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" />
                <span>Entity Corporate, Firm, MAT &amp; Surcharge Parameters</span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="px-3 py-1.5 flex justify-between">
                  <span>Partnership Firm / LLP Rate</span>
                  <span className="font-mono font-bold">{workbook.rateCard.firmLlpRatePct}% + {workbook.rateCard.firmLlpSurchargeAbove1CrPct}% Sur (&gt;1 Cr)</span>
                </div>
                <div className="px-3 py-1.5 flex justify-between">
                  <span>Domestic Co. Regular / 115BAA</span>
                  <span className="font-mono font-bold">{workbook.rateCard.domesticCoRegularRatePct}% / {workbook.rateCard.domesticCoConcessional115BAAPct}% (+10% Sur)</span>
                </div>
                <div className="px-3 py-1.5 flex justify-between">
                  <span>Foreign Company Rate</span>
                  <span className="font-mono font-bold">{workbook.rateCard.foreignCoRatePct}% (+{workbook.rateCard.foreignCoSurcharge1to10CrPct}%/{workbook.rateCard.foreignCoSurchargeAbove10CrPct}% Sur)</span>
                </div>
                <div className="px-3 py-1.5 flex justify-between">
                  <span>MAT (115JB / Cl.206) &amp; AMT (115JC)</span>
                  <span className="font-mono font-bold">{workbook.rateCard.domesticCoMatRatePct}% MAT · {workbook.rateCard.amtRateGeneralPct}% / {workbook.rateCard.amtRateCoopPct}% Co-op AMT</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 6: SUPPLEMENTAL SCHEDULES (CG / NR / FTC / FA / AL) ==================== */}
      {workbookMode === 'working' && subView === 'schedules_2025' && (
        <TaxWorkbookSupplementalSchedules
          record={masterWorkbookToTaxComputationRecord(workbook)}
          fy={wbInput.fy}
          governingAct={workbook.actResolution.actTitle}
        />
      )}

      <ProvenanceInspectorModal
        provenance={inspectedProvenance}
        onClose={() => setInspectedProvenance(null)}
      />
    </div>
  );
};
