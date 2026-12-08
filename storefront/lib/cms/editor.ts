import "server-only";

import { isRecord } from "@/lib/is-record";
import { editorRest } from "@/lib/magento/editor-rest";
import type { StoreContext } from "@/lib/store/request";

import type { EditorEntity } from "./types";

// The editor's entry (spec 04, section 5, step 2): a one-time code from Magento admin becomes an editor
// session.

export type EditorEntry = {
  readonly token: string;
  /** Unix seconds. */
  readonly expiresAt: number;
  readonly store: string;
  readonly entity: EditorEntity;
  /** `<type>:<action>`, as Magento allowed them at the exchange. */
  readonly permissions: readonly string[];
};

/**
 * Why an entry code gave no session: `used` (unknown, used or expired code, or the admin is no longer
 * active), `forbidden` (the admin may not edit that kind of content), `gone` (the page, block or store
 * view no longer exists, or the store view no longer shows it), `wrongStore` (the code is for another
 * store's storefront), `failed` (anything else: a rejected signature, Magento unreachable).
 */
export type EditorEntryRefusal = "used" | "forbidden" | "gone" | "wrongStore" | "failed";

export type EditorEntryResult =
  | { readonly ok: true; readonly entry: EditorEntry }
  | { readonly ok: false; readonly reason: EditorEntryRefusal };

const isId = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

const KEYS = ["token", "expires_at", "store_code", "entity_type", "entity_id", "permissions"];

/** Magento's answer, or null when it has any other shape. */
export function parseEditorEntry(data: unknown): EditorEntry | null {
  if (!isRecord(data) || Object.keys(data).some((key) => !KEYS.includes(key))) return null;
  const { token, expires_at, store_code, entity_type, entity_id, permissions } = data;
  if (
    typeof token !== "string" ||
    !/^[0-9a-f]{64}$/.test(token) ||
    !isId(expires_at) ||
    typeof store_code !== "string" ||
    store_code === "" ||
    (entity_type !== "cms-page" && entity_type !== "cms-block") ||
    !isId(entity_id) ||
    !Array.isArray(permissions) ||
    !permissions.every((p) => typeof p === "string" && /^cms-(page|block):[a-z]+$/.test(p))
  ) {
    return null;
  }
  return {
    token,
    expiresAt: expires_at,
    store: store_code,
    entity: { type: entity_type, id: entity_id },
    permissions: [...(permissions as string[])],
  };
}

/**
 * Exchanges the code at Magento, in the store of the request: Magento starts no session for a code made
 * for another store view. The code is used up whatever the answer.
 */
export async function fetchEditorSession(
  store: StoreContext,
  code: string,
): Promise<EditorEntryResult> {
  const result = await editorRest(store, "POST", "/editor-session/exchange", { body: { code } });
  if (result.ok) {
    const entry = parseEditorEntry(result.data);
    if (entry?.store === store.code) return { ok: true, entry };
    console.error("editor entry: Magento's answer has an unexpected shape or store");
    return { ok: false, reason: "failed" };
  }
  switch (result.status) {
    case 401:
      return { ok: false, reason: "used" };
    case 403:
      return { ok: false, reason: "forbidden" };
    case 404:
      return { ok: false, reason: "gone" };
    case 409:
      return { ok: false, reason: "wrongStore" };
    default:
      // 400 is the storefront's fault: a wrong EDITOR_HMAC_SECRET or a clock out of step (spec 04, step 5).
      console.error("editor entry: the exchange failed", {
        status: result.status,
        message: result.message,
      });
      return { ok: false, reason: "failed" };
  }
}
