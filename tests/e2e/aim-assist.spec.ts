import { expect, test } from '@playwright/test';
import { arena, BODY, traceAttack, type Snapshot } from '../../packages/game-core/index';

test('a mira móvel puxa para o peito sem zoom e preserva o arrasto manual até a cabeça', async ({ page: host, browser, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'O cenário usa emulação móvel do Chromium.');
  await host.setViewportSize({ width: 800, height: 540 });
  await host.addInitScript(() => localStorage.setItem('quality', 'low'));
  await host.route('**/packages/game-core/arena.ts*', async route => {
    const response = await route.fetch();
    const source = await response.text();
    // Fixa duas posições no corredor central e mantém a simulação e o transporte reais.
    await route.fulfill({ response, body: source + `
      const assistHostSpawn = { x: 0, y: 0, z: 4, yaw: 0 };
      const assistGuestSpawn = { x: .7, y: 0, z: -4, yaw: Math.PI };
      arena.spawns.splice(0, arena.spawns.length, assistHostSpawn, assistGuestSpawn, assistHostSpawn, assistGuestSpawn);
    ` });
  });
  await host.goto('/');
  await host.locator('#nickname').fill('Anfitrião da mira');
  await host.locator('#create-open').click();
  await host.locator('#room-name').fill('Assistência QA');
  await host.locator('#create-form button').click();
  await expect(host.locator('#role')).toHaveText('Host');

  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const guest = await context.newPage();
    await guest.addInitScript(() => {
      const observation = window as typeof window & { aimAssistSnapshot?: Snapshot };
      const connections = new WeakSet<RTCPeerConnection>();
      const setRemoteDescription = RTCPeerConnection.prototype.setRemoteDescription;
      RTCPeerConnection.prototype.setRemoteDescription = function (...args: unknown[]) {
        if (!connections.has(this)) {
          connections.add(this);
          this.addEventListener('datachannel', ({ channel }) => {
            if (channel.label !== 'state') return;
            channel.addEventListener('message', ({ data }) => {
              if (typeof data !== 'string') return;
              const packet = JSON.parse(data) as { type: string; state?: Snapshot };
              if (packet.type === 'snapshot' && packet.state
                && packet.state.tick > (observation.aimAssistSnapshot?.tick ?? -1)) observation.aimAssistSnapshot = packet.state;
            });
          });
        }
        return Reflect.apply(setRemoteDescription, this, args);
      };
    });
    await guest.goto(new URL('/', host.url()).href);
    await guest.locator('#nickname').fill('Convidado da mira');
    await guest.locator('#join-open').tap();
    await guest.locator('#room-search').fill('Assistência QA');
    await guest.locator('.room').filter({ hasText: 'Assistência QA' }).getByRole('button', { name: 'Entrar' }).tap();

    const snapshot = () => guest.evaluate(() => (window as Window & { aimAssistSnapshot?: Snapshot }).aimAssistSnapshot);
    await expect.poll(async () => {
      const state = await snapshot();
      return state?.phase === 'playing' && state.players.every(player => player.protectedUntil <= state.time);
    }, { timeout: 15_000 }).toBe(true);
    const initial = await snapshot();
    const desktop = initial?.players.find(player => player.name === 'Anfitrião da mira');
    const mobile = initial?.players.find(player => player.name === 'Convidado da mira');
    if (!desktop || !mobile) throw new Error('A partida não publicou as posições da dupla.');
    expect(traceAttack(desktop, [mobile], arena).target).toBeUndefined();
    expect(traceAttack({ ...mobile, yaw: Math.PI, pitch: 0 }, [desktop], arena).target).toBeUndefined();

    await host.bringToFront();
    await host.mouse.move(400, 270);
    await host.mouse.down({ button: 'right' });
    try {
      await expect(host.locator('#weapon')).toHaveText('AK47 · Mira');
      const tick = (await snapshot())!.tick;
      await expect.poll(async () => (await snapshot())?.tick).toBeGreaterThanOrEqual(tick + 10);
      const current = (await snapshot())!.players.find(player => player.id === desktop.id);
      expect(current).toMatchObject({ yaw: desktop.yaw, pitch: desktop.pitch, aiming: true });
    } finally {
      await host.mouse.up({ button: 'right' });
    }
    const hadPointerLock = await host.evaluate(() => {
      if (!document.pointerLockElement) return false;
      document.exitPointerLock();
      return true;
    });
    if (hadPointerLock) {
      await expect(host.locator('#pause')).toBeVisible();
      await host.locator('#resume').click();
    }

    await guest.bringToFront();
    await expect(guest.locator('#weapon')).toHaveText('AK47');
    await expect.poll(async () => {
      const current = (await snapshot())?.players.find(player => player.id === mobile.id);
      return current && traceAttack(current, [desktop], arena).region;
    }).toBe('body');
    const passive = (await snapshot())!.players.find(player => player.id === mobile.id)!;
    expect(passive.aiming).toBe(false);
    expect(passive.pitch).toBeLessThan(-.024);

    await guest.locator('#touch-actions [data-touch-action="aim"]').tap();
    await expect(guest.locator('#weapon')).toHaveText('AK47 · Mira');
    await expect.poll(async () => {
      const current = (await snapshot())?.players.find(player => player.id === mobile.id);
      return current && traceAttack(current, [desktop], arena).target?.id;
    }).toBe(desktop.id);
    const settled = (await snapshot())!.players.find(player => player.id === mobile.id)!;
    const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
    const moveHost = (type: 'keydown' | 'keyup') => host.locator('#world').evaluate((world, eventType) => {
      // Controls recebe o mesmo evento sem tirar o foco da mira móvel.
      world.dispatchEvent(new KeyboardEvent(eventType, { bubbles: true, code: 'KeyA', key: 'a' }));
    }, type);
    let movement: { offset: number; yawChange: number; errorReduction: number } | undefined;
    await moveHost('keydown');
    try {
      await expect.poll(async () => {
        const players = (await snapshot())?.players;
        const target = players?.find(player => player.id === desktop.id);
        const aiming = players?.find(player => player.id === mobile.id);
        if (!target || !aiming?.aiming) return false;
        const offset = desktop.x - target.x;
        const yawChange = wrapAngle(aiming.yaw - settled.yaw);
        const targetYaw = Math.atan2(target.x - aiming.x, aiming.z - target.z);
        const errorReduction = Math.abs(wrapAngle(targetYaw - settled.yaw)) - Math.abs(wrapAngle(targetYaw - aiming.yaw));
        movement = { offset, yawChange, errorReduction };
        return offset >= .25 && yawChange > .015 && errorReduction > .01;
      }, { intervals: [30, 50, 100] }).toBe(true);
    } finally {
      await moveHost('keyup');
    }

    await expect.poll(async () => {
      const players = (await snapshot())?.players;
      const shooter = players?.find(player => player.id === mobile.id);
      const target = players?.find(player => player.id === desktop.id);
      return Boolean(shooter && target && traceAttack(shooter, [target], arena).region === 'body');
    }).toBe(true);
    const beforeLift = (await snapshot())!;
    const shooter = beforeLift.players.find(player => player.id === mobile.id)!;
    const target = beforeLift.players.find(player => player.id === desktop.id)!;
    const distance = Math.hypot(target.x - shooter.x, target.z - shooter.z);
    const headPitch = Math.atan2(target.y + 1.59 - shooter.y - BODY.eye, distance);
    const lift = Math.round((headPitch - shooter.pitch) / .0045);
    expect(lift).toBeGreaterThan(5);
    const touch = await context.newCDPSession(guest);
    const start = { x: 465, y: 207, id: 1 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    try {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ ...start, y: start.y - lift }],
      });
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    let headTick = -1;
    await expect.poll(async () => {
      const state = await snapshot();
      const shooter = state?.players.find(player => player.id === mobile.id);
      const target = state?.players.find(player => player.id === desktop.id);
      if (!state || !shooter || !target || traceAttack(shooter, [target], arena).region !== 'head') {
        headTick = -1;
        return false;
      }
      if (headTick < 0) headTick = state.tick;
      return state.tick - headTick >= 12;
    }, { intervals: [25, 50, 80] }).toBe(true);
    await info.attach('mira-compensada', {
      body: JSON.stringify({ passive, settled, movement, lift, headTick }),
      contentType: 'application/json',
    });
  } finally {
    await context.close();
  }
});
