// Pure tag-name builders (spec 01, section 4). Shared by lib/cache/tags.ts and the proxy, so this
// file imports nothing.

/** Vercel's limits on one cached entry and one tag; a tag may not contain a comma. */
export const MAX_TAGS_PER_ENTRY = 128;
export const MAX_TAG_BYTES = 256;

export const ALL_TAG = "magento:all";

export const BARE_PRODUCT_TAG = "cat_p";
export const BARE_CATEGORY_TAG = "cat_c";
export const BARE_CMS_PAGE_TAG = "cms_p";
export const BARE_CMS_BLOCK_TAG = "cms_b";

const UTF8 = new TextEncoder();

/** A tag Vercel accepts: not empty, at most 256 bytes, no comma. */
export function isValidTag(tag: string): boolean {
  return tag !== "" && !tag.includes(",") && UTF8.encode(tag).length <= MAX_TAG_BYTES;
}

function valid(tag: string): string | null {
  return isValidTag(tag) ? tag : null;
}

function isEntityId(id: number): boolean {
  return Number.isSafeInteger(id) && id > 0;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const DIGITS = /^[1-9][0-9]*$/;

/** Magento's `uid` for products and categories is the base64 of the numeric ID. Null when it is not. */
export function entityIdFromUid(uid: string): number | null {
  if (!BASE64.test(uid) || uid.length % 4 !== 0) return null;
  let decoded: string;
  try {
    decoded = atob(uid);
  } catch {
    return null;
  }
  if (!DIGITS.test(decoded)) return null;
  const id = Number(decoded);
  return isEntityId(id) ? id : null;
}

function entityTag(prefix: string, id: number): string | null {
  return isEntityId(id) ? `${prefix}${id}` : null;
}

export function productTag(id: number): string | null {
  return entityTag("cat_p_", id);
}

export function categoryTag(id: number): string | null {
  return entityTag("cat_c_", id);
}

/** Put on a category's product listing by the storefront; Magento never emits it on a response. */
export function categoryListingTag(categoryId: number): string | null {
  return entityTag("cat_c_p_", categoryId);
}

export function cmsPageTag(id: number): string | null {
  return entityTag("cms_p_", id);
}

export function cmsBlockIdTag(id: number): string | null {
  return entityTag("cms_b_", id);
}

// The characters PHP's trim() removes, which is what Magento applies on save.
const PHP_TRIM = /^[ \t\n\r\0\v]+|[ \t\n\r\0\v]+$/g;

/**
 * Magento matches SKUs and block identifiers case-insensitively and trims them on save, so their
 * tags carry this form on both sides; the cache bridge normalises the same way (spec 08, 4.3).
 */
export function normaliseTagValue(value: string): string {
  return value.replace(PHP_TRIM, "").toLowerCase();
}

/** Null when the identifier cannot be a tag (a comma, or too long); the bare `cms_b` still applies. */
export function cmsBlockIdentifierTag(identifier: string): string | null {
  const value = normaliseTagValue(identifier);
  return value === "" ? null : valid(`cms_b_${value}`);
}

/** Null when the SKU cannot be a tag (a comma, or too long); the bare `cat_p` still applies. */
export function skuTag(sku: string): string | null {
  const value = normaliseTagValue(sku);
  return value === "" ? null : valid(`sku:${value}`);
}

export function configTag(storeCode: string): string | null {
  return storeCode === "" ? null : valid(`config:${storeCode}`);
}

export function navTag(storeCode: string): string | null {
  return storeCode === "" ? null : valid(`nav:${storeCode}`);
}
