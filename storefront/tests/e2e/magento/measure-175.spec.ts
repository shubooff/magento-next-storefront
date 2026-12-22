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
async function loadVcl(name: string, timeout: string) {
  const source = readFileSync(path.join(MAGENTO, "docker/varnish/default.vcl"), "utf8");
  // The log names a probe by its backend alone, so each VCL's backend has the VCL's name.
  const changed = source
    .replace(/\.timeout = \w+;/, `.timeout = ${timeout};`)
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
  for (const other of ["boot", "uncut", "t10"])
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

/** How long a dead PHP takes to be seen: `kill` it, wait until every loaded VCL is sick, `revive`. */
async function dead(name: string, vcls: string[], kill: string[], revive: string[]) {
  const ready = Date.now();
  for (let i = 0; i < 40; i++) {
    if (vcls.every((v) => (probes.findLast((p) => p.vcl === v && p.at > ready)?.good ?? 0) >= 10))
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

/** cli/setup's reload_varnish_vcl after the file was replaced, as `git merge` replaces it. */
const RELOAD = `
set -eu
source cli/lib/common.sh
file=docker/varnish/default.vcl
shown() { compose exec -T varnish varnishadm vcl.show boot | grep -c "marker 175" || true; }
cp "$file" /tmp/default.vcl
{ cat /tmp/default.vcl; echo "# marker 175"; } > "$file.new" && mv "$file.new" "$file"
compose up -d --wait varnish >/dev/null 2>&1
echo "marker after compose up: $(shown)"
reload_varnish_vcl
sleep 3
echo "marker after reload_varnish_vcl: $(shown)"
echo "a second call says: [$(reload_varnish_vcl)]"
cp /tmp/default.vcl "$file"`;

test("measure the probe through cache cleans", async () => {
  test.setTimeout(1_800_000);
  const watcher = watchProbes();
  try {
    await loadVcl("uncut", "60s");
    await loadVcl("t10", "10s");
    await sleep(8000);
    if (probes.length === 0) throw new Error("no probe was read");
    say("---- developer mode, 16 workers");
    await phase("clean config / flush", "boot", [CONFIG, FLUSH], 75_000);
    await phase("clean config / flush", "uncut", [CONFIG, FLUSH], 60_000);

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
    await phase("clean config / flush", "boot", [CONFIG, FLUSH], 75_000);
    await phase("clean config", "uncut", [CONFIG], 60_000);
    await phase("flush", "uncut", [FLUSH], 60_000);
    await phase("clean config / flush", "t10", [CONFIG, FLUSH], 75_000);

    await loadVcl("t5", "5s");
    await varnishadm("vcl.state", "boot", "warm");
    await dead("stopped", ["boot", "t5", "t10"], ["stop", "-t", "2", "php"], ["start", "php"]);
    await dead("hung", ["boot", "t5", "t10"], ["pause", "php"], ["unpause", "php"]);
    const { stdout } = await run("bash", ["-c", RELOAD], { cwd: MAGENTO });
    say(`== reload: ${stdout.trim().replaceAll("\n", "; ")}`);
  } catch (error) {
    say(`stopped: ${String(error).slice(0, 1500)}`);
  } finally {
    watcher.kill();
  }
  expect(rows.join("\n"), "measured").toBe("");
});
