import { Suspense } from "react";

import { CmsPageView } from "@/components/cms/cms-page";
import { CMS_PAGE_WIDE } from "@/components/cms/layout";
import type { PublishedCmsPage } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// A CMS page whose blocks choose their width and space (#330, D-133), rendered as the CMS route
// renders one (`CmsPageView` in its full-width `<main>`), with the acceptance blocks, so it reads
// what the acceptance pages read: the Banner full width, the Hero and the Video edge to edge, the
// SpecTable full width with a large space above, the rest at the page's default
// (tests/e2e/cms-bleed.spec.ts). A published tree with these options on the CMS route itself needs
// Shubo_E2eFixtures and new recordings.

const PLACEMENTS: Readonly<Record<string, Record<string, string>>> = {
  "acc-banner": { width: "full" },
  "acc-hero": { width: "bleed" },
  "acc-video": { width: "bleed", spaceBelow: "m" },
  "acc-spec-table": { width: "full", spaceAbove: "l" },
  // A full-width Columns keeps its blocks in their columns (#403's review).
  "acc-columns": { width: "full" },
};

/** A Notice with space above: the space is outside its border. */
const NOTICE = {
  type: "Notice",
  props: {
    id: "placement-notice",
    text: "Orders ship in two days.",
    action: { label: "", link: null },
    spaceAbove: "l",
  },
};

const tree = {
  ...ACCEPTANCE_TREE,
  content: [
    ...ACCEPTANCE_TREE.content.map((block) => ({
      ...block,
      props: { ...block.props, ...PLACEMENTS[block.props.id] },
    })),
    NOTICE,
  ],
};

const PAGE: PublishedCmsPage = {
  id: null,
  identifier: "e2e-placement",
  title: "Placement",
  metaTitle: null,
  heading: "Placement",
  description: null,
  content: { json: JSON.stringify(tree), schemaVersion: 1 },
};

async function Page() {
  const store = await storeFromRootParams();
  const config = await getStoreConfig(store);
  return <CmsPageView page={PAGE} store={store} t={translator(config.locale)} />;
}

export default function CmsPlacementFixture() {
  return (
    <main data-template="cms" className={CMS_PAGE_WIDE}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </main>
  );
}
