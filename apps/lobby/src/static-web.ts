import { createReadStream, statSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json'],
  ['.png', 'image/png'],
]);

export function staticWeb(directory: string) {
  const root = resolve(directory);
  if (!statSync(join(root, 'index.html'), { throwIfNoEntry: false })?.isFile()) {
    throw new Error('LOBBY_STATIC_DIR deve apontar para o build web com index.html.');
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(404).end();
    const [pathname] = (req.url ?? '').split('?', 1);
    const asset = pathname === '/' ? '/index.html' : pathname;
    const publicFile = /^\/(assets|icons)\/[\w-]+\.[\w]+$/.test(asset);
    const contentType = contentTypes.get(extname(asset));
    if (!contentType || (!publicFile && asset !== '/index.html' && asset !== '/app.webmanifest')) {
      return res.writeHead(404).end();
    }

    const file = join(root, asset);
    const info = await stat(file).catch(() => undefined);
    if (!info?.isFile()) return res.writeHead(404).end();

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': info.size,
      'Cache-Control': asset.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(file), res).catch(() => res.destroy());
  };
}
