import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

import {
  E2E_HERO_TITLE,
  editorControls,
  editorEntryCode,
  heroTree,
  PUCK_CSS,
  saveFixtureDraft,
} from "./support/editor";

// The editor shell (P3-4; spec 04, section 6), in both projects: the page loads the document through
// the editor session, and the proxy and the page refuse a missing or broken session. Against local
// Magento these tests only read (the fixtures' `e2e-cms`); the writes are in
// fixture-origin/editor-actions.spec.ts.

test("the editor opens on the document in Puck, with no request to another host", async ({
  page,
  request,
  baseURL,
}) => {
  const { code, type, id } = await editorEntryCode();
  if (process.env.E2E_ORIGIN === "fixtures") await saveFixtureDraft(id, heroTree(E2E_HERO_TITLE));
  // Every request of the page and of the canvas's iframe (spec 04, section 6: no third-party host).
  const hosts = new Set<string>();
  page.on("request", (sent) => {
    const url = new URL(sent.url());
    if (url.protocol === "http:" || url.protocol === "https:") hosts.add(url.origin);
  });

  await page.goto(`/editor/enter?code=${code}`);
  await expect(page).toHaveURL(new RegExp(`/editor/${type}/${id}$`));
  await expect(page.getByRole("heading", { level: 1, name: en.editor.title })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const workspace = page.locator('[data-slot="editor-workspace"]');
  await expect(workspace).toHaveAttribute("data-state", "ready");
  await expect(workspace.getByRole("heading", { level: 2 }).first()).not.toBeEmpty();

  // The stored tree on the canvas, drawn with the block's view inside Puck's iframe.
  const canvas = page.frameLocator('[data-slot="editor-canvas"] iframe');
  await expect(canvas.locator('[data-block="hero"]').first()).toContainText(E2E_HERO_TITLE);
  await expect(page.locator('[data-slot="editor-changes"]')).toHaveText(
    process.env.E2E_ORIGIN === "fixtures"
      ? en.editor.unpublishedChanges
      : en.editor.noUnpublishedChanges,
  );

  // Puck's stylesheet is the editor's own (the markers cms-page.spec.ts looks for on shop pages).
  const sheets = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
  const css = await Promise.all(sheets.map(async (href) => (await request.get(href)).text()));
  expect(css.join("\n")).toMatch(PUCK_CSS);

  await editorControls(page).revisions.click();
  await expect(page.getByRole("region", { name: en.editor.revisions })).toBeVisible();
  await expect(page.locator('[data-slot="editor-notice"]')).toBeEmpty();
  expect([...hosts]).toEqual([new URL(baseURL ?? "").origin]);
});

test("without the editor cookie the editor is a 404", async ({ request }) => {
  const response = await request.get("/editor/cms-page/2", { maxRedirects: 0 });
  expect(response.status()).toBe(404);
});

test("a cookie that does not unseal shows the session as ended", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "sf_editor", value: "v1.broken", url: `${baseURL}/editor/` }]);
  const response = await page.goto("/editor/cms-page/2");
  expect(response?.status()).toBe(200);
  const workspace = page.locator('[data-slot="editor-workspace"]');
  await expect(workspace).toHaveAttribute("data-state", "unavailable");
  await expect(workspace.getByRole("alert")).toHaveText(en.editor.ended);
  await expect(page.locator('[data-slot="editor-canvas"]')).toHaveCount(0);
});

test("an unknown kind of content or ID is a 404 from the proxy", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "sf_editor", value: "v1.broken", url: `${baseURL}/editor/` }]);
  for (const path of [
    "/editor/cms-product/2",
    "/editor/cms-page/0",
    "/editor/cms-page/99999999999",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.locator('main[data-template="not-found"]'), path).toBeVisible();
  }
});
