"use client";

import { magento } from "@/lib/magento/magento";
import { fetchCart } from "../../lib/cart/operations";

export function AddButton() {
  const load = () => import("@/lib/catalog/operations");
  return <button onClick={() => void [magento, fetchCart, load]} />;
}
