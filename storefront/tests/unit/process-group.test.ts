import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { groupAlive, isOwnServer } from "../../scripts/process-group.mjs";

// scripts/process-group.mjs (#372): a harness stopped with SIGINT or SIGTERM stops its children's
// whole process groups, grandchildren included, and runs its clean-ups before any kill; a child that
// ignores the SIGINT is killed after the grace period; a harness inside a harness stops its own
// groups first; one stop arriving twice is one stop (#389's review); an emptied group is dropped.
// Real processes: tests/fixtures/harness/stop-harness.mjs and `sleep`, read back from `ps`.

const HARNESS = path.resolve(import.meta.dirname, "../fixtures/harness/stop-harness.mjs");

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function gone(pids: number[], ms = 5_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline && pids.some(alive)) await new Promise((r) => setTimeout(r, 50));
  return pids.filter(alive);
}

/** Starts the harness, waits for `trees` "tree" lines; returns it with every pid it printed. */
async function start(mode: string, trees: number, env: Record<string, string> = {}) {
  const harness = spawn(process.execPath, [HARNESS, mode], {
    env: { ...process.env, M2_HARNESS_DEPTH: "", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  harness.stdout.on("data", (chunk: Buffer) => (output += chunk));
  harness.stderr.on("data", (chunk: Buffer) => (output += chunk));
  const exited = new Promise<number | null>((resolve) =>
    harness.on("exit", (code) => resolve(code)),
  );
  const deadline = Date.now() + 10_000;
  while ((output.match(/^tree /gm)?.length ?? 0) < trees) {
    if (Date.now() > deadline) throw new Error(`the harness did not start: ${output}`);
    await new Promise((r) => setTimeout(r, 50));
  }
  const pids = [...output.matchAll(/^(?:harness|tree) ([\d ]+)$/gm)].flatMap(([, list]) =>
    list.split(" ").map(Number),
  );
  return { harness, pids, exited, output: () => output };
}

describe("process groups", () => {
  it.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const)(
    "a %s to the harness stops its child and grandchild and cleans up",
    async (signal, code) => {
      const run = await start("leaf", 1);
      expect(run.pids).toHaveLength(3);
      run.harness.kill(signal);
      expect(await run.exited).toBe(code);
      expect(await gone(run.pids)).toEqual([]);
      expect(run.output()).toMatch(/^cleaned \d+$/m);
    },
  );

  it("kills a child that ignores SIGINT once the grace period is over, after the clean-up", async () => {
    const run = await start("stubborn", 1, { M2_STOP_GRACE_MS: "500" });
    run.harness.kill("SIGTERM");
    expect(await run.exited).toBe(143);
    expect(await gone(run.pids)).toEqual([]);
    // The clean-up ran while the stubborn group was still tracked, so before its SIGKILL.
    expect(run.output()).toMatch(/^cleaned 1$/m);
  });

  it("takes the same signal twice within a second as one stop, a later one as a hurry", async () => {
    const twice = await start("stubborn", 1, { M2_STOP_GRACE_MS: "1500" });
    twice.harness.kill("SIGINT");
    await new Promise((r) => setTimeout(r, 100));
    twice.harness.kill("SIGINT");
    expect(await twice.exited).toBe(130);
    expect(twice.output()).not.toMatch(/again/);
    expect(await gone(twice.pids)).toEqual([]);

    // Depth 3: the hurried wait is 2 s, well inside the 30 s grace.
    const hurried = await start("stubborn", 1, {
      M2_STOP_GRACE_MS: "30000",
      M2_HARNESS_DEPTH: "3",
    });
    const started = Date.now();
    hurried.harness.kill("SIGINT");
    await new Promise((r) => setTimeout(r, 1_300));
    hurried.harness.kill("SIGINT");
    expect(await hurried.exited).toBe(130);
    expect(Date.now() - started).toBeLessThan(6_000);
    expect(hurried.output()).toMatch(/SIGINT again: stopping within 2 s/);
    expect(await gone(hurried.pids)).toEqual([]);
  }, 15_000);

  it("drops a group once its last process has exited, not when its leader does", async () => {
    const harness = spawn(process.execPath, [HARNESS, "prune"], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    let output = "";
    harness.stdout.on("data", (chunk: Buffer) => (output += chunk));
    await new Promise((resolve) => harness.on("exit", resolve));
    expect(output.match(/^tracked (\d+)$/gm)).toEqual(["tracked 1", "tracked 0"]);
  });

  /** A process's state ("Z" is a zombie) and group, from /proc. */
  const read = (pid: number) => {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      const [state, , pgrp] = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      return { state, pgid: Number(pgrp) };
    } catch {
      return { state: "gone", pgid: 0 };
    }
  };

  // A zombie answers signal 0, and a container's init can take seconds to collect an orphan, which
  // is how the test above failed in a cloud session (#471). Here the zombie's parent never collects
  // it: the child, in a group of its own, outlives the moment its parent becomes `sleep` (a shell
  // that was still a shell when its child exited could collect it; bash does).
  it.runIf(process.platform === "linux")(
    "counts a group that holds only a zombie as empty",
    async () => {
      const parent = spawn("sh", ["-c", "setsid sh -c 'sleep 0.3' & echo $!; exec sleep 30"], {
        stdio: ["ignore", "pipe", "inherit"],
      });
      try {
        const zombie = await new Promise<number>((resolve) =>
          parent.stdout.once("data", (chunk: Buffer) => resolve(Number(String(chunk).trim()))),
        );
        const deadline = Date.now() + 5_000;
        while (read(zombie).state !== "Z" && Date.now() < deadline)
          await new Promise((r) => setTimeout(r, 20));
        expect(read(zombie)).toEqual({ state: "Z", pgid: zombie });
        // The group still answers a signal, and nothing in it runs.
        expect(() => process.kill(-zombie, 0)).not.toThrow();
        expect(groupAlive(zombie)).toBe(false);
        // The group its parent runs in is alive.
        expect(groupAlive(read(parent.pid!).pgid)).toBe(true);
      } finally {
        parent.kill("SIGKILL");
      }
    },
  );

  // /proc shows "Z" for a process whose main thread has ended while another thread still runs. It
  // is no zombie: a stop must go on tracking it, to kill it (#473's review). Python, because a Node
  // process ends with its main thread.
  const python = spawnSync("python3", ["-c", "import ctypes, threading"]).status === 0;
  it.runIf(process.platform === "linux" && python)(
    "counts a process whose main thread has ended, with another thread running, as alive",
    async () => {
      const script = [
        "import ctypes, os, sys, threading, time",
        "threading.Thread(target=lambda: (time.sleep(30), os._exit(0))).start()",
        "print(os.getpid(), flush=True)",
        "ctypes.CDLL(None).pthread_exit(None)",
      ].join("\n");
      const child = spawn("python3", ["-c", script], {
        detached: true,
        stdio: ["ignore", "pipe", "inherit"],
      });
      try {
        const pid = await new Promise<number>((resolve) =>
          child.stdout.once("data", (chunk: Buffer) => resolve(Number(String(chunk).trim()))),
        );
        expect(pid).toBe(child.pid);
        const deadline = Date.now() + 5_000;
        while (read(pid).state !== "Z" && Date.now() < deadline)
          await new Promise((r) => setTimeout(r, 20));
        expect(read(pid)).toEqual({ state: "Z", pgid: pid });
        expect(groupAlive(pid)).toBe(true);
      } finally {
        process.kill(-child.pid!, "SIGKILL");
      }
    },
  );

  it("a harness inside a harness stops its own groups before the outer one gives up", async () => {
    const run = await start("nested", 1);
    // The outer harness, the inner one, its child and the grandchild.
    expect(run.pids).toHaveLength(4);
    run.harness.kill("SIGINT");
    expect(await run.exited).toBe(130);
    expect(await gone(run.pids)).toEqual([]);
    expect(run.output().match(/^cleaned \d+$/gm)).toHaveLength(2);
  });
});

describe("isOwnServer", () => {
  const app = "/Users/me/Projects/M2 Next.js/storefront";
  const since = Date.parse("2026-11-27T15:00:00");
  const server = { command: "next-server (v16.4.6)", cwd: app, startedAt: since + 4_000 };

  it("is the server this run started: Next.js, in this app, started after Playwright", () => {
    expect(isOwnServer(server, { app, since })).toBe(true);
    // ps -o lstart= has whole seconds.
    expect(isOwnServer({ ...server, startedAt: since - 500 }, { app, since })).toBe(true);
    expect(
      isOwnServer(
        { ...server, command: `node ${app}/node_modules/next/dist/bin/next start --port 3100` },
        { app, since },
      ),
    ).toBe(true);
  });

  it("is never a server that already held the port, one elsewhere, or something else", () => {
    // The port was taken before this run: a `next dev` or another session's server, older.
    expect(isOwnServer({ ...server, startedAt: since - 60_000 }, { app, since })).toBe(false);
    expect(
      isOwnServer(
        { ...server, cwd: "/Users/me/Projects/M2 Next.js/.claude/worktrees/b/storefront" },
        { app, since },
      ),
    ).toBe(false);
    expect(isOwnServer({ ...server, command: "node server.js" }, { app, since })).toBe(false);
    expect(isOwnServer({ ...server, cwd: undefined }, { app, since })).toBe(false);
    expect(isOwnServer({ ...server, startedAt: Number.NaN }, { app, since })).toBe(false);
  });
});
