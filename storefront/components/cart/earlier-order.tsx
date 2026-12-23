"use client";

import { useTranslator } from "@/components/shell/locale-provider";
import { Link } from "@/components/ui/link";
import { textLinkVariants } from "@/components/ui/text-link-variants";
import type { EarlierOrder } from "@/lib/cart/types";

/**
 * An order whose answer was lost, found as an add started a new cart (#74, the board
 * CartDrawer-earlier): in the drawer above the lines, for that add only, with the way to the order.
 */
export function EarlierOrderLine({
  earlier,
  onLeave,
}: {
  earlier: EarlierOrder;
  onLeave?: () => void;
}) {
  const t = useTranslator();
  const [before, after] = t(earlier.unpaid ? "cart.earlierUnpaid" : "cart.earlierOrder", {
    number: "\u0000",
  }).split("\u0000");
  return (
    <p
      role="status"
      data-slot="cart-earlier-order"
      className="m-0 border-b px-4 py-3 text-xs text-muted-foreground"
    >
      {before}
      <span className="figure">{earlier.number}</span>
      {after}{" "}
      <Link
        href={earlier.href}
        prefetch="hover"
        onClick={onLeave}
        className={textLinkVariants({ className: "text-foreground" })}
      >
        {t(earlier.unpaid ? "cart.earlierFinish" : "cart.earlierView")}
      </Link>
    </p>
  );
}
