import "server-only";

import { isBlockAnchor, propHeadingAnchor } from "@/lib/html/anchor";
import { headingIds } from "@/lib/html/sanitize";

// The anchors of a page's blocks (#332, D-242): each unique in the tree, and never the anchor a
// heading of the page already has. The live site reads one that is taken as none (`readTree`); the
// check before a publish names it (`publish-check.ts`).

type AnchoredBlock = {
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
};

/** The anchors a block's own headings carry. */
export function headingAnchorsOf({ type, props }: AnchoredBlock): string[] {
  if (type === "RichText") return typeof props.body === "string" ? headingIds(props.body) : [];
  const anchor = propHeadingAnchor(type, props);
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
    if (holders?.size === 1 && holders.has(block)) own.push(block);
    else if (holders || seen.has(anchor)) problems.push({ block, kind: "taken" });
    else seen.add(anchor);
  }
  return { problems, own };
}
