"use client";

import { useTranslator } from "@/components/shell/locale-provider";
import { Link } from "@/components/ui/link";
import { textLinkVariants } from "@/components/ui/text-link-variants";
import type { EarlierOrder } from "@/lib/cart/types";

/**
 * An order whose answer was lost, found as an add started a new cart (#74, the board
 * CartDrawer-earlier), or left behind as a guest signed in (D-233: the cart is then the account's own, so it is not called new): in
 * the drawer above the lines, for that add only, with the way to the order. The caller's live region speaks it.
 */
export function EarlierOrderLine({
  earlier,
  onLeave,
}: {
  earlier: EarlierOrder;
  onLeave?: () => void;
}) {
  const t = useTranslator();
  const message = earlier.ownCart
    ? earlier.unpaid
      ? "cart.earlierUnpaidOwnCart"
      : "cart.earlierOrderOwnCart"
    : earlier.unpaid
      ? "cart.earlierUnpaid"
      : "cart.earlierOrder";
  const [before, after] = t(message, { number: "\u0000" }).split("\u0000");
  return (
    <p
      data-slot="cart-earlier-order"
      className="m-0 border-b px-4 py-3 text-xs text-muted-foreground"
    >
      {before}
      <span className="figure">{earlier.number}</span>
      {after}{" "}
      <Link href={earlier.href} prefetch="hover" onClick={onLeave} className={textLinkVariants()}>
        {t(earlier.unpaid ? "cart.earlierFinish" : "cart.earlierView")}
      </Link>
    </p>
  );
}
