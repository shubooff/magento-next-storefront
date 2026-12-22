import { FinishPaymentButton } from "@/components/checkout/card/finish-payment";
import { PlaceOrderButton } from "@/components/checkout/payment-step";
import { PlacementNote } from "@/components/checkout/placement-note";
import type { PlacementNoteState } from "@/components/checkout/placement-note";

// The canvas's "Checkout · placing the order: states" (design/manifest.ts, spec 11; P6-7, #69): the
// Place order area by state, each the real note (`PlacementNote`) and button (`PlaceOrderButton`) in
// the board's frame, with the board's state code above. The failed panel's message stands in for
// Magento's refusal. The fourth panel, the bank's check open on a placed card order, shows on the page
// that finishes a payment (D-223), with that page's button.

export const ensureStatic = "navigation";

const STATES: readonly {
  code: string;
  slot: string;
  note: PlacementNoteState;
  button: "idle" | "placing" | "confirming" | "bank";
}[] = [
  { code: "placing", slot: "placing", note: { kind: "placing" }, button: "placing" },
  { code: "unknown", slot: "unknown", note: { kind: "unknown" }, button: "confirming" },
  {
    code: "failed",
    slot: "failed",
    note: {
      kind: "failed",
      message: "Linen Wrap Dress, Olive, S is no longer in stock.",
    },
    button: "idle",
  },
  { code: "placed, the bank check is open", slot: "bank", note: { kind: "bank" }, button: "bank" },
  { code: "no lock (Redis down)", slot: "busy", note: { kind: "busy" }, button: "idle" },
];

export default function CheckoutPlacementStatesFixture() {
  return (
    <main data-template="checkout-placement-states" className="flex w-full flex-col gap-4 p-4">
      <h1 className="heading m-0 text-[20px] leading-7">The Place order area, by state</h1>
      {STATES.map((state) => (
        <section
          key={state.slot}
          data-slot={`states-placement-${state.slot}`}
          className="flex flex-col gap-2.5 border bg-card p-4"
        >
          <p className="figure m-0 text-xs leading-[14px] text-muted-foreground">{state.code}</p>
          <PlacementNote state={state.note} />
          {state.button === "bank" ? (
            <FinishPaymentButton waiting />
          ) : (
            <PlaceOrderButton state={state.button} />
          )}
        </section>
      ))}
    </main>
  );
}
