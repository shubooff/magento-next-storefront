import type { ListingState } from "@/lib/catalog/types";

/**
 * The listing store (spec 02, section 4): one per category layout, holding the state of the
 * listing its page rendered. Shaped for `useSyncExternalStore`.
 */
export type ListingStore = {
  readonly get: () => ListingState;
  /** The state the store was created with: what the server rendered, for hydration. */
  readonly getInitial: () => ListingState;
  readonly set: (state: ListingState) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

export function createListingStore(initial: ListingState): ListingStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    getInitial: () => initial,
    set: (next) => {
      if (Object.is(next, state)) return;
      state = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
