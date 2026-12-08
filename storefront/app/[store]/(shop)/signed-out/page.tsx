import type { Metadata } from "next";

import { Link } from "@/components/ui/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { translator } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// Where sign-out lands, with a hard navigation (spec 05 section 3). `next.config.ts` sends it with
// `Clear-Site-Data: "cache"`, so Back shows no page the customer saw signed in.

export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)("account.signedOutTitle"),
    description: "",
    path: null,
    noindex: true,
  });
}

export default async function SignedOutPage() {
  const t = translator(await storeLocale(await storeFromRootParams()));
  return (
    <main data-template="signed-out" className="mx-auto w-full max-w-360 px-4 pt-8 pb-16 md:px-8">
      <section className="mx-auto flex w-full max-w-120 flex-col items-start gap-4">
        <h1 className="heading m-0 text-[32px] leading-[38px] wrap-label">
          {t("account.signedOutTitle")}
        </h1>
        <p className="m-0">{t("account.signedOutBody")}</p>
        <Link
          href="/"
          prefetch="hover"
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          {t("account.continueShopping")}
        </Link>
      </section>
    </main>
  );
}
