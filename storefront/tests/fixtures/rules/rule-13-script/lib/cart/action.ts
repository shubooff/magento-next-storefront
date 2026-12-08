"use server";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { NoteSchema } from "./schema";
import * as schemas from "./schema";
import { Circular } from "./cycle-a";
import { X as DiamondX } from "./diamond/idx";

const LooseSchema = z.object({ sku: z.string(), quantity: z.number() });
const RemoveSchema = z.strictObject({ uid: z.string() });
const AnySchema = z.any();
const StrictSchema = z.strictObject({ uid: z.string() });
const MetaSchema = z.strictObject({ meta: z.record(z.string(), z.unknown()) });

export async function addToCart(formData: FormData) {
  const sku = formData.get("sku");
  return sku;
}

export async function updateQuantity(input: unknown) {
  const parsed = LooseSchema.parse(input);
  return parsed;
}

export async function removeItem(input: unknown) {
  const { uid } = RemoveSchema.parse(input);
  return uid;
}

export async function setNote(formData: FormData) {
  try {
    return NoteSchema.parse({ note: formData.get("note") });
  } catch (error) {
    unstable_rethrow(error);
    throw error;
  }
}

export async function setAny(input: unknown) {
  return AnySchema.parse(input);
}

export async function setMeta(input: unknown) {
  return MetaSchema.parse(input);
}

export async function clearCart() {
  return true;
}

export async function setShadowed(input: unknown) {
  const run = () => {
    const StrictSchema = z.any();
    return StrictSchema.parse(input);
  };
  return run();
}

export async function setReassigned(input: unknown) {
  let Schema = StrictSchema;
  Schema = z.any();
  return Schema.parse(input);
}

export async function setMissing(input: unknown) {
  return schemas.Missing.parse(input);
}

const Meta = z.any();
const WithMeta = z.strictObject({ meta: Meta });
const Item = z.object({ sku: z.string() });
const WithItems = z.strictObject({ items: z.array(Item) });
const Lazy = z.lazy(() => Item);
const Merged = StrictSchema.merge(LooseSchema);
const Either = z.union([StrictSchema, LooseSchema]);
const WithJson = z.strictObject({ payload: z.json() });
const Stripped = z.object({ uid: z.string() }).strict().strip();

export async function setWithMeta(input: unknown) {
  return WithMeta.parse(input);
}

export async function setWithItems(input: unknown) {
  return WithItems.parse(input);
}

export async function setLazy(input: unknown) {
  return Lazy.parse(input);
}

export async function setMerged(input: unknown) {
  return Merged.parse(input);
}

export async function setEither(input: unknown) {
  return Either.parse(input);
}

export async function setJson(input: unknown) {
  return WithJson.parse(input);
}

export async function setStripped(input: unknown) {
  return Stripped.parse(input);
}

export async function setCircular(input: unknown) {
  return Circular.parse(input);
}

const CastNested = z.strictObject({ m: LooseSchema as typeof LooseSchema });

export async function setCastNested(input: unknown) {
  return CastNested.parse(input);
}

export async function saveCast(input: unknown) {
  return String(input as string);
}

const Shadowed = z.object({ a: z.string() }).passthrough();
const ShadowAlias = Shadowed;

export async function setShadowAlias(input: unknown) {
  const Shadowed = z.strictObject({ b: ShadowAlias });
  return Shadowed.parse(input);
}

const load = () => ({ Meta2: z.any() });

export async function setDestructured(input: unknown) {
  const { Meta2 } = load();
  return z.strictObject({ meta: Meta2 }).parse(input);
}

export async function setCallbackShadow(input: unknown) {
  [z.any()].forEach((StrictSchema) => StrictSchema);
  return z.strictObject({ m: StrictSchema }).parse(input);
}

export const setArrow = async (input: unknown) =>
  [z.any()].map((StrictSchema) => StrictSchema.parse(input))[0];

const RefinedLoose = z.strictObject({ meta: LooseSchema }).refine((LooseSchema) => !!LooseSchema);

export async function setRefinedLoose(input: unknown) {
  return RefinedLoose.parse(input);
}

export async function setDiamond(input: unknown) {
  return DiamondX.parse(input);
}

const wrap = <T,>(fn: T) => fn;

export const setWrapped = wrap(async (input: unknown) => {
  return String(input);
});

const fetchCart = async (value: unknown) => value;

export async function setFetched(input: unknown) {
  return StrictSchema.parse(await fetchCart(input));
}

export async function setBlockShadow(input: unknown) {
  if (Math.random() > 0.5) {
    const LooseSchema = 10;
    void LooseSchema;
  }
  return z.strictObject({ a: LooseSchema }).parse(input);
}

const { any: anyAlias } = z;
const anyFn = z.any;
const Aliased = z.strictObject({ a: anyAlias(), b: anyFn() });

export async function setAliased(input: unknown) {
  return Aliased.parse(input);
}

const flag = Math.random() > 0.5;
const Cond = flag ? z.any() : z.string();
const WithCond = z.strictObject({ a: Cond });

export async function setConditional(input: unknown) {
  return WithCond.parse(input);
}

export { emptyCart as emptied } from "./mutations";
