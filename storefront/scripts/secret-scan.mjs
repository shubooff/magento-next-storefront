#!/usr/bin/env node
// pnpm check:secrets
//
// The secret scan (spec 08 check 1, #258): gitleaks, pinned exactly, over the whole repository.
// 1. Every commit reachable from HEAD (`gitleaks git`, history included, so a secret committed and
//    later removed is still found). About 3 s for the whole history.
// 2. What is not committed yet: tracked changes, staged or not, and untracked files git does not
//    ignore. They are added to a throwaway copy of the index (GIT_INDEX_FILE), never the real one,
//    and scanned as staged changes against HEAD.
// The rules are gitleaks' defaults; the allowlist is the repository's .gitleaks.toml (paths) and
// .gitleaksignore (single findings by fingerprint), and `gitleaks:allow` comments are ignored, so
// those two files are the whole allowlist. Findings are printed redacted.
//
// gitleaks is a single binary from its GitHub release, checked against the sha256 pinned below and
// kept in node_modules/.cache/gitleaks/<version>/: the network is used once per machine (and per CI
// run), never by the scan. No account and no service.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "8.30.1";
// From the release's gitleaks_8.30.1_checksums.txt.
const ARCHIVES = {
  "darwin-arm64": [
    "darwin_arm64",
    "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5",
  ],
  "darwin-x64": ["darwin_x64", "dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709"],
  "linux-arm64": [
    "linux_arm64",
    "e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080",
  ],
  "linux-x64": ["linux_x64", "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"],
};

// gitleaks exits 1 on a fatal error too; leaks get their own code.
const LEAKS_FOUND = 3;

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(APP, "node_modules", ".cache", "gitleaks", VERSION);
const BIN = path.join(CACHE, "gitleaks");

function fail(message) {
  console.error(`check:secrets: ${message}`);
  process.exit(2);
}

function git(args, options = {}) {
  const result = spawnSync("git", args, { cwd: APP, encoding: "utf8", ...options });
  if (result.error) fail(`git ${args.join(" ")}: ${result.error.message}`);
  if (result.status !== 0) fail(`git ${args.join(" ")}: ${(result.stderr ?? "").trim()}`);
  return result.stdout.trim();
}

async function install() {
  if (existsSync(BIN)) return;
  const archive = ARCHIVES[`${process.platform}-${process.arch}`];
  if (!archive) fail(`no pinned gitleaks for ${process.platform}-${process.arch}`);
  const [platform, sha256] = archive;
  const name = `gitleaks_${VERSION}_${platform}.tar.gz`;
  const url = `https://github.com/gitleaks/gitleaks/releases/download/v${VERSION}/${name}`;
  console.log(`check:secrets: downloading gitleaks ${VERSION} once (${name})`);
  const response = await fetch(url);
  if (!response.ok) fail(`${url}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== sha256) fail(`${name}: sha256 ${actual}, expected ${sha256}`);
  const temp = mkdtempSync(path.join(tmpdir(), "gitleaks-"));
  try {
    writeFileSync(path.join(temp, name), bytes);
    const tar = spawnSync("tar", ["-xzf", name, "gitleaks"], { cwd: temp, encoding: "utf8" });
    if (tar.status !== 0) fail(`tar: ${tar.stderr.trim()}`);
    // Copied under a temporary name and renamed into place, so an interrupted install leaves no
    // binary that a later run would trust.
    mkdirSync(CACHE, { recursive: true });
    const partial = `${BIN}.${process.pid}.partial`;
    copyFileSync(path.join(temp, "gitleaks"), partial);
    chmodSync(partial, 0o755);
    renameSync(partial, BIN);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function gitleaks(label, args, env = {}) {
  console.log(`check:secrets: ${label}`);
  const result = spawnSync(
    BIN,
    [
      "git",
      ...args,
      "--config",
      path.join(ROOT, ".gitleaks.toml"),
      "--gitleaks-ignore-path",
      path.join(ROOT, ".gitleaksignore"),
      "--ignore-gitleaks-allow",
      "--exit-code",
      String(LEAKS_FOUND),
      "--redact",
      "--no-banner",
      "--verbose",
      ROOT,
    ],
    { stdio: "inherit", env: { ...process.env, ...env } },
  );
  if (result.error) fail(result.error.message);
  // Leaks exit with LEAKS_FOUND; any other failure (a bad .gitleaks.toml, git failing) is not a
  // finding and stops the check.
  if (result.status === LEAKS_FOUND) return false;
  if (result.status !== 0)
    fail(`gitleaks ${args.join(" ")} failed (exit ${result.status ?? result.signal})`);
  return true;
}

const ROOT = git(["rev-parse", "--show-toplevel"]);

// A shallow clone holds part of the history and shows its oldest commit as adding every file. The
// scan would miss a secret committed and removed before that commit, and would report under that
// commit the findings .gitleaksignore names under their own: five on a cloud session's one-commit
// clone (#471). So it stops and says how to get the history.
if (git(["rev-parse", "--is-shallow-repository"]) === "true") {
  fail(
    "this clone is shallow, and the scan needs every commit reachable from HEAD. Fetch the history first: git fetch --unshallow origin (in a cloud session, tools/cloud-setup.sh does)",
  );
}

await install();

let ok = gitleaks("every commit reachable from HEAD", ["--log-opts=HEAD"]);

// The working tree's changes, through a copy of the index so the real one is never touched.
const indexDir = mkdtempSync(path.join(tmpdir(), "secret-scan-index-"));
try {
  const index = path.join(indexDir, "index");
  const realIndex = git(["rev-parse", "--path-format=absolute", "--git-path", "index"]);
  if (existsSync(realIndex)) copyFileSync(realIndex, index);
  const env = { GIT_INDEX_FILE: index };
  git(["add", "--all", "--", ROOT], { env: { ...process.env, ...env } });
  const changed = git(["diff", "--cached", "--name-only", "HEAD"], {
    env: { ...process.env, ...env },
  });
  if (changed === "") console.log("check:secrets: no uncommitted changes");
  else ok = gitleaks("uncommitted changes and untracked files", ["--staged"], env) && ok;
} finally {
  rmSync(indexDir, { recursive: true, force: true });
}

if (!ok) {
  console.error(
    "check:secrets: secrets found (redacted above). Remove them and rotate them; a false positive goes into .gitleaks.toml or .gitleaksignore with its reason.",
  );
  process.exit(1);
}
console.log("check:secrets: no secrets found");
