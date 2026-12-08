"use client";

import { createContext, use, useMemo } from "react";
import type { ReactNode } from "react";

import { createTranslator } from "@/lib/i18n/translate";
import type { ClientMessages, ClientTranslate } from "@/lib/i18n/translate";

// The store's locale and messages for client components (error boundaries above all), which cannot
// read the store config themselves (spec 03, section 8; D-129). The root layout provides them: the
// client namespaces of the store's own catalogue, `clientMessages()` of lib/i18n/messages.ts. No
// catalogue is imported here, so none is in a browser chunk; the messages travel in the layout's
// RSC payload.
type Locale = { locale: string; t: ClientTranslate };

const LocaleContext = createContext<Locale | null>(null);

export function LocaleProvider({
  locale,
  messages,
  children,
}: {
  locale: string;
  messages: ClientMessages;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ locale, t: createTranslator(messages) }), [locale, messages]);
  return <LocaleContext value={value}>{children}</LocaleContext>;
}

function useLocaleContext(): Locale {
  const value = use(LocaleContext);
  if (value === null) throw new Error("useLocale() and useTranslator() need a LocaleProvider");
  return value;
}

export function useLocale(): string {
  return useLocaleContext().locale;
}

export function useTranslator(): ClientTranslate {
  return useLocaleContext().t;
}
