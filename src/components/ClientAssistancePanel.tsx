import React, { useState, useEffect, useCallback } from 'react';
import {
  SupportPlatform,
  SupportPriority,
  SupportPublicConfig,
} from '../types';
import {
  PublicSupportStatusView,
  fetchPublicSupportConfig,
  lookupPublicSupportStatus,
  submitInternalSupportRequest,
  submitPublicSupportRequest,
} from '../utils/sync';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Headphones,
  LifeBuoy,
  Lock,
  Monitor,
  PhoneCall,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';
import { InbuiltScreenShareRoom } from './InbuiltScreenShareRoom';
import { CaMonogramBadge, SuitePedestalEmblem } from './SuitePedestalEmblem';

interface ClientAssistancePanelProps {
  source: 'Welcome Portal' | 'Public Client URL' | 'Internal Workspace';
  isAdmin?: boolean;
  openSupportRequestsCount?: number;
  onOpenAdminSupportPanel?: () => void;
  defaultClientName?: string;
  defaultContactPerson?: string;
  defaultEmail?: string;
  defaultClientCode?: string;
  onRequestSubmitted?: (info: { requestNumber: string; clientName: string; method: string }) => void;
}

const SUPPORT_METHODS: SupportPlatform[] = [
  'Microsoft Teams',
  'AnyDesk',
  'UltraViewer',
  'Voice Discussion',
  'Video Discussion',
  'Screen Sharing',
];

const PRIORITIES: SupportPriority[] = ['Low', 'Normal', 'High', 'Urgent'];

function statusBadgeStyle(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'SESSION SCHEDULED':
    case 'IN PROGRESS':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'CANCELLED':
      return 'bg-slate-100 text-slate-600 border-slate-300';
    case 'PENDING REVIEW':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-[#fff1f2] text-[#881337] border-[#fecdd3]';
  }
}

export const ClientAssistancePanel: React.FC<ClientAssistancePanelProps> = ({
  source,
  isAdmin = false,
  openSupportRequestsCount = 0,
  onOpenAdminSupportPanel,
  defaultClientName = '',
  defaultContactPerson = '',
  defaultEmail = '',
  defaultClientCode = '',
  onRequestSubmitted,
}) => {
  const [config, setConfig] = useState<SupportPublicConfig>({
    firmName: 'TAXMASTER PRO PRACTICE HUB',
    firmTagline: 'Chartered Accountants & Statutory Compliance Desk',
    teamsMeetingUrl: '',
    teamsConfigured: false,
    supportHours: 'Mon–Sat · 10:00 AM to 6:30 PM IST',
  });
  const [loadingConfig, setLoadingConfig] = useState(false);

  const [activeModal, setActiveModal] = useState<
    null | 'teams' | 'anydesk' | 'ultraviewer' | 'request' | 'status'
  >(null);
  const [videoRoomOpen, setVideoRoomOpen] = useState<boolean>(false);
  const [urlRoomCode, setUrlRoomCode] = useState<string>('');

  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);

  // Support Request Form State
  const [clientName, setClientName] = useState(defaultClientName);
  const [contactPerson, setContactPerson] = useState(defaultContactPerson);
  const [email, setEmail] = useState(defaultEmail);
  const [mobile, setMobile] = useState('');
  const [clientCode, setClientCode] = useState(defaultClientCode);
  const [preferredMethod, setPreferredMethod] = useState<SupportPlatform>('Microsoft Teams');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [priority, setPriority] = useState<SupportPriority>('Normal');
  const [remoteIdHint, setRemoteIdHint] = useState('');
  const [consentAcknowledged, setConsentAcknowledged] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedConfirmation, setSubmittedConfirmation] = useState<{
    requestNumber: string;
    trackerPin: string;
    status: string;
    submittedAt: string;
  } | null>(null);

  // Status Tracker State
  const [trackRefNo, setTrackRefNo] = useState('');
  const [trackVerification, setTrackVerification] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedResult, setTrackedResult] = useState<PublicSupportStatusView | null>(null);

  const refreshConfig = useCallback(async () => {
    setLoadingConfig(true);
    const res = await fetchPublicSupportConfig();
    if (res.success && res.config) {
      setConfig(res.config);
    }
    setLoadingConfig(false);
  }, []);

  useEffect(() => {
    void refreshConfig();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const roomParam = (params.get('room') || '').trim().toUpperCase();
      if (roomParam) {
        setUrlRoomCode(roomParam);
        setVideoRoomOpen(true);
      }
    }
  }, [refreshConfig]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedFlag(key);
      setTimeout(() => setCopiedFlag((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const openRequestForm = (method: SupportPlatform, prefillRemoteId = '') => {
    setPreferredMethod(method);
    if (prefillRemoteId) setRemoteIdHint(prefillRemoteId);
    setFormError(null);
    setSubmittedConfirmation(null);
    setActiveModal('request');
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!clientName.trim()) {
      setFormError('Client / Company Name is required.');
      return;
    }
    if (!contactPerson.trim()) {
      setFormError('Contact Person name is required.');
      return;
    }
    if (!email.trim() && !mobile.trim()) {
      setFormError('Please provide an Email address or Mobile number.');
      return;
    }
    if (!subject.trim()) {
      setFormError('Subject / Issue summary is required.');
      return;
    }
    const requiresExplicitConsent =
      preferredMethod === 'AnyDesk' ||
      preferredMethod === 'UltraViewer' ||
      preferredMethod === 'Screen Sharing';
    if (requiresExplicitConsent && !consentAcknowledged) {
      setFormError(
        'Please confirm the explicit consent acknowledgement before submitting a remote or screen-sharing request.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        clientName: clientName.trim(),
        contactPerson: contactPerson.trim(),
        email: email.trim(),
        mobile: mobile.trim(),
        clientCode: clientCode.trim() || undefined,
        preferredMethod,
        subject: subject.trim(),
        description: description.trim(),
        preferredDate: preferredDate || undefined,
        preferredTime: preferredTime || undefined,
        priority,
        remoteIdHint: remoteIdHint.trim() || undefined,
        consentAcknowledged,
        source,
      };

      const res =
        source === 'Internal Workspace'
          ? await submitInternalSupportRequest(payload)
          : await submitPublicSupportRequest(payload);

      if (!res.success || !res.requestNumber) {
        setFormError(res.error || 'Could not submit support request. Please check your details.');
        return;
      }

      setSubmittedConfirmation({
        requestNumber: res.requestNumber,
        trackerPin: res.trackerPin || '',
        status: res.status || 'REQUEST SUBMITTED',
        submittedAt: res.submittedAt || new Date().toISOString(),
      });
      setTrackRefNo(res.requestNumber);
      if (res.trackerPin) setTrackVerification(res.trackerPin);

      onRequestSubmitted?.({
        requestNumber: res.requestNumber,
        clientName: clientName.trim(),
        method: preferredMethod,
      });

      setSubject('');
      setDescription('');
      setRemoteIdHint('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackedResult(null);
    if (!trackRefNo.trim() || !trackVerification.trim()) {
      setTrackError('Enter both Support Request Number and Tracker PIN / Email / Mobile.');
      return;
    }
    setTrackLoading(true);
    try {
      const res = await lookupPublicSupportStatus(trackRefNo.trim(), trackVerification.trim());
      if (!res.success || !res.request) {
        setTrackError(res.error || 'Unable to locate matching support request.');
        return;
      }
      setTrackedResult(res.request);
    } finally {
      setTrackLoading(false);
    }
  };

  const publicSupportUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/support` : '/support';

  return (
    <section
      aria-labelledby="client-assistance-heading"
      className="rounded-3xl bg-[#050C1F] border border-[#1E3A7A]/70 shadow-[0_20px_54px_rgba(4,12,34,0.28)] overflow-hidden text-white"
    >
      {/* Top Midnight-Royal Header Matching Other Suites */}
      <div
        className="relative px-5 sm:px-6 py-5 border-b border-white/15"
        style={{
          background:
            'radial-gradient(circle at 82% 20%, rgba(230, 194, 101, 0.2) 0%, rgba(23, 78, 166, 0.38) 42%, rgba(5, 12, 31, 0.96) 85%)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="hidden sm:flex rounded-2xl bg-[#040B1E]/85 border border-[#E6C265]/40 p-1.5 shrink-0">
              <SuitePedestalEmblem suiteId="ai_workforce" size="sm" showPedestal showMonogramTag />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CaMonogramBadge size="xs" />
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-widest text-[#E6C265]">
                  <Headphones className="w-3.5 h-3.5" />
                  <span>Client Support Desk</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10.5px] font-semibold text-emerald-200">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Client Consent Enforced</span>
                </span>
              </div>
              <h2
                id="client-assistance-heading"
                className="text-base sm:text-lg font-black tracking-tight text-white"
              >
                CLIENT ASSISTANCE &amp; REMOTE SUPPORT
              </h2>
              <p className="text-xs text-blue-100/85">
                Connect with us for discussions, screen sharing, peer-to-peer video consultations and remote technical assistance.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              aria-pressed={videoRoomOpen}
              onClick={() => {
                if (!videoRoomOpen) setUrlRoomCode('');
                setVideoRoomOpen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition whitespace-nowrap border ${
                videoRoomOpen
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400/50 shadow-xs'
                  : 'bg-[#174EA6] hover:bg-[#2563EB] text-white border-[#60A5FA]/45 shadow-xs'
              }`}
            >
              <Video className="w-3.5 h-3.5 shrink-0 text-[#FDE68A]" />
              <span>{videoRoomOpen ? 'Close Live Video Consultation' : 'Live Video Consultation'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('status')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold cursor-pointer transition"
            >
              <Search className="w-3.5 h-3.5 text-[#E6C265]" />
              <span>Track Request Status</span>
            </button>

            {source !== 'Public Client URL' && (
              <button
                type="button"
                onClick={() => void handleCopy('publicUrl', publicSupportUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-blue-100 border border-white/20 text-xs font-semibold cursor-pointer transition"
                title="Copy isolated public client support page URL (/support)"
              >
                {copiedFlag === 'publicUrl' ? (
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#E6C265]" />
                )}
                <span>{copiedFlag === 'publicUrl' ? 'Public URL Copied' : 'Copy Client Support URL'}</span>
              </button>
            )}

            {isAdmin && onOpenAdminSupportPanel && (
              <button
                type="button"
                onClick={onOpenAdminSupportPanel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E6C265] hover:bg-[#F3D57C] text-[#091A38] text-xs font-extrabold cursor-pointer transition"
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                <span>Admin Support Panel</span>
                {openSupportRequestsCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded bg-[#091A38] text-[#FDE68A] font-mono text-[10px]">
                    {openSupportRequestsCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Inline Peer-to-Peer WebRTC Video Consultation & Screen Sharing Room (Toggled via Header Button) */}
        {videoRoomOpen && (
          <div className="rounded-2xl bg-white text-slate-900 p-1">
            <InbuiltScreenShareRoom
              inline
              preferredFocus="video"
              initialRoomCode={urlRoomCode}
              defaultName={defaultContactPerson || defaultClientName}
              defaultClientCode={defaultClientCode}
              isFirmStaff={source === 'Internal Workspace' || source === 'Welcome Portal'}
              onClose={() => setVideoRoomOpen(false)}
            />
          </div>
        )}

        {/* Four Luminous Suite-Matched Support Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* 1. MICROSOFT TEAMS */}
          <div
            className="group relative rounded-2xl border bg-gradient-to-b from-[#0A1736] via-[#071026] to-[#050B19] flex flex-col justify-between overflow-hidden transition-all duration-200 hover:-translate-y-0.5"
            style={{ borderColor: 'rgba(56, 189, 248, 0.36)' }}
          >
            <div
              className="p-4 space-y-2.5 flex-1"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 0%, rgba(56, 189, 248, 0.16) 0%, rgba(5, 12, 31, 0) 68%)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-[#040B1E] border border-[#38BDF8]/40 text-[#7DD3FC] flex items-center justify-center shadow-inner">
                  <Video className="w-4.5 h-4.5" />
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                    config.teamsConfigured
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                      : 'bg-white/10 text-[#7DD3FC] border-white/15'
                  }`}
                >
                  {config.teamsConfigured ? 'LINK CONFIGURED' : 'ON REQUEST'}
                </span>
              </div>
              <div>
                <h3 className="text-xs font-extrabold tracking-wide text-white leading-snug">
                  MICROSOFT TEAMS — VIDEO &amp; VOICE DISCUSSION
                </h3>
                <p className="text-[11px] text-slate-300/90 mt-1.5 leading-relaxed">
                  Video/voice consultation, screen sharing for GST, ITR, TDS &amp; accounting reviews, and document clarification.
                </p>
              </div>
              {!config.teamsConfigured && !loadingConfig && (
                <div className="text-[10.5px] text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg px-2.5 py-1.5 font-medium">
                  Teams meeting link is not configured. Please request assistance.
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                void refreshConfig();
                setActiveModal('teams');
              }}
              className="w-full px-4 py-3 border-t border-white/12 bg-black/35 hover:bg-[#38BDF8]/15 flex items-center justify-center gap-2 text-[#7DD3FC] font-extrabold text-[11px] tracking-wider uppercase cursor-pointer transition"
            >
              <Video className="w-3.5 h-3.5 shrink-0" />
              <span>START / JOIN TEAMS MEETING</span>
            </button>
          </div>

          {/* 2. ANYDESK */}
          <div
            className="group relative rounded-2xl border bg-gradient-to-b from-[#0A1736] via-[#071026] to-[#050B19] flex flex-col justify-between overflow-hidden transition-all duration-200 hover:-translate-y-0.5"
            style={{ borderColor: 'rgba(167, 139, 250, 0.36)' }}
          >
            <div
              className="p-4 space-y-2.5 flex-1"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 0%, rgba(167, 139, 250, 0.16) 0%, rgba(5, 12, 31, 0) 68%)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-[#040B1E] border border-[#A78BFA]/40 text-[#C4B5FD] flex items-center justify-center shadow-inner">
                  <Monitor className="w-4.5 h-4.5" />
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-emerald-500/15 text-emerald-200 border-emerald-400/40">
                  CONSENT REQUIRED
                </span>
              </div>
              <div>
                <h3 className="text-xs font-extrabold tracking-wide text-white leading-snug">
                  ANYDESK — REMOTE ASSISTANCE
                </h3>
                <p className="text-[11px] text-slate-300/90 mt-1.5 leading-relaxed">
                  Guided remote troubleshooting, portal navigation, and client-approved screen-sharing assistance via AnyDesk.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveModal('anydesk')}
              className="w-full px-4 py-3 border-t border-white/12 bg-black/35 hover:bg-[#A78BFA]/15 flex items-center justify-center gap-2 text-[#C4B5FD] font-extrabold text-[11px] tracking-wider uppercase cursor-pointer transition"
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              <span>ANYDESK REMOTE ASSISTANCE</span>
            </button>
          </div>

          {/* 3. ULTRAVIEWER */}
          <div
            className="group relative rounded-2xl border bg-gradient-to-b from-[#0A1736] via-[#071026] to-[#050B19] flex flex-col justify-between overflow-hidden transition-all duration-200 hover:-translate-y-0.5"
            style={{ borderColor: 'rgba(52, 211, 153, 0.36)' }}
          >
            <div
              className="p-4 space-y-2.5 flex-1"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 0%, rgba(52, 211, 153, 0.16) 0%, rgba(5, 12, 31, 0) 68%)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-[#040B1E] border border-[#34D399]/40 text-[#6EE7B7] flex items-center justify-center shadow-inner">
                  <ShieldCheck className="w-4.5 h-4.5" />
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-emerald-500/15 text-emerald-200 border-emerald-400/40">
                  ATTENDED ONLY
                </span>
              </div>
              <div>
                <h3 className="text-xs font-extrabold tracking-wide text-white leading-snug">
                  ULTRAVIEWER — REMOTE ASSISTANCE
                </h3>
                <p className="text-[11px] text-slate-300/90 mt-1.5 leading-relaxed">
                  Client-approved UltraViewer remote support for software configuration, return utility help &amp; portal troubleshooting.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveModal('ultraviewer')}
              className="w-full px-4 py-3 border-t border-white/12 bg-black/35 hover:bg-[#34D399]/15 flex items-center justify-center gap-2 text-[#6EE7B7] font-extrabold text-[11px] tracking-wider uppercase cursor-pointer transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>ULTRAVIEWER REMOTE ASSISTANCE</span>
            </button>
          </div>

          {/* 4. REQUEST A SUPPORT SESSION */}
          <div
            className="group relative rounded-2xl border bg-gradient-to-b from-[#0A1736] via-[#071026] to-[#050B19] flex flex-col justify-between overflow-hidden transition-all duration-200 hover:-translate-y-0.5"
            style={{ borderColor: 'rgba(230, 194, 101, 0.42)' }}
          >
            <div
              className="p-4 space-y-2.5 flex-1"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 0%, rgba(230, 194, 101, 0.18) 0%, rgba(5, 12, 31, 0) 68%)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-[#040B1E] border border-[#E6C265]/45 text-[#FDE68A] flex items-center justify-center shadow-inner">
                  <CalendarClock className="w-4.5 h-4.5" />
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-[#E6C265]/15 text-[#FDE68A] border-[#E6C265]/35">
                  TICKET TRACKED
                </span>
              </div>
              <div>
                <h3 className="text-xs font-extrabold tracking-wide text-white leading-snug">
                  REQUEST A SUPPORT SESSION
                </h3>
                <p className="text-[11px] text-slate-300/90 mt-1.5 leading-relaxed">
                  Schedule a Teams call, voice/video discussion, screen-sharing, or remote support ticket with instant reference number.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openRequestForm('Microsoft Teams')}
              className="w-full px-4 py-3 border-t border-[#E6C265]/25 bg-[#E6C265] hover:bg-[#F3D57C] flex items-center justify-center gap-2 text-[#091A38] font-extrabold text-[11px] tracking-wider uppercase cursor-pointer transition"
            >
              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
              <span>REQUEST A SUPPORT SESSION</span>
            </button>
          </div>
        </div>

        {/* Footer Notice */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-200/75 pt-1 border-t border-white/10">
          <div className="flex items-center gap-1.5 pt-2">
            <Lock className="w-3.5 h-3.5 text-[#E6C265] shrink-0" />
            <span>
              Independent support desk · Does not unlock or expose accounting suites · Support Hours: {config.supportHours}
            </span>
          </div>
          <span className="pt-2">
            External platforms (Microsoft Teams, AnyDesk, UltraViewer) require your explicit launch &amp; approval.
          </span>
        </div>
      </div>

      {/* ==================== MODAL 1: MICROSOFT TEAMS ==================== */}
      {activeModal === 'teams' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#881337]" />
                <h3 className="text-sm font-black text-slate-900">
                  Microsoft Teams — Video &amp; Voice Discussion
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                <div className="font-bold text-slate-900">Discussion &amp; Consultation Scope</div>
                <ul className="space-y-1 text-[11px] text-slate-600">
                  <li>· Video or voice consultation for tax, GST, TDS &amp; accounting matters</li>
                  <li>· Client-initiated screen sharing to review returns or portal errors</li>
                  <li>· Document clarification and guided compliance walkthroughs</li>
                </ul>
              </div>

              {config.teamsConfigured && config.teamsMeetingUrl ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      <span>Configured Practice Meeting Link Available</span>
                    </span>
                  </div>
                  <div className="bg-white border border-emerald-200 rounded p-2 font-mono text-[11px] text-slate-700 break-all">
                    {config.teamsMeetingUrl}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={config.teamsMeetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold text-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Meeting Link</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopy('teamsUrl', config.teamsMeetingUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-xs cursor-pointer"
                    >
                      {copiedFlag === 'teamsUrl' ? (
                        <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedFlag === 'teamsUrl' ? 'Link Copied' : 'Copy Meeting Link'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-2">
                  <div className="font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Teams meeting link is not configured. Please request assistance.</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Microsoft Graph live calendar scheduling is not linked in this environment. Submit a Teams discussion request and our practice team will schedule and share your session link cleanly.
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  Camera, microphone, and screen sharing are strictly controlled by Microsoft Teams and require your explicit browser/app permission.
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => openRequestForm('Microsoft Teams')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold text-xs cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Request a Teams Meeting</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: ANYDESK ==================== */}
      {activeModal === 'anydesk' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#881337]" />
                <h3 className="text-sm font-black text-slate-900">
                  AnyDesk — Guided Remote Assistance
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="rounded-lg border border-rose-200 bg-[#fff1f2] p-3.5 space-y-1">
                <div className="font-bold text-[#881337] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Explicit Client Consent &amp; Security Policy</span>
                </div>
                <p className="text-[11px] text-slate-700 leading-relaxed">
                  Remote access is <strong>never initiated silently</strong>. You must personally open AnyDesk, share your session ID only after submitting this approved support request, and click <strong>Accept</strong> inside AnyDesk when the support specialist connects. Never set or share unattended access passwords.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="font-bold text-slate-900">Step-by-Step Connection Instructions</div>
                <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600">
                  <li>Download and open the official AnyDesk application on your workstation.</li>
                  <li>Note the 9–10 digit <strong>This Desk / AnyDesk Address</strong> displayed on screen.</li>
                  <li>Click <strong>Submit Approved AnyDesk Request</strong> below to register your request &amp; receive a ticket number.</li>
                  <li>Approve the incoming prompt explicitly inside AnyDesk and close the session once troubleshooting completes.</li>
                </ol>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <a
                  href="https://anydesk.com/en/downloads"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs"
                >
                  <Download className="w-3.5 h-3.5 text-[#881337]" />
                  <span>Official AnyDesk Download</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
                <button
                  type="button"
                  onClick={() => openRequestForm('AnyDesk')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold text-xs cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit Approved AnyDesk Request</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: ULTRAVIEWER ==================== */}
      {activeModal === 'ultraviewer' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#881337]" />
                <h3 className="text-sm font-black text-slate-900">
                  UltraViewer — Remote Support Session
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="rounded-lg border border-rose-200 bg-[#fff1f2] p-3.5 space-y-1">
                <div className="font-bold text-[#881337] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Attended Consent &amp; Credential Protection</span>
                </div>
                <p className="text-[11px] text-slate-700 leading-relaxed">
                  UltraViewer connections require your active presence and explicit consent. <strong>Do not enter or store remote access passwords or unattended credentials</strong> anywhere in support forms; share temporary one-time session passcodes only live during your verified voice/Teams call.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="font-bold text-slate-900">Connection Procedure</div>
                <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600">
                  <li>Install and launch the official UltraViewer client application.</li>
                  <li>Submit a support request below so our team assigns an authorized specialist.</li>
                  <li>Once assigned and during your scheduled call, confirm your session ID cleanly and monitor all actions on screen.</li>
                  <li>Close UltraViewer immediately after troubleshooting finishes to revoke access.</li>
                </ol>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <a
                  href="https://www.ultraviewer.net/en/download.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs"
                >
                  <Download className="w-3.5 h-3.5 text-[#881337]" />
                  <span>Official UltraViewer Download</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
                <button
                  type="button"
                  onClick={() => openRequestForm('UltraViewer')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold text-xs cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Request UltraViewer Support</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 4: REQUEST A SUPPORT SESSION ==================== */}
      {activeModal === 'request' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl max-w-2xl w-full flex flex-col"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-white">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#881337]" />
                <h3 className="text-sm font-black text-slate-900">
                  Request a Client Assistance / Support Session
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 text-xs space-y-4">
              {submittedConfirmation ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-800 font-black text-sm">
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                      <span>Support Request Submitted Successfully</span>
                    </div>
                    <p className="text-xs text-emerald-900">
                      Your request has been securely recorded and queued for our practice support team. Keep the Reference Number and Tracker PIN below to track progress.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                      <div className="bg-white border border-emerald-200 rounded-lg p-2.5">
                        <div className="text-[10px] text-slate-500 uppercase font-bold">Request Number</div>
                        <div className="font-mono font-black text-sm text-[#881337]">
                          {submittedConfirmation.requestNumber}
                        </div>
                      </div>
                      <div className="bg-white border border-emerald-200 rounded-lg p-2.5">
                        <div className="text-[10px] text-slate-500 uppercase font-bold">Tracker PIN</div>
                        <div className="font-mono font-black text-sm text-slate-900">
                          {submittedConfirmation.trackerPin}
                        </div>
                      </div>
                      <div className="bg-white border border-emerald-200 rounded-lg p-2.5">
                        <div className="text-[10px] text-slate-500 uppercase font-bold">Current Status</div>
                        <div className="font-bold text-xs text-emerald-800 mt-0.5">
                          {submittedConfirmation.status}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveModal('status')}
                      className="px-4 py-2 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Check Request Status
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitRequest} className="space-y-3.5">
                  {formError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Client / Company Name *</span>
                      <input
                        type="text"
                        required
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="e.g. Acme Precision Pvt Ltd"
                        className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Contact Person *</span>
                      <input
                        type="text"
                        required
                        value={contactPerson}
                        onChange={(e) => setContactPerson(e.target.value)}
                        placeholder="Full name of caller/coordinator"
                        className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Email Address *</span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="contact@company.com"
                        className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Mobile Number *</span>
                      <input
                        type="tel"
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Client Code (Optional)</span>
                      <input
                        type="text"
                        value={clientCode}
                        onChange={(e) => setClientCode(e.target.value.toUpperCase())}
                        placeholder="e.g. C001 (if applicable)"
                        className="border border-slate-300 rounded-lg px-3 py-2 font-mono uppercase focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Preferred Discussion Method *</span>
                      <select
                        value={preferredMethod}
                        onChange={(e) => setPreferredMethod(e.target.value as SupportPlatform)}
                        className="border border-slate-300 rounded-lg px-3 py-2 font-semibold focus:outline-none focus:border-[#881337]"
                      >
                        {SUPPORT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {(preferredMethod === 'AnyDesk' || preferredMethod === 'UltraViewer') && (
                    <label className="flex flex-col gap-1 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <span className="font-semibold text-slate-800">
                        {preferredMethod} Address / ID Reference (Optional — Stored Masked, Never Enter Passwords)
                      </span>
                      <input
                        type="text"
                        value={remoteIdHint}
                        onChange={(e) => setRemoteIdHint(e.target.value)}
                        placeholder={`Optional ${preferredMethod} ID (passwords are strictly prohibited)`}
                        className="border border-slate-300 bg-white rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                  )}

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Subject / Issue *</span>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g. GSTR-2B mismatch review, ITR verification, or TDS FVU assistance"
                      className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Description of Assistance Required</span>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Briefly describe the query or issue (do not include passwords or sensitive credentials)..."
                      className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Preferred Date</span>
                      <input
                        type="date"
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Preferred Time</span>
                      <input
                        type="time"
                        value={preferredTime}
                        onChange={(e) => setPreferredTime(e.target.value)}
                        className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-700">Priority</span>
                      <select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as SupportPriority)}
                        className="border border-slate-300 rounded-lg px-3 py-2 font-semibold focus:outline-none focus:border-[#881337]"
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAcknowledged}
                      onChange={(e) => setConsentAcknowledged(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="text-[11px] text-slate-700 leading-relaxed">
                      I acknowledge that any screen sharing, audio/video meeting, or remote assistance session (Teams / AnyDesk / UltraViewer) will only proceed with my explicit user-initiated approval, and I will never submit passwords or unattended access credentials.
                    </span>
                  </label>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{submitting ? 'Submitting...' : 'Submit Request'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 5: TRACK SUPPORT STATUS ==================== */}
      {activeModal === 'status' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[#881337]" />
                <h3 className="text-sm font-black text-slate-900">
                  Track Support Request Status
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <form onSubmit={handleTrackSubmit} className="space-y-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Support Request Number *</span>
                  <input
                    type="text"
                    required
                    value={trackRefNo}
                    onChange={(e) => setTrackRefNo(e.target.value.toUpperCase())}
                    placeholder="e.g. SUP-2611-123456"
                    className="border border-slate-300 rounded-lg px-3 py-2 font-mono uppercase focus:outline-none focus:border-[#881337]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">
                    Verification (6-Digit Tracker PIN, Email, or Mobile) *
                  </span>
                  <input
                    type="text"
                    required
                    value={trackVerification}
                    onChange={(e) => setTrackVerification(e.target.value)}
                    placeholder="Enter Tracker PIN or registered Email/Mobile"
                    className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={trackLoading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {trackLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>{trackLoading ? 'Checking Status...' : 'Verify & View Status'}</span>
                </button>
              </form>

              {trackError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {trackError}
                </div>
              )}

              {trackedResult && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-black text-sm text-slate-900">
                      {trackedResult.requestNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${statusBadgeStyle(
                        trackedResult.status
                      )}`}
                    >
                      {trackedResult.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                    <div>
                      <span className="text-slate-400 block">Client (Masked)</span>
                      <strong className="text-slate-800">{trackedResult.clientNameMasked}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Platform</span>
                      <strong className="text-slate-800">{trackedResult.preferredMethod}</strong>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400 block">Subject</span>
                      <strong className="text-slate-800">{trackedResult.subject}</strong>
                    </div>
                    {trackedResult.preferredDate && (
                      <div>
                        <span className="text-slate-400 block">Scheduled / Preferred</span>
                        <strong className="text-slate-800">
                          {trackedResult.preferredDate} {trackedResult.preferredTime}
                        </strong>
                      </div>
                    )}
                    {trackedResult.assignedTo && (
                      <div>
                        <span className="text-slate-400 block">Assigned Specialist</span>
                        <strong className="text-slate-800">{trackedResult.assignedTo}</strong>
                      </div>
                    )}
                  </div>
                  {trackedResult.meetingUrl && (
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-800">
                        Scheduled Meeting Link Ready
                      </span>
                      <a
                        href={trackedResult.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#881337] text-white font-bold text-[11px]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Join Session</span>
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
