import React, { useMemo, useState } from 'react';
import {
  NoticeReplyDraftResult,
  aiGenerateNoticeReplyDraft,
} from '../utils/sync';
import { getAuraCardProps } from '../utils/aura3d';
import { Bot, CheckCircle2, Copy, Download, FileText, Loader2, Save, Sparkles } from 'lucide-react';

export interface NoticeQuickPickItem {
  id: string;
  reference: string;
  sectionOrForm: string;
  demandAmount: number;
  issueDate?: string;
  dueDate?: string;
  summary: string;
  taxId?: string;
}

interface StatutoryNoticeAiReplyPanelProps {
  suite: 'GST' | 'Income Tax';
  clientName: string;
  taxId?: string;
  fy: string;
  notices: NoticeQuickPickItem[];
  onSaveDraftReply?: (noticeId: string | null, draftText: string) => void;
}

const GST_CATEGORIES = [
  'DRC-01 Show Cause Notice (Sec 73 / 74)',
  'ASMT-10 Return Scrutiny & Discrepancy',
  'GSTR-2B vs GSTR-3B ITC Mismatch (Sec 16(2)(aa) / Rule 36(4))',
  'Blocked ITC u/s 17(5) / Supplier Non-Filing Sec 16(2)(c)',
  'GSTR-1 vs GSTR-3B Output Liability Difference',
  'E-Way Bill / Sec 129 Detention & Penalty',
  'DRC-01A Intimation Before SCN',
];

const IT_CATEGORIES = [
  'Sec 143(1) Prima-Facie Adjustment Intimation',
  'Sec 142(1) Preliminary Scrutiny Inquiry',
  'Sec 143(2) Complete / Limited Scrutiny Notice',
  'Sec 148 / 148A Reassessment Show Cause Notice',
  'Sec 139(9) Defective Return Notice',
  'Sec 156 Demand / 245 Refund Adjustment Response',
  'Sec 270A / 271B Penalty Initiation Notice',
];

const TONES: Array<'Formal Legal' | 'Concise Factual' | 'Pre-Litigation Appeal'> = [
  'Formal Legal',
  'Concise Factual',
  'Pre-Litigation Appeal',
];

export const StatutoryNoticeAiReplyPanel: React.FC<StatutoryNoticeAiReplyPanelProps> = ({
  suite,
  clientName,
  taxId,
  fy,
  notices,
  onSaveDraftReply,
}) => {
  const categories = useMemo(() => (suite === 'GST' ? GST_CATEGORIES : IT_CATEGORIES), [suite]);
  const [selectedNoticeId, setSelectedNoticeId] = useState<string>('');
  const [category, setCategory] = useState<string>(categories[0]);
  const [noticeRef, setNoticeRef] = useState<string>('');
  const [demandAmount, setDemandAmount] = useState<number>(0);
  const [issueDate, setIssueDate] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>('');
  const [tone, setTone] = useState<'Formal Legal' | 'Concise Factual' | 'Pre-Litigation Appeal'>('Formal Legal');
  const [noticeDetails, setNoticeDetails] = useState<string>('');
  const [reconciliationFacts, setReconciliationFacts] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [draft, setDraft] = useState<NoticeReplyDraftResult | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const handlePickNotice = (id: string) => {
    setSelectedNoticeId(id);
    const n = notices.find((item) => item.id === id);
    if (!n) return;
    setNoticeRef(n.reference);
    setDemandAmount(n.demandAmount || 0);
    setIssueDate(n.issueDate || '');
    setDueDate(n.dueDate || '');
    setNoticeDetails(n.summary);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeDetails.trim()) {
      setError('Enter the notice allegations or select an existing notice before generating a legal draft.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await aiGenerateNoticeReplyDraft({
        suite,
        category,
        noticeRef: noticeRef.trim() || `${suite === 'GST' ? 'DRC-01' : 'DIN'}/${fy}/001`,
        clientName,
        taxId,
        fy,
        demandAmount: Number(demandAmount) || 0,
        issueDate: issueDate || undefined,
        dueDate: dueDate || undefined,
        noticeDetails: noticeDetails.trim(),
        reconciliationFacts: reconciliationFacts.trim() || undefined,
        tone,
      });
      if (!res.success) {
        setError(res.error || 'Failed to generate reply draft.');
        setDraft(null);
      } else {
        setDraft(res);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to generate statutory draft reply.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!draft?.fullFormattedDraftText) return;
    await navigator.clipboard.writeText(draft.fullFormattedDraftText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadTxt = () => {
    if (!draft?.fullFormattedDraftText) return;
    const blob = new Blob([draft.fullFormattedDraftText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${suite.replace(/\s+/g, '_')}_Reply_Draft_${noticeRef || fy}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      {...getAuraCardProps(2, -2)}
      className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#881337] p-5 shadow-xs space-y-4 text-xs"
    >
      <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
            AI Statutory Notice Draft Reply Generator ({suite})
          </h3>
          <p className="text-slate-500 dark:text-slate-400">
            Select a notice category, auto-populate logged {suite} notice particulars, and generate structured legal submissions.
          </p>
        </div>
        {notices.length > 0 && (
          <select
            value={selectedNoticeId}
            onChange={(e) => handlePickNotice(e.target.value)}
            className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold max-w-xs"
          >
            <option value="">-- Populate from Logged Notice --</option>
            {notices.map((n) => (
              <option key={n.id} value={n.id}>
                {n.reference} · {n.sectionOrForm} (₹{Number(n.demandAmount || 0).toLocaleString('en-IN')})
              </option>
            ))}
          </select>
        )}
      </div>

      <form onSubmit={handleGenerate} className="aura-card-content space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1 lg:col-span-2">
            <span className="font-bold">Notice Category *</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold">Notice Reference / DIN</span>
            <input
              value={noticeRef}
              onChange={(e) => setNoticeRef(e.target.value)}
              placeholder={suite === 'GST' ? 'ZA270326...' : 'ITBA/AST/S/...'}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold">Demand / Disputed Amount (₹)</span>
            <input
              type="number"
              min={0}
              value={demandAmount}
              onChange={(e) => setDemandAmount(Math.max(0, Number(e.target.value) || 0))}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono tabular-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-bold">Allegation / Notice Particulars *</span>
            <textarea
              rows={3}
              required
              value={noticeDetails}
              onChange={(e) => setNoticeDetails(e.target.value)}
              placeholder="Paste notice summary, alleged tax/ITC discrepancy, or statutory grounds..."
              className="border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 bg-white dark:bg-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold">Supporting Reconciliation Facts (Optional)</span>
            <textarea
              rows={3}
              value={reconciliationFacts}
              onChange={(e) => setReconciliationFacts(e.target.value)}
              placeholder="e.g. GSTR-2B matched vendor invoices, bank UTRs, Form 26AS/AIS reconciliation..."
              className="border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 bg-white dark:bg-slate-900"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-slate-600 dark:text-slate-300 mr-1">Drafting Tone:</span>
            {TONES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTone(t)}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                  tone === t
                    ? 'bg-[#0f2145] text-white'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#f5d061]" />}
            <span>{loading ? 'Drafting Reply...' : 'Generate Legal Reply Draft'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-300 text-rose-800 dark:text-rose-200 font-semibold">
          {error}
        </div>
      )}

      {draft && draft.success && (
        <div className="aura-card-content p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="font-black text-sm text-[#0f2145] dark:text-[#f5d061]">{draft.subjectLine}</div>
              <div className="text-[11px] text-slate-500">
                {draft.statutoryAuthority} · Ref: {draft.noticeReference}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Letter'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .txt</span>
              </button>
              {onSaveDraftReply && draft.fullFormattedDraftText && (
                <button
                  type="button"
                  onClick={() => onSaveDraftReply(selectedNoticeId || null, draft.fullFormattedDraftText || '')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Attach to Notice</span>
                </button>
              )}
            </div>
          </div>

          {draft.executiveStandpoint && (
            <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061] mb-1">Executive Legal Standpoint</div>
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{draft.executiveStandpoint}</p>
            </div>
          )}

          {Array.isArray(draft.pointWiseLegalSubmissions) && draft.pointWiseLegalSubmissions.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">Point-Wise Statutory Submissions</div>
              {draft.pointWiseLegalSubmissions.map((pt, i) => (
                <div key={i} className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-white">
                    {i + 1}. {pt.groundTitle} <span className="font-mono text-[11px] text-[#881337] dark:text-[#f5d061]">({pt.legalProvision})</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{pt.submissionBody}</p>
                </div>
              ))}
            </div>
          )}

          {draft.prayerForRelief && (
            <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-emerald-700 dark:text-emerald-400 mb-1">Prayer for Relief</div>
              <p className="text-slate-700 dark:text-slate-200">{draft.prayerForRelief}</p>
            </div>
          )}

          {draft.fullFormattedDraftText && (
            <details className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <summary className="font-bold cursor-pointer flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" /> View Complete Printable Draft Letter
              </summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed max-h-72 overflow-auto">
                {draft.fullFormattedDraftText}
              </pre>
            </details>
          )}
        </div>
      )}
    </div>
  );
};
