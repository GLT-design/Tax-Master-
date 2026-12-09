import React, { useState, useMemo } from 'react';
import {
  AppState,
  AuditClauseItem,
  Msme43bhItem,
  UdinRecord,
  AuditClauseStatus,
} from '../types';
import {
  AUDIT_CLAUSE_STATUSES,
  STANDARD_3CD_CLAUSES,
  addDaysISO,
} from '../utils/practiceSuites';
import { fmtD, todayISO, uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  ClipboardCheck,
  ShieldAlert,
  Award,
  Plus,
  Sparkles,
  Printer,
  Trash2,
  X,
} from 'lucide-react';

interface TaxAuditTabProps {
  state: AppState;
  onBulkSeedClauses: (items: AuditClauseItem[]) => void;
  onUpdateClause: (item: AuditClauseItem) => void;
  onDeleteClause: (id: string) => void;
  onAddMsme: (item: Msme43bhItem) => void;
  onUpdateMsme: (item: Msme43bhItem) => void;
  onDeleteMsme: (id: string) => void;
  onAddUdin: (item: UdinRecord) => void;
  onDeleteUdin: (id: string) => void;
  onPrintTab: () => void;
}

export const TaxAuditTab: React.FC<TaxAuditTabProps> = ({
  state,
  onBulkSeedClauses,
  onUpdateClause,
  onDeleteClause,
  onAddMsme,
  onDeleteMsme,
  onAddUdin,
  onDeleteUdin,
  onPrintTab,
}) => {
  const { notify } = useUiFeedback();
  const { ui, deductors, signer } = state;
  const auditClauses = state.auditClauses || [];
  const msmeEntries = state.msmeEntries || [];
  const udinRegister = state.udinRegister || [];
  const today = todayISO();

  const [subTab, setSubTab] = useState<'3cd' | 'msme' | 'udin'>('3cd');
  const [msmeModal, setMsmeModal] = useState<Msme43bhItem | null>(null);
  const [udinModal, setUdinModal] = useState<UdinRecord | null>(null);

  const defaultClientCode = ui.client || deductors[0]?.code || '';

  const fyClauses = useMemo(
    () => auditClauses.filter((c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)),
    [auditClauses, ui.fy, ui.client]
  );

  const fyMsme = useMemo(
    () => msmeEntries.filter((m) => m.fy === ui.fy && (!ui.client || m.code === ui.client)),
    [msmeEntries, ui.fy, ui.client]
  );

  const fyUdin = useMemo(
    () => udinRegister.filter((u) => u.fy === ui.fy && (!ui.client || u.code === ui.client)),
    [udinRegister, ui.fy, ui.client]
  );

  const isMsmeDelayed = (m: Msme43bhItem) => {
    const checkDate = m.paymentDate || today;
    return m.dueDate && checkDate > m.dueDate;
  };

  const atRiskTotal = fyMsme
    .filter(isMsmeDelayed)
    .reduce((s, m) => s + (m.amount || 0), 0);

  const handleSeed3cdClauses = () => {
    if (!defaultClientCode) {
      notify('Please add or select a Deductor/Client first.', 'warning');
      return;
    }
    const items: AuditClauseItem[] = [];
    STANDARD_3CD_CLAUSES.forEach((tpl) => {
      const exists = auditClauses.some(
        (c) => c.code === defaultClientCode && c.fy === ui.fy && c.clauseNo === tpl.clauseNo
      );
      if (!exists) {
        items.push({
          id: uid(),
          code: defaultClientCode,
          fy: ui.fy,
          clauseNo: tpl.clauseNo,
          title: tpl.title,
          wpRef: '',
          status: 'Pending Working Paper',
          auditorNote: '',
        });
      }
    });
    if (items.length === 0) {
      notify(`Standard 3CD clauses already exist for ${defaultClientCode} (FY ${ui.fy}).`, 'info');
      return;
    }
    onBulkSeedClauses(items);
    notify(`Added ${items.length} Form 3CD audit clauses.`, 'success');
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#0f2145] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Form 3CD Clauses</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#0f2145] dark:text-[#f5d061] tabular-nums">{fyClauses.length}</span>
            <span className="text-[11px] text-emerald-700 font-semibold">
              {fyClauses.filter((c) => c.status === 'Verified').length} verified
            </span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-rose-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Sec 43B(h) Disallowance Risk</div>
          <div className="mt-1.5 text-2xl font-black text-rose-700 font-mono tabular-nums">
            ₹ {atRiskTotal.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#d4af37] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">MSME Invoices Tracked</div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">{fyMsme.length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">ICAI UDINs Logged</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700 tabular-nums">{fyUdin.length}</div>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setSubTab('3cd')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === '3cd' ? 'bg-[#0f2145] text-white shadow-xs' : 'bg-white border border-slate-300 text-slate-700'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Form 3CD Verification ({fyClauses.length})</span>
            </button>
            <button
              onClick={() => setSubTab('msme')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'msme' ? 'bg-[#0f2145] text-white shadow-xs' : 'bg-white border border-slate-300 text-slate-700'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>MSME Sec 43B(h) 45-Day Tracker ({fyMsme.length})</span>
            </button>
            <button
              onClick={() => setSubTab('udin')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'udin' ? 'bg-[#0f2145] text-white shadow-xs' : 'bg-white border border-slate-300 text-slate-700'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>ICAI UDIN Register ({fyUdin.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {subTab === '3cd' && (
              <button onClick={handleSeed3cdClauses} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 font-bold text-xs cursor-pointer">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>Generate 3CD Checklist</span>
              </button>
            )}
            {subTab === 'msme' && (
              <button
                onClick={() =>
                  setMsmeModal({
                    id: uid(),
                    code: defaultClientCode,
                    fy: ui.fy,
                    vendorName: '',
                    udyamNo: '',
                    enterpriseType: 'Micro',
                    writtenAgreement: false,
                    invoiceNo: '',
                    invoiceDate: today,
                    dueDate: addDaysISO(today, 15),
                    paymentDate: '',
                    amount: 0,
                    remarks: '',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] text-white font-bold text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add MSME Invoice</span>
              </button>
            )}
            {subTab === 'udin' && (
              <button
                onClick={() =>
                  setUdinModal({
                    id: uid(),
                    code: defaultClientCode,
                    fy: ui.fy,
                    udinNumber: '',
                    docCategory: 'Form 3CB-3CD',
                    partnerName: signer.name || '',
                    genDate: today,
                    remarks: '',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] text-white font-bold text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log UDIN</span>
              </button>
            )}
            <button onClick={onPrintTab} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs cursor-pointer">
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF Audit Report</span>
            </button>
          </div>
        </div>

        {/* 3CD CLAUSES */}
        {subTab === '3cd' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">Clause</th>
                  <th className="py-2.5 px-3">Particulars &amp; Statutory Scope</th>
                  <th className="py-2.5 px-3">WP Ref &amp; Auditor Note</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fyClauses.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="py-2.5 px-3 font-bold text-slate-800">{c.code}</td>
                    <td className="py-2.5 px-3 font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">{c.clauseNo}</td>
                    <td className="py-2.5 px-3 text-slate-900">{c.title}</td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={c.auditorNote}
                        onChange={(e) => onUpdateClause({ ...c, auditorNote: e.target.value })}
                        placeholder="Add WP Ref / audit remark..."
                        className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <select
                        value={c.status}
                        onChange={(e) => onUpdateClause({ ...c, status: e.target.value as AuditClauseStatus })}
                        className={`text-[11px] font-bold rounded px-2 py-1 border cursor-pointer ${
                          c.status === 'Verified'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : c.status === 'Observation Noted'
                            ? 'bg-rose-50 text-rose-800 border-rose-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        }`}
                      >
                        {AUDIT_CLAUSE_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button onClick={() => onDeleteClause(c.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
                {fyClauses.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      Click "Generate 3CD Checklist" to create standard Form 3CD working papers for the selected client &amp; FY.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* MSME 43B(h) */}
        {subTab === 'msme' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">MSME Supplier &amp; Udyam</th>
                  <th className="py-2.5 px-3">Invoice Date &amp; Terms</th>
                  <th className="py-2.5 px-3 text-center">43B(h) Due</th>
                  <th className="py-2.5 px-3 text-center">Paid On</th>
                  <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                  <th className="py-2.5 px-3 text-center">Compliance</th>
                  <th className="py-2.5 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fyMsme.map((m) => {
                  const delayed = isMsmeDelayed(m);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3 font-bold">{m.code}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{m.vendorName} ({m.enterpriseType})</div>
                        <div className="text-[11px] font-mono text-slate-500">{m.udyamNo || 'No Udyam'}</div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px]">
                        <div>{fmtD(m.invoiceDate)} · {m.invoiceNo}</div>
                        <div className="text-slate-500">{m.writtenAgreement ? 'Written Agreement (45d)' : 'No Agreement (15d)'}</div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono">{fmtD(m.dueDate)}</td>
                      <td className="py-2.5 px-3 text-center font-mono">{fmtD(m.paymentDate) || 'Unpaid'}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">₹ {m.amount.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${
                          delayed ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {delayed ? '43B(h) Disallowance Risk' : 'Within Statutory Limit'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button onClick={() => onDeleteMsme(m.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  );
                })}
                {fyMsme.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      No MSME Sec 43B(h) supplier invoices tracked yet for FY {ui.fy}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* UDIN REGISTER */}
        {subTab === 'udin' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">ICAI UDIN (18-Digit)</th>
                  <th className="py-2.5 px-3">Document / Certificate</th>
                  <th className="py-2.5 px-3">Signing Partner</th>
                  <th className="py-2.5 px-3 text-center">Gen Date</th>
                  <th className="py-2.5 px-3">Remarks</th>
                  <th className="py-2.5 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fyUdin.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="py-2.5 px-3 font-bold">{u.code}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">{u.udinNumber}</td>
                    <td className="py-2.5 px-3 font-semibold">{u.docCategory}</td>
                    <td className="py-2.5 px-3">{u.partnerName || '—'}</td>
                    <td className="py-2.5 px-3 text-center font-mono">{fmtD(u.genDate)}</td>
                    <td className="py-2.5 px-3 text-slate-600">{u.remarks || '—'}</td>
                    <td className="py-2.5 px-3 text-center">
                      <button onClick={() => onDeleteUdin(u.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
                {fyUdin.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      No ICAI UDIN entries logged for FY {ui.fy}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MSME Modal */}
      {msmeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Add MSME Sec 43B(h) Vendor Invoice</h3>
              <button onClick={() => setMsmeModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAddMsme(msmeModal);
                setMsmeModal(null);
              }}
              className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Client *</span>
                <select required value={msmeModal.code} onChange={(e) => setMsmeModal({ ...msmeModal, code: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="">Select Client</option>
                  {deductors.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Enterprise Type</span>
                <select value={msmeModal.enterpriseType} onChange={(e) => setMsmeModal({ ...msmeModal, enterpriseType: e.target.value as any })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="Micro">Micro</option>
                  <option value="Small">Small</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Supplier Name *</span>
                <input type="text" required value={msmeModal.vendorName} onChange={(e) => setMsmeModal({ ...msmeModal, vendorName: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Udyam Registration No.</span>
                <input type="text" value={msmeModal.udyamNo} onChange={(e) => setMsmeModal({ ...msmeModal, udyamNo: e.target.value.toUpperCase() })} placeholder="UDYAM-XX-00-0000000" className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Invoice Date *</span>
                <input type="date" required value={msmeModal.invoiceDate} onChange={(e) => {
                  const inv = e.target.value;
                  setMsmeModal({ ...msmeModal, invoiceDate: inv, dueDate: addDaysISO(inv, msmeModal.writtenAgreement ? 45 : 15) });
                }} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex items-center gap-2 pt-5 cursor-pointer font-semibold text-slate-700">
                <input type="checkbox" checked={msmeModal.writtenAgreement} onChange={(e) => {
                  const agr = e.target.checked;
                  setMsmeModal({ ...msmeModal, writtenAgreement: agr, dueDate: addDaysISO(msmeModal.invoiceDate, agr ? 45 : 15) });
                }} className="w-4 h-4 rounded text-[#0f2145] dark:text-[#f5d061]" />
                <span>Written Agreement (45 Days)</span>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Payment Date (Leave blank if unpaid)</span>
                <input type="date" value={msmeModal.paymentDate} onChange={(e) => setMsmeModal({ ...msmeModal, paymentDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Invoice Amount (₹)</span>
                <input type="number" value={msmeModal.amount} onChange={(e) => setMsmeModal({ ...msmeModal, amount: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setMsmeModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save MSME Entry</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UDIN Modal */}
      {udinModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Log ICAI UDIN</h3>
              <button onClick={() => setUdinModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAddUdin(udinModal);
                setUdinModal(null);
              }}
              className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Client *</span>
                <select required value={udinModal.code} onChange={(e) => setUdinModal({ ...udinModal, code: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="">Select Client</option>
                  {deductors.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">UDIN Number (18-digit) *</span>
                <input type="text" required maxLength={18} value={udinModal.udinNumber} onChange={(e) => setUdinModal({ ...udinModal, udinNumber: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Document Category</span>
                <select value={udinModal.docCategory} onChange={(e) => setUdinModal({ ...udinModal, docCategory: e.target.value as any })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="Form 3CB-3CD">Form 3CB-3CD</option>
                  <option value="Statutory Audit (Sec 143)">Statutory Audit (Sec 143)</option>
                  <option value="Form 15CB">Form 15CB</option>
                  <option value="Net Worth / Turnover Cert">Net Worth / Turnover Cert</option>
                  <option value="Form 10B/10BB">Form 10B/10BB</option>
                  <option value="Other Attest">Other Attest</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Generation Date</span>
                <input type="date" value={udinModal.genDate} onChange={(e) => setUdinModal({ ...udinModal, genDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Signing Partner &amp; Remarks</span>
                <input type="text" value={udinModal.remarks} onChange={(e) => setUdinModal({ ...udinModal, remarks: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setUdinModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save UDIN</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
