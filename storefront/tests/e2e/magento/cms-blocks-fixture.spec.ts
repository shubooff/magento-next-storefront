import { expect, test } from "@playwright/test";

import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

import { graphqlGet } from "../support/magento";

// Shubo_E2eFixtures' `e2e-cms-blocks` (P3-6) and the storefront's acceptance tree are one tree written
// twice. The fixtures fill in each install's entity IDs; the storefront's copy holds local Magento's,
// which its recordings were made from. So the two are compared with each reference's IDs set aside,
// and the IDs in Magento's copy are checked against Magento's own answers. Needs
// `shubo:e2e-fixtures:install` with P3-6's fixtures.

type Ref = { sku?: string; url_path?: string; identifier?: string; id?: number; uid?: string };

/** Every product, category and CMS page reference in a tree (objects with a SKU, path or identifier). */
function references(node: unknown, found: Ref[] = []): Ref[] {
  if (Array.isArray(node)) for (const item of node) references(item, found);
  else if (node && typeof node === "object") {
    const record = node as Record<string, unknown>;
    if ("sku" in record || "url_path" in record || ("identifier" in record && "kind" in record)) {
      found.push(record as Ref);
    }
    for (const value of Object.values(record)) references(value, found);
  }
  return found;
}

/** The tree with each reference's `id` and `uid` replaced, so two installs' trees compare equal. */
function withoutIds(tree: unknown): unknown {
  return JSON.parse(JSON.stringify(tree), (key, value: unknown) =>
    key === "id" && typeof value === "number" ? 0 : key === "uid" ? "" : value,
  );
}

test("Magento's e2e-cms-blocks publishes the storefront's acceptance tree", async () => {
  const { cmsPage } = await graphqlGet<{
    cmsPage: { blocks_json: string | null; blocks_version: number | null } | null;
  }>("query ($id: String!) { cmsPage(identifier: $id) { blocks_json blocks_version } }", {
    id: "e2e-cms-blocks",
  });
  expect(cmsPage, "run shubo:e2e-fixtures:install").not.toBeNull();
  expect(cmsPage?.blocks_version).toBe(1);
  const tree: unknown = JSON.parse(cmsPage?.blocks_json ?? "null");
  expect(withoutIds(tree)).toEqual(withoutIds(ACCEPTANCE_TREE));

  // Each reference names this install's entity, as the editor's pickers store it.
  for (const ref of references(tree)) {
    if (ref.sku === "E2E-NO-SUCH-SKU") continue;
    if (ref.sku) {
      const { products } = await graphqlGet<{ products: { items: { uid: string }[] } }>(
        "query ($sku: String!) { products(filter: { sku: { eq: $sku } }) { items { uid } } }",
        { sku: ref.sku },
      );
      expect(Number(atob(products.items[0]?.uid ?? "")), ref.sku).toBe(ref.id);
    } else if (ref.url_path !== undefined) {
      const { categories } = await graphqlGet<{ categories: { items: { uid: string }[] } }>(
        "query ($path: String!) { categories(filters: { url_path: { eq: $path } }) { items { uid } } }",
        { path: ref.url_path },
      );
      const uid = categories.items[0]?.uid ?? "";
      expect([ref.uid, ref.id], ref.url_path).toEqual([uid, Number(atob(uid))]);
    } else if (ref.identifier) {
      const page = await graphqlGet<{ cmsPage: { page_id: number } | null }>(
        "query ($id: String!) { cmsPage(identifier: $id) { page_id } }",
        { id: ref.identifier },
      );
      expect(page.cmsPage?.page_id, ref.identifier).toBe(ref.id);
    }
  }
});
