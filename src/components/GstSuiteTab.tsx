import React, { useState, useMemo, useEffect } from 'react';
import {
  AppState,
  GstReturnRecord,
  Gst2bReconItem,
  GstReturnType,
  GstReturnStatus,
  Gst2bMatchStatus,
} from '../types';
import {
  GST_RETURN_TYPES,
  GST_RETURN_STATUSES,
  GST_2B_STATUSES,
} from '../utils/practiceSuites';
import { fmtD, todayISO, uid, okGstin } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  ReceiptText,
  Scale,
  Plus,
  Search,
  Printer,
  Edit2,
  Trash2,
  Mail,
  Copy,
  Check,
  X,
  AlertTriangle,
} from 'lucide-react';

interface GstSuiteTabProps {
  state: AppState;
  initialSubTab?: 'returns' | 'recon2b';
  onAddReturn: (rec: GstReturnRecord) => void;
  onUpdateReturn: (rec: GstReturnRecord) => void;
  onDeleteReturn: (id: string) => void;
  onAddRecon: (item: Gst2bReconItem) => void;
  onUpdateRecon: (item: Gst2bReconItem) => void;
  onDeleteRecon: (id: string) => void;
  onPrintTab: () => void;
}

export const GstSuiteTab: React.FC<GstSuiteTabProps> = ({
  state,
  initialSubTab = 'returns',
  onAddReturn,
  onUpdateReturn,
  onDeleteReturn,
  onAddRecon,
  onUpdateRecon,
  onDeleteRecon,
  onPrintTab,
}) => {
  const { confirmAction } = useUiFeedback();
  const { ui, deductors, clients = [] } = state;
  const gstReturns = state.gstReturns || [];
  const gstRecon = state.gstRecon || [];
  const gstRegistrations = state.gstRegistrations || [];
  const today = todayISO();

  const [subTab, setSubTab] = useState<'returns' | 'recon2b'>(initialSubTab);
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [search, setSearch] = useState('');
  const [returnModal, setReturnModal] = useState<GstReturnRecord | null>(null);
  const [reconModal, setReconModal] = useState<Gst2bReconItem | null>(null);
  const [nudgeItem, setNudgeItem] = useState<Gst2bReconItem | null>(null);
  const [copied, setCopied] = useState(false);

  const gstClients = useMemo(() => {
    const gstCodes = new Set<string>([
      ...gstReturns.map((g) => g.code),
      ...gstRegistrations.map((g) => g.code),
    ]);
    return (clients.length > 0 ? clients : deductors.map((d) => ({ code: d.code, name: d.name || d.tan, gstin: d.gstin || '', suitesActive: { gst: Boolean(d.gstin), incometax: false, tds: true } })))
      .filter((c) => c.suitesActive?.gst === true || Boolean(c.gstin) || gstCodes.has(c.code));
  }, [clients, deductors, gstReturns, gstRegistrations]);

  const defaultClientCode = ui.client || gstClients[0]?.code || '';
  const getClient = (code: string) =>
    gstClients.find((c) => c.code === code) ||
    clients.find((c) => c.code === code) ||
    deductors.find((d) => d.code === code);

  const fyReturns = useMemo(
    () =>
      gstReturns.filter(
        (g) => g.fy === ui.fy && (!ui.client || g.code === ui.client)
      ),
    [gstReturns, ui.fy, ui.client]
  );

  const fyRecon = useMemo(
    () =>
      gstRecon.filter(
        (r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)
      ),
    [gstRecon, ui.fy, ui.client]
  );

  const visibleReturns = fyReturns.filter((g) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [g.code, g.gstin, g.period, g.returnType, g.arn, g.status]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const visibleRecon = fyRecon.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [r.code, r.supplierName, r.supplierGstin, r.invoiceNo, r.period, r.status]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const totalOutputTax = fyReturns.reduce((s, r) => s + (r.outputTax || 0), 0);
  const totalItcClaimed = fyReturns.reduce((s, r) => s + (r.itcClaimed || 0), 0);
  const filedReturns = fyReturns.filter((r) => r.status === 'Filed' || r.status === 'Nil Filed').length;
  const itcVariance = fyRecon.reduce((s, r) => s + ((r.booksItc || 0) - (r.gstr2bItc || 0)), 0);

  const openNewReturn = () => {
    const client = getClient(defaultClientCode);
    setReturnModal({
      id: uid(),
      code: defaultClientCode,
      fy: ui.fy,
      gstin: client?.gstin || '',
      period: 'Apr',
      returnType: 'GSTR-3B',
      dueDate: '',
      filedDate: '',
      arn: '',
      taxableValue: 0,
      outputTax: 0,
      itcClaimed: 0,
      cashPaid: 0,
      status: 'Not Started',
      remarks: '',
    });
  };

  const openNewRecon = () => {
    setReconModal({
      id: uid(),
      code: defaultClientCode,
      fy: ui.fy,
      period: 'Apr',
      supplierName: '',
      supplierGstin: '',
      invoiceNo: '',
      invoiceDate: today,
      booksItc: 0,
      gstr2bItc: 0,
      status: 'Missing in GSTR-2B',
      remarks: '',
    });
  };

  const supplierNudgeText = (item: Gst2bReconItem) => {
    const cl = getClient(item.code);
    return `SUBJECT: GST GSTR-2B ITC Reconciliation Mismatch – ${cl?.name || item.code} (${cl?.gstin || 'GSTIN'})

Dear ${item.supplierName},

While reconciling our GSTR-2B auto-drafted Input Tax Credit statement with our Purchase Register for ${item.period} (FY ${item.fy}), the following invoice discrepancy was observed:

• Invoice No. & Date : ${item.invoiceNo || '—'} (${fmtD(item.invoiceDate) || '—'})
• Supplier GSTIN     : ${item.supplierGstin || '—'}
• ITC per Books      : ₹ ${item.booksItc.toLocaleString('en-IN')}
• ITC per GSTR-2B    : ₹ ${item.gstr2bItc.toLocaleString('en-IN')}
• Variance           : ₹ ${(item.booksItc - item.gstr2bItc).toLocaleString('en-IN')}
• Exception Reason   : ${item.status}

Kindly verify your GSTR-1 B2B upload / amendment so that eligible ITC reflects in our upcoming GSTR-2B without Section 16(2)(aa) disallowance.

Regards,
${state.firm.name || 'GST Compliance Desk'}`;
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#0f2145] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">GST Returns (FY {ui.fy})</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#0f2145] dark:text-[#f5d061] tabular-nums">{fyReturns.length}</span>
            <span className="text-[11px] text-emerald-700 font-semibold">{filedReturns} filed</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#d4af37] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Total Output Liability</div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 font-mono tabular-nums">
            ₹ {totalOutputTax.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">ITC Claimed in 3B</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700 font-mono tabular-nums">
            ₹ {totalItcClaimed.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-rose-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">GSTR-2B Variance</div>
          <div className={`mt-1.5 text-2xl font-black font-mono tabular-nums ${itcVariance === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            ₹ {Math.abs(itcVariance).toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setSubTab('returns')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                subTab === 'returns'
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>GSTR-1 / 3B / 9 Return Register ({fyReturns.length})</span>
            </button>
            <button
              onClick={() => setSubTab('recon2b')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                subTab === 'recon2b'
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>GSTR-2B vs Books ITC Recon ({fyRecon.length})</span>
            </button>
          </div>

          <button
            onClick={onPrintTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF GST Report</span>
          </button>
        </div>

        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative inline-flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-2.5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search GSTIN, period, ARN, supplier..."
              className="bg-slate-50 border border-slate-300 rounded-md pl-8 pr-3 py-1.5 text-xs w-64 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
            />
          </div>

          <button
            onClick={subTab === 'returns' ? openNewReturn : openNewRecon}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{subTab === 'returns' ? 'Add GST Return' : 'Add 2B Discrepancy'}</span>
          </button>
        </div>

        {/* GSTR-1 / 3B TABLE */}
        {subTab === 'returns' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client &amp; GSTIN</th>
                  <th className="py-2.5 px-3">Period</th>
                  <th className="py-2.5 px-3">Return</th>
                  <th className="py-2.5 px-3 text-center">Due / Filed</th>
                  <th className="py-2.5 px-3">ARN</th>
                  <th className="py-2.5 px-3 text-right">Output Tax</th>
                  <th className="py-2.5 px-3 text-right">ITC Claimed</th>
                  <th className="py-2.5 px-3 text-right">Cash Paid</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleReturns.map((g) => {
                  const cl = getClient(g.code);
                  return (
                    <tr key={g.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{cl ? `${cl.code} · ${cl.name}` : g.code}</div>
                        <div className="text-[11px] font-mono text-slate-500">{g.gstin || '—'}</div>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800">{g.period}</td>
                      <td className="py-2.5 px-3 font-semibold text-[#0f2145] dark:text-[#f5d061]">{g.returnType}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                        <div>Due: {fmtD(g.dueDate) || '—'}</div>
                        {g.filedDate && <div className="text-emerald-700 font-bold">Filed: {fmtD(g.filedDate)}</div>}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{g.arn || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">₹ {g.outputTax.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">₹ {g.itcClaimed.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">₹ {g.cashPaid.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${
                          g.status === 'Filed' || g.status === 'Nil Filed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : g.status === 'Prepared'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}>
                          {g.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button onClick={() => setReturnModal(g)} className="p-1 text-slate-600 hover:text-[#0f2145] dark:text-[#f5d061] cursor-pointer"><Edit2 className="w-3.5 h-3.5" /></button>
                        <button
                          onClick={() =>
                            void confirmAction({
                              title: 'Delete GST Return?',
                              message: `Delete ${g.returnType} (${g.period})?`,
                              confirmLabel: 'Delete',
                              danger: true,
                            }).then((ok) => ok && onDeleteReturn(g.id))
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {visibleReturns.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-500">
                      No GSTR-1 / 3B / 9 filings recorded for FY {ui.fy}. Click "Add GST Return" to begin tracking.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* GSTR-2B RECONCILIATION TABLE */}
        {subTab === 'recon2b' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Client &amp; Period</th>
                  <th className="py-2.5 px-3">Supplier &amp; GSTIN</th>
                  <th className="py-2.5 px-3">Invoice No &amp; Date</th>
                  <th className="py-2.5 px-3 text-right">Books ITC</th>
                  <th className="py-2.5 px-3 text-right">GSTR-2B ITC</th>
                  <th className="py-2.5 px-3 text-right">Variance</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleRecon.map((r) => {
                  const v = (r.booksItc || 0) - (r.gstr2bItc || 0);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{r.code}</div>
                        <div className="text-[11px] text-slate-500">{r.period}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{r.supplierName}</div>
                        <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                          <span>{r.supplierGstin || '—'}</span>
                          {r.supplierGstin && !okGstin(r.supplierGstin) && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        <div>{r.invoiceNo || '—'}</div>
                        <div className="text-slate-500">{fmtD(r.invoiceDate)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">₹ {r.booksItc.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">₹ {r.gstr2bItc.toLocaleString('en-IN')}</td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${v === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        ₹ {v.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${
                          r.status === 'Matched' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button onClick={() => setNudgeItem(r)} className="p-1 text-amber-700 hover:bg-amber-100 rounded cursor-pointer" title="Draft supplier 2B mismatch email"><Mail className="w-3.5 h-3.5" /></button>
                        <button onClick={() => setReconModal(r)} className="p-1 text-slate-600 hover:text-[#0f2145] dark:text-[#f5d061] cursor-pointer"><Edit2 className="w-3.5 h-3.5" /></button>
                        <button
                          onClick={() =>
                            void confirmAction({
                              title: 'Delete 2B Reconciliation Item?',
                              message: `Remove invoice ${r.invoiceNo || r.supplierName}?`,
                              confirmLabel: 'Delete',
                              danger: true,
                            }).then((ok) => ok && onDeleteRecon(r.id))
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {visibleRecon.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      No GSTR-2B vs Purchase Register discrepancies logged for FY {ui.fy}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Return Modal */}
      {returnModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">GST Return Filing Entry (FY {returnModal.fy})</h3>
              <button onClick={() => setReturnModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (gstReturns.some((x) => x.id === returnModal.id)) onUpdateReturn(returnModal);
                else onAddReturn(returnModal);
                setReturnModal(null);
              }}
              className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Client *</span>
                <select required value={returnModal.code} onChange={(e) => {
                  const cl = getClient(e.target.value);
                  setReturnModal({ ...returnModal, code: e.target.value, gstin: cl?.gstin || returnModal.gstin });
                }} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="">Select GST Client</option>
                  {gstClients.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">GSTIN</span>
                <input type="text" maxLength={15} value={returnModal.gstin} onChange={(e) => setReturnModal({ ...returnModal, gstin: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Return Type</span>
                <select value={returnModal.returnType} onChange={(e) => setReturnModal({ ...returnModal, returnType: e.target.value as GstReturnType })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold">
                  {GST_RETURN_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Tax Period *</span>
                <input type="text" required value={returnModal.period} onChange={(e) => setReturnModal({ ...returnModal, period: e.target.value })} placeholder="e.g. Apr-2026 or Q1" className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Due Date</span>
                <input type="date" value={returnModal.dueDate} onChange={(e) => setReturnModal({ ...returnModal, dueDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Status</span>
                <select value={returnModal.status} onChange={(e) => setReturnModal({ ...returnModal, status: e.target.value as GstReturnStatus })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold">
                  {GST_RETURN_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Filed Date</span>
                <input type="date" value={returnModal.filedDate} onChange={(e) => setReturnModal({ ...returnModal, filedDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="font-semibold text-slate-700">ARN (Acknowledgement Reference Number)</span>
                <input type="text" value={returnModal.arn} onChange={(e) => setReturnModal({ ...returnModal, arn: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Output Tax (₹)</span>
                <input type="number" value={returnModal.outputTax} onChange={(e) => setReturnModal({ ...returnModal, outputTax: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">ITC Claimed (₹)</span>
                <input type="number" value={returnModal.itcClaimed} onChange={(e) => setReturnModal({ ...returnModal, itcClaimed: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Cash Paid (₹)</span>
                <input type="number" value={returnModal.cashPaid} onChange={(e) => setReturnModal({ ...returnModal, cashPaid: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <div className="sm:col-span-3 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setReturnModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save GST Return</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2B Recon Modal */}
      {reconModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">GSTR-2B vs Books ITC Discrepancy</h3>
              <button onClick={() => setReconModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (gstRecon.some((x) => x.id === reconModal.id)) onUpdateRecon(reconModal);
                else onAddRecon(reconModal);
                setReconModal(null);
              }}
              className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Client *</span>
                <select required value={reconModal.code} onChange={(e) => setReconModal({ ...reconModal, code: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="">Select GST Client</option>
                  {gstClients.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Period</span>
                <input type="text" required value={reconModal.period} onChange={(e) => setReconModal({ ...reconModal, period: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Supplier Name *</span>
                <input type="text" required value={reconModal.supplierName} onChange={(e) => setReconModal({ ...reconModal, supplierName: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Supplier GSTIN</span>
                <input type="text" maxLength={15} value={reconModal.supplierGstin} onChange={(e) => setReconModal({ ...reconModal, supplierGstin: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Invoice No</span>
                <input type="text" value={reconModal.invoiceNo} onChange={(e) => setReconModal({ ...reconModal, invoiceNo: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Match Status</span>
                <select value={reconModal.status} onChange={(e) => setReconModal({ ...reconModal, status: e.target.value as Gst2bMatchStatus })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold">
                  {GST_2B_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Books ITC (₹)</span>
                <input type="number" value={reconModal.booksItc} onChange={(e) => setReconModal({ ...reconModal, booksItc: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">GSTR-2B ITC (₹)</span>
                <input type="number" value={reconModal.gstr2bItc} onChange={(e) => setReconModal({ ...reconModal, gstr2bItc: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setReconModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save Discrepancy</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Nudge Modal */}
      {nudgeItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full border-t-4 border-t-[#d4af37] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Supplier GSTR-2B Follow-Up Draft</h3>
              <button onClick={() => setNudgeItem(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <textarea readOnly rows={12} value={supplierNudgeText(nudgeItem)} className="w-full bg-slate-50 border border-slate-300 rounded p-3 font-mono text-[11px]" />
              <div className="flex justify-end gap-2">
                <button onClick={() => setNudgeItem(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Close</button>
                <button onClick={() => {
                  navigator.clipboard.writeText(supplierNudgeText(nudgeItem));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }} className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5 text-[#d4af37]" />}
                  <span>{copied ? 'Copied!' : 'Copy Follow-Up Text'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
