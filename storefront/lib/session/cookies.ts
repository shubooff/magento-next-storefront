import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";

import { env } from "@/lib/config/env";

import { parseCartLines } from "./cart-lines";
import { seal, unseal } from "./seal";
import {
  CART_COOKIE,
  CART_LINES_COOKIE,
  EARLIER_ORDER_COOKIE,
  EDITOR_COOKIE,
  GUEST_ORDER_COOKIE,
  PAYMENT_COOKIE,
  paymentCookieName,
  SESSION_COOKIE,
} from "./request";

// The storefront's cookies (spec 05 section 2). Readers work in Server Components, which must call
// them inside Suspense (they make the route request-time); writers and clearers work only in
// Server Actions and route handlers. A cookie that does not unseal reads as absent.

/** `sf_session`: the customer token, its expiry (Unix seconds) and the customer's numeric ID. */
export type CustomerSession = {
  readonly token: string;
  readonly expiresAt: number;
  readonly customerId: number;
};

/**
 * `sf_cart`: the masked cart ID, whose cart it is, the store view it was made in (its code), and
 * when it was last written (Unix seconds; 0 in a cookie written before P5-1), which decides its
 * daily renewal. A cookie written before P5-1 named the store view `website`.
 */
export type CartCookie = {
  readonly cartId: string;
  readonly owner: "guest" | "customer";
  readonly store: string;
  readonly writtenAt: number;
};

/** `sf_guest_order`: what the confirmation page needs to show a guest's order. */
export type GuestOrderCookie = {
  readonly number: string;
  readonly token: string;
};

/**
 * `sf_payment_<number>`: a card order this browser placed (spec 06 section 5.4, D-223), a cookie for
 * each, so that two unfinished ones can both be paid (D-234). It finds the
 * order's payment through its cart, a guest cart's masked ID or, with `customerId`, that customer's
 * cart, and holds no client secret. `reported`: Stripe said the payment went through, a hint for
 * the words the shopper reads and never proof for anything.
 */
export type PaymentCookie = {
  readonly number: string;
  readonly cartId: string;
  readonly store: string;
  readonly customerId: number | null;
  readonly reported: boolean;
  /** Nothing is left to pay: paid, or canceled. Kept a while for Back, a reload and a second tab. */
  readonly finished?: boolean;
};

/**
 * `sf_earlier_order`: the guest cart whose order was open, or had just been found, when a customer
 * signed in, and that customer's ID (D-233). The cart drawer tells of the order once, and only to
 * that customer; it holds nothing of the order itself.
 */
export type EarlierOrderCookie = {
  readonly cartId: string;
  readonly store: string;
  readonly customerId: number;
};

/**
 * `sf_editor`: the CMS editor session (spec 04 section 5) for one admin and one store view; the token's
 * expiry (Unix seconds) and what Magento allowed at the exchange (`<type>:<action>`).
 */
export type EditorSession = {
  readonly token: string;
  readonly expiresAt: number;
  readonly store: string;
  readonly permissions: readonly string[];
};

type Spec<T> = {
  readonly name: string;
  readonly path: string;
  readonly parse: (data: unknown) => T | null;
};

const DAY = 24 * 60 * 60;
const CART_LIFETIME = 30 * DAY;
const GUEST_ORDER_LIFETIME = 30 * 60;
/** As long as a placement's state is kept, and a guest's order is found by its cart. */
const PAYMENT_LIFETIME = DAY;
/** Once nothing is left to pay: as long as a guest's confirmation can be read. */
const FINISHED_PAYMENT_LIFETIME = GUEST_ORDER_LIFETIME;
/**
 * How many card orders are kept at most, each some 450 bytes on the checkout's requests; far more
 * than a shopper leaves unfinished in a day.
 */
const PAYMENTS_KEPT = 8;
/** As long as a placement's state is kept: without it the order is no longer found by its cart. */
const EARLIER_ORDER_LIFETIME = DAY;
const EDITOR_LIFETIME = 8 * 60 * 60;
// Browsers drop a cookie whose name, value and attributes exceed 4096 bytes.
const MAX_VALUE_LENGTH = 3800;

// The payloads are sealed by this server, so they are not untrusted input; a payload with another
// shape reads as absent. Unknown keys are dropped, not refused: a cookie written by a newer
// deployment, read by an older one still serving during a deploy, keeps its session or cart. The
// bounds are far above real values; the sealed value's own limit (MAX_VALUE_LENGTH) caps them all.
const Text = (max: number) => z.string().min(1).max(max);
const Seconds = z.number().int();
const StoreCode = Text(64);

const SessionPayload = z.object({
  token: Text(2048),
  expiresAt: Seconds,
  customerId: z.number().int().positive(),
}) satisfies z.ZodType<CustomerSession>;

const CartPayload = z
  .object({
    cartId: Text(255),
    owner: z.enum(["guest", "customer"]),
    // `website` is how a cookie written before P5-1 named the store view; as before, it is read
    // only when `store` is missing, and only the code read is checked.
    store: z.unknown().optional(),
    website: z.unknown().optional(),
    writtenAt: Seconds.nonnegative().default(0),
  })
  .transform(({ store, website, ...cart }) => {
    const code = StoreCode.safeParse(store ?? website);
    return code.success ? { ...cart, store: code.data } : null;
  }) satisfies z.ZodType<CartCookie | null>;

const GuestOrderPayload = z.object({
  number: Text(64),
  // Magento's guest order token encrypts `number|email|billing last name` (core's `Token` resolver
  // passes the last name to a parameter named `$postcode`): about 420 characters for a 254-character
  // address and a long name, longer after key rotations.
  token: Text(1024),
}) satisfies z.ZodType<GuestOrderCookie>;

const PaymentPayload = z.object({
  number: Text(64),
  cartId: Text(255),
  store: StoreCode,
  customerId: z.number().int().positive().nullable(),
  reported: z.boolean(),
  finished: z.boolean().optional(),
}) satisfies z.ZodType<PaymentCookie>;

const EarlierOrderPayload = z.object({
  cartId: Text(255),
  store: StoreCode,
  customerId: z.number().int().positive(),
}) satisfies z.ZodType<EarlierOrderCookie>;

const EditorPayload = z.object({
  token: Text(255),
  expiresAt: Seconds,
  store: StoreCode,
  permissions: z.array(Text(64)).max(64),
}) satisfies z.ZodType<EditorSession>;

function parser<T>(schema: z.ZodType<T | null>): (data: unknown) => T | null {
  return (data) => {
    const parsed = schema.safeParse(data);
    return parsed.success ? parsed.data : null;
  };
}

const SESSION: Spec<CustomerSession> = {
  name: SESSION_COOKIE,
  path: "/",
  parse: parser(SessionPayload),
};

const CART: Spec<CartCookie> = { name: CART_COOKIE, path: "/", parse: parser(CartPayload) };

const GUEST_ORDER: Spec<GuestOrderCookie> = {
  name: GUEST_ORDER_COOKIE,
  path: "/",
  parse: parser(GuestOrderPayload),
};

// The checkout and its confirmation alone read them. The name is part of the seal, so one order's
// cookie does not open under another's name.
const paymentSpec = (name: string): Spec<PaymentCookie> => ({
  name,
  path: "/checkout",
  parse: parser(PaymentPayload),
});

const EARLIER_ORDER: Spec<EarlierOrderCookie> = {
  name: EARLIER_ORDER_COOKIE,
  path: "/",
  parse: parser(EarlierOrderPayload),
};

const EDITOR: Spec<EditorSession> = {
  name: EDITOR_COOKIE,
  path: "/editor",
  parse: parser(EditorPayload),
};

/** Browsers reject Secure cookies on a plain-HTTP origin, such as local http://shop.test:3000. */
function secure(): boolean {
  return new URL(env.storefrontOrigin).protocol === "https:";
}

function attributes(spec: Spec<unknown>, maxAge: number) {
  return { httpOnly: true, sameSite: "lax", secure: secure(), path: spec.path, maxAge } as const;
}

function secrets(): string[] {
  const previous = env.sessionSealSecretPrevious;
  return previous ? [env.sessionSealSecret, previous] : [env.sessionSealSecret];
}

async function read<T>(spec: Spec<T>): Promise<T | null> {
  const value = (await cookies()).get(spec.name)?.value;
  if (!value) return null;
  const data = await unseal(spec.name, value, { secrets: secrets() });
  return data === null ? null : spec.parse(data);
}

async function write<T>(spec: Spec<T>, data: T, expiresAt: number): Promise<void> {
  // Seals the checked copy, so fields a caller passed beyond the cookie's type are left out.
  const parsed = spec.parse(data);
  if (parsed === null) throw new TypeError(`${spec.name}: invalid cookie contents`);
  const maxAge = expiresAt - Math.floor(Date.now() / 1000);
  if (maxAge <= 0) throw new RangeError(`${spec.name}: expiresAt is not in the future`);
  const value = await seal(spec.name, parsed, { secret: env.sessionSealSecret, expiresAt });
  if (value.length > MAX_VALUE_LENGTH) throw new RangeError(`${spec.name}: sealed value too long`);
  (await cookies()).set(spec.name, value, attributes(spec, maxAge));
}

async function clear(spec: Spec<unknown>): Promise<void> {
  // A deletion must carry the cookie's own Path, or the browser keeps the original.
  (await cookies()).set(spec.name, "", attributes(spec, 0));
}

const fromNow = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

export function readSession(): Promise<CustomerSession | null> {
  return read(SESSION);
}

/** The cookie lives exactly as long as the token: `session.expiresAt` is the token's `exp`. */
export function writeSession(session: CustomerSession): Promise<void> {
  return write(SESSION, session, session.expiresAt);
}

export function clearSession(): Promise<void> {
  return clear(SESSION);
}

export function readCartCookie(): Promise<CartCookie | null> {
  return read(CART);
}

/**
 * Writes the cookie for 30 days. A cart action writes it when the cart is new or another one, and
 * otherwise at most once a day (`cartCookieDue`): setting a cookie in a Server Action re-renders the
 * current page in the action's answer, which a write on every click would cost every time (D-111).
 */
export function writeCartCookie(cart: Omit<CartCookie, "writtenAt">): Promise<void> {
  return write(CART, { ...cart, writtenAt: Math.floor(Date.now() / 1000) }, fromNow(CART_LIFETIME));
}

/** Whether the cart cookie is due for its daily renewal. */
export function cartCookieDue(cart: CartCookie): boolean {
  return Math.floor(Date.now() / 1000) - cart.writtenAt >= DAY;
}

export function clearCartCookie(): Promise<void> {
  return clear(CART);
}

/**
 * The cart's line count as the browser last wrote it (`sf_cart_lines`, D-123): only a hint for the
 * cart page's placeholder, never for anything Magento decides. With no usable hint: 0 when there is
 * no cart cookie either (D-181), otherwise null.
 */
export async function readCartLinesHint(): Promise<number | null> {
  const jar = await cookies();
  const lines = parseCartLines(jar.get(CART_LINES_COOKIE)?.value);
  // Neither a hint nor a cart cookie: a visitor who never had a cart, whose cart is empty. The
  // browser writes no hint for that (D-181), so anonymous browsing leaves no cookie.
  if (lines === null && !jar.get(CART_COOKIE)?.value) return 0;
  return lines;
}

export function readGuestOrder(): Promise<GuestOrderCookie | null> {
  return read(GUEST_ORDER);
}

export function writeGuestOrder(order: GuestOrderCookie): Promise<void> {
  return write(GUEST_ORDER, order, fromNow(GUEST_ORDER_LIFETIME));
}

export function clearGuestOrder(): Promise<void> {
  return clear(GUEST_ORDER);
}

/** The card order with that number this browser placed; null when it holds none. */
export async function readPaymentCookie(number: string): Promise<PaymentCookie | null> {
  const name = paymentCookieName(number);
  if (name === null) return null;
  // The bare name: a cookie written before D-234, for the day it lives.
  const payment = (await read(paymentSpec(name))) ?? (await read(paymentSpec(PAYMENT_COOKIE)));
  return payment?.number === number ? payment : null;
}

/**
 * Keeps the way to a card order's payment, beside the others': a day, or half an hour once nothing
 * is left to pay. Written on a page outside the checkout (the cart's actions), it does not see the
 * others, which the browser sends to the checkout alone; the next write there brings them back to
 * `PAYMENTS_KEPT`. A finished one, or one that no longer unseals, goes before an unfinished one,
 * then the oldest (a browser sends a path's cookies in the order it made them).
 */
export async function writePaymentCookie(payment: PaymentCookie): Promise<void> {
  const name = paymentCookieName(payment.number);
  if (name === null) throw new TypeError(`${PAYMENT_COOKIE}: invalid order number`);
  const others = (await cookies())
    .getAll()
    .filter(
      ({ name: other, value }) => other.startsWith(`${PAYMENT_COOKIE}_`) && other !== name && value,
    )
    .map((other) => other.name);
  await write(
    paymentSpec(name),
    payment,
    fromNow(payment.finished ? FINISHED_PAYMENT_LIFETIME : PAYMENT_LIFETIME),
  );
  // The one cookie of before D-234 outlives a finished order's own, and would bring it back.
  const bare = paymentSpec(PAYMENT_COOKIE);
  if ((await read(bare))?.number === payment.number) await clear(bare);
  const over = others.length + 1 - PAYMENTS_KEPT;
  if (over <= 0) return;
  const kept = await Promise.all(others.map((other) => read(paymentSpec(other))));
  const open = (index: number) => kept[index] !== null && kept[index]?.finished !== true;
  const leaving = [
    ...others.filter((_, index) => !open(index)),
    ...others.filter((_, index) => open(index)),
  ].slice(0, over);
  await Promise.all(leaving.map((other) => clear(paymentSpec(other))));
}

export function readEarlierOrder(): Promise<EarlierOrderCookie | null> {
  return read(EARLIER_ORDER);
}

export function writeEarlierOrder(earlier: EarlierOrderCookie): Promise<void> {
  return write(EARLIER_ORDER, earlier, fromNow(EARLIER_ORDER_LIFETIME));
}

export function clearEarlierOrder(): Promise<void> {
  return clear(EARLIER_ORDER);
}

export function readEditorSession(): Promise<EditorSession | null> {
  return read(EDITOR);
}

/** The cookie lives as long as Magento's session, and never longer than 8 hours. */
export function writeEditorSession(session: EditorSession): Promise<void> {
  return write(EDITOR, session, Math.min(session.expiresAt, fromNow(EDITOR_LIFETIME)));
}

export function clearEditorSession(): Promise<void> {
  return clear(EDITOR);
}
