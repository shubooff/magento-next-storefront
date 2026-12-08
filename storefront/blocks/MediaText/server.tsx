import { unstable_rethrow } from "next/navigation";

import { ProductPrices } from "@/blocks/MediaText/prices";
import type { MediaTextProps } from "@/blocks/MediaText/schema";
import { MediaTextView } from "@/blocks/MediaText/view";
import { resolveAction } from "@/blocks/shared/link.server";
import { blockImage } from "@/blocks/shared/media";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { getProductsBySku } from "@/lib/catalog/server";
import { env } from "@/lib/config/env";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";

/**
 * Media and text on the live site: its image on the media host, its button's link resolved, and its
 * products read by SKU with Magento's prices (tagged with each), only when it has products.
 */
export async function MediaTextServer({
  puck,
  placement,
  image,
  imagePosition,
  heading,
  text,
  action,
  products,
  headingLevel,
  headingAlign,
  background,
}: ServerBlockProps<MediaTextProps>) {
  const store = storeOf(puck);
  const [resolved, details] = await Promise.all([
    resolveAction(store, action),
    products.length > 0 ? prices(store, products) : null,
  ]);
  return (
    <MediaTextView
      placement={placement}
      image={blockImage(image, env.magentoMediaOrigin)}
      imagePosition={imagePosition}
      heading={heading}
      text={text}
      action={resolved}
      details={details}
      headingStyle={headingOptions({ headingLevel, headingAlign })}
      background={backgroundOf({ background })}
    />
  );
}

/**
 * The price table, or nothing when Magento cannot be read: only the table degrades, the block's
 * image, words and button stay (spec 00, rule 21).
 */
async function prices(store: StoreContext, products: MediaTextProps["products"]) {
  try {
    const [tiles, config] = await Promise.all([
      getProductsBySku(
        store,
        products.map((product) => product.sku),
      ),
      getStoreConfig(store),
    ]);
    return <ProductPrices products={tiles} money={config} t={translator(config.locale)} />;
  } catch (error) {
    unstable_rethrow(error);
    console.error("MediaText: its products could not be read; shown without prices", {
      skus: products.map((product) => product.sku),
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
