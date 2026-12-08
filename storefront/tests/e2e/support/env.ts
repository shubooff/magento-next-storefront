import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

// The test runner's settings: the process environment first, then storefront/.env.local, then (local
// only) magento/.env, which cli/setup fills. Values are read here and never printed.
// Playwright runs from storefront/ (scripts/e2e.mjs) and loads specs as CommonJS, without import.meta.
const APP = process.cwd();
const FILES = [path.join(APP, ".env.local"), path.join(APP, "../magento/.env")];

let files: Record<string, string>[] | null = null;

export function testEnv(name: string, fallback = ""): string {
  const fromProcess = process.env[name];
  if (fromProcess) return fromProcess;
  files ??= FILES.filter((file) => existsSync(file)).map(
    (file) => parseEnv(readFileSync(file, "utf8")) as Record<string, string>,
  );
  for (const values of files) {
    if (values[name]) return values[name];
  }
  return fallback;
}

export function requiredTestEnv(name: string): string {
  const value = testEnv(name);
  if (!value) throw new Error(`${name} is not set (environment, .env.local or magento/.env)`);
  return value;
}
