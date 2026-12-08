"use client";

import { ShoppingBagIcon } from "lucide-react";
import { useState } from "react";

import {
  preloadCartDrawer,
  useOptionalCart,
  useOptionalCartSnapshot,
} from "@/components/cart/cart-provider";
import { QuantityStepper } from "@/components/cart/quantity-stepper";
import { useTranslator } from "@/components/shell/locale-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { MAX_LINE_QUANTITY } from "@/lib/cart/types";
import type { BuyItem } from "@/lib/cart/types";

/**
 * The buy box's row as the Product boards draw it: the quantity stepper, then Add to cart (the
 * wishlist button joins with P5-7). Pressing it opens the cart drawer at once with the line in it
 * (D-087) and sends the add; the drawer's code starts loading when the button is pointed at or
 * focused. `disabled` while stock is not read yet or an option is still to choose. `max` is the
 * stock's "only n left", when Magento reports one. Without `item` (a bundle, grouped or
 * downloadable product, whose add P5-8 builds) the button does nothing yet.
 */
export function AddToCart({
  item,
  disabled,
  max,
}: {
  item: BuyItem | null;
  disabled: boolean;
  max: number | null;
}) {
  const t = useTranslator();
  const cart = useOptionalCart();
  // One add at a time: the button waits for the add on its way.
  const adding = useOptionalCartSnapshot().adding !== null;
  const [quantity, setQuantity] = useState(1);
  const limit = Math.max(1, Math.min(max ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY));
  const shown = Math.min(quantity, limit);
  return (
    <>
      <QuantityStepper
        value={shown}
        onChange={setQuantity}
        label={t("product.quantity")}
        decreaseLabel={t("cart.decrease")}
        increaseLabel={t("cart.increase")}
        max={limit}
        disabled={disabled}
      />
      <button
        type="button"
        data-slot="add-to-cart"
        disabled={disabled || adding}
        onPointerEnter={preloadCartDrawer}
        onFocus={preloadCartDrawer}
        onClick={() => {
          if (!item || !cart) return;
          const input =
            item.input.kind === "simple"
              ? { ...item.input, quantity: shown }
              : { ...item.input, selected: [...item.input.selected], quantity: shown };
          void cart.store.add(input, item.product);
        }}
        className={buttonVariants({ size: "lg", className: "flex-[1_1_220px]" })}
      >
        <ShoppingBagIcon aria-hidden="true" className="size-4" />
        {t("product.addToCart")}
      </button>
    </>
  );
}
