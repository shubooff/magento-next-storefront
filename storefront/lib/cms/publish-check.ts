import "server-only";

import type { Config } from "@puckeditor/core";

import { serverConfig } from "@/blocks/config.server";
import { BLOCKS } from "@/blocks/registry";
import type { BlockDefinition } from "@/blocks/registry";
import { anchorProblems } from "@/lib/cms/anchors";
import { isRecord } from "@/lib/is-record";
import type { StoreContext } from "@/lib/store/request";

import { fetchCategoryTilesByUid, fetchProductTilesBySku } from "./operations";
import { migratedTree } from "./tree";
import type { PublishProblem } from "./types";

// The check before a publish (spec 04, section 6): every block of the draft against its schema, as the
// live renderer will read it (`readTree`), and every product and category it refers to against what
// Magento shows in the store. A block the renderer would drop stops the publish; a reference Magento
// does not show is a warning, since it only drops out on the shop (section 4.3).

const config: Config = serverConfig;

// The lookups' page size, the editor's own maximum per call (`/editor/api/products/by-sku`).
const LOOKUP_SIZE = 48;

type Owner = { readonly block: string; readonly type: string };

export type TreeCheck = {
  /** What stops the publish. */
  readonly errors: readonly PublishProblem[];
  /** Every product and category reference, by SKU and uid, with the blocks that hold it. */
  readonly products: ReadonlyMap<string, readonly (Owner & { name: string })[]>;
  readonly categories: ReadonlyMap<string, readonly (Owner & { name: string })[]>;
};

function add<V>(map: Map<string, V[]>, key: string, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * Product references (`{ sku, id, name }`, and links of kind `product`) and category references
 * (`{ uid, id, name, url_path }`, and links of kind `category`) anywhere in a block's own props.
 */
function collectReferences(
  value: unknown,
  owner: Owner,
  products: Map<string, (Owner & { name: string })[]>,
  categories: Map<string, (Owner & { name: string })[]>,
): void {
  if (Array.isArray(value)) {
    for (const item of value) collectReferences(item, owner, products, categories);
    return;
  }
  if (!isRecord(value)) return;
  const name = typeof value.name === "string" ? value.name : "";
  if (typeof value.sku === "string" && typeof value.id === "number") {
    add(products, value.sku, { ...owner, name });
  } else if (typeof value.uid === "string" && typeof value.url_path === "string") {
    add(categories, value.uid, { ...owner, name });
  } else {
    for (const item of Object.values(value)) collectReferences(item, owner, products, categories);
  }
}

/** The blocks of the draft against their schemas, and the references they hold. */
export function checkTree(
  json: string,
  schemaVersion: number,
  blocks: Readonly<Record<string, BlockDefinition>> = BLOCKS,
): TreeCheck {
  const errors: PublishProblem[] = [];
  const products = new Map<string, (Owner & { name: string })[]>();
  const categories = new Map<string, (Owner & { name: string })[]>();
  const migrated = migratedTree(json, schemaVersion, config);
  if (!migrated.ok) return { errors: [{ kind: "unreadable" }], products, categories };

  const read: { type: string; props: Record<string, unknown> }[] = [];
  // `shown`: inside a block the renderer keeps; the blocks of a dropped one are not on the page.
  const visit = (items: readonly unknown[], shown = true) => {
    for (const item of items) {
      if (!isRecord(item) || typeof item.type !== "string" || !isRecord(item.props)) {
        errors.push({ kind: "invalid", block: null, type: "" });
        continue;
      }
      const { type, props } = item;
      const block = typeof props.id === "string" ? props.id : null;
      const definition = Object.hasOwn(blocks, type) ? blocks[type] : undefined;
      if (!definition) {
        errors.push({ kind: "unknown", block, type });
        continue;
      }
      const slots = definition.slots ?? [];
      const own: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(props))
        if (!slots.includes(name)) own[name] = value;
      const valid = block !== null && definition.schema.safeParse(own).success;
      if (!valid) {
        errors.push({ kind: "invalid", block, type });
      } else {
        if (shown) read.push({ type, props });
        collectReferences(own, { block, type }, products, categories);
      }
      for (const slot of slots) {
        const value = props[slot];
        if (Array.isArray(value)) visit(value, shown && valid);
      }
    }
  };
  visit(migrated.tree.content);
  // The shop would show these blocks without their anchor, so links to it would lead nowhere (D-242).
  for (const { block, kind } of anchorProblems(read).problems) {
    errors.push({
      kind: kind === "taken" ? "anchorTaken" : "anchorInvalid",
      block: String(block.props.id),
      type: block.type,
      anchor: String(block.props.anchor),
    });
  }
  return { errors, products, categories };
}

function chunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += LOOKUP_SIZE) out.push(list.slice(i, i + LOOKUP_SIZE));
  return out;
}

/**
 * The references Magento does not show in the store, one warning per block that holds one. A lookup
 * that fails is one `unchecked` warning: the editor decides whether to publish without the check.
 */
export async function referenceWarnings(
  store: StoreContext,
  check: TreeCheck,
): Promise<PublishProblem[]> {
  const skus = [...check.products.keys()];
  const uids = [...check.categories.keys()];
  let shownSkus: Set<string>;
  let shownUids: Set<string>;
  try {
    const [products, categories] = await Promise.all([
      Promise.all(chunks(skus).map((part) => fetchProductTilesBySku(store, part))),
      Promise.all(chunks(uids).map((part) => fetchCategoryTilesByUid(store, part))),
    ]);
    shownSkus = new Set(products.flat().map((tile) => tile.sku));
    shownUids = new Set(categories.flat().map((tile) => tile.uid));
  } catch (error) {
    console.error("editor: the references could not be checked before a publish", {
      error: String(error),
    });
    return [{ kind: "unchecked" }];
  }
  const warnings: PublishProblem[] = [];
  for (const sku of skus) {
    if (shownSkus.has(sku)) continue;
    for (const owner of check.products.get(sku) ?? []) {
      warnings.push({ kind: "missingProduct", ...owner, sku });
    }
  }
  for (const uid of uids) {
    if (shownUids.has(uid)) continue;
    for (const owner of check.categories.get(uid) ?? []) {
      warnings.push({ kind: "missingCategory", ...owner, uid });
    }
  }
  return warnings;
}
