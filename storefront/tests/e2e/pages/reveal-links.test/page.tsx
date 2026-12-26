import { Link } from "@/components/ui/link";

// The links of tests/e2e/reveal.spec.ts's general-loader checks: a search with recorded results,
// a category's filtered view, the cart page and the checkout, each reached by a client navigation from a
// page that holds none of their layouts.
export default function RevealLinksFixture() {
  return (
    <main className="mx-auto flex w-full max-w-360 flex-col gap-4 px-4 pt-8 pb-16 md:px-8">
      <h1 className="text-sm font-semibold">Reveal links</h1>
      <Link href="/search?q=linen" prefetch="hover">
        Search for linen
      </Link>
      <Link href="/e2e/paging" prefetch="hover">
        Open a category
      </Link>
      <Link href="/e2e/paging?color=4" prefetch="hover">
        Open a filtered category
      </Link>
      <Link href="/cart" prefetch="hover">
        Open the cart page
      </Link>
      <Link href="/checkout" prefetch="hover">
        Open the checkout
      </Link>
    </main>
  );
}
