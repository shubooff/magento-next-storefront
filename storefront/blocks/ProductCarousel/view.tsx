import { cn } from "cn";

import { anchorId } from "@/lib/html/anchor";
import { CarouselScroller } from "@/blocks/ProductCarousel/scroller";
import type { ResolvedAction } from "@/blocks/shared/action-link";
import { ProductsHeader } from "@/blocks/shared/products-header";
import { surface } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BLOCK_COLUMN } from "@/blocks/shared/styles";
import { ProductCard } from "@/components/listing/product-card";
import type { ProductTile } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";
import type { Translate } from "@/lib/i18n/messages";
import { IMAGE_SIZES } from "@/lib/image/sizes";

/**
 * The carousel (the Home boards, DS-11): its heading row, then the cards in one sideways row. On a
 * full-width page it has no space above from md right under the brand strip, as the board draws it.
 * Nothing at all when none of its products is left (spec 04, section 4.3).
 */
export function ProductCarouselView({
  heading,
  products,
  viewAll,
  money,
  t,
  headingStyle,
  background = "default",
  placement,
}: {
  heading: string;
  products: readonly ProductTile[];
  viewAll: ResolvedAction | null;
  money: MoneyFormat;
  t: Translate;
  headingStyle?: HeadingOptions;
  background?: Background;
  placement?: BlockPlacement;
}) {
  // Its heading carries its anchor (D-108), so "#…" links land on it; the band is named by the
  // heading\'s text, never by an id that another heading of the same text could share.
  const headingId = anchorId(heading);
  if (products.length === 0) return null;
  const fill = surface(background, { band: true });
  return (
    <section
      data-block="product-carousel"
      data-band=""
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      aria-label={heading || undefined}
      className={cn(
        placement?.className,
        fill.className,
        // Right under the BrandStrip its section space above goes from md, as the Main board draws it;
        // a coloured carousel keeps it, so its words never touch its edge (D-137, #415's review).
        placement?.above === "m" &&
          background === "default" &&
          "[[data-block=brand-strip]+&]:md:top:pt-0",
      )}
    >
      <div className={cn(BLOCK_COLUMN, "flex flex-col gap-5")}>
        <ProductsHeader
          heading={heading}
          headingId={headingId}
          viewAll={viewAll}
          headingStyle={headingStyle}
        />
        <CarouselScroller
          label={heading || t("listing.products")}
          previous={t("blocks.productCarousel.previous")}
          next={t("blocks.productCarousel.next")}
        >
          {products.map((product) => (
            <li key={product.uid}>
              <ProductCard product={product} money={money} t={t} sizes={IMAGE_SIZES.rail} />
            </li>
          ))}
        </CarouselScroller>
      </div>
    </section>
  );
}
