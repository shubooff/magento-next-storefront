#!/usr/bin/env node
// pnpm schema:diff [--schema <file>]
//
// Compares the committed schema.graphql with the schema a running Magento answers and reports only
// the changes that affect the documents the storefront sends (spec 10, section 3): run it after a
// Magento upgrade and before a release. check:local runs it against its own Magento (#768). It writes
// nothing. `pnpm schema:pull` updates the file.
//
// Magento is MAGENTO_GRAPHQL_URL (default: local Magento) with ORIGIN_SECRET, both from the
// environment or else from .env.local; the secret is sent, never printed. Without one no header is
// sent (a cloud session's proxy adds staging's). --schema <file> compares with an SDL file instead.
//
// Introspection does not show Magento's `@cache` marks: a document that stopped being cacheable is
// found by tests/e2e/magento/contract.spec.ts.
//
// Exit: 0 no change affects a document, 1 some do, 2 there was nothing to compare with.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSchema, Kind, parse } from "graphql";
import { parseSync } from "oxc-parser";

import { introspectSchema, magentoFromEnv } from "./introspect-schema.mjs";
import { changesAffecting } from "./schema-changes.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATED = "lib/graphql/graphql.ts";

/** The operations codegen wrote, each complete with its fragments (`check:graphql` keeps them current). */
function operations() {
  const { program } = parseSync(GENERATED, readFileSync(path.join(APP, GENERATED), "utf8"));
  const documents = [];
  for (const statement of program.body) {
    for (const { init } of statement.declaration?.declarations ?? []) {
      if (init?.type !== "TSAsExpression") continue;
      let node = init;
      while (node.type === "TSAsExpression") node = node.expression;
      if (node.type !== "NewExpression" || node.callee.name !== "TypedDocumentString") continue;
      const ast = parse(node.arguments[0].quasis[0].value.cooked);
      const operation = ast.definitions.find((d) => d.kind === Kind.OPERATION_DEFINITION);
      if (operation) documents.push({ name: operation.name.value, ast });
    }
  }
  return documents;
}

async function other() {
  const at = process.argv.indexOf("--schema");
  if (at !== -1) {
    const file = process.argv[at + 1];
    if (!file) throw new Error("--schema needs a file");
    return { from: file, schema: buildSchema(readFileSync(file, "utf8")) };
  }
  const magento = magentoFromEnv();
  return { from: magento.url, schema: await introspectSchema(magento) };
}

try {
  const documents = operations();
  if (documents.length === 0) throw new Error(`no operation found in ${GENERATED}`);
  const committed = buildSchema(readFileSync(path.join(APP, "schema.graphql"), "utf8"));
  const { from, schema } = await other();
  const changes = changesAffecting(committed, schema, documents);
  for (const { change, operations: affected } of changes) {
    console.error(`${change}  [${affected.join(", ")}]`);
  }
  const summary = `${documents.length} operations, schema.graphql against ${from}`;
  if (changes.length === 0) console.log(`schema:diff: no change affects a document (${summary})`);
  else console.error(`schema:diff: ${changes.length} change(s) affect a document (${summary})`);
  process.exitCode = changes.length > 0 ? 1 : 0;
} catch (error) {
  console.error(`schema:diff: ${error.message}`);
  process.exitCode = 2;
}
