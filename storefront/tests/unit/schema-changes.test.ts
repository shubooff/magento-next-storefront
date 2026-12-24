import { buildSchema, parse } from "graphql";
import { describe, expect, it } from "vitest";

import { changesAffecting } from "@/scripts/schema-changes.mjs";

// What `pnpm schema:diff` reports: a change to something our documents use, and nothing else.

const SDL = `
  type Query { product(sku: String!, preview: Boolean = false): Product search(filter: Filter, sort: Mode): Cart cart(id: String!, store: String): Cart }
  type Mutation { addToCart(input: AddInput!): Cart }
  interface Product { sku: String name: String! status: Status weight: Float }
  type SimpleProduct implements Product { sku: String name: String! status: Status weight: Float }
  type BookProduct implements Product {
    sku: String name: String! status: Status weight: Float pages: Int
  }
  type Cart { id: ID! total: Float! note: String errors: [String] }
  enum Status { IN_STOCK OUT_OF_STOCK }
  enum Unused { A B }
  input AddInput { sku: String! quantity: Float = 1 options: [OptionInput!] mode: Mode }
  input OptionInput { uid: ID! value: String }
  enum Mode { NEW MERGE }
  input Filter { uid: Match name: Match }
  input Match { eq: String }
`;
const DOCUMENTS = [
  `query Product($sku: String!) { product(sku: $sku) { __typename name status ...Book } }
   fragment Book on BookProduct { pages }`,
  "query Cart($id: String!, $store: String!) { cart(id: $id, store: $store) { id total } }",
  "query Search($uid: String!) { search(filter: { uid: { eq: $uid } }, sort: NEW) { id total } }",
  "mutation Add($input: AddInput!) { addToCart(input: $input) { id total } }",
].map((text) => ({ name: /(?:query|mutation) (\w+)/.exec(text)![1]!, ast: parse(text) }));

/** The changes reported when `from` became `to` (every place) in the schema. */
function after(...edits: [from: string, to: string][]) {
  let sdl = SDL;
  for (const [from, to] of edits) {
    expect(sdl).toContain(from);
    sdl = sdl.replaceAll(from, to);
  }
  return changesAffecting(buildSchema(SDL), buildSchema(sdl), DOCUMENTS);
}

describe("changes that affect no document", () => {
  it("no change at all", () => expect(after()).toEqual([]));

  it.each<[string, [string, string]]>([
    ["a field no document selects is gone", ["note: String", ""]],
    ["a field no document selects has another type", ["weight: Float", "weight: String"]],
    ["an enum no document reaches changed", ["enum Unused { A B }", "enum Unused { A }"]],
    ["a new field", ["note: String", "note: String extra: String"]],
    ["a new optional argument", ["store: String", "store: String, lang: String"]],
    ["a new optional input field", ["mode: Mode", "mode: Mode gift: Boolean"]],
    ["an argument no document gives is gone", [", preview: Boolean = false", ""]],
    ["a field that is no longer ever null", ["pages: Int", "pages: Int!"]],
    ["an argument given that now has to be", ["store: String", "store: String!"]],
    ["an input that no longer has to be given", ["uid: ID!", "uid: ID"]],
    ["a new value of an enum only sent", ["enum Mode { NEW MERGE }", "enum Mode { NEW MERGE X }"]],
  ])("%s", (_, edit) => expect(after(edit)).toEqual([]));
});

describe("changes that affect a document, each with the operations it affects", () => {
  it.each<[string, [string, string], string, string[]]>([
    ["a field is gone", ["name: String!", ""], "Product.name is gone", ["Product"]],
    [
      "a field has another type",
      ["total: Float!", "total: String!"],
      "Cart.total: Float! is now String!",
      ["Add", "Cart", "Search"],
    ],
    [
      "a field may now be null",
      ["total: Float!", "total: Float"],
      "Cart.total: Float! is now Float",
      ["Add", "Cart", "Search"],
    ],
    [
      "a field became a list",
      ["pages: Int", "pages: [Int]"],
      "BookProduct.pages: Int is now [Int]",
      ["Product"],
    ],
    [
      "an answered enum lost a value",
      ["OUT_OF_STOCK", ""],
      "Status.OUT_OF_STOCK is gone",
      ["Product"],
    ],
    [
      "an answered enum has a new value",
      ["OUT_OF_STOCK", "OUT_OF_STOCK SOON"],
      "Status.SOON is new",
      ["Product"],
    ],
    ["an enum sent lost a value", ["NEW MERGE", "NEW"], "Mode.MERGE is gone", ["Add"]],
    [
      "an argument given has another type",
      ["cart(id: String!", "cart(id: Int!"],
      'Variable "$id" of type "String!" used in position expecting type "Int!".',
      ["Cart"],
    ],
    [
      "a new required argument",
      ["store: String", "store: String, lang: String!"],
      "Query.cart(lang) is required",
      ["Cart"],
    ],
    [
      "another default of an argument not given",
      ["preview: Boolean = false", "preview: Boolean = true"],
      "Query.product(preview): its default was false, is now true",
      ["Product"],
    ],
    ["an input field is gone", ["quantity: Float = 1", ""], "AddInput.quantity is gone", ["Add"]],
    [
      "an input field further down must now be given",
      ["value: String", "value: String!"],
      "OptionInput.value: String is now String!",
      ["Add"],
    ],
    [
      "a new required input field",
      ["mode: Mode", "mode: Mode store: ID!"],
      "AddInput.store is required",
      ["Add"],
    ],
  ])("%s", (_, edit, change, operations) => {
    const changes = after(edit);
    expect(changes).toEqual([{ change, operations }]);
  });

  it("a break in an inline value is reported beside another change to the same operation", () => {
    const changes = after(["total: Float!", "total: Float"], ["{ uid: Match ", "{ "]);
    expect(changes).toHaveLength(2);
    expect(changes).toContainEqual({
      change: "Cart.total: Float! is now Float",
      operations: ["Add", "Cart", "Search"],
    });
    expect(changes).toContainEqual({
      change: expect.stringMatching(/uid.*Filter|Filter.*uid/),
      operations: ["Search"],
    });
  });

  it("a type a fragment is on that is no longer one of the interface's", () => {
    const changes = after(["BookProduct implements Product", "BookProduct"]);
    expect(changes.map((entry) => entry.operations)).toEqual([["Product"]]);
  });
});
