import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AppUser,
  SupportRequestRecord,
  SupportRequestStatus,
} from '../types';
import {
  fetchAdminSupportRequests,
  saveAdminSupportConfig,
  updateAdminSupportRequest,
} from '../utils/sync';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  LifeBuoy,
  Lock,
  Monitor,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';
import { InbuiltScreenShareRoom } from './InbuiltScreenShareRoom';

interface AdminSupportPanelProps {
  currentUser: AppUser | null;
  staffUsers?: AppUser[];
  onNotify?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onSummaryUpdated?: () => void;
}

const ALL_STATUSES: SupportRequestStatus[] = [
  'REQUEST SUBMITTED',
  'PENDING REVIEW',
  'SESSION SCHEDULED',
  'IN PROGRESS',
  'COMPLETED',
  'CANCELLED',
];

function badgeClass(status: SupportRequestStatus): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'SESSION SCHEDULED':
    case 'IN PROGRESS':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'PENDING REVIEW':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'CANCELLED':
      return 'bg-slate-100 text-slate-600 border-slate-300';
    default:
      return 'bg-[#fff1f2] text-[#881337] border-[#fecdd3]';
  }
}

export const AdminSupportPanel: React.FC<AdminSupportPanelProps> = ({
  currentUser,
  staffUsers = [],
  onNotify,
  onSummaryUpdated,
}) => {
  const isAdmin =
    currentUser?.role === 'Admin' ||
    currentUser?.role === 'Super Admin' ||
    currentUser?.roleCategory === 'Admin' ||
    currentUser?.roleCategory === 'Super Admin';
  const [loading, setLoading] = useState(false);
  const [requests, setRequests] = useState<SupportRequestRecord[]>([]);
  const [teamsUrlInput, setTeamsUrlInput] = useState('');
  const [supportHoursInput, setSupportHoursInput] = useState('Mon–Sat · 10:00 AM to 6:30 PM IST');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedReq, setSelectedReq] = useState<SupportRequestRecord | null>(null);

  // Edit drawer state
  const [editStatus, setEditStatus] = useState<SupportRequestStatus>('REQUEST SUBMITTED');
  const [editAssignedTo, setEditAssignedTo] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editMeetingUrl, setEditMeetingUrl] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inbuiltRtcOpen, setInbuiltRtcOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    const res = await fetchAdminSupportRequests();
    if (res.success) {
      setRequests(res.requests || []);
      if (res.config) {
        setTeamsUrlInput(res.config.teamsMeetingUrl || '');
        setSupportHoursInput(res.config.supportHours || 'Mon–Sat · 10:00 AM to 6:30 PM IST');
      }
    } else if (res.error) {
      onNotify?.(res.error, 'error');
    }
    setLoading(false);
  }, [isAdmin, onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOpenDetails = (req: SupportRequestRecord) => {
    setSelectedReq(req);
    setEditStatus(req.status);
    setEditAssignedTo(req.assignedTo || '');
    setEditDate(req.preferredDate || '');
    setEditTime(req.preferredTime || '');
    setEditMeetingUrl(req.meetingUrl || teamsUrlInput || '');
    setEditNotes(req.internalNotes || '');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    setSavingConfig(true);
    try {
      const res = await saveAdminSupportConfig({
        teamsMeetingUrl: teamsUrlInput.trim(),
        supportHours: supportHoursInput.trim(),
      });
      if (!res.success) {
        setConfigError(res.error || 'Failed to save configuration.');
        return;
      }
      onNotify?.(res.message || 'Teams & support settings updated.', 'success');
      void loadData();
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveRequestUpdate = async (overridePatch?: Partial<{
    status: SupportRequestStatus;
    assignedTo: string;
    preferredDate: string;
    preferredTime: string;
    meetingUrl: string;
    internalNotes: string;
  }>) => {
    if (!selectedReq) return;
    setSavingUpdate(true);
    try {
      const res = await updateAdminSupportRequest(selectedReq.id, {
        status: overridePatch?.status ?? editStatus,
        assignedTo: overridePatch?.assignedTo ?? editAssignedTo,
        preferredDate: overridePatch?.preferredDate ?? editDate,
        preferredTime: overridePatch?.preferredTime ?? editTime,
        meetingUrl: overridePatch?.meetingUrl ?? editMeetingUrl,
        internalNotes: overridePatch?.internalNotes ?? editNotes,
      });
      if (!res.success || !res.request) {
        onNotify?.(res.error || 'Failed to update support request.', 'error');
        return;
      }
      setRequests((prev) => prev.map((r) => (r.id === res.request!.id ? res.request! : r)));
      setSelectedReq(res.request);
      setEditStatus(res.request.status);
      onNotify?.(res.message || 'Support request updated.', 'success');
      onSummaryUpdated?.();
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleQuickAction = async (
    req: SupportRequestRecord,
    status: SupportRequestStatus
  ) => {
    const res = await updateAdminSupportRequest(req.id, { status });
    if (res.success && res.request) {
      setRequests((prev) => prev.map((r) => (r.id === res.request!.id ? res.request! : r)));
      if (selectedReq?.id === req.id) {
        setSelectedReq(res.request);
        setEditStatus(res.request.status);
      }
      onNotify?.(res.message || `Status updated to ${status}`, 'success');
      onSummaryUpdated?.();
    } else if (res.error) {
      onNotify?.(res.error, 'error');
    }
  };

  const copyText = async (key: string, txt: string) => {
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
      onNotify?.('Copied to clipboard.', 'info');
    } catch {
      // ignore
    }
  };

  const filteredRequests = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return [
        r.requestNumber,
        r.clientName,
        r.contactPerson,
        r.email,
        r.mobile,
        r.preferredMethod,
        r.subject,
        r.assignedTo || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [requests, searchQ, statusFilter]);

  if (!isAdmin) {
    return (
      <div className="rounded-xl bg-white border border-rose-200 p-6 text-center space-y-2 text-xs">
        <Lock className="w-7 h-7 text-[#881337] mx-auto" />
        <div className="text-sm font-black text-slate-900">
          Administrator Access Required
        </div>
        <p className="text-slate-600 max-w-md mx-auto">
          Internal client support records, contact details, scheduling controls, and confidential support notes are strictly restricted to Practice Administrators.
        </p>
      </div>
    );
  }

  const publicUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/support` : '/support';

  return (
    <div className="space-y-5 text-xs text-slate-800">
      {/* 1. Teams & Public Support URL Configuration Card */}
      <form
        onSubmit={handleSaveConfig}
        className="rounded-xl bg-white border border-slate-200 border-t-2 border-t-[#881337] p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Video className="w-4 h-4 text-[#881337]" />
              <span>Microsoft Teams &amp; Public Client Support Configuration</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Configure a verified HTTPS Microsoft Teams meeting link (leave blank if scheduling case-by-case). Never stores fake links.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setInbuiltRtcOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Launch Inbuilt Screen Share Room</span>
            </button>
            <button
              type="button"
              onClick={() => void copyText('pubSupport', publicUrl)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 font-bold text-slate-700 cursor-pointer"
            >
              {copiedKey === 'pubSupport' ? (
                <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>Copy Public URL (/support)</span>
            </button>
          </div>
        </div>

        {configError && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{configError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="md:col-span-2 flex flex-col gap-1">
            <span className="font-semibold text-slate-700">
              Microsoft Teams Meeting URL (Must be HTTPS · Optional)
            </span>
            <input
              type="url"
              value={teamsUrlInput}
              onChange={(e) => setTeamsUrlInput(e.target.value)}
              placeholder="https://teams.microsoft.com/l/meetup-join/..."
              className="border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#881337]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-700">Displayed Support Hours</span>
            <input
              type="text"
              value={supportHoursInput}
              onChange={(e) => setSupportHoursInput(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#881337]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            <span>
              Public `/support` endpoint exposes ONLY Teams join capability when configured and hides all internal records &amp; notes.
            </span>
          </span>
          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingConfig ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </form>

      {/* 2. Support Requests Register */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-[#881337]" />
            <h3 className="text-sm font-black text-slate-900">
              Administrator Support Requests Register ({filteredRequests.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search Ticket #, Client, Method..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#881337]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold text-xs"
            >
              <option value="ALL">All Statuses</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
              <tr>
                <th className="py-2.5 px-3">Request # &amp; Submitted</th>
                <th className="py-2.5 px-3">Client &amp; Contact</th>
                <th className="py-2.5 px-3">Platform &amp; Source</th>
                <th className="py-2.5 px-3">Issue / Subject</th>
                <th className="py-2.5 px-3">Preferred Schedule</th>
                <th className="py-2.5 px-3">Assigned / Link</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRequests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-mono font-black text-[#881337]">{r.requestNumber}</div>
                    <div className="text-[10.5px] text-slate-500 font-mono">
                      {new Date(r.createdAt).toLocaleString()}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-900">
                      {r.clientName}
                      {r.clientCode ? ` (${r.clientCode})` : ''}
                    </div>
                    <div className="text-[11px] text-slate-600">{r.contactPerson}</div>
                    <div className="text-[10.5px] font-mono text-slate-500">
                      {r.email || '—'} · {r.mobile || '—'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-bold text-slate-800">{r.preferredMethod}</div>
                    <div className="text-[10.5px] text-slate-500">{r.source}</div>
                    {r.remoteIdHint && (
                      <div className="text-[10.5px] font-mono text-slate-500">
                        ID: {r.remoteIdHint}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 max-w-[260px]">
                    <div className="font-semibold text-slate-900">{r.subject}</div>
                    {r.description && (
                      <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                        {r.description}
                      </div>
                    )}
                    {r.internalNotes && (
                      <div className="text-[10.5px] text-[#881337] mt-1 font-medium truncate">
                        Note: {r.internalNotes}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px]">
                    <div>{r.preferredDate || 'Flexible'}</div>
                    <div className="text-slate-500">{r.preferredTime || 'Anytime'}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-800">
                      {r.assignedTo || <span className="text-slate-400">Unassigned</span>}
                    </div>
                    {r.meetingUrl && (
                      <button
                        type="button"
                        onClick={() => void copyText(`link-${r.id}`, r.meetingUrl!)}
                        className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-[#881337] hover:underline cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Meeting Link</span>
                      </button>
                    )}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-bold ${badgeClass(
                        r.status
                      )}`}
                    >
                      {r.status}
                    </span>
                    <div className="text-[10px] text-slate-500 mt-1">Priority: {r.priority}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => handleOpenDetails(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#881337] text-white font-bold text-[11px] cursor-pointer hover:bg-[#9f1239]"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Manage</span>
                    </button>
                    {r.status !== 'COMPLETED' && r.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => void handleQuickAction(r, 'COMPLETED')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 font-bold text-[11px] cursor-pointer hover:bg-emerald-100"
                        title="Mark Completed"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filteredRequests.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    {loading
                      ? 'Loading support requests...'
                      : 'No support requests match the selected filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Request Manage / Assign / Schedule / Notes Modal */}
      {selectedReq && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setSelectedReq(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl max-w-2xl w-full flex flex-col"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Manage Support Request · {selectedReq.requestNumber}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {selectedReq.clientName} · {selectedReq.preferredMethod} · Submitted{' '}
                  {new Date(selectedReq.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReq(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
                <div className="font-bold text-slate-900">{selectedReq.subject}</div>
                <p className="text-slate-600 leading-relaxed">
                  {selectedReq.description || 'No additional description provided.'}
                </p>
                <div className="text-[11px] text-slate-500 pt-1">
                  Contact: <strong>{selectedReq.contactPerson}</strong> ·{' '}
                  {selectedReq.email || '—'} · {selectedReq.mobile || '—'}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Status</span>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as SupportRequestStatus)}
                    className="border border-slate-300 rounded-lg px-3 py-2 font-bold"
                  >
                    {ALL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Assign Specialist</span>
                  <input
                    type="text"
                    list="support-staff-list"
                    value={editAssignedTo}
                    onChange={(e) => setEditAssignedTo(e.target.value)}
                    placeholder="Select or type staff name"
                    className="border border-slate-300 rounded-lg px-3 py-2"
                  />
                  <datalist id="support-staff-list">
                    {staffUsers.map((u) => (
                      <option key={u.id} value={u.name} />
                    ))}
                  </datalist>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Scheduled / Preferred Date</span>
                  <input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="border border-slate-300 rounded-lg px-3 py-2"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Scheduled / Preferred Time</span>
                  <input
                    type="time"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className="border border-slate-300 rounded-lg px-3 py-2"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">
                  Meeting Link (Optional HTTPS URL — Shared on Status Tracker when Scheduled/In Progress)
                </span>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="url"
                    value={editMeetingUrl}
                    onChange={(e) => setEditMeetingUrl(e.target.value)}
                    placeholder="https://teams.microsoft.com/... or inbuilt room link"
                    className="flex-1 border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setInbuiltRtcOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Inbuilt Share Room</span>
                  </button>
                  {editMeetingUrl && (
                    <button
                      type="button"
                      onClick={() => void copyText('modalMeeting', editMeetingUrl)}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold cursor-pointer"
                    >
                      Copy
                    </button>
                  )}
                </div>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">
                  Internal Staff Notes (Admin-Only · Never Exposed to Public URL Visitors)
                </span>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Resolution notes, follow-up items, client verification details..."
                  className="border border-slate-300 rounded-lg px-3 py-2"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={savingUpdate}
                    onClick={() => void handleSaveRequestUpdate({ status: 'SESSION SCHEDULED' })}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-bold cursor-pointer"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Schedule</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingUpdate}
                    onClick={() => void handleSaveRequestUpdate({ status: 'COMPLETED' })}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Completed</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingUpdate}
                    onClick={() => void handleSaveRequestUpdate({ status: 'CANCELLED' })}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold cursor-pointer"
                  >
                    <span>Cancel Request</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={savingUpdate}
                  onClick={() => void handleSaveRequestUpdate()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingUpdate ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Inbuilt WebRTC Screen Sharing Room Modal */}
      {inbuiltRtcOpen && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          onClick={() => setInbuiltRtcOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full rounded-xl shadow-2xl"
          >
            <InbuiltScreenShareRoom
              defaultName={currentUser?.name || 'Practice Administrator'}
              defaultSubject={
                selectedReq
                  ? `${selectedReq.requestNumber}: ${selectedReq.subject}`
                  : 'CA Practice Screen-Share Consultation'
              }
              defaultClientCode={selectedReq?.clientCode || ''}
              defaultRequestNumber={selectedReq?.requestNumber || ''}
              isFirmStaff={true}
              onRoomCreated={(rid, inviteUrl) => {
                if (selectedReq) {
                  setEditMeetingUrl(inviteUrl);
                }
                onNotify?.(`Inbuilt Screen-Share Room ${rid} ready. Copy Client Join Link to invite participant.`, 'success');
              }}
              onClose={() => setInbuiltRtcOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
