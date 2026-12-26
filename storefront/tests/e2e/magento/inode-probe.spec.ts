import { execFile } from "node:child_process";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { test } from "@playwright/test";

// Temporary (#770 review, refinement 3): does `docker restart` pick up a single-file bind mount whose
// file was replaced by rename (a new inode, as `git` does on a deploy), or does only a recreate? The
// renew step recreates either way; this settles which comment is correct. Neutral output; removed after.

const run = promisify(execFile);
const docker = (...args: string[]) => run("docker", args, { maxBuffer: 1 << 20 });

test("inode probe: restart vs recreate on a single-file bind mount", async () => {
  test.setTimeout(120_000);
  const dir = mkdtempSync(path.join(tmpdir(), "inode-probe-"));
  const file = path.join(dir, "f");
  const name = `inode-probe-${process.pid}`;
  writeFileSync(file, "one\n");
  const read = async () => (await docker("exec", name, "cat", "/probe/f")).stdout.trim();
  try {
    await docker("rm", "-f", name).catch(() => {});
    await docker(
      "run",
      "-d",
      "--name",
      name,
      "--entrypoint",
      "sleep",
      "-v",
      `${file}:/probe/f:ro`,
      "nginx:1.28",
      "3600",
    );
    const before = await read();
    // Replace by rename: a new inode at the same path, as git writes a changed file.
    const next = path.join(dir, "f.next");
    writeFileSync(next, "two\n");
    renameSync(next, file);
    await docker("restart", name);
    const afterRestart = await read();
    await docker("rm", "-f", name);
    await docker(
      "run",
      "-d",
      "--name",
      name,
      "--entrypoint",
      "sleep",
      "-v",
      `${file}:/probe/f:ro`,
      "nginx:1.28",
      "3600",
    );
    const afterRecreate = await read();
    console.log(`INODE PROBE before=${before} restart=${afterRestart} recreate=${afterRecreate}`);
  } finally {
    await docker("rm", "-f", name).catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
