import type { Metadata } from "next";

import { AccountOverviewFrame } from "@/components/account/account-nav";
import { OverviewView, RECENT_ORDERS } from "@/components/account/overview-view";
import { SignedOut } from "@/components/account/signed-out";
import { Hole } from "@/components/shell/hole";
import { readDashboard } from "@/lib/customer/read";
import { translator } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import type { StoreContext } from "@/lib/store/request";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// The account's overview (spec 05 section 5; the Account boards). The proxy sends a request without
// a session cookie to sign-in. Everything the customer sees is a request-time hole, never cached;
// its placeholder is the overview's own layout.

export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)("account.pageTitle"),
    description: "",
    path: null,
    noindex: true,
  });
}

async function Overview({ store, locale }: { store: StoreContext; locale: string }) {
  const t = translator(locale);
  const read = await readDashboard(store, RECENT_ORDERS);
  if (read.signedOut) return <SignedOut t={t} next="/account" />;
  return (
    <OverviewView
      data={{ customer: read.value.customer, orders: read.value.orders.orders }}
      t={t}
      locale={locale}
    />
  );
}

export default async function AccountPage() {
  const store = await storeFromRootParams();
  const locale = await storeLocale(store);
  const t = translator(locale);
  return (
    <AccountOverviewFrame>
      <Hole fallback={<OverviewView data={null} t={t} locale={locale} />}>
        <Overview store={store} locale={locale} />
      </Hole>
    </AccountOverviewFrame>
  );
}
