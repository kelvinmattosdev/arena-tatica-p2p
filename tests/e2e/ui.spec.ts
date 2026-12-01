import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { WEAPON_HANDLING, WEAPONS, type GameEvent, type Input, type Snapshot } from '../../packages/game-core/index';

function screenshot(page: Page, info: TestInfo, name: string) {
  return page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
}

async function createRoom(page: Page, name = 'Campo de QA', uniform?: string) {
  await page.goto('/');
  await page.locator('#nickname').fill('Anfitrião QA');
  if (uniform) await page.getByRole('button', { name: uniform }).click();
  await page.locator('#create-open').click();
  await page.locator('#room-name').fill(name);
  await page.locator('#create-form button').click();
  await expect(page.locator('#role')).toHaveText(/host/i);
}

async function joinRoom(page: Page, name = 'Campo de QA') {
  await page.locator('#nickname').fill('Convidado QA');
  await page.locator('#join-open').click();
  await page.locator('#room-search').fill(name);
  await page.locator('.room').filter({ hasText: name }).getByRole('button', { name: 'Entrar' }).click();
  await expect(page.locator('#role')).toHaveText(/convidado/i, { timeout: 15_000 });
}

async function observeInputs(host: Page) {
  await host.addInitScript(() => {
    localStorage.setItem('quality', 'low');
    const state = window as unknown as { touchInputs: Input[] };
    state.touchInputs = [];
    const native = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (label, options) {
      const channel = native.call(this, label, options);
      if (label === 'state') channel.addEventListener('message', event => {
        if (typeof event.data !== 'string') return;
        const packet = JSON.parse(event.data);
        if (packet.type === 'input') {
          state.touchInputs.push(packet.input);
          if (state.touchInputs.length > 500) state.touchInputs.shift();
        }
      });
      return channel;
    };
  });
  return () => host.evaluate(() => (window as unknown as { touchInputs: Input[] }).touchInputs);
}

type GuestObservation = { arenaSnapshot?: Snapshot; arenaShots?: GameEvent[] };

async function observeGuestPlayer(guest: Page, trackShots = false) {
  await guest.addInitScript(track => {
    const observation = window as unknown as GuestObservation;
    if (track) observation.arenaShots = [];
    const instrumented = new WeakSet<RTCPeerConnection>();
    const native = RTCPeerConnection.prototype.setRemoteDescription;
    RTCPeerConnection.prototype.setRemoteDescription = function (...args: unknown[]) {
      if (!instrumented.has(this)) {
        instrumented.add(this);
        this.addEventListener('datachannel', ({ channel }) => {
          if (channel.label !== 'state' && !(track && channel.label === 'control')) return;
          channel.addEventListener('message', ({ data }) => {
            if (typeof data !== 'string') return;
            const packet = JSON.parse(data) as { type: string; state?: Snapshot; event?: GameEvent };
            if (packet.type === 'snapshot' && packet.state
              && packet.state.tick >= (observation.arenaSnapshot?.tick ?? -1)) {
              observation.arenaSnapshot = packet.state;
            }
            if (packet.type === 'event' && packet.event?.type === 'shot') observation.arenaShots?.push(packet.event);
          });
        });
      }
      return Reflect.apply(native, this, args);
    };
  }, trackShots);
  return () => guest.evaluate(() => {
    const { arenaSnapshot, arenaShots } = window as unknown as GuestObservation;
    const player = arenaSnapshot?.players.find(item => item.name === 'Convidado QA');
    return arenaSnapshot && player ? { player, time: arenaSnapshot.time, shots: arenaShots } : undefined;
  });
}

async function observeGuestMovement(guest: Page) {
  type Pose = { x: number; y: number; z: number; at: number };
  await guest.route('**/packages/game-client/index.ts*', async route => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({ response, body: body + `
      window.arenaMovementFrames = [];
      const renderMovementFrame = ArenaView.prototype.render;
      ArenaView.prototype.render = function(frame) {
        const { x, y, z } = frame.self;
        window.arenaMovementFrames.push({ x, y, z, at: performance.now() });
        if (window.arenaMovementFrames.length > 480) window.arenaMovementFrames.shift();
        return renderMovementFrame.call(this, frame);
      };
    ` });
  });
  return () => guest.evaluate(() => (
    (window as unknown as { arenaMovementFrames?: Pose[] }).arenaMovementFrames ?? []
  ));
}

type TouchAction = 'attack' | 'aim' | 'jump' | 'crouch' | 'run';
const touchAction = (page: Page, action: TouchAction) => page.locator('#touch-actions [data-touch-action="' + action + '"]');

async function checkHitTarget(control: Locator, touch: boolean) {
  await expect(control).toBeInViewport({ ratio: 1 });
  const bounds = await control.boundingBox();
  if (!bounds) throw new Error('Controle sem área de interação');
  if (touch) expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
  expect(await control.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBe(true);
  return bounds;
}

async function checkEquipmentLayout(page: Page, touch: boolean) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Viewport ausente para verificar o HUD');
  const vitals = page.locator('.player-hud');
  await expect(vitals).toBeInViewport({ ratio: 1 });
  for (const id of ['#health', '#helmet', '#vest', '#hp-bar', '#helmet-bar', '#vest-bar']) {
    await expect(vitals.locator(id)).toBeVisible();
  }
  const vitalBounds = await vitals.boundingBox();
  if (!vitalBounds) throw new Error('Indicadores de vida e proteção ausentes');
  expect(vitalBounds.y).toBeGreaterThan(viewport.height * .7);
  const arsenal = page.locator('.arsenal');
  await expect(arsenal).toBeInViewport({ ratio: 1 });
  const arms = await arsenal.boundingBox();
  if (!arms) throw new Error('Arsenal ausente');
  expect(arms.x + arms.width / 2).toBeGreaterThan(viewport.width * .7);
  expect(arms.y).toBeLessThan(viewport.height * .33);
  for (const control of [arsenal.locator('.weapon-active'), ...await arsenal.locator('[data-weapon-slot]').all()]) {
    await checkHitTarget(control, touch);
  }
}

async function checkTouchLayout(page: Page) {
  const actions = ['attack', 'aim', 'jump', 'crouch', 'run'] as const;
  await expect(page.locator('#touch-actions button')).toHaveCount(actions.length);
  const [attack, zoom, jump, crouch, run] = await Promise.all(actions.map(action => checkHitTarget(touchAction(page, action), true)));
  const joystick = await checkHitTarget(page.locator('#stick'), true);
  expect(run.x).toBeLessThan(attack.x);
  expect(run.y + run.height).toBeLessThanOrEqual(joystick.y + 2);
  expect(attack.x).toBeLessThan(crouch.x);
  expect(joystick.x + joystick.width).toBeLessThan(attack.x);
  expect(zoom.y + zoom.height).toBeLessThanOrEqual(jump.y + 2);
  expect(jump.y + jump.height).toBeLessThanOrEqual(crouch.y + 2);
  expect(Math.abs(joystick.width - joystick.height)).toBeLessThan(2);
  expect(joystick.width).toBeGreaterThanOrEqual(88);
  await checkEquipmentLayout(page, true);
}

const viewports = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
  { width: 1024, height: 768 },
];

for (const viewport of viewports) {
  test(`menu e lista visíveis em ${viewport.width} × ${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('#preview canvas')).toBeVisible();
    await expect(page.locator('#create-open')).toBeInViewport();
    await expect(page.locator('#join-open')).toBeInViewport();
    await expect(page.locator('#palette button')).toHaveCount(4);
    await page.locator('#palette button').nth(1).click();
    await expect(page.locator('#palette button').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#palette button').first()).toHaveAttribute('aria-pressed', 'false');
    await screenshot(page, info, 'menu');
    await page.locator('#nickname').fill('Felipe');
    await page.locator('#join-open').click();
    await expect(page.locator('#room-search')).toBeVisible();
    await expect(page.locator('#refresh')).toBeInViewport();
    await expect(page.locator('#lobby-status')).not.toContainText(/erro|indisponível|não foi possível/i);
    await screenshot(page, info, 'lista');
    await page.locator('#dialog-close').click();
    await expect(page.locator('#lobby-dialog')).not.toBeVisible();
  });
}

test('primeira pessoa, placar, convite e persistência de volume', async ({ page, context, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'A leitura automatizada da área de transferência requer Chromium.');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    const master = window as unknown as { masterGain?: AudioParam };
    const contexts = new WeakSet<AudioContext>();
    const create = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const node = create.call(this);
      if (!contexts.has(this)) {
        contexts.add(this);
        master.masterGain = node.gain;
      }
      return node;
    };
  });
  const audioGain = () => page.evaluate(() => (window as unknown as { masterGain?: AudioParam }).masterGain?.value);
  await createRoom(page, 'Campo Desktop', 'Azul noturno');
  await expect(page.locator('#world')).toHaveAttribute('data-uniform', '#50658b');
  await expect(page.locator('#world canvas')).toBeVisible();
  await expect(page.locator('#preview canvas')).toHaveCount(0);
  await expect(page.locator('#health')).toHaveText(/200/);
  await checkEquipmentLayout(page, false);
  await page.keyboard.down('Tab');
  await expect(page.locator('#scoreboard')).toBeVisible();
  await page.keyboard.up('Tab');
  await expect(page.locator('#scoreboard')).not.toBeVisible();
  await screenshot(page, info, 'primeira-pessoa');
  await page.locator('#world').click({ position: { x: 420, y: 270 } });
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id)).toBe('world');
  await page.keyboard.press('Digit1');
  await expect(page.locator('#weapon')).toHaveText('Faca');
  await page.keyboard.press('Digit2');
  await expect(page.locator('#weapon')).toHaveText('Desert Eagle');
  await page.keyboard.press('Digit3');
  await expect(page.locator('#weapon')).toHaveText('AK47');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeVisible();
  await page.locator('#volume').focus();
  await page.keyboard.press('End');
  await expect(page.locator('#volume')).toHaveValue('1');
  await expect(page.locator('#volume-value')).toHaveText('100%');
  expect(await audioGain()).toBe(1);
  await page.keyboard.press('Home');
  await expect(page.locator('#volume')).toHaveValue('0');
  expect(await audioGain()).toBe(0);
  await page.locator('#mute').click();
  await expect(page.locator('#volume')).toHaveValue('1');
  expect(await audioGain()).toBe(1);
  await page.locator('#mute').click();
  await expect(page.locator('#volume')).toHaveValue('0');
  expect(await audioGain()).toBe(0);
  await page.locator('#copy-invite').click();
  const invite = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(invite).origin).toBe(new URL(page.url()).origin);
  expect(new URL(invite).searchParams.get('sala')).toMatch(/^[a-z0-9-]{36}$/i);
  await page.locator('#resume').click();
  await expect(page.locator('#pause')).not.toBeVisible();
  await page.locator('#pause-button').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#pause')).toBeVisible();
  await expect(page.locator('#volume')).toHaveValue('0');
  await page.locator('#leave').click();
  await expect(page.locator('#menu')).toBeVisible();
  await createRoom(page, 'Campo Desktop Reaberto');
  await expect(page.locator('#world')).toHaveAttribute('data-uniform', '#50658b');
  expect(await audioGain()).toBe(0);
  await page.locator('#pause-button').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#pause')).toBeVisible();
  await expect(page.locator('#volume')).toHaveValue('0');
  await page.locator('#leave').click();
  await expect(page.locator('#menu')).toBeVisible();
});

test('placar fecha no desktop e no celular, inclusive no fim da rodada', async ({ page: host, browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'O cenário usa emulação de toque no Chromium.');
  await host.route('**/packages/game-core/rules.ts*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + '\nObject.assign(TIMING, { countdown: .5, round: 8, results: 15 });' });
  });
  await createRoom(host, 'Placar QA');
  const hostScore = host.locator('#scoreboard');
  await host.locator('#pause-button').click();
  await host.locator('#show-score').click();
  await expect(hostScore).toBeVisible();
  await host.keyboard.press('Escape');
  await expect(hostScore).toBeHidden();
  await expect(host.locator('#pause')).toBeHidden();
  await host.locator('#pause-button').click();
  await host.locator('#show-score').click();
  await host.getByRole('button', { name: 'Fechar placar' }).click();
  await expect(hostScore).toBeHidden();
  await expect(host.locator('#world')).toBeFocused();

  const touch = await browser.newContext({ viewport: { width: 667, height: 320 }, hasTouch: true, isMobile: true });
  try {
    const guest = await touch.newPage();
    await guest.goto(new URL('/', host.url()).href);
    await joinRoom(guest, 'Placar QA');
    const guestScore = guest.locator('#scoreboard');
    const close = guest.getByRole('button', { name: 'Fechar placar' });
    await guest.locator('#pause-button').tap();
    await guest.locator('#show-score').tap();
    await expect(guestScore).toBeVisible();
    await close.tap();
    await expect(guestScore).toBeHidden();
    await expect(guest.locator('#phase')).toHaveText('Resultado', { timeout: 15_000 });
    await expect(guestScore).toBeVisible();
    await close.tap();
    await expect(guestScore).toBeHidden();
    const tick = Number(await guest.locator('#world').getAttribute('data-tick'));
    await expect.poll(async () => Number(await guest.locator('#world').getAttribute('data-tick'))).toBeGreaterThan(tick + 6);
    await expect(guestScore).toBeHidden();
    await expect(guest.locator('#phase')).toHaveText('Resultado');
  } finally {
    await touch.close();
  }
});

test('tela cheia da partida captura Ctrl+W e libera a tecla ao sair', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'A captura usa o Keyboard Lock do Chromium.');
  await page.addInitScript(() => {
    const keyboard = (navigator as Navigator & {
      keyboard: { lock(keys: string[]): Promise<void>; unlock(): void };
    }).keyboard;
    const observe = window as typeof window & { lockedArenaKeys?: string[] };
    const lock = keyboard.lock.bind(keyboard);
    const unlock = keyboard.unlock.bind(keyboard);
    keyboard.lock = async keys => {
      await lock(keys);
      observe.lockedArenaKeys = keys;
    };
    keyboard.unlock = () => {
      unlock();
      observe.lockedArenaKeys = [];
    };
  });
  await createRoom(page, 'Atalho em tela cheia');
  const keys = () => page.evaluate(() => (window as Window & { lockedArenaKeys?: string[] }).lockedArenaKeys);
  const fullscreen = page.locator('#fullscreen-game');
  await fullscreen.click();
  await expect(fullscreen).toHaveAccessibleName('Sair da tela cheia');
  await expect.poll(keys).toEqual(['KeyW']);

  const world = page.locator('#world');
  await expect(world).toBeFocused();
  const position = await world.getAttribute('data-position');
  await page.keyboard.down('Control');
  await page.keyboard.down('w');
  try {
    await expect(world).not.toHaveAttribute('data-position', position!);
  } finally {
    await page.keyboard.up('w');
    await page.keyboard.up('Control');
  }

  await fullscreen.click();
  await expect(fullscreen).toHaveAccessibleName('Tela cheia');
  await expect.poll(keys).toEqual([]);
});

test('fechar a aba durante a partida pede confirmação e sair pelo menu libera o fechamento', async ({ page }) => {
  await createRoom(page, 'Proteção de aba');
  const confirmation = page.waitForEvent('dialog');
  const attempt = page.close({ runBeforeUnload: true });
  const dialog = await confirmation;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await attempt;
  await expect(page.locator('#game')).toBeVisible();

  await page.locator('#pause-button').click();
  await page.locator('#leave').click();
  await expect(page.locator('#menu')).toBeVisible();
  const closed = page.waitForEvent('close');
  await page.close({ runBeforeUnload: true });
  await closed;
});

test('tela cheia móvel entra e sai com um toque no menu e na partida', async ({ browser, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Este cenário usa emulação móvel do Chromium.');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const fullscreenActive = () => page.evaluate(() => document.fullscreenElement === document.documentElement);
    const menuButton = page.locator('#fullscreen-menu');
    await menuButton.tap();
    await expect.poll(fullscreenActive).toBe(true);
    await expect(menuButton).toHaveText('Sair da tela cheia');
    await page.locator('#nickname').fill('Celular QA');
    await page.locator('#create-open').tap();
    await page.locator('#room-name').fill('Tela cheia QA');
    await page.locator('#create-form button').tap();
    await expect(page.locator('#role')).toHaveText('Host');
    expect(await fullscreenActive()).toBe(true);
    const gameButton = page.locator('#fullscreen-game');
    await expect(gameButton).toHaveAccessibleName('Sair da tela cheia');
    await gameButton.tap();
    await expect.poll(fullscreenActive).toBe(false);
    await expect(gameButton).toHaveAccessibleName('Tela cheia');
    await gameButton.tap();
    await expect.poll(fullscreenActive).toBe(true);
    await expect(page.locator('#stick')).toBeInViewport();
    await expect(touchAction(page, 'attack')).toBeInViewport();
    await expect(page.locator('#pause-button')).toBeInViewport();
    await screenshot(page, info, 'tela-cheia-mobile');
  } finally {
    await context.close();
  }
});

test('tela cheia móvel informa quando está indisponível ou bloqueada', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Este cenário usa emulação móvel do Chromium.');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Safari/605.1.15',
  });
  try {
    await context.addInitScript(() => {
      Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
      Object.defineProperty(document, 'webkitFullscreenEnabled', { value: false });
      Element.prototype.requestFullscreen = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'));
    });
    const page = await context.newPage();
    await page.goto('/');
    const button = page.locator('#fullscreen-menu');
    const status = page.locator('#fullscreen-menu-status');
    await button.tap();
    await expect(status).toContainText('Abrir como App da Web');
    await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: true }));
    await button.tap();
    await expect(status).toContainText('O navegador bloqueou');
    await expect(page.locator('#create-open')).toBeEnabled();
    await expect(page.locator('#join-open')).toBeEnabled();
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      Object.defineProperty(event, 'prompt', { value: async () => ({ outcome: 'accepted' }) });
      window.dispatchEvent(event);
    });
    await page.locator('#install-app').tap();
    await expect(status).toContainText('Abra a Arena pelo ícone na tela inicial');
    await expect(page.locator('#install-app')).toBeHidden();
  } finally {
    await context.close();
  }
});

test('manifesto e modo app abrem a partida sem exigir tela cheia do navegador', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Este cenário usa emulação móvel do Chromium.');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true });
    });
    const page = await context.newPage();
    await createRoom(page, 'Arena instalada QA');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    if (!href) throw new Error('Manifesto do app ausente');
    const manifestUrl = new URL(href, page.url());
    const response = await page.request.get(manifestUrl.href);
    expect(response.ok()).toBe(true);
    const manifest = await response.json() as {
      display: string; name: string; start_url: string; icons: { src: string; sizes: string }[];
    };
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.name).toBe('Arena Tática P2P');
    expect(new URL(manifest.start_url, manifestUrl).origin).toBe(new URL(page.url()).origin);
    for (const size of ['192x192', '512x512']) {
      const icon = manifest.icons.find(item => item.sizes === size);
      if (!icon) throw new Error('Ícone do app ausente em ' + size);
      const asset = await page.request.get(new URL(icon.src, manifestUrl).href);
      expect(asset.ok()).toBe(true);
      expect(asset.headers()['content-type']).toContain('image/png');
    }
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
    await expect(page.locator('#fullscreen-game')).toBeHidden();
    await checkTouchLayout(page);
  } finally {
    await context.close();
  }
});

test('dispara enquanto mantém a mira do mouse e solta cada botão separadamente', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 540 });
  await createRoom(page, 'Mira desktop');
  const weapon = page.locator('#weapon');
  const ammo = page.locator('#ammo');
  const world = page.locator('#world');
  const tick = async () => Number(await world.getAttribute('data-tick'));
  await expect(ammo).toHaveText('30');
  await page.mouse.move(400, 260);
  await page.mouse.down({ button: 'right' });
  try {
    await expect(weapon).toHaveText('AK47 · Mira');
    await page.mouse.down({ button: 'left' });
    try {
      await expect.poll(async () => Number(await ammo.textContent())).toBeLessThan(30);
    } finally {
      await page.mouse.up({ button: 'left' });
    }
    const releasedAt = await tick();
    await expect.poll(tick).toBeGreaterThanOrEqual(releasedAt + 8);
    const remaining = await ammo.textContent();
    const settledAt = await tick();
    await expect.poll(tick).toBeGreaterThanOrEqual(settledAt + 8);
    await expect(ammo).toHaveText(remaining!);
    await expect(weapon).toHaveText('AK47 · Mira');
    const position = () => world.getAttribute('data-position');
    const beforeMoving = await position();
    await page.keyboard.down('KeyW');
    try {
      await expect.poll(position).not.toBe(beforeMoving);
      await page.keyboard.press('Digit2');
      await expect(weapon).toHaveText('Desert Eagle');
      const afterSwitch = await position();
      await expect.poll(position).not.toBe(afterSwitch);
    } finally {
      await page.keyboard.up('KeyW');
    }
  } finally {
    await page.mouse.up({ button: 'right' });
  }

  await expect(ammo).toHaveText('7');
  await page.mouse.down({ button: 'right' });
  try {
    await expect(weapon).toHaveText('Desert Eagle · Mira');
    await page.mouse.down({ button: 'left' });
    try {
      await expect(ammo).toHaveText('6');
      const firedAt = await tick();
      await expect.poll(tick).toBeGreaterThanOrEqual(firedAt + 14);
      await expect(ammo).toHaveText('6');
    } finally {
      await page.mouse.up({ button: 'left' });
    }
  } finally {
    await page.mouse.up({ button: 'right' });
  }
  await expect(weapon).toHaveText('Desert Eagle');
});

test('arsenal móvel troca armas e recarrega pelo cartão da arma ativa', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Este cenário usa emulação móvel do Chromium.');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await createRoom(page, 'Arsenal móvel QA');
    const weapon = page.locator('#weapon');
    const ammo = page.locator('#ammo');
    const reserve = page.locator('#ammo-total');
    const arsenal = page.locator('.arsenal');
    const slots = arsenal.locator('[data-weapon-slot]');
    const active = arsenal.locator('.weapon-active');
    const pistol = arsenal.locator('[data-weapon-slot="pistol"]');
    const knife = arsenal.locator('[data-weapon-slot="knife"]');
    const rifle = arsenal.locator('[data-weapon-slot="rifle"]');
    const aim = touchAction(page, 'aim');
    await expect(slots.locator('.weapon-slot-key')).toHaveText(['1', '2', '3']);
    expect(await slots.evaluateAll(items => items.map(item => item.getAttribute('data-weapon-slot'))))
      .toEqual(['knife', 'pistol', 'rifle']);
    await expect(weapon).toHaveText('AK47');
    await expect(ammo).toHaveText('30');
    await expect(reserve).toHaveText('∞');

    await pistol.tap();
    await expect(weapon).toHaveText('Desert Eagle');
    await expect(ammo).toHaveText('7');
    await touchAction(page, 'attack').tap();
    await expect(ammo).toHaveText('6');
    await aim.tap();
    await expect(weapon).toHaveText('Desert Eagle · Mira');
    await knife.tap();
    await expect(weapon).toHaveText('Faca');
    await expect(aim).toBeHidden();
    await expect(ammo).toHaveText('—');
    await expect(reserve).toHaveText('—');
    await expect(active).toBeDisabled();

    await pistol.tap();
    await expect(aim).toBeVisible();
    await expect(aim).toHaveAttribute('aria-pressed', 'false');
    await expect(weapon).toHaveText('Desert Eagle');
    await expect(ammo).toHaveText('6');
    await active.tap();
    await expect(ammo).toHaveText('Recarregando…');
    await expect(ammo).toHaveText('7');
    await expect(reserve).toHaveText('∞');
    await touchAction(page, 'attack').tap();
    await expect(ammo).toHaveText('6');
    await pistol.tap();
    await expect(ammo).toHaveText('Recarregando…');
    await expect(ammo).toHaveText('7');
    await rifle.tap();
    await expect(weapon).toHaveText('AK47');
    await expect(ammo).toHaveText('30');
  } finally {
    await context.close();
  }
});

test('multitoque simultâneo move, gira, ataca e neutraliza ações no cancelamento', async ({ page: host, browser, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'A injeção de toque real usa Chrome DevTools Protocol.');
  await host.setViewportSize({ width: 800, height: 540 });
  const packets = await observeInputs(host);
  await createRoom(host);
  const touch = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const guest = await touch.newPage();
    const state = await observeGuestPlayer(guest);
    await guest.goto(new URL('/', host.url()).href);
    await joinRoom(guest);
    await expect(host.locator('#phase')).toHaveText('Em partida', { timeout: 15_000 });
    await checkTouchLayout(guest);
    const aim = touchAction(guest, 'aim');
    await aim.tap();
    await expect(aim).toHaveAttribute('aria-pressed', 'true');
    await expect(guest.locator('#weapon')).toHaveText('AK47 · Mira');
    const cdp = await touch.newCDPSession(guest);
    const fire = touchAction(guest, 'attack');
    const rifleAmmo = async () => (await state())?.player.ammo.rifle ?? 30;
    const ammoBeforeTap = await rifleAmmo();
    await fire.tap();
    await expect.poll(rifleAmmo).toBeLessThan(ammoBeforeTap);
    const ammoAfterTap = await rifleAmmo();
    const attack = await fire.boundingBox();
    const stick = await guest.locator('#stick').boundingBox();
    if (!attack || !stick) throw new Error('Controles móveis fora da tela');
    const center = { x: Math.round(stick.x + stick.width / 2), y: Math.round(stick.y + stick.height * .22), id: 1 };
    const view = { x: 460, y: 160, id: 2 };
    const trigger = { x: Math.round(attack.x + attack.width / 2), y: Math.round(attack.y + attack.height / 2), id: 3 };
    await expect.poll(async () => (await packets()).length).toBeGreaterThan(0);
    const latest = async () => (await packets()).at(-1);
    const initialYaw = (await latest())!.yaw;
    const adjustedTrigger = { ...trigger, x: trigger.x - 40, y: trigger.y - 12 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center, view, trigger] });
    try {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [center, view, adjustedTrigger] });
      await expect.poll(async () => {
        const input = await latest();
        return Boolean(input && input.z > .2 && input.fire && input.aim && Math.abs(input.yaw - initialYaw) > .05);
      }).toBe(true);
      await expect.poll(async () => (await fire.boundingBox())?.x).toBeLessThan(attack.x - 8);
      await expect.poll(rifleAmmo).toBeLessThan(ammoAfterTap);
      const yawAfterFireDrag = (await latest())!.yaw;
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [center, { ...view, x: view.x + 90, y: view.y + 14 }, adjustedTrigger],
      });
      await expect.poll(async () => {
        const input = await latest();
        return Boolean(input && input.fire && input.aim && Math.abs(input.yaw - yawAfterFireDrag) > .05);
      }).toBe(true);
    } finally {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    }
    await expect.poll(async () => (await packets()).slice(-3).every(input => input.x === 0 && input.z === 0 && !input.fire)).toBe(true);
    await expect.poll(async () => (await fire.boundingBox())?.x).toBeCloseTo(attack.x, 0);
    const crouch = touchAction(guest, 'crouch');
    await crouch.tap();
    await expect(crouch).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await latest())?.crouch).toBe(true);
    await crouch.tap();
    await expect.poll(async () => (await latest())?.crouch).toBe(false);

    const pistol = guest.locator('[data-weapon-slot="pistol"]');
    const pistolBounds = await pistol.boundingBox();
    if (!pistolBounds) throw new Error('Slot da pistola fora da tela');
    const selectPoint = { x: Math.round(pistolBounds.x + pistolBounds.width / 2), y: Math.round(pistolBounds.y + pistolBounds.height / 2), id: 4 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
    try {
      await expect.poll(async () => {
        const input = await latest();
        return Boolean(input && input.z > .2 && input.aim && input.weapon === 'rifle');
      }).toBe(true);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center, selectPoint] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [selectPoint] });
      await expect(pistol).toHaveAttribute('aria-pressed', 'true');
      await expect(aim).toHaveAttribute('aria-pressed', 'false');
      await expect(guest.locator('#weapon')).toHaveText('Desert Eagle');
      await expect.poll(async () => {
        const input = await latest();
        return Boolean(input && input.z > .2 && !input.aim && input.weapon === 'pistol');
      }).toBe(true);
      await expect.poll(async () => {
        const confirmed = (await state())?.player;
        return Boolean(confirmed && !confirmed.aiming && confirmed.weapon === 'pistol');
      }).toBe(true);
    } finally {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    }
    await aim.tap();
    await expect(guest.locator('#weapon')).toHaveText('Desert Eagle · Mira');
    await aim.tap();
    await screenshot(guest, info, 'hud-mobile');
    await guest.setViewportSize({ width: 667, height: 320 });
    await checkTouchLayout(guest);
    await screenshot(guest, info, 'hud-mobile-paisagem-curta');
    await guest.setViewportSize({ width: 390, height: 844 });
    await expect(guest.locator('#pause-button')).toBeInViewport();
    await guest.setViewportSize({ width: 844, height: 390 });
    await expect(fire).toBeInViewport();
  } finally {
    await touch.close();
  }
});

test('corrida automática e agachamento repetem o dash ao terminar ou pousar', async ({ page: host, browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Este cenário usa emulação móvel do Chromium.');
  const packets = await observeInputs(host);
  await createRoom(host, 'Corrida e dash QA');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const guest = await context.newPage();
    const state = await observeGuestPlayer(guest);
    await guest.goto(new URL('/', host.url()).href);
    await joinRoom(guest, 'Corrida e dash QA');
    await expect(host.locator('#phase')).toHaveText('Em partida', { timeout: 15_000 });
    const run = touchAction(guest, 'run');
    const crouch = touchAction(guest, 'crouch');
    const dashStatus = guest.locator('#dash');
    const polling = { intervals: [20, 40, 80] };
    const groundedRun = async () => {
      const snapshot = await state();
      return Boolean(snapshot?.player.grounded && snapshot.player.running);
    };
    const runningSlide = async () => {
      const snapshot = await state();
      return Boolean(snapshot && snapshot.player.dashUntil > snapshot.time);
    };

    await expect.poll(async () => (await state())?.player.grounded, polling).toBe(true);
    const origin = (await state())!.player;
    await run.tap();
    await expect(run).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(groundedRun, polling).toBe(true);
    await expect.poll(async () => {
      const player = (await state())?.player;
      return player ? Math.hypot(player.x - origin.x, player.z - origin.z) : 0;
    }, polling).toBeGreaterThan(.1);

    await crouch.tap();
    await expect.poll(runningSlide, polling).toBe(true);
    const firstDash = (await state())!.player;
    await crouch.tap();
    await expect.poll(async () => (await state())?.player.dash, polling).toBeGreaterThan(firstDash.dash);
    expect((await state())?.player.dashUntil).toBe(firstDash.dashUntil);
    await expect(dashStatus).toBeVisible({ timeout: 750 });
    await expect.poll(groundedRun, polling).toBe(true);
    await expect.poll(runningSlide, polling).toBe(false);

    await crouch.tap();
    await expect.poll(runningSlide, polling).toBe(true);
    const secondDash = (await state())!;
    expect(secondDash.time - firstDash.dashUntil).toBeLessThan(1);
    await touchAction(guest, 'jump').tap();
    await expect.poll(async () => (await state())?.player.grounded, polling).toBe(false);
    expect((await state())?.player.dashUntil).toBe(0);
    await expect.poll(groundedRun, polling).toBe(true);
    await crouch.tap();
    await expect.poll(runningSlide, polling).toBe(true);
    expect((await state())?.player.dash).toBeGreaterThan(secondDash.player.dash);
    await expect.poll(groundedRun, polling).toBe(true);

    const stick = await guest.locator('#stick').boundingBox();
    if (!stick) throw new Error('Analógico fora da tela');
    const touch = await context.newCDPSession(guest);
    const center = { x: Math.round(stick.x + stick.width / 2), y: Math.round(stick.y + stick.height / 2), id: 1 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
    try {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...center, x: center.x + Math.round(stick.width * .27) }],
      });
      await expect(run).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(async () => {
        const input = (await packets()).at(-1);
        return Boolean(input && !input.run && input.x > .2);
      }, polling).toBe(true);
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect.poll(async () => {
      const recent = (await packets()).slice(-3);
      return recent.length === 3 && recent.every(input => !input.run && input.x === 0 && input.z === 0);
    }, polling).toBe(true);
    await expect(run).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await context.close();
  }
});

test('convidado móvel anda, corre e pula com snapshots irregulares', async ({ page: host, browser, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'A injeção de toque real usa Chrome DevTools Protocol.');
  await observeInputs(host);
  await host.addInitScript(() => {
    type Data = string | Blob | ArrayBuffer | ArrayBufferView<ArrayBuffer>;
    const send = RTCDataChannel.prototype.send as (data: Data) => void;
    RTCDataChannel.prototype.send = function (data: Data) {
      if (this.label !== 'state' || typeof data !== 'string') return send.call(this, data);
      const packet = JSON.parse(data) as { type: string; state?: Snapshot };
      if (packet.type !== 'snapshot' || !packet.state) return send.call(this, data);
      const delay = packet.state.tick % 12 < 4 ? 170 : 35;
      window.setTimeout(() => { if (this.readyState === 'open') send.call(this, data); }, delay);
    };
  });
  await createRoom(host, 'Movimento móvel QA');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const guest = await context.newPage();
    const state = await observeGuestPlayer(guest);
    const frames = await observeGuestMovement(guest);
    await guest.goto(new URL('/', host.url()).href);
    await joinRoom(guest, 'Movimento móvel QA');
    await expect(guest.locator('#phase')).toHaveText('Em partida', { timeout: 15_000 });
    await expect.poll(async () => Boolean((await state())?.player.grounded)).toBe(true);
    await expect.poll(async () => (await frames()).length).toBeGreaterThan(0);
    const origin = (await state())!.player;
    const forward = ({ x, z }: { x: number; z: number }) =>
      (x - origin.x) * Math.sin(origin.yaw) - (z - origin.z) * Math.cos(origin.yaw);
    const distance = async () => forward((await frames()).at(-1) ?? origin);
    const stick = await guest.locator('#stick').boundingBox();
    if (!stick) throw new Error('Analógico fora da tela');
    const touch = await context.newCDPSession(guest);
    const up = { x: Math.round(stick.x + stick.width / 2), y: Math.round(stick.y + stick.height * .19), id: 1 };
    await guest.evaluate(() => (window as unknown as { arenaMovementFrames: unknown[] }).arenaMovementFrames.length = 0);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [up] });
    try {
      await expect.poll(distance).toBeGreaterThan(1);
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const afterWalk = await distance();
    await touchAction(guest, 'run').tap();
    await expect.poll(distance).toBeGreaterThan(afterWalk + .6);
    const beforeJump = (await frames()).length;
    await touchAction(guest, 'jump').tap();
    await expect.poll(async () => Math.max(0, ...(await frames()).slice(beforeJump).map(pose => pose.y - origin.y)))
      .toBeGreaterThan(.3);
    await expect.poll(async () => (await state())?.player.jump ?? 0).toBeGreaterThan(0);
    await expect.poll(async () => Boolean((await state())?.player.grounded)).toBe(true);
    await touchAction(guest, 'run').tap();
    const movement = await frames();
    const reverseFrame = Math.max(0, ...movement.slice(1).map((pose, i) => forward(movement[i]) - forward(pose)));
    await info.attach('movimento-convidado', {
      body: JSON.stringify({ renderedFrames: movement.length, maxReverseDistance: reverseFrame, distance: await distance() }),
      contentType: 'application/json',
    });
    expect(movement.length).toBeGreaterThan(12);
    expect(reverseFrame).toBeLessThan(.14);
  } finally {
    await context.close();
  }
});

test('convidado desktop anda suavemente com anfitrião em outra aba', async ({ page: host, context, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Medição de quadros no Chromium.');
  await host.addInitScript(() => localStorage.setItem('quality', 'low'));
  await host.route('**/packages/game-core/arena.ts*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + `
      const localHostSpawn = { x: 0, y: 0, z: 4, yaw: 0 };
      const localGuestSpawn = { x: .7, y: 0, z: -4, yaw: 0 };
      arena.spawns.splice(0, arena.spawns.length, localHostSpawn, localGuestSpawn, localHostSpawn, localGuestSpawn);
    ` });
  });
  await createRoom(host, 'Duas abas QA');
  const guest = await context.newPage();
  try {
    const frames = await observeGuestMovement(guest);
    const state = await observeGuestPlayer(guest);
    await guest.goto(new URL('/', host.url()).href);
    await joinRoom(guest, 'Duas abas QA');
    await guest.bringToFront();
    await expect(guest.locator('#phase')).toHaveText('Em partida', { timeout: 15_000 });
    await expect.poll(async () => Boolean((await state())?.player.grounded)).toBe(true);
    await guest.locator('#world').focus();
    const origin = (await state())!.player;
    await guest.keyboard.down('KeyW');
    try {
      await expect.poll(async () => (await state())?.player.z ?? origin.z).toBeLessThan(origin.z - 3);
    } finally {
      await guest.keyboard.up('KeyW');
    }
    const walking = (await frames()).filter(pose => pose.z < origin.z - .6 && pose.z > origin.z - 2.8);
    const steps = walking.slice(1).map((pose, i) => ({
      dt: pose.at - walking[i].at, distance: walking[i].z - pose.z,
    })).filter(step => step.dt >= 5 && step.dt < 30);
    const stalledFrames = steps.filter(step => step.distance < .004).length;
    await info.attach('quadros-duas-abas', { body: JSON.stringify({ steps: steps.length, stalledFrames }), contentType: 'application/json' });
    expect(steps.length).toBeGreaterThan(12);
    expect(stalledFrames / steps.length).toBeLessThan(.25);
  } finally {
    await guest.close();
  }
});

test('rajada móvel acumula calor, recuo e dispersão e a mira fecha ao esfriar', async ({ page: host, browser, browserName }, info) => {
  test.setTimeout(75_000);
  test.skip(browserName !== 'chromium', 'A injeção de toque usa o protocolo de depuração do Chromium.');
  await host.addInitScript(() => localStorage.setItem('quality', 'low'));
  await host.route('**/packages/game-core/arena.ts*', async route => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({ response, body: source + `
      const heatHostSpawn = { x: 0, y: 0, z: 4, yaw: 0 };
      const heatGuestSpawn = { x: .7, y: 0, z: -4, yaw: 0 };
      arena.spawns.splice(0, arena.spawns.length, heatHostSpawn, heatGuestSpawn, heatHostSpawn, heatGuestSpawn);
    ` });
  });
  await createRoom(host, 'Rajadas QA');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const guest = await context.newPage();
    const state = await observeGuestPlayer(guest, true);
    await guest.goto(new URL('/', host.url()).href);
    await joinRoom(guest, 'Rajadas QA');
    await expect(guest.locator('#phase')).toHaveText('Em partida', { timeout: 15_000 });
    await guest.bringToFront();
    const crosshair = guest.locator('#crosshair');
    const size = () => crosshair.evaluate(node => node.getBoundingClientRect().width);
    const cold = await size();
    expect((await state())?.player.weaponHeat).toBe(0);
    const attack = await touchAction(guest, 'attack').boundingBox();
    if (!attack) throw new Error('Botão de disparo fora da tela.');
    const trigger = { x: Math.round(attack.x + attack.width / 2), y: Math.round(attack.y + attack.height / 2), id: 1 };
    const cdp = await context.newCDPSession(guest);
    let hot = cold;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [trigger] });
    try {
      await expect.poll(async () => (await state())?.player.recoilPitch).toBe(WEAPON_HANDLING.rifle.maxRecoil);
      await expect.poll(size).toBeGreaterThan(cold + 20);
      hot = await size();
      expect((await state())?.player.weaponHeat).toBe(1);
      await screenshot(guest, info, 'mira-aberta-rajada');
    } finally {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const { player, shots = [] } = (await state())!;
    const rounds = shots.filter(shot => shot.playerId === player.id && shot.weapon === 'rifle');
    expect(rounds.length).toBeGreaterThanOrEqual(9);
    const shotAngles = rounds.map(({ origin, end }) => {
      const x = end!.x - origin!.x;
      const y = end!.y - origin!.y;
      const z = end!.z - origin!.z;
      return { yaw: Math.atan2(x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) };
    });
    expect(shotAngles[0].pitch).toBeCloseTo(0, 5);
    expect(shotAngles[0].yaw).toBeCloseTo(0, 5);
    expect(Math.max(...shotAngles.map(angle => angle.pitch))).toBeGreaterThan(.1);
    expect(shotAngles.slice(4).some(angle => Math.abs(angle.yaw) > .004)).toBe(true);
    expect(rounds.every(round => round.recoilPitch! <= WEAPON_HANDLING.rifle.maxRecoil)).toBe(true);
    await expect.poll(size, { timeout: 7_000 }).toBe(cold);
    await expect.poll(async () => (await state())?.player.recoilPitch).toBe(0);
    await info.attach('calor-e-recuo', {
      contentType: 'application/json',
      body: JSON.stringify({ cold, hot, cooled: await size(), shotAngles, recoilLimit: WEAPON_HANDLING.rifle.maxRecoil }),
    });
    const ammo = guest.locator('#ammo');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [trigger] });
    try {
      await expect(ammo).toHaveText('Recarregando…');
    } finally {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect(ammo).toHaveText(String(WEAPONS.rifle.magazine));

    await guest.locator('[data-weapon-slot="pistol"]').tap();
    await expect(ammo).toHaveText(String(WEAPONS.pistol.magazine));
    for (let remaining = WEAPONS.pistol.magazine - 1; remaining >= 0; remaining--) {
      await expect.poll(async () => {
        const current = await state();
        return Boolean(current && current.time - current.player.lastShot >= WEAPONS.pistol.interval);
      }).toBe(true);
      await touchAction(guest, 'attack').tap();
      await expect(ammo).toHaveText(remaining === 0 ? 'Recarregando…' : String(remaining));
    }
    await expect(ammo).toHaveText(String(WEAPONS.pistol.magazine));
  } finally {
    await context.close();
  }
});

test('sensibilidade da câmera altera o arrasto por toque e persiste após reabrir', async ({ page: host, browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'A injeção de toque usa Chrome DevTools Protocol.');
  await host.setViewportSize({ width: 800, height: 540 });
  const packets = await observeInputs(host);
  await createRoom(host, 'Sensibilidade QA');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const guest = await context.newPage();
    await guest.goto(new URL('/', host.url()).href);
    await joinRoom(guest, 'Sensibilidade QA');
    const touch = await context.newCDPSession(guest);
    const slider = guest.locator('#sensitivity');
    const value = guest.locator('#sensitivity-value');
    const sensitivity = async (key: 'Home' | 'End') => {
      await guest.locator('#pause-button').tap();
      await expect(slider).toBeVisible();
      await slider.press(key);
      const selected = await slider.inputValue();
      const description = await value.textContent();
      expect(description).toBeTruthy();
      await guest.locator('#resume').tap();
      return { selected, description };
    };

    await expect(host.locator('#phase')).toHaveText('Em partida', { timeout: 15_000 });
    await expect.poll(async () => (await packets()).length).toBeGreaterThan(0);
    const drag = async () => {
      const yaw = (await packets()).at(-1)!.yaw;
      const delta = async () => {
        const change = (await packets()).at(-1)!.yaw - yaw;
        return Math.abs(Math.atan2(Math.sin(change), Math.cos(change)));
      };
      const start = { x: 420, y: 155, id: 7 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      try {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ ...start, x: start.x + 56 }],
        });
        await expect.poll(delta).toBeGreaterThan(.01);
        return await delta();
      } finally {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    };

    const minimum = await sensitivity('Home');
    const slowTurn = await drag();
    const maximum = await sensitivity('End');
    const fastTurn = await drag();
    expect(Number(maximum.selected)).toBeGreaterThan(Number(minimum.selected));
    expect(maximum.description).not.toBe(minimum.description);
    expect(fastTurn).toBeGreaterThan(slowTurn * 1.5);

    await createRoom(guest, 'Sensibilidade persistida');
    await guest.locator('#pause-button').tap();
    await expect(slider).toHaveValue(maximum.selected);
  } finally {
    await context.close();
  }
});






