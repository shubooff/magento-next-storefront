// An error's `digest` is the only part of a server error that reaches an error boundary in a
// production build, and Next.js keeps a digest the error already carries. MagentoUnavailable
// stamps this prefix on its digest so boundaries can show the "unavailable" view (spec 02,
// section 8). No imports: lib/magento/magento.ts (proxy bundle) and client boundaries share it.

export const UNAVAILABLE_DIGEST_PREFIX = "MAGENTO_UNAVAILABLE;";

/** True for an error that a MagentoUnavailable caused, on the server or in an error boundary. */
export function isUnavailableError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) return false;
  const { digest } = error;
  return typeof digest === "string" && digest.startsWith(UNAVAILABLE_DIGEST_PREFIX);
}
