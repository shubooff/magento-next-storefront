// THROWAWAY (#74): a payment without an order (D-225): found, told once, no money moved; against Stripe's test mode, after #101's check: carts, orders and cards through GraphQL and a browser on shop.test:3000.
// Prints outcomes, never a key, a client secret or a header. Test mode only.
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const magentoDir = join(here, "../../magento");
const { chromium } = createRequire(join(here, "../../storefront/package.json"))("@playwright/test");
const sk = process.env.CHECK_SK;
const originSecret = process.env.ORIGIN_SECRET;
delete process.env.CHECK_SK; // not for the browser or the database client
delete process.env.ORIGIN_SECRET;
if (!/^sk_test_[A-Za-z0-9]+$/.test(sk ?? "")) throw new Error("not a test key");

const started = Math.floor(Date.now() / 1000) - 5;
const say = (...a) => console.log(...a);
const short = (id) => (id ? `…${id.slice(-6)}` : String(id));

async function gql(query, variables = {}, token = null) {
  const r = await fetch("http://api.shop.test:8180/graphql", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Origin-Secret": originSecret, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await r.json();
  return { data: json.data, errors: (json.errors ?? []).map((e) => e.message) };
}
async function must(query, variables) {
  const r = await gql(query, variables);
  if (r.errors.length) throw new Error(r.errors.join(" | "));
  return r.data;
}
async function api(path) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { headers: { Authorization: `Bearer ${sk}` } });
  const json = await r.json();
  if (!r.ok) throw new Error(`Stripe API ${path.split("?")[0]}: ${r.status} ${json.error?.code ?? json.error?.type}`);
  return json;
}
// Only literals and an e-mail address made here ever reach the SQL.
const db = (sql) =>
  execFileSync("cli/docker/db", ["-N", "-e", sql], { cwd: magentoDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    .trim().split("\n").filter(Boolean).map((l) => l.split("\t"));

// Only this run's payments, by its order numbers (run.sh): the account is staging's too.
const ours = (p) => /^(0009\d{5})?$/.test(String(p.metadata?.["Order #"] ?? ""));
async function intents() {
  const page = await api(`payment_intents?limit=100&created[gte]=${started}&expand[]=data.latest_charge`);
  if (page.has_more) throw new Error("more than 100 payment intents in the run: the count would be wrong");
  return page.data.filter(ours);
}
let n = 0;
async function cart({ coupon } = {}) {
  const email = `provider-check-${started}-${++n}@example.com`;
  const id = (await must(`mutation { createGuestCart { cart { id } } }`)).createGuestCart.cart.id;
  const made = await must(
    `mutation($c: String!, $e: String!, $a: CartAddressInput!) {
      addProductsToCart(cartId: $c, cartItems: [{ sku: "E2E-SIMPLE", quantity: 1 }]) { user_errors { message } }
      setGuestEmailOnCart(input: { cart_id: $c, email: $e }) { cart { email } }
      setShippingAddressesOnCart(input: { cart_id: $c, shipping_addresses: [{ address: $a }] }) { cart { id } }
      setBillingAddressOnCart(input: { cart_id: $c, billing_address: { address: $a } }) { cart { id } }
    }`,
    { c: id, e: email, a: { firstname: "Test", lastname: "Shopper", street: ["1 Test Street"], city: "Austin", region: "TX", postcode: "78701", country_code: "US", telephone: "5125550100" } },
  );
  const refused = made.addProductsToCart.user_errors;
  if (refused.length) throw new Error(`the product was refused: ${refused[0].message}`);
  const rates = (await must(`query($c: String!) { cart(cart_id: $c) { shipping_addresses { available_shipping_methods { carrier_code method_code available } } } }`, { c: id }))
    .cart.shipping_addresses[0].available_shipping_methods.filter((m) => m.available);
  if (!rates.length) throw new Error("no shipping method");
  await must(`mutation($c: String!, $m: ShippingMethodInput!) { setShippingMethodsOnCart(input: { cart_id: $c, shipping_methods: [$m] }) { cart { id } } }`,
    { c: id, m: { carrier_code: rates[0].carrier_code, method_code: rates[0].method_code } });
  if (coupon) await must(`mutation($c: String!, $k: String!) { applyCouponToCart(input: { cart_id: $c, coupon_code: $k }) { cart { id } } }`, { c: id, k: coupon });
  const { cart: q } = await must(`query($c: String!) { cart(cart_id: $c) { prices { grand_total { value currency } } available_payment_methods { code } } }`, { c: id });
  const methods = q.available_payment_methods.map((m) => m.code);
  if (!methods.includes("stripe_payments")) throw new Error(`Magento does not offer stripe_payments, only ${methods}`);
  // The cases run one after another, so every intent the account gets from here on is this cart's, also
  // one whose order was never saved.
  const before = new Set((await intents()).map((p) => p.id));
  return { id, email, before, total: Math.round(q.prices.grand_total.value * 100), currency: q.prices.grand_total.currency.toLowerCase(), methods };
}
const setMethod = (c, pm) => gql(
  `mutation($c: String!, $p: PaymentMethodInput!) { setPaymentMethodOnCart(input: { cart_id: $c, payment_method: $p }) { cart { selected_payment_method { code } } } }`,
  { c: c.id, p: { code: "stripe_payments", stripe_payments: { payment_method: pm } } });
// expect: "order" (a number), "refused" (no number), or null (only observed).
async function place(c, expect = null, label = "placeOrder") {
  const r = await gql(`mutation($c: String!) { placeOrder(input: { cart_id: $c }) { errors { code message } orderV2 { number token } order { order_number client_secret } } }`, { c: c.id });
  const p = r.data?.placeOrder;
  const secret = p?.order?.client_secret ?? null;
  if (!r.data) throw new Error(`placeOrder did not run: ${r.errors.join(" | ")}`);
  say(`  ${label}: number ${p?.orderV2?.number ?? p?.order?.order_number ?? "none"}, client secret ${secret ? "yes" : "no"}, errors ${JSON.stringify([...(p?.errors ?? []).map((e) => `${e.code}: ${e.message}`), ...r.errors])}`);
  const number = p?.orderV2?.number ?? p?.order?.order_number;
  if (expect === "order" && !number) throw new Error("expected an order");
  if (expect === "refused" && number) throw new Error(`expected no order, got ${number}`);
  return { number, secret, token: p?.orderV2?.token };
}
// What Magento and Stripe hold for this cart's address: this is what says "charged once, ordered once".
async function state(c, when) {
  const orders = db(`select increment_id, state, status, grand_total, coalesce(total_paid,0), (select count(*) from sales_invoice i where i.order_id = o.entity_id) from sales_order o where customer_email = '${c.email}'`);
  const quote = db(`select is_active from quote where customer_email = '${c.email}'`).map((r) => r[0]);
  const all = await intents();
  const mine = all.filter((p) => (c.ids ? c.ids.has(p.id) : !c.before.has(p.id)));
  say(`  ${when}: orders ${JSON.stringify(orders.map(([a, b, d, e, f, g]) => ({ number: a, state: b, status: d, total: e, paid: f, invoices: g })))}, quote active ${quote.join(",")}`);
  say(`    Stripe: ${JSON.stringify(mine.map((p) => ({ intent: short(p.id), status: p.status, amount: p.amount, received: p.amount_received, metadata: Object.keys(p.metadata ?? {}), livemode: p.livemode })))} (${all.length} intents in the run)`);
  return { orders, mine };
}

// Stripe cannot reach this runner, so its events are read from Stripe's API and posted to the module's
// own webhook URL, signed with the signing secret the module stored when it registered its endpoint.
// The secret stays in this process. The events are those of the sandbox since the run began.
let signingSecret;
function readSigningSecret() {
  if (signingSecret) return signingSecret;
  const rows = db("select secret from stripe_webhooks where url like '%api.shop.test%' order by id desc limit 1");
  let value = rows[0]?.[0] ?? "";
  if (value && !value.startsWith("whsec_"))
    value = execFileSync("cli/docker/compose", ["exec", "-T", "-e", "VALUE", "php", "php", "-r",
      'require "app/bootstrap.php"; $om = \\Magento\\Framework\\App\\Bootstrap::create(BP, $_SERVER)->getObjectManager(); echo $om->get(\\Magento\\Framework\\Encryption\\EncryptorInterface::class)->decrypt(getenv("VALUE"));'],
      { cwd: magentoDir, encoding: "utf8", env: { ...process.env, VALUE: value }, stdio: ["ignore", "pipe", "ignore"] }).trim();
  if (!value.startsWith("whsec_")) throw new Error("the module stored no readable signing secret");
  return (signingSecret = value);
}
async function post(event, secret) {
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  const r = await fetch("http://api.shop.test:8180/stripe/webhooks", {
    method: "POST", redirect: "manual", body, signal: AbortSignal.timeout(60_000),
    headers: { "content-type": "application/json", "X-Origin-Secret": originSecret, "Stripe-Signature": `t=${t},v1=${v1}` },
  });
  await r.arrayBuffer();
  return r.status;
}
const delivered = new Set();
async function deliver(label) {
  const secret = readSigningSecret();
  await new Promise((ok) => setTimeout(ok, 4000)); // Stripe writes its events a moment after the payment
  const page = await api(`events?limit=100&created[gte]=${started}`);
  if (page.has_more) throw new Error("more than 100 events in the run");
  const known = new Set((await intents()).map((p) => p.id));
  const fresh = page.data.filter((e) => known.has(e.data.object.payment_intent ?? e.data.object.id) && !delivered.has(e.id) && /^(charge|payment_intent|refund)\./.test(e.type)).reverse();
  const answers = [];
  for (const e of fresh) { delivered.add(e.id); answers.push(`${e.type} ${await post(e, secret)}`); }
  say(`  webhooks ${label}: ${answers.join(", ") || "none"}`);
  return fresh;
}
// One order and one paid intent for the cart, and no second intent that could still be charged.
function paidOnce({ orders, mine }) {
  const paid = mine.filter((p) => p.status === "succeeded" || p.status === "requires_capture").length;
  const open = mine.length - paid - mine.filter((p) => p.status === "canceled").length;
  say(`  verdict: ${orders.length} order(s), ${paid} paid intent(s), ${open} still open`);
  if (orders.length !== 1 || paid !== 1) throw new Error("not exactly one order and one payment");
}
const results = [];
async function step(name, run) {
  say(`\n== ${name}`);
  try { await run(); results.push([name, "ran"]); }
  catch (e) { say(`  FAILED: ${String(e.message).split("\n")[0].slice(0, 300)}`); results.push([name, "FAILED"]); }
}

const html = readFileSync(join(here, "page.html"));
const server = createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end(html));
await new Promise((ok) => server.listen(3000, "127.0.0.1", ok));
const browser = await chromium.launch();
let config;

const hosts = new Map();
async function openForm(c) {
  const page = await browser.newPage();
  page.setDefaultTimeout(30_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const type = new Map();
  cdp.on("Network.responseReceived", (e) => type.set(e.requestId, [e.type, new URL(e.response.url).host]));
  cdp.on("Network.loadingFinished", (e) => { const t = type.get(e.requestId); if (t) page.bytes[t.join(" ")] = (page.bytes[t.join(" ")] ?? 0) + e.encodedDataLength; });
  page.bytes = {};
  page.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http")) hosts.set(`${r.frame() === page.mainFrame() ? "page" : "frame"} ${r.resourceType()} ${u.host}`, true); });
  await page.goto("http://shop.test:3000/");
  await page.evaluate(([cfg, a, cur]) => window.mountForm(cfg, a, cur), [config, c.total, c.currency]);
  return page;
}
async function inFrames(page, selector, ms = 25_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    for (const f of page.frames()) {
      const l = f.locator(selector).first();
      if (await l.isVisible().catch(() => false)) return l;
    }
    await page.waitForTimeout(250);
  }
  return null;
}
async function fill(page, card, { token = true } = {}) {
  let number = await inFrames(page, 'input[name="number"]', 8000);
  if (!number) { await (await inFrames(page, '[data-value="card"], #card-tab', 5000))?.click(); number = await inFrames(page, 'input[name="number"]', 8000); }
  if (!number) throw new Error("no card number field");
  await number.pressSequentially(card);
  await (await inFrames(page, 'input[name="expiry"]')).pressSequentially("1234");
  await (await inFrames(page, 'input[name="cvc"]')).pressSequentially("123");
  // Stripe picks the country from the address the browser comes from, and the runner's region varies.
  const country = await inFrames(page, 'select[name="country"]', 3000);
  if (country) await country.selectOption("US");
  const zip = await inFrames(page, 'input[name="postalCode"]', 1500);
  if (zip) await zip.fill("78701");
  if (!token) return null;
  const t = await page.evaluate(() => window.token());
  if (t.error) throw new Error(`createPaymentMethod: ${t.error}`);
  return t.id;
}
// expect: what Stripe.js must answer, e.g. "payment succeeded"; null only observes.
async function outcome(page, expect) {
  await page.waitForFunction(() => window.outcome !== null, null, { timeout: 45_000 });
  const got = await page.evaluate(() => window.outcome);
  say(`  Stripe.js: ${got}`);
  if (expect && !got.startsWith(expect)) throw new Error(`expected "${expect}"`);
}
async function challenge(page, secret, how, expect = null) {
  if (!secret) throw new Error("no client secret to continue the payment with");
  await page.evaluate((s) => window.next(s), secret);
  if (how) {
    const b = await inFrames(page, how === "pass" ? "#test-source-authorize-3ds" : "#test-source-fail-3ds", 30_000);
    say(`  challenge shown: ${b ? "yes" : "no"}`);
    if (!b) throw new Error("no challenge was shown");
    if (how === "leave") return;
    // The challenge can be drawn again after the first click (case 4 of the last run), so it is pressed
    // until Stripe.js answers.
    let presses = 0;
    for (let i = 0; i < 12 && (await page.evaluate(() => window.outcome)) === null; i += 1) {
      const again = await inFrames(page, how === "pass" ? "#test-source-authorize-3ds" : "#test-source-fail-3ds", 1000);
      if (again) { await again.click({ timeout: 3000 }).then(() => { presses += 1; }, () => {}); }
      await page.waitForTimeout(3000);
    }
    say(`  presses in the challenge: ${presses}`);
    if (!presses) throw new Error("the challenge could not be pressed");
  }
  await outcome(page, expect);
}
async function order(card, c, expect = "order") {
  const page = await openForm(c);
  const pm = await fill(page, card);
  const set = await setMethod(c, pm);
  say(`  setPaymentMethodOnCart: ${set.data?.setPaymentMethodOnCart?.cart?.selected_payment_method?.code ?? "refused"} ${JSON.stringify(set.errors)}`);
  if (expect === "order" && set.errors.length) throw new Error("the method was refused");
  return { page, ...(await place(c, expect)) };
}


const digits = (x) => { if (!/^\d+$/.test(String(x))) throw new Error("unexpected order number"); return x; };
const one = (ok, what) => { say(`  ${ok ? "ok" : "NOT OK"}: ${what}`); if (!ok) throw new Error(what); };
// Code run inside Magento, in one of its areas; an exception is told by its class alone.
const php = async (area, code, env = {}) =>
  (await promisify(execFile)("cli/docker/compose", ["exec", "-T", ...Object.keys(env).flatMap((k) => ["-e", k]), "php", "php", "-d", "memory_limit=-1", "-r",
    `require "app/bootstrap.php"; $om = \\Magento\\Framework\\App\\Bootstrap::create(BP, $_SERVER)->getObjectManager();
    $om->get(\\Magento\\Framework\\App\\State::class)->setAreaCode("${area}");
    $om->configure($om->get(\\Magento\\Framework\\ObjectManager\\ConfigLoaderInterface::class)->load("${area}"));
    try { ${code} } catch (\\Throwable $e) { echo "threw ", get_class($e); }`],
    { cwd: magentoDir, timeout: 90_000, env: { ...process.env, ...env } })).stdout.trim().slice(0, 400);
const job = () => php("crontab", '$om->get(\\Shubo\\StripeCompanion\\Cron\\CancelPayments::class)->execute(); echo "ran";');
const row = (number) => db(`select coalesce(c.outcome, 'again'), c.attempts from shubo_stripe_cancellation c join sales_order o on o.entity_id = c.order_id where o.increment_id = '${digits(number)}'`)[0];
const cancelByHand = (number) => php("adminhtml", '$o = $om->create(\\Magento\\Sales\\Model\\Order::class)->loadByIncrementId(getenv("ORDER")); var_export($om->get(\\Magento\\Sales\\Api\\OrderManagementInterface::class)->cancel($o->getId()));', { ORDER: String(digits(number)) });
// The companion's query. The secret is returned to the caller and never said.
async function payment(c, when, expect) {
  const r = await gql("query($c: String!) { orderPaymentByCartId(cart_id: $c) { status order_number client_secret } }", { c: c.id });
  const p = r.data?.orderPaymentByCartId;
  say(`  the query ${when}: ${p?.status}, number ${p?.order_number ? "yes" : "no"}, client secret ${p?.client_secret ? "yes" : "no"}`);
  one(p?.status === expect, `the query answers ${expect}`);
  one(Boolean(p.client_secret) === (expect === "UNPAID"), "a client secret with UNPAID and nothing else");
  return p.client_secret;
}

try {
  config = (await must(`{ getStripeConfiguration { apiKey locale appInfo { name version } options { betas } elementsOptions } }`)).getStripeConfiguration;
  if (!/^pk_test_/.test(config.apiKey ?? "")) throw new Error("no test key from Magento");

  // Magento's own cron would run the jobs beside these cases.
  execFileSync("cli/docker/compose", ["stop", "cron"], { cwd: magentoDir, stdio: "ignore" });

  // Everything Stripe holds for this cart, charges and refunds too, and what is left of the money.
  const ledger = async (c, when) => {
    const { orders, mine } = await state(c, when);
    const ids = new Set(mine.map((p) => p.id));
    const refunds = (await api(`refunds?limit=100&created[gte]=${started}`)).data.filter((r) => ids.has(r.payment_intent));
    const charges = (await api(`charges?limit=100&created[gte]=${started}`)).data.filter((r) => ids.has(r.payment_intent));
    say(`    charges: ${JSON.stringify(charges.map((r) => ({ intent: short(r.payment_intent), brand: r.payment_method_details?.card?.brand, amount: r.amount, captured: r.amount_captured, refunded: r.amount_refunded, status: r.status })))}`);
    say(`    refunds: ${JSON.stringify(refunds.map((r) => ({ intent: short(r.payment_intent), amount: r.amount, status: r.status, reason: r.reason })))}`);
    const taken = charges.reduce((sum, r) => sum + (r.status === "succeeded" ? r.amount_captured - r.amount_refunded : 0), 0);
    const held = mine.filter((p) => p.status === "requires_capture").reduce((sum, p) => sum + p.amount_capturable, 0);
    const due = orders.filter((o) => o[1] !== "canceled").reduce((sum, o) => sum + Math.round(Number(o[3]) * 100), 0);
    say(`    MONEY ${when}: taken and kept ${taken}, held ${held}, orders in Magento ${due}`);
    return { orders, mine, refunds, charges, taken, held, due };
  };
  const token = readFileSync(join(magentoDir, ".env"), "utf8").match(/^E2E_CONTROL_TOKEN=(.+)$/m)?.[1];
  const fail = async (c, kind) => {
    const r = await fetch("http://api.shop.test:8180/rest/V1/shubo-e2e/failed-placement", {
      method: "PUT", headers: { "content-type": "application/json", "X-Origin-Secret": originSecret, "X-E2E-Token": token },
      body: JSON.stringify({ cartId: c.id, kind }), signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok || (await r.json()) !== kind) throw new Error(`failed-placement: ${r.status}`);
  };
  // As place(), but an answer without data is an answer too: Magento's internal error.
  const tryPlace = async (c, label) => {
    const r = await gql(`mutation($c: String!) { placeOrder(input: { cart_id: $c }) { errors { code message } orderV2 { number } } }`, { c: c.id });
    say(`  ${label}: number ${r.data?.placeOrder?.orderV2?.number ?? "none"}, errors ${JSON.stringify([...(r.data?.placeOrder?.errors ?? []).map((e) => `${e.code}: ${e.message}`), ...r.errors])}`);
    return r.data?.placeOrder?.orderV2?.number ?? null;
  };
  const pay = async (c, card, label) => {
    const page = await openForm(c);
    const pm = await fill(page, card);
    await page.close();
    const set = await setMethod(c, pm);
    say(`  the method set with ${label}: ${set.errors.length ? JSON.stringify(set.errors) : "yes"}`);
    return tryPlace(c, `placeOrder with ${label}`);
  };
  const byCart = async (c) => {
    const r = await gql("query($c: String!) { orderByCartId(cart_id: $c) { status order { number } } }", { c: c.id });
    say(`  orderByCartId: ${r.data?.orderByCartId?.status ?? JSON.stringify(r.errors)}`);
  };
  const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));

  // D-225: found, told once each, and never for an order, a refund or an open cart.
  const quoteOf = (c) => digits(db(`select entity_id from quote where customer_email = '${c.email}'`)[0][0]);
  const age = (c) => db(`update quote set updated_at = date_sub(updated_at, interval 20 minute) where entity_id = ${quoteOf(c)}`);
  const tell = async (label) => say(`  the job, ${label}: ${await php("crontab", '$om->get(\\Shubo\\StripeCompanion\\Cron\\TellLostPayments::class)->execute(); echo "ran";')}`);
  const mails = async (query) => {
    const r = await fetch(`http://127.0.0.1:8125/api/v1/search?query=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`Mailpit: ${r.status}`);
    return (await r.json()).messages;
  };
  const read = async (m) => (await (await fetch(`http://127.0.0.1:8125/api/v1/message/${m.ID}`)).json()).HTML;
  const toShop = (c) => mails(`subject:"A payment without an order" "${c.email}"`);
  const toShopper = (c) => mails(`to:${c.email}`);
  const told = async (c, shop, shopper, when) => {
    const [a, b] = [await toShop(c), await toShopper(c)];
    say(`  e-mails ${when}: to the shop ${a.length}, to the shopper ${b.length}: ${JSON.stringify([...a, ...b].map((m) => m.Subject))}`);
    one(a.length === shop && b.length === shopper, `${shop} to the shop and ${shopper} to the shopper`);
    return [a[0], b[0]];
  };
  const lost = async (c, when, status, shopTold) => {
    const r = await gql("query($c: String!) { orderPaymentByCartId(cart_id: $c) { status shop_told order_number client_secret } }", { c: c.id });
    const p = r.data?.orderPaymentByCartId;
    say(`  the query ${when}: ${p?.status}, shop told ${p?.shop_told}${r.errors.length ? `, ${r.errors.length} error(s)` : ""}`);
    one(p?.status === status && p.shop_told === shopTold && !p.client_secret, `the query answers ${status}, told ${shopTold}, no client secret`);
  };
  const outcomeRow = (c) => db(`select coalesce(outcome, 'again'), attempts, payment_id is not null, shop_told_at is not null from shubo_stripe_lost_payment where quote_id = ${quoteOf(c)}`)[0]?.join(" ") ?? "no row";
  const kept = (c) => {
    const number = db(`select reserved_order_id from quote where entity_id = ${quoteOf(c)}`)[0][0];
    say(`  the module's own rows of the payment: ${db(`select count(*) from stripe_payment_intents where order_increment_id = '${digits(number)}'`)[0][0]}`);
  };
  const allMail = async () => (await (await fetch("http://127.0.0.1:8125/api/v1/messages?limit=200")).json()).messages;
  const action = (value) => {
    execFileSync("cli/docker/magento", ["config:set", "payment/stripe_payments/payment_action", value], { cwd: magentoDir, stdio: "ignore" });
    execFileSync("cli/docker/magento", ["cache:flush"], { cwd: magentoDir, stdio: "ignore" });
  };

  // Stock Magento's sales@example.com counts as no address.
  execFileSync("cli/docker/magento", ["config:set", "trans_email/ident_sales/email", "sales@shop.test"], { cwd: magentoDir, stdio: "ignore" });
  execFileSync("cli/docker/magento", ["cache:flush"], { cwd: magentoDir, stdio: "ignore" });

  // PHP's process dies right after the charge: nothing of the module's runs, so its cart may stay open.
  await step("0 killed: charged, and the process dies: is the cart left open, and what does a second placeOrder do", async () => {
    const c = await cart();
    await fail(c, "killed");
    const page = await openForm(c);
    const pm = await fill(page, "4242424242424242");
    await page.close();
    const set = await setMethod(c, pm);
    if (set.errors.length) throw new Error("the method was refused");
    const answer = await tryPlace(c, "placeOrder, killed").catch((e) => `no answer (${e.name})`);
    say(`  the first placeOrder: ${answer}`);
    await fail(c, ""); // its removal can have been rolled back with the process
    const first = await ledger(c, "after the process died");
    const open = db(`select is_active from quote where entity_id = ${quoteOf(c)}`)[0][0] === "1";
    say(`  FACT the cart is left ${open ? "OPEN" : "closed"}; payments: ${first.mine.length}, kept ${first.taken}, orders ${first.orders.length}`);
    kept(c);
    one(first.taken === c.total && !first.orders.length, "charged once, and no order");
    if (open) await lost(c, "at once", "UNKNOWN", null);
    await wait(130);
    await lost(c, "two minutes later", "TAKEN_WITHOUT_ORDER", false);
    age(c);
    await tell("after the 15 minutes");
    await told(c, 1, 1, "after them");
    await lost(c, "after the e-mails", "TAKEN_WITHOUT_ORDER", true);
    await tell("again");
    await told(c, 1, 1, "after a second run");
    // What the storefront never sends: a second placeOrder on the same cart, to see what it would do.
    const second = await tryPlace(c, "a second placeOrder").catch((e) => `no answer (${e.name})`);
    await wait(10);
    const end = await ledger(c, "after the second placeOrder");
    say(`  FACT the second placeOrder: ${second ?? "refused"}; payments now ${end.mine.length} (were ${first.mine.length}), kept ${end.taken} (was ${first.taken}), orders ${end.orders.length}: ${end.taken > first.taken ? "CHARGED AGAIN" : "not charged again"}`);
  });

  for (const kind of ["refused", "crashed"]) {
    await step(`1 ${kind}: charged with no order: the shop and the shopper are told once`, async () => {
      const before = new Set((await allMail()).map((m) => m.ID));
      const c = await cart();
      await fail(c, kind);
      one((await pay(c, "4242424242424242", "a card")) === null, "no order number was answered");
      kept(c);
      await wait(70); // Stripe's search can be a minute behind
      await lost(c, "a minute later", "TAKEN_WITHOUT_ORDER", false);
      await tell("before the 15 minutes");
      await told(c, 0, 0, "before the 15 minutes");
      age(c);
      await tell("after them");
      const [shop, shopper] = await told(c, 1, 1, "after them");
      const [a, b] = [await read(shop), await read(shopper)];
      one(/dashboard\.stripe\.com\/test\/payments\/pi_/.test(a) && a.includes("A card was charged,") && a.includes("E2E Simple") && a.includes("1 Test Street"), "the shop's has the link, the line and the address");
      one(!/stripe|pi_/i.test(b) && b.includes("We took your payment, but no order was placed.") && b.includes("E2E Simple"), "the shopper's has the line and nothing of Stripe's");
      one(!/_secret_|pm_[A-Za-z0-9]|4242/.test(a + b) && !(a + b).includes(c.id), "neither has a secret, the card or the cart's ID");
      await lost(c, "after the e-mails", "TAKEN_WITHOUT_ORDER", true);
      await tell("again");
      await told(c, 1, 1, "after a second run");
      say(`  the row: ${outcomeRow(c)}`);
      const others = (await allMail()).filter((m) => !before.has(m.ID) && m.ID !== shop.ID && m.ID !== shopper.ID);
      say(`  FACT other e-mails sent meanwhile (the module's own?): ${JSON.stringify(others.map((m) => m.Subject.slice(0, 80)))}`);
      const end = await ledger(c, "at the end");
      one(end.taken === c.total && !end.refunds.length && !end.orders.length, "the money was not moved");
    });
  }

  await step("2 saved: Magento has the order, nobody is told", async () => {
    const c = await cart();
    await fail(c, "saved");
    await pay(c, "4242424242424242", "a card");
    age(c);
    await tell("with an order");
    await wait(5);
    one((await toShop(c)).length === 0, "the shop is told nothing");
    say(`  the row: ${outcomeRow(c)}`);
  });

  await step("3 refunded in Stripe before the e-mails: nobody is told", async () => {
    const c = await cart();
    await fail(c, "refused");
    await pay(c, "4242424242424242", "a card");
    const { mine } = await state(c, "charged");
    one(mine.length === 1, "one payment of this cart");
    const r = await fetch("https://api.stripe.com/v1/refunds", { method: "POST", headers: { Authorization: `Bearer ${sk}` }, body: new URLSearchParams({ payment_intent: mine[0].id }) });
    one(r.ok, "refunded by hand, as the shop would");
    age(c);
    await wait(70);
    await tell("after the refund");
    await told(c, 0, 0, "after the refund");
    say(`  the row: ${outcomeRow(c)}`);
  });

  await step("4 Authorize only: the amount is held", async () => {
    action("authorize");
    try {
      const c = await cart();
      await fail(c, "refused");
      one((await pay(c, "4242424242424242", "a card")) === null, "no order number was answered");
      await wait(70);
      await lost(c, "with the amount held", "HELD_WITHOUT_ORDER", false);
      age(c);
      await tell("with the amount held");
      const [shop, shopper] = await told(c, 1, 1, "with the amount held");
      one((await read(shop)).includes("cancel the payment in Stripe") && (await read(shopper)).includes("We reserved your payment"), "both say that it is reserved");
      one((await ledger(c, "at the end")).held === c.total, "the hold was not touched");
    } finally {
      action("authorize_capture");
    }
  });
} finally {
  execFileSync("cli/docker/compose", ["start", "cron"], { cwd: magentoDir, stdio: "ignore" });
  await browser.close();
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
}
say("\n== Steps");
for (const [name, r] of results) say(`${r.padEnd(7)} ${name}`);
process.exitCode = results.some(([, r]) => r === "FAILED") || results.length < 6 ? 1 : 0;
