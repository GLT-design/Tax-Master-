import express from 'express';
import crypto from 'crypto';

export type RtcPeerRole = 'host' | 'guest';

export interface RtcSignalItem {
  id: number;
  fromRole: RtcPeerRole;
  toRole: RtcPeerRole;
  type: 'offer' | 'answer' | 'ice' | 'renegotiate' | 'media-state' | 'bye';
  payload: any;
  createdAt: string;
}

export interface RtcChatItem {
  id: number;
  fromRole: RtcPeerRole;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface RtcRoomRecord {
  roomId: string;
  subject: string;
  clientCode?: string;
  requestNumber?: string;
  initiatedBy: 'Firm Staff' | 'Client Visitor';
  hostName: string;
  guestName?: string;
  status: 'ACTIVE' | 'CLOSED';
  consentAcknowledged: boolean;
  hostLastSeenAt: number;
  guestLastSeenAt: number;
  nextSeqId: number;
  signals: RtcSignalItem[];
  chat: RtcChatItem[];
  createdAt: string;
  expiresAt: number;
}

function sanitize(raw: unknown, maxLen = 280): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function generateRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return `TMP-${code}`;
}

export function registerRtcRoutes(
  app: express.Express,
  deps: {
    verifySessionRequest: (req: express.Request) => { valid: true; user: any } | { valid: false; reason: string };
  }
) {
  const rooms = new Map<string, RtcRoomRecord>();
  const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
  const PEER_ACTIVE_WINDOW_MS = 12_000;

  const pruneExpired = () => {
    const now = Date.now();
    for (const [id, r] of rooms.entries()) {
      if (now > r.expiresAt || (r.status === 'CLOSED' && now - Math.max(r.hostLastSeenAt, r.guestLastSeenAt) > 10 * 60 * 1000)) {
        rooms.delete(id);
      }
    }
    if (rooms.size > 200) {
      const oldest = Array.from(rooms.values()).sort((a, b) => a.hostLastSeenAt - b.hostLastSeenAt);
      for (let i = 0; i < rooms.size - 200; i++) {
        rooms.delete(oldest[i].roomId);
      }
    }
  };

  const cleanupTimer = setInterval(pruneExpired, 5 * 60 * 1000);
  cleanupTimer.unref?.();

  // Create a live inbuilt screen-sharing / audio-video consultation room
  app.post('/api/rtc/rooms', (req, res) => {
    try {
      pruneExpired();
      const session = deps.verifySessionRequest(req);
      const consentAccepted = Boolean(req.body?.consentAccepted);
      if (!consentAccepted) {
        res.status(400).json({
          success: false,
          error: 'Explicit user consent acknowledgement is required before creating a screen-sharing room.',
        });
        return;
      }

      const rawHostName = sanitize(req.body?.hostName, 80);
      const hostName = session.valid
        ? rawHostName || String(session.user.name || 'Practice Specialist')
        : rawHostName || 'Client Participant';
      const subject = sanitize(req.body?.subject, 160) || 'Tax & Compliance Consultation';
      const clientCode = sanitize(req.body?.clientCode, 24).toUpperCase() || undefined;
      const requestNumber = sanitize(req.body?.requestNumber, 32).toUpperCase() || undefined;

      let roomId = generateRoomId();
      while (rooms.has(roomId)) roomId = generateRoomId();

      const now = Date.now();
      const room: RtcRoomRecord = {
        roomId,
        subject,
        clientCode,
        requestNumber,
        initiatedBy: session.valid ? 'Firm Staff' : 'Client Visitor',
        hostName,
        status: 'ACTIVE',
        consentAcknowledged: true,
        hostLastSeenAt: now,
        guestLastSeenAt: 0,
        nextSeqId: 1,
        signals: [],
        chat: [
          {
            id: 1,
            fromRole: 'host',
            senderName: 'System',
            text: `Inbuilt encrypted screen-share room ${roomId} opened by ${hostName}. Share code ${roomId} with your participant to connect.`,
            createdAt: new Date().toISOString(),
          },
        ],
        createdAt: new Date().toISOString(),
        expiresAt: now + ROOM_TTL_MS,
      };
      room.nextSeqId = 2;
      rooms.set(roomId, room);

      res.json({
        success: true,
        roomId: room.roomId,
        subject: room.subject,
        hostName: room.hostName,
        initiatedBy: room.initiatedBy,
        createdAt: room.createdAt,
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Could not create screen-sharing room.' });
    }
  });

  // Join an active room by Room ID (isolated — exposes ZERO internal client/tax data)
  app.post('/api/rtc/rooms/:roomId/join', (req, res) => {
    const roomId = sanitize(req.params.roomId, 24).toUpperCase();
    const room = rooms.get(roomId);
    if (!room || Date.now() > room.expiresAt) {
      res.status(404).json({ success: false, error: `Room "${roomId}" was not found or has expired.` });
      return;
    }
    if (room.status === 'CLOSED') {
      res.status(410).json({ success: false, error: `Room "${roomId}" has already been closed by the host.` });
      return;
    }
    if (!req.body?.consentAccepted) {
      res.status(400).json({
        success: false,
        error: 'Explicit consent confirmation is required prior to joining a screen-sharing / video room.',
      });
      return;
    }

    const role: RtcPeerRole = req.body?.role === 'host' ? 'host' : 'guest';
    const participantName =
      sanitize(req.body?.participantName, 80) || (role === 'host' ? room.hostName : 'Joined Participant');
    const now = Date.now();
    if (role === 'host') {
      room.hostName = participantName;
      room.hostLastSeenAt = now;
    } else {
      room.guestName = participantName;
      room.guestLastSeenAt = now;
    }
    room.chat.push({
      id: room.nextSeqId++,
      fromRole: role,
      senderName: 'System',
      text: `${participantName} (${role === 'host' ? 'Host' : 'Participant'}) joined the session.`,
      createdAt: new Date().toISOString(),
    });
    if (room.chat.length > 150) room.chat = room.chat.slice(-150);

    res.json({
      success: true,
      roomId: room.roomId,
      subject: room.subject,
      hostName: room.hostName,
      guestName: room.guestName || null,
      status: room.status,
      role,
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });
  });

  // Poll pending WebRTC signals + presence + in-room chat
  app.get('/api/rtc/rooms/:roomId', (req, res) => {
    const roomId = sanitize(req.params.roomId, 24).toUpperCase();
    const room = rooms.get(roomId);
    if (!room || Date.now() > room.expiresAt) {
      res.status(404).json({ success: false, error: `Room "${roomId}" not found or expired.` });
      return;
    }

    const role: RtcPeerRole = req.query.role === 'host' ? 'host' : 'guest';
    const sinceSignalId = Number(req.query.sinceSignalId || 0) || 0;
    const sinceChatId = Number(req.query.sinceChatId || 0) || 0;
    const now = Date.now();

    if (role === 'host') room.hostLastSeenAt = now;
    else room.guestLastSeenAt = now;

    const signals = room.signals.filter((s) => s.toRole === role && s.id > sinceSignalId);
    const chat = room.chat.filter((c) => c.id > sinceChatId);

    res.json({
      success: true,
      roomId: room.roomId,
      subject: room.subject,
      hostName: room.hostName,
      guestName: room.guestName || null,
      status: room.status,
      hostOnline: now - room.hostLastSeenAt <= PEER_ACTIVE_WINDOW_MS,
      guestOnline: room.guestLastSeenAt > 0 && now - room.guestLastSeenAt <= PEER_ACTIVE_WINDOW_MS,
      signals,
      chat,
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });
  });

  // Exchange SDP Offer / Answer / ICE candidate / Media state
  app.post('/api/rtc/rooms/:roomId/signal', (req, res) => {
    const roomId = sanitize(req.params.roomId, 24).toUpperCase();
    const room = rooms.get(roomId);
    if (!room || Date.now() > room.expiresAt) {
      res.status(404).json({ success: false, error: 'Room not found or expired.' });
      return;
    }
    if (room.status === 'CLOSED') {
      res.status(410).json({ success: false, error: 'Room has been closed.' });
      return;
    }

    const fromRole: RtcPeerRole = req.body?.fromRole === 'host' ? 'host' : 'guest';
    const toRole: RtcPeerRole = req.body?.toRole === 'host' ? 'host' : 'guest';
    const allowedTypes = new Set(['offer', 'answer', 'ice', 'renegotiate', 'media-state', 'bye']);
    const type = allowedTypes.has(req.body?.type) ? req.body.type : null;
    if (!type) {
      res.status(400).json({ success: false, error: 'Unsupported WebRTC signal type.' });
      return;
    }

    const now = Date.now();
    if (fromRole === 'host') room.hostLastSeenAt = now;
    else room.guestLastSeenAt = now;

    const sigItem: RtcSignalItem = {
      id: room.nextSeqId++,
      fromRole,
      toRole,
      type,
      payload: req.body?.payload ?? null,
      createdAt: new Date().toISOString(),
    };
    room.signals.push(sigItem);
    if (room.signals.length > 300) {
      room.signals = room.signals.slice(-300);
    }

    res.json({ success: true, id: sigItem.id });
  });

  // Post in-room text chat message
  app.post('/api/rtc/rooms/:roomId/chat', (req, res) => {
    const roomId = sanitize(req.params.roomId, 24).toUpperCase();
    const room = rooms.get(roomId);
    if (!room || Date.now() > room.expiresAt || room.status === 'CLOSED') {
      res.status(404).json({ success: false, error: 'Active room not found.' });
      return;
    }

    const fromRole: RtcPeerRole = req.body?.fromRole === 'host' ? 'host' : 'guest';
    const senderName = sanitize(req.body?.senderName, 60) || (fromRole === 'host' ? room.hostName : room.guestName || 'Participant');
    const text = sanitize(req.body?.text, 600);
    if (!text) {
      res.status(400).json({ success: false, error: 'Message text cannot be empty.' });
      return;
    }

    const msg: RtcChatItem = {
      id: room.nextSeqId++,
      fromRole,
      senderName,
      text,
      createdAt: new Date().toISOString(),
    };
    room.chat.push(msg);
    if (room.chat.length > 150) room.chat = room.chat.slice(-150);
    res.json({ success: true, message: msg });
  });

  // Close room & broadcast termination signal
  app.post('/api/rtc/rooms/:roomId/close', (req, res) => {
    const roomId = sanitize(req.params.roomId, 24).toUpperCase();
    const room = rooms.get(roomId);
    if (!room) {
      res.json({ success: true });
      return;
    }
    const fromRole: RtcPeerRole = req.body?.fromRole === 'host' ? 'host' : 'guest';
    const toRole: RtcPeerRole = fromRole === 'host' ? 'guest' : 'host';
    room.status = 'CLOSED';
    room.signals.push({
      id: room.nextSeqId++,
      fromRole,
      toRole,
      type: 'bye',
      payload: { reason: 'Session ended by participant' },
      createdAt: new Date().toISOString(),
    });
    room.chat.push({
      id: room.nextSeqId++,
      fromRole,
      senderName: 'System',
      text: 'Screen-sharing session closed cleanly.',
      createdAt: new Date().toISOString(),
    });
    res.json({ success: true });
  });
}
