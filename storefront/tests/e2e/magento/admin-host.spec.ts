import net from "node:net";

import { expect, test } from "@playwright/test";

import { testEnv } from "../support/env";

// The admin host serves only plain admin addresses (#770): GraphQL, REST and SOAP reach Magento only
// through the API host's secret check. These run against the runner's (or local) stack admin
// listener, published without that check (magento/docker/web/default.conf.template). The request
// target is sent on a raw socket, byte for byte, because fetch()/URL would normalise away the dot
// segments and fragment the guards exist to catch. No admin front name is used, so nothing secret
// reaches the public job log.

const host = testEnv("ADMIN_HOST", "admin.shop.test");
const port = Number(testEnv("ADMIN_PORT", "8181"));

/** The HTTP status for a request target sent exactly as written (no client-side normalisation). */
function status(target: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, host);
    let data = "";
    socket.setTimeout(30_000, () => socket.destroy(new Error(`timeout for ${target}`)));
    socket.on("connect", () =>
      socket.write(`GET ${target} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`),
    );
    socket.on("data", (chunk) => {
      data += chunk;
      const match = /^HTTP\/1\.[01] (\d{3})/.exec(data);
      if (match) {
        resolve(Number(match[1]));
        socket.destroy();
      }
    });
    socket.on("end", () => {
      const match = /^HTTP\/1\.[01] (\d{3})/.exec(data);
      if (match) resolve(Number(match[1]));
      else reject(new Error(`no status line for ${target}`));
    });
    socket.on("error", reject);
  });
}

// Dressed-up API addresses that must be refused before they reach PHP: nginx answers 403, or 400 for
// a malformed request; none reaches Magento.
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

// Plain admin-shaped addresses that must still reach Magento (it answers them — a redirect or a 404 —
// never nginx's 403). No admin front name, so these never sign in; they only show nginx passed them.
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
  for (const target of REFUSED) {
    const code = await status(target);
    expect([400, 403], `admin ${target}`).toContain(code);
  }
});

test("the admin host still passes plain admin addresses to Magento", async () => {
  for (const target of PASSED) {
    const code = await status(target);
    expect(code, `admin ${target}`).not.toBe(403);
  }
});

test("public files are not caught by the API guard on the admin host", async () => {
  // Real file paths, not the directories (a directory is nginx's own 403, unrelated to the guard):
  // the media and static handlers answer them (200, or 404 when the file is absent), never 403.
  for (const target of [
    "/media/catalog/product/placeholder/image.jpg",
    "/static/version1/frontend/Magento/blank/en_US/mage/calendar.css",
  ]) {
    const code = await status(target);
    expect(code, `admin ${target}`).not.toBe(403);
  }
});
