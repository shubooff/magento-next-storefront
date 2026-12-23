// THROWAWAY (#74): what Stripe has for the orders the shop's checkout placed, beside their totals in
// Magento. Prints order numbers, counts, amounts and states; no ID, no secret.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const [log, since] = process.argv.slice(2);
const names = ["refused, then another card", "saved, then an error", "total changed", "held", "held after a failed check"];
const found = [...readFileSync(log, "utf8").matchAll(/REAL ([^:\n]+): order (\d+)/g)].map((m) => [m[1], m[2]]);
const get = async (path) => {
  const r = await fetch(`https://api.stripe.com/v1/${path}?limit=100&created[gte]=${Number(since)}`, { headers: { Authorization: `Bearer ${process.env.CHECK_SK}` } });
  if (!r.ok) throw new Error(`Stripe API: ${r.status}`);
  const page = await r.json();
  if (page.has_more) throw new Error("more than 100 in the run");
  return page.data;
};
// Only this run's payments, by its order numbers (run.sh): the account is staging's too.
const intents = (await get("payment_intents")).filter((p) => /^(0009\d{5})?$/.test(String(p.metadata?.["Order #"] ?? "")));
const charges = await get("charges");
const env = { ...process.env };
delete env.CHECK_SK;
const total = (number) => Math.round(Number(execFileSync("cli/docker/db", ["-N", "-e", `select grand_total from sales_order where increment_id = '${number}'`], { cwd: "../magento", encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] }).trim()) * 100);
const tellAll = (list) => list.map((p) => {
  const mine = charges.filter((c) => c.payment_intent === p.id && c.status === "succeeded");
  return `${p.status} (captured ${mine.reduce((s, c) => s + c.amount_captured, 0)}, refunded ${mine.reduce((s, c) => s + c.amount_refunded, 0)}, held ${p.status === "requires_capture" ? p.amount_capturable : 0})`;
}).join("; ");
let wrong = 0;
for (const name of names) {
  const number = found.find(([n]) => n === name)?.[1];
  if (!number) { console.log(`NOT OK: ${name}: no order`); wrong += 1; continue; }
  const mine = intents.filter((p) => String(p.metadata?.["Order #"] ?? "") === number);
  const kept = mine.reduce((sum, p) => sum + (p.status === "requires_capture" ? p.amount_capturable : 0) + charges.filter((c) => c.payment_intent === p.id && c.status === "succeeded" && c.captured).reduce((s, c) => s + c.amount_captured - c.amount_refunded, 0), 0);
  const ok = kept === total(number);
  console.log(`${ok ? "ok" : "NOT OK"}: ${name}: order ${number} of ${total(number)}: kept or held ${kept}; payments: ${tellAll(mine)}`);
  if (!ok) wrong += 1;
}
const stray = intents.filter((p) => !found.some(([, n]) => n === String(p.metadata?.["Order #"] ?? "")));
console.log(`payments of no order named above (the crash's is one): ${stray.length}: ${tellAll(stray)}`);
process.exitCode = wrong ? 1 : 0;
