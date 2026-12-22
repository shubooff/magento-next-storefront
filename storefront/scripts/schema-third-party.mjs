// What `pnpm schema:pull` keeps of a third party's Magento module (D-223). Such a module adds its own
// types and fields to Magento's GraphQL; schema.graphql is public and holds only those the
// storefront's documents use, by name, without the module's descriptions. What a module adds is read
// from its schema files, so everything else of it is left out whatever it is called.

import { Kind, visit } from "graphql";

/** The vendor folders whose modules are filtered, each with the fields kept, as `Type.field`. */
export const THIRD_PARTY = {
  stripe: [
    "ModuleConfiguration.apiKey",
    "ModuleConfiguration.locale",
    "PaymentMethodInput.stripe_payments",
    "Query.getStripeConfiguration",
    "StripePaymentsInput.payment_method",
  ],
};

const FIELD_KINDS = new Set([Kind.FIELD_DEFINITION, Kind.INPUT_VALUE_DEFINITION]);
const nameOf = (definition) => definition.name?.value;

/** The types a parsed schema file declares, each with its fields' names. */
function declared(documents) {
  const types = new Map();
  for (const document of documents) {
    for (const definition of document.definitions) {
      const name = nameOf(definition);
      if (!name || definition.kind === Kind.DIRECTIVE_DEFINITION) continue;
      const fields = types.get(name) ?? new Set();
      for (const field of definition.fields ?? definition.values ?? []) fields.add(nameOf(field));
      types.set(name, fields);
    }
  }
  return types;
}

/**
 * The schema document without what the third party's files add, but for the kept fields. A type or
 * field Magento's own files declare too stays. Returns what was dropped, and which kept names the
 * schema does not have.
 */
export function dropThirdParty(document, { theirs, ours, keep }) {
  const their = declared(theirs);
  const our = declared(ours);
  const kept = new Set(keep);
  const keptTypes = new Set(keep.map((key) => key.split(".")[0]));
  const seen = new Set();
  const dropped = [];
  let owner = null;
  const result = visit(document, {
    enter(node) {
      const name = node.name?.value;
      if (their.has(name) && !FIELD_KINDS.has(node.kind) && node.kind.endsWith("Definition")) {
        if (!our.has(name) && !keptTypes.has(name)) {
          dropped.push(name);
          return null;
        }
        owner = name;
        return our.has(name) ? undefined : { ...node, description: undefined };
      }
      if (node.kind.endsWith("TypeDefinition")) owner = null;
      if (!owner || !FIELD_KINDS.has(node.kind)) return undefined;
      // An argument is an input value too; its field was decided above it.
      if (!their.get(owner)?.has(name) || our.get(owner)?.has(name)) return undefined;
      const key = `${owner}.${name}`;
      if (!kept.has(key)) {
        dropped.push(key);
        return null;
      }
      seen.add(key);
      return { ...node, description: undefined };
    },
  });
  return { document: result, dropped, missing: keep.filter((key) => !seen.has(key)) };
}
