import "server-only";
import { z } from "zod";

import { MAX_COUPON_CODE_LENGTH, MAX_LINE_QUANTITY } from "./types";

// What the buy box sends to `addToCart` and how it becomes Magento's `CartItemInput` (spec 05,
// section 4.4): one function, with a test per product type. P5-1 adds simple, virtual and
// configurable products; P5-8 adds bundle, grouped and downloadable ones.

const SKU = z.string().trim().min(1).max(64);
/** A Magento option value UID: base64 of `configurable/<attribute>/<value>` and the like. */
const OPTION_UID = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9+/=]+$/);

export const quantitySchema = z.number().int().min(1).max(MAX_LINE_QUANTITY);

/** A discount code as `applyCoupon` takes it; the coupon form checks the same limit, without Zod. */
export const couponCodeSchema = z.string().trim().min(1).max(MAX_COUPON_CODE_LENGTH);

/** The buy box's choice, as the action accepts it. No cart ID: the cookie names the cart. */
export const addToCartSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("simple"), sku: SKU, quantity: quantitySchema }),
  z.strictObject({
    kind: z.literal("configurable"),
    sku: SKU,
    /** The chosen values' UIDs, one per option. */
    selected: z.array(OPTION_UID).min(1).max(10),
    quantity: quantitySchema,
  }),
]);

export type AddToCartInput = z.infer<typeof addToCartSchema>;

/** Magento's `CartItemInput`, as much of it as the storefront sends. */
export type CartItemRequest = {
  readonly sku: string;
  readonly quantity: number;
  readonly selected_options?: readonly string[];
};

export function toCartItem(input: AddToCartInput): CartItemRequest {
  switch (input.kind) {
    case "simple":
      return { sku: input.sku, quantity: input.quantity };
    case "configurable":
      // The parent's SKU with the values' UIDs: Magento adds the child as a configurable line.
      // A child's SKU with `parent_sku` would add it as a plain simple line (checked on 2.4.9).
      return { sku: input.sku, quantity: input.quantity, selected_options: input.selected };
  }
}
