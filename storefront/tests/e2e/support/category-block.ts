import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { editorControls } from "./editor";
import { controlRequest, graphqlGet } from "./magento";

// The category `e2e`'s CMS block (Shubo_E2eFixtures' CmsContentFixtures: a carousel of E2E-PAGE-01 and
// E2E-PAGE-02) in the visual editor, against local Magento. A test that publishes another heading
// publishes CATEGORY_BLOCK_HEADING again.

export const CATEGORY_BLOCK = "e2e-category-block";
export const CATEGORY_BLOCK_HEADING = "E2E category block";

/** The ID of the category `e2e`'s block. */
export const categoryBlockId = () => cmsBlockId(CATEGORY_BLOCK);

/** The ID of the fixtures' block with this identifier. */
export async function cmsBlockId(identifier: string): Promise<number> {
  const { cmsBlocks } = await graphqlGet<{ cmsBlocks: { items: { block_id: number }[] } }>(
    "query ($id: String!) { cmsBlocks(identifiers: [$id]) { items { block_id } } }",
    { id: identifier },
  );
  const id = cmsBlocks.items[0]?.block_id;
  if (!id) throw new Error(`No block ${identifier}; run shubo:e2e-fixtures:install`);
  return id;
}

/** Opens the block in the visual editor, through a one-time entry code. */
export async function openCategoryBlock(page: Page, id: number) {
  const response = await controlRequest("POST", "editor-entry-code", { type: "cms-block", id });
  expect(response.ok).toBe(true);
  await page.goto(`/editor/enter?code=${(await response.json()) as string}`);
  await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
    "data-state",
    "ready",
    { timeout: 15_000 },
  );
  return editorControls(page);
}

/** Sets its carousel's heading in the open editor; the caller publishes. */
export async function setCategoryBlockHeading(page: Page, heading: string) {
  const editor = editorControls(page);
  await editor.canvas.locator('[data-block="product-carousel"] h2').first().click();
  await page
    .getByRole("textbox", { name: en.blocks.fields.heading, exact: true })
    .filter({ visible: true })
    .fill(heading);
  await expect(editor.canvas.locator('[data-block="product-carousel"] h2').first()).toHaveText(
    heading,
  );
}
