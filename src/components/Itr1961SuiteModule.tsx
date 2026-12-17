import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  ItrFilingRecord,
  ItrFormType,
  ItrFormWorkbenchState,
  ItrReturnVersionSnapshot,
  ItrVersionFilingType,
} from '../types';
import {
  buildActSpecificItrJson,
  computeDualActReturnSummary,
  createReturnVersionSnapshot,
  evaluateItrEligibility,
  ITR_1961_FORM_SPECS,
  validateActSpecificReturn,
} from '../utils/dualActItrEngine';
import { createDefaultHeadSchedules, ITR_FORM_TYPES } from '../utils/practiceSuites';
import { buildItrFormPayload, downloadItrFormAsPdf, downloadItrFormAsWord } from '../utils/itrFormExport';
import { ayOf, todayISO, uid } from '../utils/tds';
import { decodeUploadedTextBuffer } from '../utils/xmlFinancialEngine';
import { useUiFeedback } from './UiFeedback';
import {
  archiveSuiteFileToVault,
  decodeTextBufferSmart,
  unpackSuiteFiles,
} from '../utils/suiteUploadKit';
import { registerRecognizedUploadIntoState } from '../utils/documentRepositoryEngine';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  FileCheck2,
  FileJson,
  FileText,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';

interface Itr1961SuiteModuleProps {
  state: AppState;
  activeClientCode: string;
  initialForm?: ItrFormType;
  focusSeq?: number;
  onSaveWorkbench: (wb: ItrFormWorkbenchState, syncItr?: ItrFilingRecord) => void;
  onSaveVersionSnapshot: (snap: ItrReturnVersionSnapshot) => void;
  onOpenUniversalImport?: () => void;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
}

const FILING_TYPES_1961: ItrVersionFilingType[] = [
  'Original 139(1)',
  'Revised 139(5)',
  'Belated 139(4)',
  'Updated 139(8A)',
  'Rectification 154',
  'Reassessment 148',
];

export const Itr1961SuiteModule: React.FC<Itr1961SuiteModuleProps> = ({
  state,
  activeClientCode,
  initialForm = 'ITR-1',
  focusSeq,
  onSaveWorkbench,
  onSaveVersionSnapshot,
  onOpenUniversalImport,
  onMutateState,
}) => {
  const { notify } = useUiFeedback();
  const [selectedForm, setSelectedForm] = useState<ItrFormType>(initialForm);
  useEffect(() => {
    if (focusSeq !== undefined && initialForm) {
      setSelectedForm(initialForm);
    }
  }, [initialForm, focusSeq]);
  const [filingType, setFilingType] = useState<ItrVersionFilingType>('Original 139(1)');
  const [versionNotes, setVersionNotes] = useState('');
  const [ackDraft, setAckDraft] = useState('');
  const [compareVersionId, setCompareVersionId] = useState<string>('');
  const importJsonRef = useRef<HTMLInputElement>(null);

  const clientObj = useMemo(
    () =>
      (state.clients || []).find((c) => c.code === activeClientCode) ||
      (state.clients || [])[0] ||
      state.deductors[0],
    [state.clients, state.deductors, activeClientCode]
  );

  const resolvedCode = activeClientCode || clientObj?.code || 'CL001';
  const fy = state.ui.fy;
  const ay = ayOf(fy);

  // Scoped storage key strictly isolated to Income-tax Act, 1961
  const scopedKey = `${resolvedCode}|${fy}|${selectedForm}|ACT_1961`;
  const legacyKey = `${resolvedCode}|${fy}|${selectedForm}`;

  const baseWb: ItrFormWorkbenchState = useMemo(() => {
    const existing = state.itrWorkbenches?.[scopedKey] || state.itrWorkbenches?.[legacyKey];
    if (existing && existing.actRegime === 'ACT_1961') {
      return { ...existing, key: scopedKey, headSchedules: createDefaultHeadSchedules(existing.headSchedules) };
    }
    const comp = (state.taxComputations || []).find((c) => c.code === resolvedCode && c.fy === fy);
    const schedules = createDefaultHeadSchedules(comp?.headSchedules);
    if (comp && !comp.headSchedules) {
      if (schedules.salary) schedules.salary.basicAndAllowances = comp.salaryIncome || 0;
      if (schedules.pgbp) schedules.pgbp.netProfitAsPerBooks = comp.businessIncome || 0;
      if (schedules.capitalGains) schedules.capitalGains.ltcgOthers = comp.capitalGains || 0;
      if (schedules.otherSources) schedules.otherSources.fdAndBondsInterest = comp.otherSources || 0;
    }
    return {
      key: scopedKey,
      code: resolvedCode,
      fy,
      itrForm: selectedForm,
      actRegime: 'ACT_1961',
      taxRegime: selectedForm === 'ITR-5' || selectedForm === 'ITR-7' ? 'Old' : 'New',
      filingSection:
        selectedForm === 'ITR-U'
          ? '139(8A) Updated Return'
          : selectedForm === 'ITR-7'
          ? '139(4A) Trust / Institution'
          : filingType,
      residentialStatus: 'ROR',
      housePropertiesCount: 1,
      itrUWindow: '0-12m (25%)',
      headSchedules: schedules,
      tdsCreditClaimed: comp?.tdsAndAdvanceTax || 0,
      tcsCreditClaimed: 0,
      advanceTaxPaid: comp?.advanceTaxPaid || 0,
      selfAssessmentPaid: comp?.selfAssessmentTax || 0,
      updatedAt: new Date().toISOString(),
    };
  }, [state.itrWorkbenches, state.taxComputations, scopedKey, legacyKey, resolvedCode, fy, selectedForm, filingType]);

  const [draftMap, setDraftMap] = useState<Record<string, ItrFormWorkbenchState>>({});
  const wb = draftMap[scopedKey] || baseWb;

  const patchWb = (patch: Partial<ItrFormWorkbenchState>) => {
    setDraftMap((prev) => ({
      ...prev,
      [scopedKey]: { ...(prev[scopedKey] || baseWb), ...patch, key: scopedKey, actRegime: 'ACT_1961', updatedAt: new Date().toISOString() },
    }));
  };

  const patchHead = <K extends keyof NonNullable<ItrFormWorkbenchState['headSchedules']>>(
    head: K,
    patch: Partial<NonNullable<ItrFormWorkbenchState['headSchedules'][K]>>
  ) => {
    const cur = createDefaultHeadSchedules(wb.headSchedules);
    patchWb({
      headSchedules: {
        ...cur,
        [head]: { ...(cur[head] as any), ...(patch as any) },
      },
    });
  };

  const spec = ITR_1961_FORM_SPECS[selectedForm];

  const calcSummary = useMemo(
    () =>
      computeDualActReturnSummary({
        act: 'ACT_1961',
        form: selectedForm,
        wb,
        fy,
      }),
    [selectedForm, wb, fy]
  );

  const eligibility = useMemo(
    () =>
      evaluateItrEligibility({
        form: selectedForm,
        act: 'ACT_1961',
        entityCategory: (clientObj as any)?.category || calcSummary.entityType,
        residentialStatus: wb.residentialStatus,
        totalIncome: calcSummary.statutory.taxableIncome,
        housePropertiesCount: wb.housePropertiesCount,
        pgbpIncome: calcSummary.headTotals.pgbpComputedNet,
        pgbpTurnover: wb.headSchedules.pgbp?.grossTurnoverOrReceipts,
        pgbpCashReceipts: wb.headSchedules.pgbp?.cashReceipts,
        ltcg112AGross: calcSummary.headTotals.ltcg112AGross,
        otherCapitalGains: calcSummary.headTotals.stcg111ATaxable + calcSummary.headTotals.ltcgOtherTaxable,
        scheduleFaValue: wb.scheduleFaForeignAssetsValue,
        vdaIncome: calcSummary.headTotals.osVdaAndGamingTaxable,
        netPayableOrRefund: calcSummary.netPayableOrRefund,
      }),
    [selectedForm, clientObj, calcSummary, wb]
  );

  const validation = useMemo(
    () =>
      validateActSpecificReturn({
        act: 'ACT_1961',
        form: selectedForm,
        wb,
        client: clientObj as any,
        eligibility,
        grossTotalIncome: calcSummary.grossTotalIncome,
        taxableIncome: calcSummary.statutory.taxableIncome,
        totalTaxLiability: calcSummary.statutory.activeRegimeTax,
        netPayableOrRefund: calcSummary.netPayableOrRefund,
      }),
    [selectedForm, wb, clientObj, eligibility, calcSummary]
  );

  const historicalVersions = useMemo(
    () =>
      (state.itrReturnVersions || []).filter(
        (v) => v.actVersion === 'ACT_1961' && v.code === resolvedCode && v.fy === fy && v.formType === selectedForm
      ),
    [state.itrReturnVersions, resolvedCode, fy, selectedForm]
  );

  const comparedSnapshot = historicalVersions.find((v) => v.id === compareVersionId);

  const handleSave1961Return = () => {
    if (!eligibility.eligible) {
      notify(`Eligibility Blocked: ${eligibility.blockingReasons[0]}`, 'error');
      return;
    }
    const filingSync: ItrFilingRecord = {
      id: `${resolvedCode}|${fy}|${selectedForm}|ACT_1961`,
      code: resolvedCode,
      fy,
      pan: clientObj?.pan || '',
      itrForm: selectedForm,
      regime: wb.taxRegime === 'Old' ? 'Old Regime' : 'New Regime (115BAC)',
      auditRequired: Boolean(wb.auditFlag44AB),
      totalIncome: calcSummary.statutory.taxableIncome,
      taxPayable: calcSummary.statutory.activeRegimeTax,
      tdsAdvancePaid: calcSummary.creditsPaid,
      refundOrPayable: calcSummary.netPayableOrRefund,
      dueDate: `${parseInt(fy.slice(0, 4), 10) + 1}-07-31`,
      filedDate: '',
      ackNo: ackDraft || '',
      eVerifyStatus: 'Pending',
      status: validation.valid ? 'Computation Ready' : 'Not Started',
      remarks: `Income-tax Act, 1961 · AY ${ay} · ${filingType}`,
      filingSection: filingType,
      itrUWindow: selectedForm === 'ITR-U' ? wb.itrUWindow : undefined,
      additionalTax140B: selectedForm === 'ITR-U' ? calcSummary.additionalTax140B : undefined,
      headSchedules: wb.headSchedules,
    };
    onSaveWorkbench({ ...wb, filingSection: filingType, validatedOk: validation.valid }, filingSync);
    notify(`Saved ${selectedForm} under Income-tax Act, 1961 (AY ${ay}).`, 'success');
  };

  const handleSaveVersion = () => {
    const snap = createReturnVersionSnapshot({
      act: 'ACT_1961',
      form: selectedForm,
      filingType,
      wb: { ...wb, filingSection: filingType },
      totalIncome: calcSummary.statutory.taxableIncome,
      totalTax: calcSummary.statutory.activeRegimeTax + calcSummary.additionalTax140B,
      netPayableOrRefund: calcSummary.netPayableOrRefund,
      ackNo: ackDraft.trim() || undefined,
      filedDate: ackDraft.trim() ? todayISO() : undefined,
      notes: versionNotes.trim() || `Saved ${filingType} snapshot under 1961 Act`,
      existingVersions: state.itrReturnVersions || [],
    });
    onSaveVersionSnapshot(snap);
    setVersionNotes('');
    notify(`Archived historical snapshot: ${snap.versionLabel}`, 'success');
  };

  const handleExport1961Json = () => {
    if (!eligibility.eligible) {
      notify('Cannot generate 1961 JSON while eligibility block exists. Switch to recommended form.', 'warning');
      return;
    }
    const payload = buildActSpecificItrJson({
      act: 'ACT_1961',
      form: selectedForm,
      fy,
      wb,
      client: clientObj as any,
      filingType,
      taxSummary: {
        entityType: calcSummary.entityType,
        grossTotalIncome: calcSummary.grossTotalIncome,
        taxableIncome: calcSummary.statutory.taxableIncome,
        totalTaxLiability: calcSummary.statutory.activeRegimeTax,
        creditsPaid: calcSummary.creditsPaid,
        additionalTax140B: calcSummary.additionalTax140B,
        netPayableOrRefund: calcSummary.netPayableOrRefund,
      },
      validation,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedForm}_ITAct1961_AY_${ay}_${resolvedCode}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported ${selectedForm} (Income-tax Act, 1961 · AY ${ay}) JSON.`, 'success');
  };

  const handleImport1961Json = async (rawFile: File) => {
    try {
      const { items, skipped } = await unpackSuiteFiles([rawFile], {
        allowedExtensions: ['json'],
        unpackZip: true,
      });
      for (const s of skipped) notify(`Skipped ${s.fileName}`, 'warning', s.reason);
      const item = items[0];
      if (!item) return;

      const txt = decodeTextBufferSmart(item.bytes);
      const raw = JSON.parse(txt);
      const actCode = raw?.GoverningFramework?.ActCode;
      if (actCode === 'ACT_2025') {
        notify('Rejected: Imported JSON belongs to Income-tax Act, 2025. Open the 2025 Act module instead.', 'error');
        return;
      }
      const vaultRes = await archiveSuiteFileToVault({
        item,
        suite: 'Income Tax',
        clientCode: resolvedCode,
        fy,
        remarks: `ITR-1961 ${selectedForm} JSON Import`,
      });
      const importedHeads = raw?.Schedules?.HeadSchedules || raw?.headSchedules || raw?.schedules || {};
      patchWb({
        headSchedules: createDefaultHeadSchedules({ ...wb.headSchedules, ...importedHeads }),
        tdsCreditClaimed: Number(raw?.ComputationPartB?.TaxCreditsClaimed?.TDS ?? wb.tdsCreditClaimed) || 0,
        advanceTaxPaid: Number(raw?.ComputationPartB?.TaxCreditsClaimed?.AdvanceTax ?? wb.advanceTaxPaid) || 0,
        selfAssessmentPaid: Number(raw?.ComputationPartB?.TaxCreditsClaimed?.SelfAssessmentTax ?? wb.selfAssessmentPaid) || 0,
      });
      onMutateState?.((prev) =>
        registerRecognizedUploadIntoState(prev, {
          fileName: item.originalFileName,
          mimeType: item.mimeType || 'application/json',
          bytes: item.bytes,
          sha256Hash: item.sha256Hash,
          serverFileId: vaultRes.meta?.fileId,
          originSuiteId: 'incometax',
          sourceUploader: `ITR-1961 ${selectedForm} JSON`,
          clientCodeHint: resolvedCode !== 'CL001' ? resolvedCode : undefined,
          fyHint: fy,
          hints: {
            pan: clientObj?.pan || undefined,
            entityName: clientObj?.name || undefined,
          },
        }).nextState
      );
      notify(`Loaded 1961 Act JSON into ${selectedForm} (${item.originalFileName}).`, 'success');
    } catch (e: any) {
      notify(`Invalid 1961 ITR JSON: ${e?.message || 'Parse error'}`, 'error');
    }
  };

  const handleExportDoc = (kind: 'word' | 'pdf') => {
    const payload = buildItrFormPayload({
      formType: selectedForm,
      fy,
      yearMode: 'fy',
      firmName: state.firm.name,
      client: clientObj as any,
      workbench: wb,
    });
    if (kind === 'word') downloadItrFormAsWord(payload);
    else downloadItrFormAsPdf(payload);
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Independent 1961 Act Banner */}
      <div className="rounded-xl border-2 border-[#0f2145] bg-gradient-to-r from-[#091326] via-[#0f2145] to-[#1b3668] text-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#d4af37] text-slate-950 font-black text-[10px] uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Module A · Income-tax Act, 1961 &amp; Rules, 1962</span>
            </div>
            <h2 className="text-base font-black mt-1.5 tracking-tight">
              {spec.title}
            </h2>
            <p className="text-[11px] text-slate-200 mt-0.5">
              Assessment Year <strong className="text-[#f5d061]">{ay}</strong> (FY {fy}) · {spec.ruleCitation} · {spec.sectionRefs}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importJsonRef}
              type="file"
              accept=".json,.zip"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  void handleImport1961Json(e.target.files[0]);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => importJsonRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold border border-white/20 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-[#f5d061]" />
              <span>Load 1961 JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExport1961Json}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export 1961 JSON</span>
            </button>
            <button
              type="button"
              onClick={handleSave1961Return}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-black cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save 1961 Return</span>
            </button>
          </div>
        </div>

        {/* Dedicated 8 Form Selector strictly for 1961 Act */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 mt-4">
          {ITR_FORM_TYPES.map((f) => {
            const active = selectedForm === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setSelectedForm(f)}
                className={`px-3 py-2 rounded-lg border text-left transition cursor-pointer ${
                  active
                    ? 'bg-white text-[#0f2145] border-[#d4af37] shadow-sm'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                }`}
              >
                <div className="font-black text-xs">{f}</div>
                <div className={`text-[10px] truncate ${active ? 'text-slate-600' : 'text-slate-300'}`}>
                  {f === 'ITR-1'
                    ? 'Sahaj (139(1))'
                    : f === 'ITR-2'
                    ? 'CG / FA / NR'
                    : f === 'ITR-3'
                    ? 'Prop. Bus / 44AB'
                    : f === 'ITR-4'
                    ? 'Sugam 44AD/ADA'
                    : f === 'ITR-5'
                    ? 'Firm / LLP 40(b)'
                    : f === 'ITR-6'
                    ? 'Co. 115BAA/MAT'
                    : f === 'ITR-7'
                    ? 'Trust 11/12AB'
                    : 'Updated 139(8A)'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Strict Eligibility Gate Alert */}
      {!eligibility.eligible && (
        <div className="rounded-xl border-2 border-rose-500 bg-rose-50 dark:bg-rose-950/40 p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Lock className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-black text-rose-900 dark:text-rose-200 text-sm">
                Eligibility Gate Blocked — {selectedForm} is Not Permitted under Rules, 1962
              </div>
              <ul className="list-disc pl-4 mt-1 space-y-0.5 text-rose-800 dark:text-rose-300">
                {eligibility.blockingReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
          {eligibility.recommendedForm !== selectedForm && (
            <button
              type="button"
              onClick={() => setSelectedForm(eligibility.recommendedForm)}
              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
            >
              Switch to Eligible Form: {eligibility.recommendedForm} →
            </button>
          )}
        </div>
      )}

      {/* Filing Classification, Regime & Client Controls */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white dark:bg-[#0c182e] p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-[10px] font-bold uppercase text-slate-500">Assessee &amp; PAN</div>
          <div className="font-bold text-slate-900 dark:text-white mt-0.5 truncate">{clientObj?.name || resolvedCode}</div>
          <div className="font-mono text-[11px] text-[#0f2145] dark:text-[#f5d061]">{resolvedCode} · PAN: {clientObj?.pan || 'MISSING'}</div>
        </div>
        <label className="block">
          <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Return Filing Nature (1961 Sec)</span>
          <select
            value={filingType}
            onChange={(e) => setFilingType(e.target.value as ItrVersionFilingType)}
            className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
          >
            {FILING_TYPES_1961.map((ft) => (
              <option key={ft} value={ft}>{ft}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Tax Regime (115BAC vs Old)</span>
          <select
            value={wb.taxRegime}
            onChange={(e) => patchWb({ taxRegime: e.target.value as 'New' | 'Old' })}
            disabled={selectedForm === 'ITR-5' || selectedForm === 'ITR-7'}
            className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
          >
            <option value="New">New Regime u/s 115BAC(1A) (Default)</option>
            <option value="Old">Old Regime (With Ch. VI-A)</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Residential Status</span>
          <select
            value={wb.residentialStatus}
            onChange={(e) => patchWb({ residentialStatus: e.target.value as 'ROR' | 'RNOR' | 'NR' })}
            className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
          >
            <option value="ROR">Resident &amp; Ordinarily Resident (ROR)</option>
            <option value="RNOR">Resident Not Ordinarily Resident (RNOR)</option>
            <option value="NR">Non-Resident (NR)</option>
          </select>
        </label>
      </div>

      {/* Main Computation & Schedules Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: 5 Heads + Form-Specific Inputs + Credits */}
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-[#0f2145] dark:text-[#f5d061]">
                5-Head Income &amp; Chapter VI-A Inputs (1961 Act · AY {ay})
              </h3>
              <span className="text-[10.5px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200">
                {spec.notificationStatus}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Salary Gross (Sec 15–17)</span>
                <input
                  type="number"
                  value={wb.headSchedules.salary?.basicAndAllowances || 0}
                  onChange={(e) => patchHead('salary', { basicAndAllowances: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">HP Rent Received (Sec 23)</span>
                <input
                  type="number"
                  value={wb.headSchedules.houseProperty?.grossRentReceived || 0}
                  onChange={(e) =>
                    patchHead('houseProperty', {
                      propertyType: Number(e.target.value) > 0 ? 'Let-Out' : 'Self-Occupied',
                      grossRentReceived: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">PGBP Profit / Presumptive (Sec 28/44AD)</span>
                <input
                  type="number"
                  value={wb.headSchedules.pgbp?.netProfitAsPerBooks || 0}
                  onChange={(e) => patchHead('pgbp', { netProfitAsPerBooks: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">STCG 111A (20%)</span>
                <input
                  type="number"
                  value={wb.headSchedules.capitalGains?.stcg111A || 0}
                  onChange={(e) => patchHead('capitalGains', { stcg111A: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">LTCG 112A (12.5% &gt; 1.25L)</span>
                <input
                  type="number"
                  value={wb.headSchedules.capitalGains?.ltcg112A || 0}
                  onChange={(e) => patchHead('capitalGains', { ltcg112A: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Other Sources (FD/Dividend)</span>
                <input
                  type="number"
                  value={wb.headSchedules.otherSources?.fdAndBondsInterest || 0}
                  onChange={(e) => patchHead('otherSources', { fdAndBondsInterest: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 80C Deduction (Old)</span>
                <input
                  type="number"
                  value={wb.headSchedules.chapVIA?.sec80C || 0}
                  onChange={(e) => patchHead('chapVIA', { sec80C: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 80D Health Ins. (Old)</span>
                <input
                  type="number"
                  value={wb.headSchedules.chapVIA?.sec80D || 0}
                  onChange={(e) => patchHead('chapVIA', { sec80D: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">VDA Crypto 115BBH (30%)</span>
                <input
                  type="number"
                  value={wb.headSchedules.otherSources?.vdaCrypto115BBH || 0}
                  onChange={(e) => patchHead('otherSources', { vdaCrypto115BBH: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
            </div>

            {/* Form-specific mandatory controls */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {selectedForm === 'ITR-3' && wb.taxRegime === 'Old' && (
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Form 10-IEA Ack No (Old Regime)</span>
                  <input
                    value={wb.form10IeaAck || ''}
                    onChange={(e) => patchWb({ form10IeaAck: e.target.value })}
                    placeholder="10IEA-2026-XXXX"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>
              )}
              {selectedForm === 'ITR-6' && (
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Company Sub-Type &amp; CIN</span>
                  <select
                    value={wb.companySubType || 'Domestic 115BAA (22%)'}
                    onChange={(e) => patchWb({ companySubType: e.target.value as any })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900"
                  >
                    <option value="Domestic 115BAA (22%)">Domestic Sec 115BAA (22%)</option>
                    <option value="Domestic Regular">Domestic Regular (25%/30% + MAT)</option>
                    <option value="Foreign Company (35%)">Foreign Company (35%)</option>
                  </select>
                </label>
              )}
              {selectedForm === 'ITR-7' && (
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 12AB Registration URN</span>
                  <input
                    value={wb.trust12AbUrn || ''}
                    onChange={(e) => patchWb({ trust12AbUrn: e.target.value })}
                    placeholder="AAAXXXXXXX20211"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>
              )}
              {selectedForm === 'ITR-U' && (
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 140B Window (ITR-U)</span>
                  <select
                    value={wb.itrUWindow || '0-12m (25%)'}
                    onChange={(e) => patchWb({ itrUWindow: e.target.value as any })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    <option value="0-12m (25%)">0–12 Months (25% Addl Tax)</option>
                    <option value="12-24m (50%)">12–24 Months (50% Addl Tax)</option>
                    <option value="24-36m (60%)">24–36 Months (60% Addl Tax)</option>
                    <option value="36-48m (70%)">36–48 Months (70% Addl Tax)</option>
                  </select>
                </label>
              )}
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">TDS + TCS Claimed (₹)</span>
                <input
                  type="number"
                  value={(wb.tdsCreditClaimed || 0) + (wb.tcsCreditClaimed || 0)}
                  onChange={(e) => patchWb({ tdsCreditClaimed: Number(e.target.value) || 0, tcsCreditClaimed: 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Advance + Self-Asst Tax (₹)</span>
                <input
                  type="number"
                  value={(wb.advanceTaxPaid || 0) + (wb.selfAssessmentPaid || 0)}
                  onChange={(e) => patchWb({ advanceTaxPaid: Number(e.target.value) || 0, selfAssessmentPaid: 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Bank IFSC (11-Char)</span>
                <input
                  value={wb.bankIfsc || ''}
                  onChange={(e) => patchWb({ bankIfsc: e.target.value.toUpperCase() })}
                  placeholder="HDFC0000001"
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
            </div>
          </div>

          {/* Historical Version Manager (Original / Revised / Belated / 139(8A) / 154 / 148) */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-sm text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                <History className="w-4 h-4" />
                <span>Historical Return Version Manager (1961 Act · {historicalVersions.length} Saved)</span>
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportDoc('word')}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-[11px] cursor-pointer"
                >
                  Word (.doc)
                </button>
                <button
                  type="button"
                  onClick={() => handleExportDoc('pdf')}
                  className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                >
                  PDF Dossier
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={ackDraft}
                onChange={(e) => setAckDraft(e.target.value)}
                placeholder="Ack / Notice Ref (Optional)"
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
              />
              <input
                value={versionNotes}
                onChange={(e) => setVersionNotes(e.target.value)}
                placeholder="Version note (e.g. Revised post-AIS)"
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={handleSaveVersion}
                className="px-3 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Snapshot {filingType}</span>
              </button>
            </div>
            {historicalVersions.length === 0 ? (
              <div className="text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                No historical version snapshots saved for {resolvedCode} · {selectedForm} (AY {ay}). Archive Original 139(1), Revised 139(5), Belated 139(4), Rectification 154, or Reassessment 148 revisions above.
              </div>
            ) : (
              <div className="space-y-2">
                {historicalVersions.map((snap) => (
                  <div
                    key={snap.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {snap.versionLabel} · {snap.regime} Regime {snap.ackNo ? `· Ack ${snap.ackNo}` : ''}
                      </div>
                      <div className="text-[10.5px] text-slate-500 font-mono">
                        TI: ₹{snap.totalIncome.toLocaleString('en-IN')} · Tax: ₹{snap.totalTax.toLocaleString('en-IN')} · {new Date(snap.timestamp).toLocaleString('en-IN')}
                      </div>
                      {snap.notes && <div className="text-[10.5px] text-slate-600 dark:text-slate-300">{snap.notes}</div>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCompareVersionId(compareVersionId === snap.id ? '' : snap.id)}
                        className="px-2 py-1 rounded border border-slate-300 bg-white dark:bg-slate-800 font-bold text-[10.5px] cursor-pointer"
                      >
                        {compareVersionId === snap.id ? 'Hide Diff' : 'Compare'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftMap((prev) => ({ ...prev, [scopedKey]: { ...snap.workbenchSnapshot, key: scopedKey } }));
                          setFilingType(snap.filingType);
                          notify(`Restored ${snap.versionLabel} into editor.`, 'info');
                        }}
                        className="px-2 py-1 rounded bg-[#0f2145] text-white font-bold text-[10.5px] cursor-pointer inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Load</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {comparedSnapshot && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 text-[11px] space-y-1">
                <div className="font-bold text-amber-900 dark:text-amber-200">
                  Delta vs {comparedSnapshot.versionLabel}:
                </div>
                <div className="font-mono">
                  Taxable Income Diff: ₹ {(calcSummary.statutory.taxableIncome - comparedSnapshot.totalIncome).toLocaleString('en-IN')} · Tax Diff: ₹ {(calcSummary.statutory.activeRegimeTax - comparedSnapshot.totalTax).toLocaleString('en-IN')}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Computation Summary, Validation Report & Required Docs */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <h3 className="font-black text-sm text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
              <FileCheck2 className="w-4 h-4" />
              <span>1961 Act Tax Computation Summary (AY {ay})</span>
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 flex justify-between">
                <span>Gross Total Income (5 Heads)</span>
                <strong className="font-mono">₹ {calcSummary.grossTotalIncome.toLocaleString('en-IN')}</strong>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span>Total Taxable Income (Sec 288A)</span>
                <strong className="font-mono">₹ {calcSummary.statutory.taxableIncome.toLocaleString('en-IN')}</strong>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span>Tax Liability incl. Surcharge &amp; 4% Cess</span>
                <strong className="font-mono">₹ {calcSummary.statutory.activeRegimeTax.toLocaleString('en-IN')}</strong>
              </div>
              {selectedForm === 'ITR-U' && (
                <div className="px-3 py-2 flex justify-between text-amber-800 dark:text-amber-300">
                  <span>Sec 140B Additional Tax ({wb.itrUWindow})</span>
                  <strong className="font-mono">₹ {calcSummary.additionalTax140B.toLocaleString('en-IN')}</strong>
                </div>
              )}
              <div className="px-3 py-2 flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Less: TDS / TCS / Advance / Self-Asst Credits</span>
                <strong className="font-mono">- ₹ {calcSummary.creditsPaid.toLocaleString('en-IN')}</strong>
              </div>
              <div className="px-3 py-2.5 flex justify-between bg-amber-50 dark:bg-amber-950/30 font-black">
                <span>Net Tax Payable / (Refund)</span>
                <span className={`font-mono ${calcSummary.netPayableOrRefund > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {calcSummary.netPayableOrRefund >= 0
                    ? `₹ ${calcSummary.netPayableOrRefund.toLocaleString('en-IN')} Payable`
                    : `(₹ ${Math.abs(calcSummary.netPayableOrRefund).toLocaleString('en-IN')}) Refund`}
                </span>
              </div>
            </div>
          </div>

          {/* Pre-Filing Validation Report */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                {validation.valid ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <ShieldAlert className="w-4 h-4 text-rose-600" />}
                <span>1961 Validation Report ({validation.checklistPassed}/{validation.checklistTotal})</span>
              </h3>
              <span className={`px-2 py-0.5 rounded font-bold text-[10.5px] ${validation.valid ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                {validation.valid ? 'READY FOR JSON' : `${validation.errors.length} ERROR(S)`}
              </span>
            </div>
            {validation.errors.map((err, i) => (
              <div key={i} className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            ))}
            {validation.warnings.map((w, i) => (
              <div key={i} className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                {w}
              </div>
            ))}
          </div>

          {/* Statutory Document Checklist */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h3 className="font-black text-sm text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
              <FileText className="w-4 h-4" />
              <span>{selectedForm} Supporting Documents Checklist (Rules, 1962)</span>
            </h3>
            <ul className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              {spec.requiredDocs.map((doc, idx) => (
                <li key={idx} className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800">
                  <Award className="w-3.5 h-3.5 text-[#d4af37] shrink-0" />
                  <span>{doc}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
