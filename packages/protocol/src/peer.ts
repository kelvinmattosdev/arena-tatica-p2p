import { LobbyClient } from './lobby.js';
import { MAX_GAME_BYTES, type Signal } from './wire.js';

export class PeerLink extends EventTarget {
  readonly connection: RTCPeerConnection;
  private reliable?: RTCDataChannel;
  private frequent?: RTCDataChannel;
  private candidates: RTCIceCandidateInit[] = [];
  private signalChain = Promise.resolve();
  private connectTimeout = 0;
  private disconnectTimeout = 0;
  private started = false;
  private closed = false;
  private opened = false;
  private readonly encoder = new TextEncoder();

  constructor(
    private readonly lobby: LobbyClient,
    readonly peerId: string,
    readonly token: string,
    private readonly initiator: boolean,
  ) {
    super();
    this.connection = new RTCPeerConnection({ iceServers: lobby.iceServers });
    this.connection.onicecandidate = ({ candidate }) => {
      if (candidate) void this.relay({ candidate: candidate.toJSON() });
    };
    this.connection.ondatachannel = ({ channel }) => this.register(channel);
    this.connection.onconnectionstatechange = () => this.handleConnectionState();
  }

  async start(): Promise<void> {
    if (this.closed || this.started) return;
    this.started = true;
    this.connectTimeout = window.setTimeout(() => this.close('A negociação WebRTC excedeu o tempo limite.'), 9000);
    this.lobby.addEventListener('signal', this.receiveSignal);
    for (const msg of this.lobby.takeSignals(this.token)) this.enqueueSignal(msg.signal);
    if (!this.initiator) return;
    try {
      this.register(this.connection.createDataChannel('control'));
      this.register(this.connection.createDataChannel('state', { ordered: false, maxRetransmits: 0 }));
      await this.connection.setLocalDescription(await this.connection.createOffer());
      if (this.connection.localDescription) await this.relay({ description: this.connection.localDescription.toJSON() });
    } catch (error) {
      this.close('Falha ao criar a conexão WebRTC.');
      throw error;
    }
  }

  send(value: unknown, frequent = false): boolean {
    const channel = frequent ? this.frequent : this.reliable;
    if (!channel || channel.readyState !== 'open' || channel.bufferedAmount > (frequent ? 32_768 : 131_072)) return false;
    try {
      const raw = JSON.stringify(value);
      if (!raw || raw.length > MAX_GAME_BYTES || this.encoder.encode(raw).length > MAX_GAME_BYTES) return false;
      channel.send(raw);
      return true;
    } catch { return false; }
  }

  async connectionType(): Promise<'direta' | 'relay' | 'não determinado'> {
    if (!this.opened || this.closed) return 'não determinado';
    try {
      const report = await this.connection.getStats();
      let pairId: string | undefined;
      report.forEach((stat) => {
        if (stat.type === 'transport' && typeof stat.selectedCandidatePairId === 'string') pairId = stat.selectedCandidatePairId;
        if (!pairId && stat.type === 'candidate-pair' && stat.nominated && stat.state === 'succeeded') pairId = stat.id;
      });
      const pair = pairId ? report.get(pairId) : undefined;
      if (!pair) return 'não determinado';
      const local = report.get(pair.localCandidateId)?.candidateType;
      const remote = report.get(pair.remoteCandidateId)?.candidateType;
      if (local === 'relay' || remote === 'relay') return 'relay';
      return local && remote ? 'direta' : 'não determinado';
    } catch { return 'não determinado'; }
  }

  close(reason = 'Conexão WebRTC encerrada.'): void {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.connectTimeout);
    window.clearTimeout(this.disconnectTimeout);
    this.lobby.removeEventListener('signal', this.receiveSignal);
    this.candidates = [];
    this.reliable?.close();
    this.frequent?.close();
    this.connection.close();
    this.dispatchEvent(new CustomEvent<string>('close', { detail: reason }));
  }

  private register(channel: RTCDataChannel): void {
    if (channel.label === 'control' && !this.reliable) this.reliable = channel;
    else if (channel.label === 'state' && !this.frequent) this.frequent = channel;
    else {
      channel.close();
      return;
    }
    const open = () => {
      if (!this.opened && this.reliable?.readyState === 'open' && this.frequent?.readyState === 'open') {
        this.opened = true;
        window.clearTimeout(this.connectTimeout);
        this.dispatchEvent(new Event('open'));
      }
    };
    channel.onopen = open;
    channel.onclose = () => this.close();
    channel.onerror = () => this.close('Erro no canal de dados WebRTC.');
    channel.onmessage = ({ data }) => {
      if (typeof data !== 'string' || data.length > MAX_GAME_BYTES || this.encoder.encode(data).length > MAX_GAME_BYTES) return;
      let value: unknown;
      try { value = JSON.parse(data); } catch { return; }
      this.dispatchEvent(new CustomEvent<unknown>('message', { detail: value }));
    };
    open();
  }

  private handleConnectionState(): void {
    window.clearTimeout(this.disconnectTimeout);
    switch (this.connection.connectionState) {
      case 'closed':
      case 'failed':
        this.close('A conexão WebRTC foi perdida.');
        break;
      case 'disconnected':
        this.disconnectTimeout = window.setTimeout(() => this.close('A conexão WebRTC foi perdida.'), 3000);
        break;
    }
  }

  private readonly receiveSignal = (event: Event) => {
    const msg = (event as CustomEvent<Signal>).detail;
    if (msg.token !== this.token || msg.peerId !== this.peerId) return;
    event.preventDefault();
    this.enqueueSignal(msg.signal);
  };

  private enqueueSignal(signal: Signal['signal']): void {
    this.signalChain = this.signalChain.then(async () => {
      if (this.closed) return;
      if ('candidate' in signal) {
        if (this.connection.remoteDescription) await this.connection.addIceCandidate(signal.candidate);
        else if (this.candidates.length < 64) this.candidates.push(signal.candidate);
        return;
      }
      if (this.connection.remoteDescription || signal.description.type !== (this.initiator ? 'answer' : 'offer')) return;
      await this.connection.setRemoteDescription(signal.description);
      for (const candidate of this.candidates.splice(0)) await this.connection.addIceCandidate(candidate);
      if (this.initiator) return;
      await this.connection.setLocalDescription(await this.connection.createAnswer());
      if (this.connection.localDescription) await this.relay({ description: this.connection.localDescription.toJSON() });
    }).catch(() => this.close('Não foi possível negociar a conexão WebRTC.'));
  }

  private async relay(signal: Signal['signal']): Promise<void> {
    try {
      if (!this.closed) await this.lobby.signal(this.peerId, this.token, signal);
    } catch {
      if (!this.opened) this.close('O sinalizador interrompeu a negociação.');
    }
  }
}
