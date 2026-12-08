"use client";

import { summary } from "@/lib/cart/summary";
import { magento } from "@/lib/../lib/magento/client";

export function Drawer() {
  return <button onClick={() => void [summary("uid"), magento]} />;
}
