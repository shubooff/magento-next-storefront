#!/usr/bin/env node
// pnpm check:graphql [root] [--partial] [--json]
//
// Checks the storefront's GraphQL documents against the committed schema.graphql (spec 01,
// section 2; spec 10, section 1). Needs no Magento. Source is parsed with oxc-parser.
//
// - The files are those of `documents` in codegen.mts. Every document is written with graphql()
//   from lib/graphql/gql.ts, as one string without `${}`, and has a named operation (or holds only
//   fragments). Operation names are unique.
// - Every document validates against schema.graphql. A fragment defined in another graphql() call
//   is added to the documents that use it, as codegen does.
// - Document rule 3: at most 10 aliases, and a depth of at most 20 as Magento (webonyx) counts it.
// - magento() is called with a document constant of the same file built with graphql(), and a
//   literal method. Document rule 1: a document sent by GET is a query and selects no field the
//   schema marks @cache(cacheable: false) (schema:pull copies those marks from Magento).
// - On the whole app (no root, or not --partial): lib/graphql/ is what codegen writes now
//   (`graphql-codegen --check`). Run `corepack pnpm codegen` after changing a document.
//
// root       the directory to scan (default: the storefront). The failing fixtures under
//            tests/fixtures/graphql/<fixture>/ are checked by passing their directory here; they
//            are always checked against the storefront's schema.graphql.
// --partial  the root is not a whole app (a fixture): skip the codegen check.
// --json     print the violations, and the operations sent by GET, as JSON (used by
//            scripts/check-graphql-fixtures.mjs and tests/unit/get-documents.test.ts).

import { execFileSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSchema,
  isAbstractType,
  Kind,
  NoUnusedFragmentsRule,
  parse,
  specifiedRules,
  TypeInfo,
  validate,
  visit,
  visitWithTypeInfo,
} from "graphql";
import { parseSync } from "oxc-parser";

import { documents as DOCUMENT_GLOBS } from "../codegen.mts";
import { isUncacheable } from "./graphql-cache-mark.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const rootArg = args.find((a) => !a.startsWith("--"));
const ROOT = path.resolve(rootArg ?? APP);
const PARTIAL = flags.has("--partial");
const JSON_OUT = flags.has("--json");

const SCHEMA_FILE = path.join(APP, "schema.graphql");
const GENERATED = "lib/graphql/";
// Magento's defaults: graphql/validation/maximum_alias_allowed, and the queryDepth argument of
// QueryComplexityLimiter (module-graph-ql's di.xml). Magento skips both in developer mode.
const MAX_ALIASES = 10;
const MAX_DEPTH = 20;

const violations = [];

function report(rule, file, line, message) {
  violations.push({ rule, file, line, message });
}

// ---------------------------------------------------------------------------------------------
// Source files

/** The files codegen reads documents from: `documents` in codegen.mts, under ROOT. */
function listFiles() {
  const include = DOCUMENT_GLOBS.filter((pattern) => !pattern.startsWith("!"));
  const exclude = DOCUMENT_GLOBS.filter((pattern) => pattern.startsWith("!")).map((p) =>
    p.slice(1),
  );
  return globSync(include, { cwd: ROOT })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => !exclude.some((pattern) => path.matchesGlob(file, pattern)))
    .sort();
}

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

function walk(node, enter, parent = null) {
  if (!node || typeof node.type !== "string") return;
  enter(node, parent);
  for (const key of Object.keys(node)) {
    if (key === "parent") continue;
    const value = node[key];
    if (Array.isArray(value)) for (const child of value) walk(child, enter, node);
    else if (value && typeof value.type === "string") walk(value, enter, node);
  }
}

function isCall(node, name) {
  return (
    node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === name
  );
}

/** The string of a template without `${}` or of a string literal, with its offset; else null. */
function staticText(node) {
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return { text: node.quasis[0].value.cooked, start: node.quasis[0].start };
  }
  if (node?.type === "Literal" && typeof node.value === "string") {
    return { text: node.value, start: node.start + 1 };
  }
  return null;
}

/** Top-level `const NAME = graphql(...)`, exported or not: NAME → the call node. */
function documentConstants(program) {
  const out = new Map();
  for (const statement of program.body) {
    const declaration =
      statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const") continue;
    for (const d of declaration.declarations) {
      if (d.id.type === "Identifier" && d.init && isCall(d.init, "graphql"))
        out.set(d.id.name, d.init);
    }
  }
  return out;
}

function property(object, name) {
  return object.properties.find(
    (p) =>
      p.type === "Property" &&
      !p.computed &&
      ((p.key.type === "Identifier" && p.key.name === name) ||
        (p.key.type === "Literal" && p.key.value === name)),
  );
}

/** Documents (`{ file, line, text, node }`) and magento() calls (`{ file, line, doc, method }`). */
function collect(files) {
  const documents = [];
  const calls = [];
  for (const file of files) {
    const text = readFileSync(path.join(ROOT, file), "utf8");
    const { program, comments, errors } = parseSync(file, text, { astType: "ts" });
    const lineOf = lineIndex(text);
    if (errors.length > 0) {
      report("syntax", file, 1, `cannot parse: ${errors[0].message}`);
      continue;
    }
    for (const comment of comments ?? []) {
      if (/^\s*GraphQL\s*$/i.test(comment.value)) {
        report(
          "graphql-function",
          file,
          lineOf(comment.start),
          "write documents with graphql() from lib/graphql/gql.ts, not a /* GraphQL */ string",
        );
      }
    }
    const constants = documentConstants(program);
    const byCall = new Map();
    walk(program, (node) => {
      if (isCall(node, "graphql")) {
        const source = node.arguments.length === 1 ? staticText(node.arguments[0]) : null;
        if (!source) {
          report(
            "graphql-function",
            file,
            lineOf(node.start),
            "graphql() takes one string without ${}: codegen reads the document from the source",
          );
          return;
        }
        const document = { file, line: lineOf(source.start), text: source.text };
        byCall.set(node, document);
        documents.push(document);
      }
    });
    walk(program, (node) => {
      if (!isCall(node, "magento")) return;
      const line = lineOf(node.start);
      const [docArg, , options] = node.arguments;
      const call = docArg?.type === "Identifier" ? constants.get(docArg.name) : undefined;
      const doc = call ? byCall.get(call) : undefined;
      if (!doc) {
        report(
          "magento-call",
          file,
          line,
          "magento() takes a document constant of this file built with graphql(), so its method can be checked",
        );
        return;
      }
      const method = options?.type === "ObjectExpression" ? property(options, "method") : undefined;
      const value = method?.value?.type === "Literal" ? method.value.value : undefined;
      if (value !== "GET" && value !== "POST") {
        report("magento-call", file, line, 'magento() takes method: "GET" or "POST" as a literal');
        return;
      }
      calls.push({ file, line, doc, method: value });
    });
  }
  return { documents, calls };
}

// ---------------------------------------------------------------------------------------------
// Documents

function graphqlLine(document, error) {
  return document.line + (error.locations?.[0]?.line ?? 1) - 1;
}

// A fragment added from another document keeps its own source, so an error inside it belongs to
// that document: reported there once, with a line in that file.
const sourceOwner = new Map();
const reported = new Set();

function reportGraphqlError(document, error) {
  const owner = (error.source && sourceOwner.get(error.source)) || document;
  const line = graphqlLine(owner, error);
  const key = `${owner.file}:${line}:${error.message}`;
  if (reported.has(key)) return;
  reported.add(key);
  report("invalid", owner.file, line, error.message);
}

function fragmentSpreads(node, out = new Set()) {
  visit(node, {
    FragmentSpread(spread) {
      out.add(spread.name.value);
    },
  });
  return out;
}

/** The document as codegen sends it: its own definitions plus the fragments it uses from others. */
function completeDocument(document, fragments) {
  const own = new Set(
    document.ast.definitions
      .filter((d) => d.kind === Kind.FRAGMENT_DEFINITION)
      .map((d) => d.name.value),
  );
  const added = [];
  const pending = [...fragmentSpreads(document.ast)];
  while (pending.length > 0) {
    const name = pending.pop();
    if (own.has(name)) continue;
    own.add(name);
    const fragment = fragments.get(name);
    if (!fragment) continue;
    added.push(fragment);
    pending.push(...fragmentSpreads(fragment));
  }
  return { ...document.ast, definitions: [...document.ast.definitions, ...added] };
}

function aliasCount(ast) {
  let count = 0;
  visit(ast, {
    Field(field) {
      if (field.alias) count += 1;
    },
  });
  return count;
}

/**
 * Depth as webonyx's QueryDepth rule counts it, which Magento uses: a root field is 0, only fields
 * with a selection set count, fragments are expanded. Magento refuses a depth above 20.
 */
function depth(node, fragments, level = 0, max = 0, seen = new Set()) {
  for (const selection of node.selectionSet?.selections ?? []) {
    if (selection.kind === Kind.FIELD) {
      if (!selection.selectionSet) continue;
      max = Math.max(max, level);
      max = depth(selection, fragments, level + 1, max, seen);
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      max = depth(selection, fragments, level, max, seen);
    } else if (selection.kind === Kind.FRAGMENT_SPREAD) {
      const name = selection.name.value;
      const fragment = fragments.get(name);
      if (!fragment || seen.has(name)) continue;
      max = depth(fragment, fragments, level, max, new Set([...seen, name]));
    }
  }
  return max;
}

/** Marked fields the document selects; through an interface, a mark on any implementation counts. */
function uncacheableFields(schema, ast) {
  const typeInfo = new TypeInfo(schema);
  const found = new Set();
  visit(
    ast,
    visitWithTypeInfo(typeInfo, {
      Field(node) {
        const parent = typeInfo.getParentType();
        if (!parent) return;
        const name = node.name.value;
        const owners = isAbstractType(parent)
          ? [parent, ...schema.getPossibleTypes(parent)]
          : [parent];
        for (const owner of owners) {
          if (isUncacheable(owner.getFields?.()[name]?.astNode)) found.add(`${owner.name}.${name}`);
        }
      },
    }),
  );
  return [...found].sort();
}

function checkDocuments(schema, documents, calls) {
  const fragments = new Map();
  const operations = new Map();
  for (const document of documents) {
    try {
      document.ast = parse(document.text);
      sourceOwner.set(document.ast.loc.source, document);
    } catch (error) {
      report("invalid", document.file, graphqlLine(document, error), error.message);
      continue;
    }
    for (const definition of document.ast.definitions) {
      if (definition.kind === Kind.FRAGMENT_DEFINITION) {
        if (fragments.has(definition.name.value)) {
          report(
            "operation-name",
            document.file,
            document.line,
            `fragment ${definition.name.value} is defined twice`,
          );
        }
        fragments.set(definition.name.value, definition);
      } else if (definition.kind === Kind.OPERATION_DEFINITION) {
        const name = definition.name?.value;
        if (!name) {
          report(
            "operation-name",
            document.file,
            document.line,
            "every operation has a name (it is sent as operationName)",
          );
        } else if (operations.has(name)) {
          report(
            "operation-name",
            document.file,
            document.line,
            `operation ${name} is also defined in ${operations.get(name)}`,
          );
        } else {
          operations.set(name, document.file);
        }
      }
    }
  }

  for (const document of documents) {
    if (!document.ast) continue;
    document.complete = completeDocument(document, fragments);
    const hasOperation = document.ast.definitions.some((d) => d.kind === Kind.OPERATION_DEFINITION);
    const rules = hasOperation
      ? specifiedRules
      : specifiedRules.filter((r) => r !== NoUnusedFragmentsRule);
    const errors = validate(schema, document.complete, rules);
    for (const error of errors) reportGraphqlError(document, error);
    document.valid = errors.length === 0;
    if (!document.valid || !hasOperation) continue;

    const aliases = aliasCount(document.complete);
    if (aliases > MAX_ALIASES) {
      report(
        "aliases",
        document.file,
        document.line,
        `${aliases} aliases; Magento allows ${MAX_ALIASES} per document (document rule 3)`,
      );
    }
    for (const definition of document.ast.definitions) {
      if (definition.kind !== Kind.OPERATION_DEFINITION) continue;
      const levels = depth(definition, fragments);
      if (levels > MAX_DEPTH) {
        report(
          "depth",
          document.file,
          document.line,
          `depth ${levels} as Magento counts it; Magento allows ${MAX_DEPTH} (document rule 3)`,
        );
      }
    }
  }

  for (const call of calls) {
    if (call.method !== "GET" || !call.doc.valid) continue;
    const kinds = call.doc.ast.definitions
      .filter((d) => d.kind === Kind.OPERATION_DEFINITION)
      .map((d) => d.operation);
    if (kinds.some((kind) => kind !== "query")) {
      report(
        "get-uncacheable",
        call.file,
        call.line,
        "only a query is sent by GET; Magento refuses a mutation on GET",
      );
      continue;
    }
    const fields = uncacheableFields(schema, call.doc.complete);
    if (fields.length > 0) {
      report(
        "get-uncacheable",
        call.file,
        call.line,
        `sent by GET but selects ${fields.join(", ")}, marked @cache(cacheable: false): send it by POST or drop the field (document rule 1)`,
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------

function codegenCheck() {
  try {
    execFileSync(
      path.join(APP, "node_modules/.bin/graphql-codegen"),
      ["--config", "codegen.mts", "--check"],
      {
        cwd: APP,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
  } catch (error) {
    const output = `${error.stdout ?? ""}${error.stderr ?? ""}`
      .split("\n")
      .filter((line) => line.trim() && !/^\s*[❯✔]/.test(line))
      .join("\n");
    report(
      "codegen",
      GENERATED,
      1,
      `lib/graphql/ is not what codegen writes now; run \`corepack pnpm codegen\`\n${output}`,
    );
  }
}

if (!existsSync(SCHEMA_FILE)) {
  console.error("check:graphql: schema.graphql is missing; run `corepack pnpm schema:pull`");
  process.exit(1);
}
const schema = buildSchema(readFileSync(SCHEMA_FILE, "utf8"));
const { documents, calls } = collect(listFiles());
checkDocuments(schema, documents, calls);
if (!PARTIAL && violations.length === 0) codegenCheck();

if (JSON_OUT) {
  const sentByGet = calls
    .filter((call) => call.method === "GET")
    .flatMap((call) => call.doc.ast?.definitions ?? [])
    .flatMap((d) => (d.kind === Kind.OPERATION_DEFINITION ? [d.name?.value] : []));
  console.log(JSON.stringify({ documents: documents.length, sentByGet, violations }, null, 2));
} else if (violations.length > 0) {
  for (const v of violations) console.error(`${v.file}:${v.line}  [${v.rule}] ${v.message}`);
  console.error(
    `check:graphql: ${violations.length} problem(s) in ${documents.length} document(s)`,
  );
} else {
  console.log(`check:graphql: ${documents.length} document(s) valid against schema.graphql`);
}
process.exit(violations.length > 0 ? 1 : 0);
