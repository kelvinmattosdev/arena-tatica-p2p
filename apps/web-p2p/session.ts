import { arena, Game, MAP_VERSION, RULES_VERSION, DT, type GameEvent, type Input, type Snapshot } from '../../packages/game-core/index';
import { LobbyClient, PeerLink, VERSION, record, type Departure, type Reservation, type Room } from '../../packages/protocol/src/index';

const PEER_TIMEOUT = 3000;
const WAKE_INTERVAL = 8;
const STEP_MS = DT * 1000;
const MAX_STEPS_PER_TASK = 12;
const HOST_LOST = 'A partida foi encerrada porque a conexão com o anfitrião foi perdida';
type Member = {
  link: PeerLink; reservation: Reservation; admitted: boolean; pending: boolean;
  seen: number; deadline: number; count: number; countFrom: number;
};
type Callbacks = {
  sample: (seq: number) => Input;
  snapshot: (state: Snapshot) => void;
  event: (event: GameEvent) => void;
  ended: (reason: string) => void;
};

export class Session {
  readonly role: 'host' | 'guest';
  room?: Room;
  game?: Game;
  ready = false;
  lost = false;
  lobbyOnline = true;
  rtt?: number;
  route = 'não determinado';
  bytesPerSecond = 0;
  lastSnapshot = 0;
  tickCost = 0;
  localTickRate = 0;
  private bytes = 0;
  private tickSamples = 0;
  private tickTime = 0;
  private measuredAt = performance.now();
  private closed = false;
  private leaving = false;
  private pulse = 0;
  private tickTimer = 0;
  private tickWorker?: Worker;
  private catchUp?: MessageChannel;
  private catchUpPending = false;
  private lastTime = performance.now();
  private accumulator = 0;
  private incomingTick = -1;
  private heartbeatTick = -1;
  private lastEvent = 0;
  private lastActivity = performance.now();
  private inputSeq = 0;
  private latestPing = 0;
  private waitingPing?: number;
  private lastInput?: Input;
  private readonly encoder = new TextEncoder();
  private state?: Snapshot['phase'];
  private readonly peers = new Map<string, Member>();
  private host?: PeerLink;
  private attach?: { resolve: () => void; reject: (error: Error) => void; timer: number };
  private readonly abort = new AbortController();

  constructor(readonly lobby: LobbyClient, role: Session['role'], private readonly callbacks: Callbacks) {
    this.role = role;
    lobby.addEventListener('close', () => { this.lobbyOnline = false; }, { signal: this.abort.signal });
    if (role === 'host') {
      this.game = new Game(arena);
      lobby.addEventListener('reservation', event => this.onReservation((event as CustomEvent<Reservation>).detail), { signal: this.abort.signal });
      lobby.addEventListener('departure', event => {
        const { peerId, token } = (event as CustomEvent<Departure>).detail;
        if (!this.leaving && this.peers.get(peerId)?.link.token === token) this.drop(peerId);
      }, { signal: this.abort.signal });
    }
  }

  get id(): string { return this.lobby.playerId; }

  hostRoom(room: Room): void {
    this.room = room;
    this.ready = true;
    this.startTimers();
  }

  joinRoom(room: Room, token: string): Promise<void> {
    this.room = room;
    const host = new PeerLink(this.lobby, room.hostId, token, false);
    this.host = host;
    this.startTimers();
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => this.end('A negociação da partida demorou a responder.'), 12_000);
      this.attach = { resolve, reject, timer };
      host.addEventListener('open', () => this.send(host, 'hello', { map: MAP_VERSION, rules: RULES_VERSION }));
      host.addEventListener('message', event => this.receiveFromHost((event as CustomEvent<unknown>).detail));
      host.addEventListener('close', () => this.end(this.ready ? HOST_LOST : 'Não foi possível estabelecer a conexão WebRTC com o anfitrião.'));
      void host.start().catch(() => this.end('Falha ao negociar a conexão WebRTC.'));
    });
  }

  private onReservation(reservation: Reservation): void {
    if (this.closed || !this.room || this.peers.has(reservation.peerId)) return;
    const link = new PeerLink(this.lobby, reservation.peerId, reservation.token, true);
    const now = performance.now();
    const member = { link, reservation, admitted: false, pending: false, seen: now, deadline: now + 12_000, count: 0, countFrom: now };
    this.peers.set(link.peerId, member);
    link.addEventListener('message', event => this.receiveFromGuest(member, (event as CustomEvent<unknown>).detail));
    link.addEventListener('close', () => this.drop(link.peerId));
    void link.start().catch(() => this.drop(link.peerId));
  }

  private drop(id: string): void {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    this.game?.removePlayer(id);
    if (!peer.admitted || !this.closed) void this.lobby.remove(id, peer.link.token).catch(() => {});
    peer.link.close();
  }

  private valid(message: unknown): message is Record<string, unknown> {
    if (!record(message) || typeof message.type !== 'string' || message.version !== VERSION || message.room !== this.room?.id) return false;
    this.bytes += this.encoder.encode(JSON.stringify(message)).byteLength;
    return true;
  }

  private receiveFromGuest(member: Member, message: unknown): void {
    const now = performance.now();
    if (now - member.countFrom >= 1000) {
      member.countFrom = now;
      member.count = 0;
    }
    const { link, reservation } = member;
    if (++member.count > 100) return;
    if (record(message) && message.type === 'hello' && message.room === this.room?.id && message.version !== VERSION && !member.admitted) {
      this.send(link, 'end', { reason: 'As versões do protocolo são incompatíveis.' });
      member.deadline = now + 500;
      return;
    }
    if (!this.valid(message)) return;
    if (message.type === 'hello' && !member.pending && !member.admitted) {
      if (message.map !== MAP_VERSION || message.rules !== RULES_VERSION) {
        this.send(link, 'end', { reason: 'As versões do mapa ou das regras são incompatíveis.' });
        member.deadline = now + 500;
        return;
      }
      member.pending = true;
      void this.lobby.confirm(link.peerId, link.token).then(() => {
        if (this.closed || this.peers.get(link.peerId) !== member) return;
        this.game?.addPlayer(link.peerId, reservation.profile.name, reservation.profile.color);
        member.admitted = true;
        member.seen = performance.now();
        this.send(link, 'welcome', { id: link.peerId });
      }).catch(() => this.drop(link.peerId));
      return;
    }
    if (!member.admitted) return;
    if (message.type === 'input' && this.game) {
      // An incoming input also wakes the host if background timers have fallen behind.
      const overdue = this.accumulator + now - this.lastTime;
      if (overdue >= STEP_MS && overdue < STEP_MS * MAX_STEPS_PER_TASK) this.advance();
      if (this.game.receiveInput(link.peerId, message.input)) member.seen = now;
    }
    if (message.type === 'ping' && typeof message.nonce === 'number' && Number.isSafeInteger(message.nonce)) {
      member.seen = now;
      this.send(link, 'pong', { nonce: message.nonce });
    }
    if (message.type === 'leave') this.drop(link.peerId);
  }

  private receiveFromHost(message: unknown): void {
    if (!this.valid(message)) return;
    if (message.type === 'end') {
      this.end(typeof message.reason === 'string' ? message.reason.slice(0, 200) : HOST_LOST);
      return;
    }
    if (!this.ready) {
      if (message.type === 'welcome' && message.id === this.id && this.attach) {
        const { resolve, timer } = this.attach;
        this.attach = undefined;
        window.clearTimeout(timer);
        this.ready = true;
        this.lastActivity = performance.now();
        resolve();
      }
      return;
    }
    const now = performance.now();
    if (message.type === 'pong' && this.waitingPing !== undefined && message.nonce === this.latestPing) {
      this.rtt = now - this.waitingPing;
      this.waitingPing = undefined;
    }
    if (message.type === 'heartbeat' && typeof message.tick === 'number' && Number.isSafeInteger(message.tick) && message.tick > this.heartbeatTick) {
      this.heartbeatTick = message.tick;
      this.lastActivity = now;
    }
    if (message.type === 'event' && record(message.event)) this.deliverEvent(message.event as GameEvent);
    if (message.type === 'snapshot' && record(message.state)) {
      const state = message.state as Snapshot;
      if (!Number.isSafeInteger(state.tick) || state.tick <= this.incomingTick || !Number.isFinite(state.time)
        || !Array.isArray(state.players) || state.players.length > 4 || !state.players.some(p => p?.id === this.id)) return;
      this.incomingTick = state.tick;
      this.lastSnapshot = this.lastActivity = now;
      this.callbacks.snapshot(state);
    }
  }

  private send(link: PeerLink, type: string, data = {}, frequent = false): boolean {
    const packet = { type, version: VERSION, room: this.room?.id, ...data };
    if (!link.send(packet, frequent)) return false;
    this.bytes += this.encoder.encode(JSON.stringify(packet)).byteLength;
    return true;
  }

  private deliverEvent(event: GameEvent): void {
    if (!Number.isSafeInteger(event.id) || event.id <= this.lastEvent) return;
    this.lastEvent = event.id;
    this.callbacks.event(event);
  }

  private startTimers(): void {
    this.lastTime = performance.now();
    this.pulse = window.setInterval(() => this.heartbeat(), 500);
    if (this.game) {
      this.catchUp = new MessageChannel();
      this.catchUp.port1.onmessage = () => {
        this.catchUpPending = false;
        this.advance();
      };
    }
    try {
      const worker = new Worker(new URL('./clock-worker.ts', import.meta.url), { type: 'module' });
      this.tickWorker = worker;
      worker.onmessage = () => {
        this.advance();
        if (!this.closed) worker.postMessage(WAKE_INTERVAL);
      };
      worker.onerror = event => {
        event.preventDefault();
        if (!this.closed && this.tickWorker === worker) this.startTimerFallback();
      };
      worker.postMessage(WAKE_INTERVAL);
    } catch {
      this.startTimerFallback();
    }
  }

  private startTimerFallback(): void {
    this.tickWorker?.terminate();
    this.tickWorker = undefined;
    this.tickTimer = window.setInterval(() => this.advance(), WAKE_INTERVAL);
  }

  private advance(): void {
    const now = performance.now();
    if (this.ready && !this.closed) this.accumulator += now - this.lastTime;
    this.lastTime = now;
    if (!this.ready || this.closed) return;
    if (this.game) this.advanceHost(this.game);
    else this.sendGuestInput(now);
  }

  private advanceHost(game: Game): void {
    // Recover delayed ticks in bounded slices and yield before another slice.
    this.accumulator = Math.min(this.accumulator, PEER_TIMEOUT);
    const previousTick = game.tick;
    for (let steps = 0; this.accumulator >= STEP_MS && steps < MAX_STEPS_PER_TASK; steps++) {
      this.accumulator -= STEP_MS;
      const input = this.callbacks.sample(++this.inputSeq);
      game.receiveInput(this.id, input);
      const start = performance.now();
      game.step();
      this.tickSamples++;
      this.tickTime += performance.now() - start;
    }
    if (game.tick !== previousTick) this.publishState(game, previousTick);
    if (this.accumulator >= STEP_MS && !this.catchUpPending && this.catchUp && !this.closed) {
      this.catchUpPending = true;
      this.catchUp.port2.postMessage(null);
    }
  }

  private sendGuestInput(now: number): void {
    const age = now - this.lastActivity;
    this.lost = age > 1500;
    if (age > PEER_TIMEOUT) {
      this.end(HOST_LOST);
      return;
    }
    if (this.accumulator < STEP_MS) return;
    // A delayed guest sends its current controls once, without replaying stale samples.
    this.accumulator %= STEP_MS;
    if (this.lost || !this.host) return;
    const input = this.callbacks.sample(++this.inputSeq);
    const last = this.lastInput;
    if (!last || input.attack !== last.attack || input.jump !== last.jump || input.dash !== last.dash
      || input.reload !== last.reload || input.weapon !== last.weapon || input.fire !== last.fire
      || input.aim !== last.aim || input.run !== last.run || input.crouch !== last.crouch) this.send(this.host, 'input', { input });
    this.send(this.host, 'input', { input }, true);
    this.lastInput = input;
  }

  private publishState(game: Game, previousTick: number): void {
    const state = game.snapshot();
    this.lastSnapshot = performance.now();
    this.callbacks.snapshot(state);
    if (state.phase !== this.state) {
      this.state = state.phase;
      void this.lobby.setState(state.phase === 'warmup' ? 'waiting' : 'running').catch(() => {});
    }
    for (const event of state.events) {
      if (event.id <= this.lastEvent) continue;
      this.deliverEvent(event);
      for (const peer of this.peers.values()) if (peer.admitted) this.send(peer.link, 'event', { event });
    }
    if (Math.floor(state.tick / 2) > Math.floor(previousTick / 2)) for (const peer of this.peers.values()) {
      if (peer.admitted) this.send(peer.link, 'snapshot', { state: { ...state, events: [] } }, true);
    }
  }

  private heartbeat(): void {
    const now = performance.now();
    if (this.game) {
      const tick = this.game.tick;
      for (const peer of this.peers.values()) {
        if (peer.admitted ? now - peer.seen > PEER_TIMEOUT : now > peer.deadline) this.drop(peer.link.peerId);
        else if (peer.admitted) this.send(peer.link, 'heartbeat', { tick });
      }
    }
    if (this.host && this.ready) {
      this.waitingPing = now;
      this.send(this.host, 'ping', { nonce: ++this.latestPing });
    }
    if (now - this.measuredAt >= 1000) {
      const seconds = (now - this.measuredAt) / 1000;
      this.bytesPerSecond = Math.round(this.bytes / seconds);
      this.localTickRate = this.tickSamples / seconds;
      this.tickCost = this.tickSamples ? this.tickTime / this.tickSamples : 0;
      this.bytes = this.tickSamples = this.tickTime = 0;
      this.measuredAt = now;
      const link = this.host ?? [...this.peers.values()].find(peer => peer.admitted)?.link;
      if (link) void link.connectionType().then(route => { this.route = route; });
      else this.route = 'não determinado';
    }
  }

  async leave(): Promise<void> {
    if (this.closed || this.leaving) return;
    this.leaving = true;
    if (this.game) for (const peer of this.peers.values()) {
      if (peer.admitted) this.send(peer.link, 'end', { reason: 'O anfitrião encerrou a partida.' });
    }
    if (this.host) this.send(this.host, 'leave');
    await Promise.race([this.lobby.leave().catch(() => {}), new Promise(resolve => window.setTimeout(resolve, 240))]);
    // Keep the reliable channel alive briefly while the close message drains.
    await new Promise(resolve => window.setTimeout(resolve, 100));
    this.dispose();
  }

  private end(reason: string): void {
    if (this.closed) return;
    if (this.attach) {
      const { reject, timer } = this.attach;
      this.attach = undefined;
      window.clearTimeout(timer);
      reject(new Error(reason));
      this.dispose();
      return;
    }
    this.dispose();
    this.callbacks.ended(reason);
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    window.clearInterval(this.pulse);
    window.clearInterval(this.tickTimer);
    this.tickWorker?.terminate();
    this.catchUp?.port1.close();
    this.catchUp?.port2.close();
    for (const peer of this.peers.values()) peer.link.close();
    this.peers.clear();
    this.host?.close();
    this.lobby.close();
  }
}
