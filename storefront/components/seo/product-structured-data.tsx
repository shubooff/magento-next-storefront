import { unstable_rethrow } from "next/navigation";

import { JsonLd } from "@/components/seo/json-ld";
import { getProductPrices } from "@/lib/catalog/server";
import type { Product, ProductPrices } from "@/lib/catalog/types";
import { env } from "@/lib/config/env";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/seo/structured-data";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";

/**
 * A product page's structured data (spec 03, section 6), in its static shell: the product with its
 * guest price, its breadcrumb trail, and the Open Graph product tags Next.js's metadata cannot
 * write (React places `<meta>` elements in the head). Without a price it has no product entry, as
 * one without an offer is not valid; its failure never reaches the page.
 */
export async function ProductStructuredData({
  store,
  product,
}: {
  store: StoreContext;
  product: Product;
}) {
  const origin = env.storefrontOrigin;
  const priced = await guestPrice(store, product.sku);
  return (
    <>
      <meta property="og:type" content="product" />
      {priced && (
        <>
          <meta property="product:price:amount" content={String(priced.prices.minimum)} />
          <meta property="product:price:currency" content={priced.currency} />
        </>
      )}
      <JsonLd
        data={[
          priced && productJsonLd({ origin, product, ...priced }),
          breadcrumbJsonLd(origin, product.breadcrumbs, {
            name: product.name,
            path: `/${product.urlKey}`,
          }),
        ]}
      />
    </>
  );
}

async function guestPrice(
  store: StoreContext,
  sku: string,
): Promise<{ prices: ProductPrices; currency: string } | null> {
  try {
    const [prices, config] = await Promise.all([
      getProductPrices(store, sku),
      getStoreConfig(store),
    ]);
    return { prices, currency: config.currency };
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}
