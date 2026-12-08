import { describe, expect, it } from "vitest";

import { SCHEMA_VERSION } from "@/blocks/migrations";
import { editorTree } from "@/components/editor/editor-tree";

// The tree the editor canvas opens (spec 04, section 6): never validated, but never saved over when
// it could not be read or was saved by a later schema version (D-088).

const hero = { type: "Hero", props: { id: "h", title: "T", subtitle: "" } };
const gone = { type: "Gone", props: { id: "g" } };
const tree = JSON.stringify({ root: { props: {} }, content: [hero, gone] });

describe("editorTree", () => {
  it("opens a stored tree as it is, a block the code does not know included", () => {
    expect(editorTree(tree, SCHEMA_VERSION)).toEqual({
      data: { root: { props: {} }, content: [hero, gone] },
      problem: null,
    });
  });

  it("marks text that is not a tree as unreadable, with an empty canvas", () => {
    for (const json of ["not json", "[]", '{"root":{}}', "null"]) {
      expect(editorTree(json, 1)).toEqual({
        data: { root: { props: {} }, content: [] },
        problem: "unreadable",
      });
    }
  });

  it("shows a tree of a later schema version unmigrated, marked newer", () => {
    expect(editorTree(tree, SCHEMA_VERSION + 1)).toEqual({
      data: { root: { props: {} }, content: [hero, gone] },
      problem: "newer",
    });
  });
});
