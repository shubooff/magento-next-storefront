// Magento's `@cache(cacheable: false)` mark on a field: `pnpm schema:pull` copies it from Magento's
// schema files into schema.graphql, and `pnpm check:graphql` refuses the marked fields in documents
// sent by GET (spec 01, section 2, document rule 1). One test, so the two read the mark alike.

import { Kind } from "graphql";

/** Whether a field definition's AST node carries `@cache(cacheable: false)`. */
export function isUncacheable(node) {
  return (node?.directives ?? []).some(
    (d) =>
      d.name.value === "cache" &&
      (d.arguments ?? []).some(
        (a) =>
          a.name.value === "cacheable" && a.value.kind === Kind.BOOLEAN && a.value.value === false,
      ),
  );
}
