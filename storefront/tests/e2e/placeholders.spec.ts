import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// The pair check of the loading check (spec 11 section 5.3.1, D-113; DS-12): every view on the pair
// page `tests/e2e/pages/placeholders.test/` is drawn with its data and without it, and the two must
// have the same boxes within spec 11's ±1 px, at 390 and 1440 px, in light and dark. The page's
// `fallbacks` are checked against every hole in the shop by tests/unit/hole-fallbacks.test.ts.

const PAGE = "/default/e2e/placeholders.test";
const TOLERANCE = 1;
const WIDTHS = [390, 1440] as const;
const SCHEMES = ["light", "dark"] as const;

type Box = { x: number; y: number; width: number; height: number };
type Side = { root: Box; slots: Record<string, Box[]> };
type Pair = { name: string; loose: string[]; content: Side; placeholder: Side };

/** Every pair's two sides: the root's box and each `data-slot` element's, relative to its side. */
function readPairs(page: Page): Promise<Pair[]> {
  return page.locator("[data-pair]").evaluateAll((sections) => {
    const box = (element: Element, origin: DOMRect) => {
      const rect = element.getBoundingClientRect();
      return {
        x: rect.x - origin.x,
        y: rect.y - origin.y,
        width: rect.width,
        height: rect.height,
      };
    };
    const side = (container: Element) => {
      const origin = container.getBoundingClientRect();
      const root = container.firstElementChild;
      if (!root) throw new Error("a pair's side is empty");
      const slots: Record<string, ReturnType<typeof box>[]> = {};
      for (const element of container.querySelectorAll("[data-slot]")) {
        const slot = element.getAttribute("data-slot")!;
        // A placeholder bar is its line's; an element drawn as `contents` has no box of its own.
        if (slot === "placeholder" || getComputedStyle(element).display === "contents") continue;
        // Not rendered at this width (a `hidden` part, or inside one): it has no box to compare.
        if (element.getClientRects().length === 0) continue;
        (slots[slot] ??= []).push(box(element, origin));
      }
      return { root: box(root, origin), slots };
    };
    return sections.map((section) => ({
      name: section.getAttribute("data-pair")!,
      loose: (section.getAttribute("data-loose") ?? "").split(" ").filter(Boolean),
      content: side(section.querySelector(':scope > [data-side="content"]')!),
      placeholder: side(section.querySelector(':scope > [data-side="placeholder"]')!),
    }));
  });
}

/** "root height 52 → 50", one line per property out of tolerance. */
function differences(what: string, expected: Box, actual: Box): string[] {
  return (["x", "y", "width", "height"] as const)
    .filter((key) => Math.abs(expected[key] - actual[key]) > TOLERANCE)
    .map((key) => `${what} ${key} ${round(expected[key])} → ${round(actual[key])}`);
}

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The root's box, then every slot's: the same slots, as many of each, with the same boxes. A slot
 * on only one side fails, either way, unless the pair names it `loose`.
 */
function comparePair(pair: Pair): string[] {
  const found = differences("root", pair.content.root, pair.placeholder.root);
  const slots = new Set([
    ...Object.keys(pair.content.slots),
    ...Object.keys(pair.placeholder.slots),
  ]);
  for (const slot of slots) {
    if (pair.loose.includes(slot)) continue;
    const expected = pair.content.slots[slot] ?? [];
    const actual = pair.placeholder.slots[slot] ?? [];
    if (expected.length !== actual.length) {
      found.push(`[data-slot=${slot}] count ${expected.length} → ${actual.length}`);
      continue;
    }
    expected.forEach((box, index) => {
      found.push(...differences(`[data-slot=${slot}]#${index}`, box, actual[index]!));
    });
  }
  return found.map((line) => `${pair.name}: ${line}`);
}

for (const width of WIDTHS) {
  for (const scheme of SCHEMES) {
    test(`each view's placeholder has its content's boxes at ${width} px, ${scheme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(PAGE);
      // The pairs that read Magento stream in, and client views render once hydrated: measure
      // when no boundary in a pair is still pending and the page's requests have settled.
      await page.waitForLoadState("networkidle");
      await expect(page.locator("[data-pair] template")).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      const pairs = await readPairs(page);
      expect(pairs.length).toBeGreaterThan(0);
      expect(pairs.flatMap(comparePair)).toEqual([]);
    });
  }
}

test("a placeholder pulses after 300 ms; under reduced motion nothing moves", async ({ page }) => {
  const bar = page.locator('[data-pair="placeholder-heading"] [data-slot="placeholder"] > span');
  const pulse = () =>
    bar.evaluate((element) =>
      element.getAnimations().map((animation) => {
        const timing = animation.effect!.getComputedTiming();
        return { delay: timing.delay, duration: timing.duration, iterations: timing.iterations };
      }),
    );
  await page.goto(PAGE);
  expect(await pulse()).toEqual([{ delay: 300, duration: 1600, iterations: Infinity }]);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(PAGE);
  expect(await pulse()).toEqual([]);
});

test("the general loader's spinner appears after 300 ms, its fill from the first paint", async ({
  page,
}) => {
  await page.goto(PAGE);
  const region = page.locator('[data-loader] [data-slot="loading-region"]');
  await expect(region).not.toHaveAttribute("aria-busy");
  await expect(page.locator('[aria-busy="true"] [data-slot="loading-region"]')).toHaveCount(0);
  await expect(region.getByRole("status")).toHaveCount(1);
  const appear = await region
    .locator("span")
    .first()
    .evaluate((element) =>
      element.getAnimations().map((animation) => animation.effect!.getComputedTiming().delay),
    );
  expect(appear).toEqual([300]);
  const fill = await region.evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(fill).not.toBe("rgba(0, 0, 0, 0)");
});
