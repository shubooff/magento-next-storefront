"use client";

import { CircleAlertIcon } from "lucide-react";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useId, useState, useTransition } from "react";
import type { ReactNode } from "react";

import { CardForm } from "@/components/checkout/card/form";
import { CheckoutAlert } from "@/components/checkout/checkout-alert";
import { continueFromQuote } from "@/components/checkout/address-step";
import { PlacementNote } from "@/components/checkout/placement-note";
import type { PlacementNoteState } from "@/components/checkout/placement-note";
import { StepHead } from "@/components/checkout/step-head";
import { leave } from "@/components/forms/server-form";
import { botIdGuard } from "@/components/shell/bot-id";
import { useTranslator } from "@/components/shell/locale-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Link } from "@/components/ui/link";
import { RadioGroupItem } from "@/components/ui/radio-group";
import { SentenceFigure } from "@/components/ui/sentence-figure";
import { checkoutPlacementStatus, placeCheckoutOrder } from "@/lib/checkout/action";
import type { PaymentFormData, PaymentFormHandle } from "@/lib/checkout/payment/types";
import type { CheckoutState, PlacementResult } from "@/lib/checkout/types";
import { useKeepFocus } from "@/lib/hooks/use-keep-focus";

// Step 3 of the checkout, "Payment and review" (the boards `Checkout-payment` and
// `Checkout-payment-mobile`, and `Checkout-placement-states`; spec 06 sections 5 and 5.2): the
// payment methods Magento offers for the quote, each a card drawn by the server; the agreements to
// tick; "Place order"; and what Magento will take. Place order goes to the placement action, which
// sends `placeOrder` once under the cart's lock; while an attempt is in progress, or its outcome is
// unknown, the step shows its state with the button disabled, and asks the action where it stands
// every few seconds until the order is found (spec 06 section 5.2), never placing it again.

/** One of Magento's methods for the quote, its label drawn by the server; a card's with its form. */
export type PaymentOption = {
  readonly code: string;
  readonly label: ReactNode;
  readonly card?: PaymentFormData;
};

/** An agreement to tick: its ID, and its words drawn by the server (`AgreementText`). */
export type PaymentAgreement = { readonly id: number; readonly label: ReactNode };

/** How often the page asks where a placement stands while it is in progress or unknown. */
export const PLACEMENT_POLL_MS = 3_000;
/** And while a charged cart's shop is not told yet: its e-mail waits 15 minutes for a late order. */
const CHARGED_POLL_MS = 60_000;

/** The step's placement: a note's state, or `leaving` for the confirmation once it is placed. */
type Placement = PlacementNoteState | { readonly kind: "leaving" } | null;

/** The note a placement shows: leaving keeps "Placing your order…" until the page goes. */
const noteOf = (placement: Placement): PlacementNoteState | null =>
  placement?.kind === "leaving" ? { kind: "placing" } : placement;

const pendingNote = (state: "placing" | "unknown" | "checking"): PlacementNoteState => ({
  kind: state === "checking" ? "charge-check" : state,
});

/** The placement's answer as the step shows it; `next` once the order is placed. */
function shown(result: PlacementResult, t: ReturnType<typeof useTranslator>): Placement {
  if (result.ok) return { kind: "leaving" };
  switch (result.reason) {
    case "pending":
      return pendingNote(result.state);
    case "charged":
      return { kind: "charged", held: result.held, told: result.told };
    case "failed":
      return { kind: "failed", message: result.message };
    case "refused":
      return { kind: "failed", message: result.message || null };
    case "busy":
      return { kind: "busy" };
    case "bot":
      return { kind: "error", message: t("checkout.placeBot") };
    case "unavailable":
      return { kind: "error", message: t("checkout.placeUnavailable") };
    default:
      return null;
  }
}

/**
 * Asks where the placement stands while it is in progress or unknown, and leaves for the
 * confirmation once the order is found. Shared by the step and the page that resumes a placement.
 */
function usePlacementWatch(
  placement: Placement,
  /** The cart the page was drawn from, sealed (D-207). */
  tab: string,
  onAnswer: (result: PlacementResult) => Promise<void> | void,
  /** Ask at once, not after the usual pause (an order the page knows is placed). */
  immediate = false,
) {
  const answered = useEffectEvent(onAnswer);
  // The latest render's: a new seal of the same cart must not start the wait again.
  const status = useEffectEvent(() => checkoutPlacementStatus({ tab }));
  // A charged cart waits for one word, whether the shop's e-mail is out. After that it is asked about
  // once, on a later visit: the shop can have given the money back.
  const charged = placement?.kind === "charged" ? placement : null;
  const waiting =
    placement?.kind === "placing" ||
    placement?.kind === "unknown" ||
    placement?.kind === "charge-check" ||
    (charged !== null && (!charged.told || immediate));
  const pause = charged === null ? PLACEMENT_POLL_MS : charged.told ? null : CHARGED_POLL_MS;
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let timer = 0;
    const ask = async () => {
      try {
        const result = await status();
        if (!stopped) await answered(result);
      } catch (error) {
        if (unstable_isUnrecognizedActionError(error)) return continueFromQuote();
      }
      if (!stopped && pause !== null) timer = window.setTimeout(ask, pause);
    };
    timer = window.setTimeout(ask, immediate ? 0 : (pause ?? 0));
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [waiting, immediate, pause]);
}

/**
 * "Place order" (the boards): disabled and reading "Placing order…" while an attempt is sent or
 * placing, disabled as "Place order" while its outcome is confirmed.
 */
export function PlaceOrderButton({
  state,
  disabled = false,
  onClick,
}: {
  state: "idle" | "placing" | "confirming";
  /** The chosen method's form is not ready. */
  disabled?: boolean;
  onClick?: () => void;
}) {
  const t = useTranslator();
  return (
    <button
      type="button"
      data-slot="checkout-place-order"
      disabled={state !== "idle" || disabled}
      aria-busy={state === "placing" || undefined}
      className={buttonVariants({ size: "lg" })}
      onClick={onClick}
    >
      {state === "placing" ? t("checkout.placingOrder") : t("checkout.placeOrder")}
    </button>
  );
}

/** A message with the total in the figures' type; `\u0000` stands where it goes. */
export function WithTotal({ text, total }: { text: string; total: string }) {
  const [before, after] = text.split("\u0000");
  return (
    <>
      {before}
      <SentenceFigure>{total}</SentenceFigure>
      {after}
    </>
  );
}

/** What the payment step says of the card: declined, a total that changed, or Stripe's own words. */
export type CardNoteState =
  | "declined" /** The new total as the refusal gave it; null: the one the page reads again. */
  | { readonly total: string | null }
  | { readonly message: string };

export function CardNote({ note, total }: { note: CardNoteState; total: string }) {
  const t = useTranslator();
  return (
    <CheckoutAlert
      tone={note !== "declined" && "total" in note ? "warning" : "destructive"}
      data-slot="checkout-card-note"
    >
      {note === "declined" ? (
        t("checkout.cardDeclined")
      ) : "total" in note ? (
        <WithTotal
          text={t("checkout.totalChanged", { total: "\u0000" })}
          total={note.total ?? total}
        />
      ) : (
        note.message
      )}
    </CheckoutAlert>
  );
}

/** The button's state for a placement (and an attempt being sent). */
function buttonState(placement: Placement, sending: boolean): "idle" | "placing" | "confirming" {
  if (sending || placement?.kind === "placing" || placement?.kind === "leaving") return "placing";
  return placement?.kind === "unknown" || placement?.kind === "charge-check"
    ? "confirming"
    : "idle";
}

export function PaymentStep({
  state,
  number,
  options,
  selected,
  agreements,
  total,
  tab,
  botCheck,
}: {
  state: "todo" | "open";
  number: number;
  options: readonly PaymentOption[];
  /** The method chosen when the step opens: the quote's, else Magento's first. */
  selected: string | null;
  agreements: readonly PaymentAgreement[];
  /** Magento's grand total, formatted; null when Magento gave none. */
  total: string | null;
  /** The cart the page was drawn from, sealed (D-207). */
  tab: string;
  botCheck: boolean;
}) {
  const t = useTranslator();
  // One tree for both states, so the heading the focus moves to stays the same element.
  return (
    <>
      <StepHead
        number={number}
        title={t("checkout.stepPayment")}
        state={state === "open" ? "active" : "todo"}
      />
      {state === "open" && (
        <PaymentBody
          options={options}
          selected={selected}
          agreements={agreements}
          total={total}
          tab={tab}
          botCheck={botCheck}
        />
      )}
    </>
  );
}

function PaymentBody({
  options,
  selected,
  agreements,
  total,
  tab,
  botCheck,
}: {
  options: readonly PaymentOption[];
  selected: string | null;
  agreements: readonly PaymentAgreement[];
  total: string | null;
  /** The cart the page was drawn from, sealed (D-207). */
  tab: string;
  botCheck: boolean;
}) {
  const t = useTranslator();
  const id = useId();
  const [method, setMethod] = useState(selected);
  const [ticked, setTicked] = useState<ReadonlySet<number>>(() => new Set());
  const [methodError, setMethodError] = useState(false);
  const [agreementError, setAgreementError] = useState(false);
  const [placement, setPlacement] = useState<Placement>(null);
  /** The card was declined, the total changed, or Stripe refused what was entered (its words). */
  const [cardNote, setCardNote] = useState<CardNoteState | null>(null);
  const [form, setForm] = useState<PaymentFormHandle | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const card = options.find((option) => option.code === method)?.card;

  useEffect(() => {
    if (botCheck) void botIdGuard().start();
  }, [botCheck]);

  const answer = async (result: PlacementResult) => {
    if (result.ok) {
      setPlacement({ kind: "leaving" });
      return leave(result.next);
    }
    if (result.reason === "gone" || (result.reason === "invalid" && result.field === "steps")) {
      return continueFromQuote();
    }
    if (result.reason === "invalid") {
      if (result.field === "agreements") setAgreementError(true);
      else setMethodError(true);
      setPlacement(null);
      return;
    }
    if (result.reason === "declined" || result.reason === "total") {
      setCardNote(result.reason === "total" ? { total: result.total } : result.reason);
      setPlacement(null);
      // Magento's new total, on the page and in its seal.
      if (result.reason === "total") router.refresh();
      return;
    }
    setPlacement(shown(result, t));
  };

  usePlacementWatch(placement, tab, answer);

  const place = () => {
    const missingMethod = method === null || !options.some((option) => option.code === method);
    const missingAgreement = agreements.some((agreement) => !ticked.has(agreement.id));
    setMethodError(missingMethod);
    setAgreementError(missingAgreement);
    if (missingMethod || missingAgreement || method === null) return;
    setPlacement(null);
    setCardNote(null);
    startTransition(async () => {
      let payment: Parameters<typeof placeCheckoutOrder>[0] = { code: method };
      if (card) {
        if (!form) return;
        // The card goes from Stripe's frame to Stripe; the shop gets its ID.
        const entered = await form.tokenise().catch(() => null);
        if (entered === null) {
          setPlacement({ kind: "error", message: t("checkout.placeUnavailable") });
          return;
        }
        if (!entered.ok) {
          if (entered.message) setCardNote({ message: entered.message });
          return;
        }
        payment = { code: method, paymentMethod: entered.paymentMethod };
      }
      const request = () => placeCheckoutOrder({ payment, agreements: [...ticked], tab });
      try {
        await answer(await (botCheck ? botIdGuard().send(request) : request()));
      } catch (error) {
        if (unstable_isUnrecognizedActionError(error)) return continueFromQuote();
        // The answer was lost on its way back: where the placement stands is asked next.
        setPlacement({ kind: "unknown" });
      }
    });
  };

  // While the attempt is sent, the board's "placing" state: its note and the disabled button.
  const note = pending && placement === null ? ({ kind: "placing" } as const) : noteOf(placement);
  const locked =
    pending ||
    placement?.kind === "placing" ||
    placement?.kind === "unknown" ||
    placement?.kind === "charge-check" ||
    placement?.kind === "charged" ||
    placement?.kind === "leaving";
  useKeepFocus(locked);

  return (
    <div data-slot="checkout-payment-body" className="flex flex-col gap-4 px-5 pb-5">
      {options.length === 0 ? (
        <p data-slot="checkout-no-payment" className="m-0">
          {t("checkout.noPayment")}
        </p>
      ) : (
        <fieldset
          data-slot="checkout-payment-methods"
          disabled={locked}
          aria-describedby={methodError ? `${id}-method-error` : undefined}
          aria-invalid={methodError || undefined}
          className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
        >
          <legend className="sr-only">{t("checkout.paymentMethod")}</legend>
          {options.map((option) => {
            const row = (
              <>
                <RadioGroupItem
                  name={`${id}-method`}
                  value={option.code}
                  checked={method === option.code}
                  onChange={() => {
                    setMethod(option.code);
                    setMethodError(false);
                    setCardNote(null);
                  }}
                />
                {option.label}
              </>
            );
            if (!option.card) {
              return (
                <Label key={option.code} variant="option" data-slot="checkout-payment-method">
                  {row}
                </Label>
              );
            }
            return (
              <div
                key={option.code}
                data-slot="checkout-payment-card"
                className="rounded-lg border border-input has-checked:border-2 has-checked:border-foreground"
              >
                <Label variant="optionRow" data-slot="checkout-payment-method">
                  {row}
                </Label>
                {/* Stripe's script loads only now, when a card is chosen. */}
                {method === option.code && (
                  <div className="me-3.5 mb-3.5 ms-11" inert={locked}>
                    <CardForm data={option.card} onReady={setForm} otherMethods />
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
      {methodError && (
        <FieldError id={`${id}-method-error`}>
          <CircleAlertIcon aria-hidden="true" />
          <span>{t("checkout.paymentRequired")}</span>
        </FieldError>
      )}
      {agreements.length > 0 && (
        <div
          data-slot="checkout-agreements"
          className="flex flex-col gap-2 border-t pt-3"
          aria-describedby={agreementError ? `${id}-agreement-error` : undefined}
        >
          {agreements.map((agreement) => (
            <Label key={agreement.id} variant="choice">
              <Checkbox
                checked={ticked.has(agreement.id)}
                disabled={locked}
                aria-invalid={(agreementError && !ticked.has(agreement.id)) || undefined}
                onChange={(event) => {
                  const next = new Set(ticked);
                  if (event.target.checked) next.add(agreement.id);
                  else next.delete(agreement.id);
                  setTicked(next);
                  if (agreements.every((each) => next.has(each.id))) setAgreementError(false);
                }}
              />
              {/* The design system's `nl-check-text`: a flex box, 8 px between its parts. */}
              <span className="flex min-w-0 flex-1 justify-between gap-2">
                <span>{agreement.label}</span>
              </span>
            </Label>
          ))}
          {agreementError && (
            <FieldError id={`${id}-agreement-error`}>
              <CircleAlertIcon aria-hidden="true" />
              <span>{t("checkout.agreementRequired")}</span>
            </FieldError>
          )}
        </div>
      )}
      {note && <PlacementNote state={note} />}
      {cardNote && !note && <CardNote note={cardNote} total={total ?? ""} />}
      {placement?.kind === "charged" ? (
        <BackToShop />
      ) : (
        <PlaceOrderButton
          state={buttonState(placement, pending)}
          disabled={card !== undefined && form === null}
          onClick={place}
        />
      )}
      {total && placement?.kind !== "charged" && (
        <p data-slot="checkout-you-pay" className="m-0 text-xs leading-4 text-muted-foreground">
          <WithTotal text={t("checkout.youPay", { total: "\u0000" })} total={total} />
          {card && ` ${t("checkout.youPayCard")}`}
        </p>
      )}
    </div>
  );
}

/** The way on from a cart that was paid and has no order: nothing more is placed from it. */
export function BackToShop() {
  const t = useTranslator();
  return (
    <Link href="/" fullLoad className={buttonVariants({ variant: "outline", size: "lg" })}>
      {t("checkout.backToShop")}
    </Link>
  );
}

/**
 * The checkout after a reload while the cart's order is being placed, or was placed without the
 * page hearing of it (spec 06 section 5.2): the placement's note and the disabled button, asking
 * where it stands until the order is found.
 */
export function PlacementResume({
  state,
  tab,
}: {
  state: Extract<CheckoutState, { kind: "placement" }>["state"];
  /** The cart whose placement it is, sealed (D-207). */
  tab: string;
}) {
  const t = useTranslator();
  const [placement, setPlacement] = useState<Placement>(
    typeof state === "object"
      ? { kind: "charged", ...state }
      : pendingNote(state === "placed" ? "placing" : state),
  );
  const answer = async (result: PlacementResult) => {
    if (result.ok) {
      setPlacement({ kind: "leaving" });
      return leave(result.next);
    }
    if (result.reason === "pending" || result.reason === "charged") {
      return setPlacement(shown(result, t));
    }
    // No placement now (a failed one, or none): the steps again, from the quote.
    if (result.reason === "none" || result.reason === "failed" || result.reason === "gone") {
      return continueFromQuote();
    }
    // Redis or Magento cannot be asked just now: the placement is still open, so it is asked again.
  };
  // A placed order leaves at once, and whether the shop was told is asked at once; the others are asked
  // after the usual pause.
  usePlacementWatch(placement, tab, answer, state === "placed" || typeof state === "object");
  const note = noteOf(placement);
  const shownState = buttonState(placement, false);
  const resumeButton = shownState === "idle" ? "confirming" : shownState;
  return (
    <div data-slot="checkout-placement" className="flex flex-col gap-4 border bg-card p-5">
      {note && <PlacementNote state={note} />}
      {/* Never enabled here: nothing is placed from this view. */}
      {placement?.kind === "charged" ? <BackToShop /> : <PlaceOrderButton state={resumeButton} />}
    </div>
  );
}
