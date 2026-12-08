import type { ReactNode } from "react";

import { SearchBoxProvider, SearchForm } from "@/components/search/search-form";
import { translator } from "@/lib/i18n/messages";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// The search page's frame (spec 03, section 5): the heading and the box are the static shell, and
// the box stays the same element for the page's life, across queries too (#192). The proxy sends a
// searchable query to `x-query/[query]`, whose layout keeps the filter panel across the query's
// filter, sort and page links (D-078); anything else renders this folder's page.

async function SearchHeading() {
  const t = translator(await storeLocale(await storeFromRootParams()));
  return <h1 className="heading text-2xl md:text-3xl">{t("search.title")}</h1>;
}

export default function SearchLayout({ children }: { children: ReactNode }) {
  return (
    <main
      data-template="search"
      className="mx-auto flex w-full max-w-360 flex-col gap-5 px-4 pt-6 pb-16 md:px-8"
    >
      <SearchHeading />
      <SearchBoxProvider>
        <SearchForm />
        {children}
      </SearchBoxProvider>
    </main>
  );
}
