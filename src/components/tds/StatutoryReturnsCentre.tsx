import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  Plus,
  Printer,
  Scale,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  Form141SpecialScheduleEntry,
  Form142VdaStatementEntry,
  QuarterKey,
  StatutoryFormSchemaVersion,
} from '../../types';
import { FYS, QK, money, okPan, todayISO, uid } from '../../utils/tds';
import {
  StatutoryFormDashboardCard,
  buildStatutoryDashboardCards,
  detectMarchApril2026TransitionRule,
  exportStatutoryDashboardExcel,
  exportStatutoryDashboardPdf,
  getEffectiveSchemas,
  resolveStatutoryPeriodInfo,
} from '../../utils/tdsStatutoryMaster';
import { hasSuiteFeaturePermission } from '../../utils/accessGovernanceEngine';
import { useUiFeedback } from '../UiFeedback';

interface Props {
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  onOpenFiling?: () => void;
  onOpenCertificates?: () => void;
  onOpenFvu?: () => void;
  onOpenMasterRecon?: () => void;
}

export const StatutoryReturnsCentre: React.FC<Props> = ({
  state,
  currentUser,
  onMutateState,
  onOpenFiling,
  onOpenCertificates,
  onOpenFvu,
  onOpenMasterRecon,
}) => {
  const feedback = useUiFeedback();
  const actorName = currentUser?.name || currentUser?.username || 'Practice Operator';
  const canManageSchemas =
    currentUser?.role === 'Admin' ||
    currentUser?.role === 'Super Admin' ||
    hasSuiteFeaturePermission(currentUser, 'tds', 'manageStatutorySchemas');

  const [periodFy, setPeriodFy] = useState(state.ui.fy || '2026-27');
  const [periodMode, setPeriodMode] = useState<'fy' | 'ty'>(state.ui.yearMode || 'fy');
  const [clientFilter, setClientFilter] = useState(state.ui.client || '');
  const [tanFilter, setTanFilter] = useState('');
  const [panFilter, setPanFilter] = useState('');
  const [formFilter, setFormFilter] = useState('ALL');
  const [quarterFilter, setQuarterFilter] = useState<QuarterKey | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activeSubPanel, setActiveSubPanel] = useState<'dashboard' | 'special141' | 'vda142' | 'schemas' | 'transition'>('dashboard');

  // Form 141 modal state
  const [show141Modal, setShow141Modal] = useState(false);
  const [f141Sched, setF141Sched] = useState<Form141SpecialScheduleEntry['scheduleCode']>('Schedule I (Immovable Property 194-IA/393)');
  const [f141Section, setF141Section] = useState('393 (194-IA)');
  const [f141DeducteePan, setF141DeducteePan] = useState('');
  const [f141DeducteeName, setF141DeducteeName] = useState('');
  const [f141Ref, setF141Ref] = useState('');
  const [f141PayDate, setF141PayDate] = useState(todayISO());
  const [f141Gross, setF141Gross] = useState('5500000');
  const [f141Tds, setF141Tds] = useState('55000');
  const [f141Cin, setF141Cin] = useState('');

  // Form 142 VDA modal state
  const [show142Modal, setShow142Modal] = useState(false);
  const [f142ExName, setF142ExName] = useState('');
  const [f142ExTan, setF142ExTan] = useState('');
  const [f142SellerPan, setF142SellerPan] = useState('');
  const [f142SellerName, setF142SellerName] = useState('');
  const [f142Asset, setF142Asset] = useState('BTC / ETH');
  const [f142Date, setF142Date] = useState(todayISO());
  const [f142Quarter, setF142Quarter] = useState<QuarterKey>('Q1');
  const [f142Gross, setF142Gross] = useState('250000');
  const [f142Tds, setF142Tds] = useState('2500');

  // Transition rule checker state
  const [trCreditDate, setTrCreditDate] = useState('2026-03-28');
  const [trPaymentDate, setTrPaymentDate] = useState('2026-04-04');
  const transitionResult = useMemo(
    () =>
      detectMarchApril2026TransitionRule({
        creditDate: trCreditDate,
        paymentDate: trPaymentDate,
        fyOrTy: periodFy,
      }),
    [trCreditDate, trPaymentDate, periodFy]
  );

  const periodInfo = useMemo(
    () => resolveStatutoryPeriodInfo(periodFy, periodMode),
    [periodFy, periodMode]
  );

  const cards = useMemo(
    () =>
      buildStatutoryDashboardCards(state, {
        fy: periodFy,
        yearMode: periodMode,
        clientCode: clientFilter || undefined,
        tanFilter: tanFilter || undefined,
        panFilter: panFilter || undefined,
        quarterFilter,
        statusFilter,
        formFilter,
      }),
    [state, periodFy, periodMode, clientFilter, tanFilter, panFilter, quarterFilter, statusFilter, formFilter]
  );

  const tdsCards = cards.filter((c) => c.schema.category === 'Quarterly TDS');
  const tcsCards = cards.filter((c) => c.schema.category === 'Quarterly TCS');
  const specialCards = cards.filter((c) => c.schema.category === 'Special Statement');

  const form141List = useMemo(
    () =>
      (state.form141Schedules || []).filter(
        (e) => (!clientFilter || e.code === clientFilter) && (!periodFy || e.taxYear === periodFy)
      ),
    [state.form141Schedules, clientFilter, periodFy]
  );

  const form142List = useMemo(
    () =>
      (state.form142VdaEntries || []).filter(
        (e) => (!clientFilter || e.code === clientFilter) && (!periodFy || e.taxYear === periodFy)
      ),
    [state.form142VdaEntries, clientFilter, periodFy]
  );

  const schemas = useMemo(() => getEffectiveSchemas(state), [state]);

  const activeDeductor = state.deductors.find((d) => d.code === (clientFilter || state.ui.client));
  const exportMeta = {
    clientName: activeDeductor?.name || clientFilter || 'All Authorized Clients',
    panTan: activeDeductor ? `PAN: ${activeDeductor.pan || '—'} · TAN: ${activeDeductor.tan || '—'}` : 'Multi-Client View',
    period: periodInfo.periodTag,
    preparedBy: actorName,
  };

  const handleAddForm141 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onMutateState) return;
    if (!okPan(f141DeducteePan.trim().toUpperCase())) {
      feedback.notify('Invalid PAN', 'error', 'Enter a valid 10-character deductee PAN.');
      return;
    }
    const entry: Form141SpecialScheduleEntry = {
      id: `f141-${uid()}`,
      code: clientFilter || state.ui.client || state.deductors[0]?.code || 'GENERAL',
      taxYear: periodFy,
      challanCumStatementRef: `F141-${uid().slice(0, 6).toUpperCase()}`,
      scheduleCode: f141Sched,
      sectionCode: f141Section,
      deductorTanOrPan: activeDeductor?.pan || activeDeductor?.tan || 'GENERAL',
      deducteePan: f141DeducteePan.trim().toUpperCase(),
      deducteeName: f141DeducteeName.trim() || f141DeducteePan.trim().toUpperCase(),
      transactionNature: f141Sched,
      propertyOrAssetRef: f141Ref.trim(),
      paymentDate: f141PayDate || todayISO(),
      grossAmount: Number(f141Gross) || 0,
      tdsAmount: Number(f141Tds) || 0,
      cin: f141Cin.trim() || undefined,
      status: f141Cin.trim() ? 'Challan Paid' : 'Draft',
    };
    onMutateState((prev) => ({
      ...prev,
      form141Schedules: [entry, ...(prev.form141Schedules || [])],
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'Filing' as const,
          summary: `Recorded Form 141 ${entry.scheduleCode} (${entry.deducteePan}) by ${actorName}`,
          code: entry.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    }));
    setShow141Modal(false);
    feedback.notify('Form 141 Entry Added', 'success', `Challan-cum-statement schedule ${entry.challanCumStatementRef} saved.`);
  };

  const handleAddForm142 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onMutateState) return;
    if (!okPan(f142SellerPan.trim().toUpperCase())) {
      feedback.notify('Invalid Seller PAN', 'error', 'Enter a valid 10-character VDA seller PAN.');
      return;
    }
    const entry: Form142VdaStatementEntry = {
      id: `f142-${uid()}`,
      code: clientFilter || state.ui.client || state.deductors[0]?.code || 'GENERAL',
      taxYear: periodFy,
      quarter: f142Quarter,
      exchangeName: f142ExName.trim() || 'VDA Exchange',
      exchangeTan: f142ExTan.trim().toUpperCase() || activeDeductor?.tan || '',
      sellerPan: f142SellerPan.trim().toUpperCase(),
      sellerName: f142SellerName.trim() || f142SellerPan.trim().toUpperCase(),
      vdaAssetType: f142Asset.trim() || 'VDA',
      transferDate: f142Date || todayISO(),
      considerationAmount: Number(f142Gross) || 0,
      tdsSection: '393 / 194S',
      tdsAmount: Number(f142Tds) || 0,
      filingStatus: 'Ready for Form 142',
    };
    onMutateState((prev) => ({
      ...prev,
      form142VdaEntries: [entry, ...(prev.form142VdaEntries || [])],
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'Filing' as const,
          summary: `Recorded Form 142 VDA Exchange transaction (${entry.sellerPan}) by ${actorName}`,
          code: entry.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    }));
    setShow142Modal(false);
    feedback.notify('Form 142 VDA Entry Added', 'success', `VDA Exchange transaction saved for ${entry.taxYear} ${entry.quarter}.`);
  };

  const handleToggleSpecFlag = (schema: StatutoryFormSchemaVersion) => {
    if (!canManageSchemas || !onMutateState) return;
    const nextSchemas = schemas.map((s) =>
      s.formCode === schema.formCode
        ? {
            ...s,
            officialDepartmentSpecAvailable: !s.officialDepartmentSpecAvailable,
            updatedAt: todayISO(),
            updatedBy: actorName,
          }
        : s
    );
    onMutateState((prev) => ({
      ...prev,
      statutoryFormSchemas: nextSchemas,
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'System' as const,
          summary: `Updated Form ${schema.formCode} schema availability flag (${!schema.officialDepartmentSpecAvailable ? 'Official Spec Enabled' : 'Pending Spec'}) by ${actorName}`,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    }));
  };

  const renderFormCard = (card: StatutoryFormDashboardCard) => (
    <div
      key={card.formCode}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/40">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-black text-sm text-[#0f2145] dark:text-[#f5d061]">
              Form {card.formCode}
            </span>
            {card.schema.legacyEquivalent && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                (Legacy period eq: Form {card.schema.legacyEquivalent} — distinct TY 2026-27 schema)
              </span>
            )}
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              · {card.schema.formName}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{card.periodTag}</span>
            <span>AY: {card.ay}</span>
            <span>Linked Cert: {card.schema.linkedCertificateForm}</span>
            <span>Schema: {card.schema.schemaVersion}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {!card.schema.officialDepartmentSpecAvailable && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-medium">
              <AlertTriangle className="w-3 h-3" /> Official Utility Spec Pending Protean Release
            </span>
          )}
          <span
            className={`px-2 py-1 rounded border font-semibold ${
              card.totals.reconStatus === 'Reconciled'
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : card.totals.reconStatus === 'Variance'
                ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
            }`}
          >
            Recon: {card.totals.reconStatus}
          </span>
        </div>
      </div>

      {/* Totals strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-[11px] bg-white dark:bg-slate-900">
        <div>
          <div className="text-slate-500 dark:text-slate-400">Orig / Corr</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
            {card.totals.originalCount} / {card.totals.correctionCount}
          </div>
        </div>
        <div>
          <div className="text-slate-500 dark:text-slate-400">FVU/TXT Batches</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{card.totals.fvuCount}</div>
        </div>
        <div>
          <div className="text-slate-500 dark:text-slate-400">{card.schema.category === 'Quarterly TCS' ? 'Collectees' : 'Deductees'}</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{card.totals.deducteeCount}</div>
        </div>
        <div>
          <div className="text-slate-500 dark:text-slate-400">Tax Amount</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{money(card.totals.taxAmount)}</div>
        </div>
        <div>
          <div className="text-slate-500 dark:text-slate-400">Interest &amp; Fee</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{money(card.totals.interestAndFee)}</div>
        </div>
        <div>
          <div className="text-slate-500 dark:text-slate-400">Defaults</div>
          <div className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">{money(card.totals.outstandingDefaultAmount)}</div>
        </div>
        <div>
          <div className="text-slate-500 dark:text-slate-400">Certificates</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{card.totals.certificatesCount}</div>
        </div>
        <div className="flex items-center justify-end gap-1.5">
          {onOpenFiling && (
            <button
              type="button"
              onClick={onOpenFiling}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Returns
            </button>
          )}
          {onOpenCertificates && (
            <button
              type="button"
              onClick={onOpenCertificates}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Certs
            </button>
          )}
        </div>
      </div>

      {/* Quarter Matrix (not shown for transaction-level 141 unless filtered) */}
      {card.formCode !== '141' && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 text-[11px]">
              <tr>
                <th className="py-2 px-3">Quarter</th>
                <th className="py-2 px-3 text-center">Orig / Corr</th>
                <th className="py-2 px-3 text-center">FVU/TXT</th>
                <th className="py-2 px-3">Filing &amp; Processing</th>
                <th className="py-2 px-3">Ack No.</th>
                <th className="py-2 px-3 text-center">Challans Paid</th>
                <th className="py-2 px-3 text-right">Count</th>
                <th className="py-2 px-3 text-right">Tax Amount</th>
                <th className="py-2 px-3 text-right">Defaults</th>
                <th className="py-2 px-3 text-center">Certs</th>
                <th className="py-2 px-3">Recon Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {card.quarterSummary.map((qs) => (
                <tr key={qs.quarter} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono font-bold text-slate-900 dark:text-slate-100">{qs.quarter}</td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums">{qs.originalCount} / {qs.correctionCount}</td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums">{qs.fvuCount}</td>
                  <td className="py-2 px-3 font-medium">{qs.filingStatus}</td>
                  <td className="py-2 px-3 font-mono text-[11px]">{qs.acknowledgementNo}</td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums">{qs.challanPaidCount} / {qs.challanCount}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{qs.deducteeCount}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{money(qs.taxAmount)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    {qs.outstandingDefaultAmount > 0 ? money(qs.outstandingDefaultAmount) : '₹ 0'}
                  </td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums">{qs.certificatesCount}</td>
                  <td className="py-2 px-3 font-semibold">{qs.reconStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Layers className="w-5 h-5" />
            <span>TDS &amp; TCS – STATUTORY RETURNS, CERTIFICATES AND RECONCILIATION CENTRE</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Strict statutory period segregation: IT Act 1961 (Forms 24Q, 26Q, 27Q, 27EQ for FY ≤ 2025-26) vs IT Act 2025 / Rules 2026 (Forms 138, 140, 144, 143, 141, 142 for Tax Year 2026-27+).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportStatutoryDashboardExcel(cards, exportMeta)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel Summary</span>
          </button>
          <button
            type="button"
            onClick={() => exportStatutoryDashboardPdf(cards, exportMeta)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF Statement</span>
          </button>
          {onOpenFvu && (
            <button
              type="button"
              onClick={onOpenFvu}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <span>FVU / TXT Processor</span>
            </button>
          )}
          {onOpenMasterRecon && (
            <button
              type="button"
              onClick={onOpenMasterRecon}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Master Recon</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters & Period Regime Lock */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span className="font-bold text-slate-700 dark:text-slate-200">Active Statutory Regime:</span>
            <span
              className={`px-2 py-0.5 rounded font-semibold ${
                periodInfo.governingAct === 'ACT_2025'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
              }`}
            >
              {periodInfo.periodTag}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'dashboard', label: 'Returns Dashboard' },
              { id: 'special141', label: `Form 141 Schedules (${form141List.length})` },
              { id: 'vda142', label: `Form 142 VDA (${form142List.length})` },
              { id: 'transition', label: 'Mar–Apr 2026 Transition Rule' },
              { id: 'schemas', label: `Official Schema Master (${schemas.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubPanel(tab.id as typeof activeSubPanel)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                  activeSubPanel === tab.id
                    ? 'bg-[#0f2145] text-white border-[#0f2145]'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">All Clients</option>
            {state.deductors.map((d) => (
              <option key={d.code} value={d.code}>{d.code} — {d.name}</option>
            ))}
          </select>
          <select
            value={periodFy}
            onChange={(e) => {
              const fyVal = e.target.value;
              setPeriodFy(fyVal);
              setPeriodMode(parseInt(fyVal, 10) >= 2026 ? 'ty' : 'fy');
              setFormFilter('ALL');
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-slate-100"
          >
            {FYS.map((fy) => (
              <option key={fy} value={fy}>
                {parseInt(fy, 10) >= 2026 ? `TY ${fy} (Act 2025)` : `FY ${fy} (Act 1961)`}
              </option>
            ))}
          </select>
          <select
            value={quarterFilter}
            onChange={(e) => setQuarterFilter(e.target.value as QuarterKey | 'ALL')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Quarters (Q1–Q4)</option>
            {QK.map((q) => <option key={q} value={q}>{q}</option>)}
          </select>
          <select
            value={formFilter}
            onChange={(e) => setFormFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Forms (Period-Locked)</option>
            {periodInfo.governingAct === 'ACT_2025' ? (
              <>
                <option value="138">Form 138 (Salary TDS)</option>
                <option value="140">Form 140 (Non-Salary TDS)</option>
                <option value="144">Form 144 (NRI TDS)</option>
                <option value="143">Form 143 (TCS Isolated)</option>
                <option value="141">Form 141 (Special Challan-cum)</option>
                <option value="142">Form 142 (VDA Exchange)</option>
              </>
            ) : (
              <>
                <option value="24Q">Form 24Q (Salary TDS)</option>
                <option value="26Q">Form 26Q (Non-Salary TDS)</option>
                <option value="27Q">Form 27Q (NRI TDS)</option>
                <option value="27EQ">Form 27EQ (TCS Isolated)</option>
              </>
            )}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Filing Statuses</option>
            <option value="Filed">Filed</option>
            <option value="Prepared">Prepared</option>
            <option value="In Preparation">In Preparation</option>
            <option value="Pending">Pending</option>
            <option value="Not Started">Not Started</option>
          </select>
          <input
            type="text"
            value={tanFilter}
            onChange={(e) => setTanFilter(e.target.value.toUpperCase())}
            placeholder="Filter TAN..."
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={panFilter}
            onChange={(e) => setPanFilter(e.target.value.toUpperCase())}
            placeholder="Filter Deductor PAN..."
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* PANEL 1: DASHBOARD SECTIONS A (TDS), B (TCS ISOLATED), C (SPECIAL 141/142) */}
      {activeSubPanel === 'dashboard' && (
        <div className="space-y-5">
          {tdsCards.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  A. TDS Quarterly Returns ({periodInfo.governingAct === 'ACT_2025' ? 'Income-tax Act, 2025 · Forms 138 / 140 / 144' : 'Income-tax Act, 1961 · Forms 24Q / 26Q / 27Q'})
                </h3>
              </div>
              <div className="space-y-3">{tdsCards.map(renderFormCard)}</div>
            </section>
          )}

          {tcsCards.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  B. TCS Quarterly Returns — Isolated Collection Workflow ({periodInfo.governingAct === 'ACT_2025' ? 'Form 143' : 'Form 27EQ'})
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Isolated from TDS deduction records · Sec 394 / 206C
                </span>
              </div>
              <div className="space-y-3">{tcsCards.map(renderFormCard)}</div>
            </section>
          )}

          {specialCards.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                  C. Special TDS/TCS Statements (Form 141 Challan-cum-Statement &amp; Form 142 VDA Exchange)
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSubPanel('special141')}
                    className="text-[11px] font-semibold text-[#0f2145] dark:text-[#f5d061] underline cursor-pointer"
                  >
                    Manage Form 141 Schedules
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSubPanel('vda142')}
                    className="text-[11px] font-semibold text-[#0f2145] dark:text-[#f5d061] underline cursor-pointer"
                  >
                    Manage Form 142 VDA
                  </button>
                </div>
              </div>
              <div className="space-y-3">{specialCards.map(renderFormCard)}</div>
            </section>
          )}
        </div>
      )}

      {/* PANEL 2: FORM 141 SCHEDULES */}
      {activeSubPanel === 'special141' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Form 141 – Specified Challan-cum-Statement Schedules (Linked to Form 132 Certificates)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Transaction-based statement with dedicated schedules (Property, Rent, Specified Contract/Prof, VDA). Not mixed with quarterly Form 140 returns.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShow141Modal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Form 141 Schedule
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3">Ref &amp; Schedule</th>
                  <th className="py-2 px-3">Deductee PAN &amp; Name</th>
                  <th className="py-2 px-3">Payment Date</th>
                  <th className="py-2 px-3 text-right">Gross Value</th>
                  <th className="py-2 px-3 text-right">TDS</th>
                  <th className="py-2 px-3">CIN / Form 132 Cert</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {form141List.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 px-3">
                      <div className="font-mono font-semibold">{e.challanCumStatementRef}</div>
                      <div className="text-[11px] text-slate-500">{e.scheduleCode}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-mono font-semibold">{e.deducteePan}</div>
                      <div className="text-[11px] text-slate-500">{e.deducteeName}</div>
                    </td>
                    <td className="py-2 px-3 font-mono">{e.paymentDate}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{money(e.grossAmount)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{money(e.tdsAmount)}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{e.cin || 'Pending'} / {e.linkedForm132CertNo || 'Form 132 Pending'}</td>
                    <td className="py-2 px-3 font-semibold">{e.status}</td>
                  </tr>
                ))}
                {form141List.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No Form 141 specified challan-cum-statement entries for {periodInfo.periodTag}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PANEL 3: FORM 142 VDA EXCHANGE */}
      {activeSubPanel === 'vda142' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Form 142 – VDA Exchange Transaction Statement (Tax Year 2026-27+)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dedicated Virtual Digital Asset (VDA) exchange reporting under Income-tax Rules, 2026.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShow142Modal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Form 142 VDA Row
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3">Exchange &amp; TAN</th>
                  <th className="py-2 px-3">Seller PAN &amp; Name</th>
                  <th className="py-2 px-3">VDA Asset / Date</th>
                  <th className="py-2 px-3">Quarter</th>
                  <th className="py-2 px-3 text-right">Consideration</th>
                  <th className="py-2 px-3 text-right">TDS</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {form142List.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 px-3">
                      <div className="font-semibold">{e.exchangeName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{e.exchangeTan}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-mono font-semibold">{e.sellerPan}</div>
                      <div className="text-[11px] text-slate-500">{e.sellerName}</div>
                    </td>
                    <td className="py-2 px-3">{e.vdaAssetType} · <span className="font-mono">{e.transferDate}</span></td>
                    <td className="py-2 px-3 font-mono">{e.quarter}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{money(e.considerationAmount)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{money(e.tdsAmount)}</td>
                    <td className="py-2 px-3 font-semibold">{e.filingStatus}</td>
                  </tr>
                ))}
                {form142List.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No Form 142 VDA exchange transactions recorded for {periodInfo.periodTag}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PANEL 4: MARCH–APRIL 2026 TRANSITION CHECKER */}
      {activeSubPanel === 'transition' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              <span>March–April 2026 Earlier-of-Credit-or-Payment Transition Diagnostic</span>
            </h3>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              Prevents mixing FY 2025-26 legacy returns (24Q/26Q/27Q/27EQ) with Tax Year 2026-27+ returns (138/140/144/143) when credit and payment straddle 01-Apr-2026.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
            <div>
              <label className="block font-semibold mb-1">Book Credit / Accrual Date</label>
              <input
                type="date"
                value={trCreditDate}
                onChange={(e) => setTrCreditDate(e.target.value)}
                className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Bank Payment Date</label>
              <input
                type="date"
                value={trPaymentDate}
                onChange={(e) => setTrPaymentDate(e.target.value)}
                className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div
            className={`p-3 rounded-lg border space-y-1 ${
              transitionResult.requiresProfessionalReview
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
            }`}
          >
            <div className="font-bold flex items-center gap-1.5">
              {transitionResult.requiresProfessionalReview ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{transitionResult.boundaryStatus} · Governing Statute: {transitionResult.governingAct}</span>
            </div>
            <p>{transitionResult.reason}</p>
          </div>
        </div>
      )}

      {/* PANEL 5: VERSION-CONTROLLED OFFICIAL FORM & SCHEMA MASTER */}
      {activeSubPanel === 'schemas' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BookOpen className="w-4 h-4" />
              <span>Version-Controlled Official Statutory Form &amp; Schema Master</span>
            </h3>
            <p className="text-slate-500 dark:text-slate-400">
              Maintains separate definitions for Act 1961 (24Q/26Q/27Q/27EQ) and Act 2025 / Rules 2026 (138/140/144/143/141/142) without fabricating unpublished Protean/TRACES binary formats.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                <tr>
                  <th className="py-2 px-3">Form &amp; Act</th>
                  <th className="py-2 px-3">Category &amp; Period</th>
                  <th className="py-2 px-3">Schema Version &amp; Official Source</th>
                  <th className="py-2 px-3">Cert Link</th>
                  <th className="py-2 px-3">Dept. Binary Spec</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {schemas.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-slate-900 dark:text-slate-100">Form {s.formCode}</div>
                      <div className="text-[11px] text-slate-500">{s.governingAct}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{s.category}</div>
                      <div className="text-[11px] text-slate-500">{s.applicableFromPeriod}{s.applicableToPeriod ? ` – ${s.applicableToPeriod}` : '+'}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{s.schemaVersion}</div>
                      <div className="text-[11px] text-slate-500">{s.officialSourceRef}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">{s.linkedCertificateForm}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className={s.officialDepartmentSpecAvailable ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                          {s.officialDepartmentSpecAvailable ? 'Published' : 'Awaiting Utility Spec'}
                        </span>
                        {canManageSchemas && (
                          <button
                            type="button"
                            onClick={() => handleToggleSpecFlag(s)}
                            className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10.5px] cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            Toggle
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FORM 141 MODAL */}
      {show141Modal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleAddForm141} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="font-bold text-slate-900 dark:text-slate-100">Add Form 141 Challan-cum-Statement Schedule</h4>
              <button type="button" onClick={() => setShow141Modal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Schedule</label>
              <select value={f141Sched} onChange={(e) => setF141Sched(e.target.value as any)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Schedule I (Immovable Property 194-IA/393)">Schedule I (Immovable Property 194-IA / 393)</option>
                <option value="Schedule II (Rent 194-IB/393)">Schedule II (Rent 194-IB / 393)</option>
                <option value="Schedule III (Contract/Prof 194M/393)">Schedule III (Contract / Prof 194M / 393)</option>
                <option value="Schedule IV (VDA 194S/393)">Schedule IV (VDA 194S / 393)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Deductee PAN *</label>
                <input required maxLength={10} value={f141DeducteePan} onChange={(e) => setF141DeducteePan(e.target.value.toUpperCase())} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Deductee Name *</label>
                <input required value={f141DeducteeName} onChange={(e) => setF141DeducteeName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Payment Date</label>
                <input type="date" value={f141PayDate} onChange={(e) => setF141PayDate(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Gross Value (INR)</label>
                <input type="number" value={f141Gross} onChange={(e) => setF141Gross(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">TDS Amount (INR)</label>
                <input type="number" value={f141Tds} onChange={(e) => setF141Tds(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Property / Asset Ref</label>
                <input value={f141Ref} onChange={(e) => setF141Ref(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Challan CIN (Optional)</label>
                <input value={f141Cin} onChange={(e) => setF141Cin(e.target.value.toUpperCase())} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setShow141Modal(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer">Save Form 141</button>
            </div>
          </form>
        </div>
      )}

      {/* FORM 142 VDA MODAL */}
      {show142Modal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleAddForm142} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="font-bold text-slate-900 dark:text-slate-100">Add Form 142 VDA Exchange Transaction</h4>
              <button type="button" onClick={() => setShow142Modal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Exchange Name *</label>
                <input required value={f142ExName} onChange={(e) => setF142ExName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Exchange TAN</label>
                <input value={f142ExTan} onChange={(e) => setF142ExTan(e.target.value.toUpperCase())} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Seller PAN *</label>
                <input required maxLength={10} value={f142SellerPan} onChange={(e) => setF142SellerPan(e.target.value.toUpperCase())} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Seller Name *</label>
                <input required value={f142SellerName} onChange={(e) => setF142SellerName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Quarter</label>
                <select value={f142Quarter} onChange={(e) => setF142Quarter(e.target.value as QuarterKey)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {QK.map((q) => <option key={q}>{q}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Transfer Date</label>
                <input type="date" value={f142Date} onChange={(e) => setF142Date(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">VDA Asset</label>
                <input value={f142Asset} onChange={(e) => setF142Asset(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Consideration (INR)</label>
                <input type="number" value={f142Gross} onChange={(e) => setF142Gross(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">TDS u/s 194S/393 (INR)</label>
                <input type="number" value={f142Tds} onChange={(e) => setF142Tds(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setShow142Modal(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer">Save Form 142</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
