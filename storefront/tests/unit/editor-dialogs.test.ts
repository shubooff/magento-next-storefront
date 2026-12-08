import { describe, expect, it } from "vitest";

import { problemText } from "@/components/editor/editor-dialogs";

// How the check before a publish names a problem (spec 04, section 6; P3-8).

describe("problemText", () => {
  it("names a block by its type and ID", () => {
    expect(problemText({ kind: "unknown", block: "old-1", type: "Retired" })).toBe(
      "Retired (old-1): this kind of block no longer exists.",
    );
  });

  it("leaves out the ID of a block that has none", () => {
    expect(problemText({ kind: "invalid", block: null, type: "Hero" })).toBe(
      "Hero: some of its settings are not valid.",
    );
    expect(problemText({ kind: "invalid", block: null, type: "" })).toBe(
      "a block: some of its settings are not valid.",
    );
  });
});
