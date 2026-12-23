import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { expect } from "@playwright/test";

import { checkSignature, MAX_WEBHOOK_BODY_BYTES, parseWebhookPayload } from "@/lib/cache/webhook";
import type { WebhookPayload } from "@/lib/cache/webhook";

import { requiredTestEnv } from "./env";
import { fixtures } from "./magento";

// Magento's cache bridge (Shubo_NextCache) pointed at a port of the test's own, by the control route
// `cache-bridge/port`: the storefront under test (save-to-page.spec.ts), or a listener that keeps
// what arrives (contract.spec.ts).

/**
 * The worker runs about 50 s of every minute (cron) with a 2 s batching window, so a save usually
 * arrives in 2–14 s; this leaves room for a cron start that comes late.
 */
export const ARRIVES_WITHIN_MS = 45_000;

/**
 * Points the bridge at `port`, waiting for another worktree's run that holds it. Release it with
 * `fixtures.cacheBridgePort(0, port)`.
 */
export async function takeBridge(port: number): Promise<void> {
  await expect(async () => {
    expect(await fixtures.cacheBridgePort(port, 0)).toBe(port);
  }).toPass({ timeout: 200_000, intervals: [5_000] });
  const bridge = await fixtures.cacheBridge();
  expect(bridge.enabled).toBe(true);
  expect(bridge.targets.map((t) => t.code)).toContain("primary");
}

/**
 * Waits until the bridge has nothing pending fan-out (the batching window's rows included) and
 * nothing queued for any target; returns the primary target's last success then.
 */
export async function bridgeIdle(): Promise<string | undefined> {
  let lastSuccess: string | undefined;
  await expect(async () => {
    const status = await fixtures.cacheBridge();
    expect(status.pending).toBe(0);
    for (const target of status.targets) expect(target.queued).toBe(0);
    lastSuccess = status.targets.find((t) => t.code === "primary")?.last_success;
  }).toPass({ timeout: ARRIVES_WITHIN_MS, intervals: [250] });
  return lastSuccess;
}

/** One request of the bridge, read as `/api/revalidate` reads it; `payload` null when it would refuse it. */
export type Delivery = { signature: string; payload: WebhookPayload | null };

/** A server that answers the bridge 200 and keeps what it sends, checked with the storefront's own code. */
export async function startWebhookListener() {
  const secret = requiredTestEnv("REVALIDATE_HMAC_SECRET");
  const deliveries: Delivery[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      const header = (name: string) => String(request.headers[name] ?? "");
      deliveries.push({
        signature: checkSignature(
          body,
          header("x-shubo-timestamp"),
          header("x-shubo-signature"),
          [secret],
          Math.floor(Date.now() / 1000),
        ),
        payload:
          request.url === "/api/revalidate" && body.length <= MAX_WEBHOOK_BODY_BYTES
            ? parseWebhookPayload(body.toString("utf8"), header("x-shubo-delivery"))
            : null,
      });
      response.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
    });
  });
  // On every interface: Magento sends from its container.
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return {
    port: (server.address() as AddressInfo).port,
    deliveries,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
