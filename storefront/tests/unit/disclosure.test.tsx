import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  Disclosure,
  DisclosureIcon,
  DisclosureState,
  DisclosureTrigger,
  disclosureTriggerVariants,
} from "@/components/ui/disclosure";

// The one disclosure (#349): native <details> and <summary>, so it works without the bundle.

describe("Disclosure", () => {
  it("is a details element with its summary, and keeps its state in the open attribute", () => {
    const html = renderToStaticMarkup(
      <Disclosure open>
        <DisclosureTrigger>
          Sort <DisclosureIcon />
        </DisclosureTrigger>
        <ul />
      </Disclosure>,
    );
    expect(html).toMatch(/^<details data-slot="disclosure" class="" open="">/);
    expect(html).toContain('<summary data-slot="disclosure-trigger"');
    expect(html).not.toMatch(/ aria-expanded="/);
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("hides the content while closed only where asked", () => {
    const native = renderToStaticMarkup(<Disclosure>x</Disclosure>);
    const hidden = renderToStaticMarkup(<Disclosure closed="hidden">x</Disclosure>);
    expect(native).not.toContain(":not([open])");
    expect(hidden).toContain("[&amp;:not([open])&gt;:not(summary)]:hidden");
  });

  it("follows its own summary, so a disclosure inside another follows its own state", () => {
    const icon = renderToStaticMarkup(<DisclosureIcon />);
    expect(icon).toContain("[[open]&gt;summary_&amp;]:rotate-180");
    expect(icon).not.toContain("group-open");
    const more = renderToStaticMarkup(<DisclosureState when="open">Less</DisclosureState>);
    expect(more).toContain("hidden [[open]&gt;summary&gt;&amp;]:inline");
  });

  it("draws a button trigger with aria-expanded the same way (the menu drawer's rows)", () => {
    const row = disclosureTriggerVariants({ look: "row" });
    expect(row).toContain("focus-visible:focus-ring");
    expect(row).toContain("hover:bg-accent");
    const icon = renderToStaticMarkup(<DisclosureIcon turn="down" />);
    expect(icon).toContain("-rotate-90");
    expect(icon).toContain("[[aria-expanded=true]_&amp;]:rotate-0");
  });

  it("gives every trigger look one focus ring", () => {
    for (const look of ["plain", "native", "button", "row"] as const) {
      const classes = disclosureTriggerVariants({ look }).split(/\s+/);
      expect(
        classes.filter((name) => name === "focus-visible:focus-ring"),
        look,
      ).toHaveLength(1);
    }
  });
});
