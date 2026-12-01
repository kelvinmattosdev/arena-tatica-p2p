import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

test('descoberta e transporte em duas sessões de navegador isoladas', async ({ browser, baseURL }, info) => {
  await info.attach('motor-navegador', { body: browser.browserType().name() + ' ' + browser.version(), contentType: 'text/plain' });
  const host = await browser.newContext({ viewport: { width: 800, height: 540 } });
  const guest = await browser.newContext({ viewport: { width: 800, height: 540 } });
  const moduleUrl = '/@fs/' + resolve('packages/protocol/src/index.ts').replaceAll('\\', '/');
  const probe = async (context: typeof host) => {
    const page = await context.newPage();
    page.on('console', message => { if (message.type() === 'error') console.warn(message.text()); });
    await page.goto(baseURL + '/');
    return page;
  };
  try {
    const hostPage = await probe(host);
    const guestPage = await probe(guest);
    const roomId = await hostPage.evaluate(async ({ moduleUrl }) => {
      const { LobbyClient, PeerLink } = await import(moduleUrl) as typeof import('../../packages/protocol/src/index');
      const lobby = new LobbyClient(location.origin.replace('http', 'ws') + '/ws');
      await lobby.open();
      const room = await lobby.create('Teste de transporte', 2, { name: 'Soldado Host', color: '#555555' });
      lobby.addEventListener('reservation', async (event) => {
        const { peerId, token } = (event as CustomEvent<import('../../packages/protocol/src/index').Reservation>).detail;
        const link = new PeerLink(lobby, peerId, token, true);
        link.addEventListener('message', (event) => {
          const msg = (event as CustomEvent<{ type: string }>).detail;
          if (msg.type === 'verify') void lobby.confirm(peerId, token).then(() => link.send({ type: 'ready' }));
          if (msg.type === 'ping') link.send({ type: 'pong' }, true);
        });
        await link.start();
      });
      return room.id;
    }, { moduleUrl });
    const result = await guestPage.evaluate(async ({ moduleUrl, roomId }) => {
      const { LobbyClient, PeerLink } = await import(moduleUrl) as typeof import('../../packages/protocol/src/index');
      const lobby = new LobbyClient(location.origin.replace('http', 'ws') + '/ws');
      await lobby.open();
      const rooms = await lobby.list();
      if (!rooms.some(room => room.id === roomId)) throw new Error('A sala não apareceu.');
      const { room, token } = await lobby.join(roomId, { name: 'Soldado Remoto', color: '#666666' });
      const link = new PeerLink(lobby, room.hostId, token, false);
      const receive = (type: string) => new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('Mensagem ausente: ' + type)), 5000);
        const listener = (event: Event) => {
          if ((event as CustomEvent<{ type: string }>).detail.type !== type) return;
          window.clearTimeout(timeout);
          link.removeEventListener('message', listener);
          resolve();
        };
        link.addEventListener('message', listener);
      });
      const ready = receive('ready');
      link.addEventListener('open', () => link.send({ type: 'verify' }), { once: true });
      await link.start();
      await ready;
      const before = (await lobby.list()).find(room => room.id === roomId);
      lobby.close();
      const pong = receive('pong');
      if (!link.send({ type: 'ping' }, true)) throw new Error('Canal de estado indisponível.');
      await pong;
      const transport = await link.connectionType();
      link.close();
      return { players: before?.players, transport };
    }, { moduleUrl, roomId });
    expect(result).toEqual({ players: 2, transport: 'direta' });
  } finally {
    await Promise.all([host.close(), guest.close()]);
  }
});




