"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import type { ReactNode } from "react";

import { ListingTotal, listingCountText } from "@/components/listing/listing-total";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { createListingStore } from "@/lib/catalog/browser";
import type { ListingStore } from "@/lib/catalog/browser";
import type { ListingParams, ListingState } from "@/lib/catalog/types";

// The category layout cannot see the URL (layouts get no searchParams and do not re-render on a
// query change), so each page tells it which listing it rendered (spec 02, section 4). The layout
// renders from `initial`, the default listing, until a page publishes; the server HTML therefore
// always shows the default state, and the published one arrives after hydration.
//
// The provider also runs the listing's navigations (filter, sort, page links) in one transition,
// so the current grid stays visible and dimmed while the next one loads (spec 03, section 3.2).
// Until the next one is shown, the frame's controls already hold what was chosen (`chosen`), so a
// filter is ticked at the click and the next click adds to it (#778, D-251).

const ListingStoreContext = createContext<ListingStore | null>(null);

type NavigateOptions = {
  scroll?: boolean;
  /** The parameters `href` holds, which the frame's controls show from the click on. */
  params?: ListingParams;
};

export type ListingNavigate = (href: string, options?: NavigateOptions) => void;

type ListingNavigation = {
  readonly navigate: ListingNavigate;
  readonly pending: boolean;
  /** What the pending navigation asks for; null without one. */
  readonly chosen: ListingParams | null;
};

const ListingNavigationContext = createContext<ListingNavigation | null>(null);

/** Provided by the category layout, around the filter panel, the toolbar and the page. */
export function ListingStoreProvider({
  initial,
  children,
}: {
  initial: ListingState;
  children: ReactNode;
}) {
  const [store] = useState(() => createListingStore(initial));
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useOptimistic<ListingParams | null>(null);
  const navigate = useCallback<ListingNavigate>(
    (href, options) => {
      startTransition(() => {
        setChosen(options?.params ?? null);
        router.push(href, { scroll: options?.scroll ?? false });
      });
    },
    [router, setChosen],
  );
  // The router keeps a frame the shopper has left, hidden: what it showed is no longer on screen, so
  // coming back starts as in a new one, and the page then shown publishes its own state again.
  useLayoutEffect(() => () => store.set(initial), [store, initial]);
  const navigation = useMemo(() => ({ navigate, pending, chosen }), [navigate, pending, chosen]);
  return (
    <ListingStoreContext value={store}>
      <ListingNavigationContext value={navigation}>{children}</ListingNavigationContext>
    </ListingStoreContext>
  );
}

function useListingStore(): ListingStore {
  const store = use(ListingStoreContext);
  if (!store) throw new Error("useListingState is used outside ListingStoreProvider");
  return store;
}

/**
 * Whether this frame is showing a listing: false on the server, while the first page hydrates, in a
 * frame just opened or come back to from another page, and outside a frame.
 */
export function useListingShown(): boolean {
  const store = use(ListingStoreContext);
  return store !== null && store.get() !== store.getInitial();
}

/**
 * The listing's state for the frame's controls: the facets and the count of the listing the page
 * rendered, with the parameters the shopper chose, also while their listing is still loading.
 */
export function useListingState(): ListingState {
  const shown = useShownListing();
  const chosen = useListingNavigation()?.chosen;
  return chosen ? { ...shown, params: chosen } : shown;
}

/** The state of the listing the current page rendered: its parameters, facets and count. */
function useShownListing(): ListingState {
  const store = useListingStore();
  // Hydration reads what the server rendered, even when a page published before this reader hydrated.
  return useSyncExternalStore(store.subscribe, store.get, store.getInitial);
}

/**
 * The listing's navigation: `navigate` runs a client navigation in the listing's transition, and
 * `pending` is true until it has rendered. Null outside a `ListingStoreProvider`.
 */
export function useListingNavigation(): ListingNavigation | null {
  return use(ListingNavigationContext);
}

/**
 * Rendered by each listing page (default and refine) with the state of the listing it rendered.
 * Renders nothing.
 */
export function ListingStatePublisher({ state }: { state: ListingState }) {
  const store = useListingStore();
  // Before paint, keyed on the result (spec 00 section 3.1).
  useLayoutEffect(() => store.set(state), [store, state]);
  return null;
}

/**
 * The number of products in the listing the page rendered, from the store (the search page's
 * toolbar; a category's views render their own, D-100). In this module, which both listings load,
 * so their client chunks hold the same modules and a page that prefetches both loads them once.
 */
export function ListingCount() {
  const { totalCount } = useListingState();
  return <ListingTotal count={totalCount} locale={useLocale()} t={useTranslator()} />;
}

/**
 * The listing's one persistent live region (in the toolbar, outside the views that remount): once
 * a filter, sort or page link the shopper followed has rendered, it says how many products the
 * listing now has, so screen readers announce the result. Silent on load. Visually hidden; the
 * toolbar's count shows the same number.
 */
export function ListingCountAnnouncer() {
  const state = useShownListing();
  const pending = useListingNavigation()?.pending ?? false;
  const locale = useLocale();
  const t = useTranslator();
  const [message, setMessage] = useState("");
  // Set when a listing navigation starts; the first state published once it has ended is its result.
  // One published before that is the page's the shopper is leaving, hydrated after the click.
  const navigated = useRef(false);
  const shown = useRef(state);
  useEffect(() => {
    if (pending) navigated.current = true;
    if (state === shown.current) return;
    shown.current = state;
    if (pending || !navigated.current) return;
    navigated.current = false;
    setMessage(listingCountText(state.totalCount, locale, t));
  }, [pending, state, locale, t]);
  return (
    <p className="sr-only" aria-live="polite" data-slot="listing-announcer">
      {message}
    </p>
  );
}
