import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { pathToFileURL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { MAX_SIGNAL_BYTES, VERSION, cleanText, profileFrom, record, signalFrom, type Profile, type Room, type Signal } from '../../../packages/protocol/src/wire.js';
import { staticWeb } from './static-web.js';

type Session = {
  id: string;
  socket: WebSocket;
  seen: number;
  room?: InternalRoom;
  windowAt: number;
  count: number;
};
type Slot = { session: Session; token: string; profile: Profile; expires: number; accepted: boolean };
type InternalRoom = {
  id: string;
  name: string;
  capacity: number;
  host: Session;
  hostProfile: Profile;
  members: Map<string, Slot>;
  status: 'waiting' | 'running';
};

const LIMIT = 100;
const RESERVATION_MS = 12_000;
const PRESENCE_MS = 5000;
const csv = (value?: string) => value?.split(',').map((item) => item.trim()).filter(Boolean) ?? [];

export function createLobby({
  env = process.env,
  now = () => Date.now(),
  reservationMs = RESERVATION_MS,
  presenceMs = PRESENCE_MS,
  sweepMs = 500,
}: { env?: NodeJS.ProcessEnv; now?: () => number; reservationMs?: number; presenceMs?: number; sweepMs?: number } = {}): Server {
  const sessions = new Set<Session>();
  const rooms = new Map<string, InternalRoom>();
  const allowedOrigins = csv(env.LOBBY_ORIGINS);
  const web = env.LOBBY_STATIC_DIR ? staticWeb(env.LOBBY_STATIC_DIR) : undefined;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_SIGNAL_BYTES, perMessageDeflate: false });
  const server = createServer((req, res) => {
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ ok: true }));
    } else if (web) {
      void web(req, res);
    } else {
      res.writeHead(404).end();
    }
  });

  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' || sessions.size >= 128 || (allowedOrigins.length && !allowedOrigins.includes(req.headers.origin ?? ''))) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws));
  });

  const send = (to: Session, msg: object) => {
    if (to.socket.readyState === WebSocket.OPEN && to.socket.bufferedAmount < 262_144) {
      to.socket.send(JSON.stringify({ version: VERSION, ...msg }));
    }
  };

  const view = (room: InternalRoom): Room => {
    const players = 1 + [...room.members.values()].filter((member) => member.accepted).length;
    return {
      id: room.id,
      name: room.name,
      hostId: room.host.id,
      hostName: room.hostProfile.name,
      capacity: room.capacity,
      players,
      reserved: 1 + room.members.size - players,
      state: 1 + room.members.size >= room.capacity ? 'full' : room.status,
    };
  };

  const release = (room: InternalRoom, id: string, reason: string, notifyGuest: boolean) => {
    const slot = room.members.get(id);
    if (!slot) return;
    room.members.delete(id);
    slot.session.room = undefined;
    send(room.host, { type: 'departure', data: { peerId: id, token: slot.token, reason } });
    if (notifyGuest) send(slot.session, { type: 'departure', data: { peerId: room.host.id, token: slot.token, reason } });
  };

  const leave = (member: Session, reason: string) => {
    const room = member.room;
    if (!room) return;
    member.room = undefined;
    if (member === room.host) {
      rooms.delete(room.id);
      for (const [id, slot] of room.members) {
        // Established WebRTC sessions are independent of discovery.
        release(room, id, reason, !slot.accepted);
      }
    } else {
      release(room, member.id, reason, false);
    }
  };

  const disconnect = (member: Session, reason: string) => {
    // Confirmed participants continue over WebRTC until the host releases their slot.
    if (!member.room?.members.get(member.id)?.accepted) leave(member, reason);
  };

  const iceServers = (id: string) => {
    const result: { urls: string[]; username?: string; credential?: string }[] = [];
    const stun = csv(env.ICE_STUN_URLS);
    const turn = csv(env.ICE_TURN_URLS);
    if (stun.length) result.push({ urls: stun });
    if (turn.length && env.ICE_TURN_SECRET) {
      const ttl = Math.max(60, Number(env.ICE_TURN_TTL) || 3600);
      const username = `${Math.floor(now() / 1000) + Math.floor(ttl)}:${id}`;
      const credential = createHmac('sha1', env.ICE_TURN_SECRET).update(username).digest('base64');
      result.push({ urls: turn, username, credential });
    }
    return result;
  };

  const reservations = (room: InternalRoom) => {
    for (const [id, slot] of room.members) {
      if (!slot.accepted && now() >= slot.expires) release(room, id, 'A reserva expirou.', true);
    }
  };

  const sweep = setInterval(() => {
    for (const session of sessions) if (now() - session.seen > presenceMs) {
      disconnect(session, 'A presença no sinalizador expirou.');
      session.socket.terminate();
    }
    for (const room of rooms.values()) reservations(room);
  }, sweepMs);
  sweep.unref();
  server.once('close', () => {
    clearInterval(sweep);
    sockets.close();
  });

  sockets.on('connection', (socket: WebSocket) => {
    const session: Session = { id: randomUUID(), socket, seen: now(), windowAt: now(), count: 0 };
    sessions.add(session);
    // A dead WebSocket must release a reservation or remove the host listing.
    socket.on('close', () => {
      sessions.delete(session);
      disconnect(session, 'A conexão com o sinalizador foi encerrada.');
    });
    socket.on('error', () => socket.terminate());
    socket.on('message', (raw, binary) => {
      if (binary) return socket.close(1003);
      if (now() - session.windowAt > 1000) {
        session.count = 0;
        session.windowAt = now();
      }
      if (++session.count > LIMIT) return socket.close(1008, 'Muitas mensagens');
      let message: unknown;
      try { message = JSON.parse(raw.toString()); } catch { return; }
      if (!record(message) || typeof message.requestId !== 'number' || !Number.isSafeInteger(message.requestId)) return;
      const requestId = message.requestId;
      const ok = (data?: unknown) => send(session, { requestId, data });
      const fail = (error: string) => send(session, { requestId, error });
      if (message.version !== VERSION) return fail('Versão incompatível do protocolo.');
      if (session.room) reservations(session.room);
      switch (message.type) {
        case 'hello':
          return ok({ playerId: session.id, iceServers: iceServers(session.id) });
        case 'presence':
          session.seen = now();
          return ok();
        case 'list':
          return ok([...rooms.values()].map(view));
        case 'create': {
          if (session.room) return fail('Você já está em uma sala.');
          const profile = profileFrom(message.profile);
          const name = cleanText(message.name, 3, 32);
          const capacity = message.capacity;
          if (!profile || !name || (capacity !== 2 && capacity !== 3 && capacity !== 4)) return fail('Dados da sala inválidos.');
          const room: InternalRoom = { id: randomUUID(), name, capacity, host: session, hostProfile: profile, members: new Map(), status: 'waiting' };
          session.room = room;
          rooms.set(room.id, room);
          return ok(view(room));
        }
        case 'join': {
          if (session.room) return fail('Você já está em uma sala.');
          const room = typeof message.roomId === 'string' ? rooms.get(message.roomId) : undefined;
          const profile = profileFrom(message.profile);
          if (!room) return fail('Sala não encontrada.');
          if (!profile) return fail('Perfil inválido.');
          reservations(room);
          if (1 + room.members.size >= room.capacity) return fail('Sala cheia.');
          const token = randomUUID();
          room.members.set(session.id, { session, profile, token, expires: now() + reservationMs, accepted: false });
          session.room = room;
          ok({ room: view(room), playerId: session.id, token });
          return send(room.host, { type: 'reservation', data: { peerId: session.id, token, profile } });
        }
        case 'state': {
          const room = session.room;
          if (!room || room.host !== session) return fail('Ação reservada ao anfitrião.');
          if (message.state !== 'waiting' && message.state !== 'running') return fail('Estado inválido.');
          room.status = message.state;
          return ok();
        }
        case 'confirm':
        case 'remove': {
          const room = session.room;
          if (!room || room.host !== session) return fail('Ação reservada ao anfitrião.');
          const slot = typeof message.peerId === 'string' ? room.members.get(message.peerId) : undefined;
          if (!slot || slot.token !== message.token) return fail('Reserva inválida ou expirada.');
          if (message.type === 'confirm') slot.accepted = true;
          else release(room, slot.session.id, 'O anfitrião liberou a vaga.', true);
          return ok();
        }
        case 'leave':
          leave(session, 'O participante saiu da sala.');
          return ok();
        case 'signal': {
          const room = session.room;
          const signal = signalFrom(message.signal);
          if (!room || !signal) return fail('Sinalização inválida.');
          const isHost = session === room.host;
          const peerId = message.peerId;
          if (typeof peerId !== 'string' || !isHost && peerId !== room.host.id) return fail('Destino inválido.');
          const slot = room.members.get(isHost ? peerId : session.id);
          if (!slot || slot.token !== message.token || now() >= slot.expires) return fail('Reserva inválida ou expirada.');
          if ('description' in signal && signal.description.type !== (isHost ? 'offer' : 'answer')) return fail('Descrição inválida para este participante.');
          const data: Signal = { peerId: session.id, token: slot.token, signal };
          send(isHost ? slot.session : room.host, { type: 'signal', data });
          return ok();
        }
        default:
          return fail('Mensagem desconhecida.');
      }
    });
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.LOBBY_PORT ?? 8787);
  createLobby().listen(port, process.env.LOBBY_HOST ?? '0.0.0.0', () => {
    console.log(`Sinalizador disponível na porta ${port} em /ws`);
  });
}
