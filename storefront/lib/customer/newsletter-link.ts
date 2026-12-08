import "server-only";

import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";

import { MagentoGraphQLError } from "@/lib/magento/magento";
import { browserContext, requestStore } from "@/lib/session/context";

import { fetchConfirmNewsletter, fetchUnsubscribeNewsletter } from "./operations";
import type { CustomerAccess, NewsletterLink } from "./operations";

// The links in Magento's newsletter e-mails (spec 05 section 3, D-136):
// `/newsletter/subscriber/confirm/id/<id>/code/<code>/` and `…/unsubscribe/id/<id>/code/<code>/`,
// the path Magento's `Newsletter\Helper\Data` builds on the store's link URL, the storefront. Each is
// a GET route handler, as an e-mail link must be: the segments after the action are read by a strict
// schema, and the code, Magento's secret for that subscriber, is the link's signature. So the only
// change a request can make, a mail scanner's prefetch included, is the one the link is for, to the
// subscription it names; it signs no one in and reads no cookie. Then a 303 to a static page.

/**
 * A subscriber ID within GraphQL's Int (Magento's column is an unsigned int), and a code of letters
 * and digits (Magento's are 32).
 */
const NewsletterLinkSegments = z.tuple([
  z.literal("id"),
  z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .transform(Number)
    .refine((id) => id <= 2_147_483_647),
  z.literal("code"),
  z.string().regex(/^[A-Za-z0-9]{1,64}$/),
]);

/** The link's ID and code, or null for anything else (a query-string form included). */
export function parseNewsletterLink(
  segments: readonly string[] | undefined,
): NewsletterLink | null {
  const parsed = NewsletterLinkSegments.safeParse(segments ?? []);
  return parsed.success ? { id: parsed.data[1], code: parsed.data[3] } : null;
}

/** The static pages a newsletter link lands on (`app/[store]/(shop)/newsletter/`). */
export const NEWSLETTER_OUTCOME = {
  confirmed: "/newsletter/confirmed",
  unsubscribed: "/newsletter/unsubscribed",
  invalid: "/newsletter/link-invalid",
  failed: "/newsletter/link-failed",
} as const;

export type NewsletterOutcome = keyof typeof NEWSLETTER_OUTCOME;

function toOutcome(outcome: NewsletterOutcome): Response {
  // Relative, so the browser stays on the host it used; never cached, and the link's code is not
  // sent on as a referrer.
  return new Response(null, {
    status: 303,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      Location: NEWSLETTER_OUTCOME[outcome],
    },
  });
}

type LinkAction = {
  readonly call: (access: CustomerAccess, link: NewsletterLink) => Promise<void>;
  readonly done: NewsletterOutcome;
};

const ACTIONS = {
  confirm: { call: fetchConfirmNewsletter, done: "confirmed" },
  unsubscribe: { call: fetchUnsubscribeNewsletter, done: "unsubscribed" },
} as const satisfies Record<string, LinkAction>;

type LinkContext = { params: Promise<{ link?: string[] }> };

/**
 * The handlers of one of the two links. HEAD is its own handler: Next.js would otherwise answer it
 * by running GET, and link checkers and mail gateways send HEAD expecting it to change nothing. It
 * asks Magento nothing and answers where GET goes for a link of this shape that Magento takes.
 */
export function newsletterLinkRoute(action: keyof typeof ACTIONS) {
  const { call, done } = ACTIONS[action];
  async function HEAD(_request: Request, context: LinkContext): Promise<Response> {
    await connection();
    return toOutcome(parseNewsletterLink((await context.params).link) ? done : "invalid");
  }
  async function GET(_request: Request, context: LinkContext): Promise<Response> {
    await connection();
    const link = parseNewsletterLink((await context.params).link);
    if (!link) return toOutcome("invalid");
    try {
      const [store, browser] = await Promise.all([requestStore(), browserContext()]);
      await call({ store, browser }, link);
      return toOutcome(done);
    } catch (error) {
      unstable_rethrow(error);
      // Magento answers a wrong or outdated link (an unknown subscriber, another code, a
      // confirmation after unsubscribing) with `graphql-input`; anything else may pass.
      if (error instanceof MagentoGraphQLError && error.categories.includes("graphql-input")) {
        return toOutcome("invalid");
      }
      console.error("customer: a newsletter link failed", { action, error: String(error) });
      return toOutcome("failed");
    }
  }
  return { GET, HEAD };
}
