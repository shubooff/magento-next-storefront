import { accountMetadata } from "@/components/account/account-metadata";
import { AccountPageFrame } from "@/components/account/account-nav";
import { ORDERS_PAGE_SIZE, OrdersView } from "@/components/account/orders-view";
import { SignedOut } from "@/components/account/signed-out";
import { Hole } from "@/components/shell/hole";
import { readOrders } from "@/lib/customer/read";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// The customer's orders (spec 05 section 5; the AccountPages boards), newest first, ten a page;
// `?page=` picks a page. The list is a request-time hole, never cached.

export function generateMetadata() {
  return accountMetadata("accountPages.orders");
}

/** The page the query asks for: a whole number from 1, else the first. */
function pageOf(value: string | string[] | undefined): number {
  const page = typeof value === "string" && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;
  return page;
}

async function Orders({
  store,
  locale,
  searchParams,
}: {
  store: StoreContext;
  locale: string;
  searchParams: PageProps<"/[store]/account/orders">["searchParams"];
}) {
  const t = translator(locale);
  const page = pageOf((await searchParams).page);
  const read = await readOrders(store, page, ORDERS_PAGE_SIZE);
  if (read.signedOut) {
    return <SignedOut t={t} next={page > 1 ? `/account/orders?page=${page}` : "/account/orders"} />;
  }
  return <OrdersView page={read.value} t={t} locale={locale} />;
}

export default async function OrdersPage({ searchParams }: PageProps<"/[store]/account/orders">) {
  const store = await storeFromRootParams();
  const locale = await storeLocale(store);
  const t = translator(locale);
  return (
    <AccountPageFrame section="orders" crumb={t("accountPages.orders")} t={t}>
      <h1 className="heading m-0 text-[32px] leading-[38px] wrap-label md:text-[44px] md:leading-[48px]">
        {t("accountPages.orders")}
      </h1>
      <Hole fallback={<OrdersView page={null} t={t} locale={locale} />}>
        <Orders store={store} locale={locale} searchParams={searchParams} />
      </Hole>
    </AccountPageFrame>
  );
}
