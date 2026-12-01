import { VERSION, record, type Admission, type Departure, type Profile, type Reservation, type Room, type Signal } from './wire.js';

type Pending = { resolve: (payload: unknown) => void; reject: (error: Error) => void; timeout: number };

export class LobbyClient extends EventTarget {
  playerId = '';
  iceServers: RTCIceServer[] = [];
  private socket?: WebSocket;
  private nextRequest = 0;
  private heartbeat = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly backlog = new Map<string, Signal[]>();

  constructor(readonly url: string) { super(); }

  async open(): Promise<void> {
    if (this.socket) throw new Error('O sinalizador já possui uma conexão.');
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.addEventListener('message', (event) => this.receive(event.data));
    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      window.clearInterval(this.heartbeat);
      for (const { reject, timeout } of this.pending.values()) {
        window.clearTimeout(timeout);
        reject(new Error('A conexão com o sinalizador foi encerrada.'));
      }
      this.pending.clear();
      this.backlog.clear();
      this.dispatchEvent(new Event('close'));
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const fail = () => {
          window.clearTimeout(timeout);
          reject(new Error('Não foi possível conectar ao sinalizador.'));
        };
        const timeout = window.setTimeout(fail, 5000);
        socket.addEventListener('error', fail, { once: true });
        socket.addEventListener('close', fail, { once: true });
        socket.addEventListener('open', () => {
          window.clearTimeout(timeout);
          resolve();
        }, { once: true });
      });
      const session = await this.request<{ playerId: string; iceServers: RTCIceServer[] }>('hello');
      this.playerId = session.playerId;
      this.iceServers = session.iceServers;
      this.heartbeat = window.setInterval(() => { void this.request('presence').catch(() => {}); }, 1500);
    } catch (error) {
      this.close();
      throw error;
    }
  }

  list(): Promise<Room[]> { return this.request('list'); }
  create(name: string, capacity: number, profile: Profile): Promise<Room> { return this.request('create', { name, capacity, profile }); }
  join(roomId: string, profile: Profile): Promise<Admission> { return this.request('join', { roomId, profile }); }
  confirm(peerId: string, token: string): Promise<void> { return this.request('confirm', { peerId, token }); }
  remove(peerId: string, token: string): Promise<void> { return this.request('remove', { peerId, token }); }
  setState(state: 'waiting' | 'running'): Promise<void> { return this.request('state', { state }); }
  leave(): Promise<void> { return this.request('leave'); }
  signal(peerId: string, token: string, signal: Signal['signal']): Promise<void> { return this.request('signal', { peerId, token, signal }); }
  close(): void { this.socket?.close(); }

  takeSignals(token: string): Signal[] {
    const buffered = this.backlog.get(token) ?? [];
    this.backlog.delete(token);
    return buffered;
  }

  private request<T>(type: string, fields = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const socket = this.socket;
      if (!socket || socket.readyState !== WebSocket.OPEN) return reject(new Error('Sinalizador indisponível.'));
      const requestId = ++this.nextRequest;
      const timeout = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('O sinalizador demorou a responder.'));
      }, 5000);
      this.pending.set(requestId, { resolve: (value) => resolve(value as T), reject, timeout });
      try {
        socket.send(JSON.stringify({ version: VERSION, type, requestId, ...fields }));
      } catch (error) {
        window.clearTimeout(timeout);
        this.pending.delete(requestId);
        reject(error);
      }
    });
  }

  private receive(raw: unknown): void {
    if (typeof raw !== 'string') return;
    let message: unknown;
    try { message = JSON.parse(raw); } catch { return; }
    if (!record(message) || message.version !== VERSION) return;
    if (typeof message.requestId === 'number') {
      const pending = this.pending.get(message.requestId);
      if (!pending) return;
      this.pending.delete(message.requestId);
      window.clearTimeout(pending.timeout);
      if (typeof message.error === 'string') pending.reject(new Error(message.error));
      else pending.resolve(message.data);
      return;
    }
    switch (message.type) {
      case 'reservation':
        this.dispatchEvent(new CustomEvent<Reservation>('reservation', { detail: message.data as Reservation }));
        break;
      case 'departure': {
        const departure = message.data as Departure;
        this.backlog.delete(departure.token);
        this.dispatchEvent(new CustomEvent<Departure>('departure', { detail: departure }));
        break;
      }
      case 'signal': {
        const signal = message.data as Signal;
        const event = new CustomEvent<Signal>('signal', { detail: signal, cancelable: true });
        if (this.dispatchEvent(event) && this.backlog.size < 8) {
          const queued = this.backlog.get(signal.token) ?? [];
          if (queued.length < 64) queued.push(signal);
          this.backlog.set(signal.token, queued);
        }
        break;
      }
    }
  }
}

