import { defineConfig } from '@playwright/test';

const webPort = Number(process.env.ARENA_TEST_WEB_PORT ?? 55173);
const lobbyPort = Number(process.env.ARENA_TEST_LOBBY_PORT ?? 58787);
const baseURL = 'http://127.0.0.1:' + webPort;
const artifacts = process.env.ARENA_TEST_ARTIFACTS ?? 'artifacts';
const env = { LOBBY_PORT: String(lobbyPort) };
const productionURL = process.env.ARENA_TEST_PRODUCTION_URL;
const browserName = process.env.ARENA_TEST_BROWSER === 'firefox' ? 'firefox' : 'chromium';
const nativeGpu = browserName === 'chromium' && process.platform === 'win32' && process.env.ARENA_TEST_GPU === 'native';
const graphics = nativeGpu ? ['--enable-gpu', '--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: artifacts + '/browser',
  reporter: [['list'], ['json', { outputFile: artifacts + '/playwright.json' }]],
  timeout: 45_000,
  workers: 1,
  use: {
    baseURL: productionURL ?? baseURL,
    browserName,
    channel: nativeGpu ? 'chromium' : undefined,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: browserName === 'chromium' ? { args: graphics } : undefined,
  },
  webServer: productionURL ? undefined : [
    { command: 'npm run lobby', url: 'http://127.0.0.1:' + lobbyPort + '/health', env, reuseExistingServer: false, timeout: 30_000 },
    { command: 'npm run dev:web -- --port ' + webPort + ' --strictPort --bypass-lock', url: baseURL, env, reuseExistingServer: false, timeout: 30_000 },
  ],
});
