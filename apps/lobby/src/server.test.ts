import { createHmac } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { VERSION, type Admission, type Reservation, type Room, type Signal } from '../../../packages/protocol/src/wire.js';
import { createLobby } from './server.js';

type Envelope = { type?: string; requestId?: number; data?: unknown; error?: string };
const profile = { name: 'Soldado', color: '#657646' };
const closeables: WebSocket[] = [];
let server: Server | undefined;
let now = Date.now();

async function listen(options: Parameters<typeof createLobby>[0] = {}) {
  server = createLobby({ now: () => now, ...options });
  const lobby = server;
  await new Promise<void>((resolve) => lobby.listen(0, '127.0.0.1', resolve));
  return 'ws://127.0.0.1:' + (lobby.address() as AddressInfo).port + '/ws';
}

async function connect(url: string) {
  const ws = new WebSocket(url);
  closeables.push(ws);
  let counter = 0;
  const messages: Envelope[] = [];
  const waiting = new Set<{ matcher: (item: Envelope) => boolean; resolve: (item: Envelope) => void }>();
  ws.on('message', (payload) => {
    const message = JSON.parse(payload.toString()) as Envelope;
    for (const listener of waiting) {
      if (listener.matcher(message)) {
        listener.resolve(message);
        return;
      }
    }
    messages.push(message);
  });
  await new Promise<void>((resolve, reject) => {
    ws.on('error', reject);
    ws.on('open', resolve);
  });
  const next = (matcher: (item: Envelope) => boolean) => {
    const found = messages.findIndex(matcher);
    if (found >= 0) return Promise.resolve(messages.splice(found, 1)[0]);
    return new Promise<Envelope>((resolve, reject) => {
      const listener = {
        matcher,
        resolve: (item: Envelope) => {
          clearTimeout(timeout);
          waiting.delete(listener);
          resolve(item);
        },
      };
      const timeout = setTimeout(() => {
        waiting.delete(listener);
        reject(new Error('Resposta do lobby ausente.'));
      }, 3000);
      waiting.add(listener);
    });
  };
  const request = async <T = unknown>(type: string, fields = {}, version = VERSION): Promise<T> => {
    const requestId = ++counter;
    ws.send(JSON.stringify({ type, version, requestId, ...fields }));
    const reply = await next((item) => item.requestId === requestId);
    if (reply.error) throw new Error(reply.error);
    return reply.data as T;
  };
  const { playerId } = await request<{ playerId: string }>('hello');
  return {
    ws, request, playerId, messages,
    event: async <T>(type: string) => (await next((item) => item.type === type)).data as T,
    create: (name = 'Arena Sul', capacity = 2) => request<Room>('create', { name, capacity, profile }),
    list: () => request<Room[]>('list'),
    join: (roomId: string) => request<Admission>('join', { roomId, profile }),
    end: () => new Promise<void>((resolve) => { ws.once('close', resolve); ws.close(); }),
  };
}

afterEach(async () => {
  for (const ws of closeables.splice(0)) ws.terminate();
  const lobby = server;
  server = undefined;
  if (lobby) await new Promise<void>((resolve) => lobby.close(() => resolve()));
  now = Date.now();
});

it('serve o build de produção junto ao healthcheck e restringe o acesso aos arquivos públicos', async () => {
  const root = await mkdtemp(join(tmpdir(), 'arena-web-'));
  try {
    await mkdir(join(root, 'assets'));
    await Promise.all([
      writeFile(join(root, 'index.html'), '<title>Arena</title>'),
      writeFile(join(root, 'assets', 'index-123.js'), 'export {};'),
      writeFile(join(root, 'private.js'), 'privado'),
    ]);
    const address = await listen({ env: { LOBBY_STATIC_DIR: root } });
    const origin = new URL(address.replace('ws:', 'http:')).origin;
    const index = await fetch(origin + '/?room=teste');
    expect(index.headers.get('content-type')).toMatch(/^text\/html/);
    expect(index.headers.get('cache-control')).toBe('no-cache');
    expect(await index.text()).toBe('<title>Arena</title>');
    const asset = await fetch(origin + '/assets/index-123.js', { method: 'HEAD' });
    expect(asset.headers.get('content-type')).toMatch(/^text\/javascript/);
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect(await asset.text()).toBe('');
    const privateFile = await fetch(origin + '/private.js');
    expect(privateFile.status).toBe(404);
    const health = await fetch(origin + '/health');
    expect(await health.json()).toEqual({ ok: true });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

describe('sinalização WebSocket real', () => {
  it('lista, isola salas e reserva a última vaga atomicamente', async () => {
    const url = await listen();
    const [host, guest, otherGuest, otherHost] = await Promise.all(Array.from({ length: 4 }, () => connect(url)));
    expect(await guest.list()).toEqual([]);
    const room = await host.create();
    const unrelated = await otherHost.create('Arena Norte');
    expect(await guest.list()).toEqual([room, unrelated]);
    await expect(guest.join('inexistente')).rejects.toThrow('Sala não encontrada');
    const races = await Promise.allSettled([guest.join(room.id), otherGuest.join(room.id)]);
    expect(races.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(races.filter((r) => r.status === 'rejected')).toEqual([expect.objectContaining({ reason: expect.objectContaining({ message: 'Sala cheia.' }) })]);
    const winner = races[0].status === 'fulfilled' ? guest : otherGuest;
    const { token, peerId } = await host.event<Reservation>('reservation');
    expect(peerId).toBe(winner.playerId);
    expect((await guest.list())[0]).toMatchObject({ players: 1, reserved: 1, state: 'full' });
    await expect(otherHost.request('confirm', { peerId, token })).rejects.toThrow('Reserva inválida');
    await expect(winner.request('confirm', { peerId, token })).rejects.toThrow('Ação reservada');
    await host.request('confirm', { peerId, token });
    expect((await winner.list())[0]).toMatchObject({ players: 2, reserved: 0, state: 'full' });
    await winner.request('leave');
    expect(await host.event<Reservation>('departure')).toMatchObject({ peerId });
    expect((await winner.list())[0]).toMatchObject({ players: 1, reserved: 0, state: 'waiting' });
    await host.request('leave');
    expect(await winner.list()).toEqual([unrelated]);
  });

  it('expira reserva e remove sala sem presença sem depender de mensagens do cliente', async () => {
    const url = await listen({ presenceMs: 5000, reservationMs: 2000, sweepMs: 10 });
    const [host, guest, other] = await Promise.all(Array.from({ length: 3 }, () => connect(url)));
    const room = await host.create();
    await guest.join(room.id);
    const reservation = await host.event<Reservation>('reservation');
    now += 2500;
    expect(await guest.event<Reservation>('departure')).toMatchObject({ token: reservation.token });
    await expect(host.request('confirm', reservation)).rejects.toThrow('Reserva inválida');
    const replacement = await other.join(room.id);
    expect(replacement.room.reserved).toBe(1);
    await other.request('presence');
    now += 2700;
    await other.request('presence');
    expect(await other.event<Reservation>('departure')).toMatchObject({ token: replacement.token });
    await expect.poll(() => other.list(), { timeout: 2500 }).toEqual([]);
  });

  it('encaminha somente sinalização autorizada com origem vinculada ao socket', async () => {
    const url = await listen({ reservationMs: 1000 });
    const [host, guest, outsider] = await Promise.all(Array.from({ length: 3 }, () => connect(url)));
    const room = await host.create();
    const { token } = await guest.join(room.id);
    const offer = { description: { type: 'offer', sdp: 'v=0' } };
    const answer = { description: { type: 'answer', sdp: 'v=0' } };
    await expect(guest.request('hello', {}, VERSION + 1)).rejects.toThrow('Versão incompatível');
    await expect(outsider.request('signal', { peerId: guest.playerId, token, signal: offer })).rejects.toThrow('Sinalização inválida');
    await expect(guest.request('signal', { peerId: host.playerId, token: 'inválido', signal: answer })).rejects.toThrow('Reserva inválida');
    await expect(guest.request('signal', { peerId: outsider.playerId, token, signal: answer })).rejects.toThrow('Destino inválido');
    await expect(guest.request('signal', { peerId: host.playerId, token, signal: offer })).rejects.toThrow('Descrição inválida');
    await expect(host.request('signal', { peerId: guest.playerId, token, signal: { description: null, candidate: { candidate: '' } } })).rejects.toThrow('Sinalização inválida');
    await expect(host.request('snapshot', { tick: 1 })).rejects.toThrow('Mensagem desconhecida');
    await host.request('signal', { peerId: guest.playerId, token, signal: offer });
    expect(await guest.event<Signal>('signal')).toEqual({ peerId: host.playerId, token, signal: offer });
    await guest.request('signal', { peerId: host.playerId, token, signal: answer });
    expect(await host.event<Signal>('signal')).toEqual({ peerId: guest.playerId, token, signal: answer });
    expect(outsider.messages).toEqual([]);
    await host.request('confirm', { peerId: guest.playerId, token });
    now += 1100;
    await expect(guest.request('signal', { peerId: host.playerId, token, signal: answer })).rejects.toThrow('Reserva inválida ou expirada');
    expect((await outsider.list())[0].players).toBe(2);
  });

  it('mantém uma vaga confirmada se apenas o socket do convidado cair', async () => {
    const url = await listen();
    const [host, guest, spectator] = await Promise.all(Array.from({ length: 3 }, () => connect(url)));
    const room = await host.create();
    const { token } = await guest.join(room.id);
    const peerId = guest.playerId;
    await host.request('confirm', { peerId, token });
    await guest.end();
    expect((await spectator.list())[0]).toMatchObject({ players: 2 });
    await host.request('remove', { peerId, token });
    expect((await spectator.list())[0]).toMatchObject({ players: 1 });
    await host.end();
    await expect.poll(() => spectator.list()).toEqual([]);
  });

  it('aplica a lista de origens no upgrade WebSocket', async () => {
    const origin = 'https://arena.exemplo';
    const url = await listen({ env: { LOBBY_ORIGINS: origin } });
    const rejected = new WebSocket(url, { origin: 'https://origem-incorreta.exemplo' });
    closeables.push(rejected);
    rejected.on('error', () => {});
    const status = await new Promise<number | undefined>((resolve) => {
      rejected.once('unexpected-response', (_request, response) => {
        response.resume();
        resolve(response.statusCode);
      });
    });
    expect(status).toBe(403);
    rejected.terminate();
    const accepted = new WebSocket(url, { origin });
    closeables.push(accepted);
    await new Promise<void>((resolve, reject) => {
      accepted.once('open', resolve);
      accepted.once('error', reject);
    });
    expect(accepted.readyState).toBe(WebSocket.OPEN);
  });
  it('fornece credenciais TURN temporárias sem retornar o segredo', async () => {
    const secret = 'segredo-local-do-teste';
    const url = await listen({ env: {
      ICE_STUN_URLS: 'stun:localhost:3478',
      ICE_TURN_URLS: 'turn:localhost:3478',
      ICE_TURN_SECRET: secret,
      ICE_TURN_TTL: '90',
    } });
    const player = await connect(url);
    const { iceServers } = await player.request<{ iceServers: RTCIceServer[] }>('hello');
    const username = `${Math.floor(now / 1000) + 90}:${player.playerId}`;
    expect(iceServers).toEqual([
      { urls: ['stun:localhost:3478'] },
      { urls: ['turn:localhost:3478'], username, credential: createHmac('sha1', secret).update(username).digest('base64') },
    ]);
    expect(JSON.stringify(iceServers)).not.toContain(secret);
  });
});
