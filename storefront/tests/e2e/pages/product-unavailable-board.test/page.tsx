import type { SafeHtml } from "@/lib/html/sanitize";

import { ProductBoard } from "../product-board";

// The canvas's "Product · mobile · not available online" (design/manifest.ts, spec 11): a product the
// storefront cannot sell, with the board's words. The fixtures have none (#378), so a simple product
// is given a required custom option of a type not sold here, which shows the same state (D-150).

export const instant = false;

export default function UnavailableBoardFixture() {
  return (
    <ProductBoard
      urlKey="e2e-simple"
      words={{
        name: "[A product of a type the storefront does not sell]",
        shortDescription: "[Short description]" as SafeHtml,
        attributes: [{ code: "brand", value: { kind: "options", labels: ["[Brand]"] } }],
        unsupportedOption: true,
      }}
    />
  );
}
