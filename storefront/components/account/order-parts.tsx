import { CircleCheckIcon, CircleXIcon, ClockIcon, InfoIcon } from "lucide-react";

import { badgeVariants } from "@/components/ui/badge-variants";
import { Image } from "@/components/ui/image";
import { Placeholder } from "@/components/ui/placeholder";
import type { AccountMoney, OrderImage, OrderTone, OrderTracking } from "@/lib/customer/types";
import { formatDate } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import type { Translate } from "@/lib/i18n/messages";

// The parts every order view shares: Magento's status as a badge, its amounts and dates in the
// store's locale, and the products' small images. No amount is computed here (spec 00 rule 17).

const TONES = {
  shipped: { variant: "success", Icon: CircleCheckIcon },
  refunded: { variant: "outline", Icon: InfoIcon },
  canceled: { variant: "outline", Icon: CircleXIcon },
  open: { variant: "secondary", Icon: ClockIcon },
} as const;

/** Magento's status, as a word with an icon (never colour alone); a placeholder while it is read. */
export function OrderStatus({ status, tone }: { status: string | null; tone: OrderTone }) {
  const { variant, Icon } = TONES[tone];
  return (
    <span data-slot="order-status" className={badgeVariants({ variant })}>
      <Icon aria-hidden="true" />
      {status ?? <Placeholder chars={7} />}
    </span>
  );
}

/** An amount Magento gave, in its own currency. */
export function money(amount: AccountMoney | null, locale: string): string {
  return amount ? formatMoney(amount.value, { locale, currency: amount.currency }) : "";
}

export function orderDay(date: string, locale: string): string {
  return formatDate(date, locale);
}

/** A product's image in a 4:5 box `width` wide, through the resizer; the box alone without one. */
export function OrderThumb({ image, width }: { image: OrderImage | null; width: number }) {
  const height = Math.round((width * 5) / 4);
  return (
    <span
      data-slot="order-image"
      className="block aspect-[4/5] shrink-0 bg-muted"
      style={{ width }}
    >
      {image && (
        <Image
          src={image.url}
          alt=""
          width={width}
          height={height}
          sizes={`${width}px`}
          className="block size-full object-cover"
        />
      )}
    </span>
  );
}

/** A shipment's carriers and numbers; one press selects a whole number, to copy it. */
export function ShipmentTracks({
  tracking,
  t,
}: {
  tracking: readonly OrderTracking[];
  t: Translate;
}) {
  if (tracking.length === 0) {
    return <p className="m-0 text-muted-foreground">{t("accountPages.noTracking")}</p>;
  }
  return tracking.map((track, row) => (
    <p key={row} className="m-0 wrap-label">
      {track.title}
      {track.number && (
        <>
          {" · "}
          <span className="figure select-all">{track.number}</span>
        </>
      )}
    </p>
  ));
}
