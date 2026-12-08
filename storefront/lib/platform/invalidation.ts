import "server-only";

import {
  dangerouslyDeleteByTag as vercelDangerouslyDeleteByTag,
  invalidateByTag as vercelInvalidateByTag,
} from "@vercel/functions";
import { revalidateTag } from "next/cache";

import { env, type Deployment } from "@/lib/config/env";
import { expireLocalTags } from "@/lib/platform/runtime-cache";

// Tag invalidation (spec 01 section 5, spec 09 section 9, D-043). One call per array on Vercel, which
// also reaches the route cache's Runtime Cache entries; off Vercel, Next.js's own revalidateTag per
// tag, and the same tags in the in-process runtime cache. Never imported by proxy.ts.

const ON_VERCEL: readonly Deployment[] = ["preview", "staging", "production"];

/** Vercel gave the function no purge API, so a call would resolve without invalidating anything. */
export class PurgeApiMissing extends Error {
  override name = "PurgeApiMissing";
}

type RequestContext = { get?: () => { purge?: unknown } | undefined };

function assertPurgeApi(): void {
  // @vercel/functions reads the same symbol and silently does nothing when `purge` is absent.
  const context = (globalThis as unknown as Record<symbol, RequestContext | undefined>)[
    Symbol.for("@vercel/request-context")
  ];
  if (!context?.get?.()?.purge) {
    throw new PurgeApiMissing("The request has no Vercel purge API");
  }
}

function onVercel(): boolean {
  return ON_VERCEL.includes(env.deployment);
}

/**
 * Marks entries carrying any of `tags` stale: the next read gets the old value and refreshes it in
 * the background. One call for the whole array. Throws when Vercel rejects it (429) or has no
 * purge API (`PurgeApiMissing`).
 */
export async function invalidateByTag(tags: readonly string[]): Promise<void> {
  if (tags.length === 0) return;
  if (onVercel()) {
    assertPurgeApi();
    await vercelInvalidateByTag([...tags]);
    return;
  }
  for (const tag of tags) revalidateTag(tag, "max");
  expireLocalTags(tags);
}

/**
 * Expires entries carrying any of `tags`: the next read waits for a fresh value. For individual
 * CMS and config tags only, never a bare or collapsed tag. Throws as `invalidateByTag` does.
 */
export async function dangerouslyDeleteByTag(tags: readonly string[]): Promise<void> {
  if (tags.length === 0) return;
  if (onVercel()) {
    assertPurgeApi();
    await vercelDangerouslyDeleteByTag([...tags]);
    return;
  }
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  expireLocalTags(tags);
}
