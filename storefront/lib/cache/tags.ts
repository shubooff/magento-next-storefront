import { cacheTag } from "next/cache";

import { currentDeployment } from "@/lib/config/env";
import type { StoreContext } from "@/lib/store/request";

import {
  ALL_TAG,
  BARE_CATEGORY_TAG,
  BARE_CMS_BLOCK_TAG,
  BARE_CMS_PAGE_TAG,
  BARE_PRODUCT_TAG,
  categoryListingTag,
  categoryTag,
  cmsBlockIdentifierTag,
  cmsBlockIdTag,
  cmsPageTag,
  configTag,
  entityIdFromUid,
  navTag,
  productTag,
  skuTag,
} from "./tag-names";

// The tag helpers of spec 01, section 4. Each applies the entity tag, its bare sibling and
// magento:all together. Cached functions call these, never cacheTag directly (spec 00, rule 4).

/** A product or category as Magento's GraphQL returns it: `uid` is the base64 of the numeric ID. */
export type EntityRef = { readonly uid: string };

/** `id` is Magento's `page_id` (Shubo_ContentGraphQl); absent when the page was not found. */
export type CmsPageRef = { readonly id?: number | null };

export type CmsBlockRef = { readonly identifier: string; readonly id?: number | null };

/**
 * Most distinct tags one helper call puts on an entry. Above it, the per-entity tags are dropped
 * for that entry and only the bare tag and magento:all remain. A helper cannot see the tags other
 * calls put on the same entry (Next.js keeps them in an internal store, and a nested cached
 * function passes its tags up to the entry that calls it), so the per-entry limit of 128 is checked
 * where it can be counted: `scripts/check-rules.mjs` (spec 00, rule 4) adds up the most tags an
 * entry's helper calls, plain functions and nested cached functions can add, and fails above 128.
 * 100 leaves 28 for the entry's other helpers.
 */
export const TAG_BUDGET = 100;

function warn(message: string, detail: Record<string, unknown>): void {
  console.warn(`Cache tags: ${message}`, detail);
  if (isLocal()) console.error(`\n*** CACHE TAGS: ${message} ***\n`, detail);
}

function isLocal(): boolean {
  try {
    return currentDeployment() === "local";
  } catch {
    return false;
  }
}

function apply(tags: Iterable<string>): void {
  cacheTag(...new Set(tags));
}

/**
 * Applies the per-entity tags with their bare tag and magento:all, or only the bare tag and
 * magento:all when the call would exceed TAG_BUDGET.
 */
function applyFamily(helper: string, bare: string, entityTags: ReadonlySet<string>): void {
  const fixed = [bare, ALL_TAG];
  const total = entityTags.size + fixed.length;
  if (total > TAG_BUDGET) {
    warn(`${helper} would put ${total} tags on one entry; using ${bare} instead`, {
      helper,
      tags: total,
      budget: TAG_BUDGET,
    });
    apply(fixed);
    return;
  }
  apply([...entityTags, ...fixed]);
}

function idFromRef(helper: string, ref: EntityRef): number | null {
  const id = entityIdFromUid(ref.uid);
  if (id === null) warn(`${helper} got a uid that is not a numeric ID`, { helper, uid: ref.uid });
  return id;
}

function entityTags(
  helper: string,
  refs: Iterable<EntityRef>,
  build: (id: number) => string | null,
): Set<string> {
  const tags = new Set<string>();
  for (const ref of refs) {
    const id = idFromRef(helper, ref);
    const tag = id === null ? null : build(id);
    if (tag !== null) tags.add(tag);
  }
  return tags;
}

/** `cat_p_<id>`, `cat_p`, `magento:all`. */
export function tagProduct(product: EntityRef): void {
  applyFamily("tagProduct", BARE_PRODUCT_TAG, entityTags("tagProduct", [product], productTag));
}

/**
 * `cat_p_<id>` for each product shown and `sku:<sku>` for each SKU the entry asked for, found or
 * not, with bare `cat_p` and `magento:all`. Every listing and product block calls this once per
 * entry with all its products and SKUs, so the budget covers both lists together (#138).
 */
export function tagProducts(products: Iterable<EntityRef>, skus: Iterable<string> = []): void {
  const tags = entityTags("tagProducts", products, productTag);
  for (const tag of skuTags("tagProducts", skus)) tags.add(tag);
  applyFamily("tagProducts", BARE_PRODUCT_TAG, tags);
}

/** `tagProducts([], skus)`: for an entry that asked for SKUs and shows no product. */
export function tagSkus(skus: Iterable<string>): void {
  applyFamily("tagSkus", BARE_PRODUCT_TAG, skuTags("tagSkus", skus));
}

function skuTags(helper: string, skus: Iterable<string>): Set<string> {
  const tags = new Set<string>();
  for (const sku of skus) {
    const tag = skuTag(sku);
    if (tag === null) warn(`${helper} got a SKU that cannot be a tag`, { helper, sku });
    else tags.add(tag);
  }
  return tags;
}

/** `cat_c_<id>`, `cat_c`, `magento:all`. */
export function tagCategory(category: EntityRef): void {
  applyFamily("tagCategory", BARE_CATEGORY_TAG, entityTags("tagCategory", [category], categoryTag));
}

/**
 * `cat_c_<id>` for each category, bare `cat_c` and `magento:all`: an entry that shows several
 * categories' names or paths (a product's breadcrumb trail) refreshes when any of them is saved.
 */
export function tagCategories(categories: Iterable<EntityRef>): void {
  applyFamily(
    "tagCategories",
    BARE_CATEGORY_TAG,
    entityTags("tagCategories", categories, categoryTag),
  );
}

/** `cat_c_p_<id>`, with bare `cat_c` (a burst collapses `cat_c_p_` tags into it) and `magento:all`. */
export function tagCategoryListing(category: EntityRef): void {
  applyFamily(
    "tagCategoryListing",
    BARE_CATEGORY_TAG,
    entityTags("tagCategoryListing", [category], categoryListingTag),
  );
}

/** Bare `cat_p` and `magento:all`, for entries over every product (sitemap shards). */
export function tagAllProducts(): void {
  apply([BARE_PRODUCT_TAG, ALL_TAG]);
}

/** Bare `cat_c` and `magento:all`. */
export function tagAllCategories(): void {
  apply([BARE_CATEGORY_TAG, ALL_TAG]);
}

/** Bare `cms_p` and `magento:all`. */
export function tagAllCmsPages(): void {
  apply([BARE_CMS_PAGE_TAG, ALL_TAG]);
}

/** `cms_p_<id>` when the page has an ID, `cms_p`, `magento:all`. */
export function tagCmsPage(page: CmsPageRef): void {
  const tags = new Set<string>();
  if (page.id != null) {
    const tag = cmsPageTag(page.id);
    if (tag === null) warn("tagCmsPage got an invalid ID", { helper: "tagCmsPage", id: page.id });
    else tags.add(tag);
  }
  applyFamily("tagCmsPage", BARE_CMS_PAGE_TAG, tags);
}

/** `cms_b_<id>` when known, `cms_b_<identifier>`, `cms_b`, `magento:all`. */
export function tagCmsBlock(block: CmsBlockRef): void {
  const tags = new Set<string>();
  if (block.id != null) {
    const tag = cmsBlockIdTag(block.id);
    if (tag === null)
      warn("tagCmsBlock got an invalid ID", { helper: "tagCmsBlock", id: block.id });
    else tags.add(tag);
  }
  const byIdentifier = cmsBlockIdentifierTag(block.identifier);
  if (byIdentifier === null) {
    warn("tagCmsBlock got an identifier that cannot be a tag", {
      helper: "tagCmsBlock",
      identifier: block.identifier,
    });
  } else {
    tags.add(byIdentifier);
  }
  applyFamily("tagCmsBlock", BARE_CMS_BLOCK_TAG, tags);
}

/** `config:<store>` and `magento:all`. */
export function tagConfig(store: StoreContext): void {
  const tag = configTag(store.code);
  if (tag === null) warn("tagConfig got an invalid store code", { store: store.code });
  apply(tag === null ? [ALL_TAG] : [tag, ALL_TAG]);
}

/** `nav:<store>` and `magento:all`. */
export function tagNav(store: StoreContext): void {
  const tag = navTag(store.code);
  if (tag === null) warn("tagNav got an invalid store code", { store: store.code });
  apply(tag === null ? [ALL_TAG] : [tag, ALL_TAG]);
}
