import { randomBytes } from "node:crypto";

import { expect, test } from "@playwright/test";

import { requiredTestEnv, testEnv } from "../support/env";
import { links, waitForMail } from "../support/mailpit";

// Mailpit access (spec 10 section 2) and spec 08 check 6: Magento's mail reaches Mailpit, its links
// point at the storefront and its images at the API host. A new customer gets the welcome e-mail.
// Each run creates one customer with an @example.com address (fixture customers come in Phase 4).

const CREATE = `mutation E2eCreateCustomer($input: CustomerCreateInput!) {
  createCustomerV2(input: $input) { customer { email } }
}`;

test("a welcome e-mail reaches Mailpit with storefront links", async () => {
  const email = `e2e-mail-${Date.now()}-${randomBytes(3).toString("hex")}@example.com`;
  const response = await fetch(requiredTestEnv("MAGENTO_GRAPHQL_URL"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Store: "default",
      "X-Origin-Secret": requiredTestEnv("ORIGIN_SECRET"),
    },
    body: JSON.stringify({
      query: CREATE,
      variables: {
        input: {
          email,
          firstname: "E2E",
          lastname: "Mail",
          password: `E2e-${randomBytes(12).toString("hex")}`,
        },
      },
    }),
  });
  const body = (await response.json()) as { errors?: unknown };
  expect(body.errors).toBeUndefined();

  const mail = await waitForMail(`to:${email}`);
  const storefront = new URL(testEnv("STOREFRONT_ORIGIN", "http://shop.test:3000")).host;
  const api = new URL(requiredTestEnv("MAGENTO_ORIGIN")).host;
  const pageLinks = links(mail).filter((href) => href.startsWith("http"));
  expect(pageLinks.length).toBeGreaterThan(0);
  for (const href of pageLinks) expect(new URL(href).host, href).toBe(storefront);
  for (const [, src] of mail.HTML.matchAll(/<img[^>]+src="(https?:[^"]+)"/g)) {
    expect(new URL(src!).host, src).toBe(api);
  }
});
