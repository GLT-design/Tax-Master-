import React, { useState, useMemo } from 'react';
import {
  AppState,
  RocFilingRecord,
  DscTokenRecord,
  FeeInvoiceRecord,
  RocFormType,
} from '../types';
import { ROC_FORM_TYPES } from '../utils/practiceSuites';
import { fmtD, todayISO, uid, diff } from '../utils/tds';
import {
  Building,
  KeyRound,
  Wallet,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';

interface PracticeOpsTabProps {
  state: AppState;
  onAddRoc: (item: RocFilingRecord) => void;
  onDeleteRoc: (id: string) => void;
  onAddDsc: (item: DscTokenRecord) => void;
  onDeleteDsc: (id: string) => void;
  onAddInvoice: (item: FeeInvoiceRecord) => void;
  onUpdateInvoice: (item: FeeInvoiceRecord) => void;
  onDeleteInvoice: (id: string) => void;
  onPrintTab: () => void;
}

export const PracticeOpsTab: React.FC<PracticeOpsTabProps> = ({
  state,
  onAddRoc,
  onDeleteRoc,
  onAddDsc,
  onDeleteDsc,
  onAddInvoice,
  onDeleteInvoice,
  onPrintTab,
}) => {
  const { ui, deductors } = state;
  const rocFilings = state.rocFilings || [];
  const dscTokens = state.dscTokens || [];
  const feeInvoices = state.feeInvoices || [];
  const today = todayISO();

  const [subTab, setSubTab] = useState<'roc' | 'dsc' | 'billing'>('roc');
  const [rocModal, setRocModal] = useState<RocFilingRecord | null>(null);
  const [dscModal, setDscModal] = useState<DscTokenRecord | null>(null);
  const [invModal, setInvModal] = useState<FeeInvoiceRecord | null>(null);

  const defaultClientCode = ui.client || deductors[0]?.code || '';

  const fyRoc = useMemo(
    () => rocFilings.filter((r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)),
    [rocFilings, ui.fy, ui.client]
  );

  const visibleDsc = useMemo(
    () => dscTokens.filter((d) => !ui.client || d.code === ui.client),
    [dscTokens, ui.client]
  );

  const fyInvoices = useMemo(
    () => feeInvoices.filter((f) => f.fy === ui.fy && (!ui.client || f.code === ui.client)),
    [feeInvoices, ui.fy, ui.client]
  );

  const totalReceivable = fyInvoices.reduce(
    (s, f) => s + Math.max(0, (f.baseFee + f.gstAmount - f.tdsDeductedByClient) - f.receivedAmount),
    0
  );

  const expiringDscCount = visibleDsc.filter((d) => d.expiryDate && diff(d.expiryDate, today) <= 30).length;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#0f2145] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">ROC / MCA Filings</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#0f2145] dark:text-[#f5d061] tabular-nums">{fyRoc.length}</span>
            <span className="text-[11px] text-emerald-700 font-semibold">
              {fyRoc.filter((r) => r.status === 'Filed' || r.status === 'Approved').length} filed
            </span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#d4af37] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">DSC Token Inventory</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 tabular-nums">{visibleDsc.length}</span>
            {expiringDscCount > 0 && <span className="text-[11px] text-rose-700 font-bold">{expiringDscCount} expiring</span>}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Fee Invoices (FY {ui.fy})</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700 tabular-nums">{fyInvoices.length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-rose-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Outstanding Fees</div>
          <div className="mt-1.5 text-2xl font-black text-rose-700 font-mono tabular-nums">
            ₹ {totalReceivable.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setSubTab('roc')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${subTab === 'roc' ? 'bg-[#0f2145] text-white' : 'bg-white border border-slate-300 text-slate-700'}`}>
              <Building className="w-3.5 h-3.5" />
              <span>ROC / MCA Filings ({fyRoc.length})</span>
            </button>
            <button onClick={() => setSubTab('dsc')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${subTab === 'dsc' ? 'bg-[#0f2145] text-white' : 'bg-white border border-slate-300 text-slate-700'}`}>
              <KeyRound className="w-3.5 h-3.5" />
              <span>DSC Token Tracker ({visibleDsc.length})</span>
            </button>
            <button onClick={() => setSubTab('billing')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${subTab === 'billing' ? 'bg-[#0f2145] text-white' : 'bg-white border border-slate-300 text-slate-700'}`}>
              <Wallet className="w-3.5 h-3.5" />
              <span>Practice Billing &amp; Receivables ({fyInvoices.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {subTab === 'roc' && (
              <button onClick={() => {
                const cl = deductors.find((d) => d.code === defaultClientCode);
                setRocModal({ id: uid(), code: defaultClientCode, fy: ui.fy, cinOrLlpin: cl?.cin || '', form: 'AOC-4', dueDate: '', filedDate: '', srn: '', feePaid: 0, status: 'Not Started', remarks: '' });
              }} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] text-white font-bold text-xs cursor-pointer">
                <Plus className="w-3.5 h-3.5" /><span>Add ROC Filing</span>
              </button>
            )}
            {subTab === 'dsc' && (
              <button onClick={() => setDscModal({ id: uid(), code: defaultClientCode, holderName: '', pan: '', provider: 'eMudhra', cls: 'Class 3 Ind', expiryDate: '', tokenLocation: 'Office Locker', remarks: '' })} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] text-white font-bold text-xs cursor-pointer">
                <Plus className="w-3.5 h-3.5" /><span>Add DSC Token</span>
              </button>
            )}
            {subTab === 'billing' && (
              <button onClick={() => setInvModal({ id: uid(), code: defaultClientCode, fy: ui.fy, invoiceNo: '', invoiceDate: today, serviceDescription: 'Quarterly TDS / Tax Compliance Retainer', baseFee: 0, gstAmount: 0, tdsDeductedByClient: 0, receivedAmount: 0, status: 'Unpaid', remarks: '' })} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] text-white font-bold text-xs cursor-pointer">
                <Plus className="w-3.5 h-3.5" /><span>Create Fee Invoice</span>
              </button>
            )}
            <button onClick={onPrintTab} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs cursor-pointer">
              <Printer className="w-3.5 h-3.5" /><span>Print / PDF Register</span>
            </button>
          </div>
        </div>

        {/* ROC TABLE */}
        {subTab === 'roc' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client &amp; CIN/LLPIN</th>
                  <th className="py-2.5 px-3">Form</th>
                  <th className="py-2.5 px-3 text-center">Due / Filed Date</th>
                  <th className="py-2.5 px-3">SRN</th>
                  <th className="py-2.5 px-3 text-right">MCA Fee (₹)</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fyRoc.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{r.code}</div>
                      <div className="text-[11px] font-mono text-slate-500">{r.cinOrLlpin || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#0f2145] dark:text-[#f5d061]">{r.form}</td>
                    <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                      <div>Due: {fmtD(r.dueDate) || '—'}</div>
                      {r.filedDate && <div className="text-emerald-700 font-bold">Filed: {fmtD(r.filedDate)}</div>}
                    </td>
                    <td className="py-2.5 px-3 font-mono">{r.srn || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-mono">₹ {r.feePaid.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 text-center font-bold">{r.status}</td>
                    <td className="py-2.5 px-3 text-center">
                      <button onClick={() => onDeleteRoc(r.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
                {fyRoc.length === 0 && (
                  <tr><td colSpan={7} className="py-12 text-center text-slate-500">No ROC / MCA filings logged for FY {ui.fy}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* DSC TABLE */}
        {subTab === 'dsc' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">DSC Holder &amp; PAN</th>
                  <th className="py-2.5 px-3">Class &amp; Provider</th>
                  <th className="py-2.5 px-3">Physical Token Location</th>
                  <th className="py-2.5 px-3 text-center">Expiry &amp; Countdown</th>
                  <th className="py-2.5 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleDsc.map((d) => {
                  const days = d.expiryDate ? diff(d.expiryDate, today) : null;
                  return (
                    <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3 font-bold">{d.code || 'Firm'}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{d.holderName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{d.pan || '—'}</div>
                      </td>
                      <td className="py-2.5 px-3">{d.cls} · {d.provider}</td>
                      <td className="py-2.5 px-3 text-slate-700">{d.tokenLocation || '—'}</td>
                      <td className="py-2.5 px-3 text-center font-mono">
                        <div>{fmtD(d.expiryDate) || '—'}</div>
                        {days !== null && (
                          <div className={`text-[10.5px] font-sans font-bold ${days < 0 ? 'text-rose-700' : days <= 30 ? 'text-amber-700' : 'text-emerald-700'}`}>
                            {days < 0 ? `Expired ${-days}d ago` : `${days}d remaining`}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button onClick={() => onDeleteDsc(d.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  );
                })}
                {visibleDsc.length === 0 && (
                  <tr><td colSpan={6} className="py-12 text-center text-slate-500">No client/signatory DSC USB tokens logged yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* BILLING TABLE */}
        {subTab === 'billing' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client &amp; Invoice No</th>
                  <th className="py-2.5 px-3">Service Description</th>
                  <th className="py-2.5 px-3 text-right">Base + GST</th>
                  <th className="py-2.5 px-3 text-right">Received</th>
                  <th className="py-2.5 px-3 text-right">Balance Due</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fyInvoices.map((f) => {
                  const net = f.baseFee + f.gstAmount - f.tdsDeductedByClient;
                  const bal = Math.max(0, net - f.receivedAmount);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{f.code} · {f.invoiceNo}</div>
                        <div className="text-[11px] font-mono text-slate-500">{fmtD(f.invoiceDate)}</div>
                      </td>
                      <td className="py-2.5 px-3">{f.serviceDescription}</td>
                      <td className="py-2.5 px-3 text-right font-mono">₹ {(f.baseFee + f.gstAmount).toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700">₹ {f.receivedAmount.toLocaleString('en-IN')}</td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${bal > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        ₹ {bal.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold">{f.status}</td>
                      <td className="py-2.5 px-3 text-center">
                        <button onClick={() => onDeleteInvoice(f.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  );
                })}
                {fyInvoices.length === 0 && (
                  <tr><td colSpan={7} className="py-12 text-center text-slate-500">No professional fee invoices logged for FY {ui.fy}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ROC Modal */}
      {rocModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">ROC / MCA Compliance Filing</h3>
              <button onClick={() => setRocModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); onAddRoc(rocModal); setRocModal(null); }} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1"><span className="font-semibold">Client *</span>
                <select required value={rocModal.code} onChange={(e) => setRocModal({ ...rocModal, code: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="">Select</option>{deductors.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">ROC Form</span>
                <select value={rocModal.form} onChange={(e) => setRocModal({ ...rocModal, form: e.target.value as RocFormType })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold">
                  {ROC_FORM_TYPES.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">CIN / LLPIN</span>
                <input type="text" value={rocModal.cinOrLlpin} onChange={(e) => setRocModal({ ...rocModal, cinOrLlpin: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Status</span>
                <select value={rocModal.status} onChange={(e) => setRocModal({ ...rocModal, status: e.target.value as any })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold">
                  <option value="Not Started">Not Started</option><option value="Prepared">Prepared</option><option value="Filed">Filed</option><option value="Approved">Approved</option>
                </select>
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Due Date</span>
                <input type="date" value={rocModal.dueDate} onChange={(e) => setRocModal({ ...rocModal, dueDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Filed Date</span>
                <input type="date" value={rocModal.filedDate} onChange={(e) => setRocModal({ ...rocModal, filedDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">SRN</span>
                <input type="text" value={rocModal.srn} onChange={(e) => setRocModal({ ...rocModal, srn: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">MCA Fee (₹)</span>
                <input type="number" value={rocModal.feePaid} onChange={(e) => setRocModal({ ...rocModal, feePaid: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setRocModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save ROC Filing</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DSC Modal */}
      {dscModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Add DSC Token to Inventory</h3>
              <button onClick={() => setDscModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); onAddDsc(dscModal); setDscModal(null); }} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1"><span className="font-semibold">Client</span>
                <select value={dscModal.code} onChange={(e) => setDscModal({ ...dscModal, code: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="">Firm / Partner</option>{deductors.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Holder Name *</span>
                <input type="text" required value={dscModal.holderName} onChange={(e) => setDscModal({ ...dscModal, holderName: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">PAN</span>
                <input type="text" maxLength={10} value={dscModal.pan} onChange={(e) => setDscModal({ ...dscModal, pan: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Expiry Date *</span>
                <input type="date" required value={dscModal.expiryDate} onChange={(e) => setDscModal({ ...dscModal, expiryDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Provider</span>
                <input type="text" value={dscModal.provider} onChange={(e) => setDscModal({ ...dscModal, provider: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Token Location</span>
                <input type="text" value={dscModal.tokenLocation} onChange={(e) => setDscModal({ ...dscModal, tokenLocation: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setDscModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save DSC Token</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {invModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Log Practice Fee Invoice</h3>
              <button onClick={() => setInvModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); onAddInvoice(invModal); setInvModal(null); }} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1"><span className="font-semibold">Client *</span>
                <select required value={invModal.code} onChange={(e) => setInvModal({ ...invModal, code: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="">Select</option>{deductors.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Invoice No *</span>
                <input type="text" required value={invModal.invoiceNo} onChange={(e) => setInvModal({ ...invModal, invoiceNo: e.target.value })} placeholder="INV-2026-001" className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="sm:col-span-2 flex flex-col gap-1"><span className="font-semibold">Service Description</span>
                <input type="text" value={invModal.serviceDescription} onChange={(e) => setInvModal({ ...invModal, serviceDescription: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Base Fee (₹)</span>
                <input type="number" value={invModal.baseFee} onChange={(e) => setInvModal({ ...invModal, baseFee: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">GST (₹)</span>
                <input type="number" value={invModal.gstAmount} onChange={(e) => setInvModal({ ...invModal, gstAmount: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Received (₹)</span>
                <input type="number" value={invModal.receivedAmount} onChange={(e) => setInvModal({ ...invModal, receivedAmount: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1"><span className="font-semibold">Status</span>
                <select value={invModal.status} onChange={(e) => setInvModal({ ...invModal, status: e.target.value as any })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold">
                  <option value="Unpaid">Unpaid</option><option value="Partially Paid">Partially Paid</option><option value="Paid">Paid</option>
                </select>
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setInvModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save Invoice</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
