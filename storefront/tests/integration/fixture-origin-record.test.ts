import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The fixture origin's record mode (#201, D-076): a record run merges into the existing recordings,
// and POST /__fixtures/finish refreshes those the run did not ask for. Runs tests/fixtures/server.mjs
// as a child process in front of a fake upstream.

const SERVER = path.join(import.meta.dirname, "../fixtures/server.mjs");

function sha256(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

// The same as server.mjs's canonical() and recordingPath(); importing the module would parse
// Vitest's own arguments.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(object[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function recordingPath(operationName: string, variables: unknown) {
  const key = sha256(canonical({ store: "default", currency: "USD", variables })).slice(0, 16);
  return path.join(operationName, `${key}.json`);
}

const PRODUCT =
  "query Product($sku: String!) { products(filter: { sku: { eq: $sku } }) { total_count } }";
const OLD_PRODUCT = "query Product($sku: String!) { products { total_count } }";

/** Magento 2.4.9's error for a CMS block it does not show in the store (`cmsBlocks`). */
const NO_SUCH_ENTITY = (sku: string) => ({
  message: `The CMS block with the "${sku}" ID doesn't exist.`,
  locations: [{ line: 1, column: 3 }],
  path: ["products"],
  extensions: { category: "graphql-no-such-entity" },
});

let dir: string;
let upstream: Server;
let upstreamUrl: string;
let origin: ChildProcess;
let originUrl: string;
/** SKUs the fake upstream answers with errors[]. */
let failing: Set<string>;
/** SKUs the fake upstream answers with 503, as a cold Varnish might. */
let down: Set<string>;
/** SKUs the fake upstream answers as Magento answers a missing or disabled CMS block. */
let missing: Set<string>;
/** SKUs the fake upstream answers with a no-such-entity error and another one. */
let mixed: Set<string>;
const seen: { method: string; query: string; sku: string }[] = [];

function writeOld(operationName: string, variables: { sku: string }, query: string) {
  const file = path.join(dir, recordingPath(operationName, variables));
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({
      operationName,
      store: "default",
      currency: "USD",
      variables,
      documentHash: sha256(query).slice(0, 16),
      response: { data: { old: true } },
    }),
  );
  return file;
}

function readRecording(file: string) {
  return JSON.parse(readFileSync(file, "utf8"));
}

async function startOrigin() {
  origin = spawn(process.execPath, [SERVER, "--port", "0", "--dir", dir, "--record"], {
    env: { ...process.env, FIXTURES_UPSTREAM: upstreamUrl, ORIGIN_SECRET: "" },
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  const port = await new Promise<number>((resolve, reject) => {
    origin.once("message", (message) => resolve((message as { port: number }).port));
    origin.once("exit", () => reject(new Error("the fixture origin exited")));
  });
  originUrl = `http://127.0.0.1:${port}`;
}

async function ask(sku: string) {
  const url = new URL(`${originUrl}/graphql`);
  url.searchParams.set("query", PRODUCT);
  url.searchParams.set("variables", JSON.stringify({ sku }));
  url.searchParams.set("operationName", "Product");
  const response = await fetch(url, { headers: { Store: "default", "Content-Currency": "USD" } });
  expect(response.status).toBe(200);
}

async function finish(prune = false) {
  const response = await fetch(`${originUrl}/__fixtures/finish${prune ? "?prune=1" : ""}`, {
    method: "POST",
  });
  expect(response.status).toBe(200);
  return response.json();
}

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "fixture-origin-"));
  failing = new Set();
  down = new Set();
  missing = new Set();
  mixed = new Set();
  seen.length = 0;
  upstream = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://upstream");
    let body = "";
    for await (const chunk of request) body += chunk;
    const sent =
      request.method === "POST"
        ? (JSON.parse(body || "{}") as { query?: string; variables?: { sku?: string } })
        : {
            query: url.searchParams.get("query") ?? "",
            variables: JSON.parse(url.searchParams.get("variables") ?? "{}"),
          };
    const query = sent.query ?? "";
    const sku = sent.variables?.sku ?? "";
    seen.push({ method: request.method ?? "", query, sku });
    if (down.has(sku)) {
      response.writeHead(503);
      response.end("unavailable");
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify(
        failing.has(sku)
          ? { errors: [{ message: "no" }], data: null }
          : mixed.has(sku)
            ? { errors: [NO_SUCH_ENTITY(sku), { message: "no" }], data: { products: null } }
            : missing.has(sku)
              ? { errors: [NO_SUCH_ENTITY(sku)], data: { products: null } }
              : { data: { products: { sku, store: request.headers.store } } },
      ),
    );
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const address = upstream.address();
  upstreamUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/graphql`;
  await startOrigin();
});

afterEach(async () => {
  origin.kill();
  await new Promise((resolve) => upstream.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

describe("fixture origin, record mode", () => {
  it("keeps a recording the run did not ask for and refreshes it with the run's document", async () => {
    const prefetched = writeOld("Product", { sku: "PREFETCHED" }, OLD_PRODUCT);
    await ask("VISITED");

    const summary = await finish();

    expect(summary.written).toEqual([recordingPath("Product", { sku: "VISITED" })]);
    expect(summary.refreshed).toEqual([recordingPath("Product", { sku: "PREFETCHED" })]);
    expect(summary.kept).toEqual([]);
    const recording = readRecording(prefetched);
    expect(recording.documentHash).toBe(sha256(PRODUCT).slice(0, 16));
    expect(recording.response).toEqual({
      data: { products: { sku: "PREFETCHED", store: "default" } },
    });
    // Sent the way the storefront sent the operation: GET, with the run's document.
    expect(seen.at(-1)).toEqual({ method: "GET", query: PRODUCT, sku: "PREFETCHED" });
  });

  it("keeps what it cannot refresh, and --prune removes it", async () => {
    const unsent = writeOld("Navigation", { sku: "ANY" }, "query Navigation { a }");
    const refused = writeOld("Product", { sku: "GONE" }, PRODUCT);
    failing.add("GONE");
    await ask("VISITED");

    const kept = await finish();
    expect(kept.kept.map((k: { file: string }) => k.file).sort()).toEqual(
      [
        recordingPath("Navigation", { sku: "ANY" }),
        recordingPath("Product", { sku: "GONE" }),
      ].sort(),
    );
    expect(kept.removed).toEqual([]);
    expect(readRecording(refused).response).toEqual({ data: { old: true } });

    const pruned = await finish(true);
    expect(pruned.removed).toHaveLength(2);
    expect(existsSync(unsent)).toBe(false);
    expect(existsSync(refused)).toBe(false);
    expect(existsSync(path.join(dir, recordingPath("Product", { sku: "VISITED" })))).toBe(true);
  });

  // #281: Magento answers a missing or disabled CMS block with a 200 and only a no-such-entity
  // error, which the storefront reads as no block; it is an answer, recorded and refreshed as one.
  it("records a 200 whose only errors say the entity does not exist, and keeps it on refresh", async () => {
    missing.add("DISABLED");
    await ask("DISABLED");
    const file = path.join(dir, recordingPath("Product", { sku: "DISABLED" }));
    expect(readRecording(file).response).toEqual({
      errors: [NO_SUCH_ENTITY("DISABLED")],
      data: { products: null },
    });

    // A second run does not ask for it: the refresh rewrites it, and prune leaves it.
    origin.kill();
    await startOrigin();
    await ask("VISITED");
    const summary = await finish(true);
    expect(summary.refreshed).toEqual([recordingPath("Product", { sku: "DISABLED" })]);
    expect(summary.removed).toEqual([]);
    expect(existsSync(file)).toBe(true);
  });

  it("keeps a recording with data when its refresh answers no-such-entity", async () => {
    const switchedOff = writeOld("Product", { sku: "SWITCHED-OFF" }, PRODUCT);
    missing.add("SWITCHED-OFF");
    await ask("VISITED");

    const summary = await finish(true);

    expect(summary.refreshed).toEqual([]);
    expect(summary.removed).toEqual([]);
    expect(summary.kept).toEqual([
      {
        file: recordingPath("Product", { sku: "SWITCHED-OFF" }),
        reason: "Magento answers that it does not exist; the recording with data is kept",
      },
    ]);
    expect(readRecording(switchedOff).response).toEqual({ data: { old: true } });
  });

  it("refuses an answer that mixes no-such-entity with another error, and prune removes it", async () => {
    mixed.add("MIXED");
    await ask("MIXED");
    const file = path.join(dir, recordingPath("Product", { sku: "MIXED" }));
    expect(existsSync(file)).toBe(false);

    const old = writeOld("Product", { sku: "MIXED" }, PRODUCT);
    const summary = await finish(true);
    expect(summary.removed).toEqual([
      {
        file: recordingPath("Product", { sku: "MIXED" }),
        reason: "Magento answers it with errors",
      },
    ]);
    expect(existsSync(old)).toBe(false);
  });

  it("never records a mutation's no-such-entity answer", async () => {
    missing.add("INACTIVE-CART");
    const response = await fetch(`${originUrl}/graphql`, {
      method: "POST",
      headers: { "content-type": "application/json", Store: "default", "Content-Currency": "USD" },
      body: JSON.stringify({
        query: "mutation AddToCart($sku: String!) { a }",
        variables: { sku: "INACTIVE-CART" },
      }),
    });
    expect(response.status).toBe(200);
    expect(existsSync(path.join(dir, recordingPath("AddToCart", { sku: "INACTIVE-CART" })))).toBe(
      false,
    );
  });

  it("never sends a mutation again", async () => {
    writeOld("AddToCart", { sku: "X" }, "mutation AddToCart { a }");
    const response = await fetch(`${originUrl}/graphql`, {
      method: "POST",
      headers: { "content-type": "application/json", Store: "default", "Content-Currency": "USD" },
      body: JSON.stringify({
        query: "mutation AddToCart($sku: String!) { a }",
        variables: { sku: "Y" },
      }),
    });
    expect(response.status).toBe(200);
    const before = seen.length;

    const summary = await finish();

    expect(seen.length).toBe(before);
    expect(summary.kept).toEqual([
      { file: recordingPath("AddToCart", { sku: "X" }), reason: "a mutation is never sent again" },
    ]);
  });

  it("keeps a recording an outage kept from being refreshed, even with prune", async () => {
    const unlucky = writeOld("Product", { sku: "UNLUCKY" }, PRODUCT);
    down.add("UNLUCKY");
    await ask("VISITED");

    const summary = await finish(true);

    expect(summary.removed).toEqual([]);
    expect(summary.kept).toEqual([
      { file: recordingPath("Product", { sku: "UNLUCKY" }), reason: "upstream answered 503" },
    ]);
    expect(existsSync(unlucky)).toBe(true);
  });

  it("counts an operation as sent when an injection answered it", async () => {
    const prefetched = writeOld("Product", { sku: "PREFETCHED" }, OLD_PRODUCT);
    await fetch(`${originUrl}/__fixtures/inject?operation=Product&times=1`, { method: "POST" });
    await ask("VISITED");

    const summary = await finish(true);

    expect(summary.written).toEqual([]);
    expect(summary.refreshed).toEqual([recordingPath("Product", { sku: "PREFETCHED" })]);
    expect(readRecording(prefetched).documentHash).toBe(sha256(PRODUCT).slice(0, 16));
  });

  it("never sends an anonymous mutation again", async () => {
    writeOld("anonymous", { sku: "X" }, "mutation ($sku: String!) { a }");
    await fetch(`${originUrl}/graphql`, {
      method: "POST",
      headers: { "content-type": "application/json", Store: "default", "Content-Currency": "USD" },
      body: JSON.stringify({
        query: "# add\nmutation ($sku: String!) { a }",
        variables: { sku: "Y" },
      }),
    });
    const before = seen.length;

    const summary = await finish(true);

    expect(seen.length).toBe(before);
    expect(summary.removed).toEqual([]);
    expect(summary.kept).toEqual([
      { file: recordingPath("anonymous", { sku: "X" }), reason: "a mutation is never sent again" },
    ]);
  });
});
