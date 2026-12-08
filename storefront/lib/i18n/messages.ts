import "server-only";

import { CLIENT_NAMESPACES, createTranslator } from "@/lib/i18n/translate";
import type { ClientMessages, Messages, Translate } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

// The message catalogues (spec 03, section 8; D-129). A catalogue for another language has the same
// shape as English, which is also the fallback. Server-only: every catalogue is imported here, so a
// client module importing this file would put all of them into the browser. Client components use
// `useTranslator()` (components/shell/locale-provider.tsx), whose messages the root layout passes
// from `clientMessages()`; the editor's client components import `messages/en` themselves.

export type {
  ClientMessageKey,
  ClientMessages,
  ClientTranslate,
  MessageKey,
  Messages,
  MessageValues,
  Translate,
} from "@/lib/i18n/translate";
export { FALLBACK_LOCALE } from "@/lib/i18n/translate";

// Keys are lower-case BCP 47 tags (a language, or a language and region); lookups lower-case too.
const CATALOGUES: Readonly<Record<string, Messages>> = lowerCaseKeys({ en });

function lowerCaseKeys(catalogues: Record<string, Messages>): Record<string, Messages> {
  return Object.fromEntries(Object.entries(catalogues).map(([k, v]) => [k.toLowerCase(), v]));
}

/** The catalogue for a BCP 47 locale: the exact tag, then its language, then English. */
export function messagesFor(locale: string): Messages {
  const tag = locale.toLowerCase();
  const language = tag.split("-")[0] ?? "";
  if (Object.hasOwn(CATALOGUES, tag)) return CATALOGUES[tag]!;
  if (Object.hasOwn(CATALOGUES, language)) return CATALOGUES[language]!;
  return en;
}

/**
 * `t()` for a store's locale. A key missing from that catalogue falls back to English; a
 * placeholder without a value stays as written.
 */
export function translator(locale: string): Translate {
  return createTranslator(messagesFor(locale), en);
}

/** `fallback` with every message `messages` has put over it, at any depth. */
function overlay(fallback: object, messages: object): object {
  const out: Record<string, unknown> = { ...fallback };
  for (const [key, value] of Object.entries(messages)) {
    const under = out[key];
    out[key] =
      typeof value === "object" && value !== null && typeof under === "object" && under !== null
        ? overlay(under, value)
        : value;
  }
  return out;
}

/**
 * The client namespaces of a catalogue, with English filled in for every message it lacks, so the
 * browser needs no second catalogue for the fallback.
 */
export function pickClientMessages(messages: Messages): ClientMessages {
  return Object.fromEntries(
    CLIENT_NAMESPACES.map((namespace) => [
      namespace,
      messages === en ? en[namespace] : overlay(en[namespace], messages[namespace] ?? {}),
    ]),
  ) as unknown as ClientMessages;
}

/** What the root layout hands client components for a store's locale (`LocaleProvider`). */
export function clientMessages(locale: string): ClientMessages {
  return pickClientMessages(messagesFor(locale));
}
