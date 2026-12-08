import { noSuggestions, suggestQuery, suggestUrl } from "@/lib/search/request";
import type { Suggestions } from "@/lib/search/types";

// The command palette's requests to the suggest endpoint (never to Magento, spec 00 rule 12).

function isSuggestions(value: unknown): value is Suggestions {
  if (typeof value !== "object" || value === null) return false;
  const { query, products, categories } = value as Record<string, unknown>;
  return typeof query === "string" && Array.isArray(products) && Array.isArray(categories);
}

/** The suggestions for what was typed; none when the endpoint fails. Aborts with `signal`. */
export async function loadSuggestions(typed: string, signal: AbortSignal): Promise<Suggestions> {
  const query = suggestQuery(typed);
  const response = await fetch(suggestUrl(query), {
    signal,
    headers: { accept: "application/json" },
  });
  if (!response.ok) return noSuggestions(query);
  const body: unknown = await response.json();
  return isSuggestions(body) ? body : noSuggestions(query);
}
