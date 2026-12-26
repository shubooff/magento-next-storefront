import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { test } from "@playwright/test";

import { graphqlPostResponse } from "../support/magento";

// #176: what documents that nest product lists cost Magento. A measurement for the proposal, not a check.

const run = promisify(execFile);
const FACTS = path.join(os.tmpdir(), "nested-lists-facts.txt");
let lines: string[] = [];
const SECONDS = 30;

type Result = { id: string; mode: string; end: string; ms: number; error?: string | null };

function log(text: string): void {
  lines.push(text);
}

// A cloud session reads the job's log, where check:local prints a failed test's error (40 lines), not
// the artifact. So each measurement ends in an error that holds its results.
function report(): never {
  const text = lines.join("\n");
  lines = [];
  throw new Error(`RESULTS\n${text}`);
}

async function facts(): Promise<string> {
  if (!existsSync(FACTS)) writeFileSync(FACTS, await php("facts.php", "2G"));
  return readFileSync(FACTS, "utf8");
}

async function largestCategory(): Promise<string> {
  return /"categories by products[^{]*\{\s*"(\d+)"/.exec(await facts())?.[1] ?? "2";
}

async function php(file: string, memory: string, ...args: string[]): Promise<string> {
  const code = readFileSync(path.join(__dirname, "measure", file), "utf8");
  try {
    const { stdout } = await run(
      path.join(process.cwd(), "../magento/cli/docker/shell"),
      [
        "-c",
        `exec timeout ${SECONDS + 60} php -d memory_limit=${memory} -r "$0" -- "$@"`,
        code,
        ...args,
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    return stdout;
  } catch (error) {
    const failed = error as Error & { stdout?: string; stderr?: string };
    return `${failed.stdout ?? ""}\n${failed.stderr ?? ""}`;
  }
}

async function measure(id: string, query: string, mode = "developer"): Promise<Result> {
  // Staging's and production's memory limit for a web request (docker/php/fpm-pool.*.conf).
  const said = await php(
    "nested-lists.php",
    "756M",
    JSON.stringify({ id, query, mode, seconds: SECONDS }),
  );
  const line = said.split("\n").find((text) => text.startsWith("RESULT "));
  const result = line
    ? (JSON.parse(line.slice(7)) as Result)
    : { id, mode, end: `no result: ${said.trim().slice(-300)}`, ms: -1 };

  log(JSON.stringify(result));
  return result;
}

const TILE = `sku name url_key small_image { url } price_range { minimum_price { final_price { value } regular_price { value } } }`;

function nested(category: string, levels: number, size: number, leaf = "sku"): string {
  let inner = leaf;
  for (let level = 1; level < levels; level++)
    inner = `sku categories { products(pageSize: ${size}) { items { ${inner} } } }`;
  return `{ categoryList(filters: { ids: { eq: "${category}" } }) { products(pageSize: ${size}) { items { ${inner} } } } }`;
}

const all = (size: number, fields: string): string =>
  `{ products(filter: { price: { from: "0.01" } }, pageSize: ${size}) { items { ${fields} } } }`;
const variants = (fields: string): string =>
  `... on ConfigurableProduct { variants { product { ${fields} } } }`;
const bundle = (fields: string): string =>
  `... on BundleProduct { items { options { product { ${fields} } } } }`;
const grouped = (fields: string): string =>
  `... on GroupedProduct { items { product { ${fields} } } }`;

test.describe.configure({ timeout: 20 * 60_000 });

test("category products", async () => {
  const category = await largestCategory();
  log(`category ${category}`);
  for (const size of [5, 20, 100]) {
    for (let levels = 1; levels <= 6; levels++) {
      const result = await measure(
        `category products, size ${size}, levels ${levels}`,
        nested(category, levels, size),
      );
      if (result.end !== "answered") break;
    }
  }
  report();
});

test("tiles and variants under category products", async () => {
  const category = await largestCategory();
  log(`category ${category}`);
  for (const levels of [1, 2, 3]) {
    const tile = await measure(
      `tiles, size 20, levels ${levels}`,
      nested(category, levels, 20, TILE),
    );
    if (tile.end !== "answered") break;
    const deep = await measure(
      `variants' tiles, size 20, levels ${levels}`,
      nested(category, levels, 20, `sku ${variants(TILE)}`),
    );
    if (deep.end !== "answered") break;
  }
  report();
});

test("variants, bundle and grouped items", async () => {
  for (const size of [20, 100, 1000]) {
    await measure(`plain, size ${size}`, all(size, TILE));
    await measure(`variants, size ${size}`, all(size, `sku ${variants(TILE)}`));
    await measure(`bundle items, size ${size}`, all(size, `sku ${bundle(TILE)}`));
    await measure(`grouped items, size ${size}`, all(size, `sku ${grouped(TILE)}`));
  }
  report();
});

test("linked products", async () => {
  await measure(
    "related 2 levels, size 20",
    all(20, `sku related_products { sku related_products { ${TILE} } }`),
  );
  await measure(
    "related 2 levels with variants, size 20",
    all(20, `sku related_products { sku related_products { sku ${variants(TILE)} } }`),
  );
  report();
});

test("production mode", async () => {
  const category = await largestCategory();
  log(`category ${category}`);
  for (const [id, query] of [
    ["category products, size 20, levels 2", nested(category, 2, 20)],
    ["category products, size 20, levels 3", nested(category, 3, 20)],
    ["category products, size 5, levels 6", nested(category, 6, 5)],
    ["category products, size 5, levels 7", nested(category, 7, 5)],
    ["plain, size 1000", all(1000, TILE)],
    ["variants, size 1000", all(1000, `sku ${variants(TILE)}`)],
  ] as const)
    await measure(id, query, "production");
  report();
});

test("over HTTP", async () => {
  const category = await largestCategory();
  log(`category ${category}`);
  for (const [id, query] of [
    ["category products, size 20, levels 2", nested(category, 2, 20)],
    ["variants, size 1000", all(1000, `sku ${variants(TILE)}`)],
  ] as const) {
    const from = Date.now();
    const response = await graphqlPostResponse(query, {});
    const body = await response.text();
    log(
      JSON.stringify({
        id,
        status: response.status,
        ms: Date.now() - from,
        kb: Math.round(body.length / 1024),
      }),
    );
  }
  report();
});

for (let part = 0; part < 4; part++)
  test(`facts ${part}`, async () => {
    const text = (await facts()).split("\n").filter((line) => line.trim() !== "");
    log(text.slice(part * 36, (part + 1) * 36).join("\n"));
    report();
  });
