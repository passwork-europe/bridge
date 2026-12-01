// SPDX-License-Identifier: AGPL-3.0-only
import { defineConfig, devices, type ReporterDescription } from '@playwright/test';

/**
 * End-to-end tests run against the real stack: the built web app served by
 * the Node server. `npm run build` first. CHROME_PATH lets CI or a dev box
 * point at a locally installed Chromium instead of downloading one.
 *
 * E2E_FONT_HINTING draws the text as another machine does (--font-render-hinting). With `none` the letters keep their own widths, as
 * a Mac, a phone and a machine whose fonts are not hinted draw them: the pipeline runs so (bitbucket-pipelines.yml). With `full` every
 * letter is as wide as a whole number of pixels, and a line of words comes out up to 5% wider: the pipeline's image draws so when it
 * is left to itself. A test that passes on one and fails on the other holds a line of words to a fit it has by a few points.
 * `CHROME_PATH=<chrome-headless-shell> E2E_FONT_HINTING=full` runs the tests here with whole pixels. The switch is the headless
 * shell's own: the full browser does not read it.
 */
const PORT = Number(process.env.E2E_PORT ?? 8099);
const executablePath = process.env.CHROME_PATH;
const hinting = process.env.E2E_FONT_HINTING;

function reporters(): ReporterDescription[] {
  return process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']];
}

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  // In CI Playwright takes half of the host's cores, which a container with a few gigabytes of memory cannot carry (a pipeline
  // that dies there leaves no report): two workers by default (E2E_WORKERS raises it on the 2x runners). The list reporter prints every test to the build
  // log, which Bitbucket shows; the GitHub reporter's annotations mean nothing there.
  ...(process.env.CI ? { workers: Number(process.env.E2E_WORKERS) || 2 } : {}),
  reporter: reporters(),
  use: {
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    trace: 'retain-on-failure',
    permissions: ['clipboard-read', 'clipboard-write'],
    launchOptions: { ...(executablePath ? { executablePath } : {}), ...(hinting ? { args: [`--font-render-hinting=${hinting}`] } : {}) },
  },
  webServer: {
    command: `node ../server/dist/main.js`,
    url: `http://127.0.0.1:${String(PORT)}/api/health`,
    reuseExistingServer: false,
    // BRIDGE_TRUST_PROXY: the server reads a page's address from X-Forwarded-For, so a test can give its pages a network of their own
    // (e2e/network.ts); a page that sends no such header keeps 127.0.0.1
    env: { BRIDGE_PORT: String(PORT), BRIDGE_HOST: '127.0.0.1', BRIDGE_PUBLIC_DIR: 'dist', BRIDGE_LOG_LEVEL: 'warn', BRIDGE_RATE_LIMIT_PER_MINUTE: '10000', BRIDGE_CREATE_RATE_LIMIT_PER_MINUTE: '10000', BRIDGE_TRUST_PROXY: '1', BRIDGE_OFFICIAL_INSTANCE: '1' },
    timeout: 30_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { ...devices['iPad Mini'], browserName: 'chromium' } },
    { name: 'mobile', use: { ...devices['iPhone 14 Pro'], browserName: 'chromium' } },
  ],
});
