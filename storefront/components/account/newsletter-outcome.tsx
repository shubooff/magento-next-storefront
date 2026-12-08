import type { Metadata } from "next";

import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/components/ui/link";
import { translator } from "@/lib/i18n/messages";
import type { NewsletterOutcome } from "@/lib/customer/newsletter-link";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// Where a newsletter e-mail's link lands (spec 05 section 3, D-136): a static page per outcome, so
// it reads nothing from the request and needs no script of its own.

const TEXT = {
  confirmed: ["newsletter.confirmedTitle", "newsletter.confirmedBody"],
  unsubscribed: ["newsletter.unsubscribedTitle", "newsletter.unsubscribedBody"],
  invalid: ["newsletter.invalidTitle", "newsletter.invalidBody"],
  failed: ["newsletter.failedTitle", "newsletter.failedBody"],
} as const satisfies Record<NewsletterOutcome, readonly [string, string]>;

export async function newsletterOutcomeMetadata(outcome: NewsletterOutcome): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)(TEXT[outcome][0]),
    description: "",
    path: null,
    noindex: true,
  });
}

export async function NewsletterOutcomePage({ outcome }: { outcome: NewsletterOutcome }) {
  const t = translator(await storeLocale(await storeFromRootParams()));
  const [title, body] = TEXT[outcome];
  return (
    <main
      data-template="newsletter-outcome"
      data-outcome={outcome}
      className="mx-auto w-full max-w-360 px-4 pt-8 pb-16 md:px-8"
    >
      <section className="mx-auto flex w-full max-w-120 flex-col items-start gap-4">
        <h1 className="heading m-0 text-[32px] leading-[38px] wrap-label">{t(title)}</h1>
        <p className="m-0">{t(body)}</p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/"
            prefetch="hover"
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            {t("account.continueShopping")}
          </Link>
          {outcome === "failed" ? null : (
            <Link
              href="/account/newsletter"
              prefetch="hover"
              className={buttonVariants({ variant: "ghost", size: "lg" })}
            >
              {t("newsletter.manage")}
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
