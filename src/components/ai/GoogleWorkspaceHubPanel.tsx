import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  LogOut,
  Presentation,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { auth } from '../../firebase';
import type { AppState } from '../../types';
import {
  connectGoogleWorkspaceViaPopup,
  disconnectGmailFirebaseSession,
  getActiveWorkspaceSessionInfo,
} from '../../utils/emailClientConnectors';
import { GoogleSignInMaterialButton } from '../accounting/GoogleSheetsWorkbenchPanel';
import {
  buildCaClientSlideDeckRequests,
  buildClientAuditSummaryFileText,
  buildStatutoryDueEventsForClient,
  createCaClientReviewPresentation,
  createCalendarEvent,
  createDriveFolder,
  createMeetSpace,
  deleteCalendarEvent,
  extractPresentationId,
  getPresentation,
  type GoogleCalendarEventItem,
  type GoogleDriveFileItem,
  type GoogleMeetConferenceRecord,
  type GoogleMeetSpaceInfo,
  type GoogleSlidesPresentationMeta,
  listCalendarEvents,
  listDriveFiles,
  listRecentConferenceRecords,
  trashDriveFile,
  uploadDriveFile,
} from '../../utils/googleWorkspaceSuiteEngine';

export type WorkspaceHubToolTab = 'drive' | 'calendar' | 'meet' | 'slides';

interface GoogleWorkspaceHubPanelProps {
  state: AppState;
  clientCode: string;
  fy: string;
  initialTool?: WorkspaceHubToolTab;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

type PendingWorkspaceConfirm =
  | { kind: 'drive_create_folder'; name: string }
  | { kind: 'drive_upload_pack'; fileName: string; mimeType: string; content: string }
  | { kind: 'drive_upload_local'; file: File }
  | { kind: 'drive_trash'; file: GoogleDriveFileItem }
  | {
      kind: 'calendar_create';
      summary: string;
      description: string;
      startIso: string;
      endIso: string;
      attendees: string[];
      attachGoogleMeet: boolean;
    }
  | { kind: 'calendar_delete'; event: GoogleCalendarEventItem }
  | { kind: 'meet_create'; accessType: 'OPEN' | 'TRUSTED' | 'RESTRICTED' }
  | { kind: 'slides_create'; title: string; slideCount: number };

export const GoogleWorkspaceHubPanel: React.FC<GoogleWorkspaceHubPanelProps> = ({
  state,
  clientCode,
  fy,
  initialTool = 'drive',
  onNotify,
}) => {
  const [toolTab, setToolTab] = useState<WorkspaceHubToolTab>(initialTool);
  const [session, setSession] = useState(() => getActiveWorkspaceSessionInfo());
  const [signingIn, setSigningIn] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingWorkspaceConfirm | null>(null);

  // Google Drive State
  const [driveQuery, setDriveQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFileItem[]>([]);
  const [newFolderName, setNewFolderName] = useState(
    () => `CA360 ${clientCode || 'Firm'} — FY ${fy}`
  );
  const localFileInputRef = useRef<HTMLInputElement>(null);

  // Google Calendar State
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [evSummary, setEvSummary] = useState(
    () => `CA360 Client Compliance Review (${clientCode || 'Firm'} · FY ${fy})`
  );
  const [evDate, setEvDate] = useState(() => new Date(Date.now() + 86400_000).toISOString().slice(0, 10));
  const [evTime, setEvTime] = useState('11:00');
  const [evAttendees, setEvAttendees] = useState('');
  const [evAttachMeet, setEvAttachMeet] = useState(true);

  // Google Meet State
  const [meetAccessType, setMeetAccessType] = useState<'OPEN' | 'TRUSTED' | 'RESTRICTED'>('TRUSTED');
  const [createdMeetSpace, setCreatedMeetSpace] = useState<GoogleMeetSpaceInfo | null>(null);
  const [conferenceRecords, setConferenceRecords] = useState<GoogleMeetConferenceRecord[]>([]);

  // Google Slides State
  const [deckUrlOrId, setDeckUrlOrId] = useState('');
  const [newDeckTitle, setNewDeckTitle] = useState(
    () => `CA360 Audit & Tax Review — ${clientCode || 'Firm'} (FY ${fy})`
  );
  const [activeDeck, setActiveDeck] = useState<GoogleSlidesPresentationMeta | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, () => {
      setSession(getActiveWorkspaceSessionInfo());
    });
    return () => unsub();
  }, []);

  const needsAuth = !session?.accessToken;

  const clientDueEvents = useMemo(
    () => buildStatutoryDueEventsForClient(state, clientCode, fy),
    [state, clientCode, fy]
  );

  const deckPreviewBlueprint = useMemo(
    () => buildCaClientSlideDeckRequests(state, clientCode, fy),
    [state, clientCode, fy]
  );

  const handleSignIn = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    const res = await connectGoogleWorkspaceViaPopup('all');
    setSigningIn(false);
    if (!res.ok || !res.accessToken) {
      setErrorMsg(res.error || 'Google Workspace sign-in did not complete.');
      onNotify?.(res.error || 'Google Workspace sign-in cancelled or failed.', 'warning');
      return;
    }
    setSession(getActiveWorkspaceSessionInfo());
    onNotify?.(`Connected Google Workspace as ${res.email}.`, 'success');
  };

  const handleSignOut = async () => {
    await disconnectGmailFirebaseSession();
    setSession(null);
    setDriveFiles([]);
    setCalendarEvents([]);
    setConferenceRecords([]);
    setCreatedMeetSpace(null);
    setActiveDeck(null);
    onNotify?.('Signed out of Google Workspace cleanly.', 'info');
  };

  const refreshDrive = async () => {
    if (!session?.accessToken) return;
    setBusyAction('drive-list');
    setErrorMsg(null);
    try {
      const files = await listDriveFiles(session.accessToken, { searchQuery: driveQuery });
      setDriveFiles(files);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed loading Google Drive files.');
    } finally {
      setBusyAction(null);
    }
  };

  const refreshCalendar = async () => {
    if (!session?.accessToken) return;
    setBusyAction('cal-list');
    setErrorMsg(null);
    try {
      const events = await listCalendarEvents(session.accessToken);
      setCalendarEvents(events);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed loading Google Calendar events.');
    } finally {
      setBusyAction(null);
    }
  };

  const refreshMeetHistory = async () => {
    if (!session?.accessToken) return;
    setBusyAction('meet-list');
    setErrorMsg(null);
    try {
      const recs = await listRecentConferenceRecords(session.accessToken);
      setConferenceRecords(recs);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed loading Meet conference history.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadSlidesDeck = async () => {
    if (!session?.accessToken) return;
    const pid = extractPresentationId(deckUrlOrId);
    if (!pid) {
      setErrorMsg('Enter a valid Google Slides URL or Presentation ID.');
      return;
    }
    setBusyAction('slides-load');
    setErrorMsg(null);
    try {
      const deck = await getPresentation(session.accessToken, pid);
      setActiveDeck(deck);
      onNotify?.(`Loaded presentation "${deck.title}" (${deck.slides.length} slide(s)).`, 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed loading Google Slides presentation.');
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction || !session?.accessToken) return;
    const act = confirmAction;
    setConfirmAction(null);
    setBusyAction('mutate');
    setErrorMsg(null);
    try {
      if (act.kind === 'drive_create_folder') {
        const folder = await createDriveFolder(session.accessToken, act.name);
        onNotify?.(`Created Drive folder "${folder.name}".`, 'success');
        await refreshDrive();
      } else if (act.kind === 'drive_upload_pack') {
        const uploaded = await uploadDriveFile(session.accessToken, {
          name: act.fileName,
          content: act.content,
          mimeType: act.mimeType,
        });
        onNotify?.(`Uploaded "${uploaded.name}" to Google Drive.`, 'success');
        await refreshDrive();
      } else if (act.kind === 'drive_upload_local') {
        const uploaded = await uploadDriveFile(session.accessToken, {
          name: act.file.name,
          content: act.file,
          mimeType: act.file.type || 'application/octet-stream',
        });
        onNotify?.(`Uploaded "${uploaded.name}" to Google Drive.`, 'success');
        await refreshDrive();
      } else if (act.kind === 'drive_trash') {
        await trashDriveFile(session.accessToken, act.file.id);
        onNotify?.(`Moved "${act.file.name}" to Google Drive Trash.`, 'info');
        await refreshDrive();
      } else if (act.kind === 'calendar_create') {
        const created = await createCalendarEvent(session.accessToken, {
          summary: act.summary,
          description: act.description,
          startIso: act.startIso,
          endIso: act.endIso,
          attendeeEmails: act.attendees,
          attachGoogleMeet: act.attachGoogleMeet,
        });
        onNotify?.(
          created.hangoutLink
            ? `Scheduled "${created.summary}" with Google Meet link.`
            : `Scheduled "${created.summary}" on Google Calendar.`,
          'success'
        );
        await refreshCalendar();
      } else if (act.kind === 'calendar_delete') {
        await deleteCalendarEvent(session.accessToken, act.event.id);
        onNotify?.(`Deleted event "${act.event.summary}".`, 'info');
        await refreshCalendar();
      } else if (act.kind === 'meet_create') {
        const space = await createMeetSpace(session.accessToken, act.accessType);
        setCreatedMeetSpace(space);
        onNotify?.(`Created Google Meet room (${space.meetingCode || space.name}).`, 'success');
      } else if (act.kind === 'slides_create') {
        const deck = await createCaClientReviewPresentation(
          session.accessToken,
          state,
          clientCode,
          fy,
          act.title
        );
        setActiveDeck(deck);
        setDeckUrlOrId(deck.presentationId);
        onNotify?.(`Created Google Slides deck "${deck.title}" (${deck.slides.length} slide(s)).`, 'success');
      }
    } catch (err: any) {
      const msg = err?.message || 'Google Workspace operation failed.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const copySafe = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(`${label} copied.`, 'success');
    } catch {
      onNotify?.('Clipboard unavailable — select and copy text manually.', 'info');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="text-sm font-black text-[#0f2145] flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#881337]" />
            <span>Google Workspace Practice Hub — Drive · Calendar · Meet · Slides</span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Client: <strong>{clientCode || 'Firm'}</strong> · FY: <strong>{fy}</strong> · Strictly in-memory session token · Confirmation required before every change
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {needsAuth ? (
            <GoogleSignInMaterialButton
              onClick={() => void handleSignIn()}
              disabled={signingIn}
              label={signingIn ? 'Connecting Google...' : 'Sign in with Google'}
            />
          ) : (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                {session.email}
              </span>
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold cursor-pointer inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Switch
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer inline-flex items-center gap-1"
              >
                <LogOut className="w-3 h-3" /> Sign Out
              </button>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between gap-2">
          <span className="font-medium">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline font-bold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Tool Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'drive', label: 'Google Drive Vault', icon: <HardDrive className="w-3.5 h-3.5" /> },
            { id: 'calendar', label: 'Google Calendar & Deadlines', icon: <Calendar className="w-3.5 h-3.5" /> },
            { id: 'meet', label: 'Google Meet Rooms', icon: <Video className="w-3.5 h-3.5" /> },
            { id: 'slides', label: 'Google Slides Review Decks', icon: <Presentation className="w-3.5 h-3.5" /> },
          ] as Array<{ id: WorkspaceHubToolTab; label: string; icon: React.ReactNode }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setToolTab(tab.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
              toolTab === tab.id
                ? 'bg-[#0f2145] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {needsAuth ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-3">
          <HardDrive className="w-9 h-9 text-[#0f2145] mx-auto" />
          <div className="space-y-1 max-w-lg mx-auto">
            <h4 className="font-bold text-sm text-slate-900">
              Sign in with Google to use Drive, Calendar, Meet &amp; Slides
            </h4>
            <p className="text-slate-600 leading-relaxed">
              Manage client audit folders in Google Drive, sync statutory compliance deadlines to Google Calendar, launch instant Google Meet consultations, and generate client review decks in Google Slides with your explicit confirmation.
            </p>
          </div>
          <div className="pt-1">
            <GoogleSignInMaterialButton
              onClick={() => void handleSignIn()}
              disabled={signingIn}
              label={signingIn ? 'Connecting Google...' : 'Sign in with Google'}
            />
          </div>
        </div>
      ) : (
        <>
          {/* 1. GOOGLE DRIVE */}
          {toolTab === 'drive' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="font-bold text-slate-800">Search &amp; List Google Drive Files</div>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                      <input
                        value={driveQuery}
                        onChange={(e) => setDriveQuery(e.target.value)}
                        placeholder="Search file or folder name..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void refreshDrive()}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {busyAction === 'drive-list' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      List Drive
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="font-bold text-slate-800">Create Folder or Upload Working Pack</div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder name..."
                      className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setConfirmAction({
                          kind: 'drive_create_folder',
                          name: newFolderName.trim() || `CA360 ${clientCode || 'Firm'}`,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      <FolderPlus className="w-3.5 h-3.5" /> New Folder
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => {
                        const pack = buildClientAuditSummaryFileText(state, clientCode, fy);
                        setConfirmAction({ kind: 'drive_upload_pack', ...pack });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" /> Upload Client Pack
                    </button>
                    <input
                      ref={localFileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setConfirmAction({ kind: 'drive_upload_local', file: f });
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => localFileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Upload className="w-3.5 h-3.5" /> Upload File
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 font-bold text-[#0f2145] flex items-center justify-between">
                  <span>Drive Files &amp; Folders ({driveFiles.length})</span>
                  <span className="text-[11px] font-normal text-slate-500">Click List Drive to load latest items</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {driveFiles.length === 0 ? (
                    <div className="p-6 text-center text-slate-400">
                      No Drive files loaded yet. Click <strong>List Drive</strong> above to browse your Google Drive.
                    </div>
                  ) : (
                    driveFiles.map((f) => (
                      <div key={f.id} className="p-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50">
                        <div className="flex items-center gap-2 min-w-0">
                          {f.isFolder ? (
                            <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-[#0f2145] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">{f.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {f.modifiedTime ? new Date(f.modifiedTime).toLocaleString() : 'Drive Item'}
                              {f.sizeBytes ? ` · ${(f.sizeBytes / 1024).toFixed(1)} KB` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {f.webViewLink && (
                            <a
                              href={f.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 font-bold text-[#0f2145]"
                            >
                              <ExternalLink className="w-3 h-3" /> Open
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ kind: 'drive_trash', file: f })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> Trash
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. GOOGLE CALENDAR */}
          {toolTab === 'calendar' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-7 p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                  <div className="font-bold text-[#0f2145]">Schedule Hearing / Client Review Event</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={evSummary}
                      onChange={(e) => setEvSummary(e.target.value)}
                      placeholder="Event Title..."
                      className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                    />
                    <input
                      type="date"
                      value={evDate}
                      onChange={(e) => setEvDate(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="time"
                      value={evTime}
                      onChange={(e) => setEvTime(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      value={evAttendees}
                      onChange={(e) => setEvAttendees(e.target.value)}
                      placeholder="Attendee emails (comma separated)..."
                      className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={evAttachMeet}
                        onChange={(e) => setEvAttachMeet(e.target.checked)}
                      />
                      Attach automatic Google Meet link
                    </label>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => {
                        const startIso = `${evDate}T${evTime}:00+05:30`;
                        const [hh, mm] = evTime.split(':').map(Number);
                        const endHour = String((hh + 1) % 24).padStart(2, '0');
                        const endIso = `${evDate}T${endHour}:${String(mm || 0).padStart(2, '0')}:00+05:30`;
                        setConfirmAction({
                          kind: 'calendar_create',
                          summary: evSummary.trim() || 'CA360 Statutory Review',
                          description: `Scheduled from CA360 AI Workforce · Client: ${clientCode || 'Firm'} · FY ${fy}`,
                          startIso,
                          endIso,
                          attendees: evAttendees.split(/[,;]/).map((s) => s.trim()).filter(Boolean),
                          attachGoogleMeet: evAttachMeet,
                        });
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" /> Create Calendar Event
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5 p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0f2145]">Open CA360 Statutory Deadlines ({clientDueEvents.length})</span>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void refreshCalendar()}
                      className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> Load Upcoming
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {clientDueEvents.slice(0, 4).map((t) => (
                      <div key={t.taskId} className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold truncate">{t.summary}</div>
                          <div className="text-[10.5px] font-mono text-slate-500">Due: {t.dueDate}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              kind: 'calendar_create',
                              summary: t.summary,
                              description: t.description,
                              startIso: t.startIso,
                              endIso: t.endIso,
                              attendees: [],
                              attachGoogleMeet: false,
                            })
                          }
                          className="px-2 py-1 rounded bg-[#eef3fa] text-[#0f2145] font-bold text-[10.5px] shrink-0 cursor-pointer"
                        >
                          + Add to Calendar
                        </button>
                      </div>
                    ))}
                    {clientDueEvents.length === 0 && (
                      <div className="text-[11px] text-slate-400 py-4 text-center">
                        No open statutory tasks found for {clientCode || 'Firm'} ({fy}).
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 font-bold text-[#0f2145]">
                  Upcoming Google Calendar Events ({calendarEvents.length})
                </div>
                <div className="divide-y divide-slate-100">
                  {calendarEvents.length === 0 ? (
                    <div className="p-6 text-center text-slate-400">
                      Click <strong>Load Upcoming</strong> above to display your Google Calendar schedule.
                    </div>
                  ) : (
                    calendarEvents.map((ev) => (
                      <div key={ev.id} className="p-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900">{ev.summary}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {ev.startIso ? new Date(ev.startIso).toLocaleString() : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {ev.hangoutLink && (
                            <a
                              href={ev.hangoutLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white font-bold"
                            >
                              <Video className="w-3 h-3" /> Join Meet
                            </a>
                          )}
                          {ev.htmlLink && (
                            <a
                              href={ev.htmlLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 font-bold text-[#0f2145]"
                            >
                              <ExternalLink className="w-3 h-3" /> Open
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ kind: 'calendar_delete', event: ev })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. GOOGLE MEET */}
          {toolTab === 'meet' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="font-bold text-[#0f2145] text-sm">Instant CA Client Google Meet Room</div>
                  <p className="text-[11px] text-slate-600">
                    Provision an official Google Meet conference space for client tax/audit consultations using Google Meet API v2.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={meetAccessType}
                    onChange={(e) => setMeetAccessType(e.target.value as 'OPEN' | 'TRUSTED' | 'RESTRICTED')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="TRUSTED">Trusted Access (Org + Invited)</option>
                    <option value="OPEN">Open Link Access</option>
                    <option value="RESTRICTED">Restricted Access Only</option>
                  </select>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => setConfirmAction({ kind: 'meet_create', accessType: meetAccessType })}
                    className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" /> Create Google Meet Room
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void refreshMeetHistory()}
                    className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Past Conferences
                  </button>
                </div>
              </div>

              {createdMeetSpace && (
                <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 space-y-2">
                  <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    Active Google Meet Space Ready ({createdMeetSpace.meetingCode})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="px-2.5 py-1 rounded bg-white border border-emerald-200 font-mono text-xs">
                      {createdMeetSpace.meetingUri}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copySafe(createdMeetSpace.meetingUri, 'Google Meet link')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-300 bg-white font-bold cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copy Link
                    </button>
                    <a
                      href={createdMeetSpace.meetingUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-emerald-700 text-white font-bold"
                    >
                      <ExternalLink className="w-3 h-3" /> Launch Google Meet
                    </a>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 font-bold text-[#0f2145]">
                  Recent Conference Records ({conferenceRecords.length})
                </div>
                <div className="divide-y divide-slate-100">
                  {conferenceRecords.length === 0 ? (
                    <div className="p-6 text-center text-slate-400">
                      Click <strong>Past Conferences</strong> to inspect recent Meet conference logs.
                    </div>
                  ) : (
                    conferenceRecords.map((c) => (
                      <div key={c.name} className="p-3 flex items-center justify-between gap-2">
                        <div className="font-mono text-[11px]">{c.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {c.startTime ? new Date(c.startTime).toLocaleString() : 'Scheduled'}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 4. GOOGLE SLIDES */}
          {toolTab === 'slides' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="font-bold text-slate-800">Open Existing Google Slides Deck</div>
                  <div className="flex gap-2">
                    <input
                      value={deckUrlOrId}
                      onChange={(e) => setDeckUrlOrId(e.target.value)}
                      placeholder="Paste Google Slides URL or Presentation ID..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleLoadSlidesDeck()}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      {busyAction === 'slides-load' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Presentation className="w-3.5 h-3.5" />}
                      Load Deck
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="font-bold text-slate-800">Generate CA Client Audit &amp; Tax Review Deck</div>
                  <div className="flex gap-2">
                    <input
                      value={newDeckTitle}
                      onChange={(e) => setNewDeckTitle(e.target.value)}
                      placeholder="Presentation Title..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setConfirmAction({
                          kind: 'slides_create',
                          title: newDeckTitle.trim() || deckPreviewBlueprint.deckTitle,
                          slideCount: deckPreviewBlueprint.slideBodies.length,
                        })
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Presentation className="w-3.5 h-3.5" /> Create Deck
                    </button>
                  </div>
                </div>
              </div>

              {activeDeck && (
                <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm text-[#0f2145]">{activeDeck.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {activeDeck.slides.length} slide(s) · ID: {activeDeck.presentationId}
                      </div>
                    </div>
                    <a
                      href={activeDeck.presentationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-[#0f2145]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open in Google Slides
                    </a>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {activeDeck.slides.map((sl) => (
                      <div key={sl.objectId} className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                        <div className="text-[10.5px] font-mono font-bold text-[#881337]">
                          Slide {sl.slideNumber}
                        </div>
                        <div className="text-[11px] text-slate-700 whitespace-pre-wrap line-clamp-6">
                          {sl.textPreview}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Mandatory Explicit Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-60 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="font-extrabold text-sm text-slate-900">
                  {confirmAction.kind === 'drive_create_folder' && 'Confirm New Google Drive Folder'}
                  {confirmAction.kind === 'drive_upload_pack' && 'Confirm Upload Client Pack to Google Drive'}
                  {confirmAction.kind === 'drive_upload_local' && 'Confirm Upload Local File to Google Drive'}
                  {confirmAction.kind === 'drive_trash' && 'Confirm Move Drive Item to Trash'}
                  {confirmAction.kind === 'calendar_create' && 'Confirm Google Calendar Event Creation'}
                  {confirmAction.kind === 'calendar_delete' && 'Confirm Delete Calendar Event'}
                  {confirmAction.kind === 'meet_create' && 'Confirm New Google Meet Space'}
                  {confirmAction.kind === 'slides_create' && 'Confirm New Google Slides Presentation'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {confirmAction.kind === 'drive_create_folder' && (
                    <>Create folder <strong>{confirmAction.name}</strong> in your Google Drive?</>
                  )}
                  {confirmAction.kind === 'drive_upload_pack' && (
                    <>Upload <strong>{confirmAction.fileName}</strong> to your Google Drive root?</>
                  )}
                  {confirmAction.kind === 'drive_upload_local' && (
                    <>Upload local file <strong>{confirmAction.file.name}</strong> ({(confirmAction.file.size / 1024).toFixed(1)} KB) to Google Drive?</>
                  )}
                  {confirmAction.kind === 'drive_trash' && (
                    <>Move <strong>{confirmAction.file.name}</strong> to Google Drive Trash?</>
                  )}
                  {confirmAction.kind === 'calendar_create' && (
                    <>
                      Create Google Calendar event <strong>{confirmAction.summary}</strong> on{' '}
                      <span className="font-mono">{new Date(confirmAction.startIso).toLocaleString()}</span>
                      {confirmAction.attachGoogleMeet ? ' with a Google Meet room link' : ''}?
                    </>
                  )}
                  {confirmAction.kind === 'calendar_delete' && (
                    <>Permanently delete event <strong>{confirmAction.event.summary}</strong> from Google Calendar?</>
                  )}
                  {confirmAction.kind === 'meet_create' && (
                    <>Create a new Google Meet conference space with access level <strong>{confirmAction.accessType}</strong>?</>
                  )}
                  {confirmAction.kind === 'slides_create' && (
                    <>
                      Create Google Slides presentation <strong>{confirmAction.title}</strong> with{' '}
                      <strong>{confirmAction.slideCount}</strong> populated CA review slide(s)?
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 font-bold hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-1.5 rounded-lg text-white font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                  confirmAction.kind === 'drive_trash' || confirmAction.kind === 'calendar_delete'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Confirm &amp; Proceed
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
