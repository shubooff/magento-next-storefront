import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";

import { requiredTestEnv } from "../support/env";

// Spec 02 check 8: with Magento stopped, a URL visited before still resolves (a stale route-cache
// entry) and renders from cache; an unvisited one is a 503 with Retry-After. The shared Magento stack
// is never stopped: a second `next start` of the same build talks to Magento through a forwarder
// this test closes. ROUTE_CACHE_FRESH_SECONDS=2 stands in for the ten minutes of freshness.

// A free port for the second server, so runs in parallel worktrees do not collide (#159).
let base = "";
let forwarder: Server;
let server: ChildProcess;

function startForwarder(upstream: URL): Promise<number> {
  forwarder = createServer(async (incoming, outgoing) => {
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) chunks.push(chunk as Buffer);
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (name !== "host" && name !== "connection" && typeof value === "string") {
        headers.set(name, value);
      }
    }
    try {
      const target = new URL(incoming.url ?? "/", upstream.origin);
      const response = await fetch(target, {
        method: incoming.method,
        headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
        redirect: "manual",
      });
      const body = Buffer.from(await response.arrayBuffer());
      const kept: Record<string, string> = {};
      response.headers.forEach((value, name) => {
        if (
          name !== "content-encoding" &&
          name !== "content-length" &&
          name !== "transfer-encoding"
        ) {
          kept[name] = value;
        }
      });
      outgoing.writeHead(response.status, kept).end(body);
    } catch {
      outgoing.writeHead(502).end();
    }
  });
  return new Promise((resolve) =>
    forwarder.listen(0, "127.0.0.1", () => resolve((forwarder.address() as AddressInfo).port)),
  );
}

function freePort(): Promise<number> {
  const probe = createServer();
  return new Promise((resolve) =>
    probe.listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    }),
  );
}

function stopForwarder(): Promise<void> {
  return new Promise((resolve) => {
    forwarder.close(() => resolve());
    forwarder.closeAllConnections();
  });
}

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    // If its port was taken meanwhile, `next start` exits and something else answers on base.
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`next start exited before it answered on ${base} (port in use?)`);
    }
    try {
      if ((await fetch(base, { redirect: "manual" })).status < 500) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`next start did not answer on ${base}`);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(90_000);
  const upstream = new URL(requiredTestEnv("MAGENTO_GRAPHQL_URL"));
  const port = await startForwarder(upstream);
  const serverPort = await freePort();
  base = `http://localhost:${serverPort}`;
  server = spawn("node_modules/.bin/next", ["start", "--port", String(serverPort)], {
    env: {
      ...process.env,
      NEXT_DIST_DIR: ".next-e2e",
      MAGENTO_GRAPHQL_URL: `http://127.0.0.1:${port}${upstream.pathname}`,
      ROUTE_CACHE_FRESH_SECONDS: "2",
    },
    stdio: "ignore",
  });
  await waitForServer();
});

test.afterAll(async () => {
  server?.kill();
  if (forwarder?.listening) await stopForwarder();
});

test("check 8: a visited URL renders from cache and an unvisited one is a 503", async ({
  page,
}) => {
  const visited = await page.goto(`${base}/e2e-simple`);
  expect(visited?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "E2E Simple" })).toBeVisible();

  await stopForwarder();
  // Longer than the route entry's freshness and the in-process map's lifetime.
  await new Promise((resolve) => setTimeout(resolve, 3_000));

  const again = await page.goto(`${base}/e2e-simple`);
  expect(again?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "E2E Simple" })).toBeVisible();

  const unvisited = await page.request.get(`${base}/e2e-virtual`, { maxRedirects: 0 });
  expect(unvisited.status()).toBe(503);
  expect(unvisited.headers()["retry-after"]).toBeTruthy();
});
