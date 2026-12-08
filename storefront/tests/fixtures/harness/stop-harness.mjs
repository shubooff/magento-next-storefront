// A stand-in harness for tests/unit/process-group.test.ts (#372): runs one child in a process
// group of its own (scripts/process-group.mjs), as check:local, test:e2e and test:design do.
//
// node stop-harness.mjs leaf      the child starts a grandchild (`sleep`) in its group
// node stop-harness.mjs stubborn  the same, but the child ignores SIGINT
// node stop-harness.mjs nested    the child is this script again, in `leaf` mode
// node stop-harness.mjs prune     a group whose leader exits at once and whose member lives 1 s:
//                                 prints "tracked <n>" just after the leader's exit and 2 s later
//
// Prints "harness <pid>", the child prints "tree <child pid> <grandchild pid>", and a stop prints
// "cleaned <n>" (its onStop clean-up, with the number of groups still tracked, so still running,
// when it ran) before the exit.

import { fileURLToPath } from "node:url";

import { onStop, runInGroup, trackedGroups } from "../../../scripts/process-group.mjs";

const mode = process.argv[2];
const child = (stubborn) => `
  const { spawn } = require("node:child_process");
  ${stubborn ? 'process.on("SIGINT", () => {});' : ""}
  const sleeper = spawn("sleep", ["600"], { stdio: "ignore" });
  console.log("tree " + process.pid + " " + sleeper.pid);
  setInterval(() => {}, 1000);
`;

onStop(() => console.log(`cleaned ${trackedGroups().length}`));
console.log(`harness ${process.pid}`);
if (mode === "prune") {
  await runInGroup("sh", ["-c", "sleep 1 & exit 0"]);
  console.log(`tracked ${trackedGroups().length}`);
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  console.log(`tracked ${trackedGroups().length}`);
  process.exit(0);
}
const status =
  mode === "nested"
    ? await runInGroup(process.execPath, [fileURLToPath(import.meta.url), "leaf"])
    : await runInGroup(process.execPath, ["-e", child(mode === "stubborn")]);
process.exit(status);
