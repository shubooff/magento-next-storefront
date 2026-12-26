import { expect, test } from "@playwright/test";

import { testEnv } from "../support/env";

// The admin host serves only plain admin addresses (#770, D-247 is unrelated; the admin-host
// hardening): GraphQL, REST and SOAP reach Magento only through the API host's secret check. These
// run against the runner's (or local) stack admin listener, which is published without the secret
// check (magento/docker/web/default.conf.template). They never use the admin front name, so nothing
// secret appears in the public job log.

const admin = `http://${testEnv("ADMIN_HOST", "admin.shop.test")}:${testEnv("ADMIN_PORT", "8181")}`;

async function status(pathAndQuery: string): Promise<number> {
  // One redirect is Magento's own (a trailing slash, the base URL); never follow, so nginx's verdict
  // is what we read.
  const response = await fetch(admin + pathAndQuery, { redirect: "manual" });
  await response.body?.cancel();
  return response.status;
}

// Addresses that must be refused before they reach PHP: the API front names first or behind one
// segment, with dot segments, misplaced or glued index.php, a store code, and a fragment. nginx
// answers these 403 (or 400 for a malformed request); none reaches Magento.
const REFUSED = [
  "/graphql",
  "/graphql/",
  "/rest",
  "/rest/V1/store/storeViews",
  "/soap?wsdl_list=1",
  "/index.php/graphql",
  "/index.php/rest/V1/x",
  "/graphql/../admin",
  "/graphql/%2e%2e/admin",
  "//graphql//../x",
  "/default/graphql",
  "/default/rest/V1/x",
  "/store7/soap",
  "/index.php/default/graphql",
  "/seg/index.php/graphql",
  "/a/b/index.php/rest",
  "/index.phpgraphql",
  "/index.phprest",
  "/seg/index.phpgraphql",
  "/index.php%2egraphql",
  "/graphql#x",
  "//#/index.php/graphql",
];

// Plain admin-shaped addresses that must still reach Magento (it answers them itself — a redirect or
// a 404 — never nginx's 403). No admin front name is used, so these never sign in; they only show
// that nginx passed the request on.
const PASSED = [
  "/catalog/product/index",
  "/catalog/product/index/key/rest/",
  "/sales/order/view/order_id/5",
  "/dashboard/?back=/graphql",
  "/restful/thing",
  "/graphqler",
  "/soapstone",
];

test("the admin host refuses the storefront APIs, however the address is dressed up", async () => {
  for (const path of REFUSED) {
    const code = await status(path);
    expect([400, 403], `admin ${path}`).toContain(code);
  }
});

test("the admin host still passes plain admin addresses to Magento", async () => {
  for (const path of PASSED) {
    const code = await status(path);
    expect(code, `admin ${path}`).not.toBe(403);
  }
});

test("media and static stay public on the admin host", async () => {
  for (const path of ["/media/", "/static/"]) {
    const code = await status(path);
    expect(code, `admin ${path}`).not.toBe(403);
  }
});
