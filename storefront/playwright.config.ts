import { defineConfig, devices } from "@playwright/test";

// Browser tests (spec 10, sections 1 and 2): run them with `pnpm test:e2e` (scripts/e2e.mjs), which
// builds into E2E_DIST_DIR, starts the fixture origin when asked, picks the project and then runs this.
// - "magento": against local Magento; tests/e2e/fixture-origin/ needs the fixture origin and is skipped.
// - "fixture-origin": against tests/fixtures/server.mjs (CI); tests/e2e/magento/ needs Magento.
// scripts/e2e.mjs sets E2E_PORT (a free port unless the caller set one, #159); 3100 when this config
// is run some other way.
const PORT = Number(process.env.E2E_PORT || 3100);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error(`E2E_PORT must be a port number, not "${process.env.E2E_PORT}"`);
}
const E2E_DIST_DIR = ".next-e2e";

const env: Record<string, string> = {};
for (const [name, value] of Object.entries(process.env)) {
  if (value !== undefined) env[name] = value;
}

// The design tests (spec 11, section 5): `pnpm test:design` (scripts/design.mjs) starts the browser
// in the pinned Docker image and passes its endpoint here; without it the project does not run.
const DESIGN_WS_ENDPOINT = process.env.DESIGN_WS_ENDPOINT;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "magento",
      testIgnore: "fixture-origin/**",
      // One worker: these specs share one Magento's fixtures and its cache bridge (a reset in one
      // spec undoes another's price; save-to-page.spec.ts points the bridge at this server), #319.
      workers: 1,
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { executablePath: "/opt/pw-browsers/chromium" },
      },
    },
    {
      name: "fixture-origin",
      testIgnore: "magento/**",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { executablePath: "/opt/pw-browsers/chromium" },
      },
    },
    {
      name: "design",
      testDir: "tests/design",
      outputDir: "test-results/design/artifacts",
      // A board's state is set by each test (viewport, scheme, reduced motion); the browser is the
      // Docker image's, reached through Playwright's tunnel to the host's loopback.
      use: {
        browserName: "chromium",
        deviceScaleFactor: 1,
        ...(DESIGN_WS_ENDPOINT
          ? { connectOptions: { wsEndpoint: DESIGN_WS_ENDPOINT, exposeNetwork: "<loopback>" } }
          : {}),
      },
    },
  ],
  webServer: {
    command: `node_modules/.bin/next start --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    env: { ...env, NEXT_DIST_DIR: E2E_DIST_DIR },
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
