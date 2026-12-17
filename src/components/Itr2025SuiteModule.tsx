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
  ITR_2025_FORM_SPECS,
  validateActSpecificReturn,
} from '../utils/dualActItrEngine';
import { createDefaultHeadSchedules, ITR_FORM_TYPES } from '../utils/practiceSuites';
import { buildItrFormPayload, downloadItrFormAsPdf, downloadItrFormAsWord } from '../utils/itrFormExport';
import { todayISO } from '../utils/tds';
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
  Info,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  ShieldAlert,
  Upload,
} from 'lucide-react';

interface Itr2025SuiteModuleProps {
  state: AppState;
  activeClientCode: string;
  initialForm?: ItrFormType;
  focusSeq?: number;
  onSaveWorkbench: (wb: ItrFormWorkbenchState, syncItr?: ItrFilingRecord) => void;
  onSaveVersionSnapshot: (snap: ItrReturnVersionSnapshot) => void;
  onOpenUniversalImport?: () => void;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
}

const FILING_TYPES_2025: ItrVersionFilingType[] = [
  'Tax Year Return 263',
  'Updated 139(8A)',
];

export const Itr2025SuiteModule: React.FC<Itr2025SuiteModuleProps> = ({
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
  const [filingType, setFilingType] = useState<ItrVersionFilingType>('Tax Year Return 263');
  const [versionNotes, setVersionNotes] = useState('');
  const [ackDraft, setAckDraft] = useState('');
  const importJsonRef = useRef<HTMLInputElement>(null);

  const clientObj = useMemo(
    () =>
      (state.clients || []).find((c) => c.code === activeClientCode) ||
      (state.clients || [])[0] ||
      state.deductors[0],
    [state.clients, state.deductors, activeClientCode]
  );

  const resolvedCode = activeClientCode || clientObj?.code || 'CL001';
  const taxYear = state.ui.ty && state.ui.ty !== 'N/A' ? state.ui.ty : state.ui.fy;
  const scopedKey = `${resolvedCode}|${taxYear}|${selectedForm}|ACT_2025`;

  const baseWb: ItrFormWorkbenchState = useMemo(() => {
    const existing = state.itrWorkbenches?.[scopedKey];
    if (existing) {
      return { ...existing, key: scopedKey, headSchedules: createDefaultHeadSchedules(existing.headSchedules) };
    }
    const comp = (state.taxComputations || []).find((c) => c.code === resolvedCode && c.fy === taxYear);
    const schedules = createDefaultHeadSchedules(comp?.headSchedules);
    if (comp && !comp.headSchedules) {
      if (schedules.salary) schedules.salary.basicAndAllowances = comp.salaryIncome || 0;
      if (schedules.houseProperty) schedules.houseProperty.grossRentReceived = comp.housePropertyIncome || 0;
      if (schedules.pgbp) schedules.pgbp.netProfitAsPerBooks = comp.businessIncome || 0;
      if (schedules.capitalGains) schedules.capitalGains.ltcgOthers = comp.capitalGains || 0;
      if (schedules.otherSources) schedules.otherSources.fdAndBondsInterest = comp.otherSources || 0;
    }
    return {
      key: scopedKey,
      code: resolvedCode,
      fy: taxYear,
      itrForm: selectedForm,
      actRegime: 'ACT_2025',
      taxRegime: selectedForm === 'ITR-5' || selectedForm === 'ITR-7' ? 'Old' : 'New',
      filingSection: selectedForm === 'ITR-U' ? 'Clause 263(8) Updated Return' : 'Clause 263 Tax Year Return',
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
  }, [state.itrWorkbenches, state.taxComputations, scopedKey, resolvedCode, taxYear, selectedForm]);

  const [draftMap, setDraftMap] = useState<Record<string, ItrFormWorkbenchState>>({});
  const wb = draftMap[scopedKey] || baseWb;

  const patchWb = (patch: Partial<ItrFormWorkbenchState>) => {
    setDraftMap((prev) => ({
      ...prev,
      [scopedKey]: { ...(prev[scopedKey] || baseWb), ...patch, key: scopedKey, actRegime: 'ACT_2025', updatedAt: new Date().toISOString() },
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

  const spec = ITR_2025_FORM_SPECS[selectedForm];

  const calcSummary = useMemo(
    () =>
      computeDualActReturnSummary({
        act: 'ACT_2025',
        form: selectedForm,
        wb,
        fy: taxYear,
      }),
    [selectedForm, wb, taxYear]
  );

  const eligibility = useMemo(
    () =>
      evaluateItrEligibility({
        form: selectedForm,
        act: 'ACT_2025',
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
        act: 'ACT_2025',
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

  const savedVersions = useMemo(
    () =>
      (state.itrReturnVersions || []).filter(
        (v) => v.actVersion === 'ACT_2025' && v.code === resolvedCode && v.fy === taxYear && v.formType === selectedForm
      ),
    [state.itrReturnVersions, resolvedCode, taxYear, selectedForm]
  );

  const handleSave2025Return = () => {
    if (!eligibility.eligible) {
      notify(`Eligibility Blocked: ${eligibility.blockingReasons[0]}`, 'error');
      return;
    }
    const filingSync: ItrFilingRecord = {
      id: `${resolvedCode}|${taxYear}|${selectedForm}|ACT_2025`,
      code: resolvedCode,
      fy: taxYear,
      applicableAct: '2025',
      pan: clientObj?.pan || '',
      itrForm: selectedForm,
      regime: wb.taxRegime === 'Old' ? 'Old Regime' : 'New Regime (115BAC)',
      auditRequired: Boolean(wb.auditFlag44AB),
      totalIncome: calcSummary.statutory.taxableIncome,
      taxPayable: calcSummary.statutory.activeRegimeTax,
      tdsAdvancePaid: calcSummary.creditsPaid,
      refundOrPayable: calcSummary.netPayableOrRefund,
      dueDate: `${parseInt(taxYear.slice(0, 4), 10) + 1}-07-31`,
      filedDate: '',
      ackNo: ackDraft || '',
      eVerifyStatus: 'Pending',
      status: validation.valid ? 'Computation Ready' : 'Not Started',
      remarks: `Income-tax Act, 2025 · Unified Tax Year ${taxYear} · ${spec.ruleCitation}`,
      filingSection: filingType,
      itrUWindow: selectedForm === 'ITR-U' ? wb.itrUWindow : undefined,
      additionalTax140B: selectedForm === 'ITR-U' ? calcSummary.additionalTax140B : undefined,
      headSchedules: wb.headSchedules,
    };
    onSaveWorkbench({ ...wb, filingSection: filingType, validatedOk: validation.valid }, filingSync);
    notify(`Saved ${selectedForm} under Income-tax Act, 2025 (Tax Year ${taxYear}).`, 'success');
  };

  const handleSaveSnapshot = () => {
    const snap = createReturnVersionSnapshot({
      act: 'ACT_2025',
      form: selectedForm,
      filingType,
      wb: { ...wb, filingSection: filingType },
      totalIncome: calcSummary.statutory.taxableIncome,
      totalTax: calcSummary.statutory.activeRegimeTax + calcSummary.additionalTax140B,
      netPayableOrRefund: calcSummary.netPayableOrRefund,
      ackNo: ackDraft.trim() || undefined,
      filedDate: ackDraft.trim() ? todayISO() : undefined,
      notes: versionNotes.trim() || `Tax Year ${taxYear} snapshot under Income-tax Act, 2025`,
      existingVersions: state.itrReturnVersions || [],
    });
    onSaveVersionSnapshot(snap);
    setVersionNotes('');
    notify(`Archived 2025 Act snapshot: ${snap.versionLabel}`, 'success');
  };

  const handleExport2025Json = () => {
    if (!eligibility.eligible) {
      notify('Resolve form eligibility error before exporting 2025 Act JSON.', 'warning');
      return;
    }
    const payload = buildActSpecificItrJson({
      act: 'ACT_2025',
      form: selectedForm,
      fy: taxYear,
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
    a.download = `${selectedForm}_ITAct2025_TY_${taxYear}_${resolvedCode}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported ${selectedForm} (Income-tax Act, 2025 · TY ${taxYear}) JSON.`, 'success');
  };

  const handleImport2025Json = async (rawFile: File) => {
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
      if (actCode === 'ACT_1961') {
        notify('Rejected: Imported JSON belongs to Income-tax Act, 1961. Open the 1961 Act module instead.', 'error');
        return;
      }
      const vaultRes = await archiveSuiteFileToVault({
        item,
        suite: 'Income Tax',
        clientCode: resolvedCode,
        fy: taxYear,
        remarks: `ITR-2025 ${selectedForm} JSON Import`,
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
          sourceUploader: `ITR-2025 ${selectedForm} JSON`,
          clientCodeHint: resolvedCode !== 'CL001' ? resolvedCode : undefined,
          fyHint: taxYear,
          hints: {
            pan: clientObj?.pan || undefined,
            entityName: clientObj?.name || undefined,
          },
        }).nextState
      );
      notify(`Loaded 2025 Act JSON into ${selectedForm} (${item.originalFileName}).`, 'success');
    } catch (e: any) {
      notify(`Invalid 2025 ITR JSON: ${e?.message || 'Parse error'}`, 'error');
    }
  };

  const handleExportDoc = (kind: 'word' | 'pdf') => {
    const payload = buildItrFormPayload({
      formType: selectedForm,
      fy: taxYear,
      yearMode: 'ty',
      ty: taxYear,
      firmName: state.firm.name,
      client: clientObj as any,
      workbench: wb,
    });
    if (kind === 'word') downloadItrFormAsWord(payload);
    else downloadItrFormAsPdf(payload);
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Independent 2025 Act Banner */}
      <div className="rounded-xl border-2 border-emerald-700 bg-gradient-to-r from-[#062c22] via-[#064e3b] to-[#0f5132] text-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-300 text-emerald-950 font-black text-[10px] uppercase tracking-wider">
              <Scale className="w-3.5 h-3.5" />
              <span>Module B · Income-tax Act, 2025 &amp; Unified Tax Year (Clause 3)</span>
            </div>
            <h2 className="text-base font-black mt-1.5 tracking-tight">
              {spec.title}
            </h2>
            <p className="text-[11px] text-emerald-100 mt-0.5">
              Unified Tax Year <strong className="text-[#f5d061]">{taxYear}</strong> (Effective 01-Apr-2026+) · {spec.ruleCitation} · {spec.sectionRefs}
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
                  void handleImport2025Json(e.target.files[0]);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => importJsonRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold border border-white/20 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-emerald-200" />
              <span>Load 2025 JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExport2025Json}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-black cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export 2025 JSON</span>
            </button>
            <button
              type="button"
              onClick={handleSave2025Return}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white text-emerald-950 hover:bg-emerald-50 font-black cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save 2025 Return</span>
            </button>
          </div>
        </div>

        {/* Dedicated 8 Form Selector strictly for 2025 Act */}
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
                    ? 'bg-white text-emerald-950 border-[#d4af37] shadow-sm'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                }`}
              >
                <div className="font-black text-xs">{f} Equiv.</div>
                <div className={`text-[10px] truncate ${active ? 'text-emerald-800' : 'text-emerald-100'}`}>
                  {f === 'ITR-1'
                    ? 'Cl. 15–22 Simple'
                    : f === 'ITR-2'
                    ? 'Cl. 67–86 / 194'
                    : f === 'ITR-3'
                    ? 'Cl. 26–66 / 63'
                    : f === 'ITR-4'
                    ? 'Cl. 58 Presumptive'
                    : f === 'ITR-5'
                    ? 'Firm Cl. 35(e)'
                    : f === 'ITR-6'
                    ? 'Corp Cl. 200/206'
                    : f === 'ITR-7'
                    ? 'NPO Cl. 332–355'
                    : 'Updated Cl. 263(8)'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Honest Transitional Portal Notice */}
      <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 flex items-start gap-2.5 text-[11px] text-emerald-950 dark:text-emerald-100">
        <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <div>
          <strong>Statutory Status Transparency:</strong> {spec.notificationStatus}. All calculations apply enacted Income-tax Act, 2025 clause mappings (Clause 3 Unified Tax Year, Clause 202 slabs, Clause 156 rebate, Clause 37(g) MSME, Clauses 332–355 NPO Code); e-Filing schema tags will align automatically upon CBDT Rules, 2026 gazette notification without mixing 1961 Act fields.
        </div>
      </div>

      {/* Strict Eligibility Gate Alert */}
      {!eligibility.eligible && (
        <div className="rounded-xl border-2 border-rose-500 bg-rose-50 dark:bg-rose-950/40 p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Lock className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-black text-rose-900 dark:text-rose-200 text-sm">
                Eligibility Gate Blocked — {selectedForm} Equiv. Not Permitted under IT Act, 2025 Rules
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

      {/* Filing Classification & Regime Bar */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white dark:bg-[#0c182e] p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-[10px] font-bold uppercase text-slate-500">Taxpayer &amp; PAN</div>
          <div className="font-bold text-slate-900 dark:text-white mt-0.5 truncate">{clientObj?.name || resolvedCode}</div>
          <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">{resolvedCode} · PAN: {clientObj?.pan || 'MISSING'}</div>
        </div>
        <label className="block">
          <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Clause Filing Section</span>
          <select
            value={filingType}
            onChange={(e) => setFilingType(e.target.value as ItrVersionFilingType)}
            className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
          >
            {FILING_TYPES_2025.map((ft) => (
              <option key={ft} value={ft}>{ft}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Tax Regime (Clause 202 vs Old)</span>
          <select
            value={wb.taxRegime}
            onChange={(e) => patchWb({ taxRegime: e.target.value as 'New' | 'Old' })}
            disabled={selectedForm === 'ITR-5' || selectedForm === 'ITR-7'}
            className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
          >
            <option value="New">Clause 202 Default New Regime</option>
            <option value="Old">Old Regime (Opt-Out with Ch. VIII Deductions)</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Residential Status (Clause 6)</span>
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

      {/* Computation & Schedules */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="font-black text-sm text-emerald-800 dark:text-emerald-300">
              Clause-Mapped 5-Head Inputs (Income-tax Act, 2025 · TY {taxYear})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Salaries (Cl. 15–19)</span>
                <input
                  type="number"
                  value={wb.headSchedules.salary?.basicAndAllowances || 0}
                  onChange={(e) => patchHead('salary', { basicAndAllowances: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">House Property Rent (Cl. 20–22)</span>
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
                <span className="font-semibold text-slate-600 dark:text-slate-300">PGBP / Presumptive (Cl. 26 / 58)</span>
                <input
                  type="number"
                  value={wb.headSchedules.pgbp?.netProfitAsPerBooks || 0}
                  onChange={(e) => patchHead('pgbp', { netProfitAsPerBooks: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">STCG Listed (Cl. 196 · 20%)</span>
                <input
                  type="number"
                  value={wb.headSchedules.capitalGains?.stcg111A || 0}
                  onChange={(e) => patchHead('capitalGains', { stcg111A: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">LTCG Listed (Cl. 198 · 12.5%)</span>
                <input
                  type="number"
                  value={wb.headSchedules.capitalGains?.ltcg112A || 0}
                  onChange={(e) => patchHead('capitalGains', { ltcg112A: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Other Sources (Cl. 92–95)</span>
                <input
                  type="number"
                  value={wb.headSchedules.otherSources?.fdAndBondsInterest || 0}
                  onChange={(e) => patchHead('otherSources', { fdAndBondsInterest: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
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

          {/* Tax Year Version Snapshots */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <History className="w-4 h-4" />
                <span>2025 Act Tax Year Return Snapshots ({savedVersions.length})</span>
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
                  className="px-2.5 py-1 rounded bg-emerald-800 text-white font-bold text-[11px] cursor-pointer"
                >
                  PDF Dossier
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={ackDraft}
                onChange={(e) => setAckDraft(e.target.value)}
                placeholder="Ack Ref (Optional)"
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
              />
              <input
                value={versionNotes}
                onChange={(e) => setVersionNotes(e.target.value)}
                placeholder="Notes for Tax Year snapshot..."
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={handleSaveSnapshot}
                className="px-3 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Save TY Snapshot</span>
              </button>
            </div>
            {savedVersions.length > 0 && (
              <div className="space-y-2">
                {savedVersions.map((snap) => (
                  <div
                    key={snap.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{snap.versionLabel} · {snap.regime}</div>
                      <div className="text-[10.5px] font-mono text-slate-500">
                        TI: ₹{snap.totalIncome.toLocaleString('en-IN')} · Tax: ₹{snap.totalTax.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftMap((prev) => ({ ...prev, [scopedKey]: { ...snap.workbenchSnapshot, key: scopedKey } }));
                        notify(`Restored ${snap.versionLabel}.`, 'info');
                      }}
                      className="px-2 py-1 rounded bg-emerald-800 text-white font-bold text-[10.5px] cursor-pointer inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Load</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: 2025 Act Computation Summary, Validation Report & Required Docs */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <h3 className="font-black text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <FileCheck2 className="w-4 h-4" />
              <span>2025 Act Tax Computation (Tax Year {taxYear})</span>
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 flex justify-between">
                <span>Gross Total Income (5 Heads)</span>
                <strong className="font-mono">₹ {calcSummary.grossTotalIncome.toLocaleString('en-IN')}</strong>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span>Total Taxable Income (Rounded Cl. 288A Equiv.)</span>
                <strong className="font-mono">₹ {calcSummary.statutory.taxableIncome.toLocaleString('en-IN')}</strong>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span>Tax Liability incl. Surcharge &amp; 4% Cess</span>
                <strong className="font-mono">₹ {calcSummary.statutory.activeRegimeTax.toLocaleString('en-IN')}</strong>
              </div>
              {selectedForm === 'ITR-U' && (
                <div className="px-3 py-2 flex justify-between text-amber-800">
                  <span>Clause 267 Additional Tax ({wb.itrUWindow})</span>
                  <strong className="font-mono">₹ {calcSummary.additionalTax140B.toLocaleString('en-IN')}</strong>
                </div>
              )}
              <div className="px-3 py-2 flex justify-between text-emerald-700">
                <span>Less: Prepaid Credits (TDS / TCS / Adv / SA)</span>
                <strong className="font-mono">- ₹ {calcSummary.creditsPaid.toLocaleString('en-IN')}</strong>
              </div>
              <div className="px-3 py-2.5 flex justify-between bg-emerald-50 dark:bg-emerald-950/30 font-black">
                <span>Net Tax Payable / (Refund)</span>
                <span className={`font-mono ${calcSummary.netPayableOrRefund > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {calcSummary.netPayableOrRefund >= 0
                    ? `₹ ${calcSummary.netPayableOrRefund.toLocaleString('en-IN')} Payable`
                    : `(₹ ${Math.abs(calcSummary.netPayableOrRefund).toLocaleString('en-IN')}) Refund`}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                {validation.valid ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <ShieldAlert className="w-4 h-4 text-rose-600" />}
                <span>2025 Validation Report ({validation.checklistPassed}/{validation.checklistTotal})</span>
              </h3>
              <span className={`px-2 py-0.5 rounded font-bold text-[10.5px] ${validation.valid ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                {validation.valid ? 'SCHEMA CHECK PASSED' : `${validation.errors.length} ERROR(S)`}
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

          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h3 className="font-black text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <FileText className="w-4 h-4" />
              <span>{selectedForm} Supporting Documents Checklist (Rules, 2026)</span>
            </h3>
            <ul className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              {spec.requiredDocs.map((doc, idx) => (
                <li key={idx} className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800">
                  <Award className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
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
