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

/** Loads the committed VCL under another name with other probe settings. */
async function loadVcl(
  name: string,
  timeout: string,
  interval: string,
  window: number,
  threshold: number,
) {
  const source = readFileSync(path.join(MAGENTO, "docker/varnish/default.vcl"), "utf8");
  // The log names a probe by its backend alone, so each VCL's backend has the VCL's name.
  const changed = source
    .replace(/\.timeout = \w+;/, `.timeout = ${timeout};`)
    .replace(".interval = 5s;", `.interval = ${interval};`)
    .replace(".window = 10;", `.window = ${window};`)
    .replace(".threshold = 5;", `.threshold = ${threshold};`)
    .replace("backend default {", `backend ${name} {`);
  const child = compose(
    "exec",
    "-T",
    "-u",
    "root",
    "varnish",
    "sh",
    "-c",
    `cat > /tmp/${name}.vcl && chmod 644 /tmp/${name}.vcl`,
  );
  child.child.stdin?.end(changed);
  await child;
  await varnishadm("vcl.load", name, `/tmp/${name}.vcl`, "warm");
}

/** Makes `vcl` the active one, and its probe the only one that runs, as on a server. */
async function only(vcl: string) {
  await varnishadm("vcl.state", vcl, "warm");
  await varnishadm("vcl.use", vcl);
  for (const other of ["boot", "t12", "t8"])
    if (other !== vcl) await varnishadm("vcl.state", other, "cold");
}

let unique = 0;
/** One product query no cache holds, as GET or POST: its status, time and who answered an error. */
async function shopper(post: boolean) {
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
      ? fetch(url, { method: "POST", headers, body: JSON.stringify({ query }) })
      : fetch(`${url}?query=${encodeURIComponent(query)}`, { headers }));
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
    if (last && last.state === "healthy" && last.good >= (vcl === "boot" ? 9 : 4)) break;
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

/** How long a dead PHP takes to be seen: `kill` it, wait until every loaded VCL is sick, `revive`. */
async function dead(name: string, vcls: string[], kill: string[], revive: string[]) {
  const ready = Date.now();
  for (let i = 0; i < 40; i++) {
    if (
      vcls.every(
        (v) =>
          (probes.findLast((p) => p.vcl === v && p.at > ready)?.good ?? 0) >=
          (v === "boot" ? 10 : 4),
      )
    )
      break;
    await sleep(2000);
  }
  const start = Date.now();
  await compose(...kill);
  const sick = (v: string) => probes.find((p) => p.vcl === v && p.at > start && p.state === "sick");
  while (Date.now() - start < 130_000 && !vcls.every(sick)) await sleep(500);
  say(
    `== dead: ${name}: sick after ${vcls
      .map((v) => {
        const p = sick(v);
        return `${v} ${p ? seconds((p.at - start) / 1000) : "never"} s ("${p?.answer ?? ""}")`;
      })
      .join(", ")}`,
  );
  const back = Date.now();
  await compose(...revive);
  const well = (v: string) =>
    probes.find((p) => p.vcl === v && p.at > back && p.went === "Went" && p.state === "healthy");
  while (Date.now() - back < 130_000 && !vcls.every(well)) await sleep(500);
  say(
    `   healthy again after ${vcls.map((v) => `${v} ${well(v) ? seconds((well(v)!.at - back) / 1000) : "never"} s`).join(", ")}`,
  );
}

const CONFIG = ["cache:clean", "config"];
const FLUSH = ["cache:flush"];

test("measure the probe through cache cleans", async () => {
  test.setTimeout(1_800_000);
  const watcher = watchProbes();
  try {
    await loadVcl("t12", "12s", "2s", 4, 2);
    await loadVcl("t8", "8s", "2s", 5, 2);
    await sleep(8000);
    if (probes.length === 0) throw new Error("no probe was read");
    say("---- developer mode, 16 workers");
    await phase("clean config / flush", "t12", [CONFIG, FLUSH], 150_000);
    await phase("clean config / flush", "t8", [CONFIG, FLUSH], 150_000);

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
    await phase("clean config / flush", "t12", [CONFIG, FLUSH], 60_000);
    await phase("clean config / flush", "t8", [CONFIG, FLUSH], 60_000);

    await varnishadm("vcl.state", "t12", "warm");
    await dead("stopped", ["t12", "t8"], ["stop", "-t", "2", "php"], ["start", "php"]);
    await dead("hung", ["t12", "t8"], ["pause", "php"], ["unpause", "php"]);
    // What a shopper sees of `compose restart varnish`, as cli/setup does it.
    for (let i = 0; i < 20 && (await shopper(true)).kind !== "200"; i++) await sleep(1000);
    const seen: string[] = [];
    const start = Date.now();
    let restarted = 0;
    const restart = compose("restart", "varnish").then(() => (restarted = Date.now() - start));
    while (Date.now() - start < 25_000) {
      const at = Date.now() - start;
      const { kind } = await shopper(true);
      if (kind !== "200") seen.push(`${at} ms: ${kind}`);
      await sleep(100);
    }
    await restart;
    say(
      `== restart: done after ${restarted} ms; not 200: ${seen.length}, ${seen[0]} to ${seen.at(-1)}`,
    );
  } catch (error) {
    say(`stopped: ${String(error).slice(0, 1500)}`);
  } finally {
    watcher.kill();
  }
  // One line: check:local prints only the last lines of a failing step.
  expect(rows.join(" ¶ "), "measured").toBe("");
});
