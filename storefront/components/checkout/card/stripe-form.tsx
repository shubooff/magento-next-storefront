import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { PaymentFormHandle, PaymentFormProps } from "@/lib/checkout/payment/types";

import { CardFormFailed, CardFormLoading } from "./form";
import { fontFiles, loadStripe, minorUnits, outcomeOf, unquoted } from "./stripe";
import type { StripeClient, StripeElements } from "./stripe";

// Stripe's Payment Element, for a card alone, in Stripe's own frames (spec 06 section 5.4). It is
// drawn in the shop's colours, from the shop's total and billing address, and hands the page a
// handle once it can be used. Wallets and saved cards are P6-8's.

/** A form that has not said it is ready by then has failed. */
const READY_TIMEOUT_MS = 20_000;

/** Stripe's form goes on growing to its height for some 0.4 s after it says that it is ready. */
const SETTLED_MS = 150;
const SETTLE_LIMIT_MS = 2_000;

/** Calls `done` once the height of `node` has stood still, and no later than the limit. */
function whenSettled(node: HTMLElement, done: () => void): () => void {
  let quiet = 0;
  const stop = () => {
    window.clearTimeout(quiet);
    window.clearTimeout(limit);
    observer.disconnect();
  };
  const finish = () => {
    stop();
    done();
  };
  const observer = new ResizeObserver(() => {
    window.clearTimeout(quiet);
    quiet = window.setTimeout(finish, SETTLED_MS);
  });
  const limit = window.setTimeout(finish, SETTLE_LIMIT_MS);
  observer.observe(node);
  return stop;
}

/** A colour of the page in hex, as Stripe takes it: its own frames know no variable or OKLCH. */
function hex(colour: string): string | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  // A colour the canvas cannot read leaves it as it was: Stripe's own default is better than black.
  context.fillStyle = "transparent";
  const unread = context.fillStyle;
  context.fillStyle = colour;
  if (context.fillStyle === unread) return undefined;
  context.fillRect(0, 0, 1, 1);
  const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

/** Stripe's look for the fields, read from the page as it is drawn (light or dark), and its font. */
function look(node: HTMLElement): Record<string, unknown> {
  const style = getComputedStyle(node);
  const family = unquoted(style.fontFamily);
  const fonts = fontFiles(family, document);
  const token = (name: string) => hex(style.getPropertyValue(name).trim());
  const appearance = {
    theme: "stripe",
    variables: {
      colorPrimary: hex(style.color),
      colorText: hex(style.color),
      colorBackground: token("--card"),
      colorDanger: token("--destructive"),
      fontFamily: `${fonts.length > 0 ? `"${family}", ` : ""}system-ui, sans-serif`,
      // Below 16 px iOS zooms in on the field that takes the focus.
      fontSizeBase: "16px",
      borderRadius: style.getPropertyValue("--radius").trim() || "4px",
    },
  };
  return { appearance, ...(fonts.length > 0 && { fonts }) };
}

function handleOf(stripe: StripeClient, elements: StripeElements): PaymentFormHandle {
  const tokenise: PaymentFormHandle["tokenise"] = async () => {
    // Wrong or missing fields are shown by the form itself, in its own frame.
    const entered = await elements.submit();
    if (entered.error) return { ok: false, message: null };
    const { paymentMethod, error } = await stripe.createPaymentMethod({ elements });
    return paymentMethod
      ? { ok: true, paymentMethod: paymentMethod.id }
      : { ok: false, message: error?.message ?? null };
  };
  return {
    tokenise,
    // The card's ID, not the form: Stripe refuses a form that was not made with the payment's own
    // settings (its methods, its capture), which are Magento's module's to choose.
    async pay(clientSecret, returnUrl) {
      const card = await tokenise();
      if (!card.ok) return { kind: "incomplete", message: card.message };
      const outcome = outcomeOf(
        await stripe.confirmCardPayment(clientSecret, {
          payment_method: card.paymentMethod,
          return_url: returnUrl,
        }),
      );
      if (outcome.kind !== "none") return outcome;
      // No answer to the card: the payment waited for one before too, so only money says something.
      const now = outcomeOf(await stripe.retrievePaymentIntent(clientSecret));
      return now.kind === "reported" ? now : outcome;
    },
  };
}

/** The form, drawn anew by "Try again" after it could not be loaded. */
export default function StripeForm(props: PaymentFormProps) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const again = () => {
    setAttempt(attempt + 1);
    // Without a key, Magento is asked for it once more.
    if (!props.data.publishableKey) router.refresh();
  };
  // A key that arrives with the refresh draws the form anew too.
  return <DrawnForm key={`${attempt} ${props.data.publishableKey}`} {...props} onAgain={again} />;
}

function DrawnForm({
  data,
  onReady,
  otherMethods,
  onAgain,
}: PaymentFormProps & { onAgain: () => void }) {
  const place = useRef<HTMLDivElement>(null);
  const drawn = useRef<StripeElements | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const { publishableKey, locale, amount } = data;
  const minor = minorUnits(amount);
  const currency = amount.currency.toLowerCase();

  const ready = useEffectEvent(onReady);
  const options = useEffectEvent((node: HTMLElement) => ({
    group: {
      mode: "payment",
      amount: minor,
      currency,
      paymentMethodCreation: "manual",
      paymentMethodTypes: ["card"],
      ...look(node),
    },
    element: {
      layout: "tabs",
      wallets: { applePay: "never", googlePay: "never", link: "never" },
      defaultValues: {
        billingDetails: {
          address: {
            ...(data.country && { country: data.country }),
            ...(data.postcode && { postal_code: data.postcode }),
          },
        },
      },
    },
  }));

  useEffect(() => {
    const node = place.current;
    if (!node) return;
    let stopped = false;
    let remove = () => {};
    let unwatch = () => {};
    let timer = 0;
    // Failed is the last word of this form: a "ready" before or after it shows nothing.
    let failed = false;
    const fail = () => {
      if (stopped) return;
      failed = true;
      window.clearTimeout(timer);
      unwatch();
      setState("failed");
      ready(null);
    };
    const draw = async () => {
      if (!publishableKey) throw new Error("the shop has no publishable key");
      timer = window.setTimeout(fail, READY_TIMEOUT_MS);
      const stripe = await loadStripe(publishableKey, locale);
      if (stopped) return;
      const { group, element: elementOptions } = options(node);
      const elements = stripe.elements(group);
      const element = elements.create("payment", elementOptions);
      remove = () => element.destroy();
      element.on("loaderror", fail);
      element.on("ready", () => {
        if (stopped || failed) return;
        window.clearTimeout(timer);
        // Shown at its own height, in the place that was held for it (#740).
        unwatch = whenSettled(node, () => {
          drawn.current = elements;
          setState("ready");
          ready(handleOf(stripe, elements));
        });
      });
      element.mount(node);
    };
    draw().catch(fail);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      unwatch();
      drawn.current = null;
      remove();
      ready(null);
    };
  }, [publishableKey, locale]);

  // A total that changes keeps what was entered.
  useEffect(() => {
    drawn.current?.update({ amount: minor, currency });
  }, [minor, currency]);

  if (state === "failed") {
    return <CardFormFailed otherMethods={otherMethods} onAgain={onAgain} />;
  }
  return (
    <div data-slot="card-form" aria-busy={state === "loading" || undefined} className="relative">
      {state === "loading" && <CardFormLoading />}
      <div
        ref={place}
        className={state === "loading" ? "absolute inset-x-0 top-0 opacity-0" : undefined}
      />
    </div>
  );
}
