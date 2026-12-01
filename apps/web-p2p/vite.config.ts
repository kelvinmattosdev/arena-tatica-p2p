import { defineConfig } from 'vite';

const port = Number(process.env.LOBBY_PORT ?? 8787);
const webPort = Number(process.env.WEB_PORT ?? 5185);
const proxy = { '/ws': { target: 'ws://127.0.0.1:' + port, ws: true } };
const deniedFiles = [
  '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
  '**/turnserver.conf',
];

export default defineConfig({
  server: { proxy, port: webPort, strictPort: true, fs: { allow: ['../..'], deny: deniedFiles } },
  preview: { proxy, port: webPort, strictPort: true },
});
