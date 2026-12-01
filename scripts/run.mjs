import { spawn } from 'node:child_process';

const production = process.argv[2] === 'production';
const children = [
  spawn(process.execPath, ['--env-file-if-exists=.env', ...(production ? ['dist/lobby.mjs'] : ['--import', 'tsx', 'apps/lobby/src/server.ts'])], { stdio: 'inherit' }),
  spawn(process.execPath, ['--env-file-if-exists=.env', 'node_modules/vite/bin/vite.js', ...(production ? ['preview'] : []), 'apps/web-p2p', '--host', '0.0.0.0'], { stdio: 'inherit' }),
];
let shuttingDown = false;
function stop(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
for (const child of children) child.on('exit', code => stop(code ?? 1));
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

