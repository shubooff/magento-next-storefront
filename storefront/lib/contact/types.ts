// The contact form's answer (spec 05 section 7).

/**
 * Sent: Magento accepted the message and mailed it to the shop. Refused: `invalid` names the fields
 * the strict schema refused; `refused` carries Magento's own message, in the store's language (the
 * store's contact form is off, an address its validator does not take, a mail it could not send);
 * `bot` and `unavailable` as the account forms'.
 */
export type ContactResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "invalid"; readonly fields: readonly string[] }
  | { readonly ok: false; readonly reason: "refused"; readonly message: string }
  | { readonly ok: false; readonly reason: "bot" | "unavailable" };
