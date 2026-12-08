import type { LinkListProps } from "@/blocks/LinkList/schema";
import { LinkListView } from "@/blocks/LinkList/view";
import type { ResolvedAction } from "@/blocks/shared/action-link";
import { resolveAction } from "@/blocks/shared/link.server";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import type { StoreContext } from "@/lib/store/request";
import { backgroundOf } from "@/blocks/shared/options";

/** The list's links that have a label and still resolve, in their order. */
export async function resolveLinks(
  store: StoreContext,
  links: LinkListProps["links"],
): Promise<ResolvedAction[]> {
  const resolved = await Promise.all(links.map((link) => resolveAction(store, link)));
  return resolved.filter((link) => link !== null);
}

export async function LinkListServer({
  puck,
  placement,
  heading,
  links,
  background,
}: ServerBlockProps<LinkListProps>) {
  // On a page the list is the box of the CmsPage boards' "On this page" links (D-108); the slots'
  // columns and menu links are drawn by the shop's chrome from the same block.
  return (
    <LinkListView
      placement={placement}
      heading={heading.trim()}
      links={await resolveLinks(storeOf(puck), links)}
      variant="box"
      background={backgroundOf({ background })}
    />
  );
}
