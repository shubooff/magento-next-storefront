import "server-only";

import { logEvent } from "@/lib/platform/log";
import { privateHash } from "@/lib/platform/private-hash";

import type { ChargedCart } from "./types";

// Order placement: one state machine with a lock, per cart (spec 06 section 5.2). The placement
// action is the only caller of `placeOrder`, through `placeUnderLock`; `settlePlacement` reads a
// placement's outcome and never sends `placeOrder` (rule 16 of spec 00: never retried
// automatically, never sent while an earlier attempt's outcome is unknown). The state and the lock
// live in Redis; without Redis nothing is sent. Every dependency is passed in, so the unit test
// drives it without Redis or Magento.

/** How long the lock is held at most: past the placement call's timeout, inside the function's 60 s. */
export const LOCK_TTL_MS = 90_000;
/** How long a cart's state is kept. */
export const STATE_TTL_MS = 24 * 60 * 60 * 1000;
/** The placement call's own limit (spec 06 section 5.2: 40 s inside a function allowed 60 s). */
export const PLACE_TIMEOUT_MS = 40_000;
/** An outcome still unknown this long with the order not found is failed (no payment state). */
export const UNKNOWN_LIMIT_MS = 30 * 60 * 1000;

/**
 * The order a placement made: its number, a guest's order token, and whether it was placed with a
 * card, whose payment may still wait for the shopper; missing when the order was found by its cart.
 */
export type PlacedOrder = {
  readonly number: string;
  readonly token: string | null;
  readonly card?: boolean;
};

/**
 * A cart's placement, as recorded in Redis. `at` and `since` are Unix milliseconds. `card`: the
 * attempt pays with a card, kept so that an order found after a lost answer is not taken for one
 * with nothing left to pay.
 */
export type PlacementRecord =
  | { readonly state: "placing"; readonly at: number; readonly card?: boolean }
  | { readonly state: "placed"; readonly at: number; readonly order: PlacedOrder }
  | { readonly state: "failed"; readonly at: number; readonly message: string | null }
  | {
      readonly state: "unknown";
      readonly at: number;
      readonly since: number;
      readonly card?: boolean;
      /** Magento refused a card order and closed its cart: the card may have been charged (D-225). */
      readonly checking?: boolean;
    }
  | ({ readonly state: "charged"; readonly at: number } & ChargedCart);

/** What `placeOrder` answered: an order, Magento's refusal, or no answer that can be trusted. */
export type PlaceAnswer =
  | { readonly kind: "placed"; readonly order: PlacedOrder }
  | { readonly kind: "refused"; readonly message: string | null; readonly code?: string }
  | { readonly kind: "unknown"; readonly checking?: boolean }
  | ({ readonly kind: "charged" } & ChargedCart);

/** What Magento says of a cart without an order: whether Stripe has its money (D-225). */
export type LostPayment =
  | ({ readonly kind: "charged" } & ChargedCart)
  /** Nobody can say yet. */
  | { readonly kind: "checking" }
  /** `final`: the cart is closed, and its card was not charged. */
  | { readonly kind: "none"; readonly final?: boolean };

/** What `orderByCartId` answered, and for a cart paid by card without an order, its payment. */
export type OrderLookup = { readonly kind: "placed"; readonly order: PlacedOrder } | LostPayment;

/** Where the state and the lock are kept (Redis); every call may throw when Redis is unreachable. */
export type PlacementStore = {
  readonly read: (key: string) => Promise<string | null>;
  readonly write: (key: string, value: string, ttlMs: number) => Promise<void>;
  readonly withLock: <T>(
    key: string,
    ttlMs: number,
    fn: () => Promise<T>,
  ) => Promise<{ acquired: true; result: T } | { acquired: false }>;
};

export type PlacementDeps = {
  readonly store: PlacementStore;
  /** The cart's key: its store view and masked ID. */
  readonly cart: string;
  readonly now: () => number;
};

/** The outcome the action and the page act on. */
export type Placement =
  | { readonly kind: "placed"; readonly order: PlacedOrder }
  | { readonly kind: "failed"; readonly message: string | null }
  /** Another attempt holds the lock, or its outcome is not known yet: nothing was sent. */
  | { readonly kind: "pending"; readonly state: "placing" | "unknown" | "checking" }
  /** The card was charged, or the amount held, and Magento saved no order: no attempt may follow. */
  | ({ readonly kind: "charged" } & ChargedCart)
  /** Redis cannot be reached: nothing was sent (spec 06 section 8, case 12). */
  | { readonly kind: "unavailable" }
  /** No placement for this cart, or a failed one the shopper may try again. */
  | { readonly kind: "none" };

export class PlacementStoreUnavailable extends Error {
  override name = "PlacementStoreUnavailable";
}

const stateKey = (cart: string) => `checkout:placement:${cart}`;
const lockKey = (cart: string) => `checkout:placement-lock:${cart}`;

function parse(value: string | null): PlacementRecord | null {
  if (value === null) return null;
  try {
    const record = JSON.parse(value) as PlacementRecord;
    return typeof record === "object" && record !== null && typeof record.state === "string"
      ? record
      : null;
  } catch {
    return null;
  }
}

async function readRecord(deps: PlacementDeps): Promise<PlacementRecord | null> {
  return parse(await deps.store.read(stateKey(deps.cart)));
}

async function lockHeld(deps: PlacementDeps): Promise<boolean> {
  return (await deps.store.read(lockKey(deps.cart))) !== null;
}

async function writeRecord(deps: PlacementDeps, record: PlacementRecord): Promise<void> {
  await deps.store.write(stateKey(deps.cart), JSON.stringify(record), STATE_TTL_MS);
}

/** Logged before it is recorded, so an outcome Redis then loses is in the logs all the same. */
function logState(
  deps: PlacementDeps,
  level: "info" | "warn" | "error",
  state: PlacementRecord["state"] | "unrecorded",
): void {
  logEvent(level, "order.placement", { state, cart: privateHash(deps.cart) });
}

function recordOf(answer: PlaceAnswer, at: number, card?: boolean): PlacementRecord {
  switch (answer.kind) {
    case "placed":
      return { state: "placed", at, order: answer.order };
    case "refused":
      return { state: "failed", at, message: answer.message };
    case "charged":
      return { state: "charged", at, held: answer.held, told: answer.told };
    case "unknown":
      return { state: "unknown", at, since: at, card, checking: answer.checking };
  }
}

/** The outcome a record stands for, before any lookup. */
function outcomeOf(record: PlacementRecord | null): Placement {
  if (record === null) return { kind: "none" };
  switch (record.state) {
    case "placed":
      return { kind: "placed", order: record.order };
    case "failed":
      return { kind: "none" };
    case "placing":
      return { kind: "pending", state: "placing" };
    case "unknown":
      return { kind: "pending", state: record.checking ? "checking" : "unknown" };
    case "charged":
      return { kind: "charged", held: record.held, told: record.told };
  }
}

/**
 * The shopper pressed "Place order": takes the cart's lock and, only from no state or `failed`,
 * runs `prepare` (the checks and `setPaymentMethodOnCart`; a refusal ends here with nothing
 * recorded), records `placing`, and sends `place` once. Its answer is recorded: `placed`, `failed`
 * on Magento's refusal, or `unknown` when no answer came (a timeout, a broken connection). A caller
 * that finds the lock held, or a placement in progress or unknown, sends nothing.
 */
export async function placeUnderLock<Refusal>(
  deps: PlacementDeps,
  prepare: () => Promise<Refusal | null>,
  place: () => Promise<PlaceAnswer>,
  card?: boolean,
): Promise<Placement | { readonly kind: "refused"; readonly refusal: Refusal }> {
  try {
    const before = outcomeOf(await readRecord(deps));
    if (before.kind !== "none") return before;
    const locked = await deps.store.withLock(lockKey(deps.cart), LOCK_TTL_MS, async () => {
      // Read again under the lock: an attempt that held it may have just finished.
      const current = outcomeOf(await readRecord(deps));
      if (current.kind !== "none") return current;
      const refusal = await prepare();
      if (refusal !== null) return { kind: "refused" as const, refusal };
      logState(deps, "info", "placing");
      await writeRecord(deps, { state: "placing", at: deps.now(), card });
      // From here on placeOrder may have reached Magento: whatever happens is recorded, and a store
      // that fails now leaves `placing`, which reads as unknown once the lock has expired.
      const answer = await place().catch((): PlaceAnswer => ({ kind: "unknown" }));
      const at = deps.now();
      const record = recordOf(answer, at, card);
      // A refusal (stock, a declined payment) is Magento's ordinary answer; no answer is an alarm.
      const level = {
        placed: "info",
        refused: "warn",
        unknown: "error",
        charged: "error",
      } as const;
      logState(deps, level[answer.kind], record.state);
      // Tried twice: a final record lost leaves `placing`, which reads as unknown for up to
      // UNKNOWN_LIMIT_MS once the lock expires, though this answer was known.
      await writeRecord(deps, record)
        .catch(() => writeRecord(deps, record))
        .catch(() => logState(deps, "error", "unrecorded"));
      return answer.kind === "refused"
        ? { kind: "failed" as const, message: answer.message }
        : outcomeOf(record);
    });
    return locked.acquired ? locked.result : { kind: "pending", state: "placing" };
  } catch (error) {
    if (error instanceof PlacementStoreUnavailable) return { kind: "unavailable" };
    throw error;
  }
}

/**
 * Where a cart's placement stands, for the page that waits on it and for a later visit: a
 * `failed` one is told with Magento's words; a `placing` whose lock has expired is unknown; an unknown one asks Magento for the cart's order
 * (`lookup`, `orderByCartId`, and for a card its payment): found, it is placed; a card charged without
 * an order is `charged`, asked again until the shop was told; not found for `UNKNOWN_LIMIT_MS` while the cart
 * is still active (`cartActive`), it is failed; at once when nothing was taken and no order can come any more. While nobody
 * can say whether a card was charged it stays pending, however long. Never sends `placeOrder`.
 */
export async function settlePlacement(
  deps: PlacementDeps,
  lookup: (card: boolean) => Promise<OrderLookup>,
  cartActive: () => Promise<boolean>,
): Promise<Placement> {
  try {
    let record = await readRecord(deps);
    if (record?.state === "placing") {
      // Under the lock, read again: the attempt holding it writes its outcome before it lets go,
      // and only a `placing` still there once the lock is free (its attempt stopped) is unknown.
      const converted = await deps.store.withLock(lockKey(deps.cart), LOCK_TTL_MS, async () => {
        const current = await readRecord(deps);
        if (current?.state !== "placing") return current;
        const unknown: PlacementRecord = {
          state: "unknown",
          at: deps.now(),
          since: current.at,
          card: current.card,
        };
        logState(deps, "error", "unknown");
        await writeRecord(deps, unknown);
        return unknown;
      });
      if (!converted.acquired) return { kind: "pending", state: "placing" };
      record = converted.result;
    }
    // An attempt that holds the lock before it records `placing` (its checks) is placing too.
    if ((record === null || record.state === "failed") && (await lockHeld(deps))) {
      return { kind: "pending", state: "placing" };
    }
    // A refusal is told to the page that waits on it, with Magento's words; a new attempt may follow.
    if (record?.state === "failed") return { kind: "failed", message: record.message };
    if (record?.state !== "unknown" && record?.state !== "charged") return outcomeOf(record);
    const card = record.state === "charged" ? true : record.card;
    let found: OrderLookup;
    try {
      found = await lookup(card === true || (record.state === "unknown" && !!record.checking));
    } catch {
      return outcomeOf(record);
    }
    if (found.kind === "placed") {
      const order = card === undefined ? found.order : { ...found.order, card };
      logState(deps, "info", "placed");
      await writeRecord(deps, { state: "placed", at: deps.now(), order });
      return { kind: "placed", order };
    }
    if (found.kind === "charged") {
      if (record.state !== "charged") logState(deps, "error", "charged");
      if (record.state !== "charged" || found.told !== record.told) {
        await writeRecord(deps, {
          state: "charged",
          at: deps.now(),
          held: found.held,
          told: found.told,
        });
      }
      return found;
    }
    // Whether the card was charged is not known: another try could charge it twice (D-225).
    if (found.kind === "checking") {
      return record.state === "charged"
        ? outcomeOf(record)
        : { kind: "pending", state: "checking" };
    }
    // Charged before and not now, the shop has given the money back; `checking` follows Magento's
    // refusal, so no attempt is still running; and `final` says that none can succeed.
    const over = record.state === "charged" || record.checking || found.final;
    const late = record.state === "unknown" && deps.now() - record.since >= UNKNOWN_LIMIT_MS;
    if (over || (late && (await cartActive().catch(() => false)))) {
      logState(deps, "error", "failed");
      await writeRecord(deps, { state: "failed", at: deps.now(), message: null });
      return { kind: "failed", message: null };
    }
    return outcomeOf(record);
  } catch (error) {
    if (error instanceof PlacementStoreUnavailable) return { kind: "unavailable" };
    throw error;
  }
}

/** Whether a cart has a placement the checkout page must show instead of its steps. */
export async function readPlacement(deps: PlacementDeps): Promise<Placement> {
  try {
    const outcome = outcomeOf(await readRecord(deps));
    // A reload while an attempt runs its checks, before it records `placing`.
    if (outcome.kind === "none" && (await lockHeld(deps))) {
      return { kind: "pending", state: "placing" };
    }
    return outcome;
  } catch (error) {
    if (error instanceof PlacementStoreUnavailable) return { kind: "none" };
    throw error;
  }
}
