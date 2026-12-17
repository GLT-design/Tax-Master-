import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AppState, FixedAssetItem } from '../../types';
import { money, todayISO, uid } from '../../utils/tds';
import { determineGoverningTaxAct } from '../../utils/statutoryTaxEngine';
import {
  computeDayCountInFy,
  computeFixedAssetScheduleSummary,
  getDefaultScheduleIIPreset,
  getFyBounds,
  SCHEDULE_II_ASSET_CATALOG,
} from '../../utils/fixedAssetDepreciationEngine';
import { useUiFeedback } from '../UiFeedback';
import {
  Building2,
  Calculator,
  Download,
  FileSpreadsheet,
  Layers,
  Pencil,
  Plus,
  Scale,
  Trash2,
  X,
} from 'lucide-react';

export interface FixedAssetDepreciationScheduleProps {
  state: AppState;
  activeClient?: string;
  activeFy: string;
  suiteContext: 'accounting' | 'company_tax';
  onMutateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  // Optional corporate/accounting integration props
  companyType?: string;
  effectiveTaxRatePct?: number;
  netProfitBooks?: number;
  msmeDisallowed?: number;
  disallowance40a?: number;
  onChangeDisallowance40a?: (val: number) => void;
  onApplyNetAdjustmentToCompanyTax?: (depAdjustment: number, timingDiff: number) => void;
}

type ScheduleViewTab = 'dual' | 'companies_slm' | 'it_block_wdv' | 'deferred_tax';

function buildInitialDraft(fy: string): Partial<FixedAssetItem> {
  const defaultPreset = SCHEDULE_II_ASSET_CATALOG[2]; // Plant & Machinery 15 Yrs
  return {
    assetName: '',
    assetTag: '',
    scheduleIIClass: defaultPreset.id,
    blockCategory: defaultPreset.blockCategory,
    bookMethod: 'SLM (Companies Act Sch II)',
    usefulLifeYears: defaultPreset.usefulLifeYears,
    residualValuePct: defaultPreset.residualValuePct,
    putToUseDate: `${fy.slice(0, 4)}-04-01`,
    originalCost: 500000,
    openingWdvBooks: 500000,
    accumulatedDepBooks: 0,
    openingWdvTax: 500000,
    additions180Plus: 0,
    additionsUnder180: 0,
    deletions: 0,
    saleConsideration: 0,
    bookDepRatePct: defaultPreset.slmRatePct,
    taxDepRatePct: defaultPreset.taxBlockRatePct,
    additionalDepEligible: false,
    additionalDepRatePct: 20,
    remarks: '',
  };
}

export const FixedAssetDepreciationSchedule: React.FC<FixedAssetDepreciationScheduleProps> = ({
  state,
  activeClient,
  activeFy,
  suiteContext,
  onMutateState,
  companyType,
  effectiveTaxRatePct,
  netProfitBooks = 0,
  msmeDisallowed = 0,
  disallowance40a = 0,
  onChangeDisallowance40a,
  onApplyNetAdjustmentToCompanyTax,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const [viewTab, setViewTab] = useState<ScheduleViewTab>('dual');
  const [showForm, setShowForm] = useState<boolean>(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [assetDraft, setAssetDraft] = useState<Partial<FixedAssetItem>>(() => buildInitialDraft(activeFy));

  const isConcessionalRegime = Boolean(
    companyType && (companyType.includes('115BAA') || companyType.includes('115BAB'))
  );
  const [allowAdditionalDep, setAllowAdditionalDep] = useState<boolean>(() => !isConcessionalRegime);
  const effectiveAddDepAllowed = isConcessionalRegime ? false : allowAdditionalDep;

  const [selectedTaxRatePct, setSelectedTaxRatePct] = useState<number>(
    effectiveTaxRatePct ?? (companyType?.includes('115BAB') ? 17.16 : 25.168)
  );
  const resolvedTaxRatePct = effectiveTaxRatePct ?? selectedTaxRatePct;

  const governingResolution = useMemo(
    () =>
      determineGoverningTaxAct({
        fy: activeFy,
        yearMode: state.ui?.yearMode || 'fy',
        ty: state.ui?.ty,
      }),
    [activeFy, state.ui?.yearMode, state.ui?.ty]
  );

  const scopedAssets = useMemo(
    () =>
      (state.fixedAssets || []).filter(
        (a) => a.fy === activeFy && (!activeClient || a.code === activeClient)
      ),
    [state.fixedAssets, activeFy, activeClient]
  );

  const summary = useMemo(
    () =>
      computeFixedAssetScheduleSummary({
        assets: scopedAssets,
        fy: activeFy,
        governingAct: governingResolution.governingAct,
        effectiveTaxRatePct: resolvedTaxRatePct,
        allowAdditionalDep: effectiveAddDepAllowed,
      }),
    [scopedAssets, activeFy, governingResolution.governingAct, resolvedTaxRatePct, effectiveAddDepAllowed]
  );

  const fyBounds = useMemo(() => getFyBounds(activeFy), [activeFy]);
  const draftDayCheck = useMemo(
    () => computeDayCountInFy(assetDraft.putToUseDate || todayISO(), activeFy, assetDraft.disposalDate),
    [assetDraft.putToUseDate, assetDraft.disposalDate, activeFy]
  );

  const clientName = useMemo(() => {
    const match = (state.clients || []).find((c) => c.code === activeClient);
    return match ? `${match.code} · ${match.name}` : activeClient || 'All Clients';
  }, [state.clients, activeClient]);

  const handleSelectScheduleIIClass = (presetId: string) => {
    const preset = SCHEDULE_II_ASSET_CATALOG.find((p) => p.id === presetId);
    if (!preset) return;
    const isWdvBook = assetDraft.bookMethod === 'WDV (Books)';
    setAssetDraft((prev) => ({
      ...prev,
      scheduleIIClass: preset.id,
      blockCategory: preset.blockCategory,
      usefulLifeYears: preset.usefulLifeYears,
      residualValuePct: preset.residualValuePct,
      bookDepRatePct: isWdvBook ? preset.wdvBooksRatePct : preset.slmRatePct,
      taxDepRatePct: preset.taxBlockRatePct,
      additionalDepEligible:
        preset.blockCategory === 'Plant & Machinery (15%)' ? prev.additionalDepEligible : false,
    }));
  };

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onMutateState) {
      notify('State mutation handler unavailable in this view.', 'error');
      return;
    }
    const cleanName = assetDraft.assetName?.trim();
    if (!cleanName) {
      notify('Enter an asset or block description.', 'error');
      return;
    }

    const fallbackPreset = getDefaultScheduleIIPreset(
      (assetDraft.blockCategory as FixedAssetItem['blockCategory']) || 'Plant & Machinery (15%)',
      assetDraft.scheduleIIClass
    );

    const payload: FixedAssetItem = {
      id: editingAssetId || `fa-${uid()}`,
      code: activeClient || (state.clients || [])[0]?.code || 'C001',
      fy: activeFy,
      assetName: cleanName,
      assetTag: assetDraft.assetTag?.trim() || undefined,
      blockCategory:
        (assetDraft.blockCategory as FixedAssetItem['blockCategory']) || fallbackPreset.blockCategory,
      scheduleIIClass: assetDraft.scheduleIIClass || fallbackPreset.id,
      bookMethod: assetDraft.bookMethod || 'SLM (Companies Act Sch II)',
      usefulLifeYears: Math.max(1, Number(assetDraft.usefulLifeYears) || fallbackPreset.usefulLifeYears),
      residualValuePct:
        assetDraft.residualValuePct !== undefined
          ? Number(assetDraft.residualValuePct)
          : fallbackPreset.residualValuePct,
      putToUseDate: assetDraft.putToUseDate || `${activeFy.slice(0, 4)}-04-01`,
      originalCost: Number(assetDraft.originalCost) || 0,
      openingWdvBooks: Number(assetDraft.openingWdvBooks) || 0,
      accumulatedDepBooks: Number(assetDraft.accumulatedDepBooks) || 0,
      openingWdvTax: Number(assetDraft.openingWdvTax) || 0,
      additions180Plus: Number(assetDraft.additions180Plus) || 0,
      additionsUnder180: Number(assetDraft.additionsUnder180) || 0,
      deletions: Number(assetDraft.deletions) || 0,
      disposalDate: assetDraft.disposalDate || undefined,
      saleConsideration:
        assetDraft.saleConsideration !== undefined ? Number(assetDraft.saleConsideration) : undefined,
      bookDepRatePct: Number(assetDraft.bookDepRatePct) || fallbackPreset.slmRatePct,
      taxDepRatePct: Number(assetDraft.taxDepRatePct) || fallbackPreset.taxBlockRatePct,
      additionalDepEligible: Boolean(assetDraft.additionalDepEligible),
      additionalDepRatePct: Number(assetDraft.additionalDepRatePct) || 20,
      governingAct: governingResolution.governingAct,
      remarks: assetDraft.remarks?.trim() || undefined,
    };

    if (editingAssetId) {
      onMutateState(
        (prev) => ({
          ...prev,
          fixedAssets: (prev.fixedAssets || []).map((fa) => (fa.id === editingAssetId ? payload : fa)),
        }),
        `Updated Fixed Asset ${payload.assetName} (${payload.blockCategory})`
      );
      notify('Fixed Asset Updated', 'success', `${payload.assetName} recalculated under SLM & IT Block WDV.`);
    } else {
      onMutateState(
        (prev) => ({
          ...prev,
          fixedAssets: [payload, ...(prev.fixedAssets || [])],
        }),
        `Added Fixed Asset ${payload.assetName} (${payload.blockCategory})`
      );
      notify('Fixed Asset Added', 'success', `${payload.assetName} added to FY ${activeFy} schedule.`);
    }

    setEditingAssetId(null);
    setAssetDraft(buildInitialDraft(activeFy));
    setShowForm(false);
  };

  const handleEditAsset = (asset: FixedAssetItem) => {
    const preset = getDefaultScheduleIIPreset(asset.blockCategory, asset.scheduleIIClass);
    setEditingAssetId(asset.id);
    setAssetDraft({
      ...asset,
      scheduleIIClass: asset.scheduleIIClass || preset.id,
      bookMethod: asset.bookMethod || 'SLM (Companies Act Sch II)',
      usefulLifeYears: asset.usefulLifeYears ?? preset.usefulLifeYears,
      residualValuePct: asset.residualValuePct ?? preset.residualValuePct,
      originalCost: asset.originalCost ?? asset.openingWdvBooks,
      accumulatedDepBooks: asset.accumulatedDepBooks ?? 0,
      saleConsideration: asset.saleConsideration ?? asset.deletions,
      additionalDepEligible: Boolean(asset.additionalDepEligible),
      additionalDepRatePct: asset.additionalDepRatePct ?? 20,
    });
    setShowForm(true);
  };

  const handleDeleteAsset = async (asset: FixedAssetItem) => {
    if (!onMutateState) return;
    const confirmed = await confirmAction({
      title: 'Delete Fixed Asset Entry',
      message: `Remove "${asset.assetName}" (${asset.blockCategory}) from FY ${activeFy} Fixed Asset & Depreciation Schedule?`,
      confirmLabel: 'Remove Asset',
      danger: true,
    });
    if (!confirmed) return;
    onMutateState(
      (prev) => ({
        ...prev,
        fixedAssets: (prev.fixedAssets || []).filter((x) => x.id !== asset.id),
      }),
      `Removed Fixed Asset ${asset.assetName}`
    );
    notify('Asset Removed', 'info', `${asset.assetName} removed from schedule.`);
  };

  const handleExportScheduleXlsx = () => {
    const wb = XLSX.utils.book_new();

    const slmSheetRows = summary.slmRows.map((r, idx) => ({
      'Sr No': idx + 1,
      'Asset / Description': r.asset.assetName,
      'Schedule II Class': r.preset.label,
      Method: r.method,
      'Put To Use Date': r.asset.putToUseDate,
      'Useful Life (Yrs)': r.usefulLifeYears,
      'Residual %': r.residualValuePct,
      'Days Used in FY': `${r.daysUsedInFy}/${r.daysInFy}`,
      'Opening Gross Block (INR)': r.openingGrossBlock,
      'Additions Gross (INR)': r.additionsGross,
      'Disposals Gross (INR)': r.disposalsGross,
      'Closing Gross Block (INR)': r.closingGrossBlock,
      'Opening Acc Dep (INR)': r.openingAccDep,
      'Depreciation For Year (INR)': r.depreciationForYear,
      'Acc Dep On Disposals (INR)': r.accDepOnDisposals,
      'Closing Acc Dep (INR)': r.closingAccDep,
      'Opening Net Block (INR)': r.openingNetBlock,
      'Closing Net Block (INR)': r.closingNetBlock,
      'Profit / (Loss) On Disposal (INR)': r.profitOrLossOnDisposal,
    }));

    const itBlockSheetRows = summary.taxSchedule.blockRows.map((b) => ({
      'IT Act Block': b.blockCategory,
      'Rule 5 / Clause Ref': b.rule5Part,
      'Rate %': b.statutoryRatePct,
      'Assets Count': b.assetCount,
      'Opening WDV (INR)': b.openingWdvTax,
      'Additions >= 180 Days (INR)': b.additions180Plus,
      'Additions < 180 Days (INR)': b.additionsUnder180,
      'Deletions / Money Payable (INR)': b.deletionsMoneyPayable,
      'Qualifying Full-Rate Base (INR)': b.eligibleFullRateBase,
      'Qualifying Half-Rate Base (INR)': b.eligibleHalfRateBase,
      'Normal Dep @ Full Rate (INR)': b.normalDepFullRate,
      'Normal Dep @ 50% Half Rate (INR)': b.normalDepHalfRate,
      'Addl Dep u/s 32(1)(iia) (INR)': b.additionalDepSec32iia,
      'Total Allowable Tax Dep (INR)': b.totalTaxDepreciation,
      'Closing Tax WDV (INR)': b.closingWdvTax,
      'STCG u/s 50 (INR)': b.stcgSec50,
    }));

    const dtaDtlSheetRows = [
      {
        Particulars: 'Client / FY',
        Value: `${clientName} · FY ${activeFy}`,
        StatutoryBasis: governingResolution.actTitle,
      },
      {
        Particulars: 'Total Companies Act Book Depreciation (Schedule II SLM)',
        Value: summary.totals.totalBookDepSlm,
        StatutoryBasis: 'Companies Act 2013 · Schedule II',
      },
      {
        Particulars: 'Total Income Tax Act Block Depreciation (WDV)',
        Value: summary.totals.totalTaxDepWdv,
        StatutoryBasis: summary.taxSchedule.statutoryRef,
      },
      {
        Particulars: 'Annual Timing Difference (Tax Dep - Book Dep)',
        Value: summary.totals.depreciationTimingDiff,
        StatutoryBasis: summary.totals.deferredTaxDirection,
      },
      {
        Particulars: `Annual Deferred Tax Charge / (Credit) @ ${resolvedTaxRatePct}%`,
        Value: summary.totals.annualDeferredTaxImpact,
        StatutoryBasis: 'AS-22 / Ind AS 12',
      },
      {
        Particulars: 'Closing Net Block (Companies Act Books)',
        Value: summary.totals.closingNetBlockBooks,
        StatutoryBasis: 'Schedule III PPE Carrying Value',
      },
      {
        Particulars: 'Closing WDV (Income Tax Block)',
        Value: summary.totals.closingWdvTax,
        StatutoryBasis: 'IT Act Tax Base',
      },
      {
        Particulars: `Closing Cumulative Deferred Tax Balance @ ${resolvedTaxRatePct}%`,
        Value: summary.totals.closingDeferredTaxBalance,
        StatutoryBasis: 'Cumulative WDV Timing Diff',
      },
    ];

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(slmSheetRows), 'Companies_Act_SLM_SchII');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itBlockSheetRows), 'IT_Act_Block_WDV_Cl18');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dtaDtlSheetRows), 'Deferred_Tax_AS22');
    XLSX.writeFile(wb, `Fixed_Assets_Depreciation_${activeClient || 'ALL'}_${activeFy}.xlsx`);
    notify('Depreciation Schedule Exported', 'success', 'Exported Companies Act SLM, IT Act Block WDV (Cl. 18) & AS-22 DTA/DTL.');
  };

  const itSectionBadge = governingResolution.governingAct === 'ACT_2025' ? 'IT Act 2025 · Cl. 33' : 'IT Act 1961 · Sec 32';
  const adjustedBusinessProfit = Math.max(
    0,
    netProfitBooks +
      summary.totals.totalBookDepSlm -
      summary.totals.totalTaxDepWdv +
      msmeDisallowed +
      disallowance40a
  );
  const estCurrentTaxProvision = Math.round((adjustedBusinessProfit * resolvedTaxRatePct) / 100);

  return (
    <div className="space-y-4 text-xs text-slate-900 dark:text-slate-100">
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white uppercase">
              Fixed Asset &amp; Depreciation Schedule
            </h2>
            <span className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Companies Act 2013 · Sch II (SLM)
            </span>
            <span className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-[11px] font-bold text-amber-900 dark:text-amber-200">
              {itSectionBadge} (Block WDV)
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Scope: <span className="font-semibold text-slate-800 dark:text-slate-200">{clientName}</span> · FY{' '}
            <span className="font-mono font-semibold">{activeFy}</span> · Full-Rate ≥ 180 Days Cutoff:{' '}
            <span className="font-mono font-semibold">{fyBounds.cutoff180DaysIso}</span> · Suite:{' '}
            <span className="font-semibold">{suiteContext === 'company_tax' ? 'Company Tax & MCA' : 'Accounting Suite'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px]">
            <input
              type="checkbox"
              disabled={isConcessionalRegime}
              checked={effectiveAddDepAllowed}
              onChange={(e) => setAllowAdditionalDep(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span className="font-semibold whitespace-nowrap">
              Sec 32(1)(iia) Addl. Dep (20%)
            </span>
          </label>

          {onMutateState && (
            <button
              type="button"
              onClick={() => {
                if (showForm && !editingAssetId) {
                  setShowForm(false);
                } else {
                  setEditingAssetId(null);
                  setAssetDraft(buildInitialDraft(activeFy));
                  setShowForm(true);
                }
              }}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showForm && !editingAssetId ? 'Close Form' : 'Add Fixed Asset'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportScheduleXlsx}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Schedule (XLSX)</span>
          </button>
        </div>
      </div>

      {isConcessionalRegime && (
        <div className="px-3.5 py-2 rounded border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-[11px] text-amber-950 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>
            <strong>Regime Guard ({companyType}):</strong> Additional Depreciation u/s 32(1)(iia) is statutorily disallowed under Sec 115BAA / Sec 115BAB. Only normal Block WDV depreciation is allowed.
          </span>
          <span className="font-mono font-bold whitespace-nowrap">ETR {resolvedTaxRatePct}%</span>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Closing Net Block · Books (SLM)
          </div>
          <div className="text-lg font-extrabold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
            {money(summary.totals.closingNetBlockBooks)}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Gross {money(summary.totals.closingGrossBooks)} · Acc Dep {money(summary.totals.closingAccDepBooks)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Closing WDV · {itSectionBadge}
          </div>
          <div className="text-lg font-extrabold font-mono tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
            {money(summary.totals.closingWdvTax)}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Opening {money(summary.totals.openingWdvTax)} · Sec 50 STCG {money(summary.totals.totalStcgSec50)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            FY Depreciation (Books vs IT)
          </div>
          <div className="text-lg font-extrabold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
            {money(summary.totals.totalBookDepSlm)} <span className="text-slate-400 text-xs font-sans">vs</span>{' '}
            <span className="text-blue-700 dark:text-blue-400">{money(summary.totals.totalTaxDepWdv)}</span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {summary.totals.assetCount} asset item(s) · Addl Dep {money(summary.taxSchedule.totals.additionalDepSec32iia)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            AS-22 / Ind AS 12 Deferred Tax
          </div>
          <div className="text-lg font-extrabold font-mono tabular-nums mt-1 text-amber-800 dark:text-amber-300">
            {money(summary.totals.annualDeferredTaxImpact)}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
            {summary.totals.deferredTaxDirection} @ {resolvedTaxRatePct}%
          </div>
        </div>
      </div>

      {/* Add / Edit Asset Drawer Form */}
      {showForm && onMutateState && (
        <form
          onSubmit={handleSaveAsset}
          className="bg-white dark:bg-slate-900 rounded-md border border-slate-300 dark:border-slate-700 p-4 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wide text-slate-900 dark:text-white">
                {editingAssetId ? 'Edit Fixed Asset Schedule Entry' : 'Add Fixed Asset Schedule Entry'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Schedule II preset automatically populates useful life, 5% residual value, SLM rate, and IT Act Rule 5 block rate.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingAssetId(null);
              }}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              title="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Asset Description *</span>
              <input
                required
                value={assetDraft.assetName || ''}
                onChange={(e) => setAssetDraft({ ...assetDraft, assetName: e.target.value })}
                placeholder="e.g., CNC Milling Machine / Dell Servers"
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 bg-white dark:bg-slate-800"
              />
            </label>

            <label className="flex flex-col gap-1 lg:col-span-2">
              <span className="font-semibold">Companies Act Sch II Class (Auto-fills Life, SLM &amp; IT Block)</span>
              <select
                value={assetDraft.scheduleIIClass || ''}
                onChange={(e) => handleSelectScheduleIIClass(e.target.value)}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 bg-white dark:bg-slate-800 font-semibold"
              >
                {SCHEDULE_II_ASSET_CATALOG.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} · {p.blockCategory}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Book Depreciation Method</span>
              <select
                value={assetDraft.bookMethod || 'SLM (Companies Act Sch II)'}
                onChange={(e) => {
                  const nextMethod = e.target.value as 'SLM (Companies Act Sch II)' | 'WDV (Books)';
                  const preset = getDefaultScheduleIIPreset(
                    (assetDraft.blockCategory as FixedAssetItem['blockCategory']) || 'Plant & Machinery (15%)',
                    assetDraft.scheduleIIClass
                  );
                  setAssetDraft({
                    ...assetDraft,
                    bookMethod: nextMethod,
                    bookDepRatePct: nextMethod === 'WDV (Books)' ? preset.wdvBooksRatePct : preset.slmRatePct,
                  });
                }}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 bg-white dark:bg-slate-800 font-semibold"
              >
                <option value="SLM (Companies Act Sch II)">SLM (Companies Act Sch II)</option>
                <option value="WDV (Books)">WDV (Books)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Put-to-Use Date (Auto &lt;180d Check)</span>
              <input
                type="date"
                value={assetDraft.putToUseDate || ''}
                onChange={(e) => {
                  const newDate = e.target.value;
                  const dc = computeDayCountInFy(newDate, activeFy, assetDraft.disposalDate);
                  const currentAddTotal =
                    (Number(assetDraft.additions180Plus) || 0) + (Number(assetDraft.additionsUnder180) || 0);
                  setAssetDraft((prev) => ({
                    ...prev,
                    putToUseDate: newDate,
                    ...(dc.isAcquiredInFy && currentAddTotal > 0
                      ? dc.isUnder180Days
                        ? { additions180Plus: 0, additionsUnder180: currentAddTotal }
                        : { additions180Plus: currentAddTotal, additionsUnder180: 0 }
                      : {}),
                  }));
                }}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono bg-white dark:bg-slate-800"
              />
              <span className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono">
                {draftDayCheck.isAcquiredInFy
                  ? `${draftDayCheck.daysUsed}/${draftDayCheck.daysInFy} days (${draftDayCheck.isUnder180Days ? '< 180d → 50% Tax Rate' : '≥ 180d → Full Rate'})`
                  : 'Held prior to FY (Full Year)'}
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Original Cost (Gross Block ₹)</span>
              <input
                type="number"
                min={0}
                value={assetDraft.originalCost ?? 0}
                onChange={(e) => setAssetDraft({ ...assetDraft, originalCost: Number(e.target.value) || 0 })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Opening Net Block Books (₹)</span>
              <input
                type="number"
                min={0}
                value={assetDraft.openingWdvBooks ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setAssetDraft((prev) => ({
                    ...prev,
                    openingWdvBooks: val,
                    accumulatedDepBooks: Math.max(0, (Number(prev.originalCost) || val) - val),
                  }));
                }}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Opening WDV · IT Act (₹)</span>
              <input
                type="number"
                min={0}
                value={assetDraft.openingWdvTax ?? 0}
                onChange={(e) => setAssetDraft({ ...assetDraft, openingWdvTax: Number(e.target.value) || 0 })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Additions ≥ 180 Days (₹)</span>
              <input
                type="number"
                min={0}
                value={assetDraft.additions180Plus ?? 0}
                onChange={(e) => setAssetDraft({ ...assetDraft, additions180Plus: Number(e.target.value) || 0 })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Additions &lt; 180 Days (Half Rate ₹)</span>
              <input
                type="number"
                min={0}
                value={assetDraft.additionsUnder180 ?? 0}
                onChange={(e) => setAssetDraft({ ...assetDraft, additionsUnder180: Number(e.target.value) || 0 })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Deletions / Money Payable (₹)</span>
              <input
                type="number"
                min={0}
                value={assetDraft.deletions ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setAssetDraft({ ...assetDraft, deletions: val, saleConsideration: val });
                }}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
              />
            </label>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[11px]">Life (Yr)</span>
                <input
                  type="number"
                  min={1}
                  value={assetDraft.usefulLifeYears ?? 15}
                  onChange={(e) => {
                    const yrs = Math.max(1, Number(e.target.value) || 1);
                    const resPct = Number(assetDraft.residualValuePct ?? 5);
                    const slm = Number(((100 - resPct) / yrs).toFixed(2));
                    setAssetDraft({
                      ...assetDraft,
                      usefulLifeYears: yrs,
                      bookDepRatePct: assetDraft.bookMethod === 'WDV (Books)' ? assetDraft.bookDepRatePct : slm,
                    });
                  }}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[11px]">Res %</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={assetDraft.residualValuePct ?? 5}
                  onChange={(e) => {
                    const resPct = Math.max(0, Math.min(50, Number(e.target.value) || 0));
                    const yrs = Math.max(1, Number(assetDraft.usefulLifeYears) || 15);
                    const slm = Number(((100 - resPct) / yrs).toFixed(2));
                    setAssetDraft({
                      ...assetDraft,
                      residualValuePct: resPct,
                      bookDepRatePct: assetDraft.bookMethod === 'WDV (Books)' ? assetDraft.bookDepRatePct : slm,
                    });
                  }}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[11px]">IT Rate %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={assetDraft.taxDepRatePct ?? 15}
                  onChange={(e) => setAssetDraft({ ...assetDraft, taxDepRatePct: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-800"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-[11px]">
              <input
                type="checkbox"
                disabled={assetDraft.blockCategory !== 'Plant & Machinery (15%)'}
                checked={Boolean(assetDraft.additionalDepEligible)}
                onChange={(e) => setAssetDraft({ ...assetDraft, additionalDepEligible: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span className="font-semibold">
                Eligible for New Manufacturing Plant &amp; Machinery Additional Dep u/s 32(1)(iia) (20% / 10%)
              </span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingAssetId(null);
                }}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 font-bold cursor-pointer"
              >
                {editingAssetId ? 'Update Fixed Asset' : 'Save Fixed Asset'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Segmented View Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {(
          [
            { id: 'dual', label: 'Dual Register (SLM vs WDV)', icon: Layers },
            { id: 'companies_slm', label: 'Companies Act Sch II (SLM)', icon: Building2 },
            { id: 'it_block_wdv', label: `IT Act Block WDV (${governingResolution.governingAct === 'ACT_2025' ? 'Cl. 33' : 'Sec 32'})`, icon: Scale },
            { id: 'deferred_tax', label: 'Deferred Tax (AS-22) & Provision', icon: Calculator },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = viewTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewTab(tab.id)}
              className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* VIEW 1: DUAL REGISTER */}
      {viewTab === 'dual' && (
        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold">
              <tr>
                <th className="py-2.5 px-3">Asset &amp; Statutory Classification</th>
                <th className="py-2.5 px-3 font-mono">Put to Use / Days</th>
                <th className="py-2.5 px-3 text-right">Op. Net Books</th>
                <th className="py-2.5 px-3 text-right">Op. WDV Tax</th>
                <th className="py-2.5 px-3 text-right">Add ≥180d / &lt;180d</th>
                <th className="py-2.5 px-3 text-right">Book Dep (SLM)</th>
                <th className="py-2.5 px-3 text-right">IT Dep (WDV)</th>
                <th className="py-2.5 px-3 text-right">Closing Net Books</th>
                <th className="py-2.5 px-3 text-right">Closing WDV Tax</th>
                {onMutateState && <th className="py-2.5 px-3 text-center">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {summary.slmRows.map((slmRow, i) => {
                const taxRow = summary.taxSchedule.assetRows[i];
                return (
                  <tr key={slmRow.asset.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-sans">
                      <div className="font-bold text-slate-900 dark:text-white">{slmRow.asset.assetName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {slmRow.asset.blockCategory} · {slmRow.usefulLifeYears}y ({slmRow.residualValuePct}% res) ·{' '}
                        {slmRow.method === 'SLM (Companies Act Sch II)' ? 'SLM' : 'WDV'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px]">
                      <div>{slmRow.asset.putToUseDate || '—'}</div>
                      <div className="text-slate-500">{slmRow.daysUsedInFy}/{slmRow.daysInFy}d</div>
                    </td>
                    <td className="py-2.5 px-3 text-right">{money(slmRow.openingNetBlock)}</td>
                    <td className="py-2.5 px-3 text-right">{money(taxRow.openingWdvTax)}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {money(taxRow.additions180Plus)} / {money(taxRow.additionsUnder180)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold">{money(slmRow.depreciationForYear)}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-blue-700 dark:text-blue-400">
                      {money(taxRow.totalTaxDep)}
                    </td>
                    <td className="py-2.5 px-3 text-right">{money(slmRow.closingNetBlock)}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                      {money(taxRow.closingWdvTax)}
                    </td>
                    {onMutateState && (
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEditAsset(slmRow.asset)}
                          className="p-1 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white mr-1 cursor-pointer"
                          title="Edit Asset"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAsset(slmRow.asset)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Delete Asset"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {summary.slmRows.length === 0 && (
                <tr>
                  <td colSpan={onMutateState ? 10 : 9} className="py-8 text-center font-sans text-slate-500">
                    No fixed assets recorded for FY {activeFy}. Click <strong>Add Fixed Asset</strong> to build the Companies Act SLM &amp; Income Tax Act WDV schedules.
                  </td>
                </tr>
              )}
            </tbody>
            {summary.slmRows.length > 0 && (
              <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-300 dark:border-slate-700 font-mono tabular-nums font-bold">
                <tr>
                  <td colSpan={2} className="py-2.5 px-3 font-sans uppercase text-[11px]">
                    Total ({summary.totals.assetCount} Assets)
                  </td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.openingNetBlockBooks)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.openingWdvTax)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.additionsTotal)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.totalBookDepSlm)}</td>
                  <td className="py-2.5 px-3 text-right text-blue-700 dark:text-blue-400">
                    {money(summary.totals.totalTaxDepWdv)}
                  </td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.closingNetBlockBooks)}</td>
                  <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                    {money(summary.totals.closingWdvTax)}
                  </td>
                  {onMutateState && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {/* VIEW 2: COMPANIES ACT 2013 SCHEDULE II SLM (SCHEDULE III PPE FORMAT) */}
      {viewTab === 'companies_slm' && (
        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              <span>Property, Plant &amp; Equipment Note — Companies Act, 2013 Schedule II (SLM Pro-Rata)</span>
            </div>
            <span className="text-[11px] font-mono text-slate-500">Residual Floor Default: 5% · Day-Basis Pro-Rata</span>
          </div>
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold">
              <tr>
                <th className="py-2.5 px-3">Asset &amp; Sch II Life</th>
                <th className="py-2.5 px-3 text-right">Op. Gross</th>
                <th className="py-2.5 px-3 text-right">Additions</th>
                <th className="py-2.5 px-3 text-right">Disposals</th>
                <th className="py-2.5 px-3 text-right">Cl. Gross</th>
                <th className="py-2.5 px-3 text-right">Op. Acc Dep</th>
                <th className="py-2.5 px-3 text-right">Dep (Year)</th>
                <th className="py-2.5 px-3 text-right">Cl. Acc Dep</th>
                <th className="py-2.5 px-3 text-right">Net Block (Cl.)</th>
                <th className="py-2.5 px-3 text-right">5% Res. Floor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {summary.slmRows.map((r) => (
                <tr key={r.asset.id}>
                  <td className="py-2.5 px-3 font-sans">
                    <div className="font-bold">{r.asset.assetName}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {r.preset.scheduleIIRef} · {r.usefulLifeYears} Yrs · {r.daysUsedInFy}/{r.daysInFy}d
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">{money(r.openingGrossBlock)}</td>
                  <td className="py-2.5 px-3 text-right">{money(r.additionsGross)}</td>
                  <td className="py-2.5 px-3 text-right">{money(r.disposalsGross)}</td>
                  <td className="py-2.5 px-3 text-right font-semibold">{money(r.closingGrossBlock)}</td>
                  <td className="py-2.5 px-3 text-right">{money(r.openingAccDep)}</td>
                  <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-amber-300">
                    {money(r.depreciationForYear)}
                  </td>
                  <td className="py-2.5 px-3 text-right">{money(r.closingAccDep)}</td>
                  <td className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                    {money(r.closingNetBlock)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-500">{money(r.residualValueFloor)}</td>
                </tr>
              ))}
              {summary.slmRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-8 text-center font-sans text-slate-500">
                    No assets found for FY {activeFy}.
                  </td>
                </tr>
              )}
            </tbody>
            {summary.slmRows.length > 0 && (
              <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-300 dark:border-slate-700 font-mono tabular-nums font-bold">
                <tr>
                  <td className="py-2.5 px-3 font-sans uppercase text-[11px]">Schedule III Total</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.openingGrossBooks)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.additionsTotal)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.disposalsGrossBooks)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.closingGrossBooks)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.openingAccDepBooks)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.totalBookDepSlm)}</td>
                  <td className="py-2.5 px-3 text-right">{money(summary.totals.closingAccDepBooks)}</td>
                  <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                    {money(summary.totals.closingNetBlockBooks)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-500">—</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {/* VIEW 3: INCOME TAX ACT BLOCK WDV (SEC 32 / CLAUSE 33 / FORM 3CD CL 18) */}
      {viewTab === 'it_block_wdv' && (
        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Scale className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              <span>{summary.taxSchedule.statutoryRef} — Form 3CD Clause 18 Block Summary</span>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              Proviso 2 Half-Rate (&lt;180d) · Sec 50 STCG Guard Active
            </span>
          </div>
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold">
              <tr>
                <th className="py-2.5 px-3">Block of Assets (Rule 5)</th>
                <th className="py-2.5 px-3 text-right">Rate</th>
                <th className="py-2.5 px-3 text-right">Op. WDV</th>
                <th className="py-2.5 px-3 text-right">Add ≥180d</th>
                <th className="py-2.5 px-3 text-right">Add &lt;180d</th>
                <th className="py-2.5 px-3 text-right">Deletions</th>
                <th className="py-2.5 px-3 text-right">Normal Full</th>
                <th className="py-2.5 px-3 text-right">Normal 50%</th>
                <th className="py-2.5 px-3 text-right">Addl. 32(1)(iia)</th>
                <th className="py-2.5 px-3 text-right">Total IT Dep</th>
                <th className="py-2.5 px-3 text-right">Closing WDV</th>
                <th className="py-2.5 px-3 text-right">Sec 50 STCG</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {summary.taxSchedule.blockRows.map((b) => (
                <tr key={b.blockCategory} className={b.assetCount === 0 ? 'opacity-60' : ''}>
                  <td className="py-2.5 px-3 font-sans">
                    <div className="font-bold">{b.blockCategory}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {b.rule5Part} · {b.assetCount} item(s)
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">{b.statutoryRatePct}%</td>
                  <td className="py-2.5 px-3 text-right">{money(b.openingWdvTax)}</td>
                  <td className="py-2.5 px-3 text-right">{money(b.additions180Plus)}</td>
                  <td className="py-2.5 px-3 text-right">{money(b.additionsUnder180)}</td>
                  <td className="py-2.5 px-3 text-right">{money(b.deletionsMoneyPayable)}</td>
                  <td className="py-2.5 px-3 text-right">{money(b.normalDepFullRate)}</td>
                  <td className="py-2.5 px-3 text-right">{money(b.normalDepHalfRate)}</td>
                  <td className="py-2.5 px-3 text-right">{money(b.additionalDepSec32iia)}</td>
                  <td className="py-2.5 px-3 text-right font-bold text-blue-700 dark:text-blue-400">
                    {money(b.totalTaxDepreciation)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                    {money(b.closingWdvTax)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-rose-700 dark:text-rose-400">
                    {b.stcgSec50 > 0 ? money(b.stcgSec50) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-300 dark:border-slate-700 font-mono tabular-nums font-bold">
              <tr>
                <td colSpan={2} className="py-2.5 px-3 font-sans uppercase text-[11px]">
                  Total Block WDV Schedule
                </td>
                <td className="py-2.5 px-3 text-right">{money(summary.taxSchedule.totals.openingWdvTax)}</td>
                <td className="py-2.5 px-3 text-right">{money(summary.taxSchedule.totals.additions180Plus)}</td>
                <td className="py-2.5 px-3 text-right">{money(summary.taxSchedule.totals.additionsUnder180)}</td>
                <td className="py-2.5 px-3 text-right">{money(summary.taxSchedule.totals.deletionsMoneyPayable)}</td>
                <td className="py-2.5 px-3 text-right">{money(summary.taxSchedule.totals.normalDepFullRate)}</td>
                <td className="py-2.5 px-3 text-right">{money(summary.taxSchedule.totals.normalDepHalfRate)}</td>
                <td className="py-2.5 px-3 text-right">{money(summary.taxSchedule.totals.additionalDepSec32iia)}</td>
                <td className="py-2.5 px-3 text-right text-blue-700 dark:text-blue-400">
                  {money(summary.taxSchedule.totals.totalTaxDepreciation)}
                </td>
                <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                  {money(summary.taxSchedule.totals.closingWdvTax)}
                </td>
                <td className="py-2.5 px-3 text-right text-rose-700 dark:text-rose-400">
                  {summary.taxSchedule.totals.totalStcgSec50 > 0 ? money(summary.taxSchedule.totals.totalStcgSec50) : '—'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* VIEW 4: DEFERRED TAX (AS-22 / IND AS 12) & TAX PROVISION */}
      {viewTab === 'deferred_tax' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <div className="font-bold text-slate-900 dark:text-white">
                AS-22 / Ind AS 12 Deferred Tax Working
              </div>
              {!effectiveTaxRatePct && (
                <label className="inline-flex items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">ETR %</span>
                  <input
                    type="number"
                    step="0.01"
                    value={selectedTaxRatePct}
                    onChange={(e) => setSelectedTaxRatePct(Number(e.target.value) || 25.168)}
                    className="w-20 px-2 py-0.5 border border-slate-300 dark:border-slate-700 rounded font-mono text-right bg-white dark:bg-slate-800"
                  />
                </label>
              )}
            </div>

            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Books Depreciation (Companies Act Sch II SLM)</span>
              <span className="font-mono tabular-nums font-bold">{money(summary.totals.totalBookDepSlm)}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Income Tax Depreciation ({itSectionBadge})</span>
              <span className="font-mono tabular-nums font-bold">{money(summary.totals.totalTaxDepWdv)}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Annual Timing Difference (Tax Dep − Book Dep)</span>
              <span className="font-mono tabular-nums font-bold">{money(summary.totals.depreciationTimingDiff)}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Cumulative WDV Timing Diff (Closing Book − Closing Tax)</span>
              <span className="font-mono tabular-nums font-bold">{money(summary.totals.cumulativeWdvTimingDiff)}</span>
            </div>
            <div className="flex justify-between py-1.5 font-bold text-amber-800 dark:text-amber-300">
              <span>{summary.totals.deferredTaxDirection} (@ {resolvedTaxRatePct}%)</span>
              <span className="font-mono tabular-nums">{money(summary.totals.annualDeferredTaxImpact)}</span>
            </div>
            <div className="flex justify-between py-1 text-[11px] text-slate-600 dark:text-slate-400">
              <span>Closing Balance Sheet DTL / DTA Provision</span>
              <span className="font-mono tabular-nums font-semibold">
                {money(summary.totals.closingDeferredTaxBalance)}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <div className="font-bold text-slate-900 dark:text-white">
                PGBP Depreciation Bridge &amp; Current Tax Impact
              </div>
              <span className="text-[11px] font-mono text-slate-500">{governingResolution.actTitle}</span>
            </div>

            {suiteContext === 'accounting' ? (
              <>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Net Profit as per P&amp;L (Books)</span>
                  <span className="font-mono tabular-nums font-bold">{money(netProfitBooks)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Add: Book Depreciation u/s 123 (Disallowed)</span>
                  <span className="font-mono tabular-nums">+{money(summary.totals.totalBookDepSlm)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Less: Income Tax Block Depreciation ({itSectionBadge})</span>
                  <span className="font-mono tabular-nums">−{money(summary.totals.totalTaxDepWdv)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Add: MSME Sec 43B(h) Overdue Disallowance</span>
                  <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">+{money(msmeDisallowed)}</span>
                </div>
                {onChangeDisallowance40a && (
                  <div className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-slate-800">
                    <span>Add: Sec 40(a) / Cl. 35 TDS Default Disallowance (₹)</span>
                    <input
                      type="number"
                      value={disallowance40a}
                      onChange={(e) => onChangeDisallowance40a(Number(e.target.value) || 0)}
                      className="w-28 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-right font-mono bg-white dark:bg-slate-800"
                    />
                  </div>
                )}
                <div className="flex justify-between py-1.5 font-bold">
                  <span>Taxable Business Income → Est. Provision ({resolvedTaxRatePct}%)</span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {money(adjustedBusinessProfit)} → {money(estCurrentTaxProvision)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Add Back: Companies Act Schedule II Depreciation</span>
                  <span className="font-mono tabular-nums font-bold">+{money(summary.totals.totalBookDepSlm)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Less: Allowable IT Act Depreciation ({itSectionBadge})</span>
                  <span className="font-mono tabular-nums font-bold">−{money(summary.totals.totalTaxDepWdv)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Net PGBP Depreciation Adjustment (Book − Tax)</span>
                  <span className="font-mono tabular-nums font-bold">
                    {money(summary.totals.totalBookDepSlm - summary.totals.totalTaxDepWdv)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Sec 50 STCG on Block Exhaustion</span>
                  <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                    {money(summary.totals.totalStcgSec50)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                  Under Sec 115JB (MAT), depreciation on Books (excluding revaluation depreciation) is governed by Schedule II, while Normal Corporate Computation replaces Book Dep with IT Block WDV Depreciation.
                </p>
                {onApplyNetAdjustmentToCompanyTax && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyNetAdjustmentToCompanyTax(
                        summary.totals.totalBookDepSlm - summary.totals.totalTaxDepWdv,
                        summary.totals.depreciationTimingDiff
                      )
                    }
                    className="w-full py-2 rounded bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 font-bold cursor-pointer"
                  >
                    Sync Book vs IT Depreciation Diff into Tax &amp; MAT Calculator
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
