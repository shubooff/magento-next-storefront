// THROWAWAY (#101): the webhook endpoints of the owner's Stripe test account. "before" remembers the IDs
// that exist; "after" deletes only an endpoint this run made: its ID was not there before AND its URL is
// on this runner's own made-up hosts. The log is public: of an endpoint this run did not make it prints
// nothing but that it counts.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const OURS = new Set(["shop.test", "api.shop.test", "admin.shop.test"]);
const host = (url) => { try { return new URL(url).hostname; } catch { return "?"; } };
export const madeHere = (before, now) => now.filter((e) => !before.includes(e.id) && OURS.has(host(e.url)));

async function main([when, file]) {
  const sk = process.env.CHECK_SK;
  if (!/^sk_test_[A-Za-z0-9]+$/.test(sk ?? "")) throw new Error("not a test key");
  const call = async (path, method = "GET") => {
    const r = await fetch(`https://api.stripe.com/v1/${path}`, { method, headers: { Authorization: `Bearer ${sk}` }, signal: AbortSignal.timeout(30_000) });
    const json = await r.json();
    if (!r.ok) throw new Error(`Stripe API webhook_endpoints ${method}: ${r.status} ${json.error?.code ?? json.error?.type}`);
    return json;
  };
  const list = async () => {
    const page = await call("webhook_endpoints?limit=100");
    if (page.has_more) throw new Error("more than 100 webhook endpoints: not touched");
    return page.data;
  };
  const now = await list();
  console.log(`webhook endpoints ${when}: ${now.length}`);
  if (when === "list") return now.filter((e) => OURS.has(host(e.url))).forEach((e) => console.log(`  this shop's: ${e.url} ${e.status}, ${e.enabled_events.length} events`));
  if (when === "before") return writeFileSync(file, JSON.stringify(now.map((e) => e.id)));
  const made = madeHere(JSON.parse(readFileSync(file, "utf8")), now);
  for (const e of made) {
    console.log(`  made by this run: host ${host(e.url)}, path ${new URL(e.url).pathname}, status ${e.status}, ${e.enabled_events.length} events, API version ${e.api_version}`);
    await call(`webhook_endpoints/${e.id}`, "DELETE");
  }
  console.log(`  deleted ${made.length}; left ${(await list()).length}`);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
