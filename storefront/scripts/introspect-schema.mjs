// The GraphQL schema a running Magento answers, for `pnpm schema:pull` and `pnpm schema:diff`
// (spec 01, section 2). Local or staging, never production, where introspection is off.

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildClientSchema, getIntrospectionQuery } from "graphql";

const ENV_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env.local");
const DEFAULT_URL = "http://api.shop.test:8180/graphql";

/** MAGENTO_GRAPHQL_URL and ORIGIN_SECRET, from the environment or else from .env.local. */
export function magentoFromEnv() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  return {
    url: process.env.MAGENTO_GRAPHQL_URL || DEFAULT_URL,
    secret: process.env.ORIGIN_SECRET || undefined,
  };
}

/** Asks `url` for its schema. The secret is sent, never printed. Throws when there is no answer. */
export async function introspectSchema({ url, secret }) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Store: "default",
        ...(secret && { "X-Origin-Secret": secret }),
      },
      body: JSON.stringify({ query: getIntrospectionQuery({ descriptions: true }) }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new Error(`cannot reach ${url}: ${error.cause?.code ?? error.message}`, { cause: error });
  }
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
  const body = await response.json().catch(() => null);
  if (!body) throw new Error(`${url} answered something other than JSON`);
  if (body.errors?.length) {
    throw new Error(`${url} answered with errors: ${body.errors.map((e) => e.message).join("; ")}`);
  }
  return buildClientSchema(body.data);
}
