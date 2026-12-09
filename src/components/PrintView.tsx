import React, { useState, useRef } from 'react';
import { AppState, NavTab, QuarterKey, Deductor, FilingRecord } from '../types';
import { Letterhead } from './Letterhead';
import { SignatureBlock } from './SignatureBlock';
import {
  fmtD,
  todayISO,
  ayOf,
  QK,
  qInfo,
  tdsDue,
  formOf,
  formIdx,
  timelinessBadge,
  keyDet,
  FORMS,
  FYS,
  isOpen,
  isOverdue,
  dLabel,
  diff,
} from '../utils/tds';
import {
  TDS_REPORT_DEFINITIONS,
  TdsReconFilters,
  TdsReportType,
  buildTdsReportPayload,
  exportTdsReportPdf,
} from '../utils/tdsReconciliation';
import {
  Printer,
  RotateCcw,
  FileText,
  Building2,
  Users,
  FolderKanban,
  FileCheck2,
  BarChart3,
  SlidersHorizontal,
  Download,
  Check,
} from 'lucide-react';
import { generateStructuredPdfReport } from '../utils/pdfExport';
import { useUiFeedback } from './UiFeedback';

interface PrintViewProps {
  state: AppState;
  initialTab?: NavTab | 'tds_report';
  initialTdsReport?: TdsReportType;
  initialTdsFilters?: TdsReconFilters;
  onReturnToMain: () => void;
}

export const PrintView: React.FC<PrintViewProps> = ({
  state,
  initialTab = 'filing',
  initialTdsReport = 'fy_summary',
  initialTdsFilters,
  onReturnToMain,
}) => {
  const { notify } = useUiFeedback();
  const [reportType, setReportType] = useState<NavTab | 'tds_report'>(initialTab);
  const [tdsReportType, setTdsReportType] = useState<TdsReportType>(initialTdsReport);
  const [tdsFormFilter, setTdsFormFilter] = useState<string>(initialTdsFilters?.form || 'ALL');
  const [tdsFyFilter, setTdsFyFilter] = useState<string>(initialTdsFilters?.fy || state.ui.fy);
  const [printQuarter, setPrintQuarter] = useState<QuarterKey | 'all'>(
    initialTdsFilters?.quarter && initialTdsFilters.quarter !== 'ALL'
      ? initialTdsFilters.quarter
      : 'all'
  );
  const [showCredentials, setShowCredentials] = useState(state.ui.showPw);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [lastPdfFile, setLastPdfFile] = useState<string>('');
  const reportRef = useRef<HTMLDivElement>(null);

  const { firm, signer, deductors, records, ui } = state;
  const fy0 = parseInt(ui.fy, 10) || 2026;
  const currentClient = deductors.find((d) => d.code === ui.client);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      if (reportType === 'tds_report') {
        const payload = buildTdsReportPayload(tdsReportType, state, {
          fy: tdsFyFilter,
          quarter: printQuarter === 'all' ? 'ALL' : printQuarter,
          form: tdsFormFilter,
          clientCode: ui.client || '',
        });
        const savedName = exportTdsReportPdf(payload, firm, signer);
        setLastPdfFile(savedName);
        notify(`Exported ${savedName}`, 'success');
      } else {
        const savedName = generateStructuredPdfReport({
          state,
          reportType,
          quarterFilter: printQuarter,
          showCredentials,
        });
        setLastPdfFile(savedName);
        notify(`Exported ${savedName}`, 'success');
      }
    } catch (error) {
      console.error('PDF export failed:', error);
      notify('PDF generation encountered an error. Opening print dialog as fallback.', 'warning');
      window.print();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const currentRecords = records.filter(
    (r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)
  );

  return (
    <div className="min-h-screen bg-slate-200/80 py-4 sm:py-8 px-2 sm:px-6 print:bg-white print:p-0 print:min-h-0">
      {/* Top Floating Control Bar - Hidden when printing */}
      <div className="no-print max-w-4xl mx-auto mb-6 bg-white rounded-xl border border-slate-300 shadow-md p-3.5 flex flex-wrap items-center justify-between gap-3 sticky top-4 z-40">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={onReturnToMain}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>← Return to Main Screen</span>
          </button>

          <div className="h-5 w-px bg-slate-300 hidden sm:block"></div>

          {/* Report Tab Selector */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-500 hidden sm:inline">
              Report View:
            </span>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as NavTab | 'tds_report')}
              className="bg-amber-50/80 border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-none cursor-pointer"
            >
              <option value="home">Home / Executive Summary</option>
              <option value="notifications">Upcoming Deadlines (7-Day Notice)</option>
              <option value="firm">Firm &amp; Signatory Profile</option>
              <option value="deductors">Deductor Directory &amp; Credentials</option>
              <option value="filing">Quarterly Filing Register</option>
              <option value="tds_report">TDS Statutory Report (10 Reports · Recon / FVU)</option>
              <option value="documents">Docs, 26AS Recon &amp; Notices</option>
              <option value="summary">Client Compliance Dossier</option>
              <option value="overview">Annual Compliance Matrix</option>
              <option value="gst">GST Suite (Returns &amp; 2B Recon)</option>
              <option value="incometax">Income Tax, ITR &amp; Computations</option>
              <option value="audit">Tax Audit (3CD, 43B(h) &amp; UDIN)</option>
              <option value="practice">ROC Filings, DSC &amp; Fee Billing</option>
              <option value="connect">Client Connect &amp; Dispatch Log</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {reportType === 'tds_report' && (
            <>
              <select
                value={tdsReportType}
                onChange={(e) => setTdsReportType(e.target.value as TdsReportType)}
                className="bg-rose-50 border border-rose-300 rounded-lg px-2 py-1.5 text-xs font-bold text-[#0f2145] dark:text-[#f5d061] cursor-pointer max-w-[230px]"
              >
                {TDS_REPORT_DEFINITIONS.map((def) => (
                  <option key={def.id} value={def.id}>
                    {def.title}
                  </option>
                ))}
              </select>
              <select
                value={tdsFyFilter}
                onChange={(e) => setTdsFyFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {FYS.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </select>
              <select
                value={tdsFormFilter}
                onChange={(e) => setTdsFormFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <option value="ALL">All Forms</option>
                <option value="24Q">Form 24Q</option>
                <option value="26Q">Form 26Q</option>
                <option value="27Q">Form 27Q</option>
                <option value="27EQ">Form 27EQ</option>
              </select>
            </>
          )}

          {(reportType === 'filing' || reportType === 'tds_report') && (
            <select
              value={printQuarter}
              onChange={(e) => setPrintQuarter(e.target.value as QuarterKey | 'all')}
              className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">Full Year (Q1 to Q4)</option>
              <option value="Q1">Q1 (Apr–Jun)</option>
              <option value="Q2">Q2 (Jul–Sep)</option>
              <option value="Q3">Q3 (Oct–Dec)</option>
              <option value="Q4">Q4 (Jan–Mar)</option>
            </select>
          )}

          {(reportType === 'deductors' || reportType === 'summary') && (
            <label className="flex items-center gap-1 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showCredentials}
                onChange={(e) => setShowCredentials(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-[#0f2145] dark:text-[#f5d061]"
              />
              <span>Unmask Passwords</span>
            </label>
          )}

          {/* Dedicated Download as PDF Button */}
          <button
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title="Export professionally formatted PDF directly to your device"
          >
            {isGeneratingPdf ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                <span>Generating PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-[#d4af37]" />
                <span>Download as PDF</span>
              </>
            )}
          </button>

          {/* Browser System Print Button */}
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs border border-slate-300 shadow-2xs transition cursor-pointer"
            title="Open system print dialog"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Print Dialog</span>
          </button>

          {lastPdfFile && (
            <span className="text-[10.5px] font-mono text-emerald-700">
              Saved: {lastPdfFile}
            </span>
          )}
        </div>
      </div>

      {/* The Printable Page Container with Ref */}
      <div
        ref={reportRef}
        id="printable-report-area"
        className="max-w-4xl mx-auto bg-white rounded-xl border border-slate-300 shadow-xl p-6 sm:p-10 text-slate-900 text-xs space-y-6 print:border-0 print:shadow-none print:max-w-none print:p-0 print:rounded-none"
      >
        {/* 1. Official Firm Letterhead */}
        <Letterhead firm={firm} />

        {/* 2. Formal Header Banner */}
        <div className="text-center space-y-1">
          <h2 className="text-base sm:text-lg font-black tracking-widest text-[#0f2145] dark:text-[#f5d061] uppercase">
            {reportType === 'home' && 'TDS & TCS EXECUTIVE COMPLIANCE REPORT'}
            {reportType === 'notifications' && 'UPCOMING 7-DAY STATUTORY DEADLINES & URGENCY NOTICE'}
            {reportType === 'firm' && 'PRACTICE PROFILE & AUTHORIZED SIGNATORY RECORD'}
            {reportType === 'deductors' && 'DEDUCTOR REGISTER & PORTAL CREDENTIALS'}
            {reportType === 'filing' && 'QUARTERLY FILING INFORMATION REPORT – TDS / TCS'}
            {reportType === 'documents' && 'COMPLIANCE DOCUMENTS, 26AS RECONCILIATION & NOTICES REGISTER'}
            {reportType === 'summary' && 'TDS COMPLIANCE – DEDUCTOR DOSSIER'}
            {reportType === 'overview' && 'ANNUAL COMPLIANCE CROSS-TABULATION MATRIX'}
            {reportType === 'gst' && 'GST COMPLIANCE REGISTER & GSTR-2B ITC RECONCILIATION'}
            {reportType === 'incometax' && 'INCOME TAX RETURN STATUS & TAX COMPUTATION REPORT'}
            {reportType === 'audit' && 'TAX AUDIT (FORM 3CD), MSME 43B(h) & UDIN REGISTER'}
            {reportType === 'practice' && 'ROC / MCA COMPLIANCE, DSC TOKENS & PRACTICE BILLING'}
            {reportType === 'connect' && 'CLIENT COMPLIANCE BRIEFINGS & COMMUNICATION LOG'}
            {reportType === 'tds_report' &&
              (TDS_REPORT_DEFINITIONS.find((d) => d.id === tdsReportType)?.title ||
                'TDS STATUTORY RECONCILIATION REPORT')}
          </h2>
          <div className="text-[11px] text-slate-500 italic">
            Prepared under the Income-tax Act, 1961 read with Rules 31A &amp; 31AA
          </div>
        </div>

        {/* 3. Metadata Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 dark:bg-slate-900/60 text-[11px]">
          <div>
            <span className="text-slate-500">Financial Year:</span>{' '}
            <strong className="text-slate-900">
              {reportType === 'tds_report' ? tdsFyFilter : ui.fy}
            </strong>{' '}
            <span className="text-slate-600">
              (AY {ayOf(reportType === 'tds_report' ? tdsFyFilter : ui.fy)})
            </span>
          </div>
          <div>
            <span className="text-slate-500">Tax Year:</span>{' '}
            <strong className="text-slate-900">{ui.ty}</strong>
          </div>
          <div>
            <span className="text-slate-500">Scope:</span>{' '}
            <strong className="text-slate-900">
              {currentClient
                ? `${currentClient.code} - ${currentClient.name}`
                : 'All Deductors'}
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Printed On:</span>{' '}
            <span className="font-mono text-slate-800">
              {fmtD(todayISO())}
            </span>
          </div>
        </div>

        {/* 4. Dynamic Tab-Specific Content */}

        {/* TAB REPORT: TDS STATUTORY 10-REPORT ENGINE */}
        {reportType === 'tds_report' && (() => {
          const payload = buildTdsReportPayload(tdsReportType, state, {
            fy: tdsFyFilter,
            quarter: printQuarter === 'all' ? 'ALL' : printQuarter,
            form: tdsFormFilter,
            clientCode: ui.client || '',
          });
          return (
            <div className="space-y-4">
              {payload.summaryCards.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  {payload.summaryCards.slice(0, 4).map((card, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded border border-slate-200 bg-slate-50"
                    >
                      <span className="text-[10px] text-slate-500 block uppercase font-bold">
                        {card.label}
                      </span>
                      <span className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] font-mono tabular-nums">
                        {card.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1.5 font-bold text-[11px] uppercase tracking-wide flex flex-wrap justify-between gap-2">
                  <span>{payload.title}</span>
                  <span>
                    {payload.quarterLabel} · Form {payload.formLabel} · {payload.rows.length} Record(s)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[10.5px] border-collapse">
                    <thead className="bg-slate-100 border-b border-slate-300">
                      <tr>
                        {payload.headers.map((h, i) => (
                          <th
                            key={i}
                            className={`p-1.5 border-r last:border-r-0 border-slate-300 font-bold text-slate-700 ${
                              payload.rightAlignCols.includes(i) ? 'text-right' : 'text-left'
                            }`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {payload.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={`border-b border-slate-200 ${
                            rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'
                          }`}
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`p-1.5 border-r last:border-r-0 border-slate-200 ${
                                payload.rightAlignCols.includes(cIdx)
                                  ? 'text-right font-mono tabular-nums'
                                  : ''
                              }`}
                            >
                              {cell || '-'}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {payload.rows.length === 0 && (
                        <tr>
                          <td
                            colSpan={payload.headers.length}
                            className="p-4 text-center text-slate-400 italic"
                          >
                            No matching TDS records found for FY {payload.fyLabel}, {payload.quarterLabel}, Form {payload.formLabel}.
                          </td>
                        </tr>
                      )}
                      {payload.totalsRow && (
                        <tr className="bg-amber-50 border-t-2 border-amber-300 font-bold text-[#0f2145] dark:text-[#f5d061]">
                          {payload.totalsRow.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`p-1.5 border-r last:border-r-0 border-amber-200 ${
                                payload.rightAlignCols.includes(cIdx)
                                  ? 'text-right font-mono tabular-nums'
                                  : ''
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {payload.notes.length > 0 && (
                <div className="p-2.5 rounded border border-slate-200 bg-slate-50 text-[10.5px] text-slate-600 space-y-0.5">
                  <div className="font-bold text-slate-700 uppercase text-[10px]">
                    Statutory &amp; Reconciliation Notes
                  </div>
                  {payload.notes.map((n, idx) => (
                    <div key={idx}>• {n}</div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB REPORT: HOME / EXECUTIVE SUMMARY */}
        {reportType === 'home' && (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2.5 rounded border border-slate-200 bg-slate-50">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">Deductors</span>
                <span className="text-base font-bold text-slate-900">{deductors.length}</span>
              </div>
              <div className="p-2.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800">
                <span className="text-[10px] block uppercase font-bold">Filed</span>
                <span className="text-base font-bold">
                  {currentRecords.filter((r) => r.status === 'Filed').length}
                </span>
              </div>
              <div className="p-2.5 rounded border border-amber-200 bg-amber-50 text-amber-800">
                <span className="text-[10px] block uppercase font-bold">Pending</span>
                <span className="text-base font-bold">
                  {currentRecords.filter(isOpen).length}
                </span>
              </div>
              <div className="p-2.5 rounded border border-rose-200 bg-rose-50 text-rose-800">
                <span className="text-[10px] block uppercase font-bold">Overdue</span>
                <span className="text-base font-bold">
                  {currentRecords.filter(isOverdue).length}
                </span>
              </div>
            </div>

            <div className="border border-slate-300 rounded overflow-hidden">
              <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide">
                Statutory Due Dates (ICAI &amp; CBDT Guidelines)
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 border-b border-slate-300 text-[11px]">
                  <tr>
                    <th className="p-2 border-r border-slate-300">Quarter</th>
                    <th className="p-2 border-r border-slate-300 text-center">TDS Due Date (24Q, 26Q, 27Q)</th>
                    <th className="p-2 border-r border-slate-300 text-center">TCS Due Date (27EQ)</th>
                    <th className="p-2 text-center">Compliance Status</th>
                  </tr>
                </thead>
                <tbody>
                  {QK.map((q) => {
                    const qrs = currentRecords.filter((r) => r.q === q);
                    const filed = qrs.filter((r) => r.status === 'Filed').length;
                    return (
                      <tr key={q} className="border-b border-slate-200">
                        <td className="p-2 border-r border-slate-300 font-bold">
                          {qInfo(q, fy0).name} ({qInfo(q, fy0).span})
                        </td>
                        <td className="p-2 border-r border-slate-300 text-center font-mono font-medium">
                          {fmtD(tdsDue(q, fy0, '140 (26Q)'))}
                        </td>
                        <td className="p-2 border-r border-slate-300 text-center font-mono font-medium text-amber-900">
                          {fmtD(tdsDue(q, fy0, '143 (27EQ)'))}
                        </td>
                        <td className="p-2 text-center font-semibold">
                          {qrs.length > 0 ? `${filed} / ${qrs.length} Filed` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB REPORT: NOTIFICATIONS (7-DAY DEADLINES & URGENCY) */}
        {reportType === 'notifications' && (() => {
          const today = todayISO();
          const openRecs = currentRecords.filter((r) => isOpen(r) && !!r.due);
          const upcoming7Days = openRecs
            .filter((r) => r.due >= today && diff(r.due, today) <= 7)
            .sort((a, b) => a.due.localeCompare(b.due));
          const overdue = openRecs
            .filter((r) => r.due < today)
            .sort((a, b) => a.due.localeCompare(b.due));

          return (
            <div className="space-y-4">
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>Priority Upcoming Deadlines (Due within next 7 days)</span>
                  <span>{upcoming7Days.length} Filing(s)</span>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300 text-[11px]">
                    <tr>
                      <th className="p-2 border-r border-slate-300">Due Date</th>
                      <th className="p-2 border-r border-slate-300">Quarter</th>
                      <th className="p-2 border-r border-slate-300">Form</th>
                      <th className="p-2 border-r border-slate-300">Deductor &amp; TAN</th>
                      <th className="p-2 border-r border-slate-300">Status</th>
                      <th className="p-2 border-r border-slate-300">Responsible Person</th>
                      <th className="p-2">Notes &amp; Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {upcoming7Days.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-4 text-center text-slate-500 italic">
                          No filings due within the next 7 days.
                        </td>
                      </tr>
                    ) : (
                      upcoming7Days.map((r) => {
                        const d = deductors.find((x) => x.code === r.code) || ({} as any);
                        const days = diff(r.due, today);
                        return (
                          <tr key={r.id} className="border-b border-slate-200">
                            <td className="p-2 border-r border-slate-300 font-mono font-bold text-amber-900">
                              {fmtD(r.due)}
                              <div className="text-[10px] text-amber-700 font-sans">
                                {days === 0 ? 'Due Today' : days === 1 ? 'Due Tomorrow' : `In ${days} days`}
                              </div>
                            </td>
                            <td className="p-2 border-r border-slate-300 font-bold">{r.q}</td>
                            <td className="p-2 border-r border-slate-300 font-semibold">{r.form}</td>
                            <td className="p-2 border-r border-slate-300">
                              <span className="font-bold">{d.name || r.code}</span>
                              <div className="font-mono text-[10px] text-slate-500">{d.tan || '—'}</div>
                            </td>
                            <td className="p-2 border-r border-slate-300 font-semibold">{r.status}</td>
                            <td className="p-2 border-r border-slate-300 text-[11px]">
                              {d.rpName || '—'}{d.rpPhone ? ` (${d.rpPhone})` : ''}
                            </td>
                            <td className="p-2 text-[11px] text-slate-600">
                              {r.notes || r.remarks || '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {overdue.length > 0 && (
                <div className="border border-rose-300 rounded overflow-hidden">
                  <div className="bg-rose-700 text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                    <span>Overdue Pending Filings</span>
                    <span>{overdue.length} Overdue</span>
                  </div>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-rose-50 border-b border-rose-300 text-[11px]">
                      <tr>
                        <th className="p-2 border-r border-slate-300">Due Date</th>
                        <th className="p-2 border-r border-slate-300">Quarter</th>
                        <th className="p-2 border-r border-slate-300">Form</th>
                        <th className="p-2 border-r border-slate-300">Deductor &amp; TAN</th>
                        <th className="p-2 border-r border-slate-300">Days Overdue</th>
                        <th className="p-2 border-r border-slate-300">Status</th>
                        <th className="p-2">Notes &amp; Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overdue.map((r) => {
                        const d = deductors.find((x) => x.code === r.code) || ({} as any);
                        const days = diff(today, r.due);
                        return (
                          <tr key={r.id} className="border-b border-slate-200">
                            <td className="p-2 border-r border-slate-300 font-mono font-bold text-rose-900">{fmtD(r.due)}</td>
                            <td className="p-2 border-r border-slate-300 font-bold">{r.q}</td>
                            <td className="p-2 border-r border-slate-300 font-semibold">{r.form}</td>
                            <td className="p-2 border-r border-slate-300">
                              <span className="font-bold">{d.name || r.code}</span>
                              <div className="font-mono text-[10px] text-slate-500">{d.tan || '—'}</div>
                            </td>
                            <td className="p-2 border-r border-slate-300 font-bold text-rose-700">{days} days overdue</td>
                            <td className="p-2 border-r border-slate-300 font-semibold">{r.status}</td>
                            <td className="p-2 text-[11px] text-slate-600">{r.notes || r.remarks || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB REPORT: FIRM & SIGNATORY */}
        {reportType === 'firm' && (
          <div className="space-y-4">
            <div className="border border-slate-300 rounded overflow-hidden">
              <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide">
                Firm Particulars
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="w-36 p-2 bg-slate-100 font-bold border-r border-slate-300">Firm Name</td>
                    <td className="p-2 font-bold text-slate-900">{firm.name || '—'}</td>
                    <td className="w-36 p-2 bg-slate-100 font-bold border-r border-slate-300">FRN</td>
                    <td className="p-2 font-mono">{firm.frn || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">Sub-heading</td>
                    <td className="p-2">{firm.tagline || '—'}</td>
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">Website</td>
                    <td className="p-2">{firm.web || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">Phone</td>
                    <td className="p-2">{firm.phone || '—'}</td>
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">Email</td>
                    <td className="p-2">{firm.email || '—'}</td>
                  </tr>
                  <tr>
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">Address</td>
                    <td colSpan={3} className="p-2 whitespace-pre-line">{firm.address || '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="border border-slate-300 rounded overflow-hidden">
              <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide">
                Authorized Signatory &amp; DSC Specification
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="w-36 p-2 bg-slate-100 font-bold border-r border-slate-300">Signing Authority</td>
                    <td className="p-2 font-bold text-slate-900">{signer.name || '—'}</td>
                    <td className="w-36 p-2 bg-slate-100 font-bold border-r border-slate-300">Designation</td>
                    <td className="p-2">{signer.designation || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">{signer.regLabel || 'Membership No.'}</td>
                    <td className="p-2 font-mono font-medium">{signer.regNo || '—'}</td>
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">Place</td>
                    <td className="p-2">{signer.place || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">DSC Holder</td>
                    <td className="p-2">{signer.dsc.holder || signer.name || '—'}</td>
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">DSC Class &amp; Token</td>
                    <td className="p-2">{[signer.dsc.cls, signer.dsc.provider].filter(Boolean).join(' · ') || '—'}</td>
                  </tr>
                  <tr>
                    <td className="p-2 bg-slate-100 font-bold border-r border-slate-300">Validity Period</td>
                    <td colSpan={3} className="p-2 font-medium">
                      {fmtD(signer.dsc.from) || '—'} to {fmtD(signer.dsc.to) || '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB REPORT: DEDUCTOR DIRECTORY */}
        {reportType === 'deductors' && (
          <div className="space-y-4">
            <div className="border border-slate-300 rounded overflow-hidden">
              <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide">
                Deductor Entities Register ({deductors.length} Records)
              </div>
              <table className="w-full text-left text-[11px] border-collapse">
                <thead className="bg-slate-100 border-b border-slate-300">
                  <tr>
                    <th className="p-2 border-r border-slate-300">Code · Short</th>
                    <th className="p-2 border-r border-slate-300">Deductor Legal Name</th>
                    <th className="p-2 border-r border-slate-300 text-center">TAN</th>
                    <th className="p-2 border-r border-slate-300 text-center">PAN</th>
                    <th className="p-2 border-r border-slate-300">Accountant</th>
                    <th className="p-2 border-r border-slate-300">Responsible Person</th>
                    <th className="p-2">Logins (e-Filing / TRACES)</th>
                  </tr>
                </thead>
                <tbody>
                  {deductors.map((d) => (
                    <tr key={d.code} className="border-b border-slate-200">
                      <td className="p-2 border-r border-slate-300 font-bold">
                        {d.code} {d.short && <span className="font-normal">· {d.short}</span>}
                      </td>
                      <td className="p-2 border-r border-slate-300">
                        <div className="font-medium text-slate-900">{d.name}</div>
                        {d.email && <div className="text-[10px] text-slate-500">{d.email}</div>}
                      </td>
                      <td className="p-2 border-r border-slate-300 text-center font-mono font-medium">
                        {d.tan || '—'}
                      </td>
                      <td className="p-2 border-r border-slate-300 text-center font-mono">
                        {d.pan || '—'}
                      </td>
                      <td className="p-2 border-r border-slate-300">
                        <div>{d.accName || '—'}</div>
                        {d.accPhone && <div className="text-[10px] text-slate-500">{d.accPhone}</div>}
                      </td>
                      <td className="p-2 border-r border-slate-300">
                        <div>{d.rpName || '—'}</div>
                        {d.rpDesig && <div className="text-[10px] font-semibold text-slate-600">{d.rpDesig}</div>}
                      </td>
                      <td className="p-2 font-mono text-[10.5px]">
                        <div>IT: {d.eUser || '—'} / {showCredentials ? (d.ePwd || '—') : '••••••••'}</div>
                        <div>TR: {d.tUser || '—'} / {showCredentials ? (d.tPwd || '—') : '••••••••'}</div>
                      </td>
                    </tr>
                  ))}
                  {deductors.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400 italic">
                        No deductors recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB REPORT: QUARTERLY FILING REGISTER */}
        {reportType === 'filing' && (
          <div className="space-y-4">
            {(printQuarter === 'all' ? QK : [printQuarter]).map((q) => {
              const qRecs = records
                .filter(
                  (r) =>
                    r.fy === ui.fy &&
                    r.q === q &&
                    (!ui.client || r.code === ui.client)
                )
                .sort(
                  (a, b) =>
                    formIdx(a.form) - formIdx(b.form) ||
                    a.code.localeCompare(b.code)
                );

              if (qRecs.length === 0 && printQuarter === 'all') return null;

              return (
                <div key={q} className="border border-slate-300 rounded overflow-hidden">
                  <div className="bg-[#0f2145] text-white px-3 py-1.5 font-bold text-xs flex justify-between">
                    <span>{qInfo(q, fy0).name} (Tax Period: {qInfo(q, fy0).span})</span>
                    <span className="text-[11px] font-normal opacity-90">
                      TDS Due: {fmtD(tdsDue(q, fy0, '140 (26Q)'))} | TCS Due: {fmtD(tdsDue(q, fy0, '143 (27EQ)'))}
                    </span>
                  </div>

                  <table className="w-full text-left text-[10.5px] border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-300">
                        <th className="p-1.5 border-r border-slate-300">Code · Deductor</th>
                        <th className="p-1.5 border-r border-slate-300 text-center">TAN</th>
                        <th className="p-1.5 border-r border-slate-300">Form</th>
                        <th className="p-1.5 border-r border-slate-300 text-center">Statutory Due</th>
                        <th className="p-1.5 border-r border-slate-300 text-center">Status</th>
                        <th className="p-1.5 border-r border-slate-300 text-center">Prepared On</th>
                        <th className="p-1.5 border-r border-slate-300 text-center">Filed On</th>
                        <th className="p-1.5 border-r border-slate-300">Ack No.</th>
                        <th className="p-1.5 border-r border-slate-300 text-center">Timeliness</th>
                        <th className="p-1.5">Remarks / Internal Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {qRecs.map((r) => {
                        const d = deductors.find((x) => x.code === r.code) || ({} as Deductor);
                        const tBadge = timelinessBadge(r);

                        return (
                          <tr key={r.id} className="border-b border-slate-200">
                            <td className="p-1.5 border-r border-slate-300">
                              <strong>{r.code}</strong> {d.name && `· ${d.name}`}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 text-center font-mono">
                              {d.tan || '—'}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 font-semibold">
                              {r.form}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 text-center font-mono">
                              {fmtD(r.due)}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 text-center font-semibold">
                              {r.status}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 text-center font-mono">
                              {fmtD(r.prep) || '—'}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 text-center font-mono font-medium">
                              {fmtD(r.filed) || '—'}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 font-mono font-medium">
                              {r.ack || '—'}
                            </td>
                            <td className="p-1.5 border-r border-slate-300 text-center">
                              {tBadge.text || '—'}
                            </td>
                            <td className="p-1.5 text-slate-600">
                              {r.remarks && <div>{r.remarks}</div>}
                              {r.notes && <div className="text-[10px] text-slate-500 italic">[Note: {r.notes}]</div>}
                              {!r.remarks && !r.notes && '—'}
                            </td>
                          </tr>
                        );
                      })}

                      {qRecs.length === 0 && (
                        <tr>
                          <td colSpan={10} className="p-3 text-center text-slate-400 italic">
                            No returns recorded for this quarter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB REPORT: DOCS, 26AS RECON & NOTICES */}
        {reportType === 'documents' && (() => {
          const docs = (state.documents || []).filter(
            (d) => d.fy === ui.fy && (!ui.client || d.code === ui.client)
          );
          const recon = (state.reconItems || []).filter(
            (r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)
          );
          const notices = (state.notices || []).filter(
            (n) => n.fy === ui.fy && (!ui.client || n.code === ui.client)
          );
          const totBooks = recon.reduce((s, r) => s + (r.booksTds || 0), 0);
          const tot26as = recon.reduce((s, r) => s + (r.tracesTds || 0), 0);

          return (
            <div className="space-y-4">
              {/* 1. Compliance Documents Vault */}
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>1. Compliance Document Vault &amp; Working Papers</span>
                  <span>{docs.length} Document(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Code</th>
                      <th className="p-1.5 border-r border-slate-300">Period / Form</th>
                      <th className="p-1.5 border-r border-slate-300">Category</th>
                      <th className="p-1.5 border-r border-slate-300">Title / File</th>
                      <th className="p-1.5 border-r border-slate-300">Ref / BSR / UDIN</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((doc) => (
                      <tr key={doc.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{doc.code}</td>
                        <td className="p-1.5 border-r border-slate-300">{doc.q} · {doc.form}</td>
                        <td className="p-1.5 border-r border-slate-300 font-semibold">{doc.category}</td>
                        <td className="p-1.5 border-r border-slate-300">
                          {doc.title}
                          {doc.fileName ? ` (${doc.fileName})` : ''}
                        </td>
                        <td className="p-1.5 border-r border-slate-300 font-mono">{doc.refNo || '—'}</td>
                        <td className="p-1.5 text-center font-semibold">{doc.status}</td>
                      </tr>
                    ))}
                    {docs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-3 text-center text-slate-400 italic">
                          No compliance documents logged for FY {ui.fy}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* 2. TDS Books vs Form 26AS Reconciliation */}
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>2. TDS Books vs TRACES Form 26AS Reconciliation</span>
                  <span>Net Variance: ₹ {(totBooks - tot26as).toLocaleString('en-IN')}</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Deductor</th>
                      <th className="p-1.5 border-r border-slate-300">Party &amp; PAN</th>
                      <th className="p-1.5 border-r border-slate-300 text-center">Sec</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Books TDS</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">26AS TDS</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Variance</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recon.map((r) => (
                      <tr key={r.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{r.code} ({r.q})</td>
                        <td className="p-1.5 border-r border-slate-300">
                          {r.partyName} <span className="font-mono text-slate-500">({r.pan || 'NO PAN'})</span>
                        </td>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono">{r.section}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {r.booksTds.toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {r.tracesTds.toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono font-bold">
                          ₹ {(r.booksTds - r.tracesTds).toLocaleString('en-IN')}
                        </td>
                        <td className="p-1.5 text-center font-semibold">{r.status}</td>
                      </tr>
                    ))}
                    {recon.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-3 text-center text-slate-400 italic">
                          No 26AS reconciliation entries logged for FY {ui.fy}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* 3. Notices & Demand Register */}
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>3. TRACES / Income Tax Notices &amp; Demand Register</span>
                  <span>{notices.length} Record(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Code</th>
                      <th className="p-1.5 border-r border-slate-300">Notice Category</th>
                      <th className="p-1.5 border-r border-slate-300">DIN / Ref</th>
                      <th className="p-1.5 border-r border-slate-300 text-center">Reply Due</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Balance Demand</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notices.map((n) => (
                      <tr key={n.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{n.code} ({n.q})</td>
                        <td className="p-1.5 border-r border-slate-300 font-semibold">{n.noticeType}</td>
                        <td className="p-1.5 border-r border-slate-300 font-mono">{n.dinOrRef || '—'}</td>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono">{fmtD(n.dueDate) || '—'}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono font-bold">
                          ₹ {Math.max(0, n.demandAmount - n.paidAmount).toLocaleString('en-IN')}
                        </td>
                        <td className="p-1.5 text-center font-semibold">{n.status}</td>
                      </tr>
                    ))}
                    {notices.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-3 text-center text-slate-400 italic">
                          No notices or demand intimations logged for FY {ui.fy}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB REPORT: CLIENT SUMMARY DOSSIER */}
        {reportType === 'summary' && currentClient && (
          <div className="space-y-4">
            {/* Deductor Details */}
            <div className="border border-slate-300 text-[11px]">
              <div className="bg-[#0f2145] text-white px-2 py-1 font-bold overflow-x-auto">DEDUCTOR DETAILS</div>
              <table className="w-full border-collapse">
                <tbody>
                  <tr className="border-b border-slate-300">
                    <td className="w-24 p-1.5 bg-slate-100 font-bold border-r border-slate-300">Code No</td>
                    <td className="p-1.5 border-r border-slate-300 font-bold">{currentClient.code}</td>
                    <td className="w-24 p-1.5 bg-slate-100 font-bold border-r border-slate-300">Short Name</td>
                    <td className="p-1.5">{currentClient.short || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-300">
                    <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">Deductor Name</td>
                    <td colSpan={3} className="p-1.5 font-bold">{currentClient.name || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-300">
                    <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">TAN</td>
                    <td className="p-1.5 border-r border-slate-300 font-mono font-bold">{currentClient.tan || '—'}</td>
                    <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">PAN</td>
                    <td className="p-1.5 font-mono">{currentClient.pan || '—'}</td>
                  </tr>
                  {(currentClient.entityType || currentClient.gstin || currentClient.cin || currentClient.msmeTag) && (
                    <tr className="border-b border-slate-300">
                      <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">Entity / GSTIN</td>
                      <td className="p-1.5 border-r border-slate-300 font-mono">
                        {[currentClient.entityType, currentClient.gstin].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">CIN / UDYAM</td>
                      <td className="p-1.5 font-mono">
                        {[currentClient.cin, currentClient.msmeTag].filter(Boolean).join(' · ') || '—'}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">Address</td>
                    <td colSpan={3} className="p-1.5 whitespace-pre-line">{currentClient.address || '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Quarterly Filings */}
            <div className="border border-slate-300 text-[11px]">
              <div className="bg-[#0f2145] text-white px-2 py-1 font-bold">
                QUARTERLY FILING PARTICULARS (FY {ui.fy})
              </div>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-left">
                    <th className="p-1.5 border-r border-slate-300">Quarter</th>
                    <th className="p-1.5 border-r border-slate-300">Form</th>
                    <th className="p-1.5 border-r border-slate-300 text-center">Due Date</th>
                    <th className="p-1.5 border-r border-slate-300 text-center">Status</th>
                    <th className="p-1.5 border-r border-slate-300 text-center">Filed On</th>
                    <th className="p-1.5">Ack Receipt No.</th>
                  </tr>
                </thead>
                <tbody>
                  {records
                    .filter((r) => r.fy === ui.fy && r.code === currentClient.code)
                    .map((r) => (
                      <tr key={r.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{r.q}</td>
                        <td className="p-1.5 border-r border-slate-300 font-semibold">{r.form}</td>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono">{fmtD(r.due)}</td>
                        <td className="p-1.5 border-r border-slate-300 text-center">{r.status}</td>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono">{fmtD(r.filed) || '—'}</td>
                        <td className="p-1.5 font-mono font-medium">{r.ack || '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB REPORT: ANNUAL OVERVIEW MATRIX */}
        {reportType === 'overview' && (
          <div className="space-y-4">
            <div className="border border-slate-300 rounded overflow-hidden">
              <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide">
                Form-wise Compliance Summary Matrix
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 border-b border-slate-300">
                  <tr>
                    <th className="p-2 border-r border-slate-300">Form</th>
                    {QK.map((q) => (
                      <th key={q} className="p-2 border-r border-slate-300 text-center">
                        {q} (Due: {fmtD(tdsDue(q, fy0, '140 (26Q)'))})
                      </th>
                    ))}
                    <th className="p-2 text-center bg-rose-50">Total Filed</th>
                  </tr>
                </thead>
                <tbody>
                  {FORMS.map((fm) => {
                    const formRecs = currentRecords.filter((r) => r.form === fm.f);
                    return (
                      <tr key={fm.f} className="border-b border-slate-200">
                        <td className="p-2 border-r border-slate-300 font-bold">
                          {fm.f} <span className="font-normal text-slate-500">({fm.d})</span>
                        </td>
                        {QK.map((q) => {
                          const qrs = formRecs.filter((r) => r.q === q);
                          const f = qrs.filter((r) => r.status === 'Filed').length;
                          return (
                            <td key={q} className="p-2 border-r border-slate-300 text-center font-semibold">
                              {qrs.length > 0 ? `${f} / ${qrs.length}` : '—'}
                            </td>
                          );
                        })}
                        <td className="p-2 text-center font-bold text-emerald-800 bg-slate-50 dark:bg-slate-900/60">
                          {formRecs.filter((r) => r.status === 'Filed').length} / {formRecs.length}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB REPORT: GST SUITE */}
        {reportType === 'gst' && (() => {
          const gstList = (state.gstReturns || []).filter(
            (g) => g.fy === ui.fy && (!ui.client || g.code === ui.client)
          );
          const reconList = (state.gstRecon || []).filter(
            (r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)
          );
          return (
            <div className="space-y-4">
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>1. GST Return Filing Register (GSTR-1 / 3B / 9)</span>
                  <span>{gstList.length} Record(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client</th>
                      <th className="p-1.5 border-r border-slate-300">Return · Period</th>
                      <th className="p-1.5 border-r border-slate-300 text-center">Due Date</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Output Tax</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">ITC Claimed</th>
                      <th className="p-1.5 border-r border-slate-300">ARN / Ref</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gstList.map((g) => (
                      <tr key={g.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{g.code}</td>
                        <td className="p-1.5 border-r border-slate-300">{g.returnType} · {g.period}</td>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono">{fmtD(g.dueDate) || '—'}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(g.outputTax || 0).toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(g.itcClaimed || 0).toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 font-mono">{g.arn || '—'}</td>
                        <td className="p-1.5 text-center font-semibold">{g.status}</td>
                      </tr>
                    ))}
                    {gstList.length === 0 && (
                      <tr><td colSpan={7} className="p-3 text-center text-slate-400 italic">No GST returns logged for FY {ui.fy}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>2. GSTR-2B vs Books ITC Reconciliation</span>
                  <span>{reconList.length} Entry/Entries</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client</th>
                      <th className="p-1.5 border-r border-slate-300">Supplier &amp; GSTIN</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Books ITC</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">2B ITC</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Diff</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reconList.map((r) => (
                      <tr key={r.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{r.code} ({r.period})</td>
                        <td className="p-1.5 border-r border-slate-300">{r.supplierName} <span className="font-mono text-slate-500">({r.supplierGstin})</span></td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {r.booksItc.toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {r.gstr2bItc.toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono font-bold">₹ {(r.booksItc - r.gstr2bItc).toLocaleString('en-IN')}</td>
                        <td className="p-1.5 text-center font-semibold">{r.status}</td>
                      </tr>
                    ))}
                    {reconList.length === 0 && (
                      <tr><td colSpan={6} className="p-3 text-center text-slate-400 italic">No GSTR-2B reconciliation items logged.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB REPORT: INCOME TAX & ITR */}
        {reportType === 'incometax' && (() => {
          const itrs = (state.itrFilings || []).filter(
            (i) => i.fy === ui.fy && (!ui.client || i.code === ui.client)
          );
          const comps = (state.taxComputations || []).filter(
            (c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)
          );
          return (
            <div className="space-y-4">
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>1. Income Tax Return (ITR) Filing Status Register</span>
                  <span>{itrs.length} Record(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client</th>
                      <th className="p-1.5 border-r border-slate-300">Form · Regime</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Returned Income</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Tax Payable</th>
                      <th className="p-1.5 border-r border-slate-300">Ack No. &amp; Date</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itrs.map((i) => (
                      <tr key={i.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{i.code}</td>
                        <td className="p-1.5 border-r border-slate-300">{i.itrForm} · {i.regime}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(i.totalIncome || 0).toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(i.taxPayable || 0).toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 font-mono">{i.ackNo || '—'} {i.filedDate ? `(${fmtD(i.filedDate)})` : ''}</td>
                        <td className="p-1.5 text-center font-semibold">{i.status}</td>
                      </tr>
                    ))}
                    {itrs.length === 0 && (
                      <tr><td colSpan={6} className="p-3 text-center text-slate-400 italic">No ITR filings logged for FY {ui.fy}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>2. Saved Tax Computation Working Sheets (Old vs New Regime)</span>
                  <span>{comps.length} Sheet(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client · Category</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Gross Income</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Ch. VI-A Ded.</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Old Regime Tax</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">New Regime Tax</th>
                      <th className="p-1.5 text-center">Recommended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comps.map((c) => {
                      const gross = (c.salaryIncome || 0) + (c.housePropertyIncome || 0) + (c.businessIncome || 0) + (c.capitalGains || 0) + (c.otherSources || 0);
                      const ded = (c.deductions80C || 0) + (c.deductions80D || 0) + (c.deductionsOther || 0);
                      return (
                        <tr key={c.id} className="border-b border-slate-200">
                          <td className="p-1.5 border-r border-slate-300 font-bold">{c.code} · {c.category}</td>
                          <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {gross.toLocaleString('en-IN')}</td>
                          <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {ded.toLocaleString('en-IN')}</td>
                          <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(c.oldRegimeTax || 0).toLocaleString('en-IN')}</td>
                          <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(c.newRegimeTax || 0).toLocaleString('en-IN')}</td>
                          <td className="p-1.5 text-center font-bold">{c.recommendedRegime} Regime</td>
                        </tr>
                      );
                    })}
                    {comps.length === 0 && (
                      <tr><td colSpan={6} className="p-3 text-center text-slate-400 italic">No saved tax computations for FY {ui.fy}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB REPORT: TAX AUDIT */}
        {reportType === 'audit' && (() => {
          const clauses = (state.auditClauses || []).filter(
            (c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)
          );
          const msmes = (state.msmeEntries || []).filter(
            (m) => m.fy === ui.fy && (!ui.client || m.code === ui.client)
          );
          const udins = (state.udinRegister || []).filter(
            (u) => u.fy === ui.fy && (!ui.client || u.code === ui.client)
          );
          return (
            <div className="space-y-4">
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>1. Form 3CD Tax Audit Clause Verification Checklist</span>
                  <span>{clauses.length} Clause(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client · Clause</th>
                      <th className="p-1.5 border-r border-slate-300">Particulars</th>
                      <th className="p-1.5 border-r border-slate-300">Auditor Note / WP</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clauses.map((c) => (
                      <tr key={c.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{c.code} · {c.clauseNo}</td>
                        <td className="p-1.5 border-r border-slate-300">{c.title}</td>
                        <td className="p-1.5 border-r border-slate-300">{c.auditorNote || c.wpRef || '—'}</td>
                        <td className="p-1.5 text-center font-semibold">{c.status}</td>
                      </tr>
                    ))}
                    {clauses.length === 0 && (
                      <tr><td colSpan={4} className="p-3 text-center text-slate-400 italic">No Form 3CD checklist items recorded.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>2. MSME Sec 43B(h) Creditor Ageing &amp; Disallowance Tracker</span>
                  <span>{msmes.length} Entry/Entries</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client · Vendor</th>
                      <th className="p-1.5 border-r border-slate-300">Udyam · Cat</th>
                      <th className="p-1.5 border-r border-slate-300 text-center">Inv / Due / Paid</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Amount</th>
                      <th className="p-1.5 text-center">43B(h) Impact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {msmes.map((m) => {
                      const delayed = m.dueDate && (m.paymentDate ? m.paymentDate > m.dueDate : todayISO() > m.dueDate);
                      return (
                        <tr key={m.id} className="border-b border-slate-200">
                          <td className="p-1.5 border-r border-slate-300 font-bold">{m.code} · {m.vendorName}</td>
                          <td className="p-1.5 border-r border-slate-300 font-mono">{m.udyamNo || '—'} ({m.enterpriseType})</td>
                          <td className="p-1.5 border-r border-slate-300 text-center font-mono">{fmtD(m.invoiceDate)} / {fmtD(m.dueDate)} / {fmtD(m.paymentDate) || 'Unpaid'}</td>
                          <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(m.amount || 0).toLocaleString('en-IN')}</td>
                          <td className="p-1.5 text-center font-bold">{delayed ? '43B(h) Delay' : 'Within Limit'}</td>
                        </tr>
                      );
                    })}
                    {msmes.length === 0 && (
                      <tr><td colSpan={5} className="p-3 text-center text-slate-400 italic">No MSME 43B(h) entries recorded.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>3. ICAI UDIN Register</span>
                  <span>{udins.length} UDIN(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client</th>
                      <th className="p-1.5 border-r border-slate-300">UDIN Number</th>
                      <th className="p-1.5 border-r border-slate-300">Document / Certificate</th>
                      <th className="p-1.5 border-r border-slate-300">Signing Partner</th>
                      <th className="p-1.5 text-center">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {udins.map((u) => (
                      <tr key={u.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{u.code}</td>
                        <td className="p-1.5 border-r border-slate-300 font-mono font-bold">{u.udinNumber}</td>
                        <td className="p-1.5 border-r border-slate-300">{u.docCategory}</td>
                        <td className="p-1.5 border-r border-slate-300">{u.partnerName}</td>
                        <td className="p-1.5 text-center font-mono">{fmtD(u.genDate)}</td>
                      </tr>
                    ))}
                    {udins.length === 0 && (
                      <tr><td colSpan={5} className="p-3 text-center text-slate-400 italic">No UDIN entries recorded.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB REPORT: PRACTICE OPS (ROC, DSC & BILLING) */}
        {reportType === 'practice' && (() => {
          const rocs = (state.rocFilings || []).filter(
            (r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)
          );
          const dscs = (state.dscTokens || []).filter(
            (d) => !ui.client || d.code === ui.client
          );
          const invs = (state.feeInvoices || []).filter(
            (v) => v.fy === ui.fy && (!ui.client || v.code === ui.client)
          );
          return (
            <div className="space-y-4">
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>1. ROC / MCA Annual &amp; Event Filings</span>
                  <span>{rocs.length} Filing(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client · CIN/LLPIN</th>
                      <th className="p-1.5 border-r border-slate-300">Form</th>
                      <th className="p-1.5 border-r border-slate-300 text-center">Due Date</th>
                      <th className="p-1.5 border-r border-slate-300">SRN / Date</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rocs.map((r) => (
                      <tr key={r.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{r.code} <span className="font-mono font-normal text-slate-500">{r.cinOrLlpin}</span></td>
                        <td className="p-1.5 border-r border-slate-300 font-semibold">{r.form}</td>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono">{fmtD(r.dueDate) || '—'}</td>
                        <td className="p-1.5 border-r border-slate-300 font-mono">{r.srn || '—'} {r.filedDate ? `(${fmtD(r.filedDate)})` : ''}</td>
                        <td className="p-1.5 text-center font-semibold">{r.status}</td>
                      </tr>
                    ))}
                    {rocs.length === 0 && (
                      <tr><td colSpan={5} className="p-3 text-center text-slate-400 italic">No ROC filings logged for FY {ui.fy}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>2. Digital Signature Certificate (DSC) Token Register</span>
                  <span>{dscs.length} Token(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Client</th>
                      <th className="p-1.5 border-r border-slate-300">Holder · PAN</th>
                      <th className="p-1.5 border-r border-slate-300">Provider · Class</th>
                      <th className="p-1.5 border-r border-slate-300 text-center">Expiry</th>
                      <th className="p-1.5">Custody</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dscs.map((d) => (
                      <tr key={d.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-bold">{d.code}</td>
                        <td className="p-1.5 border-r border-slate-300">{d.holderName} ({d.pan})</td>
                        <td className="p-1.5 border-r border-slate-300">{d.provider} · {d.cls}</td>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono font-bold">{fmtD(d.expiryDate)}</td>
                        <td className="p-1.5">{d.tokenLocation}</td>
                      </tr>
                    ))}
                    {dscs.length === 0 && (
                      <tr><td colSpan={5} className="p-3 text-center text-slate-400 italic">No DSC tokens recorded.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>3. Professional Fee Invoices &amp; Receivables</span>
                  <span>{invs.length} Invoice(s)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Invoice #</th>
                      <th className="p-1.5 border-r border-slate-300">Client · Service</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Billed Total</th>
                      <th className="p-1.5 border-r border-slate-300 text-right">Received</th>
                      <th className="p-1.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invs.map((v) => (
                      <tr key={v.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-mono font-bold">{v.invoiceNo} ({fmtD(v.invoiceDate)})</td>
                        <td className="p-1.5 border-r border-slate-300">{v.code} · {v.serviceDescription}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {((v.baseFee || 0) + (v.gstAmount || 0)).toLocaleString('en-IN')}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono">₹ {(v.receivedAmount || 0).toLocaleString('en-IN')}</td>
                        <td className="p-1.5 text-center font-semibold">{v.status}</td>
                      </tr>
                    ))}
                    {invs.length === 0 && (
                      <tr><td colSpan={5} className="p-3 text-center text-slate-400 italic">No fee invoices logged for FY {ui.fy}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB REPORT: CLIENT CONNECT */}
        {reportType === 'connect' && (() => {
          const comms = (state.clientComms || []).filter(
            (c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)
          );
          return (
            <div className="space-y-4">
              <div className="border border-slate-300 rounded overflow-hidden">
                <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wide flex justify-between">
                  <span>Client Compliance Communication &amp; Advisory Dispatch Log</span>
                  <span>{comms.length} Dispatch(es)</span>
                </div>
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="p-1.5 border-r border-slate-300">Date · Channel</th>
                      <th className="p-1.5 border-r border-slate-300">Client</th>
                      <th className="p-1.5 border-r border-slate-300">Subject</th>
                      <th className="p-1.5">Summary Dispatched</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comms.map((c) => (
                      <tr key={c.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-mono">{fmtD(c.date)} · {c.channel}</td>
                        <td className="p-1.5 border-r border-slate-300 font-bold">{c.code}</td>
                        <td className="p-1.5 border-r border-slate-300 font-semibold">{c.subject}</td>
                        <td className="p-1.5 whitespace-pre-line">{c.summary}</td>
                      </tr>
                    ))}
                    {comms.length === 0 && (
                      <tr><td colSpan={4} className="p-3 text-center text-slate-400 italic">No client communications logged for FY {ui.fy}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* 5. Formal Signature & Digital Signature Blocks */}
        <SignatureBlock firm={firm} signer={signer} />

        {/* 6. Document Verification Footer */}
        <div className="text-[10px] text-slate-400 italic text-center pt-2 border-t border-slate-200">
          Generated via TDS Compliance Manager · Confidential document for professional compliance tracking.
        </div>
      </div>
    </div>
  );
};
