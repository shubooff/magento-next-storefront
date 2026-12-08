import { CmsContent } from "@/lib/cms/render";
import { storeFromRootParams } from "@/lib/store/root";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// The acceptance examples of spec 04, section 4.4 (task P3-6) as the live site renders a published
// tree: `CmsContent`'s validation, Puck's server <Render> and each block's server render, against
// Shubo_E2eFixtures' products and categories. It stands in for a CMS page holding the tree, so the
// data blocks' static shell and its tag count (`check:shell-tags`) are checked without a Magento
// change. The CMS route itself is checked with `e2e-cms`. Rendered as the route renders: fully
// static, with no Suspense boundary around the blocks (D-112).

export const ensureStatic = "navigation";

const content = { json: JSON.stringify(ACCEPTANCE_TREE), schemaVersion: 1 };

async function Blocks() {
  const store = await storeFromRootParams();
  return <CmsContent content={content} source="e2e-acceptance" store={store} />;
}

export default function CmsAcceptanceFixture() {
  return (
    <main data-template="cms" className="mx-auto max-w-5xl px-4 py-8">
      <article data-content="blocks" className="flex flex-col gap-8">
        <h1 className="sr-only">CMS acceptance blocks</h1>
        <Blocks />
      </article>
    </main>
  );
}
