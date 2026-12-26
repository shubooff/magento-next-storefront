// The one browser for references and tests (spec 11, section 3.1): Chromium in the Playwright
// Docker image pinned by digest in design/manifest.ts. Only the browser runs in the container
// (`playwright run-server`); the runner stays on the host and connects with
// `exposeNetwork: "<loopback>"`, so the remote browser reaches the host's localhost through
// Playwright's own tunnel. The container runs the host's own playwright-core (mounted read-only),
// so it needs no network, and it is removed when the script exits, also on Ctrl+C.

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DESIGN_IMAGE } from "../../design/manifest.ts";
import { onStop } from "../process-group.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
// pnpm keeps playwright-core inside @playwright/test's dependencies, so it is resolved from there.
const PLAYWRIGHT_TEST = require.resolve("@playwright/test/package.json");
const PLAYWRIGHT = createRequire(PLAYWRIGHT_TEST).resolve("playwright/package.json");
const PLAYWRIGHT_CORE = path.dirname(
  createRequire(PLAYWRIGHT).resolve("playwright-core/package.json"),
);

export { EXPOSE_NETWORK, connectOptions } from "./common.mjs";
import { connectOptions } from "./common.mjs";

function docker(args, options = {}) {
  const result = spawnSync("docker", args, { encoding: "utf8", ...options });
  if (result.error) throw new Error(`docker ${args[0]}: ${result.error.message}`);
  return result;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** The version of Chromium the installed Playwright drives (browsers.json). */
export function expectedChromiumVersion() {
  const browsers = require(path.join(PLAYWRIGHT_CORE, "browsers.json")).browsers;
  return browsers.find((browser) => browser.name === "chromium").browserVersion;
}

/** Fails unless the image tag's Playwright version is the one in package.json. */
export function checkImageVersion() {
  const own = require(PLAYWRIGHT_TEST).version;
  const tag = /playwright:v([\d.]+)-/.exec(DESIGN_IMAGE)?.[1];
  if (tag !== own) {
    throw new Error(
      `design/manifest.ts pins Playwright ${tag}'s image; @playwright/test is ${own}`,
    );
  }
  if (!/@sha256:[0-9a-f]{64}$/.test(DESIGN_IMAGE)) {
    throw new Error("design/manifest.ts must pin the image by digest (…@sha256:…)");
  }
}

let running = null;

function stopContainer() {
  if (!running) return;
  docker(["rm", "-f", running], { stdio: "ignore" });
  running = null;
}

let handlersInstalled = false;

/** Removes the container on exit and on a stop signal, after the child groups (#372). */
function installHandlers() {
  if (handlersInstalled) return;
  handlersInstalled = true;
  onStop(stopContainer);
}

/**
 * Starts the browser container and resolves to its WebSocket endpoint once it accepts
 * connections. The container is named after the worktree and port, so parallel worktrees do not
 * collide.
 */
export async function startDockerBrowser() {
  checkImageVersion();
  installHandlers();
  const port = await freePort();
  const worktree = path.basename(path.resolve(APP, "..")).replace(/[^a-zA-Z0-9_.-]/g, "-");
  const name = `m2-design-${worktree}-${port}`.toLowerCase();
  const inspect = docker(["image", "inspect", DESIGN_IMAGE], { stdio: "ignore" });
  if (inspect.status !== 0) {
    throw new Error(
      `the image is not pulled; run once (a heavy job, about 150 s): docker pull ${DESIGN_IMAGE}`,
    );
  }
  const started = docker([
    "run",
    "--rm",
    "-d",
    "--ipc=host",
    "--init",
    "--name",
    name,
    "-p",
    `127.0.0.1:${port}:3000`,
    "-v",
    `${PLAYWRIGHT_CORE}:/playwright-core:ro`,
    DESIGN_IMAGE,
    "node",
    "/playwright-core/cli.js",
    "run-server",
    "--port",
    "3000",
    "--host",
    "0.0.0.0",
    // Lets a client launch its browser with the flags of connectOptions(); the port is published on 127.0.0.1 only.
    "--unsafe",
  ]);
  if (started.status !== 0) throw new Error(`docker run failed: ${started.stderr.trim()}`);
  running = name;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const logs = docker(["logs", name]);
    if (/Listening on/.test(logs.stdout + logs.stderr)) {
      return { wsEndpoint: `ws://127.0.0.1:${port}/`, container: name, stop: stopContainer };
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  stopContainer();
  throw new Error("the browser container did not start within 30 s");
}

/**
 * Checks that a connected browser is the pinned image's Chromium on Linux, never the host's: the
 * container was started from the digest, and the browser reports the version and platform.
 */
export async function assertDockerBrowser(browser) {
  const expected = expectedChromiumVersion();
  if (browser.version() !== expected) {
    throw new Error(`connected to Chromium ${browser.version()}, expected ${expected}`);
  }
  const page = await browser.newPage();
  try {
    const platform = await page.evaluate(() => navigator.userAgent);
    if (!/Linux/.test(platform)) {
      throw new Error(`the browser is not the Linux container's (${platform})`);
    }
  } finally {
    await page.close();
  }
}

/** Connects Playwright's Chromium to the container. */
export async function connectDockerBrowser(chromium, wsEndpoint, options = {}) {
  const browser = await chromium.connect(wsEndpoint, connectOptions(options));
  await assertDockerBrowser(browser);
  return browser;
}
