import type { CustomerSession } from "@/lib/session/cookies";

/**
 * The session a Magento customer token gives (spec 05, section 2): the token, its `exp` and the
 * customer's ID (`uid`). Magento issues HS256 JWTs with these claims (checked in P0-7); the
 * storefront reads them without verifying the signature, since the token comes straight from
 * Magento, which verifies it on every use. Null for anything else.
 */
export function sessionFromToken(token: string, now = Date.now()): CustomerSession | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof claims !== "object" || claims === null) return null;
  const { exp, uid } = claims as { exp?: unknown; uid?: unknown };
  const customerId = typeof uid === "string" ? Number(uid) : uid;
  if (!Number.isSafeInteger(exp) || !Number.isSafeInteger(customerId)) return null;
  if ((customerId as number) <= 0 || (exp as number) <= Math.floor(now / 1000)) return null;
  return { token, expiresAt: exp as number, customerId: customerId as number };
}
