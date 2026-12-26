// @vitest-environment happy-dom
import { act, Activity, Suspense, use, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ListingPending } from "@/components/listing/listing-link";
import {
  ListingCountAnnouncer,
  ListingStatePublisher,
  ListingStoreProvider,
  useListingNavigation,
  useListingState,
} from "@/components/listing/listing-store";
import { ListingGridPlaceholder } from "@/components/listing/product-grid";
import { LocaleProvider } from "@/components/shell/locale-provider";
import { DEFAULT_LISTING_PARAMS } from "@/lib/catalog/listing";
import type { ListingState } from "@/lib/catalog/types";
import { clientMessages } from "@/lib/i18n/messages";

// The listing's navigations (#778, D-251), with two views as two routes, each in a boundary of its
// own: what the shopper sees between the click and the next listing. The router is stood in for;
// tests/e2e/category-refine.spec.ts checks the same with Next.js's.
const router = vi.hoisted(() => ({ push: (_href: string) => {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({ prefetch: _prefetch, ...props }: Record<string, unknown>) => <a {...props} />,
}));
vi.mock("@/lib/store/server", () => ({ getStoreConfig: () => new Promise(() => {}) }));

const listing = (totalCount: number, color?: string): ListingState => ({
  params: { ...DEFAULT_LISTING_PARAMS, filters: color ? { color: [color] } : {} },
  facets: [],
  totalCount,
});
const DEFAULT = listing(50);
const BLACK = listing(25, "4");
const DEFAULT_SHOWN = Promise.resolve({ ...DEFAULT });

type View = { readonly name: string; readonly state: Promise<ListingState> };

function Results({ view }: { view: View }) {
  const state = use(view.state);
  return (
    <ListingPending>
      <ListingStatePublisher state={state} />
      <ul data-listing={view.name} />
    </ListingPending>
  );
}

function Controls() {
  const navigation = useListingNavigation()!;
  const { params, totalCount } = useListingState();
  return (
    <button
      type="button"
      aria-label="Black"
      data-chosen={params.filters.color?.join() ?? ""}
      data-count={totalCount}
      onClick={() => navigation.navigate("/refine", { params: BLACK.params })}
    />
  );
}

let show: (view: View) => void;
function Page({ first }: { first: View }) {
  const [view, setView] = useState(first);
  useEffect(() => {
    show = setView;
  }, []);
  return (
    <Suspense key={view.name} fallback={<ListingGridPlaceholder count={1} />}>
      <Results view={view} />
    </Suspense>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider locale="en-US" messages={clientMessages("en-US")}>
      <ListingStoreProvider initial={DEFAULT}>{children}</ListingStoreProvider>
    </LocaleProvider>
  );
}

let container: HTMLDivElement;
let root: Root;
const find = (selector: string) => container.querySelector<HTMLElement>(selector);
const placeholder = () => find('div[data-slot="product-grid"]');
const announced = () => find('[data-slot="listing-announcer"]')?.textContent;
const render = (first: View) =>
  act(async () =>
    root.render(
      <Frame>
        <Controls />
        <ListingCountAnnouncer />
        <Page first={first} />
      </Frame>,
    ),
  );
const click = () => act(async () => find("button")!.click());

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("keeps the listing, dimmed, with the choice shown, until the other view's listing has come", async () => {
  const refined = Promise.withResolvers<ListingState>();
  router.push = () => show({ name: "refine", state: refined.promise });
  await render({ name: "default", state: Promise.resolve({ ...DEFAULT }) });
  expect(find('[data-listing="default"]')).not.toBeNull();

  await click();
  expect(placeholder()).toBeNull();
  expect(find('[data-listing="default"]')).not.toBeNull();
  expect(find('[data-slot="listing-results"]')!.dataset.pending).toBe("");
  // The choice at once; the count stays the one of the products on the page.
  expect(find("button")!.dataset).toMatchObject({ chosen: "4", count: "50" });
  expect(announced()).toBe("");

  await act(async () => refined.resolve(BLACK));
  expect(find('[data-listing="refine"]')).not.toBeNull();
  expect(find('[data-listing="default"]')).toBeNull();
  expect(find('[data-slot="listing-results"]')!.dataset.pending).toBeUndefined();
  expect(find("button")!.dataset).toMatchObject({ chosen: "4", count: "25" });
  expect(announced()).toBe("25 products");
});

it("shows the placeholder in a listing just opened, which has shown no products yet", async () => {
  const first = Promise.withResolvers<ListingState>();
  await render({ name: "refine", state: first.promise });
  expect(placeholder()).not.toBeNull();
  await act(async () => first.resolve(BLACK));
  expect(placeholder()).toBeNull();
  expect(announced()).toBe("");
});

it("announces the result, not the listing being left when that one reports late", async () => {
  const refined = Promise.withResolvers<ListingState>();
  const late = Promise.withResolvers<ListingState>();
  let left: ((state: ListingState) => void) | undefined;
  function Late() {
    const [state, setState] = useState<ListingState | null>(null);
    useEffect(() => {
      left = setState;
    }, []);
    return state && <ListingStatePublisher state={state} />;
  }
  router.push = () => show({ name: "refine", state: refined.promise });
  await act(async () =>
    root.render(
      <Frame>
        <Controls />
        <ListingCountAnnouncer />
        <Late />
        <Page first={{ name: "default", state: late.promise }} />
      </Frame>,
    ),
  );
  await act(async () => late.resolve({ ...DEFAULT }));
  await click();
  // The page being left publishes only now, as one whose hydration ends after the click does.
  await act(async () => left!({ ...DEFAULT }));
  expect(announced()).toBe("");
  await act(async () => refined.resolve(BLACK));
  expect(announced()).toBe("25 products");
});

it("shows the placeholder again in a listing the shopper left and comes back to", async () => {
  const refined = Promise.withResolvers<ListingState>();
  const frame = (visible: boolean) =>
    act(async () =>
      root.render(
        <Activity mode={visible ? "visible" : "hidden"}>
          <Frame>
            <Controls />
            <Page first={{ name: "default", state: DEFAULT_SHOWN }} />
          </Frame>
        </Activity>,
      ),
    );
  await frame(true);
  expect(find('[data-listing="default"]')).not.toBeNull();
  await frame(false);
  await act(async () => {
    show({ name: "refine", state: refined.promise });
  });
  await frame(true);
  expect(placeholder()).not.toBeNull();
  await act(async () => refined.resolve(BLACK));
  expect(find("button")!.dataset).toMatchObject({ chosen: "4", count: "25" });
});
