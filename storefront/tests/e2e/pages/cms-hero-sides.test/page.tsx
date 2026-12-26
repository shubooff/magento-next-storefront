import { Suspense } from "react";

import { CmsPageView } from "@/components/cms/cms-page";
import { CMS_PAGE_WIDE } from "@/components/cms/layout";
import type { PublishedCmsPage } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// The acceptance page's Hero with its words at each side, in both layouts and edge to edge (#332,
// D-241), rendered as the CMS route renders a page (tests/e2e/cms-options.spec.ts).

const HERO = ACCEPTANCE_TREE.content.find((block) => block.type === "Hero")!;
const IMAGE = HERO.props.image as Record<string, unknown>;
const VARIANTS = [
  { layout: "split", wordsSide: "start" },
  { layout: "split", wordsSide: "end" },
  { layout: "split", wordsSide: "end", width: "bleed" },
  { layout: "overlay", wordsSide: "start" },
  { layout: "overlay", wordsSide: "end" },
  // A focal point for the wide image, and a phone image without one, then with its own (#790).
  { layout: "overlay", image: { ...IMAGE, focus: { x: 20, y: 90 } }, phoneImage: IMAGE },
  {
    layout: "overlay",
    image: { ...IMAGE, focus: { x: 20, y: 90 } },
    phoneImage: { ...IMAGE, focus: { x: 40, y: 10 } },
  },
];

const PAGE: PublishedCmsPage = {
  id: null,
  identifier: "e2e-hero-sides",
  title: "Hero sides",
  metaTitle: null,
  heading: "Hero sides",
  description: null,
  content: {
    json: JSON.stringify({
      root: { props: {} },
      content: VARIANTS.map((variant, index) => ({
        type: "Hero",
        props: { ...HERO.props, video: null, ...variant, id: `hero-${index}` },
      })),
    }),
    schemaVersion: 1,
  },
};

async function Page() {
  const store = await storeFromRootParams();
  const config = await getStoreConfig(store);
  return <CmsPageView page={PAGE} store={store} t={translator(config.locale)} />;
}

export default function CmsHeroSidesFixture() {
  return (
    <main data-template="cms" className={CMS_PAGE_WIDE}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </main>
  );
}
