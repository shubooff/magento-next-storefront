import { expect, test } from "@playwright/test";

// Root-level files (#195, D-072), in both projects. The app's own files are served; the proxy
// answers any other path with a file extension with the not-found route's 404, never a 500.

test("the favicon is served", async ({ request }) => {
  const response = await request.get("/favicon.ico");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/x-icon");
  const body = await response.body();
  // An ICO file starts with reserved 0 and type 1 (icon).
  expect([...body.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
});

test("root-level files the app does not serve answer 404", async ({ request }) => {
  for (const path of [
    "/apple-touch-icon.png",
    "/apple-touch-icon-precomposed.png",
    "/wp-login.php",
    "/e2e-no-such-file.html",
    "/e2e-no-such-folder/e2e-no-such-file.json",
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
  }
});

test("an unknown root path answers 404 with the not-found page", async ({ page }) => {
  const response = await page.goto("/e2e-no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("robots.txt is served", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/^text\/plain/);
});
