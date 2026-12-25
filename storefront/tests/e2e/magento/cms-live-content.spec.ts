import { expect, test } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";

import { en } from "@/messages/en";

import {
  canvasBoxes,
  expectSameBoxes,
  liveBoxes,
  VIEWPORTS,
  viewport,
} from "../support/canvas-boxes";
import {
  CATEGORY_BLOCK as BLOCK,
  CATEGORY_BLOCK_HEADING as HEADING,
  categoryBlockId,
  cmsBlockId,
  openCategoryBlock,
  setCategoryBlockHeading,
} from "../support/category-block";
import { requiredTestEnv } from "../support/env";
import { controlRequest, fixtures, graphqlGet } from "../support/magento";

// Spec 04 checks 4, 5 and 9 against local Magento (P3-9): the category `e2e` shows the fixtures'
// block `e2e-category-block`, a carousel of E2E-PAGE-01 and E2E-PAGE-02 (Shubo_E2eFixtures'
// CmsContentFixtures). Each test puts what it changed back: the products through the control
// routes' reset, the block by publishing its first heading again.
//
// Magento's cache bridge delivers tags to the storefront it is configured for (the local preview on
// port 3000), not to this test server; so each test sends the tags Magento emits for its change to
// this server's manual revalidation endpoint, as the bridge would.

const CATEGORY = "/e2e";

test.describe.configure({ mode: "serial" });

async function deliverTags(request: APIRequestContext, tags: string[]) {
  const response = await request.post("/api/revalidate/manual", {
    headers: { authorization: `Bearer ${requiredTestEnv("OPS_TOKEN")}` },
    data: { tags },
  });
  expect(response.status()).toBe(200);
}

function carousel(page: Page) {
  return page.locator('[data-slot="category-block"] [data-block="product-carousel"]');
}

/** The category page shows what `check` expects once a reload has the refreshed entries. */
async function expectCategory(page: Page, check: () => Promise<void>) {
  await expect(async () => {
    await page.goto(CATEGORY);
    await check();
  }).toPass({ timeout: 20_000 });
}

test.afterEach(async () => {
  await fixtures.reset();
});

test("check 4: a product's new price shows in the category's block without touching the block", async ({
  page,
  request,
}) => {
  const product = await fixtures.product("E2E-PAGE-01");
  await expectCategory(page, async () => {
    await expect(
      carousel(page).getByRole("listitem").filter({ hasText: "E2E Paging 01" }),
    ).toContainText("$11.00", { timeout: 1_000 });
  });
  await fixtures.setPrice("E2E-PAGE-01", 17.25);
  await deliverTags(request, [`cat_p_${product.id}`, "sku:e2e-page-02"]);
  await expectCategory(page, async () => {
    await expect(
      carousel(page).getByRole("listitem").filter({ hasText: "E2E Paging 01" }),
    ).toContainText("$17.25", { timeout: 1_000 });
  });
});

// Before check 5, which disables one of the block's products for a while.
test("check 9: publishing the category's block refreshes the category page", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const id = await categoryBlockId();
  const shop = await page.context().newPage();
  await shop.goto(CATEGORY);
  await expect(carousel(shop).getByRole("heading", { name: HEADING, exact: true })).toBeVisible();

  const editor = await openCategoryBlock(page, id);
  try {
    await setCategoryBlockHeading(page, `${HEADING}, republished`);
    await editor.publish.click();
    await expect(editor.notice).toContainText(en.editor.publishedAs);
    await deliverTags(request, [`cms_b_${id}`, `cms_b_${BLOCK}`]);
    await expectCategory(shop, async () => {
      await expect(carousel(shop).getByRole("heading", { level: 2 })).toHaveText(
        `${HEADING}, republished`,
        { timeout: 1_000 },
      );
    });
  } finally {
    // Publish the fixture's heading again, so the block is as Shubo_E2eFixtures defines it.
    await setCategoryBlockHeading(page, HEADING);
    await editor.publish.click();
    await expect(editor.notice).toContainText(en.editor.publishedAs);
    await deliverTags(request, [`cms_b_${id}`, `cms_b_${BLOCK}`]);
  }
});

// #354: Magento says which category or product selects a block, and the canvas draws it there, in the
// same box as the live page's at each Puck viewport.
for (const { identifier, frame, path, name } of [
  { identifier: BLOCK, frame: "category", path: CATEGORY, name: "E2E fixtures" },
  {
    identifier: "e2e-product-block",
    frame: "product",
    path: "/e2e-virtual",
    name: "E2E Virtual",
  },
] as const) {
  test(`the ${frame}'s block sits on the canvas where the live ${frame} page has it`, async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    const { canvas } = await openCategoryBlock(page, await cmsBlockId(identifier));
    await expect(
      canvas.locator(`[data-frame="${frame}"] [data-set-in-magento]`).first(),
    ).toContainText(name);
    for (const [label, width] of VIEWPORTS) {
      await viewport(page, canvas, label, width);
      const live = await liveBoxes(browser, baseURL ?? "", path, width);
      expectSameBoxes(await canvasBoxes(canvas, frame), live.boxes, label, 1);
    }
  });
}

/** Whether Magento's catalogue answer (its search index) lists the SKU, as the block's read asks. */
async function listed(sku: string): Promise<boolean> {
  const { products } = await graphqlGet<{ products: { items: { sku: string }[] } }>(
    "query ($sku: String!) { products(filter: { sku: { in: [$sku] } }) { items { sku } } }",
    { sku },
  );
  return products.items.some((item) => item.sku === sku);
}

test("check 5: a disabled product leaves the block, and the next publish warns", async ({
  page,
  request,
}) => {
  // Magento drops a disabled product from its answer when the scheduled indexer runs (cron, about a
  // minute), so the test waits for Magento before sending the tags, and again after the reset (which
  // also cleans Magento's page cache: answers cached without the product carry no tag of it). The
  // block's entry carries the product's `cat_p_<id>` and, for a SKU it asked for, `sku:<sku>`.
  test.setTimeout(420_000);
  const product = await fixtures.product("E2E-PAGE-02");
  try {
    await disabledCheck(page, request, product.id);
  } finally {
    await fixtures.reset();
    await expect
      .poll(() => listed("E2E-PAGE-02"), { timeout: 180_000, intervals: [5_000] })
      .toBe(true);
    await deliverTags(request, [`cat_p_${product.id}`, "sku:e2e-page-02"]);
    // The page shows it again before the next test (the static-shell test reads this category).
    await expectCategory(page, async () => {
      await expect(carousel(page).getByRole("link", { name: "E2E Paging 02" }).first()).toBeVisible(
        {
          timeout: 1_000,
        },
      );
    });
  }
});

async function disabledCheck(page: Page, request: APIRequestContext, id: number) {
  const response = await controlRequest("PUT", "products/E2E-PAGE-02/status", { enabled: false });
  expect(response.ok).toBe(true);
  await expect
    .poll(() => listed("E2E-PAGE-02"), { timeout: 180_000, intervals: [5_000] })
    .toBe(false);
  await deliverTags(request, [`cat_p_${id}`, "sku:e2e-page-02"]);
  await expectCategory(page, async () => {
    await expect(carousel(page).getByRole("link", { name: "E2E Paging 01" }).first()).toBeVisible({
      timeout: 1_000,
    });
    await expect(carousel(page).getByText("E2E Paging 02")).toHaveCount(0, { timeout: 1_000 });
  });

  // The next publish names it and waits for the editor's answer; cancelled, the draft is discarded.
  const editor = await openCategoryBlock(page, await categoryBlockId());
  await setCategoryBlockHeading(page, `${HEADING}, edited`);
  await editor.publish.click();
  const dialog = page.locator('[data-slot="publish-check-dialog"]');
  await expect(dialog).toHaveAttribute("data-kind", "warnings");
  await expect(dialog.locator('[data-problem="missingProduct"]')).toContainText("E2E-PAGE-02");
  await dialog.getByRole("button", { name: en.editor.cancel }).click();
  await editor.discard.click();
  await expect(editor.notice).toHaveText(en.editor.discarded);
}
