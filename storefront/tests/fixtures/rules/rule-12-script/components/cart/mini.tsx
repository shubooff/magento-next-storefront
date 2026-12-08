"use client";

import { summary } from "@/lib/cart/summary.js";

export function Mini() {
  return <button onClick={() => void summary("uid")} />;
}
