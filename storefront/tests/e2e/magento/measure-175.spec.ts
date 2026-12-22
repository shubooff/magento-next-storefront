import { execFile, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { expect, test } from "@playwright/test";

import { requiredTestEnv } from "../support/env";

// Temporary (#175): measures, does not check. It goes before the pull request is final. It fails on
// purpose at the end, because only a failure's message reaches the job's log.
//
// Every probe Varnish makes is read from its own log, with its duration. "as is" runs the committed
// VCL; "uncut" the same VCL with a probe timeout of 60 s, so a slow answer shows its real length.

const run = promisify(execFile);
const MAGENTO = path.join(process.cwd(), "../magento");
const compose = (...args: string[]) =>
  run(path.join(MAGENTO, "cli/docker/compose"), args, { maxBuffer: 16 * 1024 * 1024 });
const magento = (...args: string[]) =>
  run(path.join(MAGENTO, "cli/docker/magento"), args, { maxBuffer: 16 * 1024 * 1024 });
const varnishadm = async (...args: string[]) =>
  (await compose("exec", "-T", "-u", "root", "varnish", "varnishadm", ...args)).stdout.trim();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Probe = {
  at: number;
  vcl: string;
  went: string;
  state: string;
  good: number;
  took: number;
  answer: string;
};
const probes: Probe[] = [];

function watchProbes() {
  const child = spawn(path.join(MAGENTO, "cli/docker/compose"), [
    "exec",
    "-T",
    "-u",
    "root",
    "varnish",
    "varnishlog",
    "-g",
    "raw",
    "-i",
    "Backend_health",
  ]);
  let rest = "";
  child.stdout.on("data", (chunk: Buffer) => {
    const lines = (rest + chunk.toString()).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const m = line.match(
        /Backend_health\s+-\s+(\S+) (Went|Still) (sick|healthy) \S+ (\d+) \d+ \d+ ([\d.]+) [\d.]+ "(.*)"/,
      );
      if (m)
        probes.push({
          at: Date.now(),
          vcl: String(m[1]) === "default" ? "boot" : String(m[1]),
          went: String(m[2]),
          state: String(m[3]),
          good: Number(m[4]),
          took: Number(m[5]),
          answer: String(m[6]),
        });
    }
  });
  child.stderr.on("data", (chunk: Buffer) => say(`varnishlog: ${chunk.toString().slice(0, 200)}`));
  child.on("exit", (code) => code && say(`varnishlog ended with ${code}`));
  return child;
}

/** The committed VCL, whose probe no longer refuses a fetch: fetches use a backend without one. */
async function loadSplit() {
  const source = readFileSync(path.join(MAGENTO, "docker/varnish/default.vcl"), "utf8");
  // The log names a probe by its backend alone, so the probed backend has the VCL's name.
  const changed = source.replace("backend default {", "backend split {").replace(
    "sub vcl_recv {",
    `backend unprobed {
    .host = "web";
    .port = "8080";
    .first_byte_timeout = 600s;
}

sub vcl_backend_fetch {
    set bereq.backend = unprobed;
}

sub vcl_recv {`,
  );
  const child = compose(
    "exec",
    "-T",
    "-u",
    "root",
    "varnish",
    "sh",
    "-c",
    "cat > /tmp/split.vcl && chmod 644 /tmp/split.vcl",
  );
  child.child.stdin?.end(changed);
  await child;
  await varnishadm("vcl.load", "split", "/tmp/split.vcl", "warm");
}

/** Makes `vcl` the active one, and its probe the only one that runs, as on a server. */
async function only(vcl: string) {
  await varnishadm("vcl.state", vcl, "warm");
  await varnishadm("vcl.use", vcl);
  for (const other of ["boot", "split"])
    if (other !== vcl) await varnishadm("vcl.state", other, "cold");
}

let unique = 0;
/** One product query no cache holds, as GET or POST: its status, time and who answered an error. */
async function shopper(post: boolean, giveUp = 120_000) {
  const query = `{ u${Date.now()}_${unique++}: products(search: "shirt", pageSize: 12) { items { sku name price_range { minimum_price { final_price { value } } } } } }`;
  const url = requiredTestEnv("MAGENTO_GRAPHQL_URL");
  const headers = {
    Store: "default",
    "Content-Type": "application/json",
    "X-Origin-Secret": requiredTestEnv("ORIGIN_SECRET"),
  };
  const start = Date.now();
  try {
    const response = await (post
      ? fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ query }),
          signal: AbortSignal.timeout(giveUp),
        })
      : fetch(`${url}?query=${encodeURIComponent(query)}`, {
          headers,
          signal: AbortSignal.timeout(giveUp),
        }));
    const body = await response.text();
    const kind =
      response.status === 200
        ? body.includes('"errors"')
          ? "200 with errors"
          : "200"
        : `${response.status}${body.includes("Backend fetch failed") ? " Varnish: backend fetch failed" : ""}`;
    return { ms: Date.now() - start, kind };
  } catch (error) {
    return { ms: Date.now() - start, kind: String(error).slice(0, 80) };
  }
}

const seconds = (n: number) => n.toFixed(2);

const rows: string[] = [];
const say = (line: string) => {
  rows.push(line);
  console.log(`M175 ${line}`);
};

/** `ms` of load from `clients` shoppers while `cleans` runs every 10 s. */
async function phase(name: string, vcl: string, cleans: string[][], ms: number, clients = 8) {
  const ready = Date.now();
  await only(vcl);
  for (let i = 0; i < 30; i++) {
    const last = probes.findLast((p) => p.vcl === vcl && p.at > ready);
    if (last && last.state === "healthy" && last.good >= 9) break;
    if (i === 29) say(`${vcl} never got healthy: ${JSON.stringify(last)}`);
    await sleep(2000);
  }
  const start = Date.now();
  const end = start + ms;
  const kinds: Record<string, number> = {};
  const times: number[] = [];
  const bad: number[] = [];
  const load = Array.from({ length: clients }, async (_, i) => {
    while (Date.now() < end) {
      const answer = await shopper(i % 2 === 0);
      kinds[answer.kind] = (kinds[answer.kind] ?? 0) + 1;
      times.push(answer.ms);
      if (!answer.kind.startsWith("200")) {
        bad.push(Math.round((Date.now() - start) / 1000));
        await sleep(200);
      }
    }
  });
  const cleaned: string[] = [];
  const cleaning = (async () => {
    for (let i = 0; cleans.length > 0 && Date.now() < end - 5000; i++) {
      const next = start + 3000 + i * 10_000;
      await sleep(Math.max(0, next - Date.now()));
      const from = Date.now();
      await magento(...(cleans[i % cleans.length] ?? []));
      cleaned.push(`${seconds((from - start) / 1000)}-${seconds((Date.now() - start) / 1000)}`);
    }
  })();
  await Promise.all([...load, cleaning]);
  times.sort((a, b) => a - b);
  const mine = probes.filter((p) => p.vcl === vcl && p.at >= start && p.at <= end + 3000);
  say(
    `== ${name} (${vcl}): ${JSON.stringify(kinds)}; p50 ${times[times.length >> 1]} ms, max ${times.at(-1)} ms${
      bad.length ? `; errors from ${Math.min(...bad)} s to ${Math.max(...bad)} s` : ""
    }; cleans ${cleaned.join(", ")}`,
  );
  say(
    `   probes ${mine
      .map(
        (p) =>
          `${Math.round((p.at - start) / 1000)}s:${p.took ? seconds(p.took) : "FAIL"}${p.went === "Went" ? ` WENT ${p.state}` : ""}`,
      )
      .join(" | ")}`,
  );
}

/** PHP hangs for 60 s under shoppers who give up after 8 s, as the storefront does; then it is back. */
async function hang(vcl: string) {
  const ready = Date.now();
  await only(vcl);
  for (let i = 0; i < 40; i++) {
    if ((probes.findLast((p) => p.vcl === vcl && p.at > ready)?.good ?? 0) >= 10) break;
    await sleep(2000);
  }
  const start = Date.now();
  const back = start + 65_000;
  const end = back + 60_000;
  const answers: { at: number; ms: number; kind: string }[] = [];
  const load = Array.from({ length: 8 }, async (_, i) => {
    while (Date.now() < end) {
      const answer = await shopper(i % 2 === 0, 8000);
      answers.push({ at: Date.now(), ...answer });
      if (answer.kind !== "200") await sleep(500);
    }
  });
  await sleep(5000);
  await compose("pause", "php");
  await sleep(back - Date.now());
  const unpaused = Date.now();
  await compose("unpause", "php");
  await Promise.all(load);
  const count = (from: number, to: number) => {
    const kinds: Record<string, number> = {};
    for (const a of answers)
      if (a.at >= from && a.at < to) kinds[a.kind] = (kinds[a.kind] ?? 0) + 1;
    return JSON.stringify(kinds);
  };
  const first = answers.find((a) => a.at > unpaused && a.kind === "200");
  const lastBad = answers.findLast((a) => a.at > unpaused && (a.kind !== "200" || a.ms > 2000));
  const sick = probes.find((p) => p.vcl === vcl && p.at > start && p.state === "sick");
  say(
    `== hung 60 s under load (${vcl}): sick after ${sick ? seconds((sick.at - start - 5000) / 1000) : "never"} s; while hung ${count(start + 6000, unpaused)}; after ${count(unpaused, end)}; first 200 ${first ? seconds((first.at - unpaused) / 1000) : "never"} s after, last slow or failed ${lastBad ? seconds((lastBad.at - unpaused) / 1000) : "none"} s after`,
  );
}

const CONFIG = ["cache:clean", "config"];
const FLUSH = ["cache:flush"];

test("measure the probe through cache cleans", async () => {
  test.setTimeout(1_800_000);
  const watcher = watchProbes();
  try {
    await loadSplit();
    await sleep(8000);
    if (probes.length === 0) throw new Error("no probe was read");
    say("---- developer mode, 16 workers");
    await phase("clean config / flush", "split", [CONFIG, FLUSH], 150_000);

    // As staging runs: production mode, compiled, four workers.
    const compile = Date.now();
    await magento("setup:di:compile");
    await magento("deploy:mode:set", "production", "--skip-compilation");
    await compose(
      "cp",
      path.join(MAGENTO, "docker/php/fpm-pool.staging.conf"),
      "php:/usr/local/etc/php-fpm.d/zz-staging.conf",
    );
    await compose("kill", "-s", "USR2", "php");
    await sleep(5000);
    for (let i = 0; i < 8; i++) await shopper(true);
    say(
      `---- production mode, 4 workers (${Math.round((Date.now() - compile) / 1000)} s to set up)`,
    );
    await phase("clean config / flush", "split", [CONFIG, FLUSH], 60_000);

    await hang("boot");
    await hang("split");
  } catch (error) {
    say(`stopped: ${String(error).slice(0, 1500)}`);
  } finally {
    watcher.kill();
  }
  // One line: check:local prints only the last lines of a failing step.
  expect(rows.join(" ¶ "), "measured").toBe("");
});
