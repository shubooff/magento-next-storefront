import { Suspense } from "react";

import { readDeliveryNote } from "@/components/product/delivery-note";
import { ProductView } from "@/components/product/product-view";
import { getProduct } from "@/lib/catalog/server";
import type { Product } from "@/lib/catalog/types";
import { storeFromRootParams, storeLocale } from "@/lib/store/root";

/**
 * A product page for a design board whose words no Magento product has: the fixtures' product
 * `urlKey` in the shop's own view (`ProductView`, in the product route's `<main>`), with `words`
 * over Magento's. Its price, stock and rails are Magento's, by the product's SKU.
 */
export function ProductBoard({ urlKey, words }: { urlKey: string; words: Partial<Product> }) {
  return (
    <main
      data-template="product"
      className="mx-auto flex w-full max-w-360 flex-col gap-12 px-4 pt-5 pb-16 md:px-8"
    >
      <Suspense fallback={null}>
        <Content urlKey={urlKey} words={words} />
      </Suspense>
    </main>
  );
}

async function Content({ urlKey, words }: { urlKey: string; words: Partial<Product> }) {
  const store = await storeFromRootParams();
  const [product, locale] = await Promise.all([getProduct(store, urlKey), storeLocale(store)]);
  return (
    <ProductView
      store={store}
      product={{ ...product, ...words }}
      locale={locale}
      deliveryNote={readDeliveryNote(store)}
    />
  );
}
