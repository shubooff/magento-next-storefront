// THROWAWAY (#101, P6-14): carts, orders and cards through GraphQL and a browser on shop.test:3000.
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
async function fill(page, card) {
  let number = await inFrames(page, 'input[name="number"]', 8000);
  if (!number) { await (await inFrames(page, '[data-value="card"], #card-tab', 5000))?.click(); number = await inFrames(page, 'input[name="number"]', 8000); }
  if (!number) throw new Error("no card number field");
  await number.pressSequentially(card);
  await (await inFrames(page, 'input[name="expiry"]')).pressSequentially("1234");
  await (await inFrames(page, 'input[name="cvc"]')).pressSequentially("123");
  const zip = await inFrames(page, 'input[name="postalCode"]', 1500);
  if (zip) await zip.fill("78701");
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

try {
  await step("Configuration query", async () => {
    config = (await must(`{ getStripeConfiguration { apiKey locale appInfo { name version } options { betas } elementsOptions } }`)).getStripeConfiguration;
    say(`  apiKey is a test key: ${/^pk_test_/.test(config.apiKey ?? "")}, locale ${config.locale}, betas ${JSON.stringify(config.options?.betas)}, elementsOptions ${JSON.stringify(config.elementsOptions)?.slice(0, 600)}`);
    if (!/^pk_test_/.test(config.apiKey ?? "")) throw new Error("no test key from Magento");
    const a = await must(`{ storeConfig { is_checkout_agreements_enabled } checkoutAgreements { name mode } }`);
    say(`  agreements: ${JSON.stringify(a)}`);
    // The module's own operations, by name, argument and type: which of them a headless checkout can use.
    const t = await must(`{ m: __type(name: "Mutation") { ...F } q: __type(name: "Query") { ...F } }
      fragment F on __Type { fields { name args { name type { ...T } } type { ...T } } }
      fragment T on __Type { name kind ofType { name kind ofType { name } } }`);
    const type = (x) => x?.name ?? x?.ofType?.name ?? x?.ofType?.ofType?.name;
    for (const f of [...t.m.fields, ...t.q.fields])
      if (/^(restoreQuote|updateCart|getRequiresAction|getCheckoutPaymentMethods|listStripePaymentMethods|deleteStripePaymentMethod)$/.test(f.name))
        say(`  ${f.name}(${f.args.map((a) => `${a.name}: ${type(a.type)}`).join(", ")}): ${type(f.type)}`);
  });
  if (config) {
    let c;
    // Passed before: 1, 2, 3, 5, 6 (run 51077836266); 4, 8, 10 (run 51079778464).
    // Code run inside Magento, in one of its areas; an exception is told by its message and the methods it came through.
    const phpArgs = (area, code, env) => ["exec", "-T", ...Object.keys(env).flatMap((k) => ["-e", k]), "php", "php", "-d", "memory_limit=-1", "-r",
      `require "app/bootstrap.php"; $om = \\Magento\\Framework\\App\\Bootstrap::create(BP, $_SERVER)->getObjectManager();
      $om->get(\\Magento\\Framework\\App\\State::class)->setAreaCode("${area}");
      $om->configure($om->get(\\Magento\\Framework\\ObjectManager\\ConfigLoaderInterface::class)->load("${area}"));
      try { ${code} } catch (\\Throwable $e) {
        echo "refused: ", $e->getMessage(); $p = $e;
        while ($p) { echo " <", get_class($p), " in ", basename($p->getFile()), ":", $p->getLine(), ">"; foreach (array_slice($p->getTrace(), 0, 9) as $t) echo " < ", ($t["class"] ?? ""), "::", $t["function"]; $p = $p->getPrevious(); }
      }`];
    const php = async (area, code, env = {}) =>
      (await promisify(execFile)("cli/docker/compose", phpArgs(area, code, env), { cwd: magentoDir, env: { ...process.env, ...env } })).stdout.trim().slice(0, 1800);
    const cli = async (...args) => {
      try { return (await promisify(execFile)("cli/docker/magento", args, { cwd: magentoDir })).stdout.trim().slice(0, 600); }
      catch (e) { return `FAILED: ${`${e.stdout ?? ""} ${e.stderr ?? ""}`.trim().replace(/\s+/g, " ").slice(0, 600)}`; }
    };
    const digits = (x) => { if (!/^\d+$/.test(String(x))) throw new Error("unexpected order number"); return x; };
    const held = (number) => ({
      reserved: db("select coalesce(sum(quantity),0) from inventory_reservation where sku = 'E2E-SIMPLE'")[0][0],
      couponUsed: db("select times_used from salesrule_coupon where code = 'WELCOME10'")[0]?.[0],
      order: number ? db(`select state from sales_order where increment_id = '${digits(number)}'`)[0]?.[0] : undefined,
    });
    // Coupon use is counted by a queue consumer, so it is run before the count is read.
    const consumers = () => cli("queue:consumers:start", "sales.rule.update.coupon.usage", "--max-messages=20", "--single-thread");
    const age = (number, hours) => db(`update sales_order set created_at = date_sub(created_at, interval ${Number(hours)} hour), updated_at = date_sub(updated_at, interval ${Number(hours)} hour) where increment_id = '${digits(number)}'`);
    const coreCron = () => php("crontab", '$om->get(\\Magento\\Sales\\Model\\CronJob\\CleanExpiredOrders::class)->execute(); echo "ran";');
    const refunds = async (mine) => (await api(`refunds?limit=20&payment_intent=${mine[0].id}`)).data.map((x) => `${x.status} ${x.amount}`);

    await step("9 Unpaid order: the module's command, then a late payment", async () => {
      await consumers();
      say(`  before: ${JSON.stringify(held())}`);
      c = await cart({ coupon: "WELCOME10" });
      const r = await order("4000002760003184", c);
      await consumers();
      say(`  unpaid: ${JSON.stringify(held(r.number))}`);
      age(r.number, 3);
      say(`  command, ages 120 to 600 minutes: ${await cli("stripe:cron:cancel-abandoned-payments", "120", "600")}`);
      await consumers();
      const { orders } = await state(c, "after the command");
      say(`  held: ${JSON.stringify(held(r.number))}`);
      await deliver("of the end");
      const page = await openForm(c);
      const pm = await fill(page, "4242424242424242");
      await page.evaluate(([x, p]) => window.payAgain(x, p), [r.secret, pm]);
      await outcome(page, null);
      await deliver("of the late payment");
      await consumers();
      const late = await state(c, "after a late payment");
      say(`  held: ${JSON.stringify(held(r.number))}; the command had made it ${orders[0]?.[1]}; now ${late.orders[0]?.[1]}, paid at Stripe: ${late.mine.some((p) => p.status === "succeeded")}, refunds ${JSON.stringify(await refunds(late.mine))}`);
      await r.page.close(); await page.close();
    });
    await step("10 again: stock and coupon when core cancels, and when a late payment revives the order", async () => {
      await consumers();
      say(`  before: ${JSON.stringify(held())}`);
      c = await cart({ coupon: "WELCOME10" });
      const r = await order("4000002760003184", c);
      await consumers();
      say(`  unpaid: ${JSON.stringify(held(r.number))}`);
      age(r.number, 48);
      say(`  core's cron: ${await coreCron()}`);
      await consumers();
      say(`  canceled: ${JSON.stringify(held(r.number))}`);
      const page = await openForm(c);
      await challenge(page, r.secret, "pass", null);
      await deliver("of the late payment");
      await consumers();
      await state(c, "after the late payment");
      say(`  after it: ${JSON.stringify(held(r.number))}`);
      await r.page.close(); await page.close();
    });
    for (const [name, end] of [
      ["the module's command", () => cli("stripe:cron:cancel-abandoned-payments", "120", "600")],
      ["core's cron after the lifetime", coreCron],
    ])
      await step(`13 Paid with 3-D Secure, webhook lost, then ${name}`, async () => {
        c = await cart();
        const r = await order("4000002760003184", c);
        await challenge(r.page, r.secret, "pass", "payment succeeded");
        const guest = await gql("query($t: String!) { guestOrderByToken(input: { token: $t }) { status } }", { t: r.token });
        say(`  what the shopper's order says: ${guest.data?.guestOrderByToken?.status} ${JSON.stringify(guest.errors)}`);
        age(r.number, name.startsWith("core") ? 48 : 3);
        say(`  ${name}: ${await end()}`);
        const { orders, mine } = await state(c, "after it, still no webhook");
        const refunded = await refunds(mine);
        say(`  refunds: ${JSON.stringify(refunded)}`);
        const canceledUnrefunded = orders[0]?.[1] === "canceled" && !refunded.length;
        await deliver("late");
        await state(c, "after the late webhooks");
        await r.page.close();
        if (canceledUnrefunded) throw new Error("a PAID order was canceled and the money kept until the webhook came");
      });
    await step("14 A lost webhook fetched by the module's command", async () => {
      c = await cart();
      const r = await order("4000002760003184", c);
      await challenge(r.page, r.secret, "pass", "payment succeeded");
      await r.page.close();
      await new Promise((ok) => setTimeout(ok, 4000));
      const day = (d) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
      say(`  stripe:webhooks:process-events-date-range --help: ${(await cli("stripe:webhooks:process-events-date-range", "--help")).replace(/\s+/g, " ").slice(0, 400)}`);
      say(`  run: ${(await cli("stripe:webhooks:process-events-date-range", day(0), day(1))).replace(/\s+/g, " ").slice(0, 300)}`);
      await state(c, "after it");
      await deliver("late");
    });
    async function paidOrder() {
      c = await cart();
      const r = await order("4242424242424242", c);
      await r.page.close();
      return r;
    }
    // The way the admin refunds online: a credit memo made from the invoice, refunded.
    const refund = (number, offline) => php("adminhtml",
      `$o = $om->create(\\Magento\\Sales\\Model\\Order::class)->loadByIncrementId(getenv("ORDER")); $i = $o->getInvoiceCollection()->getFirstItem(); $i = $om->get(\\Magento\\Sales\\Api\\InvoiceRepositoryInterface::class)->get($i->getId());
      $m = $om->get(\\Magento\\Sales\\Model\\Order\\CreditmemoFactory::class)->createByInvoice($i); $m->setInvoice($i);
      $om->get(\\Magento\\Sales\\Api\\CreditmemoManagementInterface::class)->refund($m, ${offline ? "true" : "false"}); echo "refunded";`, { ORDER: String(digits(number)) });
    await step("11 Refund from the admin's code, twice at once", async () => {
      const { number } = await paidOrder();
      const both = await Promise.all([refund(number, false), refund(number, false)]);
      say(`  A: ${both[0]}\n  B: ${both[1]}`);
      await deliver("of the refund");
      const { mine } = await state(c, "after");
      const got = await refunds(mine);
      const memos = db(`select count(*) from sales_creditmemo m join sales_order o on o.entity_id = m.order_id where o.increment_id = '${digits(number)}'`)[0][0];
      say(`  refunds at Stripe: ${JSON.stringify(got)}, credit memos ${memos}`);
      if (got.length !== 1 || memos !== "1") throw new Error("not exactly one refund and one credit memo");
    });
    // The refund API and Magento's cancellation both failed in run 51079778464: on a Stripe order, and on one
    // paid by bank transfer and invoiced by hand, which no code of Stripe's took part in paying.
    async function offlinePaid() {
      c = await cart();
      await must(`mutation($c: String!) { setPaymentMethodOnCart(input: { cart_id: $c, payment_method: { code: "banktransfer" } }) { cart { id } } }`, { c: c.id });
      const number = (await must(`mutation($c: String!) { placeOrder(input: { cart_id: $c }) { orderV2 { number } } }`, { c: c.id })).placeOrder.orderV2.number;
      say(`  bank transfer order ${number}: ${await php("adminhtml", `$o = $om->create(\\Magento\\Sales\\Model\\Order::class)->loadByIncrementId(getenv("ORDER")); $i = $om->get(\\Magento\\Sales\\Model\\Service\\InvoiceService::class)->prepareInvoice($o); $i->register(); $i->pay(); $om->create(\\Magento\\Framework\\DB\\Transaction::class)->addObject($i)->addObject($i->getOrder())->save(); echo "invoiced";`, { ORDER: String(digits(number)) })}`);
      return { number };
    }
    const viaApi = (number, online) => php("adminhtml",
      `$o = $om->create(\\Magento\\Sales\\Model\\Order::class)->loadByIncrementId(getenv("ORDER")); $om->get(\\Magento\\Sales\\Api\\RefundInvoiceInterface::class)->execute((int) $o->getInvoiceCollection()->getFirstItem()->getId(), [], ${online}); echo "refunded";`, { ORDER: String(digits(number)) });
    const viaCancel = (number) => php("graphql",
      `$o = $om->create(\\Magento\\Sales\\Model\\Order::class)->loadByIncrementId(getenv("ORDER")); $o = $om->get(\\Magento\\Sales\\Api\\OrderRepositoryInterface::class)->get($o->getId()); $om->get(\\Magento\\OrderCancellation\\Model\\CancelOrder::class)->execute($o, "Other"); echo "canceled";`, { ORDER: String(digits(number)) });
    await step("15 Refund API and Magento's cancellation: Stripe order against bank transfer", async () => {
      for (const [name, pay, online] of [["bank transfer", offlinePaid, "false"], ["Stripe", paidOrder, "true"]]) {
        say(`  ${name}, refund API: ${await viaApi((await pay()).number, online)}`);
        say(`  ${name}, cancellation: ${await viaCancel((await pay()).number)}`);
        await state(c, `${name}, after the cancellation`);
      }
    });
    await step("12 A guest's cancellation of a paid order, confirmed twice at once (#71)", async () => {
      await cli("config:set", "sales/cancellation/enabled", "1");
      await cli("cache:flush");
      const { number, token } = await paidOrder();
      const { storeConfig } = await must("{ storeConfig { order_cancellation_enabled order_cancellation_reasons { description } } }");
      const asked = await gql(`mutation($t: String!, $r: String!) { requestGuestOrderCancel(input: { token: $t, reason: $r }) { errorV2 { code message } } }`, { t: token, r: storeConfig.order_cancellation_reasons[0].description });
      say(`  enabled ${storeConfig.order_cancellation_enabled}; asked: ${JSON.stringify(asked.data?.requestGuestOrderCancel)} ${JSON.stringify(asked.errors)}`);
      const [table] = db("select table_name from information_schema.columns where table_schema = database() and column_name = 'confirmation_key' limit 1")[0] ?? [];
      const row = db(`select k.order_id, k.confirmation_key from ${table} k join sales_order o on o.entity_id = k.order_id where o.increment_id = '${digits(number)}'`)[0];
      if (!row) throw new Error("no confirmation key was stored");
      const confirm = () => gql(`mutation($o: ID!, $k: String!) { confirmCancelOrder(input: { order_id: $o, confirmation_key: $k }) { errorV2 { code message } order { status } } }`, { o: Buffer.from(row[0]).toString("base64"), k: row[1] });
      const both = await Promise.all([confirm(), confirm()]);
      both.forEach((x, i) => say(`  confirm ${"AB"[i]}: ${JSON.stringify(x.data?.confirmCancelOrder)} ${JSON.stringify(x.errors)}`));
      await deliver("of the cancellation");
      const { mine } = await state(c, "after");
      const got = await refunds(mine);
      say(`  refunds at Stripe: ${JSON.stringify(got)}`);
      if (got.length !== 1) throw new Error("not exactly one refund");
    });
    await step("16 A signed-in customer: can the payment be resumed without the client secret", async () => {
      const email = `provider-check-${started}-customer@example.com`;
      const password = `Aa1-${started}-check`;
      await must(`mutation($e: String!, $p: String!) { createCustomerV2(input: { firstname: "Test", lastname: "Shopper", email: $e, password: $p }) { customer { email } } }`, { e: email, p: password });
      const token = (await must(`mutation($e: String!, $p: String!) { generateCustomerToken(email: $e, password: $p) { token } }`, { e: email, p: password })).generateCustomerToken.token;
      c = await cart();
      const own = await gql(`mutation($c: String!) { assignCustomerToGuestCart(cart_id: $c) { id } }`, { c: c.id }, token);
      if (own.errors.length) throw new Error(own.errors.join(" | "));
      const page = await openForm(c);
      const pm = await fill(page, "4000002760003184");
      const id = own.data.assignCustomerToGuestCart.id;
      const set = await gql(`mutation($c: String!, $p: PaymentMethodInput!) { setPaymentMethodOnCart(input: { cart_id: $c, payment_method: $p }) { cart { id } } }`, { c: id, p: { code: "stripe_payments", stripe_payments: { payment_method: pm, save_payment_method: true } } }, token);
      const placed = await gql(`mutation($c: String!) { placeOrder(input: { cart_id: $c }) { errors { message } orderV2 { number } order { client_secret } } }`, { c: id }, token);
      say(`  set ${JSON.stringify(set.errors)}; order ${placed.data?.placeOrder?.orderV2?.number}, client secret ${placed.data?.placeOrder?.order?.client_secret ? "yes" : "no"} ${JSON.stringify(placed.errors)}`);
      const again = await gql("{ getRequiresAction }", {}, token);
      say(`  getRequiresAction with the customer's token: ${again.data?.getRequiresAction ? "a value" : "nothing"} ${JSON.stringify(again.errors)}`);
      await challenge(page, placed.data?.placeOrder?.order?.client_secret, "pass", "payment succeeded");
      await deliver("delivered");
      const cards = await gql("mutation { listStripePaymentMethods { type brand } }", {}, token);
      say(`  the module's saved cards: ${JSON.stringify(cards.data)} ${JSON.stringify(cards.errors)}`);
      const vault = await gql("{ customerPaymentTokens { items { payment_method_code type } } }", {}, token);
      say(`  core's customerPaymentTokens: ${JSON.stringify(vault.data)} ${JSON.stringify(vault.errors)}`);
      await page.close();
    });
    await step("17 The webhook's address: chosen by hand, and with the automatic set-up off", async () => {
      // Only this run's own endpoints are described; of any other only that it counts.
      const endpoints = async (when) => {
        const all = (await api("webhook_endpoints?limit=100")).data;
        const ours = all.map((e) => new URL(e.url)).filter((u) => /^(api\.|admin\.)?shop\.test$/.test(u.hostname));
        say(`  ${when}: ${all.length} endpoint(s), this run's: ${ours.map((u) => `${u.protocol}//${u.host}${u.pathname}`).join(", ") || "none"}`);
      };
      await endpoints("now");
      // The command asks which URL to use: first only its list, then the entry on the storefront's host.
      const ask = (input) => {
        try { return execFileSync("cli/docker/compose", ["exec", "-T", "php", "php", "bin/magento", "stripe:webhooks:configure", "--interactive"], { cwd: magentoDir, input, encoding: "utf8", timeout: 120_000, stdio: ["pipe", "pipe", "pipe"] }); }
        catch (e) { return `${e.stdout ?? ""}\n(ended with an error) ${(e.stderr ?? "").slice(0, 300)}`; }
      };
      const shown = ask("");
      say(shown.split("\n").filter((l) => l.trim()).slice(0, 25).map((l) => `  | ${l.slice(0, 200)}`).join("\n"));
      const entry = /\[\s*(\d+)\s*\]\s*https?:\/\/shop\.test/.exec(shown);
      if (entry) say(ask(`${entry[1]}\n`).split("\n").filter((l) => l.trim()).slice(-6).map((l) => `  > ${l.slice(0, 200)}`).join("\n"));
      else say("  the list offers no address on the storefront's host");
      await endpoints("after choosing");
      say(`  automatic set-up off: ${await cli("config:set", "payment/stripe_payments_advanced_configuration/automatic_webhooks_configuration", "0")}`);
      await cli("cache:flush");
      await cli("cron:run", "--group=stripe_payments");
      await endpoints("after the module's cron group ran with it off");
    });
    await step("Hosts the form asked for", async () => { for (const h of [...hosts.keys()].sort()) say(`  ${h}`); });
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
}
say("\n== Steps");
for (const [name, r] of results) say(`${r.padEnd(7)} ${name}`);
process.exitCode = results.some(([, r]) => r === "FAILED") ? 1 : 0;
