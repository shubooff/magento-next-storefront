// TEMPORARY (#774): the admin in a browser; removed before the last head.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("probe: the admin in a browser", async ({ page }) => {
  test.setTimeout(240_000);
  const env = Object.fromEntries(
    readFileSync("../magento/.env", "utf8")
      .split("\n")
      .filter((line) => /^[A-Z]/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  ) as Record<string, string>;
  const hosts = new Set<string>();
  const problems: string[] = [];
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text().slice(0, 300));
  });
  await page.goto(`http://${env.ADMIN_HOST}:${env.ADMIN_PORT}/${env.ADMIN_FRONTNAME}`, {
    timeout: 120_000,
  });
  await page.fill("#username", env.ADMIN_USER!);
  await page.fill("#login", env.ADMIN_PASSWORD!);
  await page.click(".action-login");
  await page.waitForURL(/dashboard/, { timeout: 120_000 });
  await page.waitForLoadState("load");
  await page.waitForTimeout(15_000);
  const modals = await page.locator(".modal-popup._show, .modal-slide._show").allInnerTexts();
  const heading = await page.locator("h1").first().innerText();
  const flag = await page.evaluate(() => "adminAnalyticsMetadata" in window);
  expect(
    JSON.stringify({
      heading,
      flag,
      hosts: [...hosts],
      modals: modals.map((m) => m.slice(0, 300)),
      problems,
    }),
  ).toBe("PROBE admin");
});
