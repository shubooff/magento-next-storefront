"use client";

import { SearchIcon } from "lucide-react";
import Form from "next/form";
import { createContext, use, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

import { useTranslator } from "@/components/shell/locale-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_QUERY_LENGTH, normaliseQuery, QUERY_PARAM, SEARCH_PATH } from "@/lib/search/request";

// The search page's box is part of the static shell and is the same element for the page's whole
// life (#192): the query, read inside Suspense, reaches it through SearchQuery, so text typed
// before the query arrives is never replaced by a new input.

type SearchBox = {
  input: RefObject<HTMLInputElement | null>;
  show: (query: string) => void;
};

const SearchBoxContext = createContext<SearchBox | null>(null);

/** Holds the page's search box, so SearchQuery (inside Suspense) can fill SearchForm (outside it). */
export function SearchBoxProvider({ children }: { children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef<string | null>(null);
  // Writes the query unless the shopper has typed another query: before the first write (typed
  // while the page loaded), while still in the form, or when the query is empty.
  const [box] = useState<SearchBox>(() => ({
    input,
    show(query) {
      const element = input.current;
      if (!element) return;
      const edited = normaliseQuery(element.value) !== (shown.current ?? "");
      const inForm = element.form?.contains(document.activeElement) ?? false;
      const keep = edited && (shown.current === null || inForm || query === "");
      if (!keep) element.value = query;
      shown.current = query;
    },
  }));
  return <SearchBoxContext value={box}>{children}</SearchBoxContext>;
}

/**
 * The search page's box: a GET form to `/search?q=`, so it works without the app's bundle, and a
 * client navigation with it. Empty in the server HTML; SearchQuery fills it with the page's query.
 * The not-found pages use it too, outside SearchBoxProvider, with their own placeholder. Drawn as
 * the canvas's search and 404 boards draw it (DS-5, DS-9): a 36 px field and the secondary button,
 * radius-md, 640 px at most.
 */
export function SearchForm({ variant = "search" }: { variant?: "search" | "notFound" }) {
  const t = useTranslator();
  const id = useId();
  const box = use(SearchBoxContext);
  return (
    <Form action={SEARCH_PATH} role="search" className="flex w-full max-w-160 gap-2">
      <label htmlFor={id} className="sr-only">
        {t("search.label")}
      </label>
      <Input
        ref={box?.input}
        id={id}
        type="search"
        name={QUERY_PARAM}
        maxLength={MAX_QUERY_LENGTH}
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t(variant === "notFound" ? "notFound.searchPlaceholder" : "search.label")}
        // min-height, not height, as the design system's field: with a fixed height Chromium sets
        // the text 1 px lower in the same box (DS-10, spec 11 section 6). 16 px on phones, where
        // iOS zooms in on a smaller field (owner, 2026-11-23; spec 07 section 6), with the padding
        // that keeps the board's 36 px box; the board's 14 px from md.
      />
      <Button type="submit" variant="secondary">
        <SearchIcon aria-hidden="true" />
        {t("search.submit")}
      </Button>
    </Form>
  );
}

/** Writes the page's query into the box (SearchBoxProvider says when it does not). */
export function SearchQuery({ query }: { query: string }) {
  const box = use(SearchBoxContext);
  // Before paint, keyed on the result (spec 00 section 3.1).
  useLayoutEffect(() => box?.show(query), [box, query]);
  return null;
}
