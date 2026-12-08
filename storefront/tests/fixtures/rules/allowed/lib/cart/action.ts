"use server";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { fetchProduct } from "@/lib/catalog/operations";
import { readCartCookie } from "@/lib/session/read";
import CouponSchema, * as schemas from "./schemas";
import { ShippingSchema } from "./shared";
import { BaseAddress } from "./base";
import { DeliveryKind, isPhone, MAX_NOTE } from "./limits";
import messages from "@/messages/en.json";
import { WithA } from "./with-a";
import { WithB } from "./with-b";

const AddSchema = z.strictObject({ sku: z.string(), quantity: z.coerce.number().int().positive() });
const NoteSchema = z.object({ note: z.string() }).strict();
const MAX_LINES = 50;
const Address = z.strictObject({ street: z.string() });
const Checkout = Address.extend({ billing: Address });
const ContactSchema = z.strictObject({
  phone: z.string().refine(isPhone),
  note: z.string().max(MAX_NOTE),
  kind: z.enum(DeliveryKind),
});
const Category: z.ZodType = z.strictObject({
  name: z.string(),
  children: z.array(z.lazy(() => Category)),
});
const LineSchema = z.strictObject({ sku: z.string(), quantity: z.number().int() });
const OrderSchema = z.strictObject({
  lines: z.array(LineSchema).max(MAX_LINES).refine((lines) => lines.length > 0),
  note: NoteSchema.optional(),
});

export async function addToCart(_previous: unknown, formData: FormData) {
  try {
    const input = AddSchema.parse({ sku: formData.get("sku"), quantity: formData.get("quantity") });
    return { input, cart: await readCartCookie() };
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false };
  }
}

export async function setNote(raw: unknown) {
  return NoteSchema.safeParse(raw);
}

export async function setGiftNote(raw: string) {
  const GiftSchema = z.strictObject({ note: z.string().max(200) });
  return GiftSchema.parse(JSON.parse(raw));
}

export async function removeItem(uid: string) {
  return z.string().min(1).parse(uid);
}

export async function setAddress(input: unknown) {
  return schemas.AddressSchema.parse(input);
}

export async function setShipping(input: unknown) {
  return ShippingSchema.parse(input);
}

export async function applyCoupon(input: unknown) {
  return CouponSchema.safeParse(input);
}

export async function placeDraft(input: unknown) {
  return OrderSchema.parse(input);
}

export async function setBaseAddress(input: unknown) {
  return BaseAddress.parse(input);
}

export async function setCheckout(input: unknown) {
  return Checkout.parse(input);
}

export async function setContact(input: unknown) {
  return ContactSchema.parse(input);
}

export async function setCategory(input: unknown) {
  return Category.parse(input);
}

export async function setZipAddress(input: unknown) {
  return schemas.AddressSchema.extend({ zip: z.string() }).parse(input);
}

export async function setQuery(input: unknown) {
  return z.strictObject({ q: z.string().min(1, messages.tooShort) }).parse(input);
}

export async function setPair(input: unknown) {
  return WithA.extend({ b: WithB }).parse(input);
}

export async function setQuantity(input: unknown) {
  try {
    const max = 10;
    return z.strictObject({ qty: z.number().max(max) }).parse(input);
  } catch (error) {
    unstable_rethrow(error);
    throw error;
  }
}

const guard = <T,>(fn: T) => fn;

export const setGuarded = guard(async (input: unknown) => AddSchema.parse(input));

export async function addFromForm(formData: FormData) {
  return AddSchema.parse(Object.fromEntries(formData));
}

export async function clearCart() {
  return Boolean(await fetchProduct("cart"));
}
