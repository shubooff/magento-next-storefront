"use client";

import { SearchForm } from "@/components/search/search-form";
import { useTranslator } from "@/components/shell/locale-provider";
import { STATUS_HEADING, STATUS_MAIN, STATUS_SECTION } from "@/components/shell/status-frame";

/**
 * The not-found body of the route boundaries (`[store]/not-found.tsx`, `(shop)/not-found.tsx`): the
 * heading, the text and the search box. Next.js renders a not-found boundary into every route under
 * its segment, so this one is a client component with no server read: each page carries only its
 * reference. No status figure: `notFound()` inside a streamed hole answers 200 on the first request
 * (spec 02, section 1). In the shop layout the footer lists the top categories.
 */
export function NotFoundMessage() {
  const t = useTranslator();
  return (
    <main data-template="not-found" className={STATUS_MAIN}>
      <section className={STATUS_SECTION}>
        <h1 className={STATUS_HEADING}>{t("notFound.title")}</h1>
        <p className="text-base">{t("notFound.body")}</p>
        <SearchForm variant="notFound" />
      </section>
    </main>
  );
}
