import { Suspense } from "react";

import { SearchQuery } from "@/components/search/search-form";
import { SearchFrame, SearchFramePlaceholder } from "@/components/search/search-results";
import { Hole } from "@/components/shell/hole";
import { orNotFound, PLACEHOLDER_PARAM } from "@/components/shell/static-params";
import { translator } from "@/lib/i18n/messages";
import { queryFromSegment } from "@/lib/search/request";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

// A searchable query's results (spec 03, section 5; D-078). The proxy rewrites `/search?q=<query>`
// here with the query in the path, so this layout, and the filter panel, drawer, sort control and
// listing store it renders, stays mounted while the query's filter, sort and page links change only
// the page below it, as a category's layout does (D-068).

type QueryLayoutProps = LayoutProps<"/[store]/search/x-query/[query]">;

// The warm-up list replaces the placeholder in P2-13 (spec 01, section 6); no search is warmed.
export function generateStaticParams() {
  return [{ query: PLACEHOLDER_PARAM }];
}

/** The query the segment holds; the placeholder, or anything else, is not found. */
async function queryOf(params: QueryLayoutProps["params"]): Promise<string> {
  const { query } = await params;
  return (query === PLACEHOLDER_PARAM ? null : queryFromSegment(query)) ?? PLACEHOLDER_PARAM;
}

async function ShownQuery({ params }: Pick<QueryLayoutProps, "params">) {
  const query = await queryOf(params);
  return query === PLACEHOLDER_PARAM ? null : <SearchQuery query={query} />;
}

async function Frame({ params, children }: QueryLayoutProps) {
  const [query, store] = await Promise.all([queryOf(params), storeFromRootParams()]);
  return orNotFound(query, async () => (
    <SearchFrame store={store} query={query}>
      {children}
    </SearchFrame>
  ));
}

export default async function SearchQueryLayout({ params, children }: QueryLayoutProps) {
  const t = translator(await storeLocale(await storeFromRootParams()));
  return (
    <>
      <Suspense>
        <ShownQuery params={params} />
      </Suspense>
      {/* A Hole: search is not cached (D-018), and its failure degrades the results alone. What a
          search finds is not known before it runs: its frame with a page of cards (D-123). */}
      <Hole fallback={<SearchFramePlaceholder t={t} />}>
        <Frame params={params}>{children}</Frame>
      </Hole>
    </>
  );
}
