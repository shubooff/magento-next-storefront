import { NewsletterSwitch } from "@/components/account/account-actions";
import { accountMetadata } from "@/components/account/account-metadata";
import { AccountPageFrame } from "@/components/account/account-nav";
import { SignedOut } from "@/components/account/signed-out";
import { Hole } from "@/components/shell/hole";
import { readAccountCustomer } from "@/lib/customer/read";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// The newsletter choice (spec 05 section 5): `updateCustomerV2 { is_subscribed }`.

export function generateMetadata() {
  return accountMetadata("accountPages.newsletter");
}

async function Newsletter({ store, locale }: { store: StoreContext; locale: string }) {
  const t = translator(locale);
  const read = await readAccountCustomer(store);
  if (read.signedOut) return <SignedOut t={t} next="/account/newsletter" />;
  // Next.js keeps a visited page mounted: a new read of the choice starts the switch again.
  return (
    <NewsletterSwitch key={String(read.value.subscribed)} subscribed={read.value.subscribed} />
  );
}

export default async function NewsletterPage() {
  const store = await storeFromRootParams();
  const locale = await storeLocale(store);
  const t = translator(locale);
  return (
    <AccountPageFrame section="newsletter" crumb={t("accountPages.newsletter")} t={t}>
      <h1 className="heading m-0 text-[32px] leading-[38px] wrap-label md:text-[44px] md:leading-[48px]">
        {t("accountPages.newsletter")}
      </h1>
      <p className="m-0 max-w-160 text-muted-foreground">{t("accountPages.newsletterBody")}</p>
      <Hole fallback={<NewsletterSwitch subscribed={false} waiting />}>
        <Newsletter store={store} locale={locale} />
      </Hole>
    </AccountPageFrame>
  );
}
