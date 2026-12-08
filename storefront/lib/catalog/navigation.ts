import type { NavCategory } from "@/lib/catalog/types";

export type NavNode = {
  readonly uid: string;
  readonly name?: string | null;
  readonly url_path?: string | null;
  readonly include_in_menu?: number | null;
  readonly position?: number | null;
  readonly children?: ReadonlyArray<NavNode | null> | null;
};

/** The menu entries among `nodes`: in the menu, with a name and a path, by Magento's position. */
export function toNavCategories(
  nodes: ReadonlyArray<NavNode | null> | null | undefined,
): NavCategory[] {
  return (nodes ?? [])
    .filter((node): node is NavNode & { name: string; url_path: string } =>
      Boolean(node?.uid && node.name && node.url_path && node.include_in_menu === 1),
    )
    .toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((node) => ({
      uid: node.uid,
      name: node.name,
      path: `/${node.url_path}`,
      children: toNavCategories(node.children),
    }));
}
