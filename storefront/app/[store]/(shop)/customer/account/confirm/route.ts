import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { emailSchema } from "@/lib/customer/input";
import { MagentoGraphQLError } from "@/lib/magento/magento";
import { fetchConfirmEmail } from "@/lib/customer/operations";
import { browserContext, requestStore } from "@/lib/session/context";

// Magento's account confirmation link (spec 05 section 3, E-mail links): `confirmEmail` with the
// link's `email` and `key`, then sign-in, which says whether it worked. Magento's link also carries
// `id` and `back_url`, which are not used. A GET that changes data, as an e-mail link must: the query
// is checked by a strict schema and the key is Magento's own secret for that account, so the only
// change a request can make, a mail scanner's prefetch included, is the confirmation the link is
// for; it signs no one in (spec 00 rule 13).

/** Magento 2.4.9's answer for a key whose account is already active (`AccountManagement`). */
const ALREADY_ACTIVE = /already active/i;

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

const ConfirmLink = z.strictObject({
  email: emailSchema,
  key: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9]+$/),
});

function toSignIn(confirmed: boolean): Response {
  // Relative, so the browser stays on the host it used (under `next start`, request.url carries the
  // server's own host).
  return new Response(null, {
    status: 303,
    headers: { ...NO_STORE, Location: `/sign-in?confirmed=${confirmed ? "1" : "0"}` },
  });
}

function parseLink(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  return ConfirmLink.safeParse({
    email: query.get("email") ?? "",
    key: query.get("key") ?? "",
  });
}

// Its own handler: Next.js would otherwise answer HEAD by running GET, and link checkers and mail
// gateways send HEAD expecting it to change nothing (D-136). It asks Magento nothing and answers
// where GET goes for a link of this shape that Magento takes.
export async function HEAD(request: NextRequest): Promise<Response> {
  await connection();
  return toSignIn(parseLink(request).success);
}

export async function GET(request: NextRequest): Promise<Response> {
  await connection();
  const parsed = parseLink(request);
  if (!parsed.success) return toSignIn(false);
  const { email, key } = parsed.data;
  try {
    const [store, browser] = await Promise.all([requestStore(), browserContext()]);
    await fetchConfirmEmail({ store, browser }, email, key);
    return toSignIn(true);
  } catch (error) {
    unstable_rethrow(error);
    // A second click, or a mail scanner that opened the link first: the account is confirmed.
    if (
      error instanceof MagentoGraphQLError &&
      error.errors.some((entry) => ALREADY_ACTIVE.test(entry.message))
    ) {
      return toSignIn(true);
    }
    // Magento refuses a key it does not know with `graphql-input`; sign-in then says the link no
    // longer works.
    console.error("customer: the confirmation link failed", { error: String(error) });
    return toSignIn(false);
  }
}
