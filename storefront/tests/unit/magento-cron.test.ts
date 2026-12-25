import { type ChildProcess, spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it } from "vitest";

// The cron container's main process, magento/docker/php/cron.sh (#714), with a stand-in for `php`: a
// stop ends it at once between two runs, and after the job when one runs.

const MAGENTO = path.resolve(import.meta.dirname, "../../../magento");
let dir: string;
let cron: ChildProcess;
let ended: Promise<number | null>;

const at = (name: string) => path.join(dir, name);

function isRunning(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until(done: () => boolean) {
  const limit = Date.now() + 10_000;
  while (!done()) {
    if (Date.now() > limit) throw new Error("waited 10 s");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function start(php: string, environment: Record<string, string> = {}) {
  writeFileSync(at("php"), `#!/bin/sh\n${php}\n`);
  chmodSync(at("php"), 0o755);
  // Only this test's processes: the machine may run a Magento stack, or another worktree's tests.
  writeFileSync(
    at("pgrep"),
    `#!/bin/sh\nPATH='${process.env.PATH}' exec pgrep "$1" "${dir}/php $2"\n`,
  );
  chmodSync(at("pgrep"), 0o755);
  cron = spawn("sh", [path.join(MAGENTO, "docker/php/cron.sh")], {
    cwd: dir,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, ...environment },
    stdio: "ignore",
  });
  ended = new Promise((resolve) => cron.on("exit", (code) => resolve(code)));
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "magento-cron-"));
  mkdirSync(at("var/log"), { recursive: true });
});

afterEach(() => {
  cron.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
});

it("ends at once on SIGTERM between two runs", async () => {
  start(`echo "ran $*"; touch ran`);
  await until(() => existsSync(at("ran")));
  await new Promise((resolve) => setTimeout(resolve, 200));
  const asked = Date.now();
  cron.kill("SIGTERM");
  expect(await ended).toBe(0);
  expect(Date.now() - asked).toBeLessThan(5_000);
  expect(readFileSync(at("var/log/cron.log"), "utf8")).toBe("ran bin/magento cron:run\n");
});

it("lets the run and the group it started in the background end first, and starts no other", async () => {
  // As Magento does for a group with a process of its own: the run ends before its group.
  start(
    [
      `case "$*" in`,
      `  *--group*) sleep 2; echo group >> ended ;;`,
      `  *) echo run >> started; "$0" bin/magento cron:run --group=index & sleep 1; echo run >> ended ;;`,
      `esac`,
    ].join("\n"),
  );
  await until(() => existsSync(at("started")));
  cron.kill("SIGTERM");
  expect(await ended).toBe(0);
  expect(readFileSync(at("ended"), "utf8")).toBe("run\ngroup\n");
  expect(readFileSync(at("started"), "utf8")).toBe("run\n");
});

it("runs the warm-up beside cron on a server, one after another, and a stop does not wait for it", async () => {
  // The second warm-up hangs, as it would on a Magento that does not answer.
  start(
    [
      `case "$*" in`,
      `  *warm-up*) echo warm >> warmed; [ "$(wc -l < warmed)" -lt 2 ] || { echo $$ > hanging; exec sleep 30; } ;;`,
      `  *) touch ran ;;`,
      `esac`,
    ].join("\n"),
    { WARM_UP_SECONDS: "0.1" },
  );
  const warmed = () =>
    existsSync(at("warmed")) ? readFileSync(at("warmed"), "utf8").match(/warm/g)?.length : 0;
  await until(() => existsSync(at("ran")) && existsSync(at("hanging")));
  const hanging = Number(readFileSync(at("hanging"), "utf8"));
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(warmed()).toBe(2);
  const asked = Date.now();
  cron.kill("SIGTERM");
  expect(await ended).toBe(0);
  expect(Date.now() - asked).toBeLessThan(5_000);
  // The request it was waiting for is gone too.
  await until(() => !isRunning(hanging));
});

it("runs no warm-up on a local stack or a runner", async () => {
  start(`echo "$*" >> calls`);
  await until(() => existsSync(at("calls")));
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(readFileSync(at("calls"), "utf8")).toBe("bin/magento cron:run\n");
  const local = readFileSync(path.join(MAGENTO, "compose.yaml"), "utf8");
  expect(local).not.toContain("WARM_UP_SECONDS");
  for (const server of ["staging", "production"]) {
    const compose = readFileSync(path.join(MAGENTO, `compose.${server}.yaml`), "utf8");
    const service = /\n {2}cron:\n((?: {4}.*\n)+)/.exec(compose)?.[1];
    expect(service).toContain('WARM_UP_SECONDS: "15"');
    // Its command and its time to stop stay compose.yaml's.
    expect(service).not.toMatch(/command|stop_grace_period/);
  }
});

it("is what the cron service runs, with time for a job to end", () => {
  const compose = readFileSync(path.join(MAGENTO, "compose.yaml"), "utf8");
  const service = /\n {2}cron:\n((?: {4}.*\n)+)/.exec(compose)?.[1];
  expect(service).toContain('command: ["sh", "docker/php/cron.sh"]');
  expect(service).toContain("stop_grace_period: 2m");
});
