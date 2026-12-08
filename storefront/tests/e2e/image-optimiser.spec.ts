import { expect, test } from "@playwright/test";

// Spec 03 section 7: next/image uses the custom loader, so the storefront serves no image optimiser
// and no request can reach Vercel's (spec 09 check 7 on a deployed preview is #162). Needs no
// Magento data, so it runs in both browser-test projects, CI included.

test("the storefront has no image optimiser", async ({ request }) => {
  const response = await request.get("/_next/image?url=%2Ffavicon.ico&w=640&q=75");
  expect(response.status()).toBe(404);
});
