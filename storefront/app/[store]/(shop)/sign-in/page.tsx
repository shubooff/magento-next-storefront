import type { Metadata } from "next";

import { SignInView } from "@/components/account/sign-in-view";
import { translator } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { storeFromRootParams } from "@/lib/store/root";

// Sign in or create an account (spec 05 section 3; the SignIn boards). The page is fully static:
// the forms read `next` and the confirmation link's outcome from the address in the browser.

export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)("account.signInTitle"),
    description: "",
    path: null,
    noindex: true,
  });
}

export default function SignInPage() {
  return (
    <main data-template="sign-in" className="mx-auto w-full max-w-260 px-4 pt-10 pb-16 md:px-8">
      <SignInView />
    </main>
  );
}
