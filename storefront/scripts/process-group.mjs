// The harness's children, each in a process group of its own, stopped as a whole when the harness
// stops (#372): `check:local`, `test:e2e`, `test:design` and `design:export`.
//
// Why groups: a step is a tree (pnpm → node → `next build` and its workers, or Playwright → its
// workers and `next start`), and killing the one process the harness spawned leaves the rest with
// parent 1. On 2026-11-26 such an orphan, a `next-server` with no path in its command line, kept
// every later check:local waiting on it (busy.mjs counted it as a heavy job) for 25–30 minutes.
//
// How:
// - `spawnInGroup` spawns with `detached: true`: the child leads a new process group (its pgid is
//   its pid) that everything it starts joins, unless it makes a group of its own (Playwright's
//   webServer does; Playwright stops that one itself on SIGINT, and e2e.mjs also stops what listens
//   on its port). Being in its own group, the child does not get the terminal's Ctrl+C, so:
// - `installStopHandlers` (idempotent) handles SIGINT, SIGTERM and SIGHUP in the harness: it passes
//   SIGINT to every live group (`next build` and Playwright both stop cleanly on it; an inner
//   harness stops its own groups), waits up to GRACE_MS (longer the outer the harness) for the
//   groups to empty, runs the registered clean-ups (`onStop`: what the harness changed is put back
//   before any kill), SIGKILLs what is left and exits with 128 + the signal's number. A repeat
//   within REPEAT_MS is the same stop; a later second signal shortens the wait to FAST_MS. On a
//   normal exit (`process.exit`) the clean-ups run and any group still alive is SIGKILLed.
// - Groups that have emptied are dropped (every PRUNE_MS, and before any signal), so a pgid macOS
//   reuses for an unrelated group is never signalled.
// - The children run asynchronously (`runInGroup`): with spawnSync, Node runs no signal handler
//   until the child returns, which is how e2e.mjs used to miss a Ctrl+C during the build (#372).
//
// A SIGKILL of the harness itself runs nothing; busy.mjs then ignores the orphaned server it leaves
// and check:local names it (local-checks/busy.mjs, `orphanedServersIn`).

import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { constants } from "node:os";

/**
 * How deep this harness runs under another (check:local → test:design → test:e2e is 0, 1, 2), from
 * M2_HARNESS_DEPTH, which `spawnInGroup` sets for its children.
 */
export const DEPTH = Math.min(3, Number(process.env.M2_HARNESS_DEPTH) || 0);

/**
 * How long the groups get to stop on the forwarded SIGINT before they are SIGKILLed: 60 s at the
 * top, 15 s less per level. An outer harness must outwait an inner one, or its SIGKILL would land
 * on the inner harness while that one still stops its own groups, and orphan them.
 * M2_STOP_GRACE_MS overrides it (tests/unit/process-group.test.ts).
 */
export const GRACE_MS = Number(process.env.M2_STOP_GRACE_MS) || 60_000 - 15_000 * DEPTH;

/**
 * A deliberate second signal shortens the wait to this, again longer the outer the harness (8 s at
 * the top, 2 s at the deepest), so an inner harness still finishes its clean-ups before an outer
 * one's SIGKILL reaches it.
 */
export const FAST_MS = 2_000 * (4 - DEPTH);

/**
 * A repeat of a stop signal within this window is the same stop: one Ctrl+C can arrive twice, from
 * the terminal's process group and forwarded by a wrapper (pnpm before 12, #389's review; pnpm 12
 * runs a script in a group of its own and forwards once).
 */
export const REPEAT_MS = 1_000;

/** How often the set of groups drops those that have emptied (their pgid may then be reused). */
const PRUNE_MS = 500;

/** The live groups, by their leader (pgid = leader's pid). */
const groups = new Set();
let pruner = null;

/** The groups this process still tracks (tests/fixtures/harness/stop-harness.mjs prints them). */
export function trackedGroups() {
  return [...groups];
}

/**
 * Drops every group with no process left. A group outlives its leader while workers run; once it is
 * empty its pgid is free, and macOS may hand it to an unrelated group, which a later stop must not
 * signal (#389's review). Checked every PRUNE_MS while any group is tracked, and before signalling.
 */
function pruneGroups() {
  for (const pgid of groups) {
    if (groupAlive(pgid)) continue;
    groups.delete(pgid);
    lastRunning.delete(pgid);
  }
  if (!groups.size && pruner) {
    clearInterval(pruner);
    pruner = null;
  }
}
/** Sync cleanups, run once: on a stop signal after the groups are gone, or on exit. */
const cleanups = [];

/** The state and process group of process `pid`, from /proc, or null when it is gone. */
function procStat(pid) {
  let stat;
  try {
    stat = readFileSync(`/proc/${pid}/stat`, "utf8");
  } catch {
    return null; // It exited while we were reading, or never was.
  }
  // "pid (comm) state ppid pgrp …": comm can hold spaces and parentheses, so read after its last ")".
  const [state, , pgrp] = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  return { state, pgrp: Number(pgrp) };
}

/**
 * Whether process `pid`, in `state`, still runs code. "Z" alone does not say that it has exited: a
 * process whose main thread has ended shows "Z" for as long as its other threads run, so those are
 * looked for.
 */
function running(pid, state) {
  if (state !== "Z") return true;
  try {
    return readdirSync(`/proc/${pid}/task`).some((task) => task !== String(pid));
  } catch {
    return false; // Collected while we were reading.
  }
}

/**
 * A member of each group that was running when onlyZombies last walked /proc for it, by pgid. Only
 * a place to look first: what it names is read again every time, so a pid that has since exited,
 * or been given to another process, costs one read and no wrong answer.
 */
const lastRunning = new Map();

/**
 * Whether group `pgid` holds nothing but zombies: processes that have exited and wait for their
 * parent to collect them. A zombie still answers signal 0, so a group whose last process has exited
 * looks alive until it is collected, and a container's init can take seconds over an orphan (a
 * cloud session's does, #471): a stop would then wait out its grace period for nothing. Linux only,
 * from /proc; elsewhere the answer is false, as it was.
 */
function onlyZombies(pgid) {
  if (process.platform !== "linux") return false;
  // The leader first, then the member found running last time: one of them nearly always runs, and
  // then nothing else needs reading (the pruning timer asks twice a second for every group, and a
  // group whose leader has gone would otherwise cost a walk through /proc each time).
  for (const pid of [pgid, lastRunning.get(pgid)]) {
    if (pid === undefined) continue;
    const stat = procStat(pid);
    if (stat?.pgrp === pgid && running(pid, stat.state)) return false;
  }
  lastRunning.delete(pgid);
  let entries;
  try {
    entries = readdirSync("/proc");
  } catch {
    return false;
  }
  let zombies = 0;
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const stat = procStat(entry);
    if (stat?.pgrp !== pgid) continue;
    if (running(entry, stat.state)) {
      lastRunning.set(pgid, Number(entry));
      return false;
    }
    zombies += 1;
  }
  return zombies > 0;
}

/** Whether any process of group `pgid` is still alive. */
export function groupAlive(pgid) {
  try {
    process.kill(-pgid, 0);
  } catch (error) {
    lastRunning.delete(pgid);
    // EPERM: the group exists, owned by someone else (never ours, but alive all the same).
    return error.code === "EPERM";
  }
  return !onlyZombies(pgid);
}

/** Sends `signal` to group `pgid`; false when the group is gone. */
export function signalGroup(pgid, signal) {
  try {
    process.kill(-pgid, signal);
    return true;
  } catch {
    return false;
  }
}

/**
 * `child_process.spawn` with the child leading a process group of its own, tracked until the group
 * has stopped. `options` as for spawn (`detached` is forced). The handlers are installed.
 */
export function spawnInGroup(command, args, options = {}) {
  installStopHandlers();
  if (stopping) throw new Error(`stopping: ${command} not started`);
  const env = { ...(options.env ?? process.env), M2_HARNESS_DEPTH: String(DEPTH + 1) };
  const child = spawn(command, args, { ...options, env, detached: true });
  if (child.pid) {
    groups.add(child.pid);
    // The leader's exit does not empty the group (workers may outlive it): pruned once it is empty.
    child.on("exit", pruneGroups);
    pruner ??= setInterval(pruneGroups, PRUNE_MS).unref();
  }
  return child;
}

/**
 * Runs a command in a group of its own and resolves to its exit status (128 + the signal's number
 * when a signal ended it, 1 when it could not start). It never resolves once the harness is
 * stopping (isStopping): the stop handler exits, and the caller must not start its next step. `options.stdio` defaults to the terminal's
 * output with no input: a child in a background group that reads the terminal would be stopped.
 */
export function runInGroup(command, args, options = {}) {
  return new Promise((resolve) => {
    // Once the harness is stopping, nothing settles: the stop handler exits (#389's review).
    const settle = (status) => {
      if (!stopping) resolve(status);
    };
    let child;
    try {
      child = spawnInGroup(command, args, { stdio: ["ignore", "inherit", "inherit"], ...options });
    } catch (error) {
      if (!stopping) console.error(`${command}: ${error.message}`);
      settle(1);
      return;
    }
    child.on("error", (error) => {
      console.error(`${command}: ${error.message}`);
      settle(1);
    });
    child.on("close", (code, signal) => settle(code ?? 128 + (constants.signals[signal] ?? 0)));
  });
}

/** Registers a sync cleanup, run once when the harness stops or exits. */
export function onStop(cleanup) {
  installStopHandlers();
  cleanups.push(cleanup);
}

function runCleanups() {
  while (cleanups.length) {
    const cleanup = cleanups.shift();
    try {
      cleanup();
    } catch (error) {
      console.error(`cleanup failed: ${error.message}`);
    }
  }
}

/** SIGKILLs every group still alive; sync, so it can run in an `exit` handler. */
export function killGroups() {
  pruneGroups();
  for (const pgid of groups) {
    signalGroup(pgid, "SIGKILL");
    groups.delete(pgid);
  }
}

/** Passes `signal` to every live group and waits up to `grace` ms for them to empty. */
async function signalAndWait(signal, grace) {
  pruneGroups();
  for (const pgid of groups) signalGroup(pgid, signal);
  const deadline = Date.now() + grace;
  while (Date.now() < deadline && groups.size) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    pruneGroups();
  }
}

/**
 * The stop: `signal` to every live group, up to `grace` ms for them to empty, then the clean-ups
 * (restoring what the harness changed comes before any kill, #389's review), then a SIGKILL for
 * what is left. Resolves to the pgids that had to be killed.
 */
export async function stopGroups(signal = "SIGINT", grace = GRACE_MS) {
  await signalAndWait(signal, grace);
  runCleanups();
  const killed = [...groups];
  killGroups();
  return killed;
}

let installed = false;
let stopping = false;
let stoppedAt = 0;
let fast = false;

/** Whether a stop signal arrived; a caller then starts nothing more. */
export function isStopping() {
  return stopping;
}

/** Installs the SIGINT, SIGTERM and SIGHUP handlers and the exit handler, once per process. */
export function installStopHandlers() {
  if (installed) return;
  installed = true;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, async () => {
      const status = 128 + constants.signals[signal];
      if (stopping) {
        // The same stop arriving twice (REPEAT_MS), or a second fast stop: nothing more to do.
        if (fast || Date.now() - stoppedAt < REPEAT_MS) return;
        // A deliberate second Ctrl+C: passed on, so an inner harness hurries too, then a short
        // wait (FAST_MS) before the clean-ups and the kill.
        fast = true;
        console.error(`${signal} again: stopping within ${FAST_MS / 1000} s`);
        await stopGroups(signal, FAST_MS);
        process.exit(status);
      }
      stopping = true;
      stoppedAt = Date.now();
      if (groups.size) console.error(`\n${signal}: stopping the child processes…`);
      const killed = await stopGroups("SIGINT");
      if (killed.length) console.error(`${signal}: killed process groups ${killed.join(", ")}`);
      process.exit(status);
    });
  }
  process.on("exit", () => {
    runCleanups();
    killGroups();
  });
}

/**
 * Whether `listener` ({ command, cwd, startedAt }: a process listening on a harness's port) is the
 * server that harness started: a Next.js server (`next-server`, or `next start` before it retitles
 * itself), running in `app`, and started no earlier than `since` (when the harness launched
 * Playwright; `ps -o lstart=` has whole seconds, so one second of slack). A server that already
 * held the port, a `next dev` or another session's, is older or elsewhere and never matches
 * (#389's review).
 */
export function isOwnServer(listener, { app, since }) {
  if (!/^next-server\b|\/next\/dist\/bin\/next start\b/.test(listener.command ?? "")) return false;
  if (listener.cwd !== app) return false;
  return Number.isFinite(listener.startedAt) && listener.startedAt >= since - 1_000;
}
