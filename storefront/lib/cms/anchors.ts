import { ANCHOR, headingAnchor, isBlockAnchor } from "@/lib/html/anchor";

// The anchors of a page's blocks (#332, D-242): each unique in the tree, and never the anchor a
// heading of the page already has. The live site reads one that is taken as none (`readTree`); the
// check before a publish names it (`publish-check.ts`).

type AnchoredBlock = {
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
};

/** The blocks that draw a heading with its anchor (`anchorId`), and the prop that holds its text. */
export const HEADING_PROPS: Readonly<Record<string, string>> = {
  Hero: "title",
  MediaText: "heading",
  ProductCarousel: "heading",
  ProductGrid: "heading",
  CategoryTiles: "heading",
  SpecTable: "heading",
  Banner: "heading",
  Faq: "heading",
  BrandStrip: "heading",
};

const RICH_HEADING = /<h[23]\b([^>]*)>([\s\S]*?)<\/h[23]>/gi;
const ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

/** The anchors of rich text's headings, as the sanitiser gives them (`lib/html/sanitize.ts`). */
function richTextAnchors(html: string): string[] {
  const used = new Set<string>();
  for (const [, attributes, inner] of html.matchAll(RICH_HEADING)) {
    const own = /\bid="([^"]*)"/.exec(attributes!)?.[1]?.trim();
    const anchor =
      own && ANCHOR.test(own)
        ? own
        : headingAnchor(
            inner!
              .replace(/<[^>]*>/g, "")
              .replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, (entity) => ENTITIES[entity]!),
          );
    if (!anchor) continue;
    let id = anchor;
    for (let n = 2; used.has(id); n++) id = `${anchor}-${n}`;
    used.add(id);
  }
  return [...used];
}

/** The anchors a block's own headings carry. */
export function headingAnchorsOf({ type, props }: AnchoredBlock): string[] {
  if (type === "RichText") return typeof props.body === "string" ? richTextAnchors(props.body) : [];
  const prop = Object.hasOwn(HEADING_PROPS, type) ? HEADING_PROPS[type]! : undefined;
  const anchor = prop === undefined ? "" : headingAnchor(props[prop]);
  return anchor ? [anchor] : [];
}

export type AnchorProblem<B> = { readonly block: B; readonly kind: "taken" | "invalid" };

/**
 * The blocks, in the page's order, whose anchor cannot stand: `invalid` against the rules of
 * `isBlockAnchor`, or `taken` by a block before it or by a heading. A block's own heading with the
 * same anchor is no problem (`own`): a link to it lands there already, so the block needs no id.
 */
export function anchorProblems<B extends AnchoredBlock>(
  blocks: readonly B[],
): { readonly problems: readonly AnchorProblem<B>[]; readonly own: readonly B[] } {
  const given = blocks.filter(({ props }) => props.anchor !== undefined && props.anchor !== "");
  const problems: AnchorProblem<B>[] = [];
  const own: B[] = [];
  if (given.length === 0) return { problems, own };
  const headings = new Map<string, Set<B>>();
  for (const block of blocks) {
    for (const anchor of headingAnchorsOf(block)) {
      headings.set(anchor, (headings.get(anchor) ?? new Set()).add(block));
    }
  }
  const seen = new Set<string>();
  for (const block of given) {
    const { anchor } = block.props;
    if (!isBlockAnchor(anchor)) {
      problems.push({ block, kind: "invalid" });
      continue;
    }
    const holders = headings.get(anchor);
    if (seen.has(anchor) || (holders && !(holders.size === 1 && holders.has(block)))) {
      problems.push({ block, kind: "taken" });
    } else if (holders) {
      own.push(block);
    }
    seen.add(anchor);
  }
  return { problems, own };
}
