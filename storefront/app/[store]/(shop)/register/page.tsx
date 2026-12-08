import type { Metadata } from "next";

import { SignInView } from "@/components/account/sign-in-view";
import { translator } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { storeFromRootParams } from "@/lib/store/root";

// "Create account" in the menu and elsewhere: the same page as sign-in, whose second card is the
// registration form (the SignIn boards draw both together).

export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)("account.registerPageTitle"),
    description: "",
    path: null,
    noindex: true,
  });
}

export default function RegisterPage() {
  return (
    <main data-template="sign-in" className="mx-auto w-full max-w-260 px-4 pt-10 pb-16 md:px-8">
      <SignInView />
    </main>
  );
}
