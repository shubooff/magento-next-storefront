// THROWAWAY (#706), never merged: this branch only measures; see tools/measure-706/run.sh.
import { spawnSync } from "node:child_process";

const { status } = spawnSync("bash", ["../tools/measure-706/run.sh"], { stdio: "inherit" });
process.exit(status ?? 1);
