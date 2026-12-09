import React, { useState } from 'react';
import { AppState, NavTab } from '../types';
import {
  fmtD,
  todayISO,
  ayOf,
  qInfo,
  tdsDue,
  diff,
  QK,
  isOpen,
  isOverdue,
} from '../utils/tds';
import {
  Users,
  FolderKanban,
  FileCheck2,
  BarChart3,
  Upload,
  Clock,
  AlertTriangle,
  Building2,
  Award,
  Printer,
  Bell,
  Edit2,
  Check,
  FolderArchive,
  ReceiptText,
  Calculator,
  ClipboardCheck,
  BriefcaseBusiness,
  Share2,
} from 'lucide-react';
import { SuiteKpiCard } from './ExecutiveDashboardKit';
import { getAuraCardProps } from '../utils/aura3d';
import { CA_LOGO_PRIMARY_PATH, SUITE_THEMES, TDS_STATUTORY_FORM_TITLES } from '../config/suiteThemes';

interface HomeTabProps {
  state: AppState;
  onNavigate: (tab: NavTab) => void;
  onImportClick: () => void;
  onPrintTab: () => void;
  onOpenStorageInfo: () => void;
  onUpdateCompanyName?: (name: string) => void;
}

export const HomeTab: React.FC<HomeTabProps> = ({
  state,
  onNavigate,
  onImportClick,
  onPrintTab,
  onOpenStorageInfo,
  onUpdateCompanyName,
}) => {
  const { firm, signer, deductors, records, ui } = state;
  const fy0 = parseInt(ui.fy, 10);
  const currentRecords = records.filter((r) => r.fy === ui.fy);
  const filedCount = currentRecords.filter((r) => r.status === 'Filed').length;
  const pendingCount = currentRecords.filter(isOpen).length;
  const overdueCount = currentRecords.filter(isOverdue).length;

  const today = todayISO();
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(firm.name);

  // Filings due within 7 days
  const upcoming7DaysCount = currentRecords.filter(
    (r) => isOpen(r) && r.due && r.due >= today && diff(r.due, today) <= 7
  ).length;

  // DSC validity status
  const dscTo = signer.dsc.to;
  let dscStatusColor = 'text-slate-600';
  let dscStatusText = '';
  if (dscTo) {
    if (dscTo < today) {
      dscStatusColor = 'text-rose-600 font-bold';
      dscStatusText = `DSC Expired on ${fmtD(dscTo)}`;
    } else {
      const dDays = diff(dscTo, today);
      if (dDays <= 30) {
        dscStatusColor = 'text-amber-600 font-bold';
        dscStatusText = `DSC Expires in ${dDays} days (${fmtD(dscTo)})`;
      } else {
        dscStatusColor = 'text-emerald-700 font-medium';
        dscStatusText = `DSC Valid till ${fmtD(dscTo)}`;
      }
    }
  }

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    if (onUpdateCompanyName) {
      onUpdateCompanyName(tempName.trim());
    }
    setIsEditingName(false);
  };

  const tdsTheme = SUITE_THEMES.tds;
  const formStats = (['24Q', '26Q', '27Q', '27EQ'] as const).map((f) => {
    const formRecs = currentRecords.filter((r) => r.form === f);
    const fFiled = formRecs.filter((r) => r.status === 'Filed').length;
    const fOverdue = formRecs.filter(isOverdue).length;
    return {
      form: f,
      title: TDS_STATUTORY_FORM_TITLES[f],
      total: formRecs.length,
      filed: fFiled,
      pending: formRecs.filter(isOpen).length,
      overdue: fOverdue,
    };
  });

  return (
    <div className="space-y-6 aura-stage">
      {/* Practice Overview Header — TDS Crimson Plum (#963D59) Identity + Preserved CA Emblem */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md rounded-xl bg-white/95 dark:bg-slate-900/95 text-[#18243A] dark:text-slate-100 p-6 border border-[#DCE3EC] dark:border-slate-800 border-t-[3px] relative overflow-hidden shadow-xs"
        style={{ borderTopColor: tdsTheme.primary }}
      >
        <div className="aura-card-content flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <img
              src={firm.logo || CA_LOGO_PRIMARY_PATH}
              alt="CA Practice Emblem"
              referrerPolicy="no-referrer"
              className="w-14 h-14 object-contain bg-white rounded-xl border border-[#DCE3EC] p-1 shrink-0"
            />
            <div className="min-w-0 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: tdsTheme.primary }}>
                TDS &amp; TCS Compliance Suite Overview
              </div>

              {/* Display Company Name */}
              {isEditingName ? (
                <form onSubmit={handleSaveName} className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={tempName}
                    onChange={(e) => setTempName(e.target.value)}
                    placeholder="Enter Company Name"
                    className="bg-white border border-slate-300 rounded px-3 py-1.5 text-xl font-extrabold text-[#18243A] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#963D59]"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="p-1.5 bg-[#963D59] text-white rounded font-bold hover:bg-[#7B3048] cursor-pointer"
                    title="Save Company Name"
                  >
                    <Check className="w-5 h-5" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight truncate text-[#102B60] dark:text-white m-0">
                    {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
                  </h1>
                  {onUpdateCompanyName && (
                    <button
                      onClick={() => {
                        setTempName(firm.name);
                        setIsEditingName(true);
                      }}
                      className="p-1 text-slate-400 hover:text-[#963D59] rounded hover:bg-slate-100 transition cursor-pointer"
                      title="Edit Company Name"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {/* Cloud Storage link */}
              <div className="pt-0.5 flex items-center gap-2 text-xs text-slate-500">
                <button
                  onClick={onOpenStorageInfo}
                  className="hover:underline font-medium text-[11px] cursor-pointer text-slate-600"
                >
                  Central Cloud Storage Active · Statutory Forms 138 (24Q), 140 (26Q), 144 (27Q) &amp; 143 (27EQ)
                </button>
              </div>
            </div>
          </div>

          {/* Quick Date & Tab Print */}
          <div className="bg-[#F4F7FC] border border-[#DCE3EC] rounded-xl p-4 text-right shrink-0 w-full sm:w-auto self-stretch sm:self-auto flex sm:flex-col justify-between sm:justify-center items-end space-y-2">
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                Today
              </div>
              <div className="text-sm font-bold text-[#18243A] font-mono tabular-nums">{fmtD(today)}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                Financial Year
              </div>
              <div className="text-sm font-bold font-mono tabular-nums" style={{ color: tdsTheme.primary }}>
                {ui.fy}{' '}
                <span className="text-xs font-normal text-slate-600">
                  (AY {ayOf(ui.fy)})
                </span>
              </div>
            </div>
            <button
              onClick={onPrintTab}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#963D59] hover:bg-[#7B3048] text-white font-bold text-xs transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Executive Summary</span>
            </button>
          </div>
        </div>
      </div>

      {/* Statutory Forms 138 (24Q), 140 (26Q), 144 (27Q), 143 (27EQ) Overview Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {formStats.map((fs) => (
          <button
            key={fs.form}
            type="button"
            onClick={() => onNavigate('filing')}
            className="text-left rounded-xl bg-white dark:bg-slate-900 border border-[#EED0D9] dark:border-slate-800 border-t-[3px] p-4 shadow-xs hover:shadow-md transition cursor-pointer"
            style={{ borderTopColor: tdsTheme.primary }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#963D59] dark:text-[#D58A9E]">
                {fs.title}
              </span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#F7E5EB] text-[#722B42]">
                {fs.total} Recs
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded bg-[#F4F7FC] py-1.5">
                <div className="text-slate-500">Filed</div>
                <div className="font-mono font-bold text-[#16835B]">{fs.filed}</div>
              </div>
              <div className="rounded bg-[#F4F7FC] py-1.5">
                <div className="text-slate-500">Pending</div>
                <div className="font-mono font-bold text-[#B17A27]">{fs.pending}</div>
              </div>
              <div className="rounded bg-[#F4F7FC] py-1.5">
                <div className="text-slate-500">Overdue</div>
                <div className="font-mono font-bold text-[#963D59]">{fs.overdue}</div>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <SuiteKpiCard
          label="Active Deductors"
          value={deductors.length}
          sublabel="1:1 Client synced"
          accentColor={tdsTheme.primary}
          icon={<Users className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label={`Returns (FY ${ui.fy})`}
          value={currentRecords.length}
          sublabel="Form 138/140/144/143"
          accentColor={tdsTheme.primary}
          icon={<FolderKanban className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Filed Statements"
          value={filedCount}
          sublabel={
            currentRecords.length > 0
              ? `${Math.round((filedCount / currentRecords.length) * 100)}% completed`
              : 'No records yet'
          }
          tone="emerald"
          icon={<FileCheck2 className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Pending Filings"
          value={pendingCount}
          sublabel="In preparation / open"
          tone="amber"
          icon={<Clock className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Overdue Returns"
          value={overdueCount}
          sublabel={overdueCount > 0 ? 'Sec 234E risk' : 'All on schedule'}
          tone={overdueCount > 0 ? 'rose' : 'default'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Due in 7 Days"
          value={upcoming7DaysCount}
          sublabel="View due alerts →"
          tone={upcoming7DaysCount > 0 ? 'amber' : 'default'}
          icon={<Bell className="w-4 h-4" />}
          onClick={() => onNavigate('notifications')}
        />
      </div>

      {/* Middle Grid: Statutory Due Dates + Signing Authority */}
      <div className="aura-stage grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Statutory Due Dates Table (ICAI compliant) */}
        <div
          {...getAuraCardProps(1.8, -2, 1.002)}
          className="aura-suite-card backdrop-blur-md lg:col-span-2 bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3"
        >
          <div className="aura-card-content flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              Statutory Due Dates · TDS / TCS Returns · FY {ui.fy} (ICAI Guidelines)
            </h3>
            <span className="text-[11px] text-slate-500">AY {ayOf(ui.fy)}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Quarter</th>
                  <th className="py-2.5 px-3 text-center">TDS Due Date (24Q, 26Q, 27Q)</th>
                  <th className="py-2.5 px-3 text-center">TCS Due Date (27EQ)</th>
                  <th className="py-2.5 px-3 text-center">Compliance Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {QK.map((q) => {
                  const tdsD = tdsDue(q, fy0, '140 (26Q)');
                  const tcsD = tdsDue(q, fy0, '143 (27EQ)');
                  const rs = currentRecords.filter((r) => r.q === q);
                  const op = rs.filter(isOpen).length;
                  const fCount = rs.filter((r) => r.status === 'Filed').length;
                  const dd = diff(tdsD, today);

                  return (
                    <tr key={q} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2 px-3 font-bold text-slate-900">
                        {qInfo(q, fy0).name}
                        <span className="block text-[10px] font-normal text-slate-500">
                          Period: {qInfo(q, fy0).span}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-medium text-slate-800">
                        {fmtD(tdsD)}
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-medium text-amber-900">
                        {fmtD(tcsD)}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {rs.length ? (
                          <span className="font-semibold text-slate-800">
                            {fCount} / {rs.length} filed
                            {op > 0 && dd < 0 && (
                              <span className="ml-1 text-rose-600 font-bold">
                                ({op} overdue)
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
            <strong>ICAI Compliance Standard:</strong> Under Rule 31A, quarterly TDS statements (Forms 24Q, 26Q, 27Q) are due on 31 July, 31 October, 31 January, and 31 May. Under Rule 31AA, quarterly TCS statements (Form 27EQ) are due on 15 July, 15 October, 15 January, and 15 May.
          </p>
        </div>

        {/* Signing Authority & DSC Card */}
        <div
          {...getAuraCardProps(2.2, -2.5, 1.003)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between space-y-4"
        >
          <div className="aura-card-content space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4" />
                Signing Authority
              </h3>
              <button
                onClick={() => onNavigate('firm')}
                className="text-xs text-[#0f2145] hover:underline font-semibold cursor-pointer"
              >
                Edit
              </button>
            </div>

            {signer.name ? (
              <div className="space-y-1.5 text-xs">
                <div className="text-base font-bold text-slate-900">
                  {signer.name}
                </div>
                <div className="text-slate-700 font-medium">
                  {signer.designation || 'Chartered Accountant'}
                </div>
                <div className="text-slate-600">
                  {signer.regLabel || 'Membership No'}:{' '}
                  <span className="font-mono font-medium">
                    {signer.regNo || '—'}
                  </span>
                </div>
                {signer.place && (
                  <div className="text-slate-500 text-[11px]">
                    Place: {signer.place}
                  </div>
                )}

                {signer.showDsc && (
                  <div className="mt-3 pt-3 border-t border-slate-100 text-[11.5px] space-y-1">
                    <div className="font-semibold text-slate-800">
                      Digital Signature Certificate:
                    </div>
                    {dscStatusText ? (
                      <div className={`flex items-center gap-1.5 ${dscStatusColor}`}>
                        {dscTo && dscTo < today && (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{dscStatusText}</span>
                      </div>
                    ) : (
                      <div className="text-slate-400">Validity dates not set</div>
                    )}
                    {signer.dsc.provider && (
                      <div className="text-slate-500 text-[11px]">
                        Provider: {signer.dsc.provider} ({signer.dsc.cls || 'Class 3'})
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-center text-slate-400 text-xs">
                Signing authority has not been configured yet.
              </div>
            )}
          </div>

          <button
            onClick={() => onNavigate('firm')}
            className="w-full py-2 px-3 text-xs font-semibold rounded-lg border border-slate-300 hover:border-[#0f2145] hover:bg-slate-50 dark:hover:bg-slate-800/60 text-[#0f2145] dark:text-[#f5d061] transition cursor-pointer"
          >
            Manage Firm, Signer &amp; DSC
          </button>
        </div>
      </div>

      {/* Quick Action Navigation Tiles */}
      <div className="aura-stage grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 pt-2">
        <button
          {...getAuraCardProps(4, -3, 1.01)}
          onClick={() => onNavigate('notifications')}
          className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-amber-50/85 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 hover:bg-amber-100/90 transition text-left group shadow-xs cursor-pointer"
        >
          <div className="aura-card-content">
            <div className="flex items-center gap-2 font-bold text-amber-950 dark:text-amber-200 text-sm group-hover:translate-x-0.5 transition">
              <Bell className="w-4 h-4 text-amber-600" />
              7-Day Deadlines
            </div>
            <p className="text-[11px] text-amber-900 dark:text-amber-300 mt-1">
              Prioritize upcoming filings
            </p>
          </div>
        </button>

        <button
          {...getAuraCardProps(4, -3, 1.01)}
          onClick={() => onNavigate('deductors')}
          className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
        >
          <div className="aura-card-content">
            <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
              <Users className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              Deductors
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Codes, TAN, PAN &amp; logins
            </p>
          </div>
        </button>

        <button
          {...getAuraCardProps(4, -3, 1.01)}
          onClick={() => onNavigate('filing')}
          className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
        >
          <div className="aura-card-content">
            <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
              <FolderKanban className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              Filing Info
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Forms 138, 140, 144 &amp; 143
            </p>
          </div>
        </button>

        <button
          {...getAuraCardProps(4, -3, 1.01)}
          onClick={() => onNavigate('summary')}
          className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
        >
          <div className="aura-card-content">
            <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
              <FileCheck2 className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              Client Summary
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              One-page printable dossier
            </p>
          </div>
        </button>

        <button
          {...getAuraCardProps(4, -3, 1.01)}
          onClick={() => onNavigate('overview')}
          className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
        >
          <div className="aura-card-content">
            <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
              <BarChart3 className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              Overview
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Status chart &amp; matrix
            </p>
          </div>
        </button>

        <button
          {...getAuraCardProps(4, -3, 1.01)}
          onClick={() => onNavigate('documents')}
          className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
        >
          <div className="aura-card-content">
            <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
              <FolderArchive className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              Docs &amp; 26AS
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Vault, 26AS recon &amp; notices
            </p>
          </div>
        </button>

        <button
          {...getAuraCardProps(4, -3, 1.01)}
          onClick={onImportClick}
          className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
        >
          <div className="aura-card-content">
            <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
              <Upload className="w-4 h-4 text-sky-600" />
              Import Excel
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Load registers / backup
            </p>
          </div>
        </button>
      </div>

      {/* Additional Practice Document Views */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
            Additional Practice Document Views
          </h3>
          <span className="text-[11px] text-slate-500">
            Integrated with active FY / TY &amp; Deductor filter
          </span>
        </div>

        <div className="aura-stage grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          <button
            {...getAuraCardProps(4, -3, 1.01)}
            onClick={() => onNavigate('gst')}
            className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
          >
            <div className="aura-card-content">
              <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
                <ReceiptText className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                GST Suite
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                GSTR-1/3B/9 &amp; 2B ITC Recon
              </p>
            </div>
          </button>

          <button
            {...getAuraCardProps(4, -3, 1.01)}
            onClick={() => onNavigate('incometax')}
            className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
          >
            <div className="aura-card-content">
              <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
                <Calculator className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                Income Tax &amp; ITR
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                ITR-1..7 &amp; Old vs New Engine
              </p>
            </div>
          </button>

          <button
            {...getAuraCardProps(4, -3, 1.01)}
            onClick={() => onNavigate('audit')}
            className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
          >
            <div className="aura-card-content">
              <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
                <ClipboardCheck className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                Tax Audit &amp; 43B(h)
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Form 3CD, MSME &amp; UDIN Register
              </p>
            </div>
          </button>

          <button
            {...getAuraCardProps(4, -3, 1.01)}
            onClick={() => onNavigate('practice')}
            className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
          >
            <div className="aura-card-content">
              <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
                <BriefcaseBusiness className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                ROC, DSC &amp; Billing
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                MCA forms, tokens &amp; fee bills
              </p>
            </div>
          </button>

          <button
            {...getAuraCardProps(4, -3, 1.01)}
            onClick={() => onNavigate('connect')}
            className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] transition text-left group shadow-xs cursor-pointer"
          >
            <div className="aura-card-content">
              <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-[#f5d061] text-sm group-hover:translate-x-0.5 transition">
                <Share2 className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                Client Connect
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Compliance share pack &amp; log
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
