import { accountMetadata } from "@/components/account/account-metadata";
import { AccountPageFrame } from "@/components/account/account-nav";
import { ProfileView } from "@/components/account/profile-view";
import { SignedOut } from "@/components/account/signed-out";
import { Hole } from "@/components/shell/hole";
import { readCustomer } from "@/lib/customer/read";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// The profile and the password (spec 05 section 5; the Account-profile board).

export function generateMetadata() {
  return accountMetadata("accountPages.profile");
}

async function Profile({ store, locale }: { store: StoreContext; locale: string }) {
  const t = translator(locale);
  const customer = await readCustomer(store);
  if (!customer) return <SignedOut t={t} next="/account/profile" />;
  return <ProfileView customer={customer} />;
}

export default async function ProfilePage() {
  const store = await storeFromRootParams();
  const locale = await storeLocale(store);
  const t = translator(locale);
  return (
    <AccountPageFrame section="profile" crumb={t("accountPages.profile")} t={t}>
      <h1 className="heading m-0 text-[32px] leading-[38px] wrap-label md:text-[44px] md:leading-[48px]">
        {t("accountPages.profile")}
      </h1>
      <Hole fallback={<ProfileView customer={null} />}>
        <Profile store={store} locale={locale} />
      </Hole>
    </AccountPageFrame>
  );
}
