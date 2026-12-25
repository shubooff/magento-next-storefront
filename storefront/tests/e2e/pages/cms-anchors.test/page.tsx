import { Suspense } from "react";

import { CmsPageView } from "@/components/cms/cms-page";
import { CMS_PAGE_WIDE } from "@/components/cms/layout";
import type { PublishedCmsPage } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// The acceptance page with an anchor on every block (#332, D-242), `at-<the block's id>`, one of them
// inside Columns, and an "On this page" box that links to three of them; then two blocks whose anchor
// is taken or refused, which show without one (tests/e2e/cms-options.spec.ts).

type Block = { type: string; props: Record<string, unknown> & { id: string } };

const anchored = (block: Block): Block => ({
  ...block,
  props: {
    ...block.props,
    anchor: `at-${block.props.id}`,
    // A box block's outer element, which then is its root, has the anchor too.
    ...(block.type === "Notice" ? { spaceAbove: "l" } : {}),
    ...(block.type === "Columns" ? { first: (block.props.first as Block[]).map(anchored) } : {}),
  },
});
const link = (label: string, url: string) => ({ label, link: { kind: "url", url } });
const text = (id: string, anchor: string): Block => ({
  type: "RichText",
  props: { id, body: `<p>${id}</p>`, anchor },
});

const PAGE: PublishedCmsPage = {
  id: null,
  identifier: "e2e-anchors",
  title: "Anchors",
  metaTitle: null,
  heading: "Anchors",
  description: null,
  content: {
    json: JSON.stringify({
      root: { props: {} },
      content: [
        {
          type: "LinkList",
          props: {
            id: "links",
            heading: "On this page",
            links: [link("The video", "#at-acc-video"), link("The notice", "#at-acc-notice")],
            category: [],
          },
        },
        ...(ACCEPTANCE_TREE.content as unknown as Block[]).map(anchored),
        text("taken", "at-acc-video"),
        text("refused", "Not One"),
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

export default function CmsAnchorsFixture() {
  return (
    <main data-template="cms" className={CMS_PAGE_WIDE}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </main>
  );
}
