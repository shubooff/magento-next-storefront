import { globSync, readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { BLOCKS } from "@/blocks/registry";
import { resolvePlacement } from "@/blocks/shared/placement";
import { anchorProblems, headingAnchorsOf } from "@/lib/cms/anchors";
import { checkTree } from "@/lib/cms/publish-check";
import { readTree } from "@/lib/cms/tree";
import { ANCHOR, HEADING_PROPS, isBlockAnchor, RESERVED_ANCHORS } from "@/lib/html/anchor";

// The anchor of a block (#332, D-242): its shape, its uniqueness on the page, and the shop's own ids,
// which it can never take. That each block's root carries it: tests/e2e/cms-options.spec.ts.

vi.mock("@/lib/cms/operations", () => ({}));

const text = (id: string, props: object = {}) => ({
  type: "RichText",
  props: { id, body: "<p>Text.</p>", ...props },
});
const hero = (id: string, title: string, props: object = {}) => ({
  type: "Hero",
  props: { id, title, subtitle: "", ...props },
});
const columns = (id: string, first: object[], props: object = {}) => ({
  type: "Columns",
  props: { id, layout: "halves", first, second: [], third: [], ...props },
});
const json = (content: object[]) => JSON.stringify({ root: { props: {} }, content });
const read = (content: object[]) =>
  readTree(json(content), 1, "test", { config: { components: {} } })!.content;
const errors = (content: object[]) => checkTree(json(content), 1).errors;

describe("the shop's own ids", () => {
  const files = globSync(["app/**/*.tsx", "components/**/*.tsx", "blocks/**/*.tsx"], {
    exclude: (name) => name.includes("(e2e-fixture)"),
  });
  const sources = files.map((file) => readFileSync(file, "utf8"));

  it("of an anchor's shape are the reserved list, so a new one is added to it", () => {
    const ids = new Set<string>(["top"]);
    for (const source of sources) {
      for (const [, id] of source.matchAll(/\bid="([^"]+)"/g)) ids.add(id!);
      for (const [, name] of source.matchAll(/\bid=\{([A-Z][A-Z_]+)\}/g)) {
        const value = new RegExp(`const ${name} = "([^"]+)"`).exec(sources.join("\n"));
        ids.add(value![1]!);
      }
    }
    // The product page's rails, whose id holds their slot.
    const rails = sources[files.findIndex((file) => file.endsWith("product-rails.tsx"))]!;
    for (const [, slot] of rails.matchAll(/(?<![-\w])slot="([^"]+)"/g)) ids.add(`rail-${slot}`);
    const shaped = [...ids].filter((id) => ANCHOR.test(id) && !id.startsWith("revision-preview"));
    expect(shaped.toSorted()).toEqual([...RESERVED_ANCHORS].toSorted());
  });

  it("are never a block's anchor, nor is anything of another shape", () => {
    for (const id of RESERVED_ANCHORS) expect(isBlockAnchor(id), id).toBe(false);
    for (const id of ["page_content", "Size", "a b", "-a", "", "a".repeat(81), 5, null]) {
      expect(isBlockAnchor(id), String(id)).toBe(false);
    }
    for (const id of ["delivery", "size-guide", "a".repeat(80), "доставка"]) {
      expect(isBlockAnchor(id), id).toBe(true);
    }
  });
});

describe("the headings that have an anchor of their own", () => {
  it("are drawn by the blocks the map names", () => {
    const drawing = globSync("blocks/*/view.tsx").filter((file) =>
      /anchorId\(|<ProductsHeader/.test(readFileSync(file, "utf8")),
    );
    expect(drawing.map((file) => file.split("/")[1]).toSorted()).toEqual(
      Object.keys(HEADING_PROPS).toSorted(),
    );
  });

  it("are read from rich text as the sanitiser gives them", () => {
    expect(
      headingAnchorsOf(
        text("t", {
          body: '<h2>Size &amp; fit</h2><p>x</p><h3 class="a"><em>Size</em> fit</h3><h2 id="own">Z</h2><h4>No</h4>',
        }),
      ),
    ).toEqual(["size-fit", "size-fit-2", "own"]);
    // An id in the HTML is kept first, whatever its quotes; `data-id` is none; a directive is resolved.
    expect(
      headingAnchorsOf(
        text("t", {
          body: '<h2>A</h2><h2>A</h2><h2 id=\'a-2\'>B</h2><h2 data-id="x">{{trans "Delivery"}}</h2>',
        }),
      ),
    ).toEqual(["a", "a-3", "a-2", "delivery"]);
  });
});

describe("a block's anchor", () => {
  it("is none by default, and one the rules refuse is none, never a dropped block", () => {
    for (const [type, { schema }] of Object.entries(BLOCKS)) {
      const parsed = schema.safeParse({ id: "x" });
      const issues = parsed.success ? [] : parsed.error.issues.map((issue) => issue.path[0]);
      expect(issues, type).not.toContain("anchor");
    }
    for (const anchor of [undefined, "Bad One", "top", 7, null, { a: 1 }]) {
      const [block] = read([text("a", { anchor })]);
      expect(block!.props.anchor, String(anchor)).toBe("");
    }
    expect(read([text("a", { anchor: "delivery" })])[0]!.props.anchor).toBe("delivery");
  });

  it("stays with the first block that has it, blocks in columns included", () => {
    const [first, second, third] = read([
      text("a", { anchor: "care" }),
      columns("b", [text("b1", { anchor: "care" }), text("b2", { anchor: "wash" })]),
      text("c", { anchor: "wash" }),
    ]);
    expect(first!.props.anchor).toBe("care");
    expect(second!.props.first.map((block: { props: object }) => block.props)).toMatchObject([
      { id: "b1", anchor: "" },
      { id: "b2", anchor: "wash" },
    ]);
    expect(third!.props).toMatchObject({ id: "c", anchor: "" });
  });

  it("gives way to a heading's, wherever it stands on the page", () => {
    const tree = [
      text("a", { anchor: "delivery" }),
      text("b", { body: "<h2>Delivery</h2>" }),
      hero("c", "Size guide", { anchor: "size-guide" }),
    ];
    const blocks = read(tree);
    expect(blocks.map((block) => block.props.anchor)).toEqual(["", "", ""]);
    // The one a heading takes it from does not take it from the heading's own block.
    expect(
      errors([text("a", { anchor: "delivery" }), hero("b", "Delivery", { anchor: "delivery" })]),
    ).toEqual([{ kind: "anchorTaken", block: "a", type: "RichText", anchor: "delivery" }]);
    // The Hero's own heading has the anchor already: the link works, so nothing is wrong.
    expect(errors(tree)).toEqual([
      { kind: "anchorTaken", block: "a", type: "RichText", anchor: "delivery" },
    ]);
  });

  it("stops a publish when it is taken or refused, naming the block", () => {
    expect(
      errors([
        text("a", { anchor: "care" }),
        columns("b", [text("b1", { anchor: "care" })]),
        text("c", { anchor: "top" }),
        text("d", { anchor: "Not One" }),
        text("e", { anchor: "" }),
      ]),
    ).toEqual([
      { kind: "anchorTaken", block: "b1", type: "RichText", anchor: "care" },
      { kind: "anchorInvalid", block: "c", type: "RichText", anchor: "top" },
      { kind: "anchorInvalid", block: "d", type: "RichText", anchor: "Not One" },
    ]);
    // A block the page would drop takes nothing, nor do the blocks in it.
    expect(
      errors([
        columns("bad", [text("b1", { anchor: "care" })], { layout: "fifths" }),
        text("c", { anchor: "care" }),
      ]).map(({ kind }) => kind),
    ).toEqual(["invalid"]);
    expect(anchorProblems([text("a"), hero("b", "Same"), hero("c", "Same")]).problems).toEqual([]);
  });

  it("is the root's id on a page only", () => {
    const id = (page: "home" | "page" | undefined, anchor: unknown = "care") =>
      resolvePlacement("RichText", { anchor }, page).id;
    expect(id("home")).toBe("care");
    expect(id("page")).toBe("care");
    // A category's, a product's or a slot's block: several can share one page.
    expect(id(undefined)).toBeUndefined();
    expect(id("page", "")).toBeUndefined();
    expect(id("page", "Bad One")).toBeUndefined();
    // On the canvas, whose props are not read by `readTree`: the block's own heading has it.
    const banner = { heading: "Care", anchor: "care" };
    expect(resolvePlacement("Banner", banner, "page").id).toBeUndefined();
    expect(resolvePlacement("Banner", { ...banner, heading: "Other" }, "page").id).toBe("care");
  });
});
