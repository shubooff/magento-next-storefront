"use server";

import { unstable_rethrow } from "next/navigation";

import { MagentoGraphQLError } from "@/lib/magento/magento";
import { isHuman } from "@/lib/platform/bot-check";
import { browserContext, requestStore } from "@/lib/session/context";

import { contactSchema } from "./input";
import { fetchContactUs } from "./operations";
import type { ContactResult } from "./types";

// The contact form's Server Action (spec 05 section 7; D-138). It parses its input with a strict
// schema, runs the bot check (spec 05 section 3), and sends the message with Magento's `contactUs`.
// It reads no session and names no customer: the message is the visitor's, whoever is signed in.
// Nothing here is cached (spec 00 rule 1).

export async function sendContactMessage(input: unknown): Promise<ContactResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => String(issue.path[0] ?? ""));
    return { ok: false, reason: "invalid", fields: [...new Set(fields)].filter(Boolean) };
  }
  const { name, email, telephone, message } = parsed.data;
  if (!(await isHuman("sendContactMessage"))) return { ok: false, reason: "bot" };
  try {
    const [store, browser] = await Promise.all([requestStore(), browserContext()]);
    await fetchContactUs(
      { store, browser },
      { name, email, telephone: telephone || null, message },
    );
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    // Magento's refusals are in the store's language, so the form shows them as they are: a store
    // whose contact form is off, an address its validator does not take, a mail it could not send.
    const refusal = isInputRefusal(error) ? error.errors[0]?.message : undefined;
    if (refusal) return { ok: false, reason: "refused", message: refusal };
    console.error("contact: the message could not be sent", { error: String(error) });
    return { ok: false, reason: "unavailable" };
  }
}

function isInputRefusal(error: unknown): error is MagentoGraphQLError {
  return (
    error instanceof MagentoGraphQLError &&
    error.categories.length > 0 &&
    error.categories.every((category) => category === "graphql-input")
  );
}
