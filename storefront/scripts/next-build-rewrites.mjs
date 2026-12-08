// `next build` rewrites tsconfig.json and next-env.d.ts to point at its output folder's route types.
// The scripts that build into a folder of their own and remove it afterwards (`test:e2e`,
// `test:build-fixtures`) keep both files as they were before the build and put them back.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Reads tsconfig.json and next-env.d.ts now; the returned function puts them back as they were. */
export function keepBuildRewrites(app) {
  const tsconfigPath = path.join(app, "tsconfig.json");
  const tsconfig = readFileSync(tsconfigPath, "utf8");
  const nextEnvPath = path.join(app, "next-env.d.ts");
  const nextEnv = existsSync(nextEnvPath) ? readFileSync(nextEnvPath, "utf8") : null;
  return function restoreRewrites() {
    if (readFileSync(tsconfigPath, "utf8") !== tsconfig) writeFileSync(tsconfigPath, tsconfig);
    if (nextEnv === null) rmSync(nextEnvPath, { force: true });
    else if (!existsSync(nextEnvPath) || readFileSync(nextEnvPath, "utf8") !== nextEnv) {
      writeFileSync(nextEnvPath, nextEnv);
    }
  };
}
