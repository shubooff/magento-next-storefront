import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { DRAWERS, drawerReport } from "./drawers";
import type { DrawerReport } from "./drawers";

// The command palette (DS-9, the boards "Search · command palette"): the drawer check (opened with
// Enter on the header's search box, Esc and Close return focus to it, modal, motion against
// duration-slow), then what spec 03 section 5 asks of it: the shortcut opens it with focus in the
// field and Esc returns focus to where it was; typing lists suggestions with the first active; the
// arrow keys move the active option and wrap; Enter opens the active one.

const QUERY = "linen";

/** The option aria-activedescendant names, by its text. */
async function activeOption(page: Page): Promise<string> {
  return page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>(
      '[data-slot="search-palette"] [role="combobox"]',
    );
    const id = input?.getAttribute("aria-activedescendant");
    const option = id ? document.getElementById(id) : null;
    return option?.getAttribute("aria-selected") === "true"
      ? (option.textContent ?? "").replace(/\s+/g, " ").trim()
      : "";
  });
}

export async function paletteReport(
  page: Page,
  name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const report = await drawerReport(page, name, reduced);
  const failures = [...report.failures];
  const palette = DRAWERS[name]!;
  const dialog = palette.dialog(page);
  const field = dialog.getByRole("combobox");

  // The shortcut, from another control: focus moves into the field and comes back on Esc.
  const home = page.locator("header a").first();
  await home.focus();
  const shortcut = await page.evaluate(() =>
    /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? "Meta+K" : "Control+K",
  );
  await page.keyboard.press(shortcut);
  await dialog.waitFor({ state: "visible" });
  // The dialog moves focus in on the frame after it shows.
  const focused = await page
    .waitForFunction(
      () =>
        document.activeElement?.closest('[data-slot="search-palette"]') !== null &&
        document.activeElement?.getAttribute("role") === "combobox",
      undefined,
      { timeout: 500 },
    )
    .then(() => true)
    .catch(() => false);
  if (!focused) failures.push(`${shortcut} did not put focus in the palette's field`);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  if (!(await home.evaluate((element) => element === document.activeElement))) {
    failures.push(`focus did not return to where it was after ${shortcut} and Escape`);
  }

  // Typing, the arrow keys and Enter.
  await palette.trigger(page).click();
  await dialog.waitFor({ state: "visible" });
  await field.pressSequentially(QUERY);
  const options = dialog.getByRole("option");
  await dialog.locator('[role="option"][aria-selected="true"]').first().waitFor();
  await dialog.locator('[data-slot="spinner"]').waitFor({ state: "detached" });
  const texts = (await options.allTextContents()).map((text) => text.replace(/\s+/g, " ").trim());
  if (texts.length < 3) failures.push(`"${QUERY}" listed ${texts.length} options, not at least 3`);
  if ((await activeOption(page)) !== texts[0]) failures.push("the first option is not active");
  await page.keyboard.press("ArrowDown");
  if ((await activeOption(page)) !== texts[1])
    failures.push("ArrowDown did not move to the second option");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  const seeAll = en.search.seeAll.replace("{query}", QUERY);
  if ((await activeOption(page)) !== seeAll) {
    failures.push(`ArrowUp from the first option did not wrap to "${seeAll}"`);
  }
  await page.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await page.waitForURL((url) => url.pathname === "/search" && url.searchParams.get("q") === QUERY);
  return { ...report, failures: [...new Set(failures)] };
}
