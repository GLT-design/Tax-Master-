import React from 'react';
import { AppState, Deductor, FilingRecord } from '../types';
import { Letterhead } from './Letterhead';
import { SignatureBlock } from './SignatureBlock';
import {
  fmtD,
  todayISO,
  ayOf,
  QK,
  qInfo,
  formIdx,
  dLabel,
} from '../utils/tds';
import { Printer, KeyRound, AlertCircle, FileText } from 'lucide-react';

interface ClientSummaryTabProps {
  state: AppState;
  onSelectClient: (code: string) => void;
  showPasswords: boolean;
  onTogglePasswords: (show: boolean) => void;
  onPrint: () => void;
}

export const ClientSummaryTab: React.FC<ClientSummaryTabProps> = ({
  state,
  onSelectClient,
  showPasswords,
  onTogglePasswords,
  onPrint,
}) => {
  const { firm, signer, deductors, records, ui } = state;
  const currentDeductor = deductors.find((d) => d.code === ui.client);
  const fy0 = parseInt(ui.fy, 10) || 2026;

  if (!currentDeductor) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-4 max-w-lg mx-auto my-8 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-[#0f2145] dark:text-[#f5d061] flex items-center justify-center mx-auto">
          <FileText className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">
            Select a Deductor
          </h3>
          <p className="text-xs text-slate-500">
            Choose a deductor entity below or from the top bar to generate and print their individual compliance dossier.
          </p>
        </div>

        {deductors.length > 0 ? (
          <div className="pt-2">
            <select
              value=""
              onChange={(e) => onSelectClient(e.target.value)}
              className="w-full bg-amber-50/70 border border-slate-300 rounded-md p-2 text-xs font-semibold text-slate-800 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
            >
              <option value="">— Click here to select deductor —</option>
              {deductors.map((d) => (
                <option key={d.code} value={d.code}>
                  {dLabel(d)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="text-xs text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-200 font-medium">
            No deductors added yet. Please add deductors under "Deductor Information" first.
          </p>
        )}
      </div>
    );
  }

  // Filings for this client and FY
  const clientFilings = records
    .filter((r) => r.fy === ui.fy && r.code === currentDeductor.code)
    .sort(
      (a, b) =>
        QK.indexOf(a.q) - QK.indexOf(b.q) ||
        formIdx(a.form) - formIdx(b.form)
    );

  const filedCount = clientFilings.filter((r) => r.status === 'Filed').length;
  const remarksList = clientFilings
    .filter((r) => r.remarks)
    .map((r) => `${r.q} (${r.form}): ${r.remarks}`);

  const clientDocs = (state.documents || []).filter(
    (doc) => doc.fy === ui.fy && doc.code === currentDeductor.code
  );
  const clientRecon = (state.reconItems || []).filter(
    (rec) => rec.fy === ui.fy && rec.code === currentDeductor.code
  );
  const clientNotices = (state.notices || []).filter(
    (n) => n.fy === ui.fy && n.code === currentDeductor.code
  );

  const renderPassword = (pw: string) => {
    if (!pw) return '—';
    return showPasswords ? (
      <span className="font-mono text-slate-900 select-all font-semibold">
        {pw}
      </span>
    ) : (
      <span className="tracking-widest text-slate-400">••••••••</span>
    );
  };

  const getStatusBadgeClass = (status: string) => {
    return `badge-${status.replace(/\s/g, '')}`;
  };

  return (
    <div className="space-y-4">
      {/* Control bar */}
      <div className="no-print bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700 select-none">
            <input
              type="checkbox"
              checked={showPasswords}
              onChange={(e) => onTogglePasswords(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-[#0f2145] dark:text-[#f5d061] border-slate-300 focus:ring-[#0f2145]"
            />
            <KeyRound className="w-3.5 h-3.5 text-slate-500" />
            <span>Show portal passwords on summary</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-500 text-[11px] hidden sm:inline">
            A4 Portrait Layout with Firm Header &amp; Signatures
          </span>
          <button
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print This Summary
          </button>
        </div>
      </div>

      {/* The Printable Dossier Sheet */}
      <div
        id="client-summary-sheet"
        className="bg-white border border-slate-200 rounded-xl max-w-4xl mx-auto p-6 sm:p-10 shadow-lg text-slate-900 text-xs space-y-5"
      >
        {/* Letterhead */}
        <Letterhead firm={firm} />

        {/* Title & Metadata */}
        <div className="text-center space-y-1">
          <h2 className="text-base sm:text-lg font-black tracking-widest text-[#0f2145] dark:text-[#f5d061] uppercase">
            TDS COMPLIANCE – DEDUCTOR SUMMARY
          </h2>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 dark:bg-slate-900/60 text-[11.5px]">
          <div>
            <span className="text-slate-500">Financial Year:</span>{' '}
            <strong className="text-slate-900">{ui.fy}</strong>
          </div>
          <div>
            <span className="text-slate-500">Assessment Year:</span>{' '}
            <strong className="text-slate-900">{ayOf(ui.fy)}</strong>
          </div>
          <div>
            <span className="text-slate-500">Tax Year:</span>{' '}
            <strong className="text-slate-900">{ui.ty}</strong>
          </div>
          <div>
            <span className="text-slate-500">Printed On:</span>{' '}
            <span className="font-mono text-slate-800">
              {fmtD(todayISO())}
            </span>
          </div>
        </div>

        {/* 1. Deductor Details */}
        <div className="space-y-1.5">
          <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wider rounded-t">
            DEDUCTOR DETAILS
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-l border-slate-300 text-[11.5px]">
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Code No
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-bold text-slate-900">
              {currentDeductor.code}
            </div>
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Short Name
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-semibold text-slate-900">
              {currentDeductor.short || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Deductor Name
            </div>
            <div className="p-2 border-r border-b border-slate-300 col-span-3 font-bold text-slate-950 text-sm">
              {currentDeductor.name || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              TAN
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-mono font-bold text-slate-900">
              {currentDeductor.tan || '—'}
            </div>
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              PAN
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-mono font-semibold text-slate-900">
              {currentDeductor.pan || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Email
            </div>
            <div className="p-2 border-r border-b border-slate-300 col-span-3 text-slate-800">
              {currentDeductor.email || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Address
            </div>
            <div className="p-2 border-r border-b border-slate-300 col-span-3 text-slate-800 whitespace-pre-line">
              {currentDeductor.address || '—'}
            </div>

            {(currentDeductor.entityType ||
              currentDeductor.gstin ||
              currentDeductor.cin ||
              currentDeductor.msmeTag) && (
              <>
                <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
                  Entity / GSTIN
                </div>
                <div className="p-2 border-r border-b border-slate-300 font-mono text-slate-900">
                  {[currentDeductor.entityType, currentDeductor.gstin]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </div>
                <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
                  CIN / UDYAM
                </div>
                <div className="p-2 border-r border-b border-slate-300 font-mono text-slate-900">
                  {[currentDeductor.cin, currentDeductor.msmeTag]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </div>
              </>
            )}
          </div>
        </div>

        {/* 2. Accountant */}
        <div className="space-y-1.5">
          <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wider rounded-t">
            ACCOUNTANT CONTACT
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-l border-slate-300 text-[11.5px]">
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Accountant Name
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-semibold text-slate-900">
              {currentDeductor.accName || '—'}
            </div>
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Phone
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-medium text-slate-900">
              {currentDeductor.accPhone || '—'}
            </div>
          </div>
        </div>

        {/* 3. Responsible Person */}
        <div className="space-y-1.5">
          <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wider rounded-t">
            RESPONSIBLE PERSON
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-l border-slate-300 text-[11.5px]">
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Name
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-semibold text-slate-900">
              {currentDeductor.rpName || '—'}
            </div>
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Designation
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-semibold text-slate-900">
              {currentDeductor.rpDesig || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Phone
            </div>
            <div className="p-2 border-r border-b border-slate-300 text-slate-800">
              {currentDeductor.rpPhone || '—'}
            </div>
            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              PAN
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-mono text-slate-900">
              {currentDeductor.rpPan || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Email Id
            </div>
            <div className="p-2 border-r border-b border-slate-300 col-span-3 text-slate-800">
              {currentDeductor.rpEmail || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Address
            </div>
            <div className="p-2 border-r border-b border-slate-300 col-span-3 text-slate-800 whitespace-pre-line">
              {currentDeductor.rpAddress || '—'}
            </div>
          </div>
        </div>

        {/* 4. Login Credentials */}
        <div className="space-y-1.5">
          <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wider rounded-t">
            LOGIN CREDENTIALS
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-l border-slate-300 text-[11.5px]">
            <div className="p-2 border-r border-b border-slate-300 col-span-2 text-center font-bold bg-slate-100 dark:bg-slate-800 text-[#0f2145] dark:text-[#f5d061]">
              Income Tax e-Filing Portal
            </div>
            <div className="p-2 border-r border-b border-slate-300 col-span-2 text-center font-bold bg-amber-100/70 text-amber-900">
              TRACES Portal
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              User ID
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-mono text-slate-900">
              {currentDeductor.eUser || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              User ID
            </div>
            <div className="p-2 border-r border-b border-slate-300 font-mono text-slate-900">
              {currentDeductor.tUser || '—'}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Password
            </div>
            <div className="p-2 border-r border-b border-slate-300">
              {renderPassword(currentDeductor.ePwd)}
            </div>

            <div className="p-2 border-r border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
              Password
            </div>
            <div className="p-2 border-r border-b border-slate-300">
              {renderPassword(currentDeductor.tPwd)}
            </div>
          </div>
        </div>

        {/* 5. Quarterly Filing Information */}
        <div className="space-y-1.5">
          <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wider rounded-t flex items-center justify-between">
            <span>QUARTERLY FILING INFORMATION – FY {ui.fy}</span>
            <span className="text-[10px] font-normal opacity-90">
              Returns Filed: {filedCount} of {clientFilings.length}
            </span>
          </div>

          <div className="border-t border-l border-slate-300 overflow-x-auto">
            <table className="w-full text-left text-[11.5px] border-collapse">
              <thead className="bg-slate-100 text-[#0f2145] dark:text-[#f5d061] dark:bg-slate-800 dark:text-[#f5d061] text-[11px] font-bold">
                <tr>
                  <th className="p-2 border-r border-b border-slate-300">Quarter</th>
                  <th className="p-2 border-r border-b border-slate-300">Form</th>
                  <th className="p-2 border-r border-b border-slate-300 text-center">Due Date</th>
                  <th className="p-2 border-r border-b border-slate-300 text-center">Status</th>
                  <th className="p-2 border-r border-b border-slate-300 text-center">Prepared On</th>
                  <th className="p-2 border-r border-b border-slate-300 text-center">Filed On</th>
                  <th className="p-2 border-r border-b border-slate-300">Acknowledgement No.</th>
                </tr>
              </thead>
              <tbody>
                {QK.map((q) => {
                  const qFilings = clientFilings.filter((r) => r.q === q);
                  const qTitle = qInfo(q, fy0).name;

                  if (qFilings.length === 0) {
                    return (
                      <tr key={q} className="hover:bg-slate-50">
                        <td className="p-2 border-r border-b border-slate-300 font-bold text-slate-700 bg-slate-50">
                          {qTitle}
                        </td>
                        <td
                          colSpan={6}
                          className="p-2 border-r border-b border-slate-300 text-slate-400 italic text-center"
                        >
                          No return recorded
                        </td>
                      </tr>
                    );
                  }

                  return qFilings.map((r, idx) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      {idx === 0 && (
                        <td
                          rowSpan={qFilings.length}
                          className="p-2 border-r border-b border-slate-300 font-bold text-slate-800 bg-slate-50 align-top"
                        >
                          {qTitle}
                        </td>
                      )}
                      <td className="p-2 border-r border-b border-slate-300 font-semibold">
                        {r.form}
                      </td>
                      <td className="p-2 border-r border-b border-slate-300 text-center font-mono text-slate-600">
                        {fmtD(r.due)}
                      </td>
                      <td className="p-2 border-r border-b border-slate-300 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${getStatusBadgeClass(
                            r.status
                          )}`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="p-2 border-r border-b border-slate-300 text-center font-mono text-slate-600">
                        {fmtD(r.prep) || '—'}
                      </td>
                      <td className="p-2 border-r border-b border-slate-300 text-center font-mono font-medium text-slate-900">
                        {fmtD(r.filed) || '—'}
                      </td>
                      <td className="p-2 border-r border-b border-slate-300 font-mono font-medium text-slate-900">
                        {r.ack || '—'}
                      </td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 6. Additional Data Documents Summary (Docs, 26AS Recon & Notices) */}
        {(clientDocs.length > 0 || clientRecon.length > 0 || clientNotices.length > 0) && (
          <div className="space-y-1.5">
            <div className="bg-[#0f2145] text-white px-3 py-1 font-bold text-[11px] uppercase tracking-wider rounded-t flex items-center justify-between">
              <span>SUPPORTING DOCUMENTS, 26AS RECONCILIATION &amp; NOTICES – FY {ui.fy}</span>
              <span className="text-[10px] font-normal opacity-90">
                Docs: {clientDocs.length} · 26AS Entries: {clientRecon.length} · Notices: {clientNotices.length}
              </span>
            </div>

            {clientNotices.length > 0 && (
              <div className="border border-slate-300 overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[#0f2145] dark:text-[#f5d061] font-bold">
                    <tr>
                      <th className="p-1.5 border-r border-b border-slate-300">Notice / Default</th>
                      <th className="p-1.5 border-r border-b border-slate-300">Period</th>
                      <th className="p-1.5 border-r border-b border-slate-300">DIN / Ref</th>
                      <th className="p-1.5 border-r border-b border-slate-300 text-right">Demand (₹)</th>
                      <th className="p-1.5 border-b border-slate-300 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientNotices.map((n) => (
                      <tr key={n.id} className="border-b border-slate-200">
                        <td className="p-1.5 border-r border-slate-300 font-semibold">{n.noticeType}</td>
                        <td className="p-1.5 border-r border-slate-300">{n.q} · {n.form}</td>
                        <td className="p-1.5 border-r border-slate-300 font-mono">{n.dinOrRef || '—'}</td>
                        <td className="p-1.5 border-r border-slate-300 text-right font-mono font-bold">
                          ₹ {Math.max(0, n.demandAmount - n.paidAmount).toLocaleString('en-IN')}
                        </td>
                        <td className="p-1.5 text-center font-semibold">{n.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {clientRecon.length > 0 && (
              <div className="p-2.5 bg-amber-50/40 border border-slate-300 text-[11px] flex flex-wrap justify-between gap-2">
                <span>
                  <strong>Books vs 26AS Reconciliation:</strong> {clientRecon.length} party ledger(s) ·{' '}
                  {clientRecon.filter((r) => r.status !== 'Matched').length} variance item(s)
                </span>
                <span className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">
                  Net Variance: ₹{' '}
                  {clientRecon
                    .reduce((s, r) => s + (r.booksTds - r.tracesTds), 0)
                    .toLocaleString('en-IN')}
                </span>
              </div>
            )}

            {clientDocs.length > 0 && (
              <div className="p-2.5 bg-slate-50 border border-slate-300 text-[11px]">
                <strong>Document Vault Register:</strong>{' '}
                {clientDocs.map((d) => `${d.category} (${d.q} · ${d.status})`).join(' | ')}
              </div>
            )}
          </div>
        )}

        {/* Remarks if any */}
        {remarksList.length > 0 && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <span className="font-bold text-xs text-slate-800 uppercase tracking-wide block">
              Compliance Notes &amp; Remarks:
            </span>
            <div className="space-y-1 text-xs text-slate-700">
              {remarksList.map((rem, i) => (
                <div key={i}>• {rem}</div>
              ))}
            </div>
          </div>
        )}

        {/* Formal Signature Block */}
        <SignatureBlock firm={firm} signer={signer} />

        {/* Confidentiality Footer */}
        <div className="text-[10.5px] text-slate-400 italic text-center pt-2 border-t border-slate-200">
          Confidential · Contains sensitive portal credentials. Handle and store securely.
        </div>
      </div>
    </div>
  );
};
