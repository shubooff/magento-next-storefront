// The contact form's limits, with no Zod (D-121): `input.ts`'s strict schema uses them, and so does
// the form's own check in the browser, which only shows errors sooner. The name, address and phone
// are the account forms' (`lib/customer/limits.ts`), so one address is valid everywhere.

export { EMAIL_LENGTH, HTML5_EMAIL, isEmail, NAME_LENGTH, TELEPHONE } from "@/lib/customer/limits";
export { TELEPHONE_LENGTH } from "@/lib/customer/limits";

/**
 * The message, trimmed. Magento sets no limit of its own (`contactUs` only refuses an empty one);
 * this bounds what one request can put in the shop's mailbox.
 */
export const MESSAGE_LENGTH = { min: 1, max: 5000 } as const;

/** The phone as the form sends it, trimmed: empty (no phone) or `TELEPHONE`'s characters. */
export const OPTIONAL_TELEPHONE = /^[0-9+\-(). ]*$/;
