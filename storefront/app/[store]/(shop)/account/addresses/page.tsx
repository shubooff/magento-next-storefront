import { accountMetadata } from "@/components/account/account-metadata";
import { AccountPageFrame } from "@/components/account/account-nav";
import { AddressesHeading, AddressesView } from "@/components/account/addresses-view";
import { SignedOut } from "@/components/account/signed-out";
import { Hole } from "@/components/shell/hole";
import { readAccountCustomer } from "@/lib/customer/read";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// The address book (spec 05 section 5; the AccountPages boards): a request-time hole, never cached.

export function generateMetadata() {
  return accountMetadata("accountPages.addresses");
}

async function Addresses({ store, locale }: { store: StoreContext; locale: string }) {
  const t = translator(locale);
  const read = await readAccountCustomer(store);
  if (read.signedOut) return <SignedOut t={t} next="/account/addresses" />;
  return <AddressesView addresses={read.value.addresses} t={t} locale={locale} />;
}

export default async function AddressesPage() {
  const store = await storeFromRootParams();
  const locale = await storeLocale(store);
  const t = translator(locale);
  return (
    <AccountPageFrame section="addresses" crumb={t("accountPages.addresses")} t={t}>
      <AddressesHeading t={t} />
      <Hole fallback={<AddressesView addresses={null} t={t} locale={locale} />}>
        <Addresses store={store} locale={locale} />
      </Hole>
    </AccountPageFrame>
  );
}
