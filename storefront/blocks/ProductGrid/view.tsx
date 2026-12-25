import { cn } from "cn";

import { surface } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import { GRID_ROWS } from "@/blocks/shared/per-row";
import type { PerRow } from "@/blocks/shared/per-row";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { ProductsHeader } from "@/blocks/shared/products-header";
import { ProductCard } from "@/components/listing/product-card";
import type { ProductTile } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";
import type { Translate } from "@/lib/i18n/messages";
import {
  PRODUCT_CARDS,
  ProductCardPlaceholder,
} from "@/components/listing/product-card-placeholder";

const grid = (perRow: PerRow) => cn("grid grid-cols-2", GRID_ROWS[perRow].className, PRODUCT_CARDS);

/** The grid: nothing at all when none of its products is left (spec 04, section 4.3). */
export function ProductGridView({
  heading,
  products,
  money,
  t,
  headingStyle,
  background = "default",
  perRow = 4,
  placement,
}: {
  heading: string;
  products: readonly ProductTile[];
  money: MoneyFormat;
  t: Translate;
  headingStyle?: HeadingOptions;
  background?: Background;
  perRow?: PerRow;
  placement?: BlockPlacement;
}) {
  if (products.length === 0) return null;
  const fill = surface(background);
  return (
    <section
      data-block="product-grid"
      id={placement?.id}
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      className={cn(placement?.className, fill.className, "flex flex-col gap-5")}
    >
      <ProductsHeader heading={heading} headingStyle={headingStyle} />
      <ul aria-label={heading || t("listing.products")} className={grid(perRow)}>
        {products.map((product) => (
          <li key={product.uid}>
            <ProductCard product={product} money={money} t={t} sizes={GRID_ROWS[perRow].sizes} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The editor's stand-in for a category's products, which the canvas does not read. */
export function ProductGridPlaceholder({
  heading,
  count,
  headingStyle,
  background = "default",
  perRow = 4,
  placement,
}: {
  heading: string;
  count: number;
  headingStyle?: HeadingOptions;
  background?: Background;
  perRow?: PerRow;
  placement?: BlockPlacement;
}) {
  const fill = surface(background);
  return (
    <section
      data-block="product-grid"
      id={placement?.id}
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      className={cn(placement?.className, fill.className, "flex flex-col gap-5")}
    >
      <ProductsHeader heading={heading} headingStyle={headingStyle} />
      <ul aria-busy="true" className={grid(perRow)}>
        {Array.from({ length: Math.min(count, 8) }, (_, index) => (
          <li key={index}>
            <ProductCardPlaceholder />
          </li>
        ))}
      </ul>
    </section>
  );
}
