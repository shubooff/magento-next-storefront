// THROWAWAY (#69): Shubo_StripeCompanion against Stripe's test mode, after #101's check: carts, orders and cards through GraphQL and a browser on shop.test:3000.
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

async function intents() {
  const page = await api(`payment_intents?limit=100&created[gte]=${started}&expand[]=data.latest_charge`);
  if (page.has_more) throw new Error("more than 100 payment intents in the run: the count would be wrong");
  return page.data;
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
  const mine = all.filter((p) => !c.before.has(p.id));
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
  const fresh = page.data.filter((e) => !delivered.has(e.id) && /^(charge|payment_intent|refund)\./.test(e.type)).reverse();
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
say("Every payment the Stripe account gets during a case counts as that case's: one made by hand meanwhile spoils its count.");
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

  // The types of the four places of the module's GraphQL the storefront uses, for its schema.graphql.
  await step("0 The types the storefront uses", async () => {
    const t = await must(`{ i: __type(name: "PaymentMethodInput") { inputFields { name type { ...T } } } p: __type(name: "StripePaymentsInput") { inputFields { name type { ...T } } }
      o: __type(name: "Order") { fields { name type { ...T } } } q: __type(name: "Query") { fields { name args { name type { ...T } } type { ...T } } } c: __type(name: "ModuleConfiguration") { fields { name type { ...T } } } }
      fragment T on __Type { kind name ofType { kind name ofType { kind name } } }`);
    const show = (x) => (x.kind === "NON_NULL" ? `${show(x.ofType)}!` : x.kind === "LIST" ? `[${show(x.ofType)}]` : x.name);
    const pick = (list, names) => list.filter((f) => names.includes(f.name)).map((f) => `${f.name}${f.args?.length ? `(${f.args.map((a) => `${a.name}: ${show(a.type)}`).join(", ")})` : ""}: ${show(f.type)}`).join(", ");
    say(`  PaymentMethodInput { ${pick(t.i.inputFields, ["stripe_payments"])} }`);
    say(`  StripePaymentsInput { ${pick(t.p.inputFields, ["payment_method"])} }`);
    say(`  Order { ${pick(t.o.fields, ["client_secret"])} }`);
    say(`  Query { ${pick(t.q.fields, ["getStripeConfiguration"])} }`);
    say(`  ModuleConfiguration { ${pick(t.c.fields, ["apiKey", "locale"])} }`);
  });

  // Magento's own cron would run the job beside these cases: it is started again for the last one.
  execFileSync("cli/docker/compose", ["stop", "cron"], { cwd: magentoDir, stdio: "ignore" });

  await step("1 A lost answer: the bank check finished with the companion's secret", async () => {
    const c = await cart();
    await payment(c, "before the order", "NO_PAYMENT");
    const r = await order("4000002760003184", c);
    await r.page.close();
    const secret = await payment(c, "after the order", "UNPAID");
    one(secret === r.secret, "the secret is the one placeOrder gave");
    const page = await openForm(c);
    await challenge(page, secret, "pass", "payment succeeded");
    await page.close();
    await payment(c, "paid, before the webhook", "RECEIVED");
    await deliver("of the payment");
    await payment(c, "after the webhook", "PAID");
    paidOnce(await state(c, "at the end"));
  });

  await step("2 A failed bank check, then another card on the same order through confirmPayment", async () => {
    const c = await cart();
    const r = await order("4000002760003184", c);
    await challenge(r.page, r.secret, "fail", "error");
    await r.page.close();
    const secret = await payment(c, "after the failed check", "UNPAID");
    const page = await openForm(c);
    await fill(page, "4242424242424242", { token: false });
    await page.evaluate((s) => window.confirmAgain(s), secret);
    await outcome(page, "payment succeeded");
    await page.close();
    await payment(c, "after the second card", "RECEIVED");
    await deliver("of both tries");
    paidOnce(await state(c, "at the end"));
  });

  await step("3 Canceled by core's cron: the companion cancels the payment, a late one is refused", async () => {
    const c = await cart();
    const r = await order("4000002760003184", c);
    db(`update sales_order set created_at = date_sub(created_at, interval 48 hour), updated_at = date_sub(updated_at, interval 48 hour) where increment_id = '${digits(r.number)}'`);
    say(`  core's cron: ${await php("crontab", '$om->get(\\Magento\\Sales\\Model\\CronJob\\CleanExpiredOrders::class)->execute(); echo "ran";')}`);
    say(`  the companion's job: ${await job()}`);
    one(row(r.number)?.[0] === "canceled", "its row says canceled");
    const before = await state(c, "canceled on both sides");
    one(before.orders[0]?.[1] === "canceled" && before.mine.every((p) => p.status === "canceled"), "order and payment are canceled");
    // A guest's order answers for a day, and this one was made two days old for core's cron.
    db(`update sales_order set created_at = date_add(created_at, interval 48 hour) where increment_id = '${digits(r.number)}'`);
    await payment(c, "of a canceled order", "CANCELED");
    const page = await openForm(c);
    await page.evaluate((s) => window.next(s), r.secret);
    await outcome(page, null);
    await page.close(); await r.page.close();
    await deliver("of the cancellation");
    const after = await state(c, "after the late try");
    one(after.orders[0]?.[1] === "canceled" && after.mine.every((p) => p.status === "canceled"), "nothing was paid and the order stays canceled");
  });

  await step("4 Paid, then canceled before the webhook: the companion leaves the payment", async () => {
    const c = await cart();
    const r = await order("4000002760003184", c);
    await challenge(r.page, r.secret, "pass", "payment succeeded");
    await r.page.close();
    say(`  canceled by hand: ${await cancelByHand(r.number)}`);
    say(`  the companion's job: ${await job()}`);
    one(row(r.number)?.[0] === "paid", "its row says paid");
    await payment(c, "of an order canceled and paid", "RECEIVED");
    await deliver("late");
    await payment(c, "after the late webhooks", "PAID");
    paidOnce(await state(c, "after the webhooks"));
  });

  await step("5 Without a working key: Magento cancels all the same, and the payment is canceled later", async () => {
    const c = await cart();
    const r = await order("4000002760003184", c);
    await r.page.close();
    // The stored key is spoiled and mended inside the database: it is never read here.
    const path = /^[\w/]+$/.exec(process.env.SK_PATH ?? "")?.[0];
    if (!path) throw new Error("no path of the secret key");
    const flush = () => execFileSync("cli/docker/magento", ["cache:flush"], { cwd: magentoDir, stdio: "ignore" });
    // Eight characters put before the ciphertext ("0:3:<ciphertext>"), so Magento cannot decrypt it: put before the whole
    // value they would leave it readable, because Magento takes the first part as a number.
    const spoil = () => { db(`update core_config_data set value = concat(substring_index(value, ':', 2), ':QUFBQUFB', substring(value, char_length(substring_index(value, ':', 2)) + 2)) where path = '${path}' and value like '%:%:%' and value not like '%:QUFBQUFB%'`); flush(); };
    const mend = () => { db(`update core_config_data set value = replace(value, ':QUFBQUFB', ':') where path = '${path}'`); flush(); };
    try {
      spoil();
      await payment(c, "without a working key", "UNKNOWN");
      say(`  canceled by hand: ${await cancelByHand(r.number)}`);
      say(`  the companion's job: ${await job()}`);
      say(`  its row: ${row(r.number)}`);
      one(row(r.number)?.[0] === "again" && Number(row(r.number)[1]) === 1, "one failed try, to be made again");
      one((await state(c, "the key spoiled")).orders[0]?.[1] === "canceled", "the order is canceled in Magento");
    } finally {
      mend();
    }
    db(`update shubo_stripe_cancellation c join sales_order o on o.entity_id = c.order_id set c.next_attempt_at = 0 where o.increment_id = '${digits(r.number)}'`);
    say(`  the job again: ${await job()}`);
    one(row(r.number)?.[0] === "canceled", "its row says canceled");
    one((await state(c, "at the end")).mine.every((p) => p.status === "canceled"), "the payment is canceled");
  });

  await step("6 The job runs in Magento's own cron", async () => {
    const found = await php("crontab", 'foreach ($om->get(\\Magento\\Cron\\Model\\ConfigInterface::class)->getJobs() as $g => $jobs) foreach ($jobs as $n => $j) if ($n === "shubo_stripe_cancel_payments") echo $g, " ", $j["schedule"];');
    say(`  registered: ${found}`);
    execFileSync("cli/docker/compose", ["start", "cron"], { cwd: magentoDir, stdio: "ignore" });
    let done = "0";
    const from = Math.floor(Date.now() / 1000);
    for (let i = 0; i < 40 && done === "0"; i += 1) {
      done = db(`select count(*) from cron_schedule where job_code = 'shubo_stripe_cancel_payments' and status = 'success' and finished_at >= from_unixtime(${from})`)[0][0];
      if (done === "0") await new Promise((ok) => setTimeout(ok, 5000));
    }
    one(done !== "0", "the cron container has run it");
  });
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
}
say("\n== Steps");
for (const [name, r] of results) say(`${r.padEnd(7)} ${name}`);
process.exitCode = results.some(([, r]) => r === "FAILED") || results.length < 7 ? 1 : 0;
