import { FinishPayment } from "@/components/checkout/card/finish-payment";
import { Placeholder } from "@/components/ui/placeholder";
import { SentenceFigure } from "@/components/ui/sentence-figure";
import type { CardOrder } from "@/lib/checkout/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import type { Translate } from "@/lib/i18n/messages";
import type { StripeSettings } from "@/lib/settings/types";

/** A message with one value in the figures' type; `\u0000` stands where it goes. */
function WithFigure({ text, figure }: { text: string; figure: string }) {
  const [before, after] = text.split("\u0000");
  return (
    <>
      {before}
      <SentenceFigure className="font-medium">{figure}</SentenceFigure>
      {after}
    </>
  );
}

/**
 * The page that finishes a card order's payment (the Checkout-finish boards): the order's number and
 * total, as Magento has them, then where its payment stands. The client secret is never part of it.
 */
export function FinishView({
  order,
  stripe,
  money,
  t,
}: {
  order: CardOrder;
  stripe: StripeSettings | null;
  money: MoneyFormat;
  t: Translate;
}) {
  const total = order.total;
  return (
    <FinishPayment
      order={{ number: order.number, state: order.state }}
      summary={
        <p className="m-0 wrap-label">
          <WithFigure
            text={t("checkout.finishOrder", { number: "\u0000" })}
            figure={order.number}
          />
          {total && (
            <>
              {" "}
              <WithFigure
                text={t("checkout.finishTotal", { total: "\u0000" })}
                figure={formatMoney(total.value, { ...money, currency: total.currency })}
              />
            </>
          )}
        </p>
      }
      form={{
        publishableKey: stripe?.publishableKey ?? null,
        locale: stripe?.locale ?? null,
        amount: total ?? { value: 0, currency: money.currency },
        country: order.billingCountry,
        postcode: null,
      }}
    />
  );
}

/** The page's placeholder while Magento is asked: the card with its lines not yet known. */
export function FinishFallback() {
  return (
    <section
      aria-busy="true"
      data-slot="finish-payment-card"
      className="flex w-full max-w-160 flex-col gap-4 border bg-card p-5"
    >
      <p className="m-0">
        <Placeholder chars={36} />
      </p>
      <p className="m-0">
        <Placeholder chars={28} lines={2} />
      </p>
    </section>
  );
}
