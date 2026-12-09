import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  RtcChatItem,
  RtcPeerRole,
  RtcSignalItem,
  closeRtcRoomApi,
  createRtcRoomApi,
  joinRtcRoomApi,
  pollRtcRoomApi,
  sendRtcChatApi,
  sendRtcSignalApi,
} from '../utils/sync';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Send,
  ShieldCheck,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';

interface InbuiltScreenShareRoomProps {
  initialRoomCode?: string;
  defaultName?: string;
  defaultSubject?: string;
  defaultClientCode?: string;
  defaultRequestNumber?: string;
  isFirmStaff?: boolean;
  inline?: boolean;
  preferredFocus?: 'video' | 'screenshare';
  onRoomCreated?: (roomId: string, inviteUrl: string) => void;
  onClose?: () => void;
}

export const InbuiltScreenShareRoom: React.FC<InbuiltScreenShareRoomProps> = ({
  initialRoomCode = '',
  defaultName = '',
  defaultSubject = 'GST / Income Tax / Accounting Review',
  defaultClientCode = '',
  defaultRequestNumber = '',
  isFirmStaff = false,
  inline = false,
  preferredFocus = 'screenshare',
  onRoomCreated,
  onClose,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [participantName, setParticipantName] = useState(
    defaultName || (isFirmStaff ? 'Practice Specialist' : '')
  );
  const [subject, setSubject] = useState(defaultSubject);
  const [joinCodeInput, setJoinCodeInput] = useState(initialRoomCode.toUpperCase());
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [roomId, setRoomId] = useState<string | null>(null);
  const [role, setRole] = useState<RtcPeerRole>('host');
  const [roomSubject, setRoomSubject] = useState('');
  const [hostName, setHostName] = useState('');
  const [guestName, setGuestName] = useState<string | null>(null);
  const [hostOnline, setHostOnline] = useState(false);
  const [guestOnline, setGuestOnline] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Media & WebRTC states
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isCamOn, setIsCamOn] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [rtcConnectionState, setRtcConnectionState] = useState<string>('Waiting for peer');

  // Chat
  const [chatMessages, setChatMessages] = useState<RtcChatItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // Refs for WebRTC & MediaStreams
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const lastSignalIdRef = useRef<number>(0);
  const lastChatIdRef = useRef<number>(0);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ]);
  const makingOfferRef = useRef<boolean>(false);
  const offerSentForCurrentPeerRef = useRef<boolean>(false);

  const otherRole: RtcPeerRole = role === 'host' ? 'guest' : 'host';

  const stopAllMedia = useCallback(() => {
    [screenStreamRef.current, camStreamRef.current, micStreamRef.current].forEach((stream) => {
      if (stream) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      }
    });
    screenStreamRef.current = null;
    camStreamRef.current = null;
    micStreamRef.current = null;
    setIsScreenSharing(false);
    setIsCamOn(false);
    setIsMicOn(false);

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    setHasRemoteStream(false);
    offerSentForCurrentPeerRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      stopAllMedia();
    };
  }, [stopAllMedia]);

  const syncLocalPreview = useCallback(() => {
    if (!localVideoRef.current) return;
    const previewStream = screenStreamRef.current || camStreamRef.current || null;
    localVideoRef.current.srcObject = previewStream;
  }, []);

  const ensurePeerConnection = useCallback(
    (activeRoomId: string, myRole: RtcPeerRole) => {
      if (pcRef.current && pcRef.current.signalingState !== 'closed') {
        return pcRef.current;
      }

      const targetRole: RtcPeerRole = myRole === 'host' ? 'guest' : 'host';
      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void sendRtcSignalApi(activeRoomId, {
            fromRole: myRole,
            toRole: targetRole,
            type: 'ice',
            payload: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (remoteVideoRef.current) {
          if (stream) {
            remoteVideoRef.current.srcObject = stream;
          } else {
            const ms = (remoteVideoRef.current.srcObject as MediaStream | null) || new MediaStream();
            ms.addTrack(ev.track);
            remoteVideoRef.current.srcObject = ms;
          }
          setHasRemoteStream(true);
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') setRtcConnectionState('Connected (Encrypted P2P)');
        else if (st === 'connecting') setRtcConnectionState('Negotiating ICE Connection...');
        else if (st === 'disconnected' || st === 'failed') setRtcConnectionState('Peer Disconnected / Retrying');
        else if (st === 'closed') setRtcConnectionState('Session Closed');
        else setRtcConnectionState('Ready for Peer');
      };

      // Attach any already active local tracks
      [screenStreamRef.current, camStreamRef.current, micStreamRef.current].forEach((stream) => {
        if (stream) {
          stream.getTracks().forEach((track) => {
            pc.addTrack(track, stream);
          });
        }
      });

      pcRef.current = pc;
      return pc;
    },
    []
  );

  const sendOffer = useCallback(
    async (activeRoomId: string, myRole: RtcPeerRole) => {
      if (makingOfferRef.current) return;
      makingOfferRef.current = true;
      try {
        const pc = ensurePeerConnection(activeRoomId, myRole);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        await sendRtcSignalApi(activeRoomId, {
          fromRole: myRole,
          toRole: myRole === 'host' ? 'guest' : 'host',
          type: 'offer',
          payload: pc.localDescription,
        });
        setRtcConnectionState('Offer Dispatched · Awaiting Peer Answer');
      } catch (err: any) {
        setErrorMsg(err?.message || 'Could not negotiate WebRTC session.');
      } finally {
        makingOfferRef.current = false;
      }
    },
    [ensurePeerConnection]
  );

  const handleIncomingSignal = useCallback(
    async (activeRoomId: string, myRole: RtcPeerRole, sig: RtcSignalItem) => {
      if (sig.type === 'bye') {
        setRtcConnectionState('Session Ended by Remote Participant');
        stopAllMedia();
        setRoomId(null);
        return;
      }

      const pc = ensurePeerConnection(activeRoomId, myRole);
      const targetRole: RtcPeerRole = myRole === 'host' ? 'guest' : 'host';

      if (sig.type === 'offer' && sig.payload) {
        try {
          const polite = myRole === 'guest';
          const offerCollision = makingOfferRef.current || pc.signalingState !== 'stable';
          if (offerCollision && !polite) {
            return;
          }
          await pc.setRemoteDescription(new RTCSessionDescription(sig.payload));
          for (const cand of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          pendingIceRef.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendRtcSignalApi(activeRoomId, {
            fromRole: myRole,
            toRole: targetRole,
            type: 'answer',
            payload: pc.localDescription,
          });
          setRtcConnectionState('Connected · Media Channel Active');
        } catch (err: any) {
          setErrorMsg(err?.message || 'Failed processing incoming connection offer.');
        }
      } else if (sig.type === 'answer' && sig.payload) {
        try {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload));
            for (const cand of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current = [];
            setRtcConnectionState('Connected · Media Channel Active');
          }
        } catch {
          // ignore duplicate answer
        }
      } else if (sig.type === 'ice' && sig.payload) {
        try {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(sig.payload));
          } else {
            pendingIceRef.current.push(sig.payload);
          }
        } catch {
          // ignore late ICE candidate
        }
      }
    },
    [ensurePeerConnection, stopAllMedia]
  );

  // Signaling + chat poll loop whenever inside a room
  useEffect(() => {
    if (!roomId) return;
    let active = true;

    const tick = async () => {
      const res = await pollRtcRoomApi(roomId, {
        role,
        sinceSignalId: lastSignalIdRef.current,
        sinceChatId: lastChatIdRef.current,
      });
      if (!active || !res.success) return;

      if (res.status === 'CLOSED') {
        setRtcConnectionState('Room Closed');
        stopAllMedia();
        setRoomId(null);
        return;
      }

      if (res.iceServers && res.iceServers.length > 0) {
        iceServersRef.current = res.iceServers;
      }
      setHostOnline(Boolean(res.hostOnline));
      setGuestOnline(Boolean(res.guestOnline));
      if (res.guestName !== undefined) setGuestName(res.guestName);

      if (res.chat && res.chat.length > 0) {
        const newMsgs = res.chat;
        lastChatIdRef.current = Math.max(
          lastChatIdRef.current,
          ...newMsgs.map((m) => m.id)
        );
        setChatMessages((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...newMsgs.filter((m) => !seen.has(m.id))];
        });
      }

      if (res.signals && res.signals.length > 0) {
        for (const sig of res.signals) {
          if (sig.id > lastSignalIdRef.current) {
            lastSignalIdRef.current = sig.id;
            await handleIncomingSignal(roomId, role, sig);
          }
        }
      }

      // Host automatically initiates offer when guest appears online for the first time
      if (role === 'host' && res.guestOnline && !offerSentForCurrentPeerRef.current) {
        offerSentForCurrentPeerRef.current = true;
        await sendOffer(roomId, 'host');
      }
      if (role === 'host' && !res.guestOnline) {
        offerSentForCurrentPeerRef.current = false;
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 950);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [roomId, role, handleIncomingSignal, sendOffer, stopAllMedia]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!participantName.trim()) {
      setErrorMsg('Please enter your display name.');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('Please confirm the explicit screen-sharing & audio/video consent box.');
      return;
    }

    setBusy(true);
    try {
      const res = await createRtcRoomApi({
        hostName: participantName.trim(),
        subject: subject.trim() || 'Client Review Consultation',
        clientCode: defaultClientCode || undefined,
        requestNumber: defaultRequestNumber || undefined,
        consentAccepted: true,
      });
      if (!res.success || !res.roomId) {
        setErrorMsg(res.error || 'Could not initialize consultation room.');
        return;
      }
      if (res.iceServers) iceServersRef.current = res.iceServers;
      lastSignalIdRef.current = 0;
      lastChatIdRef.current = 0;
      setChatMessages([]);
      setRole('host');
      setHostName(res.hostName || participantName.trim());
      setRoomSubject(res.subject || subject.trim());
      setRoomId(res.roomId);
      setRtcConnectionState('Room Active · Ready to Share');
      const url =
        typeof window !== 'undefined'
          ? `${window.location.origin}/support?room=${res.roomId}`
          : `/support?room=${res.roomId}`;
      onRoomCreated?.(res.roomId, url);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) {
      setErrorMsg('Enter the Room Code (e.g. TMP-XXXXXX).');
      return;
    }
    if (!participantName.trim()) {
      setErrorMsg('Please enter your name before joining.');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('Please confirm the explicit screen-sharing & audio/video consent box.');
      return;
    }

    setBusy(true);
    try {
      const res = await joinRtcRoomApi(code, {
        participantName: participantName.trim(),
        role: 'guest',
        consentAccepted: true,
      });
      if (!res.success || !res.roomId) {
        setErrorMsg(res.error || 'Could not join room.');
        return;
      }
      if (res.iceServers) iceServersRef.current = res.iceServers;
      lastSignalIdRef.current = 0;
      lastChatIdRef.current = 0;
      setChatMessages([]);
      setRole('guest');
      setHostName(res.hostName || 'Host');
      setGuestName(participantName.trim());
      setRoomSubject(res.subject || 'Live Consultation');
      setRoomId(res.roomId);
      setRtcConnectionState('Joined Room · Establishing Peer Link...');
      ensurePeerConnection(res.roomId, 'guest');
    } finally {
      setBusy(false);
    }
  };

  const replaceOrAddTrack = async (track: MediaStreamTrack, stream: MediaStream) => {
    if (!roomId) return;
    const pc = ensurePeerConnection(roomId, role);
    const existingSender = pc
      .getSenders()
      .find((s) => s.track && s.track.kind === track.kind);
    if (existingSender) {
      await existingSender.replaceTrack(track);
    } else {
      pc.addTrack(track, stream);
      if ((role === 'host' && guestOnline) || (role === 'guest' && hostOnline)) {
        await sendOffer(roomId, role);
      }
    }
  };

  const toggleScreenShare = async () => {
    setErrorMsg(null);
    if (isScreenSharing && screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        if (pcRef.current) {
          const sender = pcRef.current.getSenders().find((s) => s.track === t);
          if (sender) pcRef.current.removeTrack(sender);
        }
        t.stop();
      });
      screenStreamRef.current = null;
      setIsScreenSharing(false);
      syncLocalPreview();
      if (roomId && ((role === 'host' && guestOnline) || (role === 'guest' && hostOnline))) {
        await sendOffer(roomId, role);
      }
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setErrorMsg('Screen sharing API (getDisplayMedia) is not supported or blocked in this browser/HTTPS context.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' } as MediaTrackConstraints,
        audio: true,
      });
      screenStreamRef.current = stream;
      setIsScreenSharing(true);
      syncLocalPreview();

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (screenStreamRef.current) {
            screenStreamRef.current = null;
            setIsScreenSharing(false);
            syncLocalPreview();
          }
        };
        await replaceOrAddTrack(videoTrack, stream);
      }
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        await replaceOrAddTrack(audioTrack, stream);
      }
    } catch (err: any) {
      if (err?.name !== 'NotAllowedError') {
        setErrorMsg(err?.message || 'Screen sharing permission was declined or unavailable.');
      }
    }
  };

  const toggleCamera = async () => {
    setErrorMsg(null);
    if (isCamOn && camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => {
        if (pcRef.current) {
          const sender = pcRef.current.getSenders().find((s) => s.track === t);
          if (sender) pcRef.current.removeTrack(sender);
        }
        t.stop();
      });
      camStreamRef.current = null;
      setIsCamOn(false);
      syncLocalPreview();
      if (roomId && ((role === 'host' && guestOnline) || (role === 'guest' && hostOnline))) {
        await sendOffer(roomId, role);
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera capture is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      camStreamRef.current = stream;
      setIsCamOn(true);
      syncLocalPreview();
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        await replaceOrAddTrack(videoTrack, stream);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to access camera.');
    }
  };

  const toggleMic = async () => {
    setErrorMsg(null);
    if (isMicOn && micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        if (pcRef.current) {
          const sender = pcRef.current.getSenders().find((s) => s.track === t);
          if (sender) pcRef.current.removeTrack(sender);
        }
        t.enabled = false;
        t.stop();
      });
      micStreamRef.current = null;
      setIsMicOn(false);
      if (roomId && ((role === 'host' && guestOnline) || (role === 'guest' && hostOnline))) {
        await sendOffer(roomId, role);
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone capture is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      setIsMicOn(true);
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        await replaceOrAddTrack(audioTrack, stream);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to access microphone.');
    }
  };

  const toggleVideoAndMicCall = async () => {
    setErrorMsg(null);
    if (isCamOn && isMicOn) {
      if (camStreamRef.current) {
        camStreamRef.current.getTracks().forEach((t) => {
          if (pcRef.current) {
            const sender = pcRef.current.getSenders().find((s) => s.track === t);
            if (sender) pcRef.current.removeTrack(sender);
          }
          t.stop();
        });
        camStreamRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => {
          if (pcRef.current) {
            const sender = pcRef.current.getSenders().find((s) => s.track === t);
            if (sender) pcRef.current.removeTrack(sender);
          }
          t.stop();
        });
        micStreamRef.current = null;
      }
      setIsCamOn(false);
      setIsMicOn(false);
      syncLocalPreview();
      if (roomId && ((role === 'host' && guestOnline) || (role === 'guest' && hostOnline))) {
        await sendOffer(roomId, role);
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera and microphone capture are not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      const vTracks = stream.getVideoTracks();
      const aTracks = stream.getAudioTracks();
      if (vTracks.length > 0) {
        camStreamRef.current = new MediaStream(vTracks);
        setIsCamOn(true);
      }
      if (aTracks.length > 0) {
        micStreamRef.current = new MediaStream(aTracks);
        setIsMicOn(true);
      }
      syncLocalPreview();
      for (const vt of vTracks) {
        await replaceOrAddTrack(vt, camStreamRef.current || stream);
      }
      for (const at of aTracks) {
        await replaceOrAddTrack(at, micStreamRef.current || stream);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to access camera and microphone.');
    }
  };

  const handleEndSession = async () => {
    const activeId = roomId;
    stopAllMedia();
    setRoomId(null);
    if (activeId) {
      await closeRtcRoomApi(activeId, role);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId || !chatInput.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      const res = await sendRtcChatApi(roomId, {
        fromRole: role,
        senderName: participantName.trim() || (role === 'host' ? hostName : guestName || 'Guest'),
        text: chatInput.trim(),
      });
      if (res.success && res.message) {
        const msg = res.message;
        lastChatIdRef.current = Math.max(lastChatIdRef.current, msg.id);
        setChatMessages((prev) => (prev.some((p) => p.id === msg.id) ? prev : [...prev, msg]));
        setChatInput('');
      }
    } finally {
      setSendingChat(false);
    }
  };

  const copyText = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const inviteUrl =
    roomId && typeof window !== 'undefined'
      ? `${window.location.origin}/support?room=${roomId}`
      : roomId
      ? `/support?room=${roomId}`
      : '';

  const isPeerLive = hasRemoteStream || rtcConnectionState.startsWith('Connected');

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 ${
        inline ? 'border-t-2 border-t-[#0f2145]' : 'border-t-2 border-t-[#881337]'
      } overflow-hidden text-xs text-slate-800`}
    >
      {/* Room Header Bar */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#881337] text-white flex items-center justify-center shrink-0">
            {preferredFocus === 'video' ? <Video className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-slate-900 truncate">
              {preferredFocus === 'video'
                ? 'Peer-to-Peer Live Video Consultation & Screen Sharing'
                : 'Inbuilt Screen Sharing, Audio & Video Consultation Room'}
            </h3>
            <p className="text-[11px] text-slate-500 truncate">
              Encrypted browser-native WebRTC P2P room · Audio/video call &amp; screen share · Explicit peer consent
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={() => {
              void handleEndSession();
              onClose();
            }}
            aria-label="Close Screen Sharing Room"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!roomId ? (
        /* ==================== LOBBY: CREATE OR JOIN ==================== */
        <div className="p-5 space-y-5">
          <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setErrorMsg(null);
              }}
              className={`px-3.5 py-1.5 rounded-md font-bold text-xs cursor-pointer transition whitespace-nowrap ${
                mode === 'create'
                  ? 'bg-white text-[#881337] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Start New Share Room
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setErrorMsg(null);
              }}
              className={`px-3.5 py-1.5 rounded-md font-bold text-xs cursor-pointer transition whitespace-nowrap ${
                mode === 'join'
                  ? 'bg-white text-[#881337] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Join With Room Code
            </button>
          </div>

          <form
            onSubmit={mode === 'create' ? handleCreateRoom : handleJoinRoom}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Your Name *</span>
                <input
                  type="text"
                  required
                  value={participantName}
                  onChange={(e) => setParticipantName(e.target.value)}
                  placeholder="e.g. CA Rajesh Sharma or Client Coordinator"
                  className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                />
              </label>

              {mode === 'create' ? (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Discussion Topic / Return Ref *</span>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. GSTR-2B Mismatch & ITR Verification"
                    className="border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#881337]"
                  />
                </label>
              ) : (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Room Code *</span>
                  <input
                    type="text"
                    required
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. TMP-4A9X2B"
                    className="border border-slate-300 rounded-lg px-3 py-2 font-mono uppercase focus:outline-none focus:border-[#881337]"
                  />
                </label>
              )}
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5"
              />
              <span className="text-[11px] text-slate-700 leading-relaxed">
                I explicitly consent to participate in this inbuilt WebRTC session. Screen sharing, microphone, and camera capture remain <strong>OFF</strong> until I press Share Screen / Mic / Camera and grant browser permission.
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Room traffic stays isolated from database records and expires cleanly on exit.</span>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Monitor className="w-4 h-4" />
                <span>
                  {busy
                    ? 'Connecting...'
                    : mode === 'create'
                    ? 'Open Inbuilt Screen-Share Room'
                    : 'Join Screen-Share Room'}
                </span>
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* ==================== ACTIVE LIVE ROOM STAGE ==================== */
        <div className="p-5 space-y-4">
          {/* Top Session Telemetry & Invite Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-mono font-black text-sm text-[#881337]">{roomId}</span>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-slate-900 truncate">{roomSubject}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isPeerLive ? 'bg-emerald-600' : 'bg-amber-500'
                    }`}
                  />
                  <span>{rtcConnectionState}</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  Host: <strong>{hostName}</strong> ({hostOnline ? 'Online' : 'Idle'})
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Participant:{' '}
                  <strong>{guestName || 'Awaiting Join'}</strong> ({guestOnline ? 'Online' : 'Waiting'})
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void copyText('code', roomId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 font-mono font-bold text-slate-800 cursor-pointer"
              >
                {copiedKey === 'code' ? (
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                )}
                <span>{copiedKey === 'code' ? 'Code Copied' : `Copy Code (${roomId})`}</span>
              </button>

              <button
                type="button"
                onClick={() => void copyText('link', inviteUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 font-bold text-slate-800 cursor-pointer"
              >
                {copiedKey === 'link' ? (
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#881337]" />
                )}
                <span>{copiedKey === 'link' ? 'Invite Link Copied' : 'Copy Client Join Link'}</span>
              </button>
            </div>
          </div>

          {/* Media Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleVideoAndMicCall()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-bold cursor-pointer transition ${
                  isCamOn && isMicOn
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-[#0f2145] hover:bg-[#172f61] text-white'
                }`}
              >
                {isCamOn && isMicOn ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                <span>{isCamOn && isMicOn ? 'Stop Video Call' : 'Enable Video & Mic'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleScreenShare()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-bold cursor-pointer transition ${
                  isScreenSharing
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-[#881337] hover:bg-[#9f1239] text-white'
                }`}
              >
                {isScreenSharing ? (
                  <MonitorOff className="w-4 h-4" />
                ) : (
                  <Monitor className="w-4 h-4" />
                )}
                <span>{isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleMic()}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-bold cursor-pointer transition ${
                  isMicOn
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{isMicOn ? 'Mic Active' : 'Mic Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleCamera()}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-bold cursor-pointer transition ${
                  isCamOn
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isCamOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                <span>{isCamOn ? 'Cam Active' : 'Cam Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const el = stageContainerRef.current;
                  if (el && el.requestFullscreen) {
                    void el.requestFullscreen().catch(() => {});
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Fullscreen</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleEndSession()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              <span>End &amp; Revoke Session</span>
            </button>
          </div>

          {/* 2-Column Video Stage & Live Session Chat */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Screen / Video Viewport */}
            <div
              ref={stageContainerRef}
              className="lg:col-span-8 rounded-xl bg-slate-950 border border-slate-800 overflow-hidden relative min-h-[300px] flex flex-col justify-between"
            >
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={`w-full h-[300px] sm:h-[360px] object-contain bg-slate-950 ${
                  hasRemoteStream ? 'block' : 'hidden'
                }`}
              />

              {!hasRemoteStream && (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-300 space-y-2">
                  <Monitor className="w-9 h-9 text-[#d4af37]" />
                  <div className="text-sm font-bold text-white">
                    {isScreenSharing || isCamOn
                      ? 'Your Local Screen / Camera Is Broadcasting'
                      : 'Ready for Inbuilt Screen Sharing & Video'}
                  </div>
                  <p className="text-[11px] text-slate-400 max-w-md">
                    {guestOnline || (role === 'guest' && hostOnline)
                      ? 'Remote participant is online. Either participant can click "Share Screen" above to present a window, tab, or full desktop live.'
                      : `Share room code ${roomId} or click "Copy Client Join Link" and open /support?room=${roomId} on the other device.`}
                  </p>
                </div>
              )}

              {/* Local Self/Screen Preview Inset */}
              <div
                className={`border-t border-slate-800 bg-slate-900/95 px-3 py-2 flex items-center justify-between gap-3 ${
                  isScreenSharing || isCamOn ? '' : 'opacity-80'
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] text-slate-300">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      isScreenSharing || isCamOn ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  />
                  <span>
                    Local Preview:{' '}
                    <strong className="text-white">
                      {isScreenSharing
                        ? 'Screen Capture Active'
                        : isCamOn
                        ? 'Camera Active'
                        : 'Paused'}
                    </strong>
                  </span>
                </div>
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-16 w-28 rounded border border-slate-700 object-cover bg-black ${
                    isScreenSharing || isCamOn ? 'block' : 'hidden'
                  }`}
                />
              </div>
            </div>

            {/* Live Room Chat Panel */}
            <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col h-[360px]">
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-white rounded-t-xl flex items-center justify-between">
                <span className="font-bold text-slate-900">Session Notes &amp; Live Chat</span>
                <span className="font-mono text-[10.5px] text-slate-500">
                  {chatMessages.length} msg(s)
                </span>
              </div>

              <div className="flex-1 p-3 space-y-2">
                {chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2 rounded-lg text-[11px] ${
                      m.senderName === 'System'
                        ? 'bg-amber-50 border border-amber-200 text-amber-900'
                        : m.fromRole === role
                        ? 'bg-[#fff1f2] border border-[#fecdd3] text-slate-900 ml-4'
                        : 'bg-white border border-slate-200 text-slate-900 mr-4'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 mb-0.5">
                      <strong className="text-slate-800">{m.senderName}</strong>
                      <span className="font-mono">
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="leading-relaxed break-words">{m.text}</div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleSendChat}
                className="p-2.5 border-t border-slate-200 bg-white rounded-b-xl flex gap-1.5"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Type a message or filing note..."
                  className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#881337]"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatInput.trim()}
                  className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
