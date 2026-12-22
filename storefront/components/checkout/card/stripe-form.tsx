import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { CheckoutAlert } from "@/components/checkout/checkout-alert";
import { useTranslator } from "@/components/shell/locale-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import type { PaymentFormHandle, PaymentFormProps } from "@/lib/checkout/payment/types";

import { CardFormLoading } from "./form";
import { loadStripe, minorUnits, outcomeOf } from "./stripe";
import type { StripeClient, StripeElements } from "./stripe";

// Stripe's Payment Element, for a card alone, in Stripe's own frames (spec 06 section 5.4). It is
// drawn in the shop's colours, from the shop's total and billing address, and hands the page a
// handle once it can be used. Wallets and saved cards are P6-8's.

/** A form that has not said it is ready by then has failed. */
const READY_TIMEOUT_MS = 20_000;

/** A colour of the page in hex, as Stripe takes it: its own frames know no variable or OKLCH. */
function hex(colour: string): string | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.fillStyle = colour;
  context.fillRect(0, 0, 1, 1);
  const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

/** Stripe's look for the fields, read from the page as it is drawn (light or dark). */
function appearance(node: HTMLElement): Record<string, unknown> {
  const style = getComputedStyle(node);
  const token = (name: string) => hex(style.getPropertyValue(name).trim());
  return {
    theme: "stripe",
    variables: {
      colorPrimary: hex(style.color),
      colorText: hex(style.color),
      colorBackground: token("--card"),
      colorDanger: token("--destructive"),
      fontFamily: "system-ui, sans-serif",
      // Below 16 px iOS zooms in on the field that takes the focus.
      fontSizeBase: "16px",
      borderRadius: style.getPropertyValue("--radius").trim() || "4px",
    },
  };
}

function handleOf(stripe: StripeClient, elements: StripeElements): PaymentFormHandle {
  return {
    async tokenise() {
      // Wrong or missing fields are shown by the form itself, in its own frame.
      const entered = await elements.submit();
      if (entered.error) return { ok: false, message: null };
      const { paymentMethod, error } = await stripe.createPaymentMethod({ elements });
      return paymentMethod
        ? { ok: true, paymentMethod: paymentMethod.id }
        : { ok: false, message: error?.message ?? null };
    },
    async pay(clientSecret, returnUrl) {
      const entered = await elements.submit();
      if (entered.error) return { kind: "incomplete" };
      const result = await stripe.confirmPayment({
        elements,
        clientSecret,
        confirmParams: { return_url: returnUrl },
        redirect: "if_required",
      });
      return result.error?.type === "validation_error" ? { kind: "incomplete" } : outcomeOf(result);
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
  return <DrawnForm key={attempt} {...props} onAgain={again} />;
}

function DrawnForm({
  data,
  onReady,
  otherMethods,
  onAgain,
}: PaymentFormProps & { onAgain: () => void }) {
  const t = useTranslator();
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
      appearance: appearance(node),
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
    let timer = 0;
    const fail = () => {
      if (stopped) return;
      window.clearTimeout(timer);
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
        if (stopped) return;
        window.clearTimeout(timer);
        drawn.current = elements;
        setState("ready");
        ready(handleOf(stripe, elements));
      });
      element.mount(node);
    };
    draw().catch(fail);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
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
    return (
      <div data-slot="card-form-failed" className="flex flex-col gap-2.5">
        <CheckoutAlert tone="destructive">
          {t(otherMethods ? "checkout.cardFormFailed" : "checkout.cardFormFailedOnly")}
        </CheckoutAlert>
        <div>
          <button
            type="button"
            className={buttonVariants({ variant: "outline", size: "sm" })}
            onClick={onAgain}
          >
            {t("checkout.cardFormAgain")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div data-slot="card-form" aria-busy={state === "loading" || undefined} className="relative">
      {state === "loading" && <CardFormLoading />}
      <div ref={place} className={state === "loading" ? "absolute inset-0 opacity-0" : undefined} />
    </div>
  );
}
