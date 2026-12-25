import type { ReactNode } from "react";

import type { BlockPlace } from "@/blocks/shared/preview.editor";
import { CATEGORY_HEADING, CATEGORY_MAIN } from "@/components/category/layout";
import { SetInMagento } from "@/components/editor/set-in-magento";
import {
  PRODUCT_CARDS,
  ProductCardPlaceholder,
} from "@/components/listing/product-card-placeholder";
import { PRODUCT_HEADING, PRODUCT_MAIN } from "@/components/product/layout";
import { BreadcrumbTrail } from "@/components/ui/breadcrumb";
import { Placeholder } from "@/components/ui/placeholder";
import type { BlockUse } from "@/lib/cms/types";
import { createTranslator } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

// A CMS block where the shop shows it (#354; spec 04, section 6), drawn alike by the editor canvas
// and the full-page preview: on the first category or product page that shows it, in that page's own
// column, with the rest of the page as outlines. Nothing of the shop but the page's name is read.

/** How many of the other places are named. */
const NAMED = 2;

/** The blocks of a category's or a product's CMS block, 32 px apart, as both pages draw them. */
export const PLACED_BLOCKS = "flex flex-col gap-8";

/** The page a block is drawn on: the first category that shows it, else the first product; null for none. */
export function blockPlace(usedOn: readonly BlockUse[]): BlockPlace | null {
  const kinds = (["category", "product"] as const).flatMap(
    (kind) => usedOn.find((use) => use.kind === kind) ?? [],
  );
  const [first] = kinds;
  const name = first?.names[0];
  if (!first || name === undefined) return null;
  const others = kinds.flatMap((use) => use.names).slice(1, 1 + NAMED);
  const total = kinds.reduce((sum, use) => sum + use.count, 0);
  return { kind: first.kind, name, others, more: total - 1 - others.length };
}

export function BlockOnItsPage({ place, children }: { place: BlockPlace; children: ReactNode }) {
  const t = createTranslator(en);
  return (
    <>
      <OtherPlaces place={place} />
      <div
        data-frame={place.kind}
        className={place.kind === "category" ? CATEGORY_MAIN : PRODUCT_MAIN}
      >
        {place.kind === "category" ? (
          <>
            <SetInMagento>
              <div className="flex flex-col gap-5">
                <BreadcrumbTrail
                  label={t("category.breadcrumb")}
                  home={t("header.home")}
                  crumbs={[]}
                  current={place.name}
                />
                <p className={CATEGORY_HEADING}>{place.name}</p>
              </div>
            </SetInMagento>
            {children}
            <SetInMagento>
              <div className={`grid grid-cols-2 md:grid-cols-4 ${PRODUCT_CARDS}`}>
                {[0, 1, 2, 3].map((card) => (
                  <ProductCardPlaceholder key={card} />
                ))}
              </div>
            </SetInMagento>
          </>
        ) : (
          <>
            <SetInMagento>
              <div className="grid gap-x-12 gap-y-6 md:grid-cols-2">
                <div className="aspect-video bg-muted" />
                <div className="flex min-w-0 flex-col gap-5">
                  <p className={PRODUCT_HEADING}>{place.name}</p>
                  <p>
                    <Placeholder chars={24} lines={3} />
                  </p>
                </div>
              </div>
            </SetInMagento>
            {children}
          </>
        )}
      </div>
    </>
  );
}

/** Above the page, not in it: the page's own parts keep their places. */
function OtherPlaces({ place }: { place: BlockPlace }) {
  if (place.others.length === 0) return null;
  const t = createTranslator(en);
  const names = place.others.join(", ");
  return (
    <p data-slot="other-places" className="px-4 pt-3 text-sm text-muted-foreground md:px-8">
      {place.more > 0
        ? t("editor.alsoUsedOnMore", { names, count: place.more })
        : t("editor.alsoUsedOn", { names })}
    </p>
  );
}
