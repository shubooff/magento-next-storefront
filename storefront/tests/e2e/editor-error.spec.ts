import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

// The (editor) route group's own error boundary (#260; spec 02, section 8), in both projects: an
// error while an editor route renders shows the editor's error view with a retry, inside the editor
// layout, with none of the shop's chrome. The test page throws until the time in its query.

const PATH = "/default/e2e/editor-error.test";

test("an error in an editor route shows the editor's error view, and its retry recovers", async ({
  page,
}) => {
  // The server runs on this machine, so both read the same clock.
  const until = Date.now() + 4_000;
  await page.goto(`${PATH}?until=${until}`);
  const view = page.locator('main[data-template="editor-error"]');
  await expect(view.getByRole("heading", { level: 1 })).toHaveText(en.editor.errorTitle);
  await expect(view).toContainText(en.editor.errorText);
  // No shop chrome: no header, menu or footer landmarks, and none of the shop's error view.
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: en.error.title })).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  await page.waitForTimeout(Math.max(0, until - Date.now()) + 250);
  await view.getByRole("button", { name: en.editor.retry }).click();
  await expect(page.getByTestId("editor-recovered")).toBeVisible();
  await expect(view).toBeHidden();
});
