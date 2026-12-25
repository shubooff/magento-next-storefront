import type { ProductCarouselProps } from "@/blocks/ProductCarousel/schema";
import { ProductCarouselView } from "@/blocks/ProductCarousel/view";
import { resolveAction } from "@/blocks/shared/link.server";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { getProductsBySku } from "@/lib/catalog/server";
import { translator } from "@/lib/i18n/messages";
import { getStoreConfig } from "@/lib/store/server";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";
import { perRowOf } from "@/blocks/shared/per-row";

/** The carousel on the live site: its products read by SKU, tagged with each (spec 04, section 4.4). */
export async function ProductCarouselServer({
  puck,
  placement,
  heading,
  products,
  viewAll,
  headingLevel,
  headingAlign,
  background,
  perRow,
}: ServerBlockProps<ProductCarouselProps>) {
  const store = storeOf(puck);
  const [tiles, config, action] = await Promise.all([
    getProductsBySku(
      store,
      products.map((product) => product.sku),
    ),
    getStoreConfig(store),
    resolveAction(store, viewAll),
  ]);
  return (
    <ProductCarouselView
      placement={placement}
      heading={heading}
      products={tiles}
      viewAll={action}
      money={config}
      t={translator(config.locale)}
      headingStyle={headingOptions({ headingLevel, headingAlign })}
      background={backgroundOf({ background })}
      perRow={perRowOf({ perRow })}
    />
  );
}
