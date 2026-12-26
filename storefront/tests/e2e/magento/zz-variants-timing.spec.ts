import { test } from "@playwright/test";

import { CategoryProductsDocument } from "@/lib/graphql/graphql";

import { graphqlGetResponse } from "../support/magento";

// TEMPORARY (#786): what core's `variants` adds to a listing's request, in Magento's time and in the
// answer's size. It fails on purpose: a cloud session reads a run's log and not its artifacts.
// Removed before the pull request is reviewed.

const TODAY = CategoryProductsDocument.toString();
const WITH_VARIANTS = TODAY.replace(
  "configurable_options {",
  "variants { attributes { code value_index } product { small_image { url label } } } configurable_options {",
);
const RUNS = 25;

/** One request Varnish has never seen: a comment makes its address its own. */
async function ask(document: string, filter: object) {
  const query = `# ${Date.now()}-${Math.random().toString(36).slice(2)}\n${document}`;
  const variables = { filter, sort: { position: "ASC" }, pageSize: 24, currentPage: 1 };
  const start = performance.now();
  const response = await graphqlGetResponse(query, variables, "CategoryProducts");
  const text = await response.text();
  const ms = performance.now() - start;
  const body = JSON.parse(text) as {
    errors?: unknown;
    data: { products: { items: { variants?: unknown[] }[] } };
  };
  if (body.errors) throw new Error(text.slice(0, 500));
  const items = body.data.products.items;
  return {
    ms,
    bytes: text.length,
    items: items.length,
    variants: items.reduce((sum, item) => sum + (item.variants?.length ?? 0), 0),
    cache: response.headers.get("x-magento-cache-debug"),
  };
}

const at = (sorted: number[], share: number) =>
  Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!);

test("what variants add to a listing", async () => {
  test.setTimeout(240_000);
  const lines: string[] = [];
  for (const [name, filter] of [
    ["a full page of 24, no filter", { category_uid: { eq: "NA==" } }],
    ["colour Black", { category_uid: { eq: "NA==" }, color: { eq: "4" } }],
  ] as const) {
    for (const document of [TODAY, WITH_VARIANTS, TODAY, WITH_VARIANTS])
      await ask(document, filter);
    const times: [number[], number[]] = [[], []];
    const last: Awaited<ReturnType<typeof ask>>[] = [];
    // One after the other, the order turned each time, so a slow moment falls on both.
    for (let run = 0; run < RUNS; run += 1) {
      for (const which of run % 2 ? [1, 0] : [0, 1]) {
        const answer = await ask(which ? WITH_VARIANTS : TODAY, filter);
        times[which]!.push(answer.ms);
        last[which] = answer;
      }
    }
    times.forEach((samples, which) => {
      const sorted = samples.toSorted((a, b) => a - b);
      const { ms: _ms, ...answer } = last[which]!;
      lines.push(
        `${name}, ${which ? "with variants" : "today"}: median ${at(sorted, 0.5)} ms, p10 ${at(sorted, 0.1)}, p90 ${at(sorted, 0.9)}; ${JSON.stringify(answer)}`,
      );
    });
  }
  throw new Error(`MEASURED (#786)\n${lines.join("\n")}`);
});
