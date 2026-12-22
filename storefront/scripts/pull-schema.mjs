#!/usr/bin/env node
// pnpm schema:pull [--magento-dir <path>]
//
// Writes schema.graphql (spec 01, section 2) from our own Magento: local or staging, never
// production, where introspection is off. Two sources:
//
// 1. Introspection of MAGENTO_GRAPHQL_URL (default: local Magento) with the X-Origin-Secret header
//    from ORIGIN_SECRET. Both are read from the environment, or else from .env.local. The secret is
//    sent, never printed.
// 2. Magento's module schema files (`vendor/*/*/etc/schema.graphqls` and
//    `app/code/*/*/etc/schema.graphqls` under --magento-dir, default ../magento). Introspection
//    does not show Magento's `@cache` directive, so the fields it marks `@cache(cacheable: false)`
//    are read from those files and marked the same way in the written schema. `pnpm check:graphql`
//    refuses them in documents sent by GET (spec 01, section 2, document rule 1). The files must be
//    the ones of the Magento that answered the introspection.
//
// Of a third party's module (Stripe's), only the fields the storefront uses are kept, by the list in
// schema-third-party.mjs: which are its own is read from its schema files too, so a pull from a
// Magento that has the module needs its `vendor/`.
//
// The schema is sorted, so a pull from an unchanged Magento changes nothing.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildClientSchema,
  getIntrospectionQuery,
  isInterfaceType,
  Kind,
  lexicographicSortSchema,
  parse,
  print,
  printSchema,
  visit,
} from "graphql";

import { isUncacheable } from "./graphql-cache-mark.mjs";
import { dropThirdParty, THIRD_PARTY } from "./schema-third-party.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(APP, "schema.graphql");
const DEFAULT_URL = "http://api.shop.test:8180/graphql";

function fail(message) {
  console.error(`schema:pull: ${message}`);
  process.exit(1);
}

function magentoDir() {
  const at = process.argv.indexOf("--magento-dir");
  if (at !== -1) {
    const value = process.argv[at + 1];
    if (!value) fail("--magento-dir needs a path");
    return path.resolve(value);
  }
  return path.resolve(APP, "../magento");
}

function schemaFiles(root) {
  const files = [];
  for (const base of [path.join(root, "vendor"), path.join(root, "app/code")]) {
    if (!existsSync(base)) continue;
    for (const vendor of readdirSync(base, { withFileTypes: true })) {
      if (!vendor.isDirectory()) continue;
      for (const mod of readdirSync(path.join(base, vendor.name), { withFileTypes: true })) {
        const file = path.join(base, vendor.name, mod.name, "etc/schema.graphqls");
        if (mod.isDirectory() && existsSync(file)) files.push(file);
      }
    }
  }
  return files.sort();
}

const FIELD_OWNERS = new Set([
  Kind.OBJECT_TYPE_DEFINITION,
  Kind.OBJECT_TYPE_EXTENSION,
  Kind.INTERFACE_TYPE_DEFINITION,
  Kind.INTERFACE_TYPE_EXTENSION,
]);

// Two spellings in Magento's files that graphql-js refuses: `implements A, B` (the spec says
// `A & B`) and an empty body `{}` (the spec leaves the body out).
// Both rewrites touch only type declaration headers, never comments, descriptions or default values.
function modernSdl(sdl) {
  return sdl
    .replace(
      /^(\s*(?:extend\s+)?(?:type|interface)\s+\w+\s+implements\b)([^{@]*)/gm,
      (_, head, list) => head + list.replace(/\s*,\s*/g, " & "),
    )
    .replace(/^(\s*(?:extend\s+)?(?:type|interface|input|enum)\s+\w+\b[^{]*?)\{\s*\}/gm, "$1");
}

function parseSchemaFile(root, file) {
  try {
    return parse(modernSdl(readFileSync(file, "utf8")), { noLocation: true });
  } catch (error) {
    fail(`cannot parse ${path.relative(root, file)}: ${error.message}`);
  }
}

/** The schema without what the third parties' modules add, but for the fields the storefront uses. */
function withoutThirdParties(root, sdl) {
  let document = parse(sdl, { noLocation: true });
  const files = schemaFiles(root);
  for (const [vendor, keep] of Object.entries(THIRD_PARTY)) {
    const isTheirs = (file) => file.startsWith(path.join(root, "vendor", vendor) + path.sep);
    const theirs = files.filter(isTheirs);
    if (theirs.length === 0) {
      fail(`no schema file of vendor/${vendor}: pull from a Magento that has its module`);
    }
    const result = dropThirdParty(document, {
      theirs: theirs.map((file) => parseSchemaFile(root, file)),
      ours: files.filter((file) => !isTheirs(file)).map((file) => parseSchemaFile(root, file)),
      keep,
    });
    if (result.missing.length > 0) {
      fail(`Magento's schema lacks ${result.missing.join(", ")} of vendor/${vendor}`);
    }
    document = result.document;
    console.log(
      `schema:pull: vendor/${vendor}: kept ${keep.length}, left out ${result.dropped.length}`,
    );
  }
  return print(document);
}

/** "Type.field" for every field Magento's module schemas mark `@cache(cacheable: false)`. */
function uncacheableFields(root) {
  const files = schemaFiles(root);
  if (files.length === 0) {
    fail(`no etc/schema.graphqls under ${root}/vendor or ${root}/app/code (see --magento-dir)`);
  }
  const marked = new Set();
  for (const file of files) {
    const document = parseSchemaFile(root, file);
    for (const definition of document.definitions) {
      if (!FIELD_OWNERS.has(definition.kind)) continue;
      for (const field of definition.fields ?? []) {
        if (isUncacheable(field)) marked.add(`${definition.name.value}.${field.name.value}`);
      }
    }
  }
  return { files: files.length, marked };
}

async function introspect() {
  if (existsSync(path.join(APP, ".env.local"))) process.loadEnvFile(path.join(APP, ".env.local"));
  const url = process.env.MAGENTO_GRAPHQL_URL || DEFAULT_URL;
  const secret = process.env.ORIGIN_SECRET;
  if (!secret) fail("ORIGIN_SECRET is not set (environment or .env.local)");
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Store: "default", "X-Origin-Secret": secret },
      body: JSON.stringify({ query: getIntrospectionQuery({ descriptions: true }) }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    fail(`cannot reach ${url}: ${error.cause?.code ?? error.message}`);
  }
  if (!response.ok) fail(`${url} answered HTTP ${response.status}`);
  const body = await response.json();
  if (body.errors?.length) {
    fail(`${url} answered with errors: ${body.errors.map((e) => e.message).join("; ")}`);
  }
  return { url, schema: buildClientSchema(body.data) };
}

const CACHE_DIRECTIVE = parse(
  `"""
  Copied by schema:pull from Magento's module schema files, which introspection does not show.
  One field marked cacheable: false makes a whole GET response uncacheable (spec 01, section 2).
  """
  directive @cache(cacheable: Boolean) on FIELD_DEFINITION`,
  { noLocation: true },
).definitions[0];

function markUncacheable(sdl, marked) {
  const found = new Set();
  let owner = null;
  const document = visit(parse(sdl, { noLocation: true }), {
    enter(node) {
      if (FIELD_OWNERS.has(node.kind)) owner = node.name.value;
      if (node.kind !== Kind.FIELD_DEFINITION || !owner) return undefined;
      const key = `${owner}.${node.name.value}`;
      if (!marked.has(key)) return undefined;
      found.add(key);
      return {
        ...node,
        directives: [
          ...(node.directives ?? []),
          {
            kind: Kind.DIRECTIVE,
            name: { kind: Kind.NAME, value: "cache" },
            arguments: [
              {
                kind: Kind.ARGUMENT,
                name: { kind: Kind.NAME, value: "cacheable" },
                value: { kind: Kind.BOOLEAN, value: false },
              },
            ],
          },
        ],
      };
    },
    leave(node) {
      if (FIELD_OWNERS.has(node.kind)) owner = null;
    },
  });
  return {
    sdl: print({ ...document, definitions: [CACHE_DIRECTIVE, ...document.definitions] }),
    found,
  };
}

// Magento copies an interface's fields, directives included, into the types that implement it, so
// a mark on an interface field holds for that field on every implementation.
function withImplementations(schema, marked) {
  const out = new Set(marked);
  for (const key of marked) {
    const [typeName, fieldName] = key.split(".");
    const type = schema.getType(typeName);
    if (!isInterfaceType(type)) continue;
    const { objects, interfaces } = schema.getImplementations(type);
    for (const implementation of [...objects, ...interfaces]) {
      if (implementation.getFields()[fieldName]) out.add(`${implementation.name}.${fieldName}`);
    }
  }
  return out;
}

const root = magentoDir();
const { files, marked } = uncacheableFields(root);
const { url, schema } = await introspect();
const { sdl, found } = markUncacheable(
  withoutThirdParties(root, printSchema(lexicographicSortSchema(schema))),
  withImplementations(schema, marked),
);
writeFileSync(OUT, `${sdl}\n`);

const types = Object.keys(schema.getTypeMap()).filter((name) => !name.startsWith("__")).length;
console.log(`schema:pull: wrote schema.graphql from ${url} (${types} types)`);
console.log(
  `schema:pull: ${found.size} fields marked @cache(cacheable: false), from ${files} schema files` +
    ` under ${root}: ${[...found].sort().join(", ")}`,
);
const absent = [...marked].filter((key) => !found.has(key)).sort();
if (absent.length > 0) {
  console.log(`schema:pull: marked in the files but not in this schema: ${absent.join(", ")}`);
}
