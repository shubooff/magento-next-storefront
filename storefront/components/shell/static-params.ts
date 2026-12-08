import { notFound } from "next/navigation";

import { isNotFoundError } from "@/lib/magento/not-found";
import { storeFromCode } from "@/lib/store/request";
import type { StoreContext } from "@/lib/store/request";

/**
 * The value generateStaticParams falls back to (spec 01, section 6): never a real URL key or
 * identifier, and it renders not-found without asking Magento.
 */
export const PLACEHOLDER_PARAM = "__placeholder__";

/** The parent params a page's generateStaticParams receives: the root layout's store code. */
export type StoreStaticParams = { readonly params: { readonly store: string } };

/**
 * A route's generateStaticParams from its warm-up list (spec 01, section 6; D-080). An empty list,
 * or one that cannot be read, gives the placeholder alone, so the list never fails a build: the
 * route's other params are then rendered on their first visit.
 */
export async function warmUpParams<T>(
  route: string,
  { params }: StoreStaticParams,
  list: (store: StoreContext) => Promise<readonly T[]>,
  placeholder: T,
): Promise<T[]> {
  try {
    const values = await list(storeFromCode(params.store));
    if (values.length > 0) return [...values];
    console.warn("Warm-up: the list is empty; prerendering the placeholder", {
      route,
      store: params.store,
    });
  } catch (error) {
    console.warn("Warm-up: the list could not be read; prerendering the placeholder", {
      route,
      store: params.store,
      error,
    });
  }
  return [placeholder];
}

/** The not-found view for the placeholder, or for an entity a get* function reports missing. */
export async function orNotFound<T>(key: string, read: () => Promise<T>): Promise<T> {
  if (key === PLACEHOLDER_PARAM) notFound();
  try {
    return await read();
  } catch (error) {
    if (isNotFoundError(error)) notFound();
    throw error;
  }
}
