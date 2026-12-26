import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { test } from "@playwright/test";

import { graphqlPost, graphqlPostResponse } from "../support/magento";

// #176: what documents that nest product lists cost Magento. A measurement for the proposal, not a check.

const run = promisify(execFile);
const LOG = path.join(process.cwd(), ".local-checks/nested-lists.log");
const SECONDS = 30;

type Result = { id: string; mode: string; end: string; ms: number; error?: string | null };

function log(text: string): void {
  mkdirSync(path.dirname(LOG), { recursive: true });
  appendFileSync(LOG, `${text}\n`);
}

async function php(file: string, memory: string, ...args: string[]): Promise<string> {
  const code = readFileSync(path.join(import.meta.dirname, "measure", file), "utf8");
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

test("measure nested product lists", async () => {
  test.setTimeout(40 * 60_000);
  const facts = await php("facts.php", "2G");
  log(facts);
  const ids = /"categories by products[^{]*\{\s*"(\d+)": "?\d+"?,\s*"(\d+)"/.exec(facts);
  const category = ids?.[1] ?? "2";

  log(`\n### Categories in products in categories (category ${category}), only sku`);
  for (const size of [5, 20, 100]) {
    for (let levels = 1; levels <= 6; levels++) {
      const result = await measure(
        `category products, size ${size}, levels ${levels}`,
        nested(category, levels, size),
      );
      if (result.end !== "answered") break;
    }
  }
  log("\n### The same with a tile's fields at the end, and with variants at the end");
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
  log("\n### Variants, bundle and grouped items under one list");
  for (const size of [20, 100, 1000]) {
    await measure(`plain, size ${size}`, all(size, TILE));
    await measure(`variants, size ${size}`, all(size, `sku ${variants(TILE)}`));
    await measure(`bundle items, size ${size}`, all(size, `sku ${bundle(TILE)}`));
    await measure(`grouped items, size ${size}`, all(size, `sku ${grouped(TILE)}`));
  }
  log("\n### Linked products beside them (at most 2 levels, #149)");
  await measure(
    "related 2 levels, size 20",
    all(20, `sku related_products { sku related_products { ${TILE} } }`),
  );
  await measure(
    "related 2 levels with variants, size 20",
    all(20, `sku related_products { sku related_products { sku ${variants(TILE)} } }`),
  );

  log("\n### Production mode: what core stops by itself");
  for (const [id, query] of [
    ["category products, size 20, levels 2", nested(category, 2, 20)],
    ["category products, size 20, levels 3", nested(category, 3, 20)],
    ["category products, size 5, levels 6", nested(category, 6, 5)],
    ["category products, size 5, levels 7", nested(category, 7, 5)],
    ["plain, size 1000", all(1000, TILE)],
    ["variants, size 1000", all(1000, `sku ${variants(TILE)}`)],
  ] as const)
    await measure(id, query, "production");

  log("\n### Over HTTP (developer mode, the web server's own limits)");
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
  await graphqlPost("{ storeConfig { store_code } }");
});
