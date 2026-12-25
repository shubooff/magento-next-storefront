import type { ReactNode } from "react";

import { CMS_PAGE_MAIN, PAGE_HEADING } from "@/components/cms/layout";
import { SetInMagento } from "@/components/editor/set-in-magento";
import { MENU_PANEL } from "@/components/header/menu-panel";
import { PRODUCT_COLUMNS, PRODUCT_MAIN, PRODUCT_SUMMARY } from "@/components/product/layout";
import {
  ANNOUNCEMENT_BAR,
  ANNOUNCEMENT_LINE,
  CONTACT_COLUMN,
  CONTACT_DETAILS,
  CONTACT_DETAILS_TITLE,
  CONTACT_ROW,
  FOOTER_COLUMNS,
  FOOTER_FRAME,
} from "@/components/shell/slot-layout";
import { Placeholder, placeholderWidth } from "@/components/ui/placeholder";
import type { SlotName } from "@/lib/cms/slots";
import type { Translate } from "@/lib/i18n/translate";

// A global slot's block in its place on the shop (#354; spec 04, section 6), drawn alike by the editor
// canvas and the full-page preview: the place's own box, the rest of the page as outlines.

/**
 * The element that holds the slot's blocks, by slot. The footer's keeps its first cell free for the
 * shop's own column, which is drawn under it; the menu's keeps the
 * promotions in the fourth column from its first row, placed before the lists (each is another panel's).
 */
export const AREA_BLOCKS: Record<SlotName, string> = {
  announcement: ANNOUNCEMENT_LINE,
  footer: `${FOOTER_COLUMNS} [grid-area:1/1] before:h-44 before:content-['']`,
  navExtra: `${MENU_PANEL} grid-flow-row-dense *:min-w-0 *:has-data-[block=promo]:-order-1 *:has-data-[block=promo]:col-start-4`,
  deliveryNote: "flex flex-col gap-5",
  contact: "flex flex-col gap-3 text-muted-foreground",
};

/** The lines of a list or a text. */
function Lines({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: count }, (_, index) => (
        <span key={index}>
          <Placeholder chars={placeholderWidth(index)} />
        </span>
      ))}
    </div>
  );
}

/** The shop's header: its name and the menu's entries. */
function HeaderOutline() {
  return (
    <SetInMagento className="mx-4 mt-8 md:mx-8">
      <div className="flex min-h-14 flex-wrap items-center gap-x-6">
        {[0, 1, 2, 3, 4].map((index) => (
          <span key={index}>
            <Placeholder chars={placeholderWidth(index)} />
          </span>
        ))}
      </div>
    </SetInMagento>
  );
}

/**
 * `children`: one element with the class `AREA_BLOCKS` gives, holding the blocks. `t`: the shop's own
 * words around them, in the store's language in the preview.
 */
export function ShopArea({
  area,
  t,
  children,
}: {
  area: SlotName;
  t: Translate;
  children: ReactNode;
}) {
  switch (area) {
    case "announcement":
      return (
        <div data-frame={area}>
          <div className={ANNOUNCEMENT_BAR}>{children}</div>
          <HeaderOutline />
        </div>
      );
    case "navExtra":
      return (
        <div data-frame={area}>
          <HeaderOutline />
          <div className="mt-2 border-y">{children}</div>
        </div>
      );
    case "footer":
      return (
        <div data-frame={area} className="border-t">
          <div className={FOOTER_FRAME}>
            <div className="grid">
              <div className={`${FOOTER_COLUMNS} [grid-area:1/1]`}>
                <SetInMagento className="h-44">
                  <p className="mb-3 heading text-base">{t("footer.categories")}</p>
                  <Lines count={5} />
                </SetInMagento>
              </div>
              {children}
            </div>
          </div>
        </div>
      );
    case "deliveryNote":
      return (
        <div data-frame={area} className={PRODUCT_MAIN}>
          <div className={PRODUCT_COLUMNS}>
            <SetInMagento>
              <div className="aspect-video bg-muted" />
            </SetInMagento>
            <div className={PRODUCT_SUMMARY}>
              <SetInMagento>
                <Lines count={6} />
              </SetInMagento>
              {children}
            </div>
          </div>
        </div>
      );
    case "contact":
      return (
        <div data-frame={area} className={CMS_PAGE_MAIN}>
          <div className={CONTACT_ROW}>
            <SetInMagento className={CONTACT_COLUMN}>
              <div className="flex flex-col gap-4">
                <p className={PAGE_HEADING}>{t("contactPage.title")}</p>
                <Lines count={10} />
              </div>
            </SetInMagento>
            <div data-slot="contact-details" className={CONTACT_DETAILS}>
              <h2 className={CONTACT_DETAILS_TITLE}>{t("contactPage.detailsTitle")}</h2>
              {children}
            </div>
          </div>
        </div>
      );
  }
}
