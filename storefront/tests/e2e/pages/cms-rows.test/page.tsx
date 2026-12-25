import { Suspense } from "react";

import { CmsPageView } from "@/components/cms/cms-page";
import { CMS_PAGE_WIDE } from "@/components/cms/layout";
import type { PublishedCmsPage } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";

// Columns with each space and alignment, and the product blocks with each number per row (#332,
// D-241), rendered as the CMS route renders a page (tests/e2e/cms-options.spec.ts). The products are
// the demo home page's four, whose pictures go through the resizer.

const PRODUCTS = [
  { sku: "W-OUT-07", id: 725, name: "Linen Chore Jacket" },
  { sku: "W-SKT-04", id: 869, name: "Wool Mini Skirt" },
  { sku: "W-SHO-04", id: 921, name: "Strappy Sandals" },
  { sku: "W-DRS-08", id: 429, name: "Smock Mini Dress" },
];
const text = (id: string, body: string) => ({ type: "RichText", props: { id, body } });
const columns = (id: string, props: object) => ({
  type: "Columns",
  props: {
    id,
    layout: "halves",
    first: [text(`${id}-1`, "<p>Short.</p>")],
    second: [text(`${id}-2`, "<p>One.</p><p>Two.</p><p>Three.</p>")],
    third: [],
    ...props,
  },
});
const grid = (perRow?: number) => ({
  type: "ProductGrid",
  props: {
    id: `grid-${perRow}`,
    heading: `Grid ${perRow}`,
    source: "products",
    products: PRODUCTS,
    category: [],
    sort: "position",
    count: 4,
    ...(perRow ? { perRow } : {}),
  },
});
const carousel = (perRow?: number) => ({
  type: "ProductCarousel",
  props: {
    id: `carousel-${perRow}`,
    heading: `Carousel ${perRow}`,
    products: PRODUCTS,
    viewAll: { label: "", link: null },
    ...(perRow ? { perRow } : {}),
  },
});

const PAGE: PublishedCmsPage = {
  id: null,
  identifier: "e2e-rows",
  title: "Rows",
  metaTitle: null,
  heading: "Rows",
  description: null,
  content: {
    json: JSON.stringify({
      root: { props: {} },
      content: [
        // Without the options, as a tree saved before them.
        columns("plain", {}),
        columns("small", { gap: "s" }),
        columns("large", { gap: "l", align: "center" }),
        ...[undefined, 3, 5].map(grid),
        ...[undefined, 3, 5].map(carousel),
      ],
    }),
    schemaVersion: 1,
  },
};

async function Page() {
  const store = await storeFromRootParams();
  const config = await getStoreConfig(store);
  return <CmsPageView page={PAGE} store={store} t={translator(config.locale)} />;
}

export default function CmsRowsFixture() {
  return (
    <main data-template="cms" className={CMS_PAGE_WIDE}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </main>
  );
}
