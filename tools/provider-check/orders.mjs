// THROWAWAY (#716): what Stripe has for the orders the shop's checkout placed. Prints order numbers,
// counts and states; no ID, no secret.
import { readFileSync } from "node:fs";
const [log, since] = process.argv.slice(2);
const numbers = [...readFileSync(log, "utf8").matchAll(/REAL ([^:\n]+): order (\d+)/g)].map((m) => [m[1], m[2]]);
const r = await fetch(`https://api.stripe.com/v1/payment_intents?limit=100&created[gte]=${Number(since)}`, { headers: { Authorization: `Bearer ${process.env.CHECK_SK}` } });
if (!r.ok) throw new Error(`Stripe API: ${r.status}`);
// Only this run's payments, by its order numbers (run.sh): the account is staging's too.
const intents = (await r.json()).data.filter((p) => /^(0009\d{5})?$/.test(String(p.metadata?.["Order #"] ?? "")));
let wrong = numbers.length === 3 ? 0 : 1;
for (const [name, number] of numbers) {
  const mine = intents.filter((p) => String(p.metadata?.["Order #"] ?? "") === number);
  const paid = mine.filter((p) => p.status === "succeeded");
  const ok = paid.length === 1 && paid[0].amount_received === paid[0].amount;
  console.log(`${ok ? "ok" : "NOT OK"}: ${name}: order ${number}: ${mine.length} payment(s) at Stripe, ${paid.length} paid`);
  if (!ok) wrong += 1;
}
const stray = intents.filter((p) => p.status === "succeeded" && !numbers.some(([, n]) => n === String(p.metadata?.["Order #"] ?? "")));
console.log(`${stray.length === 0 ? "ok" : "NOT OK"}: paid payments of no order named above: ${stray.length}`);
process.exitCode = wrong || stray.length ? 1 : 0;
