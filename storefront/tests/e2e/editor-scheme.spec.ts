import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { openAcceptance } from "./support/editor";

// The field panel in a light and a dark system setting (#707; spec 04, section 6), in both projects.
// Puck draws its panel in light only, so our fields in it keep the light tokens whatever the system
// says; the canvas is a document of its own and follows the system, as the shop does.
// Against local Magento these tests only read the fixtures' `e2e-cms-blocks`.

test.use({ viewport: { width: 1440, height: 900 } });

/** Puck's field panel: the form around the fields (Puck renders it twice; one is visible). */
const panelOf = (page: Page): Locator =>
  page
    .locator("form")
    .filter({ has: page.locator('[data-field="image"]') })
    .filter({ visible: true });

/** What each element inside the panel paints, in document order: its text, fill and drawn border. */
const paint = (panel: Locator): Promise<string[]> =>
  panel.evaluate((form) =>
    [...form.querySelectorAll("*")].map((element) => {
      const style = getComputedStyle(element);
      const parts = [element.tagName.toLowerCase(), style.color, style.backgroundColor];
      if (parseFloat(style.borderTopWidth) > 0) parts.push(`border ${style.borderTopColor}`);
      // The browser draws a control's own parts (a select's list, a file button) by its scheme.
      if (element.matches("input, select, textarea, button")) parts.push(style.colorScheme);
      return parts.join(" ");
    }),
  );

test("the field panel looks the same in light and dark, and the canvas follows the system", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const canvas = await openAcceptance(page, 9230);
  // The Hero has an image, two links and a video: every kind of our fields but the pickers.
  await canvas.locator('[data-block="hero"]').getByRole("heading").first().click();
  const panel = panelOf(page);
  await expect(panel.locator('[data-field="link"]').first()).toBeAttached();
  const surface = () =>
    canvas.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);

  const light = { panel: await paint(panel), canvas: await surface() };
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expect.poll(surface).not.toBe(light.canvas);
  expect(await paint(panel)).toEqual(light.panel);
  await test.info().attach("editor-dark", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  // Our fields are read against the panel's own white, in the setting that broke them.
  const { violations } = await new AxeBuilder({ page })
    .include('form [data-field="image"]')
    .include('form [data-field="link"]')
    .include('form [data-field="video"]')
    .withRules(["color-contrast"])
    .analyze();
  expect(violations.flatMap((violation) => violation.nodes.map((node) => node.html))).toEqual([]);
});
