"use client";

import "./add-button.css";
import { addToCart } from "@/lib/cart/action";
import type { ProductSort } from "@/lib/catalog/types";
import type { CachedProduct } from "@/lib/catalog/server";

export function AddButton({ sort }: { sort: ProductSort; product?: CachedProduct }) {
  return <form action={addToCart.bind(null, sort)} />;
}
