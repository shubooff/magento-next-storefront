import { Suspense } from "react";

import { CmsPageView } from "@/components/cms/cms-page";
import { CMS_PAGE_WIDE } from "@/components/cms/layout";
import type { PublishedCmsPage } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// A CMS page whose blocks choose #331's options (D-137), rendered as the CMS route renders one, with
// the acceptance blocks (tests/e2e/cms-options.spec.ts): headings at h3 and centred, backgrounds on
// contained and full-width blocks, images cropped to another frame around a focal point, and each
// button style. A published tree with these options on the CMS route itself needs Shubo_E2eFixtures
// and new recordings.

type Props = Record<string, unknown>;
const ACC = Object.fromEntries(ACCEPTANCE_TREE.content.map((block) => [block.props.id, block]));
const image = (id: string) => (ACC[id]!.props as Props).image as Props;
const action = (id: string, key: string) => (ACC[id]!.props as Props)[key] as Props;

const OPTIONS: Readonly<Record<string, Props>> = {
  "acc-hero": {
    headingLevel: "h3",
    headingAlign: "center",
    image: { ...image("acc-hero"), focus: { x: 20, y: 75 }, aspect: "21:9" },
    primary: { ...action("acc-hero", "primary"), style: "link" },
  },
  "acc-tiles": { headingAlign: "center", background: "muted" },
  "acc-carousel": { width: "full", background: "inverse" },
  // The signal band: a signal button there is drawn as the outline one.
  "acc-banner": {
    headingAlign: "center",
    action: { ...action("acc-banner", "action"), style: "primary" },
  },
  "acc-media-text": {
    headingAlign: "center",
    background: "muted",
    image: { ...image("acc-media-text"), focus: { x: 0, y: 0 }, aspect: "1:1" },
    action: { ...action("acc-media-text", "action"), style: "primary" },
  },
  "acc-rich-text": { background: "inverse", spaceAbove: "l" },
  "acc-spec-table": { headingLevel: "h3", headingAlign: "center" },
  "acc-faq": { background: "muted", width: "full" },
};

const tree = {
  ...ACCEPTANCE_TREE,
  content: ACCEPTANCE_TREE.content.map((block) => ({
    ...block,
    props: { ...block.props, ...OPTIONS[block.props.id] },
  })),
};

const PAGE: PublishedCmsPage = {
  id: null,
  identifier: "e2e-options",
  title: "Options",
  metaTitle: null,
  heading: "Options",
  description: null,
  content: { json: JSON.stringify(tree), schemaVersion: 1 },
};

async function Page() {
  const store = await storeFromRootParams();
  const config = await getStoreConfig(store);
  return <CmsPageView page={PAGE} store={store} t={translator(config.locale)} />;
}

export default function CmsOptionsFixture() {
  return (
    <main data-template="cms" className={CMS_PAGE_WIDE}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </main>
  );
}
