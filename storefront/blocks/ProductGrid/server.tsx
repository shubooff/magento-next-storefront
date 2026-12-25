import type { ProductGridProps } from "@/blocks/ProductGrid/schema";
import { ProductGridView } from "@/blocks/ProductGrid/view";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { getCategoryBlockProducts, getProductsBySku } from "@/lib/catalog/server";
import type { ProductTile } from "@/lib/catalog/types";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";
import { perRowOf } from "@/blocks/shared/per-row";

async function tilesOf(
  store: StoreContext,
  {
    source,
    products,
    category,
    sort,
    count,
  }: Pick<ProductGridProps, "source" | "products" | "category" | "sort" | "count">,
): Promise<ProductTile[]> {
  if (source === "category") {
    const [first] = category;
    return first ? getCategoryBlockProducts(store, first.uid, sort, count) : [];
  }
  return getProductsBySku(
    store,
    products.map((product) => product.sku),
  );
}

/** The grid on the live site: the chosen products by SKU, or the category's first products. */
export async function ProductGridServer({
  puck,
  placement,
  heading,
  ...props
}: ServerBlockProps<ProductGridProps>) {
  const store = storeOf(puck);
  const [tiles, config] = await Promise.all([tilesOf(store, props), getStoreConfig(store)]);
  return (
    <ProductGridView
      placement={placement}
      heading={heading}
      products={tiles}
      money={config}
      t={translator(config.locale)}
      headingStyle={headingOptions(props)}
      background={backgroundOf(props)}
      perRow={perRowOf(props)}
    />
  );
}
