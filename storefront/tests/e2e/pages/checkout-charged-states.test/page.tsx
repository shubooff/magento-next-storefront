import { BackToShop, PlaceOrderButton } from "@/components/checkout/payment-step";
import { PlacementNote } from "@/components/checkout/placement-note";
import type { PlacementNoteState } from "@/components/checkout/placement-note";

// The canvas's "Checkout · a payment without an order" (design/manifest.ts, spec 11; #74, D-225): the
// Place order area once Magento has refused a card order and closed its cart, each the real note and
// button in the board's frame, with the board's state code above.

export const ensureStatic = "navigation";

const STATES: readonly { code: string; slot: string; note: PlacementNoteState }[] = [
  { code: "not known yet", slot: "checking", note: { kind: "charge-check" } },
  {
    code: "taken, the shop is being told",
    slot: "telling",
    note: { kind: "charged", held: false, told: false },
  },
  {
    code: "taken, the shop was told",
    slot: "told",
    note: { kind: "charged", held: false, told: true },
  },
  {
    code: 'held ("Authorize only")',
    slot: "held",
    note: { kind: "charged", held: true, told: true },
  },
];

export default function CheckoutChargedStatesFixture() {
  return (
    <main data-template="checkout-charged-states" className="flex w-full flex-col gap-4 p-4">
      <h1 className="heading m-0 text-[20px] leading-7">A payment without an order</h1>
      {STATES.map((state) => (
        <section
          key={state.slot}
          data-slot={`states-charged-${state.slot}`}
          className="flex flex-col gap-2.5 border bg-card p-4"
        >
          <p className="figure m-0 text-xs leading-[14px] text-muted-foreground">{state.code}</p>
          <PlacementNote state={state.note} />
          {state.note.kind === "charge-check" ? (
            <PlaceOrderButton state="confirming" />
          ) : (
            <BackToShop />
          )}
        </section>
      ))}
    </main>
  );
}
