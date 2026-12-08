import type { Suggestions } from "@/lib/search/types";

// The search query's rules, shared by the search page, the suggest endpoint and the browser
// (spec 03, section 5). No imports from react or next: route handlers and client code use it.

/** Magento's minimum query length (catalog/search/min_query_length): shorter finds nothing. */
export const MIN_QUERY_LENGTH = 3;

/** Longer input is cut: no product name or SKU needs more, and it bounds the cache keys. */
export const MAX_QUERY_LENGTH = 100;

/** Debounce of the suggest requests while typing (spec 03, section 5). */
export const SUGGEST_DEBOUNCE_MS = 200;

/** The search page's path and its query parameter. */
export const SEARCH_PATH = "/search";
export const QUERY_PARAM = "q";

const SUGGEST_PATH = "/api/search/suggest";

/** Trimmed, inner whitespace collapsed to one space, at most MAX_QUERY_LENGTH characters. */
export function normaliseQuery(raw: string | readonly string[] | null | undefined): string {
  const value = typeof raw === "string" ? raw : (raw?.[0] ?? "");
  return Array.from(value.trim().replace(/\s+/g, " ")).slice(0, MAX_QUERY_LENGTH).join("").trim();
}

/**
 * The query the suggest endpoint searches for: normalised and lower-cased, so every spelling of a
 * query shares one CDN entry. Magento's full-text search ignores case; the SKU lookup does not
 * (`skuCandidates`).
 */
export function suggestQuery(raw: string | null | undefined): string {
  return normaliseQuery(raw).toLowerCase();
}

/** Whether a normalised query is long enough to send to Magento. */
export function isSearchable(query: string): boolean {
  return Array.from(query).length >= MIN_QUERY_LENGTH;
}

/**
 * The SKUs an exact lookup tries: Magento's SKU filter is case-sensitive, and the suggest query is
 * lower-cased, so the upper-case form (how SKUs are usually written) is tried too.
 */
export function skuCandidates(query: string): string[] {
  return [...new Set([query, query.toUpperCase()])];
}

/** The search page for a query; the bare search page for an empty one. */
export function searchUrl(query: string): string {
  const normalised = normaliseQuery(query);
  return normalised
    ? `${SEARCH_PATH}?${QUERY_PARAM}=${encodeURIComponent(normalised)}`
    : SEARCH_PATH;
}

/**
 * A normalised query as the path segment of the internal route the proxy rewrites a search to
 * (D-078): base64url of its UTF-8 bytes, so the segment holds no `%`, `/` or other character that a
 * decoding step could change.
 */
export function querySegment(query: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(query)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The query a `querySegment` holds, normalised; null when the segment is not one. */
export function queryFromSegment(segment: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(segment)) return null;
  try {
    const binary = atob(segment.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const query = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return query === normaliseQuery(query) && isSearchable(query) ? query : null;
  } catch {
    return null;
  }
}

/** The suggest endpoint's URL for a query. */
export function suggestUrl(query: string): string {
  return `${SUGGEST_PATH}?${QUERY_PARAM}=${encodeURIComponent(suggestQuery(query))}`;
}

/** The answer for a query that is not searched, or when Magento cannot answer. */
export function noSuggestions(query: string): Suggestions {
  return { query, skuMatch: null, products: [], categories: [] };
}
