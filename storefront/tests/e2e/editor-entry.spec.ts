import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

import { editorEntryCode } from "./support/editor";

// The editor's entry (spec 04, section 5, steps 2 and 3; first half of spec 04 check 2). The browser
// uses 127.0.0.1 while `next start` knows itself as localhost: a Location built from request.url
// would send it to the other host, away from its new cookie (P0-6). The browser ends on the editor.

function onOtherHost(baseURL: string | undefined, path: string): URL {
  const url = new URL(path, baseURL);
  url.hostname = "127.0.0.1";
  return url;
}

test("an entry code gives the editor cookie once, with a relative 303", async ({
  request,
  baseURL,
}) => {
  const { code, type, id } = await editorEntryCode();
  const entry = onOtherHost(baseURL, `/editor/enter?code=${code}`);

  const first = await request.get(entry.href, { maxRedirects: 0 });
  expect(first.status()).toBe(303);
  expect(first.headers()["location"]).toBe(`/editor/${type}/${id}`);
  expect(first.headers()["cache-control"]).toBe("no-store");
  const cookie = first
    .headersArray()
    .find((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith("sf_editor="));
  expect(cookie?.value).toMatch(/; Path=\/editor(;|$)/);
  expect(cookie?.value).toMatch(/; HttpOnly(;|$)/);
  expect(cookie?.value).toMatch(/; SameSite=lax(;|$)/i);
  expect(cookie?.value).not.toMatch(/; Domain=/i);

  const replay = await request.get(entry.href, { maxRedirects: 0 });
  expect(replay.status()).toBe(401);
  expect(replay.headers()["location"]).toBeUndefined();
  expect(replay.headers()["set-cookie"]).toBeUndefined();
  expect(await replay.text()).toContain("expired or was already used");
});

test("after the exchange the browser stays on the host it used", async ({
  page,
  context,
  baseURL,
}) => {
  const { code, type, id } = await editorEntryCode();
  const entry = onOtherHost(baseURL, `/editor/enter?code=${code}`);

  await page.goto(entry.href);

  expect(page.url()).toBe(onOtherHost(baseURL, `/editor/${type}/${id}`).href);
  const cookies = await context.cookies(onOtherHost(baseURL, "/editor/").href);
  expect(cookies.find((c) => c.name === "sf_editor")).toMatchObject({
    domain: "127.0.0.1",
    path: "/editor",
    httpOnly: true,
  });
  await expect(page.getByRole("heading", { level: 1, name: en.editor.title })).toBeVisible();
  await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
    "data-state",
    "ready",
  );
  const elsewhere = await context.cookies(new URL("/editor/", baseURL).href);
  expect(elsewhere.find((c) => c.name === "sf_editor")).toBeUndefined();

  const replay = await page.goto(entry.href);
  expect(replay?.status()).toBe(401);
  await expect(page.getByText("expired or was already used")).toBeVisible();
});
