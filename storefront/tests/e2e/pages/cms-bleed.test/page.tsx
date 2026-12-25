import { Suspense } from "react";

import { CmsContent } from "@/lib/cms/render";
import { storeFromRootParams } from "@/lib/store/root";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// The acceptance blocks on a full-width page, as the home page draws its tree (`data-bleed` and the
// home page's defaults, `page="home"`; D-108, D-133):
// band blocks across the window, every other block in the page column, and blocks inside a Columns
// block kept to their column (tests/e2e/cms-bleed.spec.ts).

const content = {
  json: JSON.stringify(ACCEPTANCE_TREE),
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
