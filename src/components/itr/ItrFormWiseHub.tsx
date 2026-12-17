import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  CanonicalItrFormId,
  CanonicalItrReturnRecord,
  ItrFilingRecord,
  ItrFilingStatus,
  UploadedOfficialSchemaPack,
} from '../../types';
import { OFFICIAL_ITR_FORMS_CATALOG } from '../../utils/itrFormCatalog';
import {
  buildReturnReconciliation,
  computeCanonicalReturnTaxSummary,
  computeSheetStatuses,
  createEmptyCanonicalItrReturn,
  exportCanonicalReturnToJson,
  syncBooksToCanonicalReturn,
  SUPPORTED_AY,
} from '../../utils/itrPrefillPipeline';
import {
  evaluateReturnValidationRules,
} from '../../utils/cbdtValidationRules';
import {
  downloadCanonicalItrDocx,
  downloadFirmLetterheadTemplateDotx,
} from '../../utils/itrWordDocxExporter';
import {
  buildItrFormPayload,
  downloadItrFormAsPdf,
} from '../../utils/itrFormExport';
import { computeOldVsNewTax } from '../../utils/practiceSuites';
import { uid } from '../../utils/tds';
import { markGapVerifiedBySchemaUpload, mergeGapRegister } from '../../utils/statutoryGapRegister';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { SheetErrorBoundary } from './SheetErrorBoundary';
import { ItrSheetSidebar } from './ItrSheetSidebar';
import { ItrSheetRenderer } from './ItrSheetRenderer';
import { ItrReconcilePanel } from './ItrReconcilePanel';
import { ItrPrefillUploadDrawer } from './ItrPrefillUploadDrawer';
import { ItrGapAndRulesModal } from './ItrGapAndRulesModal';
import { useSuiteBackNavigation } from '../SuiteBackContext';
import { FieldProvenanceLegendBar } from '../shared/ProvenanceFieldBadge';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';

interface ItrFormWiseHubProps {
  state: AppState;
  initialForm?: CanonicalItrFormId;
  focusSeq?: number;
  initialClientCode?: string;
  onMutateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenMasterWorkbook?: (clientCode: string) => void;
}

const ALL_FORMS: CanonicalItrFormId[] = ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'ITR-U'];
const AUTOSAVE_PREFIX = 'taxmaster_itr_autosave_';

export const ItrFormWiseHub: React.FC<ItrFormWiseHubProps> = ({
  state,
  initialForm = 'ITR-1',
  focusSeq,
  initialClientCode,
  onMutateState,
  onNotify,
  onOpenMasterWorkbook,
}) => {
  const clients = state.clients || [];
  const deductors = state.deductors || [];
  const actor = state.appUsers?.[0]?.name || 'CA Practice';

  const defaultClient =
    initialClientCode || state.ui?.client || clients[0]?.code || deductors[0]?.code || 'DEFAULT';

  const [selectedClientCode, setSelectedClientCode] = useState<string>(defaultClient);
  const [selectedForm, setSelectedForm] = useState<CanonicalItrFormId>(initialForm);
  useEffect(() => {
    const nextClient = initialClientCode || state.ui?.client;
    if (nextClient && nextClient !== selectedClientCode) {
      setSelectedClientCode(nextClient);
    }
  }, [initialClientCode, state.ui?.client]);
  useEffect(() => {
    if (focusSeq !== undefined && initialForm) {
      setSelectedForm(initialForm);
    }
  }, [initialForm, focusSeq]);
  const [selectedAy, setSelectedAy] = useState<string>(SUPPORTED_AY);
  const [activeSheetId, setActiveSheetId] = useState<string>(
    OFFICIAL_ITR_FORMS_CATALOG[initialForm].sheets[0].id
  );
  const [undoStack, setUndoStack] = useState<CanonicalItrReturnRecord[]>([]);
  const [showReconcile, setShowReconcile] = useState(false);
  const [showUploadDrawer, setShowUploadDrawer] = useState(false);
  const [rulesModalState, setRulesModalState] = useState<{ open: boolean; tab: 'rules' | 'gaps' | 'audit' }>({
    open: false,
    tab: 'rules',
  });
  const [unmappedNotice, setUnmappedNotice] = useState<Array<{ name: string; amount: number }> | null>(null);
  const [recoveryCandidate, setRecoveryCandidate] = useState<CanonicalItrReturnRecord | null>(null);
  const [bannerAlert, setBannerAlert] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);

  const firstSheetId = OFFICIAL_ITR_FORMS_CATALOG[selectedForm]?.sheets?.[0]?.id || 'part_a_gen';
  useSuiteBackNavigation(
    'itr-sheet',
    activeSheetId !== firstSheetId && !showReconcile,
    `${selectedForm} Part A General`,
    () => setActiveSheetId(firstSheetId)
  );
  useSuiteBackNavigation(
    'itr-reconcile',
    showReconcile,
    `${selectedForm} Schedules`,
    () => setShowReconcile(false)
  );

  const clientEntity = useMemo(
    () =>
      clients.find((c) => c.code === selectedClientCode) ||
      deductors.find((d) => d.code === selectedClientCode),
    [clients, deductors, selectedClientCode]
  );

  const returnId = `${selectedClientCode}|${selectedAy}|${selectedForm}`;

  const persistedRecord = useMemo(
    () => state.canonicalItrReturns?.[returnId],
    [state.canonicalItrReturns, returnId]
  );

  const clientSavedReturns = useMemo(
    () =>
      Object.values(state.canonicalItrReturns || {})
        .filter((r) => r.clientCode === selectedClientCode)
        .sort((a, b) => (b.lastSavedAt || '').localeCompare(a.lastSavedAt || '')),
    [state.canonicalItrReturns, selectedClientCode]
  );

  const lastAutoPickedKeyRef = useRef<string>('');
  useEffect(() => {
    if (persistedRecord) {
      lastAutoPickedKeyRef.current = `${selectedClientCode}|${selectedAy}|${selectedForm}`;
      return;
    }
    if (clientSavedReturns.length === 0) return;
    const latest = clientSavedReturns[0];
    const autoKey = `${selectedClientCode}|${latest.id}`;
    if (lastAutoPickedKeyRef.current === autoKey) return;
    lastAutoPickedKeyRef.current = autoKey;
    setSelectedForm(latest.formType);
    if (latest.ay === '2026-27' || latest.ay === '2025-26') {
      setSelectedAy(latest.ay);
    }
  }, [selectedClientCode, selectedAy, selectedForm, clientSavedReturns, persistedRecord]);

  const [workingRecord, setWorkingRecord] = useState<CanonicalItrReturnRecord>(() =>
    persistedRecord ||
    createEmptyCanonicalItrReturn({
      clientCode: selectedClientCode,
      formType: selectedForm,
      ay: selectedAy,
      client: clientEntity,
    })
  );

  // Sync working record when client / form / AY changes
  useEffect(() => {
    const nextRec =
      persistedRecord ||
      createEmptyCanonicalItrReturn({
        clientCode: selectedClientCode,
        formType: selectedForm,
        ay: selectedAy,
        client: clientEntity,
      });
    setWorkingRecord(nextRec);
    setUndoStack([]);
    setActiveSheetId((prev) => {
      const exists = OFFICIAL_ITR_FORMS_CATALOG[selectedForm].sheets.some((s) => s.id === prev);
      return exists ? prev : OFFICIAL_ITR_FORMS_CATALOG[selectedForm].sheets[0].id;
    });

    // Check autosave recovery
    try {
      const raw = window.localStorage.getItem(`${AUTOSAVE_PREFIX}${returnId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CanonicalItrReturnRecord;
        if (parsed.lastSavedAt && parsed.lastSavedAt > (nextRec.lastSavedAt || '')) {
          setRecoveryCandidate(parsed);
        } else {
          setRecoveryCandidate(null);
        }
      } else {
        setRecoveryCandidate(null);
      }
    } catch {
      setRecoveryCandidate(null);
    }
  }, [returnId, selectedForm, selectedAy, selectedClientCode, persistedRecord, clientEntity]);

  const computed = useMemo(
    () => computeCanonicalReturnTaxSummary(workingRecord),
    [workingRecord]
  );

  const validation = useMemo(
    () => evaluateReturnValidationRules(workingRecord, computed),
    [workingRecord, computed]
  );

  const sheetStatuses = useMemo(
    () => computeSheetStatuses(workingRecord, computed, validation.findings),
    [workingRecord, computed, validation.findings]
  );

  const persistToState = (rec: CanonicalItrReturnRecord, auditSummary?: string) => {
    try {
      window.localStorage.setItem(`${AUTOSAVE_PREFIX}${rec.id}`, JSON.stringify(rec));
    } catch {
      // Ignore storage quota errors
    }
    if (!onMutateState) return;
    const recComp = computeCanonicalReturnTaxSummary(rec);
    const recTdsTotal = rec.tdsRows.reduce((s, r) => s + (r.tdsClaimedThisYear || 0), 0);
    const recAdvTotal = rec.advanceAndSelfTaxRows.reduce((s, r) => s + (r.amount || 0), 0);
    const fullName = [rec.personalInfo.firstName, rec.personalInfo.middleName, rec.personalInfo.surNameOrOrgName].filter(Boolean).join(' ') || rec.clientCode;
    const taxCat: 'Individual (<60)' | 'Firm / LLP' | 'Domestic Company' =
      rec.formType === 'ITR-6'
        ? 'Domestic Company'
        : rec.formType === 'ITR-5'
        ? 'Firm / LLP'
        : 'Individual (<60)';
    const dedOtherVal =
      (rec.deductionsVia.sec80CCD1B || 0) +
      (rec.deductionsVia.sec80E || 0) +
      (rec.deductionsVia.sec80G || 0) +
      (rec.deductionsVia.sec80GGC || 0) +
      (rec.deductionsVia.sec80TTA || 0) +
      (rec.deductionsVia.sec80TTB || 0);
    const dualRegime = computeOldVsNewTax({
      category: taxCat,
      salaryIncome: recComp.netSalary,
      housePropertyIncome: recComp.hpNetIncome,
      businessIncome: recComp.pgbpNetIncome,
      capitalGains: recComp.cgNetIncome,
      otherSources: recComp.osNetIncome,
      deductions80C: rec.deductionsVia.sec80C,
      deductions80D: rec.deductionsVia.sec80D,
      deductionsOther: dedOtherVal,
    });

    onMutateState((prev) => {
      const existingItrIdx = (prev.itrFilings || []).findIndex(
        (f) => f.code === rec.clientCode && f.fy === rec.fy && f.itrForm === rec.formType
      );
      const nextItrRow: ItrFilingRecord = {
        id: existingItrIdx >= 0 ? prev.itrFilings![existingItrIdx].id : `itr-${uid()}`,
        code: rec.clientCode,
        fy: rec.fy,
        applicableAct: (rec.ay >= '2027-28' ? '2025' : '1961') as '1961' | '2025',
        pan: rec.personalInfo.pan,
        itrForm: rec.formType,
        regime: (rec.personalInfo.regimeOpted === 'Old' ? 'Old Regime' : 'New Regime (115BAC)') as 'New Regime (115BAC)' | 'Old Regime',
        auditRequired: rec.auditDetails.liable44AB,
        totalIncome: Math.round(recComp.totalIncome),
        taxPayable: Math.round(recComp.totalTaxLiability),
        tdsAdvancePaid: Math.round(recComp.totalTaxesPaid),
        refundOrPayable: Math.round(recComp.netPayableOrRefund),
        dueDate: existingItrIdx >= 0 ? prev.itrFilings![existingItrIdx].dueDate : '',
        filedDate: existingItrIdx >= 0 ? prev.itrFilings![existingItrIdx].filedDate : '',
        ackNo: existingItrIdx >= 0 ? prev.itrFilings![existingItrIdx].ackNo : '',
        eVerifyStatus: (existingItrIdx >= 0 ? prev.itrFilings![existingItrIdx].eVerifyStatus : 'Pending') as 'Pending' | 'e-Verified' | 'CPC Processed',
        status: (rec.reviewStatus === 'Reviewed' ? 'Computation Ready' : 'Not Started') as ItrFilingStatus,
        filingSection: rec.personalInfo.filingSection,
        itrUWindow: rec.formType === 'ITR-U' || rec.filing139_8A.applicable ? rec.filing139_8A.windowSlab : undefined,
        additionalTax140B: rec.formType === 'ITR-U' || rec.filing139_8A.applicable ? rec.filing139_8A.additionalTax140B : undefined,
        headSummary: {
          salary: Math.round(recComp.netSalary),
          houseProperty: Math.round(recComp.hpNetIncome),
          pgbp: Math.round(recComp.pgbpNetIncome),
          capitalGains: Math.round(recComp.cgNetIncome),
          otherSources: Math.round(recComp.osNetIncome),
          chapVIA: Math.round(recComp.deductionsViaTotal),
        },
        remarks: `Updated in Form-Wise Studio (${rec.formType})`,
      };
      const nextItrFilings = [...(prev.itrFilings || [])];
      if (existingItrIdx >= 0) {
        nextItrFilings[existingItrIdx] = { ...nextItrFilings[existingItrIdx], ...nextItrRow };
      } else {
        nextItrFilings.unshift(nextItrRow);
      }

      const existingCompIdx = (prev.taxComputations || []).findIndex(
        (c) => c.code === rec.clientCode && c.fy === rec.fy
      );
      const nextCompRow = {
        id: existingCompIdx >= 0 ? prev.taxComputations![existingCompIdx].id : `comp-${uid()}`,
        code: rec.clientCode,
        fy: rec.fy,
        assesseeName: fullName,
        pan: rec.personalInfo.pan,
        category: taxCat as any,
        salaryIncome: Math.round(recComp.netSalary),
        housePropertyIncome: Math.round(recComp.hpNetIncome),
        businessIncome: Math.round(recComp.pgbpNetIncome),
        capitalGains: Math.round(recComp.cgNetIncome),
        otherSources: Math.round(recComp.osNetIncome),
        deductions80C: Math.round(rec.deductionsVia.sec80C),
        deductions80D: Math.round(rec.deductionsVia.sec80D),
        deductionsOther: Math.round(dedOtherVal),
        tdsAndAdvanceTax: Math.round(recTdsTotal + recAdvTotal),
        advanceTaxPaid: Math.round(recAdvTotal),
        selfAssessmentTax: 0,
        interest234A: 0,
        interest234B: 0,
        interest234C: 0,
        recommendedRegime: rec.personalInfo.regimeOpted,
        oldRegimeTax: dualRegime.oldTotalTax,
        newRegimeTax: dualRegime.newTotalTax,
        linkedItrId: nextItrRow.id,
        notes: `Synced from Form-Wise Studio (${rec.formType})`,
        updatedAt: new Date().toISOString(),
      };
      const nextTaxComps = [...(prev.taxComputations || [])];
      if (existingCompIdx >= 0) {
        nextTaxComps[existingCompIdx] = { ...nextTaxComps[existingCompIdx], ...nextCompRow };
      } else {
        nextTaxComps.unshift(nextCompRow);
      }

      return {
        ...prev,
        canonicalItrReturns: {
          ...(prev.canonicalItrReturns || {}),
          [rec.id]: rec,
        },
        itrFilings: nextItrFilings,
        taxComputations: nextTaxComps,
      };
    }, auditSummary);
  };

  const handleUpdateRecord = (nextRec: CanonicalItrReturnRecord, summary?: string) => {
    setUndoStack((prev) => [workingRecord, ...prev].slice(0, 20));
    setWorkingRecord(nextRec);
    persistToState(nextRec, summary);
    if (summary) {
      setBannerAlert({ type: 'info', text: summary });
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const [previous, ...rest] = undoStack;
    setUndoStack(rest);
    setWorkingRecord(previous);
    persistToState(previous, `Undid change on ${workingRecord.formType}`);
    onNotify?.('Reverted to previous snapshot', 'info');
  };

  const handleSyncBooks = () => {
    const res = syncBooksToCanonicalReturn(state, workingRecord);
    handleUpdateRecord(
      res.nextRecord,
      `Synced ${res.mappedCount} ledger mappings from Books -> ${workingRecord.formType}`
    );
    setUnmappedNotice(res.unmappedLedgers);
    onNotify?.(`Synced ${res.mappedCount} accounts from Books`, 'success');
  };

  const handleToggleReconcile = () => {
    if (!showReconcile && workingRecord.reconciliationItems.length === 0) {
      const items = buildReturnReconciliation(workingRecord);
      handleUpdateRecord({ ...workingRecord, reconciliationItems: items });
    }
    setShowReconcile((p) => !p);
  };

  const handleExportJson = () => {
    const out = exportCanonicalReturnToJson({
      record: workingRecord,
      uploadedSchemas: state.uploadedOfficialSchemas,
    });
    if (!out.canDownloadFinal) {
      const errList = out.blockingErrors.map((b) => `${b.ruleId}: ${b.message}`).join(' | ');
      const msg = `Final JSON Download Blocked (${out.blockingErrors.length} Category A errors, ${out.schemaViolations.length} schema violations). ${errList}`;
      setBannerAlert({ type: 'error', text: msg });
      onNotify?.('Category A validation error blocks Final JSON download', 'error');
      return;
    }

    const blob = new Blob([out.jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const pan = workingRecord.personalInfo.pan || selectedClientCode;
    const provTag = out.provisional ? '_PROVISIONAL_V01' : '';
    a.href = url;
    a.download = `${workingRecord.formType}_${pan}_AY_${workingRecord.ay}${provTag}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setBannerAlert({
      type: out.provisional ? 'info' : 'success',
      text: out.provisional
        ? `Exported ${workingRecord.formType} JSON (PROVISIONAL V0.1). ${out.provisionalMessage}`
        : `Exported validated CBDT JSON for ${workingRecord.formType} (AY ${workingRecord.ay}).`,
    });
    onNotify?.(`Downloaded ${workingRecord.formType} JSON`, 'success');
  };

  const handleDownloadWord = async () => {
    try {
      await downloadCanonicalItrDocx(workingRecord, state.firm);
      onNotify?.(`Downloaded Editable Word (.docx) Dossier for ${workingRecord.formType}`, 'success');
    } catch (e: any) {
      onNotify?.(e?.message || 'Word generation failed', 'error');
    }
  };

  const handleDownloadPdf = () => {
    try {
      const filingMatch = (state.itrFilings || []).find(
        (f) => f.code === workingRecord.clientCode && f.fy === workingRecord.fy && f.itrForm === workingRecord.formType
      );
      const compMatch = (state.taxComputations || []).find(
        (c) => c.code === workingRecord.clientCode && c.fy === workingRecord.fy
      );
      const clientObj =
        (state.clients || []).find((c) => c.code === workingRecord.clientCode) ||
        (state.deductors || []).find((d) => d.code === workingRecord.clientCode);
      const payload = buildItrFormPayload({
        formType: workingRecord.formType,
        fy: workingRecord.fy,
        firmName: state.firm?.name || 'TaxMaster Pro Practice Hub',
        client: clientObj,
        itr: filingMatch,
        comp: compMatch,
      });
      downloadItrFormAsPdf(payload);
      onNotify?.(`Downloaded PDF Summary for ${workingRecord.formType}`, 'success');
    } catch (e: any) {
      onNotify?.(e?.message || 'PDF generation failed', 'error');
    }
  };

  const handleUploadSchemaPack = (pack: UploadedOfficialSchemaPack) => {
    if (!onMutateState) return;
    onMutateState((prev) => {
      const nextPacks = { ...(prev.uploadedOfficialSchemas || {}), [pack.id]: pack };
      const baseGaps = mergeGapRegister(prev.itrGapRegister);
      const nextGaps = markGapVerifiedBySchemaUpload(baseGaps, pack.formType, pack.fileName, pack.schemaVersion);
      return {
        ...prev,
        uploadedOfficialSchemas: nextPacks,
        itrGapRegister: nextGaps,
      };
    }, `Uploaded official schema pack ${pack.fileName} for ${pack.formType}`);
    setWorkingRecord((prev) => ({
      ...prev,
      prefillStructureStatus: pack.formType === prev.formType ? 'Verified Schema' : prev.prefillStructureStatus,
    }));
    onNotify?.(`Loaded Official Schema Pack (${pack.formType} · ${pack.topLevelSectionCount} sections)`, 'success');
  };

  const spec = OFFICIAL_ITR_FORMS_CATALOG[selectedForm];

  return (
    <div className="space-y-4">
      {/* Unified Header & Form Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono text-[#881337] dark:text-amber-300 font-semibold">
              Form-Wise ITR Suite · AY {selectedAy} · Utility {spec.utilityVersion} · Schema {spec.schemaVersion}
            </div>
            <h2 className="text-base font-bold text-[#0f2145] dark:text-slate-100 mt-0.5">
              {spec.shortTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{spec.applicabilitySummary}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={selectedClientCode}
              onChange={(e) => setSelectedClientCode(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-semibold"
            >
              {clients.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} ({c.pan || 'No PAN'})
                </option>
              ))}
              {clients.length === 0 &&
                deductors.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} — {d.name} ({d.pan || d.tan})
                  </option>
                ))}
              {clients.length === 0 && deductors.length === 0 && (
                <option value="DEFAULT">DEFAULT — Practice Client</option>
              )}
            </select>

            <select
              value={selectedAy}
              onChange={(e) => setSelectedAy(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-mono"
            >
              <option value="2026-27">AY 2026-27</option>
              <option value="2025-26">AY 2025-26</option>
            </select>

            <button
              type="button"
              onClick={() =>
                handleUpdateRecord(
                  {
                    ...workingRecord,
                    reviewStatus: workingRecord.reviewStatus === 'Draft' ? 'Reviewed' : 'Draft',
                    reviewedBy: workingRecord.reviewStatus === 'Draft' ? actor : undefined,
                    reviewedAt: workingRecord.reviewStatus === 'Draft' ? new Date().toISOString() : undefined,
                  },
                  `Changed review status to ${workingRecord.reviewStatus === 'Draft' ? 'Reviewed' : 'Draft'}`
                )
              }
              className={`px-2.5 py-1.5 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                workingRecord.reviewStatus === 'Reviewed'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              Status: {workingRecord.reviewStatus}
            </button>
          </div>
        </div>

        {/* Synced Returns Quick-Jump Strip for Selected Client */}
        {clientSavedReturns.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11.5px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">
              Synced Canonical Returns ({selectedClientCode}):
            </span>
            {clientSavedReturns.map((sr) => {
              const isActive = sr.formType === selectedForm && sr.ay === selectedAy;
              return (
                <button
                  key={sr.id}
                  type="button"
                  onClick={() => {
                    setSelectedAy(sr.ay);
                    setSelectedForm(sr.formType);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                    isActive
                      ? 'bg-[#0f2145] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {sr.formType} · AY {sr.ay}
                </button>
              );
            })}
          </div>
        )}

        {/* Form Selector Tabs ITR-1 to ITR-7 */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          {ALL_FORMS.map((f) => {
            const fSpec = OFFICIAL_ITR_FORMS_CATALOG[f];
            const active = selectedForm === f;
            const hasSaved = Boolean(state.canonicalItrReturns?.[`${selectedClientCode}|${selectedAy}|${f}`]);
            return (
              <button
                key={f}
                type="button"
                onClick={() => setSelectedForm(f)}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#881337] text-white shadow-xs'
                    : hasSaved
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {f}
                <span className="ml-1.5 text-[10.5px] opacity-80 font-mono tabular-nums">
                  ({fSpec.sheets.length}){hasSaved ? ' · Synced' : ''}
                </span>
              </button>
            );
          })}
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowUploadDrawer(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Prefill / AIS / CSV</span>
            </button>
            <button
              type="button"
              onClick={handleSyncBooks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
              <span>Sync Books → Return</span>
            </button>
            <button
              type="button"
              onClick={handleToggleReconcile}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer whitespace-nowrap ${
                showReconcile
                  ? 'border-[#881337] bg-[#881337]/10 text-[#881337]'
                  : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Reconcile (Prefill / AIS / 26AS / Books)</span>
            </button>
            <button
              type="button"
              onClick={() => setRulesModalState({ open: true, tab: 'rules' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#881337]" />
              <span>
                Rules &amp; Gaps ({validation.blockingErrors.length}A / {validation.defectWarnings.length}B / {validation.disallowanceWarnings.length}D)
              </span>
            </button>
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40 font-semibold cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo ({undoStack.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                persistToState(workingRecord, `Saved ${workingRecord.formType} working return`);
                onNotify?.(`Saved ${workingRecord.formType} snapshot`, 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0f2145] text-[#0f2145] dark:text-slate-100 font-bold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Word (.docx)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1e3a6e] text-white font-bold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void downloadFirmLetterheadTemplateDotx(state.firm)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              title="Download editable Firm Letterhead .dotx template"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.dotx</span>
            </button>
            {onOpenMasterWorkbook && (
              <button
                type="button"
                onClick={() => onOpenMasterWorkbook(selectedClientCode)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-400 bg-amber-50 text-amber-950 font-bold hover:bg-amber-100 cursor-pointer whitespace-nowrap"
              >
                <span>Master Computation →</span>
              </button>
            )}
          </div>
        </div>

        <FieldProvenanceLegendBar className="pt-1 border-t border-slate-200 dark:border-slate-800" />

        {/* ITR-7 Provisional Warning or Structure Status */}
        {spec.isProvisionalSchema && (
          <div className="p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>{spec.provisionalNote}</span>
          </div>
        )}

        {recoveryCandidate && (
          <div className="p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              Recovered newer unsaved local browser autosave from{' '}
              {new Date(recoveryCandidate.lastSavedAt).toLocaleString('en-IN')}.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setWorkingRecord(recoveryCandidate);
                  setRecoveryCandidate(null);
                  onNotify?.('Restored autosaved draft', 'success');
                }}
                className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                Restore Autosave
              </button>
              <button
                type="button"
                onClick={() => setRecoveryCandidate(null)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {bannerAlert && (
          <div
            className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              bannerAlert.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : bannerAlert.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {bannerAlert.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              )}
              <span>{bannerAlert.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerAlert(null)}
              className="text-[11px] font-semibold underline cursor-pointer"
            >
              Close
            </button>
          </div>
        )}

        {unmappedNotice && unmappedNotice.length > 0 && (
          <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <BookOpen className="w-3.5 h-3.5 inline mr-1.5" />
              <strong>{unmappedNotice.length} Unmapped Book Ledgers</strong> could not auto-map to ITR schedules:{' '}
              {unmappedNotice.slice(0, 5).map((u) => `${u.name} (₹ ${u.amount.toLocaleString('en-IN')})`).join(', ')}
            </div>
            <button
              type="button"
              onClick={() => setUnmappedNotice(null)}
              className="text-[11px] underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Reconcile View when active */}
      {showReconcile && (
        <ItrReconcilePanel
          record={workingRecord}
          actor={actor}
          onUpdateRecord={handleUpdateRecord}
        />
      )}

      {/* Utility Sheet Workspace */}
      {(() => {
        const registerItrFile = (payload: {
          fileName: string;
          mimeType?: string;
          bytes: Uint8Array;
          sha256Hash?: string;
          serverFileId?: string;
          sourceUploader: string;
          hints?: { pan?: string; entityName?: string };
        }) => {
          onMutateState?.((prev) =>
            registerRecognizedUploadIntoState(prev, {
              fileName: payload.fileName,
              mimeType: payload.mimeType || 'application/octet-stream',
              bytes: payload.bytes,
              sha256Hash: payload.sha256Hash,
              serverFileId: payload.serverFileId,
              originSuiteId: 'incometax',
              sourceUploader: payload.sourceUploader,
              clientCodeHint:
                selectedClientCode && selectedClientCode !== 'DEFAULT'
                  ? selectedClientCode
                  : undefined,
              fyHint: selectedAy,
              actorName: actor,
              hints: payload.hints,
            }).nextState
          );
        };
        return (
          <>
            <div className="flex flex-col lg:flex-row gap-4 items-start">
              <ItrSheetSidebar
                formId={selectedForm}
                activeSheetId={activeSheetId}
                sheetStatuses={sheetStatuses}
                onSelectSheet={setActiveSheetId}
              />

              <SheetErrorBoundary sheetName={activeSheetId}>
                <ItrSheetRenderer
                  record={workingRecord}
                  activeSheetId={activeSheetId}
                  computed={computed}
                  actor={actor}
                  onUpdateRecord={handleUpdateRecord}
                  onOpenPrefillDrawer={() => setShowUploadDrawer(true)}
                  onOpenRulesModal={(tab = 'rules') => setRulesModalState({ open: true, tab })}
                  onDownloadJson={handleExportJson}
                  onDownloadWord={() => void handleDownloadWord()}
                  onRegisterUploadedFile={registerItrFile}
                />
              </SheetErrorBoundary>
            </div>

            <ItrPrefillUploadDrawer
              open={showUploadDrawer}
              record={workingRecord}
              client={clientEntity}
              uploaderName={actor}
              uploadedSchemas={state.uploadedOfficialSchemas}
              onClose={() => setShowUploadDrawer(false)}
              onApplyRecord={handleUpdateRecord}
              onNavigateSheet={setActiveSheetId}
              onRegisterUploadedFile={registerItrFile}
            />

            <ItrGapAndRulesModal
              open={rulesModalState.open}
              initialTab={rulesModalState.tab}
              record={workingRecord}
              computed={computed}
              gapRegister={state.itrGapRegister}
              uploadedSchemas={state.uploadedOfficialSchemas}
              onClose={() => setRulesModalState((p) => ({ ...p, open: false }))}
              onUploadSchemaPack={handleUploadSchemaPack}
              onRegisterUploadedFile={registerItrFile}
            />
          </>
        );
      })()}
    </div>
  );
};
