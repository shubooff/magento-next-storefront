import "server-only";
import { z } from "zod";

import { MAX_COUPON_CODE_LENGTH, MAX_LINE_QUANTITY } from "./types";

// What the buy box sends to `addToCart` and how it becomes Magento's `CartItemInput` (spec 05,
// section 4.4): one function, with a test per product type. P5-1 added simple, virtual and
// configurable products; P5-8 adds bundle, grouped and downloadable ones (D-144). P5-10 adds
// custom options to the same schema and function.

const SKU = z.string().trim().min(1).max(64);
/** A Magento option value UID: base64 of `configurable/<attribute>/<value>` and the like. */
const OPTION_UID = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9+/=]+$/);

/** The most choices one add carries: a bundle's selections, a downloadable product's links. */
export const MAX_CHOICES = 50;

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
  z.strictObject({
    kind: z.literal("bundle"),
    sku: SKU,
    /**
     * The chosen selections (`BundleItemOption.uid`), each with the quantity the shopper set where
     * Magento lets them set one; without it, Magento's own quantity of the selection.
     */
    selections: z
      .array(z.strictObject({ uid: OPTION_UID, quantity: quantitySchema.optional() }))
      .min(1)
      .max(MAX_CHOICES),
    /** How many of the whole set. */
    quantity: quantitySchema,
  }),
  z.strictObject({
    kind: z.literal("grouped"),
    /** The children with a quantity above zero, each added as its own line. */
    children: z
      .array(z.strictObject({ sku: SKU, quantity: quantitySchema }))
      .min(1)
      .max(MAX_CHOICES),
  }),
  z.strictObject({
    kind: z.literal("downloadable"),
    sku: SKU,
    /** The chosen links (`DownloadableProductLinks.uid`); empty when every link comes with it. */
    links: z.array(OPTION_UID).max(MAX_CHOICES),
    quantity: quantitySchema,
  }),
]);

export type AddToCartInput = z.infer<typeof addToCartSchema>;

/** Magento's `CartItemInput`, as much of it as the storefront sends. */
export type CartItemRequest = {
  readonly sku: string;
  readonly quantity: number;
  readonly selected_options?: readonly string[];
  readonly entered_options?: readonly { readonly uid: string; readonly value: string }[];
};

/** The add as Magento's cart items: one, except for a grouped product's children. */
export function toCartItems(input: AddToCartInput): CartItemRequest[] {
  switch (input.kind) {
    case "simple":
      return [{ sku: input.sku, quantity: input.quantity }];
    case "configurable":
      // The parent's SKU with the values' UIDs: Magento adds the child as a configurable line.
      // A child's SKU with `parent_sku` would add it as a plain simple line (checked on 2.4.9).
      return [{ sku: input.sku, quantity: input.quantity, selected_options: input.selected }];
    case "bundle": {
      // A selection's UID carries Magento's own quantity (`bundle/<item>/<selection>/<qty>`); a
      // quantity the shopper set goes as an entered option with the same UID, which Magento's
      // bundle provider reads after the selected ones (QuoteBundleOptions, 2.4.9).
      const selected = input.selections.flatMap((s) => (s.quantity === undefined ? [s.uid] : []));
      const entered = input.selections.flatMap((s) =>
        s.quantity === undefined ? [] : [{ uid: s.uid, value: String(s.quantity) }],
      );
      return [
        {
          sku: input.sku,
          quantity: input.quantity,
          ...(selected.length > 0 && { selected_options: selected }),
          ...(entered.length > 0 && { entered_options: entered }),
        },
      ];
    }
    case "grouped":
      // Magento has no buy request for a grouped product in GraphQL: each child is its own line,
      // as its own SKU (2.4.9's QuoteGraphQl).
      return input.children.map((child) => ({ sku: child.sku, quantity: child.quantity }));
    case "downloadable":
      return [
        {
          sku: input.sku,
          quantity: input.quantity,
          ...(input.links.length > 0 && { selected_options: input.links }),
        },
      ];
  }
}
