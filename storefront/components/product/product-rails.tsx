import { ProductCard } from "@/components/listing/product-card";
import { Placeholder } from "@/components/ui/placeholder";
import { getProductRails } from "@/lib/catalog/server";
import type { ProductTile } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";
import { IMAGE_SIZES } from "@/lib/image/sizes";
import { translator } from "@/lib/i18n/messages";
import type { MessageKey, Translate } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";
import {
  PRODUCT_CARDS,
  ProductCardPlaceholder,
} from "@/components/listing/product-card-placeholder";

// The Product boards' rail: the cards in a grid (`nl-cards cols-4`), two to a row on phones and
// four from md, with shared hairlines.
const RAIL = `grid grid-cols-2 md:grid-cols-4 ${PRODUCT_CARDS}`;

/**
 * The related and upsell rails below the product (spec 03, section 4), from their own cached
 * entry. Rendered inside a hole, so their failure leaves the product as it is (spec 00, rule 21).
 * A rail without products is left out.
 */
export async function ProductRails({ store, sku }: { store: StoreContext; sku: string }) {
  const [rails, config] = await Promise.all([getProductRails(store, sku), getStoreConfig(store)]);
  if (rails.related.length === 0 && rails.upsell.length === 0) return null;
  const t = translator(config.locale);
  return (
    <div data-slot="product-rails" className="flex flex-col gap-12">
      <ProductRail
        slot="related"
        title="product.related"
        products={rails.related}
        money={config}
        t={t}
      />
      <ProductRail
        slot="upsell"
        title="product.upsell"
        products={rails.upsell}
        money={config}
        t={t}
      />
    </div>
  );
}

/** One rail (spec 07, ProductRail): a region under its heading, the product cards in a grid. */
function ProductRail({
  slot,
  title,
  products,
  money,
  t,
}: {
  slot: string;
  title: MessageKey;
  products: readonly ProductTile[];
  money: MoneyFormat;
  t: Translate;
}) {
  if (products.length === 0) return null;
  return (
    <section
      data-slot="product-rail"
      data-rail={slot}
      aria-labelledby={`rail-${slot}`}
      className="flex flex-col gap-5"
    >
      <h2 id={`rail-${slot}`} className="heading text-[24px] leading-[30px] wrap-label">
        {t(title)}
      </h2>
      <ul className={RAIL}>
        {products.map((product) => (
          <li key={product.uid}>
            <ProductCard product={product} money={money} t={t} sizes={IMAGE_SIZES.rail} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The rails while they are read: one rail, its heading and a row of placeholder cards (D-123). A
 * product without rails leaves nothing, which moves only what is below.
 */
export function ProductRailsPlaceholder() {
  return (
    <div aria-busy="true" data-slot="product-rails" className="flex flex-col gap-12">
      {/* No heading element and no list: a heading of a placeholder alone is empty, and a list
          would announce a count. */}
      <div className="flex flex-col gap-5">
        <div className="heading text-[24px] leading-[30px]">
          <Placeholder chars={16} />
        </div>
        <div className={RAIL}>
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index}>
              <ProductCardPlaceholder />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
