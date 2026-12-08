import { readFile } from "node:fs/promises";
import path from "node:path";

import Validator from "@adobe/structured-data-validator";

// JSON-LD validation (spec 03, check 6), offline: Adobe's structured-data validator checks Google's
// rich-result rules for each type and, with the schema.org vocabulary, every type and property. The
// vocabulary is a pinned schema.org release committed under tests/fixtures/schemaorg/, so CI never
// fetches it (D-074).

// Playwright loads tests as CommonJS, so no `import.meta`; Vitest defines `__dirname` too.
const SCHEMA_ORG = path.join(
  __dirname,
  "../fixtures/schemaorg/schemaorg-current-https-30.1.jsonld",
);

export type StructuredDataIssue = {
  readonly rootType: string;
  readonly severity: "ERROR" | "WARNING";
  readonly issueMessage: string;
  readonly fieldNames?: readonly string[];
};

let validator: Promise<Validator> | undefined;

function loadValidator(): Promise<Validator> {
  validator ??= readFile(SCHEMA_ORG, "utf8").then((text) => new Validator(JSON.parse(text)));
  return validator;
}

/**
 * Validates JSON-LD items as one page holds them. The validator reads Web Auto Extractor's shape:
 * the items of each root type under `jsonld`.
 */
export async function validateJsonLd(items: readonly object[]): Promise<StructuredDataIssue[]> {
  const jsonld: Record<string, Record<string, unknown>[]> = {};
  for (const item of items) {
    const type = String((item as { "@type"?: unknown })["@type"]);
    // The validator deletes keys from what it is given.
    (jsonld[type] ??= []).push(structuredClone(item) as Record<string, unknown>);
  }
  return (await loadValidator()).validate({ jsonld });
}

/**
 * The issues that make structured data invalid: errors, and properties or types schema.org does
 * not define (reported as warnings). Warnings about recommended fields the shop has no data for
 * (reviews, ratings, `priceValidUntil`) are not failures.
 */
export function invalid(issues: readonly StructuredDataIssue[]): StructuredDataIssue[] {
  return issues.filter(
    (issue) =>
      issue.severity === "ERROR" || /not supported by the schema\.org/.test(issue.issueMessage),
  );
}

/** The JSON-LD items of an HTML document, each script's content parsed. */
export function jsonLdScripts(html: string): Record<string, unknown>[] {
  const scripts = html.matchAll(
    /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
  );
  return [...scripts].flatMap(([, text]) => {
    const parsed: unknown = JSON.parse(text ?? "");
    return (Array.isArray(parsed) ? parsed : [parsed]) as Record<string, unknown>[];
  });
}
