import { Suspense } from "react";

import { CmsContent } from "@/lib/cms/render";
import { storeFromRootParams } from "@/lib/store/root";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// The acceptance blocks on a full-width page, as the home page draws its tree (`data-bleed` and the
// home page's defaults, `page="home"`; D-108, D-133):
// band blocks across the window, every other block in the page column, and blocks inside a Columns
// block kept to their column (tests/e2e/cms-bleed.spec.ts).

/**
 * The two box blocks no acceptance example has, which a home page may hold: their own padding is
 * the look before #330 (D-133, #403's review), pinned by cms-bleed.spec.ts.
 */
export const BOX_BLOCKS = [
  {
    type: "Notice",
    props: {
      id: "box-notice",
      text: "Orders ship in two days.",
      action: { label: "", link: null },
    },
  },
  {
    type: "LinkList",
    props: {
      id: "box-links",
      heading: "On this page",
      links: [{ label: "Delivery", link: { kind: "url", url: "#delivery" } }],
      category: [],
    },
  },
];

const content = {
  json: JSON.stringify({
    ...ACCEPTANCE_TREE,
    content: [...ACCEPTANCE_TREE.content, ...BOX_BLOCKS],
  }),
  schemaVersion: 1,
};

async function Blocks() {
  const store = await storeFromRootParams();
  return (
    <CmsContent content={content} source="e2e-bleed" store={store} heading="Bleed" page="home" />
  );
}

export default function CmsBleedFixture() {
  return (
    <main data-template="home" data-bleed="" className="flex w-full flex-col">
      <Suspense fallback={null}>
        <Blocks />
      </Suspense>
    </main>
  );
}
