import { buildSchema, parse, print } from "graphql";
import { describe, expect, it } from "vitest";

import { dropThirdParty, THIRD_PARTY } from "@/scripts/schema-third-party.mjs";

// What `schema:pull` keeps of a third party's module (D-223): the named fields and nothing else.

const OURS = parse(`
  type Query { cart: Cart }
  type Cart { id: ID }
  type Money { value: Float }
  input PaymentMethodInput { code: String! }
`);
const THEIRS = parse(`
  type Query { getStripeConfiguration: ModuleConfiguration secretThing(id: ID): SecretThing }
  type Cart { stripe_id: String }
  type Money { value: Float }
  type ModuleConfiguration { apiKey: String locale: String appInfo: AppInfo }
  type AppInfo { name: String }
  type SecretThing { a: AnEnum }
  enum AnEnum { ONE }
  input PaymentMethodInput { stripe_payments: StripePaymentsInput }
  input StripePaymentsInput { payment_method: String save_payment_method: Boolean }
`);
const PULLED = parse(`
  type Query {
    cart: Cart
    "Their words"
    getStripeConfiguration: ModuleConfiguration
    secretThing(id: ID): SecretThing
  }
  type Cart { id: ID stripe_id: String }
  type Money { value: Float }
  "Their words"
  type ModuleConfiguration { apiKey: String locale: String appInfo: AppInfo }
  type AppInfo { name: String }
  type SecretThing { a: AnEnum }
  enum AnEnum { ONE }
  input PaymentMethodInput { code: String! stripe_payments: StripePaymentsInput }
  input StripePaymentsInput { payment_method: String save_payment_method: Boolean }
`);

describe("a third party's part of the schema", () => {
  const { document, dropped, missing } = dropThirdParty(PULLED, {
    theirs: [THEIRS],
    ours: [OURS],
    keep: THIRD_PARTY.stripe,
  });
  const text = print(document);

  it("keeps Magento's own types and fields, and the named ones", () => {
    const schema = buildSchema(text);
    expect(Object.keys(schema.getTypeMap()).filter((name) => !name.startsWith("__"))).toEqual(
      expect.arrayContaining(["Query", "Cart", "Money", "ModuleConfiguration"]),
    );
    expect(text).toContain("value: Float");
    expect(text).toContain("stripe_payments: StripePaymentsInput");
    expect(missing).toEqual([]);
  });

  it("drops everything else of theirs, and their words", () => {
    for (const gone of ["secretThing", "SecretThing", "AnEnum", "AppInfo", "stripe_id", "Their"]) {
      expect(text).not.toContain(gone);
    }
    expect(text).not.toContain("save_payment_method");
    expect(dropped).toEqual(
      expect.arrayContaining(["Query.secretThing", "Cart.stripe_id", "SecretThing"]),
    );
  });

  it("names a kept field the module no longer has", () => {
    const { missing: gone } = dropThirdParty(OURS, {
      theirs: [THEIRS],
      ours: [OURS],
      keep: ["PaymentMethodInput.stripe_payments"],
    });
    expect(gone).toEqual(["PaymentMethodInput.stripe_payments"]);
  });
});
