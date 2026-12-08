"use client";

const cart = require("@/lib/cart/summary");
const lazy = () => import(`@/lib/catalog/operations`);

export function Legacy() {
  return <button onClick={() => void [cart.summary("uid"), lazy]} />;
}
