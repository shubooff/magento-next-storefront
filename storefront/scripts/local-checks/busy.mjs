// Which processes are heavy jobs, for check:local's wait before a heavy step (#302).
//
// A process counts by what it runs, never by text anywhere in its command line: the executable
// (argv[0], or the title Next.js gives its processes) and, for node, the script it runs and that
// script's first argument. A shell
// running `-c` text, a `pgrep` and an `until … do sleep` loop that only name a job are not jobs;
// counting them deadlocked two waiters on 2026-11-24 (each one's text named the other's job).
//
// `ps` prints argv joined by spaces, so a path with a space (this repository's "M2 Next.js") would
// split into two words; the repository's path is replaced by one word before splitting.
//
// An orphaned server (#372): a `next-server` whose parent is 1 and whose working directory has no
// live harness process (check-local.mjs, e2e.mjs, design.mjs, design-export.mjs or a Playwright
// runner) is what a killed check left behind, not a job: it is not counted, and check:local names
// it once so a session can stop it. It is not killed for the session: parent 1 is also what a
// server someone started on purpose in the background has. While a harness still runs in its
// folder, it counts as before. The harness stops its own children (scripts/process-group.mjs);
// this covers a harness that was SIGKILLed, which runs nothing.

const SHELLS = new Set(["sh", "bash", "zsh", "dash"]);
const DOCKER = new Set(["docker", "docker-compose", "com.docker.cli"]);

const base = (word) => word.slice(word.lastIndexOf("/") + 1);

// Node's flags that take their value as the next word (`-r x`); any other flag is one word.
const NODE_VALUE_FLAGS = new Set([
  "-r",
  "--require",
  "--import",
  "--loader",
  "--experimental-loader",
  "-C",
  "--conditions",
  "--title",
]);

/** A command line's words, the repository's path (with its space) as one word. */
function words(command, repository) {
  const text = repository ? command.replaceAll(repository, "<repository>") : command;
  return text.trim().split(/\s+/);
}

/** For `node [flags] <script> <first> …`: the script and its first argument, or null. */
function nodeScript(argv) {
  if (base(argv[0] ?? "") !== "node") return null;
  for (let i = 1; i < argv.length; i++) {
    const word = argv[i];
    if (word === "-e" || word === "--eval" || word === "-p" || word === "--print") return null;
    if (NODE_VALUE_FLAGS.has(word)) i++;
    else if (!word.startsWith("-")) return { script: argv[i], first: argv[i + 1] };
  }
  return null;
}

/** Whether `command` is the parent of `next dev`'s server: `node …/next/dist/bin/next dev`. */
export function isNextDev(command, repository = "") {
  const run = nodeScript(words(command, repository));
  return Boolean(run) && /(^|\/)next\/dist\/bin\/next$/.test(run.script) && run.first === "dev";
}

/**
 * The kind of heavy job `command` (a `ps` command line) is, or null: "next build", "next-server",
 * "playwright test", "phpunit", "magento tests", "design-export" or "docker pull".
 */
export function heavyJobOf(command, repository = "") {
  const argv = words(command, repository);
  const exe = base(argv[0] ?? "");
  // Next.js 16.4 retitles its processes: `next build` becomes "next-build (v16.4.6)"
  // (next/dist/cli/next-build.js), and the server of `next start` and of `next dev`
  // "next-server (v16.4.6)" (next/dist/server/lib/start-server.js); `ps` shows only the title.
  if (exe === "next-build") return "next build";
  if (exe === "next-server") return "next-server";
  if (DOCKER.has(exe)) {
    if (argv[1] === "pull") return "docker pull";
    // magento/cli/test: `docker compose exec … php … vendor/bin/phpunit …` (the PHP runs in the
    // stack's virtual machine, out of sight; this client waits for it).
    return argv.some((word) => base(word) === "phpunit") ? "phpunit" : null;
  }
  if (exe === "phpunit") return "phpunit";
  // A local `php [-d x=y …] vendor/bin/phpunit …`: php's flags take separate values, so any word.
  if (exe === "php")
    return argv.slice(1).some((word) => base(word) === "phpunit") ? "phpunit" : null;
  // A shell counts only when it runs a script file, and only magento/cli/test; `-c` text never.
  if (SHELLS.has(exe))
    return argv[1] && !argv[1].startsWith("-") && argv[1].endsWith("cli/test")
      ? "magento tests"
      : null;
  const run = nodeScript(argv);
  if (!run) return null;
  const name = base(run.script);
  // Before it retitles itself (its first moments), or on a Next.js that does not.
  if (/(^|\/)next\/dist\/bin\/next$/.test(run.script) && run.first === "build") return "next build";
  // `cli.js test`, not the editor extension's long-lived `cli.js test-server`.
  if (/(^|\/)@?playwright(\/test)?\/cli\.js$/.test(run.script) && run.first === "test")
    return "playwright test";
  if (name === "design-export.mjs") return "design-export";
  return null;
}

const HARNESS_SCRIPTS = new Set(["check-local.mjs", "e2e.mjs", "design.mjs", "design-export.mjs"]);

/** Whether `command` is a harness process: one of the check scripts or a Playwright runner. */
export function isHarness(command, repository = "") {
  const run = nodeScript(words(command, repository));
  if (run && HARNESS_SCRIPTS.has(base(run.script))) return true;
  return heavyJobOf(command, repository) === "playwright test";
}

/**
 * Whether `process` ({ pid, ppid, command }) is an orphaned `next-server`: parent 1, its working
 * directory in `repository`, and no harness process in `processes` running in that directory (by
 * its working directory, or by the directory in its command line). The asking check (`self`) and
 * its descendants are not such a harness: a check run again in the same folder would otherwise wait
 * on what its stopped predecessor left there (#371's 25 minutes).
 */
export function isOrphanedServer(process, processes, { repository, cwdOf, self = 0 }) {
  if (process.ppid !== 1 || heavyJobOf(process.command, repository) !== "next-server") return false;
  const cwd = cwdOf(process.pid);
  if (!cwd?.startsWith(repository)) return false;
  const own = descendants(processes, self);
  return !processes.some(
    (other) =>
      other.pid !== process.pid &&
      !own.has(other.pid) &&
      isHarness(other.command, repository) &&
      (other.command.includes(`${cwd}/`) || cwdOf(other.pid) === cwd),
  );
}

/** `root` and every process under it in `processes`. */
function descendants(processes, root) {
  // No root (0): nothing; launchd's parent is 0, so 0 would take in every process.
  const found = new Set(root ? [root] : []);
  for (let grew = true; grew;) {
    grew = false;
    for (const { pid, ppid } of processes) {
      if (found.has(ppid) && !found.has(pid)) {
        found.add(pid);
        grew = true;
      }
    }
  }
  return found;
}

/** The orphaned `next-server`s in `processes` (isOrphanedServer): [{ pid, cwd }]. */
export function orphanedServersIn(processes, { repository, cwdOf, self = 0 }) {
  return processes
    .filter((p) => isOrphanedServer(p, processes, { repository, cwdOf, self }))
    .map(({ pid }) => ({ pid, cwd: cwdOf(pid) }));
}

/**
 * The first process in `processes` ({ pid, ppid, command }) that is another session's heavy job in
 * `repository`: not `self`, its command or working directory (`cwdOf(pid)`) in the repository,
 * not `next dev`'s server (its parent is `next dev`, by that parent's script and argument), and not
 * an orphaned server (isOrphanedServer).
 * Returns "pid <pid> <command>" or null.
 */
export function heavyJobIn(processes, { repository, self, cwdOf }) {
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  for (const { pid, ppid, command } of processes) {
    if (pid === self) continue;
    const kind = heavyJobOf(command, repository);
    if (!kind) continue;
    if (!command.includes(repository) && !(cwdOf(pid) ?? "").startsWith(repository)) continue;
    if (kind === "next-server" && isNextDev(byPid.get(ppid)?.command ?? "", repository)) continue;
    if (
      kind === "next-server" &&
      isOrphanedServer({ pid, ppid, command }, processes, { repository, cwdOf, self })
    )
      continue;
    return `pid ${pid} ${command}`;
  }
  return null;
}

/** Parses `ps -axww -o pid=,ppid=,args=`. */
export function parsePs(output) {
  return output
    .split("\n")
    .map((line) => line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/))
    .filter(Boolean)
    .map(([, pid, ppid, command]) => ({ pid: Number(pid), ppid: Number(ppid), command }));
}
