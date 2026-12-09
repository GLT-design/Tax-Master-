import React, { useState, useMemo } from 'react';
import { AppState, ClientCommEntry } from '../types';
import { fmtD, todayISO, uid, dLabel } from '../utils/tds';
import {
  Share2,
  Send,
  Copy,
  Check,
  Plus,
  Trash2,
  Printer,
  MessageSquare,
} from 'lucide-react';

interface ClientConnectTabProps {
  state: AppState;
  onSelectClient: (code: string) => void;
  onAddComm: (entry: ClientCommEntry) => void;
  onDeleteComm: (id: string) => void;
  onPrintTab: () => void;
}

export const ClientConnectTab: React.FC<ClientConnectTabProps> = ({
  state,
  onSelectClient,
  onAddComm,
  onDeleteComm,
  onPrintTab,
}) => {
  const { ui, deductors, records, firm } = state;
  const clientComms = state.clientComms || [];
  const today = todayISO();

  const targetCode = ui.client || deductors[0]?.code || '';
  const client = deductors.find((d) => d.code === targetCode);

  const [copied, setCopied] = useState(false);
  const [channel, setChannel] = useState<ClientCommEntry['channel']>('WhatsApp');
  const [subject, setSubject] = useState('Quarterly Compliance Status & Pending Action Pack');
  const [summaryText, setSummaryText] = useState('');

  // Consolidated multi-suite briefing for the selected client in current FY
  const generatedCompliancePack = useMemo(() => {
    if (!client) return 'Please add or select a Deductor/Client to generate a consolidated Compliance Pack.';

    const tdsFilings = records.filter((r) => r.fy === ui.fy && r.code === client.code);
    const tdsFiled = tdsFilings.filter((r) => r.status === 'Filed').length;
    const tdsPending = tdsFilings.filter((r) => r.status !== 'Filed' && r.status !== 'Not Applicable');

    const gstList = (state.gstReturns || []).filter((g) => g.fy === ui.fy && g.code === client.code);
    const gstFiled = gstList.filter((g) => g.status === 'Filed' || g.status === 'Nil Filed').length;

    const itrList = (state.itrFilings || []).filter((i) => i.fy === ui.fy && i.code === client.code);
    const openNotices = (state.notices || []).filter((n) => n.fy === ui.fy && n.code === client.code && n.status !== 'Resolved');
    const rocList = (state.rocFilings || []).filter((r) => r.fy === ui.fy && r.code === client.code);
    const docsReq = (state.documents || []).filter((d) => d.fy === ui.fy && d.code === client.code && d.status === 'Required');

    return `STATUTORY COMPLIANCE PACK – FY ${ui.fy}
Client: ${client.name || client.code} (Code: ${client.code})
TAN: ${client.tan || '—'} | PAN: ${client.pan || '—'}${client.gstin ? ` | GSTIN: ${client.gstin}` : ''}
Prepared by: ${firm.name || 'Practice Office'} on ${fmtD(today)}

1. TDS / TCS RETURNS: ${tdsFiled} of ${tdsFilings.length} Filed
${tdsPending.length > 0 ? tdsPending.map((p) => `   • Pending: ${p.q} ${p.form} (Due ${fmtD(p.due)})`).join('\n') : '   • All recorded TDS/TCS returns filed.'}

2. GST RETURNS: ${gstFiled} of ${gstList.length} Filed

3. INCOME TAX (ITR): ${itrList.length > 0 ? itrList.map((i) => `${i.itrForm} [${i.status}]`).join(', ') : 'No ITR entry logged'}

4. ROC / MCA FILINGS: ${rocList.length > 0 ? rocList.map((r) => `${r.form} [${r.status}]`).join(', ') : 'No ROC entry logged'}

5. OPEN NOTICES / DEMANDS: ${openNotices.length} active notice(s)
${openNotices.map((n) => `   • ${n.noticeType} (Ref: ${n.dinOrRef}) – Due ${fmtD(n.dueDate) || 'ASAP'}`).join('\n')}

6. PENDING CLIENT DOCUMENTS: ${docsReq.length} item(s)
${docsReq.map((d) => `   • ${d.category}: ${d.title}`).join('\n')}

Kindly share pending working papers/OTPs at your earliest convenience.

Warm regards,
${firm.name || 'Compliance Team'}`;
  }, [client, ui.fy, records, state, firm.name, today]);

  const visibleComms = clientComms.filter(
    (c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)
  );

  const handleLogPack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCode) return;
    onAddComm({
      id: uid(),
      code: targetCode,
      fy: ui.fy,
      date: today,
      channel,
      subject,
      summary: summaryText.trim() || generatedCompliancePack.split('\n').slice(0, 5).join(' | '),
      followUpDate: '',
      status: 'Sent / Logged',
    });
    setSummaryText('');
  };

  return (
    <div className="space-y-5">
      {/* Header Selector & Print */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0f2145] dark:text-[#f5d061] flex items-center justify-center">
            <Share2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
              Client Connect, Share Centre &amp; Dispatch Register
            </h2>
            <p className="text-[11px] text-slate-500">
              Generate unified TDS + GST + ITR + Audit + ROC status briefings and log client follow-ups.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={targetCode}
            onChange={(e) => onSelectClient(e.target.value)}
            className="bg-amber-50/70 border border-slate-300 rounded-md px-3 py-1.5 text-xs font-bold text-slate-900 cursor-pointer"
          >
            <option value="">Select Client</option>
            {deductors.map((d) => (
              <option key={d.code} value={d.code}>
                {dLabel(d)}
              </option>
            ))}
          </select>
          <button
            onClick={onPrintTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF Dispatch</span>
          </button>
        </div>
      </div>

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Consolidated Compliance Pack Builder */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
              1. Client Compliance Share Pack (FY {ui.fy})
            </h3>
            <button
              onClick={() => {
                navigator.clipboard.writeText(generatedCompliancePack);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5 text-[#d4af37]" />}
              <span>{copied ? 'Copied!' : 'Copy for WhatsApp / Email'}</span>
            </button>
          </div>
          <textarea
            readOnly
            rows={16}
            value={generatedCompliancePack}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg p-3 font-mono text-[11px] text-slate-900 focus:outline-none"
          />
        </div>

        {/* Right: Communication & Dispatch Log */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4">
          <div className="border-b border-slate-200 pb-2">
            <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              2. Client Communication &amp; Document Request Log
            </h3>
          </div>

          <form onSubmit={handleLogPack} className="space-y-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <select value={channel} onChange={(e) => setChannel(e.target.value as any)} className="bg-white border border-slate-300 rounded p-2 font-semibold">
                <option value="WhatsApp">WhatsApp</option>
                <option value="Email">Email</option>
                <option value="Phone Call">Phone Call</option>
                <option value="Client Meeting">Client Meeting</option>
                <option value="Portal Share">Portal Share</option>
              </select>
              <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="bg-white border border-slate-300 rounded p-2" />
            </div>
            <div className="flex gap-2">
              <input type="text" value={summaryText} onChange={(e) => setSummaryText(e.target.value)} placeholder="Notes / Client response / Pending docs requested..." className="flex-1 bg-white border border-slate-300 rounded p-2" />
              <button type="submit" disabled={!targetCode} className="inline-flex items-center gap-1 px-3.5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer disabled:opacity-50">
                <Send className="w-3.5 h-3.5" /><span>Log Dispatch</span>
              </button>
            </div>
          </form>

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 border-b border-slate-200 text-[11px]">
                <tr>
                  <th className="py-2 px-3">Date &amp; Channel</th>
                  <th className="py-2 px-3">Client</th>
                  <th className="py-2 px-3">Subject &amp; Summary</th>
                  <th className="py-2 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleComms.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-mono text-[11px]">{fmtD(c.date)}</div>
                      <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">{c.channel}</div>
                    </td>
                    <td className="py-2 px-3 font-bold">{c.code}</td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">{c.subject}</div>
                      <div className="text-[11px] text-slate-600 line-clamp-2">{c.summary}</div>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button onClick={() => onDeleteComm(c.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
                {visibleComms.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      No dispatches or communications logged for FY {ui.fy}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
