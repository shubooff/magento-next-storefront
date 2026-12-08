import { describe, expect, it } from "vitest";

import { toNavCategories } from "@/lib/catalog/navigation";

const node = (uid: string, position: number, extra: object = {}) => ({
  uid,
  name: `Name ${uid}`,
  url_path: `path/${uid}`,
  include_in_menu: 1,
  position,
  ...extra,
});

describe("toNavCategories", () => {
  it("keeps menu categories in Magento's position order, with their menu children", () => {
    const tree = toNavCategories([
      node("b", 2),
      node("a", 1, { children: [node("a2", 2), node("a1", 1, { children: [node("a1x", 1)] })] }),
    ]);
    expect(tree).toEqual([
      {
        uid: "a",
        name: "Name a",
        path: "/path/a",
        children: [
          {
            uid: "a1",
            name: "Name a1",
            path: "/path/a1",
            children: [{ uid: "a1x", name: "Name a1x", path: "/path/a1x", children: [] }],
          },
          { uid: "a2", name: "Name a2", path: "/path/a2", children: [] },
        ],
      },
      { uid: "b", name: "Name b", path: "/path/b", children: [] },
    ]);
  });

  it("drops categories outside the menu, with their children", () => {
    const tree = toNavCategories([
      node("in", 1, { children: [node("hidden", 1, { include_in_menu: 0 })] }),
      node("out", 2, { include_in_menu: 0, children: [node("child", 1)] }),
    ]);
    expect(tree.map((category) => category.uid)).toEqual(["in"]);
    expect(tree[0]?.children).toEqual([]);
  });

  it("drops entries without a name or a path, and nulls", () => {
    expect(
      toNavCategories([null, node("a", 1, { name: "" }), node("b", 2, { url_path: null })]),
    ).toEqual([]);
    expect(toNavCategories(null)).toEqual([]);
    expect(toNavCategories(undefined)).toEqual([]);
  });
});
