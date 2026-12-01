import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { arena, traceAttack, BODY, type GameEvent, type Input, type Player, type Snapshot } from '../../packages/game-core/index';

type GameplayPacket = { type: string; state?: Snapshot; event?: GameEvent; input?: Input };
type Audit = {
  state?: Snapshot;
  events: GameEvent[];
  channels: Record<string, { ordered: boolean; maxRetransmits: number | null }>;
  dropped: number;
  maxPending: number;
  duplication: number;
};

const graphics = process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const args = [...graphics, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
test.use({ channel: 'chromium', launchOptions: { args }, trace: 'off' });
const viewport = { width: 640, height: 360 };
const failures = new RegExp('A partida foi encerrada porque a conexão com o anfitrião foi perdida');

async function instrument(page: Page, degraded = false) {
  await page.addInitScript(({ degraded }) => {
    localStorage.setItem('quality', 'low');
    const state = window as unknown as { audit: Audit };
    state.audit = { events: [], channels: {}, dropped: 0, maxPending: 0, duplication: 0 };
    const audit = state.audit;
    const seen = new WeakSet<RTCDataChannel>();
    function register(channel: RTCDataChannel) {
      if (seen.has(channel)) return;
      seen.add(channel);
      audit.channels[channel.label] = { ordered: channel.ordered, maxRetransmits: channel.maxRetransmits };
      channel.addEventListener('message', event => {
        if (typeof event.data !== 'string') return;
        const packet = JSON.parse(event.data) as GameplayPacket;
        if (packet.state && packet.type === 'snapshot' && packet.state.tick >= (audit.state?.tick ?? -1)) audit.state = packet.state;
        if (packet.event) {
          audit.events.push(packet.event);
          if (audit.events.length > 256) audit.events.shift();
        }
      });
    }
    const create = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (label, options) {
      const channel = create.call(this, label, options);
      register(channel);
      return channel;
    };
    const connections = new WeakSet<RTCPeerConnection>();
    const remoteDescription = RTCPeerConnection.prototype.setRemoteDescription;
    RTCPeerConnection.prototype.setRemoteDescription = function (...args: unknown[]) {
      if (!connections.has(this)) {
        connections.add(this);
        this.addEventListener('datachannel', event => register(event.channel));
      }
      return Reflect.apply(remoteDescription, this, args);
    };
    if (!degraded) return;

    // Seeded perturbation at the application boundary. Actual SCTP and ICE stay active.
    type Data = string | Blob | ArrayBuffer | ArrayBufferView<ArrayBuffer>;
    const originalSend = RTCDataChannel.prototype.send as (data: Data) => void;
    const deadlines = new WeakMap<RTCDataChannel, number>();
    let seed = 0xdadbeef;
    let pending = 0;
    let previousAttack = 0;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    RTCDataChannel.prototype.send = function (data: Data) {
      if (typeof data !== 'string') return originalSend.call(this, data);
      if (this.label === 'state' && random() < .02) { audit.dropped++; return; }
      const deadline = performance.now() + 150 + (random() * 60 - 30);
      const target = this.ordered ? Math.max(deadline, (deadlines.get(this) ?? 0) + .01) : deadline;
      deadlines.set(this, target);
      const packet = JSON.parse(data) as GameplayPacket;
      const duplicate = packet.input && packet.input.attack > previousAttack;
      if (duplicate && packet.input) previousAttack = packet.input.attack;
      pending++;
      audit.maxPending = Math.max(audit.maxPending, pending);
      window.setTimeout(() => {
        pending--;
        if (this.readyState !== 'open') return;
        originalSend.call(this, data);
        if (duplicate) {
          audit.duplication++;
          originalSend.call(this, data);
        }
      }, Math.max(0, target - performance.now()));
    };
  }, { degraded });
}

const state = (page: Page): Promise<Snapshot | undefined> => page.evaluate(() => (window as unknown as { audit: Audit }).audit.state);
const audit = (page: Page): Promise<Audit> => page.evaluate(() => (window as unknown as { audit: Audit }).audit);
const locate = (snapshot: Snapshot | undefined, name: string) => snapshot?.players.find(player => player.name === name);

async function room(page: Page, base: string, name: string, nickname = 'Anfitrião QA', capacity = 4, degraded = false) {
  await page.setViewportSize(viewport);
  await instrument(page, degraded);
  const ws: string[] = [];
  page.on('websocket', socket => {
    const inspect = (frame: { payload: string | Buffer }) => {
      try { ws.push(String(JSON.parse(frame.payload.toString()).type)); } catch { /* Ignore non-JSON transport frames. */ }
    };
    socket.on('framesent', inspect);
    socket.on('framereceived', inspect);
  });
  await page.goto(base);
  await page.locator('#nickname').fill(nickname);
  await page.locator('#create-open').click();
  await page.locator('#room-name').fill(name);
  await page.locator('#capacity').selectOption(String(capacity));
  await page.locator('#create-form button').click();
  await expect(page.locator('#role')).toHaveText(/host/i, { timeout: 12_000 });
  return ws;
}

async function guest(browser: Browser, base: string, roomName: string, nickname: string, degraded = false) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await instrument(page, degraded);
  await page.goto(base);
  await page.locator('#nickname').fill(nickname);
  await page.locator('#join-open').click();
  await page.locator('#room-search').fill(roomName);
  await page.locator('.room').filter({ hasText: roomName }).getByRole('button', { name: 'Entrar' }).click();
  await expect(page.locator('#role')).toHaveText(/convidado/i, { timeout: 15_000 });
  await expect.poll(async () => locate(await state(page), nickname)?.name).toBe(nickname);
  return page;
}

async function useControls(page: Page, move: string, ms = 450) {
  await page.bringToFront();
  if (await page.locator('#pause').isVisible()) await page.locator('#resume').click();
  await page.locator('#world').focus();
  await page.keyboard.down(move);
  try { await delay(ms); }
  finally { await page.keyboard.up(move); }
}

async function walkVisible(page: Page, observer: Page, name: string) {
  const previous = locate(await state(observer), name);
  expect(previous).toBeTruthy();
  if (!previous) throw new Error('Jogador inicial não localizado');
  for (const move of ['w', 'd', 's', 'a']) {
    await useControls(page, move);
    const current = locate(await state(observer), name);
    if (current && Math.hypot(current.x - previous.x, current.z - previous.z) > .3) return current;
  }
  throw new Error(name + ' não se moveu no estado recebido pelo outro jogador');
}

async function aimAndFire(page: Page, observer: Page, player: Player, yaw: number, pitch = 0) {
  await page.bringToFront();
  const world = await page.locator('#world').boundingBox();
  if (!world) throw new Error('Visão do jogo ausente ao disparar');
  await page.mouse.move(world.x + world.width / 2, world.y + world.height / 2);
  await page.locator('#world').focus();
  await page.keyboard.press('2');
  let deltaYaw = yaw - player.yaw;
  if (deltaYaw > Math.PI) deltaYaw -= 2 * Math.PI;
  if (deltaYaw < -Math.PI) deltaYaw += 2 * Math.PI;
  await page.locator('#world').evaluate((world, movement) => world.dispatchEvent(new PointerEvent('pointermove', {
    bubbles: true, pointerType: 'mouse', buttons: 1, movementX: movement.x, movementY: movement.y,
  })), { x: Math.round(deltaYaw / .0024), y: Math.round((player.pitch - pitch) / .0024) });
  // Confirm that equipment and aim reached the authority before the click.
  await expect.poll(async () => {
    const authorized = locate(await state(observer), player.name);
    if (!authorized || authorized.weapon !== 'pistol') return false;
    const difference = Math.atan2(Math.sin(authorized.yaw - yaw), Math.cos(authorized.yaw - yaw));
    return Math.abs(difference) < .006 && Math.abs(authorized.pitch - pitch) < .006;
  }).toBe(true);
  await page.mouse.down();
  await page.mouse.up();
}

function shotOpportunity(snapshot: Snapshot, shooterName?: string, region?: 'body' | 'head') {
  for (const shooter of snapshot.players) {
    if (shooterName && shooter.name !== shooterName) continue;
    for (const target of snapshot.players) {
      if (shooter.id === target.id || target.protectedUntil > snapshot.time) continue;
      const distance = Math.hypot(target.x - shooter.x, target.z - shooter.z);
      const yaw = Math.atan2(target.x - shooter.x, shooter.z - target.z);
      const hitHeight = region === 'body' ? 1.33 : 1.59;
      const pitch = Math.atan2(target.y + hitHeight - shooter.y - BODY.eye, distance);
      const hit = traceAttack({ ...shooter, weapon: 'pistol', yaw, pitch }, snapshot.players.filter(player => player.id !== shooter.id), arena);
      if (hit.target?.id === target.id && (!region || hit.region === region)) {
        return { shooter, target, yaw, pitch };
      }
    }
  }
}

async function verifyCombat(pages: Map<string, Page>, observer: Page, preferredShooter?: string) {
  let line = shotOpportunity((await state(observer))!, preferredShooter);
  if (!line) {
    for (const [name, page] of pages) {
      await walkVisible(page, observer, name);
      line = shotOpportunity((await state(observer))!, preferredShooter);
      if (line) break;
    }
  }
  expect(line).toBeTruthy();
  if (!line) throw new Error('Sem linha de visão entre posições usadas no teste.');
  const { shooter, target, yaw, pitch } = line;
  await aimAndFire(pages.get(shooter.name)!, observer, shooter, yaw, pitch);
  await expect.poll(async () => locate(await state(observer), target.name)?.hp, { timeout: 6000 }).toBeLessThan(200);
  for (const [name, page] of pages) {
    if (name === 'Anfitrião QA') continue;
    await expect.poll(async () => (await audit(page)).events.filter(event => event.type === 'hit' && event.targetId === target.id).length).toBe(1);
  }
  return shooter.name;
}

async function sampleFrames(page: Page, durationMs: number) {
  return page.evaluate(async duration => {
    (document.getElementById('diagnostics') as HTMLDetailsElement).open = true;
    const frames: number[] = [];
    await new Promise<void>(resolve => {
      const until = performance.now() + duration;
      let last = 0;
      function frame(now: number) {
        if (last) frames.push(now - last);
        last = now;
        if (now < until) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });
    const quantile = (sorted: number[], q: number) => sorted[Math.floor((sorted.length - 1) * q)];
    const sorted = frames.sort((a, b) => a - b);
    const details = [...document.querySelectorAll('#metrics dt')].map(label => [label.textContent, label.nextElementSibling?.textContent]);
    const gl = document.querySelector<HTMLCanvasElement>('#world canvas')?.getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      durationMs: duration,
      frameCount: frames.length,
      p50Ms: quantile(sorted, .5),
      p95Ms: quantile(sorted, .95),
      fps: 1000 * frames.length / frames.reduce((sum, value) => sum + value, 0),
      resolution: [innerWidth, innerHeight],
      userAgent: navigator.userAgent,
      quality: localStorage.getItem('quality'),
      renderer: debug && gl?.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      role: document.getElementById('role')?.textContent,
      details: Object.fromEntries(details),
    };
  }, durationMs);
}

async function quit(page: Page) {
  await page.bringToFront();
  if (!await page.locator('#pause').isVisible()) {
    await page.keyboard.press('Escape');
    if (!await page.locator('#pause').isVisible()) await page.locator('#pause-button').click({ timeout: 3000 });
  }
  await page.locator('#leave').click({ timeout: 3000 });
}

async function application(basePort: number) {
  const lobbyPort = basePort + 1;
  const env = { ...process.env, LOBBY_PORT: String(lobbyPort), LOBBY_HOST: '127.0.0.1' };
  const lobby = spawn(process.execPath, ['--import', 'tsx', 'apps/lobby/src/server.ts'], { env, windowsHide: true, stdio: 'inherit' });
  const web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'apps/web-p2p', '--host', '127.0.0.1', '--port', String(basePort), '--strictPort', '--bypass-lock'], {
    env, windowsHide: true, stdio: 'inherit',
  });
  const base = 'http://127.0.0.1:' + basePort;
  async function waitEndpoint(url: string) {
    for (let attempt = 0; attempt < 80; attempt++) {
      if ((await fetch(url).catch(() => undefined))?.ok) return;
      await delay(125);
    }
    throw new Error('Aplicação não iniciou em ' + url);
  }
  async function stop(child: ChildProcess) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const stopped = once(child, 'exit');
    child.kill();
    await stopped;
  }
  try {
    await Promise.all([waitEndpoint(base), waitEndpoint('http://127.0.0.1:' + lobbyPort + '/health')]);
    return { base, stopLobby: () => stop(lobby), close: async () => { await Promise.all([stop(web), stop(lobby)]); } };
  } catch (error) {
    await Promise.all([stop(web), stop(lobby)]);
    throw error;
  }
}

test('quatro jogadores reais por 180 s, combate sincronizado, queda de convidado e cinco entradas', async ({ page: host, browser, baseURL }, info) => {
  test.setTimeout(360_000);
  const ws = await room(host, baseURL!, 'Estabilidade QA');
  const pages = new Map<string, Page>([['Anfitrião QA', host]]);
  const separate = new Map<string, Browser>();
  try {
    for (const name of ['Convidado A', 'Convidado B', 'Convidado C']) {
      const guestBrowser = name === 'Convidado C' ? await chromium.launch({ channel: 'chromium', args }) : browser;
      if (guestBrowser !== browser) separate.set(name, guestBrowser);
      pages.set(name, await guest(guestBrowser, baseURL!, 'Estabilidade QA', name));
    }
    const observer = pages.get('Convidado A')!;
    for (const participant of pages.values()) {
      if (participant === host) continue;
      await expect.poll(async () => (await state(participant))?.players.map(p => p.name)).toEqual([...pages.keys()]);
      expect((await audit(participant)).channels).toMatchObject({ control: { ordered: true }, state: { ordered: false, maxRetransmits: 0 } });
    }
    await expect.poll(async () => (await state(observer))?.phase, { timeout: 14_000 }).toBe('playing');
    await delay(1200);
    console.info('Quatro jogadores com canais WebRTC ativos na rodada.');
    const start = Date.now();
    const initialTick = (await state(observer))!.tick;
    await verifyCombat(pages, observer);
    await walkVisible(pages.get('Convidado B')!, observer, 'Convidado B');
    console.info('Combate e movimento autorizados sincronizados. Medindo a estabilidade.');
    await host.bringToFront();
    const performance = await sampleFrames(host, 60_000);
    expect(performance.frameCount).toBeGreaterThan(0);
    await info.attach('desempenho-quatro-jogadores', { contentType: 'application/json', body: JSON.stringify(performance) });
    await expect.poll(async () => Date.now() - start, { timeout: 190_000, intervals: [1000] }).toBeGreaterThanOrEqual(180_000);
    const final = (await state(observer))!;
    expect(final.tick - initialTick).toBeGreaterThan(4800);
    expect(final.players).toHaveLength(4);
    const elapsed = Date.now() - start;
    await info.attach('estabilidade-180s', { contentType: 'application/json', body: JSON.stringify({ elapsed, ticks: final.tick - initialTick, players: final.players.map(player => player.name) }) });
    for (const participant of pages.values()) {
      if (participant !== host) await expect.poll(async () => (await state(participant))?.players.length).toBe(4);
    }
    await separate.get('Convidado C')!.close();
    separate.delete('Convidado C');
    pages.delete('Convidado C');
    await expect.poll(async () => (await state(observer))?.players.length, { timeout: 6000 }).toBe(3);
    const afterDeparture = (await state(observer))!.tick;
    const continued = Date.now();
    await walkVisible(host, observer, 'Anfitrião QA');
    await expect.poll(async () => Date.now() - continued, { timeout: 34_000, intervals: [1000] }).toBeGreaterThanOrEqual(30_000);
    const continuityTicks = (await state(observer))!.tick - afterDeparture;
    expect(continuityTicks).toBeGreaterThan(750);
    for (let cycle = 1; cycle <= 5; cycle++) {
      const temporary = await guest(browser, baseURL!, 'Estabilidade QA', 'Reposição ' + cycle);
      await expect.poll(async () => (await state(observer))?.players.length).toBe(4);
      await quit(temporary);
      await temporary.context().close();
      await expect.poll(async () => (await state(observer))?.players.length).toBe(3);
    }
    expect(ws).toContain('signal');
    expect(ws).not.toContain('snapshot');
    expect(ws).not.toContain('input');
    expect(ws).not.toContain('event');
    await info.attach('continuidade-webRTC', { contentType: 'application/json', body: JSON.stringify({ elapsed, ticks: final.tick - initialTick, continuityTicks, participants: 4, replacementCycles: 5, wsMessageTypes: [...new Set(ws)] }) });
    const exit = Date.now();
    await quit(host);
    await expect(observer.locator('#ended-reason')).toHaveText(/encerrou a partida/i, { timeout: 1000 });
    await expect(pages.get('Convidado B')!.locator('#ended-reason')).toHaveText(/encerrou a partida/i, { timeout: 1000 });
    await info.attach('saida-voluntaria', { contentType: 'application/json', body: JSON.stringify({ measuredAfterButtonFlowMs: Date.now() - exit }) });
    await observer.screenshot({ path: info.outputPath('encerramento-host.png') });
  } catch (error) {
    const diagnostics = await Promise.all([...pages.entries()].map(async ([name, page]) => {
      try {
        const snapshot = await state(page);
        return { name, tick: snapshot?.tick, players: snapshot?.players.map(player => player.name), net: await page.locator('#net-state').textContent(), ended: await page.locator('#ended-reason').textContent() };
      } catch { return { name, unavailable: true }; }
    }));
    await info.attach('estado-da-sala-na-falha', { contentType: 'application/json', body: JSON.stringify(diagnostics) });
    throw error;
  } finally {
    await Promise.all([...separate.values()].map(participant => participant.close()));
    await Promise.all([...pages.values()].filter(participant => participant !== host).map(participant => participant.context().close().catch(() => {})));
  }
});

for (const workerAvailable of [true, false]) {
  const mode = workerAvailable ? 'com worker' : 'sem worker';
  test(`relógio da partida acompanha o tempo com timers lentos no anfitrião, ${mode}`, async ({ page: host, browser, baseURL }, info) => {
    let clockWorkerStarted = false;
    host.on('worker', worker => { if (worker.url().includes('clock-worker')) clockWorkerStarted = true; });
    await host.addInitScript(available => {
      const setInterval = window.setInterval.bind(window);
      Object.defineProperty(window, 'setInterval', {
        value: (handler: TimerHandler, timeout?: number, ...args: unknown[]) => setInterval(handler, timeout === 8 ? 1000 : timeout, ...args),
      });
      if (!available) Object.defineProperty(window, 'Worker', { value: undefined });
    }, workerAvailable);
    const roomName = 'Relógio com timers lentos';
    await room(host, baseURL!, roomName);
    const observer = await guest(browser, baseURL!, roomName, 'Observador QA');
    try {
      // Keep the real WebRTC heartbeats and snapshots while testing timer recovery without input wakeups.
      await observer.evaluate(() => {
        const send = RTCDataChannel.prototype.send;
        Object.defineProperty(RTCDataChannel.prototype, 'send', {
          value: function (this: RTCDataChannel, data: unknown) {
            if (typeof data === 'string' && JSON.parse(data).type === 'input') return;
            Reflect.apply(send, this, [data]);
          },
        });
      });
      await expect(observer.locator('#phase')).toHaveText('Em partida', { timeout: 9_000 });
      expect(clockWorkerStarted).toBe(workerAvailable);
      const start = Date.now();
      const initial = (await state(observer))!;
      await delay(4200);
      const elapsed = (Date.now() - start) / 1000;
      const final = (await state(observer))!;
      expect(final.phase).toBe('playing');
      expect(final.phaseEnds).toBe(initial.phaseEnds);
      const delta = final.time - initial.time;
      await info.attach('relogio', { contentType: 'application/json', body: JSON.stringify({ elapsed, delta, ticks: final.tick - initial.tick }) });
      expect(Math.abs(delta - elapsed)).toBeLessThan(workerAvailable ? .4 : 1.25);
    } finally {
      await observer.context().close();
    }
  });
}

test('sincroniza o salto do anfitrião e o pouso por WebRTC', async ({ page: host, browser, baseURL }) => {
  await room(host, baseURL!, 'Salto QA');
  const observer = await guest(browser, baseURL!, 'Salto QA', 'Observador');
  try {
    const readHost = async () => locate(await state(observer), 'Anfitrião QA');
    await expect.poll(async () => {
      const snapshot = await state(observer);
      return snapshot?.phase === 'playing' && locate(snapshot, 'Anfitrião QA')?.grounded === true;
    }, { timeout: 15_000 }).toBe(true);
    await host.bringToFront();
    await host.locator('#world').focus();
    await host.keyboard.press('Space');
    await expect.poll(async () => (await readHost())?.y, { intervals: [35] }).toBeGreaterThan(.35);
    await expect.poll(async () => (await readHost())?.grounded).toBe(true);
    expect((await readHost())?.y).toBe(0);
  } finally {
    await observer.context().close();
  }
});

test('Shift agacha, Ctrl alterna a corrida e C desliza durante a corrida', async ({ page: host, browser, baseURL }) => {
  await room(host, baseURL!, 'Agachar QA');
  const observer = await guest(browser, baseURL!, 'Agachar QA', 'Observador');
  try {
    const readHost = async () => locate(await state(observer), 'Anfitrião QA');
    await expect.poll(async () => (await state(observer))?.phase, { timeout: 12_000 }).toBe('playing');
    await host.bringToFront();
    await host.locator('#world').focus();

    for (const key of ['ShiftLeft', 'ShiftRight']) {
      await host.keyboard.down(key);
      try {
        await expect.poll(async () => (await readHost())?.crouched).toBe(true);
      } finally {
        await host.keyboard.up(key);
      }
      await expect.poll(async () => (await readHost())?.crouched).toBe(false);
    }

    await host.keyboard.press('ControlLeft');
    for (const [first, second] of [['KeyW', 'ControlLeft'], ['ControlLeft', 'KeyW']]) {
      await host.keyboard.down(first);
      await host.keyboard.down(second);
      try {
        const tick = (await state(observer))!.tick;
        await expect.poll(async () => {
          const snapshot = await state(observer);
          return Boolean(snapshot && snapshot.tick >= tick + 4 && locate(snapshot, 'Anfitrião QA')?.running);
        }).toBe(true);
      } finally {
        await host.keyboard.up(second);
        await host.keyboard.up(first);
      }
      await host.keyboard.press('ControlLeft');
    }
    await host.keyboard.down('w');
    try {
      await expect.poll(async () => (await readHost())?.running).toBe(true);
      await host.keyboard.down('ShiftLeft');
      try {
        await expect.poll(async () => (await readHost())?.crouched).toBe(true);
        expect((await readHost())?.dashUntil).toBe(0);
      } finally {
        await host.keyboard.up('ShiftLeft');
      }
      await expect.poll(async () => (await readHost())?.running).toBe(true);
      await host.keyboard.press('c');
      await expect.poll(async () => (await readHost())?.dashUntil, { intervals: [35] }).toBeGreaterThan(0);
    } finally {
      await host.keyboard.up('w');
    }
  } finally {
    await observer.context().close();
  }
});

test('host sai pelo menu após liberar o mouse e encerra dois convidados', async ({ page: host, browser, baseURL }, info) => {
  await room(host, baseURL!, 'Saída voluntária QA', 'Anfitrião QA', 3);
  const guests: Page[] = [];
  try {
    for (const name of ['Convidado A', 'Convidado B']) {
      guests.push(await guest(browser, baseURL!, 'Saída voluntária QA', name));
    }
    await host.bringToFront();
    await host.locator('#diagnostics summary').click();
    await expect(host.locator('#metrics')).toBeVisible();
    await host.locator('#pause-button').click();
    await expect(host.locator('#pause')).toBeVisible();
    await host.locator('#resume').click();
    await host.locator('#world').click({ position: { x: viewport.width * .75, y: viewport.height / 2 } });
    await expect.poll(() => host.evaluate(() => document.pointerLockElement?.id)).toBe('world');
    await host.keyboard.press('Escape');
    await expect(host.locator('#leave')).toBeVisible();
    const started = Date.now();
    await Promise.all([
      host.locator('#leave').click(),
      ...guests.map(guest => expect(guest.locator('#ended-reason')).toHaveText(/encerrou a partida/i, { timeout: 1000 })),
    ]);
    await info.attach('saída-voluntária-host', { contentType: 'application/json', body: JSON.stringify({ elapsedMs: Date.now() - started, guests: 2 }) });
    await guests[0].screenshot({ path: info.outputPath('saída-voluntária-host.png') });
  } finally {
    await Promise.all(guests.map(guest => guest.context().close()));
  }
});

test('WebRTC sobrevive à queda isolada do sinalizador por 30 s', async ({ page: host, browser }, info) => {
  test.setTimeout(65_000);
  const app = await application(5320);
  let observer: Page | undefined;
  try {
    await room(host, app.base, 'Sem lobby QA');
    observer = await guest(browser, app.base, 'Sem lobby QA', 'Observador QA');
    await expect.poll(async () => (await state(observer!))?.phase, { timeout: 14_000 }).toBe('playing');
    await app.stopLobby();
    const start = Date.now();
    const initialTick = (await state(observer))!.tick;
    await walkVisible(host, observer, 'Anfitrião QA');
    await expect.poll(async () => Date.now() - start, { timeout: 34_000, intervals: [1000] }).toBeGreaterThanOrEqual(30_000);
    await walkVisible(host, observer, 'Anfitrião QA');
    const ticks = (await state(observer))!.tick - initialTick;
    expect(ticks).toBeGreaterThan(750);
    await info.attach('sem-sinalizador', { contentType: 'application/json', body: JSON.stringify({ elapsedMs: Date.now() - start, ticks }) });
  } finally {
    await observer?.context().close();
    await app.close();
  }
});

test('fechamento de página do host encerra o convidado', async ({ browser, baseURL }, info) => {
  test.setTimeout(65_000);
  const host = await browser.newPage();
  await room(host, baseURL!, 'Página QA');
  const observer = await guest(browser, baseURL!, 'Página QA', 'Observador QA');
  try {
    await host.close();
    await expect(observer.locator('#ended-reason')).toHaveText(failures, { timeout: 5000 });
    await observer.screenshot({ path: info.outputPath('perda-host-pagina.png') });
  } finally {
    await observer.context().close();
    await host.context().close();
  }
});

test('processo independente do host cai sem fechar navegador convidado', async ({ browser, baseURL }, info) => {
  test.setTimeout(65_000);
  const hostServer = await chromium.launchServer({ channel: 'chromium', args });
  const hostBrowser = await chromium.connect(hostServer.wsEndpoint());
  let observer: Page | undefined;
  try {
    const host = await hostBrowser.newPage({ viewport });
    await room(host, baseURL!, 'Processo QA');
    observer = await guest(browser, baseURL!, 'Processo QA', 'Observador QA');
    const start = Date.now();
    await Promise.all([
      hostServer.kill(),
      expect(observer.locator('#ended-reason')).toHaveText(failures, { timeout: 5000 }),
    ]);
    await info.attach('queda-abrupta', { contentType: 'application/json', body: JSON.stringify({ elapsedMs: Date.now() - start }) });
  } finally {
    await observer?.context().close();
    await hostBrowser.close().catch(() => {});
    await hostServer.close().catch(() => {});
  }
});

test('acertos autorizados exibem dano no alvo e pulso crítico na mira', async ({ page: host, browser, baseURL }, info) => {
  await room(host, baseURL!, 'Indicadores de acerto QA', 'Anfitrião QA', 2);
  const observer = await guest(browser, baseURL!, 'Indicadores de acerto QA', 'Atirador QA');
  try {
    await expect.poll(async () => {
      const snapshot = await state(observer);
      return snapshot?.phase === 'playing' && snapshot.players.every(player => player.protectedUntil <= snapshot.time);
    }, { timeout: 12_000 }).toBe(true);
    for (const region of ['body', 'head'] as const) {
      const snapshot = (await state(observer))!;
      const shot = shotOpportunity(snapshot, 'Atirador QA', region);
      if (!shot) throw new Error('Alvo fora de alcance para acerto de ' + region);
      const { shooter, target, yaw, pitch } = shot;
      await aimAndFire(observer, observer, shooter, yaw, pitch);
      const number = observer.locator('#damage-indicators .damage-number[data-region="' + region + '"]');
      if (region === 'head') await expect(observer.locator('#crosshair.critical .crosshair-critical-pulse')).toBeVisible();
      await expect(number).toBeVisible();
      const authorizedHit = (await audit(observer)).events.find(event => event.type === 'hit'
        && event.region === region && event.targetId === target.id && event.playerId === shooter.id);
      expect(authorizedHit?.damage).toBeGreaterThan(0);
      const damage = authorizedHit!.damage!.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
      await Promise.all([
        expect(number).toHaveText(damage),
        expect(number).toHaveCSS('color', region === 'head' ? 'rgb(255, 86, 90)' : 'rgb(255, 240, 161)'),
        expect(number).toHaveCSS('-webkit-text-stroke-color', 'rgb(27, 23, 32)'),
      ]);
      await observer.screenshot({ path: info.outputPath('dano-' + region + '.png') });
      await expect(number).toHaveCount(0);
    }
  } finally {
    await observer.context().close();
  }
});

test('eliminações anunciam alvo e headshot em sequência e mostram a coroa ao outro par', async ({ page: host, browser, baseURL }) => {
  await host.route('**/packages/game-core/rules.ts*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + `
      Object.assign(TIMING, { countdown: .5, respawn: .7, protection: .25 });
      Object.assign(WEAPONS.pistol.damage, { body: 400, head: 350 });
    ` });
  });
  await host.route('**/packages/game-core/arena.ts*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + `
      const a = { x: 0, y: 0, z: 4, yaw: 0 };
      const b = { x: 0, y: 0, z: -4, yaw: Math.PI };
      arena.spawns.splice(0, arena.spawns.length, a, b, a, b);
    ` });
  });
  await host.route('**/packages/game-client/index.ts*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + `
      const drawCrown = ArenaView.prototype.render;
      ArenaView.prototype.render = function(frame) {
        drawCrown.call(this, frame);
        const crown = this.leaderCrown;
        window.crownQA = { id: frame.leaderId, visible: crown.visible, depthTest: crown.material.depthTest };
      };
    ` });
  });
  await room(host, baseURL!, 'Eliminações QA', 'Alvo QA', 2);
  const shooterPage = await guest(browser, baseURL!, 'Eliminações QA', 'Atirador QA');
  try {
    const banner = shooterPage.locator('#kill-announcement');
    for (const [index, region] of (['body', 'head'] as const).entries()) {
      await expect.poll(async () => {
        const snapshot = await state(shooterPage);
        return snapshot?.phase === 'playing' && snapshot.players.every(player => player.hp > 0 && player.protectedUntil <= snapshot.time);
      }, { timeout: 12_000 }).toBe(true);
      const snapshot = (await state(shooterPage))!;
      const shot = shotOpportunity(snapshot, 'Atirador QA', region);
      if (!shot) throw new Error('Sem linha de visão para a eliminação de teste.');
      await aimAndFire(shooterPage, shooterPage, shot.shooter, shot.yaw, shot.pitch);
      await expect(banner.locator('strong')).toHaveText(index === 0 ? 'Kill' : 'Double Kill');
      await expect(banner.locator('span')).toHaveText('Você eliminou Alvo QA' + (region === 'head' ? ' · Headshot' : ''));
      await expect(shooterPage.locator('#scores')).toContainText('Líder');
      expect((await audit(shooterPage)).events.find(event => event.type === 'kill' && event.streak === index + 1))
        .toMatchObject({ region, targetName: 'Alvo QA', playerId: shot.shooter.id });
      await host.bringToFront();
      await expect.poll(() => host.evaluate(() => (window as Window & { crownQA?: unknown }).crownQA))
        .toEqual({ id: shot.shooter.id, visible: true, depthTest: false });
    }
  } finally {
    await shooterPage.context().close();
  }
});

test('latência por sentido de 150 ms, jitter e perda no canal de estado', async ({ page: host, browser, baseURL }, info) => {
  test.setTimeout(75_000);
  await room(host, baseURL!, 'Rede degradada QA', 'Anfitrião QA', 2, true);
  const observer = await guest(browser, baseURL!, 'Rede degradada QA', 'Convidado A', true);
  try {
    await expect.poll(async () => (await state(observer))?.phase, { timeout: 14_000 }).toBe('playing');
    await delay(1400);
    await walkVisible(observer, observer, 'Convidado A');
    await delay(650); // Wait for the release state and its authoritative snapshot after moving.
    const shooter = await verifyCombat(new Map([['Anfitrião QA', host], ['Convidado A', observer]]), observer, 'Convidado A');
    await delay(500);
    const guestAudit = await audit(observer);
    expect(guestAudit.events.filter(event => event.type === 'hit').length).toBe(1);
    const hostAudit = await audit(host);
    expect(hostAudit.dropped + guestAudit.dropped).toBeGreaterThan(0);
    expect(Math.max(hostAudit.maxPending, guestAudit.maxPending)).toBeLessThan(30);
    expect(guestAudit.duplication).toBeGreaterThan(0);
    await info.attach('rede-degradada', { contentType: 'application/json', body: JSON.stringify({
      delayMs: 150, jitterMs: 30, dropProbability: .02, seed: '0xdadbeef',
      host: { dropped: hostAudit.dropped, maxPending: hostAudit.maxPending },
      guest: { dropped: guestAudit.dropped, maxPending: guestAudit.maxPending },
      shooter,
    }) });
  } finally {
    await observer.context().close();
  }
});
