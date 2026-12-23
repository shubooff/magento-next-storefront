import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { getRequests } from "@/tests/e2e/support/get-documents";

it("the contract suite asks for every operation the storefront sends by GET, under its name", () => {
  const app = fileURLToPath(new URL("../..", import.meta.url));
  const output = execFileSync(
    process.execPath,
    ["scripts/check-graphql.mjs", ".", "--partial", "--json"],
    { cwd: app, encoding: "utf8" },
  );
  const { sentByGet } = JSON.parse(output) as { sentByGet: string[] };
  const requests = getRequests("Mzg=");
  expect(Object.keys(requests).sort()).toEqual([...new Set(sentByGet)].sort());
  for (const [name, { document }] of Object.entries(requests)) {
    expect(document).toMatch(new RegExp(`query ${name}\\b`));
  }
});
