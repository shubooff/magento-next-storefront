import type { CategoryTile, ProductTile } from "@/lib/catalog/types";
import type { PickerCategory, PickerPage, PickerProduct } from "@/lib/cms/types";

// The editor's own route handlers (`/editor/api/*`, spec 04, section 6), called from the fields in the
// browser. Every answer is a result or an `error` the field shows.

export type ApiFailure = {
  readonly ok: false;
  readonly error:
    | "expired"
    | "forbidden"
    | "notFound"
    | "notShown"
    | "tooLarge"
    | "invalid"
    | "failed";
  readonly message?: string;
};
export type ApiResult<T> = ({ readonly ok: true } & T) | ApiFailure;

const ERRORS = new Set([
  "expired",
  "forbidden",
  "notFound",
  "notShown",
  "tooLarge",
  "invalid",
  "failed",
]);

async function call<T extends object>(input: string, init?: RequestInit): Promise<ApiResult<T>> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(input, { cache: "no-store", ...init });
    body = await response.json();
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, error: "failed" };
  }
  if (response.ok && typeof body === "object" && body !== null) return { ok: true, ...(body as T) };
  const { error, message } = (body ?? {}) as { error?: unknown; message?: unknown };
  return {
    ok: false,
    error:
      typeof error === "string" && ERRORS.has(error)
        ? (error as ApiFailure["error"])
        : error === "crossOrigin"
          ? "forbidden"
          : "failed",
    ...(typeof message === "string" && { message }),
  };
}

const query = (params: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();

export function searchProducts(q: string, page: number, signal?: AbortSignal) {
  return call<PickerPage<PickerProduct>>(`/editor/api/products?${query({ q, page })}`, { signal });
}

export function searchCategories(q: string, page: number, signal?: AbortSignal) {
  return call<PickerPage<PickerCategory>>(`/editor/api/categories?${query({ q, page })}`, {
    signal,
  });
}

/**
 * The products Magento still shows, as the shop's listing tiles (ProductCard's data), in the order
 * asked, and the SKUs it does not (missing or disabled). At most 48 SKUs.
 */
export function productTilesBySku(skus: readonly string[], signal?: AbortSignal) {
  const params = new URLSearchParams(skus.map((sku) => ["sku", sku]));
  return call<{ items: ProductTile[]; missing: string[] }>(
    `/editor/api/products/by-sku?${params.toString()}`,
    { signal },
  );
}

/** The categories Magento shows, as category tiles, in the order asked, and the uids it does not. */
export function categoryTilesByUid(uids: readonly string[], signal?: AbortSignal) {
  const params = new URLSearchParams(uids.map((uid) => ["uid", uid]));
  return call<{ items: CategoryTile[]; missing: string[] }>(
    `/editor/api/categories/by-uid?${params.toString()}`,
    { signal },
  );
}

export function findCmsPage(identifier: string) {
  return call<{ id: number; identifier: string; title: string }>(
    `/editor/api/cms-pages?${query({ identifier })}`,
  );
}

/** An image or a video to Magento's media folder; a video's answer has no size. */
export function uploadVideo(file: File) {
  const form = new FormData();
  form.set("file", file);
  return call<{ path: string }>("/editor/api/upload", { method: "POST", body: form });
}

export function uploadImage(file: File) {
  const form = new FormData();
  form.set("file", file);
  return call<{ path: string; width: number; height: number }>("/editor/api/upload", {
    method: "POST",
    body: form,
  });
}
