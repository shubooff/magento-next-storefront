import "server-only";

import { cacheLife } from "next/cache";

import { isTransientMagentoError } from "@/lib/magento/magento";
import { isNotFoundError } from "@/lib/magento/not-found";

// A transient Magento failure inside a cached read (spec 01, section 3, rule 6; D-077; #189).
// Next.js 16.4 records an error thrown inside a 'use cache' function while it prerenders a page
// (the build, a revalidation, a page generated on request, a crawler's blocking render) as a failed
// render, and answers 500, even when the caller catches the error and an error boundary is around
// it. So a cached function returns the failure instead of throwing it:
// - settle(): with a zero lifetime. Next.js leaves an entry that short out of the prerender as a
//   dynamic hole and never serves it again, so the shell keeps the region's fallback. The get*
//   wrapper throws the failure again (orThrow) outside the cache scope, where the render that reads
//   it is a request: the error reaches the region's boundary, or the page's.
// - settle() and NotFoundError: returned too, kept for five minutes (refreshed after one), so the
//   prerender sees the entity missing outside the cache scope, where orNotFound() turns it into
//   notFound() and the page is stored as a real 404 rather than failing (spec 01, section 3, rule 5).
// - settleOr(): for a read that has a fallback value of its own (the store chrome), the fallback,
//   kept as briefly, long enough to be part of the prerender.
// - settle() and a value marked `incomplete` (D-117: an image of its HTML could not be measured):
//   the value, kept as briefly, so the next read a minute later can complete it.
// - settleBriefly(): for the reads only CMS blocks make, on pages that must be fully static (no
//   dynamic hole is allowed there, D-112): the failure kept as briefly, so the prerender has it; the
//   block's guard renders the block empty, and the page is rendered again a minute later.
// Any other error, a bug or misconfiguration included, is thrown as it is.

type MagentoFailure = {
  readonly name: string;
  readonly message: string;
  readonly digest: string;
  readonly operation: string | undefined;
  readonly status: number | undefined;
};

export type Settled<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly failure: MagentoFailure };

/** The shortest lifetime that still lets an entry into a prerender (cacheLife, "Prerendering behavior"). */
const FALLBACK_LIFETIME = { stale: 300, revalidate: 60, expire: 300 };

function failureOf(error: unknown): MagentoFailure | null {
  if (!isTransientMagentoError(error)) return null;
  const { name, message, digest, operation, status } = error as Error & {
    digest: string;
    operation?: string;
    status?: number;
  };
  console.error("Magento read failed", { operation, status, error });
  return { name, message, digest, operation, status };
}

/** Inside a cached function, around its Magento read: a transient failure or NotFoundError becomes a value. */
export async function settle<T>(read: Promise<T>): Promise<Settled<T>> {
  let value: T;
  try {
    value = await read;
  } catch (error) {
    if (isNotFoundError(error)) {
      const { name, message, digest } = error as Error & { digest: string };
      cacheLife(FALLBACK_LIFETIME);
      return { ok: false, failure: { name, message, digest, operation: undefined, status: 404 } };
    }
    const failure = failureOf(error);
    if (failure === null) throw error;
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return { ok: false, failure };
  }
  if (isIncomplete(value)) cacheLife(FALLBACK_LIFETIME);
  return { ok: true, value };
}

/** A value read whole but for a part a later read may complete (D-117). */
function isIncomplete(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { incomplete?: unknown }).incomplete === true
  );
}

/**
 * Inside a cached function whose read only blocks make: as settle(), but a transient failure is kept
 * as briefly as a prerender allows instead of leaving a dynamic hole (D-112).
 */
export async function settleBriefly<T>(read: Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await read };
  } catch (error) {
    const failure = isNotFoundError(error) ? null : failureOf(error);
    if (failure === null) return settle(Promise.reject(error));
    cacheLife(FALLBACK_LIFETIME);
    return { ok: false, failure };
  }
}

/** Inside a cached function, around its Magento read: `fallback` on a transient failure. */
export async function settleOr<T, F>(read: Promise<T>, fallback: F): Promise<T | F> {
  try {
    return await read;
  } catch (error) {
    if (failureOf(error) === null) throw error;
    cacheLife(FALLBACK_LIFETIME);
    return fallback;
  }
}

/**
 * Outside the cache scope: the value, or the failure thrown again with its digest, which tells
 * error boundaries that Magento failed (and whether it was unreachable).
 */
export function orThrow<T>(settled: Settled<T>): T {
  if (settled.ok) return settled.value;
  const { name, message, digest, operation, status } = settled.failure;
  const error = new Error(`${operation ?? "Magento"}: ${message}`);
  throw Object.assign(error, { name, digest, operation, status });
}
