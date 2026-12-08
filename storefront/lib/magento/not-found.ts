// "Magento has no such entity" (spec 01, section 3, rule 5). get* functions throw it instead of
// returning null, because a thrown error is not cached. A server error that crosses a cache scope
// keeps its digest, so the digest, not the class, is what identifies it. No imports.

const NOT_FOUND_DIGEST_PREFIX = "MAGENTO_NOT_FOUND;";

export class NotFoundError extends Error {
  override name = "NotFoundError";
  readonly digest = `${NOT_FOUND_DIGEST_PREFIX}${crypto.randomUUID()}`;
}

export function isNotFoundError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) return false;
  const { digest } = error;
  return typeof digest === "string" && digest.startsWith(NOT_FOUND_DIGEST_PREFIX);
}
