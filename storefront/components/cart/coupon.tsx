"use client";

import { CircleAlertIcon, XIcon } from "lucide-react";
import { useId } from "react";

import { useCart, useCartSnapshot } from "@/components/cart/cart-provider";
import { useFieldForm } from "@/components/forms/field-form";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button-variants";
import { botIdGuard as guard } from "@/components/shell/bot-id";
import { MAX_COUPON_CODE_LENGTH } from "@/lib/cart/types";
import { formatNumber } from "@/lib/format/number";

/** The applied codes as the design system's FilterChip; pressing one removes it. */
export function CouponChips() {
  const t = useTranslator();
  const { store } = useCart();
  const snapshot = useCartSnapshot();
  const codes = snapshot.cart?.coupons ?? [];
  if (codes.length === 0) return null;
  return (
    <>
      {codes.map((code) => (
        <button
          key={code}
          type="button"
          data-slot="coupon-chip"
          aria-label={t("cart.removeCode", { code })}
          disabled={snapshot.coupon.pending}
          onClick={() => void store.removeCoupon()}
          className={buttonVariants({ variant: "filter", size: "sm" })}
        >
          <span className="wrap-label">
            <span className="text-muted-foreground">{t("cart.codeName")}</span> {code}
          </span>
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      ))}
    </>
  );
}

/**
 * The discount code's field and Apply, with Magento's message under it when it refuses the code
 * (the coupon board). One field, so no form library (`useFieldForm`, D-121): an empty or too long
 * code says so under the field before any request, and Magento's refusal comes back onto the
 * field. Applying runs the coupon action, which checks for bots first and parses the code strictly.
 * A failed removal of an applied code (the chips) is the cart's, and shows here too.
 */
export function CouponForm({ labelled }: { labelled: boolean }) {
  const t = useTranslator();
  const locale = useLocale();
  const { store, botCheck } = useCart();
  const snapshot = useCartSnapshot();
  const id = useId();
  const field = useFieldForm({
    // `applyCoupon`'s limits (its strict schema decides; this only answers sooner).
    validate: (value) => {
      const length = value.trim().length;
      if (length > MAX_COUPON_CODE_LENGTH) {
        return t("cart.codeTooLong", { max: formatNumber(MAX_COUPON_CODE_LENGTH, locale) });
      }
      return length > 0 || t("cart.codeRequired");
    },
  });
  const submit = field.action(async (value) => {
    const code = value.trim();
    const refusal = botCheck
      ? await store.applyCoupon(code, (request) => guard().send(request))
      : await store.applyCoupon(code);
    if (refusal === null) field.clear();
    else field.refuse(refusal);
  });
  const message = field.error ?? snapshot.coupon.failure;
  return (
    <form data-slot="coupon-form" noValidate action={submit}>
      <Field data-invalid={message ? true : undefined} className="gap-2">
        {labelled && <FieldLabel htmlFor={`${id}-code`}>{t("cart.discountCode")}</FieldLabel>}
        <div data-slot="coupon-row" className="flex gap-2 max-[280px]:flex-wrap">
          <Input
            {...field.input}
            id={`${id}-code`}
            name="code"
            autoComplete="off"
            onFocus={() => {
              if (botCheck) void guard().start();
            }}
            aria-label={labelled ? undefined : t("cart.discountCode")}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? `${id}-message` : undefined}
            className="flex-1 max-[280px]:basis-full"
          />
          <button
            type="submit"
            disabled={field.pending || snapshot.coupon.pending}
            className={buttonVariants({ variant: "secondary" })}
          >
            {t("cart.apply")}
          </button>
        </div>
        {message && (
          <FieldError id={`${id}-message`}>
            <CircleAlertIcon aria-hidden="true" />
            <span>{message}</span>
          </FieldError>
        )}
      </Field>
    </form>
  );
}
