import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  MailCheck,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  AppState,
  ClientDocumentCompletenessStatus,
  ClientDocumentRequestDraft,
  ClientMaster,
} from '../../types';
import {
  buildClientDocumentRequestDraft,
  evaluateClientDocumentCompletenessMatrix,
} from '../../utils/documentDomainVerificationEngine';
import { uid } from '../../utils/tds';

interface ClientDocumentCompletenessPanelProps {
  state: AppState;
  actorName: string;
  initialClientCode?: string;
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onTriggerUploadForClient?: (clientCode: string) => void;
}

const STATUS_STYLE: Record<ClientDocumentCompletenessStatus, string> = {
  Approved: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  Analysed: 'border-blue-300 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200',
  Received: 'border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200',
  'Partially Readable': 'border-orange-300 bg-orange-50 text-orange-900 dark:bg-orange-950/40 dark:text-orange-200',
  'Needs Verification': 'border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  Missing: 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200',
  Required: 'border-slate-300 bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  Expired: 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200',
  Duplicated: 'border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  'Awaiting Clarification': 'border-orange-300 bg-orange-50 text-orange-900 dark:bg-orange-950/40 dark:text-orange-200',
  Pending: 'border-slate-300 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const ALL_STATUSES: ClientDocumentCompletenessStatus[] = [
  'Approved',
  'Analysed',
  'Received',
  'Partially Readable',
  'Needs Verification',
  'Awaiting Clarification',
  'Missing',
  'Required',
  'Duplicated',
  'Expired',
  'Pending',
];

export const ClientDocumentCompletenessPanel: React.FC<ClientDocumentCompletenessPanelProps> = ({
  state,
  actorName,
  initialClientCode,
  onMutateState,
  onTriggerUploadForClient,
}) => {
  const clients: ClientMaster[] = state.clients || [];
  const [selectedClientCode, setSelectedClientCode] = useState<string>(
    initialClientCode && initialClientCode !== 'ALL' && initialClientCode !== 'UNMAPPED'
      ? initialClientCode
      : state.ui.client || clients[0]?.code || ''
  );
  const [selectedFy, setSelectedFy] = useState<string>(state.ui.fy || '2025-26');
  const [statusFilter, setStatusFilter] = useState<ClientDocumentCompletenessStatus | 'ALL'>('ALL');
  const [activeDraft, setActiveDraft] = useState<ClientDocumentRequestDraft | null>(null);
  const [actionBanner, setActionBanner] = useState<string>('');

  const selectedClient = useMemo(
    () => clients.find((c) => c.code === selectedClientCode),
    [clients, selectedClientCode]
  );

  const matrix = useMemo(
    () =>
      evaluateClientDocumentCompletenessMatrix({
        client: selectedClient,
        state,
        fy: selectedFy,
      }),
    [selectedClient, state, selectedFy]
  );

  const filteredItems = useMemo(
    () =>
      statusFilter === 'ALL'
        ? matrix.items
        : matrix.items.filter((i) => i.status === statusFilter),
    [matrix.items, statusFilter]
  );

  const clientRequestHistory = useMemo(
    () =>
      (state.clientDocumentRequests || [])
        .filter((r) => !selectedClientCode || r.clientCode === selectedClientCode)
        .slice(0, 12),
    [state.clientDocumentRequests, selectedClientCode]
  );

  const handleGenerateDraft = () => {
    if (!selectedClient) return;
    const draft = buildClientDocumentRequestDraft({
      matrix,
      client: selectedClient,
      actorName,
    });
    setActiveDraft(draft);
    onMutateState(
      (prev) => ({
        ...prev,
        clientDocumentRequests: [draft, ...(prev.clientDocumentRequests || [])],
        auditLogs: [
          {
            id: uid(),
            timestamp: new Date().toISOString(),
            module: 'Documents',
            code: selectedClient.code,
            summary: `Generated client document request draft (${draft.missingItems.length} items) for ${selectedClient.code}`,
          },
          ...(prev.auditLogs || []),
        ],
      }),
      `Generated Document Request Draft for ${selectedClient.name}`
    );
    setActionBanner(
      `Draft ${draft.id} created in review state ("Draft Generated"). Review text and click Approve before dispatching.`
    );
  };

  const handleUpdateDraftStatus = (nextStatus: 'Approved by CA' | 'Dispatched', via?: 'Email' | 'Client Portal') => {
    if (!activeDraft) return;
    const now = new Date().toISOString();
    const updated: ClientDocumentRequestDraft = {
      ...activeDraft,
      status: nextStatus,
      ...(nextStatus === 'Approved by CA' ? { approvedBy: actorName, approvedAt: now } : {}),
      ...(nextStatus === 'Dispatched' ? { dispatchedVia: via || 'Email', dispatchedAt: now } : {}),
    };
    setActiveDraft(updated);
    onMutateState(
      (prev) => ({
        ...prev,
        clientDocumentRequests: (prev.clientDocumentRequests || []).some((r) => r.id === updated.id)
          ? (prev.clientDocumentRequests || []).map((r) => (r.id === updated.id ? updated : r))
          : [updated, ...(prev.clientDocumentRequests || [])],
        auditLogs: [
          {
            id: uid(),
            timestamp: now,
            module: 'Documents',
            code: updated.clientCode,
            summary: `Document Request ${updated.id} marked "${nextStatus}"${via ? ` via ${via}` : ''}`,
          },
          ...(prev.auditLogs || []),
        ],
      }),
      `Client Document Request ${updated.id}: ${nextStatus}`
    );
    setActionBanner(
      nextStatus === 'Approved by CA'
        ? `Draft approved by ${actorName}. Ready to record Email or Client Portal dispatch.`
        : `Dispatched logged via ${via || 'Email'} at ${new Date(now).toLocaleTimeString('en-IN')}.`
    );
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37]" />
              <span>Client Document Completeness Matrix &amp; Approval-Gated Requests</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Dynamically evaluates constitution &amp; income triggers (Form 16, AIS/26AS/168, Interest, Capital Gains, GST, TDS, Audit, ROC, Foreign FTC). Auto-recalculates whenever files are uploaded.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedClientCode}
              onChange={(e) => {
                setSelectedClientCode(e.target.value);
                setActiveDraft(null);
              }}
              aria-label="Select Client for Completeness Check"
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 font-semibold"
            >
              {clients.length === 0 ? (
                <option value="">No Clients Registered</option>
              ) : (
                clients.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name} ({c.constitution || c.category})
                  </option>
                ))
              )}
            </select>
            <select
              value={selectedFy}
              onChange={(e) => setSelectedFy(e.target.value)}
              aria-label="Select Financial Year"
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 font-mono font-semibold"
            >
              {['2026-27', '2025-26', '2024-25', '2023-24'].map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </select>
            {selectedClient && onTriggerUploadForClient && (
              <button
                type="button"
                onClick={() => onTriggerUploadForClient(selectedClient.code)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Client Files</span>
              </button>
            )}
            <button
              type="button"
              disabled={!selectedClient}
              onClick={handleGenerateDraft}
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <MailCheck className="w-3.5 h-3.5 text-[#d4af37]" />
              <span>Generate Request Draft</span>
            </button>
          </div>
        </div>

        {actionBanner && (
          <div className="px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionBanner}</span>
          </div>
        )}

        {/* 11-Status Summary Strip */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-[#0f2145] text-white border-[#0f2145]'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            All ({matrix.items.length})
          </button>
          {ALL_STATUSES.map((st) => {
            const count = matrix.countsByStatus[st] || 0;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(statusFilter === st ? 'ALL' : st)}
                className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer font-mono tabular-nums ${
                  statusFilter === st ? 'ring-2 ring-[#0f2145]' : ''
                } ${STATUS_STYLE[st]}`}
              >
                {st}: {count}
              </button>
            );
          })}
        </div>
      </div>

      {/* Checklist Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {filteredItems.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            <FileWarning className="w-7 h-7 mx-auto mb-2 text-slate-400" />
            <div className="font-semibold">
              {selectedClient ? 'No checklist rows match the active status filter.' : 'Select or create a Client Master record to compute completeness.'}
            </div>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2 px-3">Required Document</th>
                <th className="py-2 px-3">Suite</th>
                <th className="py-2 px-3">Necessity</th>
                <th className="py-2 px-3">Completeness Status</th>
                <th className="py-2 px-3">Trigger &amp; Source Basis</th>
                <th className="py-2 px-3 text-right font-mono">Linked Docs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-[11.5px]">
              {filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">
                    {item.documentType}
                  </td>
                  <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{item.suite}</td>
                  <td className="py-2 px-3">
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                        item.necessity === 'Mandatory'
                          ? 'border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                          : 'border-slate-300 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {item.necessity}
                    </span>
                  </td>
                  <td className="py-2 px-3">
                    <span className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${STATUS_STYLE[item.status]}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{item.triggerReason}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                    {item.linkedDocIds.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Approval-Gated Draft Editor */}
      {activeDraft && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-300 dark:border-amber-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37]" />
                <span>Approval-Gated Client Document Request ({activeDraft.id})</span>
              </div>
              <div className="text-[11px] text-slate-500">
                Status: <strong>{activeDraft.status}</strong> · Never auto-sent without CA approval.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeDraft.status === 'Draft Generated' && (
                <button
                  type="button"
                  onClick={() => handleUpdateDraftStatus('Approved by CA')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                >
                  Approve Draft
                </button>
              )}
              {activeDraft.status === 'Approved by CA' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleUpdateDraftStatus('Dispatched', 'Email')}
                    className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Mark Sent via Email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateDraftStatus('Dispatched', 'Client Portal')}
                    className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#6e0f2c] text-white font-bold cursor-pointer"
                  >
                    Publish to Client Portal
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Recipient Email</span>
              <input
                type="email"
                value={activeDraft.recipientEmail}
                onChange={(e) =>
                  setActiveDraft((d) => (d ? { ...d, recipientEmail: e.target.value } : null))
                }
                placeholder="client@example.com"
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Subject</span>
              <input
                type="text"
                value={activeDraft.subject}
                onChange={(e) =>
                  setActiveDraft((d) => (d ? { ...d, subject: e.target.value } : null))
                }
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 font-semibold"
              />
            </label>
          </div>
          <textarea
            rows={7}
            value={activeDraft.bodyText}
            onChange={(e) =>
              setActiveDraft((d) => (d ? { ...d, bodyText: e.target.value } : null))
            }
            className="w-full border border-slate-300 dark:border-slate-700 rounded-lg p-3 bg-slate-50 dark:bg-slate-950 font-mono text-[11px]"
          />
        </div>
      )}

      {/* Logged Request History */}
      {clientRequestHistory.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <div className="font-bold text-slate-900 dark:text-slate-100">
            Saved Client Document Request Log ({clientRequestHistory.length})
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {clientRequestHistory.map((req) => (
              <div key={req.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div>
                  <span className="font-mono font-bold">{req.id}</span> ·{' '}
                  <span className="font-semibold">{req.subject}</span>
                  <div className="text-slate-500">
                    {req.missingItems.length} items · Created {new Date(req.createdAt).toLocaleString('en-IN')} by {req.createdBy}
                    {req.approvedBy ? ` · Approved by ${req.approvedBy}` : ''}
                    {req.dispatchedVia ? ` · Sent via ${req.dispatchedVia}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-bold">
                    {req.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDraft(req)}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
