import type { Metadata } from "next";

import { TrackingFallback, TrackingView } from "@/components/account/tracking-view";
import { Hole } from "@/components/shell/hole";
import { translator } from "@/lib/i18n/messages";
import { readTracking } from "@/lib/order/read";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import type { StoreContext } from "@/lib/store/request";

// The page Magento's shipment e-mail opens, `/shipping/tracking/popup?hash=…` (spec 06 section 4,
// D-245; the Account-tracking boards): the carrier and number of each track the link names. The link
// is all it takes to open it, so it shows nothing else of the order. Read at request time inside
// the hole, never cached (spec 00 rule 1).

type TrackingPageProps = PageProps<"/[store]/shipping/tracking/popup">;

export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)("accountPages.trackingTitle"),
    description: "",
    path: null,
    noindex: true,
  });
}

async function Tracking({
  store,
  locale,
  searchParams,
}: {
  store: StoreContext;
  locale: string;
  searchParams: TrackingPageProps["searchParams"];
}) {
  return (
    <TrackingView read={await readTracking(store, await searchParams)} t={translator(locale)} />
  );
}

export default async function TrackingPage({ searchParams }: TrackingPageProps) {
  const store = await storeFromRootParams();
  const locale = await storeLocale(store);
  return (
    <main
      data-template="tracking"
      className="mx-auto flex w-full max-w-360 flex-col gap-6 px-4 pt-8 pb-16 md:px-8"
    >
      <Hole fallback={<TrackingFallback t={translator(locale)} />}>
        <Tracking store={store} locale={locale} searchParams={searchParams} />
      </Hole>
    </main>
  );
}
