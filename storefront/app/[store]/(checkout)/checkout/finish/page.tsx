import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { FinishFallback, FinishView } from "@/components/checkout/finish-view";
import { Hole } from "@/components/shell/hole";
import { readCardOrder } from "@/lib/checkout/card";
import { ORDER_NUMBER } from "@/lib/customer/limits";
import { translator } from "@/lib/i18n/messages";
import type { Translate } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { getStripeSettings } from "@/lib/settings/server";
import type { StoreContext } from "@/lib/store/request";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// "Finish your payment" (spec 06 section 5.4, D-223), at `/checkout?payment=<number>`, which the proxy
// hands to this route, so the checkout's own security policy and its hosts hold here. The number only
// names the order: this browser must hold its sealed `sf_payment_<number>` cookie, and any other gets the
// answer of a number that does not exist, the cart.

/** The checkout's own limit: its Server Actions are this page's too (spec 09 section 6). */
export const maxDuration = 60;

type FinishPageProps = PageProps<"/[store]/checkout/finish">;

/** Private: `noindex`, no canonical URL. */
export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)("checkout.finishTitle"),
    description: "",
    path: null,
    noindex: true,
  });
}

async function FinishContents({
  store,
  t,
  searchParams,
}: {
  store: StoreContext;
  t: Translate;
  searchParams: FinishPageProps["searchParams"];
}) {
  const { payment } = await searchParams;
  const number = typeof payment === "string" && ORDER_NUMBER.test(payment) ? payment : null;
  const order = number ? await readCardOrder(store, number) : null;
  if (!order || !number) redirect("/cart");
  if (order === "settled") redirect(`/checkout/confirmation/${encodeURIComponent(number)}`);
  const [locale, stripe] = await Promise.all([
    storeLocale(store),
    // Without it the page still says where the payment stands (spec 00 rule 21).
    getStripeSettings(store).catch(() => null),
  ]);
  return (
    <FinishView order={order} stripe={stripe} money={{ locale, currency: store.currency }} t={t} />
  );
}

export default async function FinishPage({ searchParams }: FinishPageProps) {
  const store = await storeFromRootParams();
  const t = translator(await storeLocale(store));
  return (
    <main
      data-template="checkout-finish"
      className="mx-auto flex w-full max-w-360 flex-col gap-6 px-4 pt-6 pb-16 md:px-8"
    >
      <h1 className="heading text-[32px] leading-[38px] wrap-label md:text-[44px] md:leading-[48px]">
        {t("checkout.finishTitle")}
      </h1>
      <Hole fallback={<FinishFallback />}>
        <FinishContents store={store} t={t} searchParams={searchParams} />
      </Hole>
    </main>
  );
}
