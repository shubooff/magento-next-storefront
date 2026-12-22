// THROWAWAY (#101): what the module changes for a shop that installed it and set nothing: no key, no
// setting. The same carts and a bank transfer order, measured with both modules on, with the tax module
// off, and with both off; every amount is compared to the cent. Uses no Stripe key and calls no Stripe API.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const magentoDir = join(dirname(fileURLToPath(import.meta.url)), "../../magento");
const originSecret = process.env.ORIGIN_SECRET;
const say = (...a) => console.log(...a);
const cli = (...args) => execFileSync("cli/docker/magento", args, { cwd: magentoDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function gql(query, variables = {}) {
  const r = await fetch("http://api.shop.test:8180/graphql", {
    method: "POST", signal: AbortSignal.timeout(120_000),
    headers: { "content-type": "application/json", "X-Origin-Secret": originSecret },
    body: JSON.stringify({ query, variables }),
  });
  if (r.status === 503) throw new Error("503");
  const json = await r.json();
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join(" | "));
  return json.data;
}
async function ready() {
  for (let i = 0; i < 100; i += 1) {
    try { await gql("{ storeConfig { store_code } }"); return; } catch { await new Promise((ok) => setTimeout(ok, 3000)); }
  }
  throw new Error("Magento does not answer");
}
const PRICES = `prices { grand_total { value } subtotal_excluding_tax { value } subtotal_including_tax { value } applied_taxes { label amount { value } } discounts { label amount { value } } }`;
const CASES = {
  "one product": { items: [["E2E-SIMPLE", 1]] },
  "three of it with a coupon": { items: [["E2E-SIMPLE", 3]], coupon: "WELCOME10" },
  "free shipping above 100": { items: [["E2E-SIMPLE", 5]] },
  // The demo catalogue has a tax rate for Germany (spec 08 section 7): without a taxed cart, equal totals prove little.
  "taxed, to Germany, with a coupon": { items: [["E2E-SIMPLE", 3]], coupon: "WELCOME10", germany: true },
};
async function measure() {
  const out = {};
  for (const [name, { items, coupon, germany }] of Object.entries(CASES)) {
    const id = (await gql("mutation { createGuestCart { cart { id } } }")).createGuestCart.cart.id;
    const a = { firstname: "Test", lastname: "Shopper", street: ["1 Test Street"], city: "Austin", region: "TX", postcode: "78701", country_code: "US", telephone: "5125550100" };
    if (germany) Object.assign(a, { street: ["Teststr. 1"], city: "Berlin", region: "Berlin", postcode: "10115", country_code: "DE" });
    const made = await gql(`mutation($c: String!, $i: [CartItemInput!]!, $a: CartAddressInput!) {
      addProductsToCart(cartId: $c, cartItems: $i) { user_errors { message } }
      setGuestEmailOnCart(input: { cart_id: $c, email: "provider-baseline@example.com" }) { cart { id } }
      setShippingAddressesOnCart(input: { cart_id: $c, shipping_addresses: [{ address: $a }] }) { cart { id } }
      setBillingAddressOnCart(input: { cart_id: $c, billing_address: { address: $a } }) { cart { id } } }`,
      { c: id, a, i: items.map(([sku, quantity]) => ({ sku, quantity })) });
    if (made.addProductsToCart.user_errors.length) throw new Error(made.addProductsToCart.user_errors[0].message);
    if (coupon) await gql(`mutation($c: String!, $k: String!) { applyCouponToCart(input: { cart_id: $c, coupon_code: $k }) { cart { id } } }`, { c: id, k: coupon });
    const ship = (await gql(`query($c: String!) { cart(cart_id: $c) { shipping_addresses { available_shipping_methods { carrier_code method_code available amount { value } } } } }`, { c: id })).cart.shipping_addresses[0].available_shipping_methods;
    const m = ship.find((x) => x.available);
    await gql(`mutation($c: String!, $m: ShippingMethodInput!) { setShippingMethodsOnCart(input: { cart_id: $c, shipping_methods: [$m] }) { cart { id } } }`, { c: id, m: { carrier_code: m.carrier_code, method_code: m.method_code } });
    const { cart } = await gql(`query($c: String!) { cart(cart_id: $c) { ${PRICES} itemsV2 { items { quantity prices { price { value } row_total { value } row_total_including_tax { value } } } } available_payment_methods { code title } } }`, { c: id });
    await gql(`mutation($c: String!) { setPaymentMethodOnCart(input: { cart_id: $c, payment_method: { code: "banktransfer" } }) { cart { id } } }`, { c: id });
    const placed = (await gql(`mutation($c: String!) { placeOrder(input: { cart_id: $c }) { errors { code message } orderV2 { number token } } }`, { c: id })).placeOrder;
    if (!placed.orderV2) throw new Error(`order refused: ${JSON.stringify(placed.errors)}`);
    const order = (await gql(`query($t: String!) { guestOrderByToken(input: { token: $t }) { status payment_methods { type name } total { grand_total { value } subtotal_excl_tax { value } total_tax { value } total_shipping { value } discounts { label amount { value } } } } }`, { t: placed.orderV2.token })).guestOrderByToken;
    if (germany && !(order.total.total_tax.value > 0)) throw new Error("the German cart is not taxed: the comparison would prove nothing about tax");
    out[name] = { cart, shipping: ship, order };
  }
  return out;
}
function differences(a, b, path = "") {
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return a === b ? [] : [`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => differences(a[k], b[k], `${path}/${k}`));
}
let failed = false;
async function setting(label, modules) {
  say(`\n== ${label}`);
  try {
    if (modules.length) {
      say(`  ${cli("module:disable", ...modules).split("\n").slice(0, 6).join(" / ").slice(0, 300)}`);
      // The interceptors compiled with the module are rebuilt without it, as an install without it would.
      cli("setup:upgrade", "--no-interaction");
      cli("setup:di:compile", "--no-interaction");
      cli("cache:flush");
    }
    await ready();
    const m = await measure();
    for (const [name, x] of Object.entries(m))
      say(`  ${name}: cart ${x.cart.prices.grand_total.value}, order ${x.order.total.grand_total.value} (${x.order.status}, tax ${x.order.total.total_tax.value}), methods ${x.cart.available_payment_methods.map((p) => p.code)}`);
    return m;
  } catch (e) {
    failed = true;
    say(`  FAILED: ${`${e.stdout ?? ""}\n${e.stderr ?? ""}\n${e.message}`.split("\n").filter(Boolean).slice(0, 12).join(" / ").slice(0, 1200)}`);
    return null;
  }
}
const compare = (label, a, b) => {
  if (!a || !b) return say(`${label}: not compared`);
  const d = differences(a, b);
  say(`${label}: ${d.length ? d.length + " difference(s)" : "identical, to the cent"}`);
  d.slice(0, 30).forEach((x) => say(`  ${x}`));
};

for (const path of ["tax/stripe_tax/enabled", "payment/stripe_payments/active", "payment/stripe_payments_advanced_configuration/automatic_webhooks_configuration"]) {
  let v; try { v = cli("config:show", path); } catch { v = "(no value)"; }
  say(`default ${path}: ${v}`);
}
for (const c of ["stripe:webhooks:configure", "stripe:webhooks:origin-check"])
  say(cli(c, "--help").split("\n").filter((l) => !/^\s*(-h|-q|-V|-n|-v|--ansi|--silent)/.test(l)).join("\n"));
const both = await setting("Both modules on, no key, nothing set", []);
const noTax = await setting("Tax module disabled", ["StripeIntegration_Tax"]);
const none = await setting("Both modules disabled (Magento as without them)", noTax ? ["StripeIntegration_Payments"] : ["StripeIntegration_Payments", "StripeIntegration_Tax"]);
say("");
compare("Without the modules -> both on without a key", none, both);
compare("Without the modules -> tax module off", none, noTax);
process.exitCode = failed ? 1 : 0;
