import { describe, expect, it } from "vitest";

import { fitTrail, textWidth } from "@/components/ui/breadcrumb-fit";

// Which parts of a breadcrumb leave a narrow line (#791, D-254); the browser's side is
// tests/e2e/listing-canvas.spec.ts.

const below = (name: string) => Number(/@max-\[(\d+)px\]/.exec(name)![1]);

describe("textWidth", () => {
  // The widths a browser measured for these names at 13 px in Archivo.
  it.each([
    ["Home", 35],
    ["Women", 44],
    ["Clothing", 48],
    ["Dresses", 48],
    ["Outerwear", 61],
    ["Accessories", 71],
    ["Sewing patterns", 93],
  ])("estimates %s at its %i px or up to a quarter more", (name, measured) => {
    expect(textWidth(name)).toBeGreaterThanOrEqual(measured);
    expect(textWidth(name)).toBeLessThanOrEqual(measured * 1.25);
  });
});

describe("fitTrail", () => {
  it("lets the first ancestor leave first, and shows the … from then on", () => {
    const { ancestors, more } = fitTrail("Home", ["Women", "Clothing", "Dresses"], "Linen Dress");
    const steps = ancestors.map(below);
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
    expect(more).toBe(`@max-[${steps[0]}px]:inline-flex`);
  });

  it("asks for less room when the page's own name is short", () => {
    const long = fitTrail("Home", ["Women", "Clothing"], "A long product name");
    const short = fitTrail("Home", ["Women", "Clothing"], "Tee");
    expect(below(short.ancestors[0]!)).toBeLessThan(below(long.ancestors[0]!));
  });

  it("never lets a part leave before the one in front of it", () => {
    // "A" is narrower than the "…" that would stand for it.
    for (const last of [
      "Clothing",
      "Clothing and",
      "Outdoor clothing",
      "Shoes",
      "Everything for men",
    ])
      for (const current of ["Tee", "Linen Dress"]) {
        const { ancestors, more } = fitTrail("Home", ["A", last], current);
        expect(below(ancestors[1]!)).toBeLessThanOrEqual(below(ancestors[0]!));
        expect(more).toBe(`@max-[${below(ancestors[0]!)}px]:inline-flex`);
      }
  });

  it("still lets parts leave on a line wider than 1024 px", () => {
    const names = Array.from({ length: 5 }, () => "Workwear and safety clothing");
    expect(below(fitTrail("Home", names, "A long product name").ancestors[0]!)).toBeGreaterThan(
      1024,
    );
  });

  it("keeps about eight letters of the page's name, and all of a shorter one", () => {
    expect(fitTrail("Home", ["Women"], "A long product name").current).toContain("min-w-14");
    expect(fitTrail("Home", ["Women"], undefined).current).toContain("min-w-14");
    expect(fitTrail("Home", ["Women"], "Tee").current).toBe("shrink-0");
  });

  it("has no … without ancestors", () => {
    expect(fitTrail("Home", [], "Sale")).toMatchObject({ ancestors: [], more: null });
  });
});
