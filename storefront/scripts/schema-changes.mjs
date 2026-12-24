// What `pnpm schema:diff` reports: the differences between two schemas that affect the documents
// the storefront sends (spec 10, section 3), and no other. A document that no longer validates is
// one; so is a change validation does not see, a field whose type or whose enum's values changed.

import {
  buildSchema,
  getNamedType,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isRequiredArgument,
  isRequiredInputField,
  Kind,
  print,
  printSchema,
  TypeInfo,
  typeFromAST,
  validate,
  visit,
  visitWithTypeInfo,
} from "graphql";

/** Whether every value of type `from` is also one of type `to`; compared by name, across schemas. */
function fits(from, to) {
  if (isNonNullType(to)) return isNonNullType(from) && fits(from.ofType, to.ofType);
  if (isNonNullType(from)) return fits(from.ofType, to);
  if (isListType(from) || isListType(to)) {
    return isListType(from) && isListType(to) && fits(from.ofType, to.ofType);
  }
  return from.name === to.name;
}

const defaultOf = (input) => {
  const value = input.astNode?.defaultValue;
  return value ? print(value) : "none";
};

const enumValues = (type) => type.getValues().map((value) => value.name);

/** The values of `type` that `other`, the same enum in the other schema, does not have. */
function lacking(type, other) {
  const names = isEnumType(other) ? new Set(enumValues(other)) : new Set();
  return enumValues(type).filter((name) => !names.has(name));
}

/**
 * @param {import("graphql").GraphQLSchema} committed the schema the documents were written against
 * @param {import("graphql").GraphQLSchema} answered the schema Magento answers now
 * @param {{ name: string, ast: import("graphql").DocumentNode }[]} documents each operation,
 *   complete with its fragments
 * @returns {{ change: string, operations: string[] }[]} sorted; empty when none affects a document
 */
export function changesAffecting(committed, answered, documents) {
  // Through SDL, so that both schemas have the AST the defaults are read from.
  const live = buildSchema(printSchema(answered));
  const found = new Map();
  let operation = "";
  // The places in the operation a reported change breaks: validation's error there repeats it.
  let explained = new Set();
  const report = (change) => {
    const operations = found.get(change) ?? new Set();
    operations.add(operation);
    found.set(change, operations);
  };
  const reportAt = (nodes, change) => {
    for (const node of nodes) explained.add(node);
    report(change);
  };

  const checkOutputEnum = (type) => {
    const now = live.getType(type.name);
    if (!isEnumType(type) || !isEnumType(now)) return;
    for (const value of lacking(type, now)) report(`${type.name}.${value} is gone`);
    for (const value of lacking(now, type)) report(`${type.name}.${value} is new`);
  };

  // An input type sent as a variable. Which of its fields the code fills in is not in the document,
  // so each of them counts as sent.
  const checkInput = (type, seen) => {
    if (seen.has(type.name)) return;
    seen.add(type.name);
    const now = live.getType(type.name);
    if (isEnumType(type) && isEnumType(now)) {
      for (const value of lacking(type, now)) report(`${type.name}.${value} is gone`);
    }
    if (!isInputObjectType(type) || !isInputObjectType(now)) return;
    const before = type.getFields();
    const after = now.getFields();
    for (const [name, field] of Object.entries(before)) {
      const key = `${type.name}.${name}`;
      if (!after[name]) report(`${key} is gone`);
      else if (!fits(field.type, after[name].type)) {
        report(`${key}: ${field.type} is now ${after[name].type}`);
      } else if (defaultOf(field) !== defaultOf(after[name])) {
        report(`${key}: its default was ${defaultOf(field)}, is now ${defaultOf(after[name])}`);
      }
      checkInput(getNamedType(field.type), seen);
    }
    for (const [name, field] of Object.entries(after)) {
      if (!before[name] && isRequiredInputField(field)) report(`${type.name}.${name} is required`);
    }
  };

  const checkField = (parent, field, node) => {
    const key = `${parent.name}.${field.name}`;
    const now = live.getType(parent.name)?.getFields?.()[field.name];
    if (!now) return reportAt([node], `${key} is gone`);
    if (!fits(now.type, field.type)) reportAt([node], `${key}: ${field.type} is now ${now.type}`);
    checkOutputEnum(getNamedType(field.type));
    const given = new Map(
      (node.arguments ?? []).map((argument) => [argument.name.value, argument]),
    );
    for (const arg of field.args) {
      const argNow = now.args.find((other) => other.name === arg.name);
      const at = `${key}(${arg.name})`;
      const argument = given.get(arg.name);
      // Whether what the document gives still fits is validation's to say.
      if (argument && argNow) continue;
      if (argument) reportAt([argument], `${at} is gone`);
      else if (!argNow) continue;
      else if (isRequiredArgument(argNow)) reportAt([node], `${at} is required`);
      else if (defaultOf(arg) !== defaultOf(argNow)) {
        report(`${at}: its default was ${defaultOf(arg)}, is now ${defaultOf(argNow)}`);
      }
    }
    for (const argNow of now.args) {
      const known = field.args.some((arg) => arg.name === argNow.name);
      if (!known && isRequiredArgument(argNow))
        reportAt([node], `${key}(${argNow.name}) is required`);
    }
    return undefined;
  };

  for (const { name, ast } of documents) {
    operation = name;
    explained = new Set();
    const inputs = new Set();
    const typeInfo = new TypeInfo(committed);
    visit(
      ast,
      visitWithTypeInfo(typeInfo, {
        Field(node) {
          const parent = typeInfo.getParentType();
          const field = typeInfo.getFieldDef();
          if (parent && field && !field.name.startsWith("__")) checkField(parent, field, node);
        },
        [Kind.VARIABLE_DEFINITION](node) {
          const type = typeFromAST(committed, node.type);
          if (type) checkInput(getNamedType(type), inputs);
        },
      }),
    );
    // Whatever else stops the document from validating: an argument's value, a fragment's type.
    for (const error of validate(live, ast)) {
      if (!error.nodes?.some((place) => explained.has(place))) report(error.message);
    }
  }

  return [...found]
    .map(([change, operations]) => ({ change, operations: [...operations].sort() }))
    .sort((a, b) => a.change.localeCompare(b.change));
}
