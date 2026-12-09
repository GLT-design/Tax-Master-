import React from 'react';
import { AppState, Deductor, FilingRecord, QuarterKey } from '../types';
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
} from '../utils/tds';

interface PrintReportProps {
  state: AppState;
}

export const PrintReport: React.FC<PrintReportProps> = ({ state }) => {
  const { firm, signer, deductors, records, ui } = state;
  const fy0 = parseInt(ui.fy, 10) || 2026;
  const currentClient = deductors.find((d) => d.code === ui.client);

  // If in client summary tab, we let the client-summary-sheet print or render its full view
  if (ui.tab === 'summary' && currentClient) {
    const clientFilings = records
      .filter((r) => r.fy === ui.fy && r.code === currentClient.code)
      .sort(
        (a, b) =>
          QK.indexOf(a.q) - QK.indexOf(b.q) ||
          formIdx(a.form) - formIdx(b.form)
      );

    const filedCount = clientFilings.filter((r) => r.status === 'Filed').length;
    const remarksList = clientFilings
      .filter((r) => r.remarks)
      .map((r) => `${r.q} (${r.form}): ${r.remarks}`);

    return (
      <div className="print-only p-4 space-y-4 text-xs font-sans text-slate-900 bg-white">
        <Letterhead firm={firm} />

        <div className="text-center space-y-1">
          <h2 className="text-base font-bold tracking-widest text-[#0f2145] dark:text-[#f5d061] uppercase">
            TDS COMPLIANCE – DEDUCTOR SUMMARY
          </h2>
        </div>

        <div className="flex justify-between items-center border border-slate-300 p-2 text-[10.5px] bg-slate-50">
          <span><strong>Deductor:</strong> {currentClient.code} - {currentClient.name}</span>
          <span><strong>FY:</strong> {ui.fy} (AY {ayOf(ui.fy)})</span>
          <span><strong>Tax Year:</strong> {ui.ty}</span>
          <span><strong>Date:</strong> {fmtD(todayISO())}</span>
        </div>

        {/* Deductor Details Table */}
        <div className="border border-slate-300 text-[10.5px]">
          <div className="bg-[#0f2145] text-white px-2 py-1 font-bold">
            DEDUCTOR DETAILS
          </div>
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
              <tr className="border-b border-slate-300">
                <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">Email</td>
                <td colSpan={3} className="p-1.5">{currentClient.email || '—'}</td>
              </tr>
              <tr>
                <td className="p-1.5 bg-slate-100 font-bold border-r border-slate-300">Address</td>
                <td colSpan={3} className="p-1.5 whitespace-pre-line">{currentClient.address || '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Contacts: Accountant & Responsible Person */}
        <div className="grid grid-cols-2 gap-3 text-[10.5px]">
          <div className="border border-slate-300">
            <div className="bg-[#0f2145] text-white px-2 py-1 font-bold">ACCOUNTANT</div>
            <div className="p-1.5 space-y-0.5">
              <div><strong>Name:</strong> {currentClient.accName || '—'}</div>
              <div><strong>Phone:</strong> {currentClient.accPhone || '—'}</div>
            </div>
          </div>
          <div className="border border-slate-300">
            <div className="bg-[#0f2145] text-white px-2 py-1 font-bold">RESPONSIBLE PERSON</div>
            <div className="p-1.5 space-y-0.5">
              <div><strong>Name:</strong> {currentClient.rpName || '—'} ({currentClient.rpDesig || '—'})</div>
              <div><strong>Phone:</strong> {currentClient.rpPhone || '—'} | <strong>PAN:</strong> {currentClient.rpPan || '—'}</div>
            </div>
          </div>
        </div>

        {/* Credentials */}
        <div className="border border-slate-300 text-[10.5px]">
          <div className="bg-[#0f2145] text-white px-2 py-1 font-bold overflow-x-auto">LOGIN CREDENTIALS</div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300">
                <th className="p-1 border-r border-slate-300">Portal</th>
                <th className="p-1 border-r border-slate-300">User ID</th>
                <th className="p-1">Password</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-300">
                <td className="p-1 border-r border-slate-300 font-medium">Income Tax e-Filing</td>
                <td className="p-1 border-r border-slate-300 font-mono">{currentClient.eUser || '—'}</td>
                <td className="p-1 font-mono">{ui.showPw ? (currentClient.ePwd || '—') : '••••••••'}</td>
              </tr>
              <tr>
                <td className="p-1 border-r border-slate-300 font-medium">TRACES Portal</td>
                <td className="p-1 border-r border-slate-300 font-mono">{currentClient.tUser || '—'}</td>
                <td className="p-1 font-mono">{ui.showPw ? (currentClient.tPwd || '—') : '••••••••'}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Quarterly Filings */}
        <div className="border border-slate-300 text-[10.5px]">
          <div className="bg-[#0f2145] text-white px-2 py-1 font-bold flex justify-between">
            <span>QUARTERLY FILING INFORMATION – FY {ui.fy}</span>
            <span>Filed: {filedCount} of {clientFilings.length}</span>
          </div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-left">
                <th className="p-1 border-r border-slate-300">Quarter</th>
                <th className="p-1 border-r border-slate-300">Form</th>
                <th className="p-1 border-r border-slate-300 text-center">Due Date</th>
                <th className="p-1 border-r border-slate-300 text-center">Status</th>
                <th className="p-1 border-r border-slate-300 text-center">Filed On</th>
                <th className="p-1">Ack No.</th>
              </tr>
            </thead>
            <tbody>
              {clientFilings.map((r) => (
                <tr key={r.id} className="border-b border-slate-200">
                  <td className="p-1 border-r border-slate-300 font-bold">{r.q}</td>
                  <td className="p-1 border-r border-slate-300 font-medium">{r.form}</td>
                  <td className="p-1 border-r border-slate-300 text-center font-mono">{fmtD(r.due)}</td>
                  <td className="p-1 border-r border-slate-300 text-center">{r.status}</td>
                  <td className="p-1 border-r border-slate-300 text-center font-mono">{fmtD(r.filed) || '—'}</td>
                  <td className="p-1 font-mono font-medium">{r.ack || '—'}</td>
                </tr>
              ))}
              {clientFilings.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-2 text-center text-slate-400 italic">
                    No filings recorded for this financial year.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {remarksList.length > 0 && (
          <div className="text-[10px] text-slate-600 border border-slate-200 p-2">
            <strong>Remarks:</strong> {remarksList.join(' | ')}
          </div>
        )}

        <SignatureBlock firm={firm} signer={signer} />
      </div>
    );
  }

  // Otherwise, print the landscape Quarterly Filing Report
  const targetQuarters: QuarterKey[] =
    ui.tab === 'filing' ? [ui.qtab] : QK;

  return (
    <div className="print-only p-4 space-y-4 text-xs font-sans text-slate-900 bg-white">
      <Letterhead firm={firm} />

      <div className="text-center space-y-0.5">
        <h2 className="text-base font-bold tracking-wider text-[#0f2145] dark:text-[#f5d061] uppercase">
          QUARTERLY FILING INFORMATION REPORT – TDS / TCS
        </h2>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-300 p-2 text-[10.5px] bg-slate-50">
        <div>
          <strong>Deductor:</strong>{' '}
          {currentClient
            ? `${currentClient.code} - ${currentClient.name} (TAN ${currentClient.tan || '—'})`
            : 'All Deductors'}
        </div>
        <div>
          <strong>Financial Year:</strong> {ui.fy} (AY {ayOf(ui.fy)})
        </div>
        <div>
          <strong>Tax Year:</strong> {ui.ty}
        </div>
        <div>
          <strong>Date:</strong> {fmtD(todayISO())}
        </div>
      </div>

      {targetQuarters.map((q) => {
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

        if (qRecs.length === 0 && targetQuarters.length > 1) {
          return null;
        }

        return (
          <div key={q} className="border border-slate-300 rounded overflow-hidden">
            <div className="bg-[#0f2145] text-white px-3 py-1.5 font-bold text-xs flex justify-between">
              <span>{qInfo(q, fy0).name}</span>
              <span className="text-[11px] font-normal opacity-90">
                Statutory Due Date: {fmtD(tdsDue(q, fy0))}
              </span>
            </div>

            <table className="w-full text-left text-[10.5px] border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="p-1.5 border-r border-slate-300">Code · Deductor</th>
                  <th className="p-1.5 border-r border-slate-300 text-center">TAN</th>
                  <th className="p-1.5 border-r border-slate-300">Form</th>
                  <th className="p-1.5 border-r border-slate-300 text-center">Due Date</th>
                  <th className="p-1.5 border-r border-slate-300 text-center">Status</th>
                  <th className="p-1.5 border-r border-slate-300 text-center">Prepared On</th>
                  <th className="p-1.5 border-r border-slate-300 text-center">Filed On</th>
                  <th className="p-1.5 border-r border-slate-300">Ack No.</th>
                  <th className="p-1.5 border-r border-slate-300 text-center">Timeliness</th>
                  <th className="p-1.5">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {qRecs.map((r) => {
                  const d =
                    deductors.find((x) => x.code === r.code) ||
                    ({} as Deductor);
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
                      <td className="p-1.5 border-r border-slate-300 text-center font-medium">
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
                        {r.remarks || '—'}
                      </td>
                    </tr>
                  );
                })}

                {qRecs.length === 0 && (
                  <tr>
                    <td colSpan={10} className="p-3 text-center text-slate-400 italic">
                      No filings recorded for {q}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );
      })}

      <SignatureBlock firm={firm} signer={signer} />
    </div>
  );
};
