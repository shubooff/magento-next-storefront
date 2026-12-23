import { EarlierOrderLine } from "@/components/cart/earlier-order";

// The cart drawer's line about an earlier order (#74; the board "Cart drawer · mobile · an earlier
// order found", design/manifest.ts, spec 11): the real line at the drawer's width, in both forms.
// The way to it, a lost answer and then an add, needs the placement's record in Redis, which the
// design tests have not: tests/e2e/fixture-origin/checkout-card.spec.ts goes through it.

export const ensureStatic = "navigation";

export default function CartEarlierOrderFixture() {
  return (
    <main
      data-template="cart-earlier-order"
      className="flex w-full max-w-110 flex-col gap-4 bg-popover"
    >
      <h1 className="heading m-0 px-4 text-[20px] leading-7">An earlier order</h1>
      <div data-slot="states-earlier-placed">
        <EarlierOrderLine
          earlier={{
            number: "000000042",
            href: "/checkout/confirmation/000000042",
            unpaid: false,
          }}
        />
      </div>
      <div data-slot="states-earlier-unpaid">
        <EarlierOrderLine
          earlier={{ number: "000000042", href: "/checkout?payment=000000042", unpaid: true }}
        />
      </div>
    </main>
  );
}
