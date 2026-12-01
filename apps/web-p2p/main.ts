import { ArenaView, Preview, type Quality, type VisualPlayer } from '../../packages/game-client/index';
import { arena, effectivePitch, WEAPONS, freshInput, type GameEvent, type Input, type Player, type Snapshot, type Weapon } from '../../packages/game-core/index';
import { cleanText, LobbyClient, type Room } from '../../packages/protocol/src/index';
import { TouchAimAssist } from './aim-assist';
import { Controls } from './controls';
import { GuestMovement } from './guest-movement';
import { HitFeedback } from './hit-feedback';
import { drawHudIcon, type HudIcon } from './hud-icons';
import { bindMobileDisplay } from './mobile-display';
import { Session } from './session';

const byId = <T extends HTMLElement = HTMLElement>(name: string) => document.getElementById(name) as T;
const put = (name: string, text: string) => { const node = byId(name); if (node.textContent !== text) node.textContent = text; };
const menu = byId('menu');
const gameScreen = byId('game');
const world = byId('world');
const lobbyDialog = byId<HTMLDialogElement>('lobby-dialog');
const pauseDialog = byId<HTMLDialogElement>('pause');
const endDialog = byId<HTMLDialogElement>('ended');
const nickname = byId<HTMLInputElement>('nickname');
const roomName = byId<HTMLInputElement>('room-name');
const capacity = byId<HTMLSelectElement>('capacity');
const createForm = byId<HTMLFormElement>('create-form');
const roomSection = byId('room-section');
const roomSearch = byId<HTMLInputElement>('room-search');
const qualityField = byId<HTMLSelectElement>('quality');
const sensitivityField = byId<HTMLInputElement>('sensitivity');
const volumeField = byId<HTMLInputElement>('volume');
const scoreboard = byId('scoreboard');
const notice = byId('notice');
const crosshair = byId('crosshair');
const killAnnouncement = byId('kill-announcement');
const killTitles = ['Kill', 'Double Kill', 'Triple Kill', 'Quadra Kill', 'Quinta Kill',
  'Massacre', 'Monstro', 'Demônio', 'Imparável', 'Lenda'];
const activeWeaponButton = gameScreen.querySelector<HTMLButtonElement>('.weapon-active')!;
const weaponIcon = byId('weapon-icon');
const ammoBar = byId<HTMLProgressElement>('ammo-bar');
const dashStatus = byId('dash');
const weaponSlots = Array.from(gameScreen.querySelectorAll<HTMLButtonElement>('[data-weapon-slot]'), button => ({
  button,
  weapon: button.dataset.weaponSlot as Weapon,
  rounds: button.querySelector<HTMLElement>('.weapon-slot-ammo')!,
}));
const prefersLow = matchMedia('(pointer: coarse)').matches;
const portrait = matchMedia('(pointer: coarse) and (orientation: portrait)');
const colors = [
  ['Verde oliva', '#647650'], ['Areia', '#bb9764'], ['Cinza', '#77878a'], ['Azul noturno', '#50658b'],
];
const weapons = { knife: 'Faca', pistol: 'Desert Eagle', rifle: 'AK47' };
const phaseText = { warmup: 'Aquecimento', countdown: 'Preparar', playing: 'Em partida', results: 'Resultado' };
const prefs = {
  get(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, val: string) { try { localStorage.setItem(key, val); } catch { /* Storage is optional. */ } },
};
const storedColor = prefs.get('uniform');
let color = colors.find(item => item[1] === storedColor)?.[1] ?? colors[0][1];
let quality: Quality = prefs.get('quality') === 'low' ? 'low' : prefs.get('quality') === 'high' ? 'high' : prefersLow ? 'low' : 'high';
let sensitivity = 100;
let volume = Number(prefs.get('volume') ?? .35);
let lastAudible = volume || .35;
nickname.value = prefs.get('nickname') ?? '';
qualityField.value = quality;
volumeField.value = String(volume);

let preview: Preview | undefined;
let view: ArenaView | undefined;
let controls: Controls | undefined;
let session: Session | undefined;
let lobby: LobbyClient | undefined;
let state: Snapshot | undefined;
let rooms: Room[] = [];
let busy = false;
let frameId = 0;
let prevFrame = 0;
let nextHud = 0;
let stateAt = 0;
let hitUntil = 0;
let manualScore = false;
let heldScore = false;
let dismissedResults = false;
let previousPhase: Snapshot['phase'] | undefined;
let previousSelf: Player | undefined;
let leaderId: string | undefined;
let killTimer = 0;
let cameraPosition: Pick<Player, 'x' | 'y' | 'z'> | undefined;
let lastLocalShot: { weapon: Weapon; time: number; weaponHeat: number; recoilPitch: number } | undefined;
const history: { state: Snapshot; at: number }[] = [];
const guestMovement = new GuestMovement(arena);
const aimAssist = new TouchAimAssist(arena);
const hitFeedback = new HitFeedback(byId('damage-indicators'), crosshair);
const frameSamples: number[] = [];
const roomInvite = new URL(location.href).searchParams.get('sala');
const lobbyUrl = import.meta.env.VITE_LOBBY_URL || (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';

function setFullscreenStatus(message: string): void {
  put('fullscreen-menu-status', message);
  put('fullscreen-game-status', message);
  put('fullscreen-pause-status', message);
}

function updateFullscreenButtons(active: boolean): void {
  const label = active ? 'Sair da tela cheia' : 'Tela cheia';
  put('fullscreen-menu', label);
  const gameButton = byId('fullscreen-game');
  gameButton.setAttribute('aria-label', label);
  gameButton.title = label;
  if (!gameScreen.hidden && document.activeElement === gameButton) world.focus();
}

bindMobileDisplay({
  fullscreenButtons: [byId('fullscreen-menu'), byId('fullscreen-game')],
  installButtons: [byId('install-app'), byId('install-app-pause')],
  onFullscreenChange: updateFullscreenButtons,
  onStatus: setFullscreenStatus,
});

function showPreview(): void {
  try { preview = new Preview(byId('preview'), color); }
  catch { put('menu-error', 'A prévia 3D está indisponível. Verifique se o navegador oferece WebGL 2.'); }
}

function renderColors(): void {
  const palette = byId('palette');
  for (const [label, value] of colors) {
    const button = document.createElement('button');
    button.className = 'swatch';
    button.type = 'button';
    button.style.setProperty('--swatch', value);
    button.setAttribute('aria-label', label);
    button.title = label;
    button.setAttribute('aria-pressed', String(value === color));
    button.addEventListener('click', () => {
      color = value;
      prefs.set('uniform', color);
      for (const swatch of palette.querySelectorAll('button')) swatch.setAttribute('aria-pressed', String(swatch === button));
      preview?.setColor(color);
    });
    palette.append(button);
  }
}

function profile() {
  const name = cleanText(nickname.value, 3, 20);
  if (!name) {
    put('menu-error', 'Digite um apelido de 3 a 20 caracteres.');
    nickname.focus();
    return;
  }
  prefs.set('nickname', name);
  put('menu-error', '');
  return { name, color };
}

function lobbyBusy(active: boolean): void {
  busy = active;
  for (const node of lobbyDialog.querySelectorAll('button')) node.disabled = active || node.dataset.full === 'true';
}

async function getLobby(): Promise<LobbyClient> {
  if (lobby) return lobby;
  const connection = new LobbyClient(lobbyUrl);
  await connection.open();
  if (!lobbyDialog.open) {
    connection.close();
    throw new Error('A janela de salas foi fechada.');
  }
  lobby = connection;
  connection.addEventListener('close', () => {
    if (lobby === connection && !session) lobby = undefined;
  });
  return connection;
}

function renderRooms(): void {
  const search = roomSearch.value.trim().toLocaleLowerCase('pt-BR');
  const results = rooms.filter(room => (room.name + ' ' + room.hostName).toLocaleLowerCase('pt-BR').includes(search));
  const root = byId('rooms');
  root.replaceChildren();
  if (!results.length) {
    root.textContent = rooms.length ? 'Nenhuma sala corresponde à busca.' : 'Nenhuma sala disponível no momento.';
    return;
  }
  for (const room of results) {
    const card = document.createElement('article');
    card.className = 'room';
    const text = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = room.name;
    const details = document.createElement('small');
    const status = room.state === 'full' ? 'Cheia' : room.state === 'running' ? 'Em partida' : 'Aguardando';
    details.textContent = room.hostName + ' · ' + room.players + '/' + room.capacity + ' · ' + status + (room.id === roomInvite ? ' · Convite' : '');
    text.append(name, details);
    const button = document.createElement('button');
    button.textContent = room.state === 'full' ? 'Cheia' : 'Entrar';
    button.dataset.full = String(room.state === 'full');
    button.disabled = busy || room.state === 'full';
    button.addEventListener('click', () => void connectGuest(room));
    card.append(text, button);
    root.append(card);
  }
}

async function listRooms(): Promise<void> {
  if (busy) return;
  lobbyBusy(true);
  put('lobby-status', 'Buscando salas…');
  try {
    rooms = await (await getLobby()).list();
    if (roomInvite) rooms.sort((a, b) => Number(b.id === roomInvite) - Number(a.id === roomInvite));
    renderRooms();
    put('lobby-status', roomInvite && !rooms.some(room => room.id === roomInvite) ? 'A sala do convite está indisponível.' : '');
  } catch (error) { put('lobby-status', messageOf(error)); }
  finally { lobbyBusy(false); }
}

function openLobby(mode: 'create' | 'join'): void {
  const person = profile();
  if (!person) return;
  createForm.hidden = mode !== 'create';
  roomSection.hidden = mode !== 'join';
  lobbyDialog.showModal();
  put('dialog-title', mode === 'create' ? 'Criar partida' : 'Salas P2P');
  put('lobby-status', '');
  if (mode === 'join') void listRooms();
  else {
    if (!roomName.value) roomName.value = ('Sala de ' + person.name).slice(0, 32);
    roomName.focus();
  }
}

function callbacks() {
  return { sample, snapshot: acceptSnapshot, event: displayEvent, ended: displayEnd };
}

async function createHost(): Promise<void> {
  const person = profile();
  const name = cleanText(roomName.value, 3, 32);
  if (!person || busy) return;
  if (!name) { put('lobby-status', 'Digite um nome de sala de 3 a 32 caracteres.'); return; }
  lobbyBusy(true);
  put('lobby-status', 'Carregando mapa e criando sala…');
  let next: Session | undefined;
  try {
    view = new ArenaView(world, quality);
    const connection = await getLobby();
    next = new Session(connection, 'host', callbacks());
    next.game?.addPlayer(connection.playerId, person.name, person.color);
    const room = await connection.create(name, Number(capacity.value), person);
    session = next;
    next.hostRoom(room);
    begin();
  } catch (error) {
    next?.dispose();
    view?.dispose();
    view = undefined;
    put('lobby-status', messageOf(error));
  } finally { lobbyBusy(false); }
}

async function connectGuest(room: Room): Promise<void> {
  const person = profile();
  if (!person || busy) return;
  lobbyBusy(true);
  put('lobby-status', 'Conectando ao anfitrião…');
  let next: Session | undefined;
  try {
    const connection = await getLobby();
    const admission = await connection.join(room.id, person);
    put('lobby-status', 'Negociando conexão WebRTC…');
    next = new Session(connection, 'guest', callbacks());
    session = next;
    await next.joinRoom(admission.room, admission.token);
    put('lobby-status', 'Carregando mapa…');
    view = new ArenaView(world, quality);
    begin();
  } catch (error) {
    next?.dispose();
    if (next) lobby = undefined;
    session = undefined;
    put('lobby-status', messageOf(error));
  } finally { lobbyBusy(false); }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Não foi possível concluir a operação.';
}

function begin(): void {
  lobbyDialog.close();
  preview?.dispose();
  preview = undefined;
  menu.hidden = true;
  gameScreen.hidden = false;
  view?.resize();
  view?.setVolume(volume);
  view?.unlockAudio();
  controls = new Controls(world, byId('stick'), byId('touch-actions'), playable, dismissScoreOrPause, setHeldScore, () => view?.unlockAudio());
  controls.setSensitivity(sensitivity / 100);
  world.focus();
  const initial = previousSelf ?? session?.game?.snapshot().players.find(player => player.id === session?.id);
  if (initial) {
    controls.state.yaw = initial.yaw;
    controls.state.pitch = initial.pitch;
  }
  put('role', session?.role === 'host' ? 'Host' : 'Convidado');
  put('hosting-hint', session?.role === 'host' ? 'Mantenha a aba do host ativa. O navegador pode suspender abas em segundo plano.' : '');
  put('pause-status', '');
  setVolume(volume);
  frameId = requestAnimationFrame(render);
}

function playable(): boolean {
  return !gameScreen.hidden && !pauseDialog.open && !session?.lost && !portrait.matches;
}

function sample(seq: number): Input {
  if (!controls) return { ...freshInput(), seq };
  const input = controls.sample(seq);
  if (session?.role === 'guest' && !session.lost) guestMovement.sample(input);
  return input;
}

function acceptSnapshot(next: Snapshot): void {
  const self = next.players.find(player => player.id === session?.id);
  if (!self) return;
  const respawned = previousSelf !== undefined && (previousSelf.respawnAt !== 0 && self.respawnAt === 0
    || self.protectedUntil > next.time && self.protectedUntil !== previousSelf.protectedUntil);
  const discontinuity = previousSelf !== undefined && Math.hypot(previousSelf.x - self.x,
    previousSelf.y - self.y, previousSelf.z - self.z) > 3;
  if (respawned || discontinuity) cameraPosition = undefined;
  if ((!previousSelf || respawned) && controls) {
    controls.state.yaw = self.yaw;
    controls.state.pitch = self.pitch;
    aimAssist.reset();
  }
  if (lastLocalShot && (respawned || lastLocalShot.time <= next.time)) lastLocalShot = undefined;
  if (session?.role === 'guest') {
    guestMovement.accept(self, next, { reset: !previousSelf || respawned || discontinuity, rtt: session.rtt });
  }
  if (previousSelf) {
    if (previousSelf.reloadUntil === 0 && self.reloadUntil > 0) view?.feedback('reload');
    if (previousSelf.weapon !== self.weapon) view?.feedback('switch');
  }
  previousSelf = self;
  state = next;
  leaderId = next.players.reduce<Player | undefined>((leader, player) =>
    player.kills > 0 && (!leader || compareRanking(player, leader) < 0) ? player : leader, undefined)?.id;
  stateAt = performance.now();
  history.push({ state: next, at: stateAt });
  if (history.length > 12) history.shift();
  if (next.phase !== previousPhase) {
    previousPhase = next.phase;
    dismissedResults = false;
    if (next.phase === 'countdown' || next.phase === 'warmup') clearKillAnnouncement();
    refreshScore();
  }
}

function displayEvent(event: GameEvent): void {
  if (event.type === 'shot' && event.playerId === session?.id) {
    view?.feedback('fire');
    const { weapon, time, weaponHeat, recoilPitch } = event;
    if (weapon && time !== undefined && weaponHeat !== undefined && recoilPitch !== undefined
      && time > (state?.time ?? -1)) {
      lastLocalShot = { weapon, time, weaponHeat, recoilPitch };
    }
  }
  if (event.type === 'hit' && event.playerId === session?.id) {
    view?.feedback('hit');
    const now = performance.now();
    hitUntil = now + 180;
    hitFeedback.show(event, state?.players.find(player => player.id === event.targetId), now);
  }
  if (event.type === 'kill') {
    if (event.targetId === session?.id) view?.feedback('death');
    if (event.playerId === session?.id) showKillAnnouncement(event);
  }
}

function clearKillAnnouncement(): void {
  window.clearTimeout(killTimer);
  killAnnouncement.replaceChildren();
}

function showKillAnnouncement(event: GameEvent): void {
  const streak = Math.max(1, Number.isSafeInteger(event.streak) ? event.streak! : 1);
  const target = event.targetName ?? state?.players.find(player => player.id === event.targetId)?.name ?? 'um adversário';
  const headshot = event.region === 'head';
  const callout = document.createElement('div');
  callout.className = headshot ? 'kill-callout headshot' : 'kill-callout';
  callout.dataset.streak = String(Math.min(streak, killTitles.length));
  const title = document.createElement('strong');
  title.textContent = killTitles[streak - 1] ?? 'Lenda ×' + streak;
  const message = document.createElement('span');
  message.textContent = 'Você eliminou ' + target + (headshot ? ' · Headshot' : '');
  callout.append(title, message);
  clearKillAnnouncement();
  killAnnouncement.append(callout);
  killTimer = window.setTimeout(clearKillAnnouncement, 3400);
}

function visual(p: Player, time: number): Player & VisualPlayer {
  return { ...p, dead: p.respawnAt > 0, protected: p.protectedUntil > time, moving: p.running || p.dashUntil > time };
}

function remotePlayers(now: number, latest: Snapshot): (Player & VisualPlayer)[] {
  const target = latest.time - .1 + Math.min(.08, (now - stateAt) / 1000);
  let before = history[0]?.state ?? latest;
  let after = latest;
  for (const frame of history) {
    if (frame.state.time <= target) before = frame.state;
    else { after = frame.state; break; }
  }
  const mix = after.time > before.time ? Math.max(0, Math.min(1, (target - before.time) / (after.time - before.time))) : 1;
  return latest.players.filter(p => p.id !== session?.id).map(p => {
    const a = before.players.find(old => old.id === p.id);
    const b = after.players.find(old => old.id === p.id);
    if (!a || !b || a.respawnAt !== b.respawnAt || Math.hypot(a.x - b.x, a.z - b.z) > 3) return visual(p, latest.time);
    const yaw = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    return { ...visual(b, latest.time), hp: p.hp, protectedUntil: p.protectedUntil,
      x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix,
      z: a.z + (b.z - a.z) * mix, yaw: a.yaw + yaw * mix, moving: Math.hypot(a.x - b.x, a.z - b.z) > .025 };
  });
}

function render(now: number): void {
  if (gameScreen.hidden) return;
  const dt = prevFrame ? (now - prevFrame) / 1000 : 0;
  if (prevFrame) {
    frameSamples.push(dt * 1000);
    if (frameSamples.length > 7200) frameSamples.shift();
  }
  prevFrame = now;
  const frameDt = Math.min(dt, .05);
  const predicted = session?.role === 'guest' ? guestMovement.frame(frameDt) : previousSelf;
  if (state && predicted && view && controls) {
    const others = remotePlayers(now, state);
    const aiming = controls.aiming && predicted.aiming && predicted.weapon === controls.state.weapon;
    const weapon = controls.state.weapon;
    const handling = predicted.hp > 0
      ? lastLocalShot?.weapon === weapon ? lastLocalShot : previousSelf?.weapon === weapon ? previousSelf : undefined
      : undefined;
    const heat = handling?.weaponHeat ?? 0;
    const recoilPitch = handling?.recoilPitch ?? 0;
    if (prefersLow && state.phase === 'playing' && controls.canAssistAim(now)) {
      const correction = aimAssist.adjust(controls.state, predicted, others, state.time, frameDt, {
        hipFire: !aiming,
        verticalOverride: controls.manualAimHeight || recoilPitch > .025,
      });
      if (correction) Object.assign(controls.state, correction);
    } else {
      aimAssist.reset();
    }
    // Simulation moves at 30 Hz. Follow its position between ticks at the display rate.
    cameraPosition ??= { x: predicted.x, y: predicted.y, z: predicted.z };
    const follow = -Math.expm1(-28 * frameDt);
    cameraPosition.x += (predicted.x - cameraPosition.x) * follow;
    cameraPosition.y += (predicted.y - cameraPosition.y) * follow;
    cameraPosition.z += (predicted.z - cameraPosition.z) * follow;
    view.render({ self: { ...visual(predicted, state.time), ...cameraPosition }, others, yaw: controls.state.yaw,
      pitch: effectivePitch(controls.state.pitch, recoilPitch), aiming, heat, recoilPitch, leaderId, dt: frameDt });
    hitFeedback.render(now, view, others);
    if (now >= nextHud) {
      nextHud = now + 140;
      hud(now, state);
    }
    const reticleHeat = heat.toFixed(3);
    if (crosshair.style.getPropertyValue('--crosshair-heat') !== reticleHeat) {
      crosshair.style.setProperty('--crosshair-heat', reticleHeat);
    }
    crosshair.classList.toggle('hit', now < hitUntil);
    crosshair.classList.toggle('scope', aiming && predicted.weapon === 'rifle');
  }
  frameId = requestAnimationFrame(render);
}

function hud(now: number, latest: Snapshot): void {
  const player = latest.players.find(p => p.id === session?.id);
  if (!player || !session) return;
  const hp = Math.max(0, Math.ceil(player.hp));
  put('health', hp + ' / 200');
  put('helmet', Math.round(player.helmet) + '%');
  put('vest', Math.round(player.vest / 1.5) + '%');
  byId<HTMLProgressElement>('hp-bar').value = hp;
  byId<HTMLProgressElement>('helmet-bar').value = player.helmet;
  byId<HTMLProgressElement>('vest-bar').value = player.vest;
  put('phase', phaseText[latest.phase]);
  const left = Math.max(0, Math.ceil(latest.phaseEnds - latest.time));
  put('clock', latest.phase === 'warmup' ? latest.players.length + ' / ' + session.room?.capacity : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'));
  updateArsenal(player);
  const leading = leaderId === player.id;
  put('scores', (leading ? '♛ Líder · ' : '') + player.kills + ' eliminações · ' + player.deaths + ' mortes');
  byId('scores').classList.toggle('crown-status', leading);
  dashStatus.hidden = player.dashUntil <= latest.time;
  put('net-state', session.lost ? 'Conexão perdida' : session.role === 'host' ? 'Simulação local' : 'WebRTC ativo');
  const winners = latest.players.filter(p => latest.winners.includes(p.id)).map(p => p.name);
  const status = portrait.matches ? 'Gire o dispositivo para jogar em paisagem.'
    : session.lost ? 'Conexão perdida. Aguardando o anfitrião…'
    : player.respawnAt > 0 ? 'Retorno em ' + Math.max(0, Math.ceil(player.respawnAt - latest.time)) + ' s'
    : latest.phase === 'results' ? winners.length > 1 ? 'Empate · ' + winners.join(', ') : winners.length ? 'Vencedor: ' + winners[0] : 'Fim da rodada'
    : player.protectedUntil > latest.time ? 'Proteção de respawn'
    : latest.phase === 'warmup' ? 'Aguardando jogadores' : '';
  notice.hidden = !status;
  notice.textContent = status;
  world.dataset.position = [player.x, player.y, player.z].map(value => value.toFixed(3)).join(',');
  world.dataset.tick = String(latest.tick);
  world.dataset.uniform = player.color;
  const diagnostics = byId<HTMLDetailsElement>('diagnostics');
  if (diagnostics.open) {
    const stats = view?.getStats();
    const frames = [...frameSamples].sort((a, b) => a - b);
    const metric = (q: number) => frames.length ? frames[Math.floor((frames.length - 1) * q)].toFixed(1) + ' ms' : 'não medido';
    const data = [
      ['Arquitetura', 'Peer-hosted'], ['Autoridade', session.role === 'host' ? 'Este navegador' : session.room?.hostName ?? 'Host'],
      ['Transporte', 'WebRTC DataChannel'], ['Rota', session.route], ['Lobby', session.lobbyOnline ? 'Disponível' : 'Indisponível'],
      ['Jogadores', String(latest.players.length)], ['Tick', String(latest.tick)],
      ['RTT', session.rtt === undefined ? 'não medido' : Math.round(session.rtt) + ' ms'],
      ['Idade do snapshot', Math.max(0, Math.round(now - session.lastSnapshot)) + ' ms'], ['Tráfego de aplicação', session.bytesPerSecond + ' B/s'],
      ['Simulação', session.role === 'guest' ? 'No host' : session.localTickRate.toFixed(1) + ' Hz · ' + session.tickCost.toFixed(3) + ' ms/tick'],
      ['Quadros p50/p95', metric(.5) + ' / ' + metric(.95)], ['Renderização', stats ? stats.calls + ' chamadas · ' + stats.triangles + ' triângulos' : 'não medido'],
    ];
    byId('metrics').replaceChildren(...data.flatMap(([title, value]) => {
      const dt = document.createElement('dt'); dt.textContent = title;
      const dd = document.createElement('dd'); dd.textContent = value;
      return [dt, dd];
    }));
  }
  if (!scoreboard.hidden) refreshScore();
}

function updateArsenal(player: Player): void {
  const selected = controls?.state.weapon ?? player.weapon;
  const hasMagazine = selected !== 'knife';
  const selectedIsConfirmed = selected === player.weapon;
  const reloading = selectedIsConfirmed && player.reloadUntil > 0;
  if (activeWeaponButton.dataset.weapon !== selected) {
    activeWeaponButton.dataset.weapon = selected;
    weaponIcon.replaceChildren(drawHudIcon(selected));
    const label = hasMagazine ? 'Recarregar ' + weapons[selected] : 'Faca equipada';
    activeWeaponButton.title = label;
    activeWeaponButton.setAttribute('aria-label', label);
    activeWeaponButton.disabled = !hasMagazine;
    activeWeaponButton.querySelector<HTMLElement>('.weapon-reload')!.hidden = !hasMagazine;
  }
  activeWeaponButton.dataset.reloading = String(reloading);
  put('weapon', weapons[selected] + (selectedIsConfirmed && player.aiming && controls?.aiming ? ' · Mira' : ''));
  put('ammo', reloading ? 'Recarregando…' : hasMagazine ? String(player.ammo[selected]) : '—');
  put('ammo-total', hasMagazine ? '∞' : '—');
  byId('ammo-total').setAttribute('aria-label', hasMagazine ? 'Reserva ilimitada' : 'Sem munição');
  ammoBar.max = WEAPONS[selected].magazine || 1;
  ammoBar.value = player.ammo[selected];
  for (const slot of weaponSlots) {
    slot.button.setAttribute('aria-pressed', String(slot.weapon === selected));
    const rounds = slot.weapon === 'knife' ? '—' : String(player.ammo[slot.weapon]);
    if (slot.rounds.textContent !== rounds) slot.rounds.textContent = rounds;
  }
}

function setHeldScore(visible: boolean): void {
  heldScore = visible;
  refreshScore();
}

function closeScore(): void {
  manualScore = heldScore = false;
  dismissedResults = state?.phase === 'results';
  refreshScore();
  world.focus();
}

function dismissScoreOrPause(): void {
  if (scoreboard.hidden) openPause();
  else closeScore();
}

function compareRanking(a: Player, b: Player): number {
  return b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

function refreshScore(): void {
  scoreboard.hidden = !manualScore && !heldScore && (state?.phase !== 'results' || dismissedResults);
  if (scoreboard.hidden || !state) return;
  const row = (name: string, kills: string, deaths: string) => {
    const line = document.createElement('div');
    line.className = 'scoreline';
    for (const content of [name, kills, deaths]) {
      const cell = document.createElement('span');
      cell.textContent = content;
      line.append(cell);
    }
    return line;
  };
  byId('ranking').replaceChildren(row('Jogador', 'Eliminações', 'Mortes'), ...[...state.players]
    .sort(compareRanking)
    .map(p => row(p.name, String(p.kills), String(p.deaths))));
}

function openPause(): void {
  if (gameScreen.hidden || pauseDialog.open) return;
  controls?.reset();
  manualScore = heldScore = false;
  refreshScore();
  pauseDialog.showModal();
  if (document.pointerLockElement) document.exitPointerLock?.();
}
function resume(): void {
  pauseDialog.close();
  view?.unlockAudio();
  world.focus();
}
function cleanGame(): void {
  session?.dispose();
  session = undefined;
  lobby = undefined;
  controls?.dispose();
  controls = undefined;
  byId('touch-actions').replaceChildren();
  byId<HTMLDetailsElement>('diagnostics').open = false;
  cancelAnimationFrame(frameId);
  view?.dispose();
  view = undefined;
  gameScreen.hidden = true;
  pauseDialog.close();
  if (document.pointerLockElement) document.exitPointerLock?.();
  state = previousSelf = previousPhase = undefined;
  leaderId = undefined;
  clearKillAnnouncement();
  cameraPosition = undefined;
  lastLocalShot = undefined;
  crosshair.style.removeProperty('--crosshair-heat');
  guestMovement.reset();
  aimAssist.reset();
  hitFeedback.clear();
  history.length = frameSamples.length = 0;
  hitUntil = prevFrame = nextHud = 0;
  notice.hidden = scoreboard.hidden = dashStatus.hidden = true;
  manualScore = heldScore = dismissedResults = false;
}
function returnToMenu(): void {
  endDialog.close();
  cleanGame();
  menu.hidden = false;
  showPreview();
}
function displayEnd(reason: string): void {
  cleanGame();
  put('ended-reason', reason);
  endDialog.showModal();
}

renderColors();
showPreview();
for (const icon of gameScreen.querySelectorAll<HTMLElement>('[data-hud-icon]')) {
  icon.replaceChildren(drawHudIcon(icon.dataset.hudIcon as HudIcon));
}
function bindArsenalButton(button: HTMLButtonElement, activate: () => void): void {
  // Secondary fingers do not reliably generate a click while the joystick is held.
  button.addEventListener('pointerdown', event => {
    if (!playable() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    activate();
  });
  button.addEventListener('click', event => {
    if (event.detail === 0 && playable()) activate();
  });
}
bindArsenalButton(activeWeaponButton, () => {
  controls?.reload();
});
for (const { button, weapon } of weaponSlots) {
  bindArsenalButton(button, () => {
    if (controls?.state.weapon === weapon) controls.reload();
    else controls?.selectWeapon(weapon);
    if (previousSelf) updateArsenal(previousSelf);
  });
}
byId('create-open').addEventListener('click', () => openLobby('create'));
byId('join-open').addEventListener('click', () => openLobby('join'));
byId('dialog-close').addEventListener('click', () => lobbyDialog.close());
lobbyDialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
lobbyDialog.addEventListener('close', () => {
  if (!session) { lobby?.close(); lobby = undefined; }
});
createForm.addEventListener('submit', event => { event.preventDefault(); void createHost(); });
byId('refresh').addEventListener('click', () => void listRooms());
roomSearch.addEventListener('input', renderRooms);
byId('pause-button').addEventListener('click', openPause);
byId('resume').addEventListener('click', resume);
pauseDialog.addEventListener('cancel', event => { event.preventDefault(); resume(); });
byId('show-score').addEventListener('click', () => {
  resume();
  manualScore = true;
  refreshScore();
  byId('close-score').focus();
});
byId('close-score').addEventListener('click', closeScore);
byId('leave').addEventListener('click', async () => {
  const button = byId<HTMLButtonElement>('leave');
  button.disabled = true;
  await session?.leave();
  if (!endDialog.open) returnToMenu();
  button.disabled = false;
});
byId('copy-invite').addEventListener('click', async () => {
  if (!session?.room) return;
  const url = new URL(location.href);
  url.searchParams.set('sala', session.room.id);
  try { await navigator.clipboard.writeText(url.href); put('pause-status', 'Convite copiado.'); }
  catch { put('pause-status', url.href); }
});
byId('return-menu').addEventListener('click', returnToMenu);
endDialog.addEventListener('cancel', event => { event.preventDefault(); returnToMenu(); });
qualityField.addEventListener('change', () => {
  quality = qualityField.value === 'high' ? 'high' : 'low';
  prefs.set('quality', quality);
  view?.setQuality(quality);
});
function setSensitivity(next: number): void {
  sensitivity = Number.isFinite(next) ? Math.max(25, Math.min(250, Math.round(next / 5) * 5)) : 100;
  sensitivityField.value = String(sensitivity);
  put('sensitivity-value', sensitivity + '%');
  prefs.set('sensitivity', sensitivityField.value);
  controls?.setSensitivity(sensitivity / 100);
}
setSensitivity(Number(prefs.get('sensitivity') ?? 100));
sensitivityField.addEventListener('input', () => setSensitivity(Number(sensitivityField.value)));
function setVolume(next: number): void {
  volume = Number.isFinite(next) ? Math.max(0, Math.min(1, next)) : .35;
  if (volume > 0) lastAudible = volume;
  volumeField.value = String(volume);
  put('volume-value', Math.round(volume * 100) + '%');
  put('mute', volume ? 'Silenciar' : 'Ativar som');
  byId('mute').setAttribute('aria-pressed', String(volume === 0));
  prefs.set('volume', String(volume));
  view?.setVolume(volume);
}
volumeField.addEventListener('input', () => setVolume(Number(volumeField.value)));
byId('mute').addEventListener('click', () => setVolume(volume ? 0 : lastAudible));
portrait.addEventListener('change', () => controls?.reset());

