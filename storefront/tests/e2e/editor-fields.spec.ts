import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { MAX_UPLOAD_BYTES } from "@/blocks/fields/schema";
import { en } from "@/messages/en";

import { deleteUploadedImage, editorEntryCode, pngImage } from "./support/editor";
import { testEnv } from "./support/env";
import { injectErrors } from "./support/fixture-origin";
import { HERO_LOOP } from "./support/media";

// The editor's custom fields (spec 04, section 4.5; task P3-7), in both projects, on one data-driven
// test block (tests/e2e/editor-pages/): Puck with the fields, and the tree Puck holds shown as JSON.
// Against local Magento the pickers search the fixtures' products and categories and the upload
// writes to Magento's media folder (the test deletes its file afterwards); against the fixture
// origin the searches are recordings and the upload is played.

const FIXTURES_PAGE = "/default/e2e/fields.test";
/**
 * A name of this run's own: stored names carry the upload's name, so runs in parallel worktrees
 * against one Magento never share a file that one run's clean-up would delete.
 */
const uniqueName = (base: string) => `${base}-${randomBytes(4).toString("hex")}.png`;
const IS_FIXTURES = process.env.E2E_ORIGIN === "fixtures";

type Tree = { content: { type: string; props: Record<string, unknown> }[] };

async function openFields(page: Page): Promise<void> {
  const { code } = await editorEntryCode();
  await page.goto(`/editor/enter?code=${code}`);
  await expect(page.locator('[data-slot="editor-workspace"]')).toBeVisible();
  await page.goto(FIXTURES_PAGE);
  await expect(field(page, "product-picker")).toBeVisible();
}

async function stored(page: Page): Promise<Record<string, unknown>> {
  const tree = JSON.parse((await page.getByTestId("puck-data").textContent()) ?? "{}") as Tree;
  return tree.content[0]!.props;
}

/** The field in Puck's visible fields panel (Puck renders the panel once per layout). */
function field(page: Page, name: string): Locator {
  return page.locator(`[data-field="${name}"]`).filter({ visible: true });
}

test("a picked product is stored as a reference only, in the order chosen", async ({ page }) => {
  await openFields(page);
  await field(page, "product-picker")
    .getByRole("button", { name: en.editor.fields.addProducts })
    .click();
  const dialog = page.locator('[data-slot="picker-dialog"]');
  // Magento's search answers nothing under 3 characters (D-066), so the dialog does not search.
  await dialog.getByRole("searchbox").fill("E2");
  await expect(dialog.getByText("Type at least 3 characters.")).toBeVisible();
  await expect(dialog.locator("[data-result]")).toHaveCount(0);
  await dialog.getByRole("searchbox").fill("E2E Simple");
  await dialog.locator('[data-result="E2E-CONFIG"]').click();
  await dialog.locator('[data-result="E2E-SIMPLE"]').click();
  await dialog.getByRole("button", { name: "Add 2 selected" }).click();
  await expect(dialog).toBeHidden();

  await expect.poll(async () => (await stored(page)).products).toHaveLength(2);
  const products = (await stored(page)).products as Record<string, unknown>[];
  expect(products.map((p) => p.sku)).toEqual(["E2E-CONFIG", "E2E-SIMPLE"]);
  for (const product of products) {
    // The reference and nothing else: no price, stock, image or URL is copied into content.
    expect(Object.keys(product).sort()).toEqual(["id", "name", "sku"]);
    expect(product.id).toEqual(expect.any(Number));
  }
  expect(products[1]!.name).toBe("E2E Simple");

  // Reordered with the row's button; the block's view on the canvas reads the stored names.
  await field(page, "product-picker")
    .getByRole("button", { name: `${en.editor.fields.moveDown}: E2E Configurable` })
    .click();
  await expect
    .poll(async () => ((await stored(page)).products as { sku: string }[]).map((p) => p.sku))
    .toEqual(["E2E-SIMPLE", "E2E-CONFIG"]);
  const canvas = page.frameLocator("iframe");
  await expect(canvas.locator('[data-block="fields-test"] [data-slot="products"] li')).toHaveText([
    "E2E Simple",
    "E2E Configurable",
  ]);
  // Both products are shown in the store, so neither is marked missing.
  await expect(field(page, "product-picker").locator("[data-missing]")).toHaveCount(0);

  // Already picked products cannot be picked again.
  await field(page, "product-picker")
    .getByRole("button", { name: en.editor.fields.addProducts })
    .click();
  await dialog.getByRole("searchbox").fill("E2E Simple");
  await expect(dialog.locator('[data-result="E2E-SIMPLE"]')).toBeDisabled();
});

test("a picked category and a CMS page link are stored as references", async ({ page }) => {
  await openFields(page);
  await field(page, "category-picker")
    .getByRole("button", { name: en.editor.fields.addCategories })
    .click();
  const dialog = page.locator('[data-slot="picker-dialog"]');
  await dialog.getByRole("searchbox").fill("E2E");
  await dialog.locator("[data-result]", { hasText: "E2E product types" }).click();
  await dialog.getByRole("button", { name: "Add 1 selected" }).click();
  await expect
    .poll(async () => (await stored(page)).categories)
    .toEqual([
      {
        uid: expect.any(String),
        id: expect.any(Number),
        name: "E2E product types",
        url_path: "e2e/types",
      },
    ]);

  const link = field(page, "link");
  await link.getByLabel(en.editor.fields.linkKind).selectOption("url");
  await link.getByLabel(en.editor.fields.url).fill("/sale");
  await expect.poll(async () => (await stored(page)).link).toEqual({ kind: "url", url: "/sale" });
  // An address made invalid, or emptied, leaves no link behind.
  for (const url of ["javascript:alert(1)", "/\\evil.test"]) {
    await link.getByLabel(en.editor.fields.url).fill(url);
    await expect(link.getByRole("alert")).toHaveText(en.editor.fields.urlInvalid);
    await expect.poll(async () => (await stored(page)).link).toBeNull();
  }
  await link.getByLabel(en.editor.fields.url).fill("/sale");
  await expect.poll(async () => (await stored(page)).link).toEqual({ kind: "url", url: "/sale" });
  await link.getByLabel(en.editor.fields.url).fill("");
  await expect.poll(async () => (await stored(page)).link).toBeNull();

  await link.getByLabel(en.editor.fields.linkKind).selectOption("cms");
  if (IS_FIXTURES) {
    // Magento's refusal of an unknown URL key, which the fixture origin never records.
    await injectErrors("CmsPage", { identifier: "no-such-page-e2e" }, [
      {
        message: 'The CMS page with the "no-such-page-e2e" ID doesn\'t exist.',
        extensions: { category: "graphql-no-such-entity" },
      },
    ]);
  }
  await link.getByLabel(en.editor.fields.cmsIdentifier).fill("no-such-page-e2e");
  await link.getByRole("button", { name: en.editor.fields.cmsCheck }).click();
  await expect(link.getByRole("alert")).toHaveText(en.editor.fields.cmsNotFound);
  await link.getByLabel(en.editor.fields.cmsIdentifier).fill("e2e-cms");
  await link.getByRole("button", { name: en.editor.fields.cmsCheck }).click();
  await expect
    .poll(async () => (await stored(page)).link)
    .toEqual({
      kind: "cms",
      id: expect.any(Number),
      identifier: "e2e-cms",
      title: expect.any(String),
    });
});

test("an image of 3.5 MB or more is refused before anything is sent", async ({ page }) => {
  await openFields(page);
  const uploads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/editor/api/upload")) uploads.push(request.method());
  });
  const input = field(page, "image").locator('input[type="file"]');

  await input.setInputFiles({
    name: "e2e-big.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(MAX_UPLOAD_BYTES),
  });
  await expect(field(page, "image").locator('[data-slot="image-problem"]')).toHaveText(
    "This image is 3.5 MB. Images must be smaller than 3.5 MB.",
  );
  await input.setInputFiles({
    name: "e2e.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(field(page, "image").locator('[data-slot="image-problem"]')).toHaveText(
    en.editor.fields.imageWrongType,
  );
  expect(uploads).toEqual([]);
  expect((await stored(page)).image).toBeNull();
});

test("a valid upload reaches Magento's media folder and is stored with its size", async ({
  page,
}) => {
  await openFields(page);
  const png = pngImage(4, 3);
  await field(page, "image")
    .locator('input[type="file"]')
    .setInputFiles({ name: uniqueName("e2e-upload"), mimeType: "image/png", buffer: png });

  await expect.poll(async () => (await stored(page)).image).not.toBeNull();
  const image = (await stored(page)).image as Record<string, unknown>;
  expect(image).toEqual({
    path: expect.stringMatching(
      /^wysiwyg\/storefront\/[0-9a-f]{2}\/e2e-upload-[0-9a-f]{8}-[0-9a-f]{16}\.png$/,
    ),
    width: 4,
    height: 3,
    alt: "",
  });
  const path = image.path as string;
  try {
    await field(page, "image").getByLabel(en.editor.fields.imageAlt).fill("A grey square");
    await expect
      .poll(async () => ((await stored(page)).image as { alt: string }).alt)
      .toBe("A grey square");

    if (!IS_FIXTURES) {
      // Magento's media folder serves the file as uploaded.
      const media = await page.request.get(`${testEnv("MAGENTO_MEDIA_ORIGIN")}/media/${path}`);
      expect(media.status()).toBe(200);
      expect(Buffer.from(await media.body()).equals(png)).toBe(true);
    }
  } finally {
    if (!IS_FIXTURES) await deleteUploadedImage(path);
  }
});

test("the Hero's video field refuses another type or 3.5 MB before sending, and stores an upload as its path (#227)", async ({
  page,
}) => {
  await openFields(page);
  const uploads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/editor/api/upload")) uploads.push(request.method());
  });
  const input = field(page, "video").locator('input[type="file"]');
  await input.setInputFiles({
    name: "e2e.mov",
    mimeType: "video/quicktime",
    buffer: Buffer.from("not a video"),
  });
  await expect(field(page, "video").locator('[data-slot="video-problem"]')).toHaveText(
    en.editor.fields.videoWrongType,
  );
  await input.setInputFiles({
    name: "e2e-big.webm",
    mimeType: "video/webm",
    buffer: Buffer.alloc(MAX_UPLOAD_BYTES),
  });
  await expect(field(page, "video").locator('[data-slot="video-problem"]')).toHaveText(
    "This video is 3.5 MB. Videos must be smaller than 3.5 MB.",
  );
  expect(uploads).toEqual([]);

  const webm = readFileSync(HERO_LOOP);
  await input.setInputFiles({
    name: uniqueName("e2e-loop").replace(/\.png$/, ".webm"),
    mimeType: "video/webm",
    buffer: webm,
  });
  await expect.poll(async () => (await stored(page)).video).not.toBeNull();
  const video = (await stored(page)).video as { path: string };
  expect(video).toEqual({
    path: expect.stringMatching(
      /^wysiwyg\/storefront\/[0-9a-f]{2}\/e2e-loop-[0-9a-f]{8}-[0-9a-f]{16}\.webm$/,
    ),
  });
  try {
    if (!IS_FIXTURES) {
      const media = await page.request.get(
        `${testEnv("MAGENTO_MEDIA_ORIGIN")}/media/${video.path}`,
      );
      expect(media.status()).toBe(200);
      expect(Buffer.from(await media.body()).equals(webm)).toBe(true);
    }
  } finally {
    if (!IS_FIXTURES) await deleteUploadedImage(video.path);
  }
});

test("Magento's reason for refusing an image reaches the editor", async ({ page }) => {
  await openFields(page);
  // Within the storefront's size limit, but wider than Magento accepts.
  await field(page, "image")
    .locator('input[type="file"]')
    .setInputFiles({ name: "e2e-wide.png", mimeType: "image/png", buffer: pngImage(8001, 1) });
  await expect(field(page, "image").locator('[data-slot="image-problem"]')).toContainText(
    "8001 × 1 pixels",
  );
  expect((await stored(page)).image).toBeNull();
});

test("the editor's API refuses non-GET requests without a matching Origin, and requests without a session", async ({
  page,
  baseURL,
}) => {
  const png = { name: uniqueName("e2e-api"), mimeType: "image/png", buffer: pngImage(2, 2) };
  // No session: the proxy lets the API through, and it answers 401 in JSON.
  const search = await page.request.get("/editor/api/products?q=E2E+Simple");
  expect(search.status()).toBe(401);
  expect(await search.json()).toEqual({ error: "expired" });

  await openFields(page);
  for (const origin of [undefined, "http://evil.test", "null"]) {
    const response = await page.request.post("/editor/api/upload", {
      multipart: { file: png },
      headers: origin === undefined ? {} : { origin },
    });
    expect(response.status(), String(origin)).toBe(403);
    expect(await response.json()).toEqual({ error: "crossOrigin" });
  }
  // The same request from the storefront's own origin is accepted.
  const own = await page.request.post("/editor/api/upload", {
    multipart: { file: png },
    headers: { origin: new URL(baseURL!).origin },
  });
  expect(own.status()).toBe(200);
  const { path } = (await own.json()) as { path: string };
  if (!IS_FIXTURES) await deleteUploadedImage(path);
});

test("the lookups for blocks' editor renders answer the shop's tiles and what Magento does not show", async ({
  page,
}) => {
  await openFields(page);
  const products = await page.request.get(
    "/editor/api/products/by-sku?sku=E2E-SIMPLE&sku=E2E-PART-A&sku=E2E-CONFIG",
  );
  expect(products.status()).toBe(200);
  const { items, missing } = (await products.json()) as {
    items: { sku: string; urlKey: string; price: { minimum: number } | null }[];
    missing: string[];
  };
  // Parts of a bundle are not shown on their own, so Magento's catalogue query leaves them out.
  expect(items.map((item) => item.sku)).toEqual(["E2E-SIMPLE", "E2E-CONFIG"]);
  expect(missing).toEqual(["E2E-PART-A"]);
  expect(items[0]).toMatchObject({ name: "E2E Simple", urlKey: expect.any(String) });
  expect(items[0]!.price?.minimum).toEqual(expect.any(Number));

  const search = (await (await page.request.get("/editor/api/categories?q=E2E")).json()) as {
    items: { uid: string; name: string }[];
  };
  const types = search.items.find((item) => item.name === "E2E product types")!;
  const categories = await page.request.get(
    `/editor/api/categories/by-uid?${new URLSearchParams([
      ["uid", types.uid],
      ["uid", "OTk5OTk5"],
    ]).toString()}`,
  );
  expect(await categories.json()).toEqual({
    items: [
      {
        uid: types.uid,
        id: expect.any(Number),
        name: "E2E product types",
        path: "e2e/types",
        image: null,
      },
    ],
    missing: ["OTk5OTk5"],
  });
});
