import "server-only";

import { createHmac } from "node:crypto";

import { env } from "@/lib/config/env";
import type { StoreContext } from "@/lib/store/request";

// The signed REST client for the CMS editor's calls to Magento (spec 04, section 5, "Wire contract"): every
// call carries the storefront's HMAC signature, and every call after the exchange the editor session token.

const SERVICE = "/V1/shubo-content";
const TIMEOUT_MS = 10_000;

export type EditorRestMethod = "GET" | "POST" | "PUT" | "DELETE";

/**
 * Magento's answer. `status` 0 means no answer arrived (network error or timeout); a call that changes
 * something may then have happened or not.
 */
export type EditorRestResult =
  | { readonly ok: true; readonly status: number; readonly data: unknown }
  | {
      readonly ok: false;
      readonly status: number;
      readonly message: string;
      readonly parameters?: unknown;
    };

export class EditorRestNotConfigured extends Error {
  override name = "EditorRestNotConfigured";
}

/**
 * The path as signed: the query's `&`-separated parts sorted bytewise and empty parts dropped, because
 * Varnish sorts the query of a request with two or more parameters before Magento sees it.
 */
export function canonicalPath(pathWithQuery: string): string {
  const at = pathWithQuery.indexOf("?");
  if (at === -1) return pathWithQuery;
  const parts = pathWithQuery
    .slice(at + 1)
    .split("&")
    .filter((part) => part !== "")
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  const path = pathWithQuery.slice(0, at);
  return parts.length === 0 ? path : `${path}?${parts.join("&")}`;
}

/** `v1=` + hex HMAC-SHA256(secret, timestamp + "." + METHOD + "." + canonical path + "." + body). */
export function signEditorRequest(
  secret: string,
  timestamp: string,
  method: string,
  pathWithQuery: string,
  body: string,
): string {
  const payload = `${timestamp}.${method.toUpperCase()}.${canonicalPath(pathWithQuery)}.${body}`;
  return `v1=${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

function errorBody(text: string): { message: string; parameters?: unknown } {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && "message" in parsed) {
      const { message, parameters } = parsed as { message: unknown; parameters?: unknown };
      return { message: String(message), ...(parameters !== undefined && { parameters }) };
    }
  } catch {
    // Not JSON: a proxy's error page.
  }
  return { message: text.slice(0, 200) };
}

/**
 * Calls `/rest/<store code>/V1/shubo-content<path>` on Magento, so Magento runs it in the store's view. Throws `EditorRestNotConfigured` when MAGENTO_ORIGIN or
 * EDITOR_HMAC_SECRET is unset; never throws for Magento's answer.
 */
export async function editorRest(
  store: StoreContext,
  method: EditorRestMethod,
  path: string,
  options: {
    readonly body?: unknown;
    readonly session?: string;
    readonly now?: number;
    /** Default 10 s; the image upload sends megabytes that Magento then decodes. */
    readonly timeoutMs?: number;
  } = {},
): Promise<EditorRestResult> {
  const origin = env.magentoOrigin;
  const secret = env.editorHmacSecret;
  if (!origin || !secret) {
    throw new EditorRestNotConfigured("MAGENTO_ORIGIN and EDITOR_HMAC_SECRET are needed");
  }
  const url = new URL(`/rest/${encodeURIComponent(store.code)}${SERVICE}${path}`, origin);
  const body = options.body === undefined ? "" : JSON.stringify(options.body);
  const timestamp = String(Math.floor((options.now ?? Date.now()) / 1000));
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Shubo-Timestamp": timestamp,
    "X-Shubo-Signature": signEditorRequest(
      secret,
      timestamp,
      method,
      url.pathname + url.search,
      body,
    ),
  };
  const originSecret = env.originSecret;
  if (originSecret) headers["X-Origin-Secret"] = originSecret;
  if (body) headers["Content-Type"] = "application/json";
  if (options.session) headers["X-Shubo-Editor-Session"] = options.session;

  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      headers,
      ...(body ? { body } : {}),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
    text = await response.text();
  } catch (error) {
    console.error("editor REST: no answer from Magento", { method, path, error: String(error) });
    return { ok: false, status: 0, message: "no answer" };
  }
  if (!response.ok) return { ok: false, status: response.status, ...errorBody(text) };
  try {
    return { ok: true, status: response.status, data: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: 502, message: "Magento answered with something other than JSON" };
  }
}
