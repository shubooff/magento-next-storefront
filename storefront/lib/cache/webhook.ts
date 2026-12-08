import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import type { Deployment } from "@/lib/config/env";

import {
  ALL_TAG,
  BARE_CATEGORY_TAG,
  BARE_CMS_BLOCK_TAG,
  BARE_CMS_PAGE_TAG,
  BARE_PRODUCT_TAG,
  isValidTag,
} from "./tag-names";

// The revalidation webhook from Shubo_NextCache and the manual endpoint (spec 01, section 5):
// signature, payload and budget. The route handlers in app/api/revalidate/ issue the calls.

/** Seconds a signed timestamp may differ from this server's clock. */
export const TIMESTAMP_TOLERANCE_S = 300;
/** A delivery ID is remembered this long after its calls resolved. */
export const DELIVERY_TTL_MS = 10 * 60 * 1000;
/** The bridge sends at most 100 tags; Vercel accepts at most 128 per entry. */
export const MAX_WEBHOOK_TAGS = 128;
export const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;
export const MAX_MANUAL_TAGS = 20;
export const MAX_MANUAL_BODY_BYTES = 8 * 1024;

export const BUCKET_KEY = "revalidate:bucket";
export const deliveryKey = (id: string): string => `revalidate:delivery:${id}`;

/**
 * Hobby allows 50 calls per second per account, averaged over 30 s and shared by every environment.
 * Production and staging use separate Redis databases, so the budget is split explicitly
 * (at most 28 + 12 per second over any 30 s), leaving room for the manual endpoint (D-042).
 */
export function revalidationBudget(deployment: Deployment): { perSecond: number; burst: number } {
  return deployment === "production" ? { perSecond: 20, burst: 240 } : { perSecond: 8, burst: 120 };
}

const BARE_TAGS = new Set([
  BARE_PRODUCT_TAG,
  BARE_CATEGORY_TAG,
  BARE_CMS_PAGE_TAG,
  BARE_CMS_BLOCK_TAG,
  ALL_TAG,
]);

export function isBareTag(tag: string): boolean {
  return BARE_TAGS.has(tag);
}

/** Tags the bridge may mark immediate: individual CMS pages and blocks, and store config. */
export function isImmediateTag(tag: string): boolean {
  return /^(cms_p_[1-9][0-9]*|cms_b_[\s\S]+|config:[\s\S]+)$/.test(tag);
}

export type SignatureCheck = "ok" | "stale" | "invalid";

const SIGNATURE = /^v1=([0-9a-f]{64})$/;
const TIMESTAMP = /^[0-9]{1,12}$/;

/**
 * X-Shubo-Signature is `v1=<hex HMAC-SHA256(secret, timestamp + "." + raw body)>`, checked against
 * the current and the previous secret with equal-length digests.
 */
export function checkSignature(
  rawBody: Uint8Array,
  timestamp: string | null,
  signature: string | null,
  secrets: readonly string[],
  nowSeconds: number,
): SignatureCheck {
  if (!timestamp || !TIMESTAMP.test(timestamp)) return "invalid";
  if (Math.abs(nowSeconds - Number(timestamp)) > TIMESTAMP_TOLERANCE_S) return "stale";
  const match = signature ? SIGNATURE.exec(signature) : null;
  if (!match) return "invalid";
  const given = Buffer.from(match[1]!, "hex");
  let valid = false;
  for (const secret of secrets) {
    const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest();
    if (timingSafeEqual(expected, given)) valid = true;
  }
  return valid ? "ok" : "invalid";
}

export type WebhookPayload =
  | { mode: "all" }
  | { mode: "tags"; immediate: string[]; others: string[] };

const DELIVERY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isDeliveryId(value: string | null): value is string {
  return value !== null && DELIVERY_ID.test(value);
}

const Tag = z.string().refine(isValidTag);
const tagList = (max: number) => z.array(Tag).max(max);

/**
 * The body `Shubo_NextCache` sends (`Batch::body`, spec 01 section 5). Every key it writes is named,
 * so an unknown key is malformed; the fields the handler does not use are only bounded.
 */
const TIME = z.string().max(64);
const Batch = z.strictObject({
  version: z.literal(1),
  id: z.string().max(64),
  tags: tagList(MAX_WEBHOOK_TAGS),
  immediate: tagList(MAX_WEBHOOK_TAGS).nullish(),
  sent_at: TIME.optional(),
  collapsed: z.record(z.string().max(256), z.number().int().nonnegative()).optional(),
  oldest_change_at: TIME.optional(),
  attempt: z.number().int().nonnegative().optional(),
});
const WebhookBody = z.discriminatedUnion("mode", [
  Batch.extend({ mode: z.literal("tags") }),
  // Everything is invalidated, so the tags are only checked, and may be left out.
  Batch.extend({ mode: z.literal("all"), tags: tagList(MAX_WEBHOOK_TAGS).optional() }),
]);

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * The batch, or null when it is malformed: wrong version, an unknown key, an ID other than the
 * delivery header's, an invalid tag, or an immediate tag that is not one of its tags or may not be
 * immediate.
 */
export function parseWebhookPayload(raw: string, deliveryId: string): WebhookPayload | null {
  const parsed = WebhookBody.safeParse(parseJson(raw));
  if (!parsed.success || parsed.data.id !== deliveryId) return null;
  const body = parsed.data;
  if (body.mode === "all") return { mode: "all" };
  const unique = new Set(body.tags);
  const immediateSet = new Set(body.immediate ?? []);
  for (const tag of immediateSet) {
    if (!unique.has(tag) || !isImmediateTag(tag)) return null;
  }
  return {
    mode: "tags",
    immediate: [...immediateSet],
    others: [...unique].filter((tag) => !immediateSet.has(tag)),
  };
}

export type ManualRequest = { tags: string[]; expire: boolean };

const ManualBody = z.union([
  z.strictObject({ all: z.literal(true) }),
  z.strictObject({ tags: tagList(MAX_MANUAL_TAGS).min(1), expire: z.boolean().optional() }),
]);

/**
 * `{ "tags": [...], "expire"?: boolean }` with 1 to 20 valid tags, or `{ "all": true }`. Expiring
 * (the next read waits) is refused for bare tags, which would refill everything at once.
 */
export function parseManualRequest(raw: string): ManualRequest | null {
  const parsed = ManualBody.safeParse(parseJson(raw));
  if (!parsed.success) return null;
  if ("all" in parsed.data) return { tags: [ALL_TAG], expire: false };
  const unique = [...new Set(parsed.data.tags)];
  const expire = parsed.data.expire === true;
  if (expire && unique.some(isBareTag)) return null;
  return { tags: unique, expire };
}

/** Compares a Bearer token with the expected one in constant time. */
export function bearerMatches(authorization: string | null, expected: string): boolean {
  const match = authorization ? /^Bearer ([^\s]+)$/.exec(authorization) : null;
  if (!match) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(match[1]!), digest(expected));
}

export class BodyTooLarge extends Error {
  override name = "BodyTooLarge";
}

/** Reads the raw body, failing once it passes `maxBytes`. */
export async function readBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new BodyTooLarge(`Body larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
