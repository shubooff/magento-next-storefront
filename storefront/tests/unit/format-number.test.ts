import { describe, expect, it } from "vitest";

import { pluralCategory } from "@/lib/format/number";

describe("pluralCategory", () => {
  it.each([
    [0, "other"],
    [1, "one"],
    [1.5, "other"],
    [2, "other"],
    [21, "other"],
  ])("English: %d is %s", (value, category) => {
    expect(pluralCategory(value, "en-US")).toBe(category);
  });

  // Polish has a form of its own for 2 to 4 (not 12 to 14), one for the other whole numbers and one
  // for fractions: 1 produkt, 2 produkty, 5 produktów, 1,5 produktu.
  it.each([
    [0, "many"],
    [1, "one"],
    [1.5, "other"],
    [2, "few"],
    [4, "few"],
    [5, "many"],
    [12, "many"],
    [21, "many"],
    [22, "few"],
  ])("Polish: %d is %s", (value, category) => {
    expect(pluralCategory(value, "pl-PL")).toBe(category);
  });
});
