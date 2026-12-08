import type { Config, Data } from "@puckeditor/core";
import { Render } from "@puckeditor/core/rsc";

import { guarded } from "@/blocks/config.server";
import { HeroView } from "@/blocks/Hero/view";

import { BlockThrows, BlockUnavailable } from "../failures";

// A block whose Magento read fails and a block that throws a plain error, between blocks that do
// not, rendered as the live site renders blocks (spec 04, section 4.2, step 3; rule 21) on a fully
// static page, as the CMS route is (D-112): the page is still built, and each failing block renders
// nothing.

export const ensureStatic = "navigation";

const config: Config<{
  Hero: { title: string; subtitle: string };
  Broken: object;
  Throws: object;
}> = {
  components: {
    Hero: { render: guarded("Hero", HeroView) },
    Broken: { render: guarded("Broken", BlockUnavailable) },
    Throws: { render: guarded("Throws", BlockThrows) },
  },
};

const data: Data = {
  root: { props: {} },
  content: [
    { type: "Hero", props: { id: "before", title: "Before the broken block", subtitle: "" } },
    { type: "Broken", props: { id: "broken" } },
    { type: "Throws", props: { id: "throws" } },
    { type: "Hero", props: { id: "after", title: "After the broken block", subtitle: "" } },
  ],
};

export default function CmsBlocksFixture() {
  return (
    <main>
      <h1>CMS blocks</h1>
      <Render config={config as Config} data={data} />
    </main>
  );
}
