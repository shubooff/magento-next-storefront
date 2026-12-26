import type { ReactNode } from "react";

import { Notice } from "@/components/account/form-parts";
import { ShipmentTracks } from "@/components/account/order-parts";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/components/ui/link";
import { Placeholder } from "@/components/ui/placeholder";
import type { Translate } from "@/lib/i18n/messages";
import { GUEST_ORDER_PAGE } from "@/lib/order/paths";
import type { TrackingRead } from "@/lib/order/types";

// "Track your parcel" (the Account-tracking boards; spec 06 section 4, D-245): a box for each
// shipment the link names, numbered only when there are several, since the link of one shipment does
// not know how many its order has. A link that is not valid, and Magento not answering, say so.

function Frame({ t, busy, children }: { t: Translate; busy?: true; children: ReactNode }) {
  return (
    <section
      data-slot="tracking"
      aria-busy={busy}
      data-footer-waits={busy && ""}
      className="mx-auto flex w-full max-w-120 flex-col gap-4"
    >
      <h1 className="heading m-0 text-[32px] leading-[38px] wrap-label">
        {t("accountPages.trackingTitle")}
      </h1>
      {children}
    </section>
  );
}

const BOX = "flex flex-col gap-2.5 border bg-card p-4";

export function TrackingView({ read, t }: { read: TrackingRead; t: Translate }) {
  if (read.kind === "unavailable") {
    return (
      <Frame t={t}>
        <Notice tone="error">{t("accountPages.trackingUnavailable")}</Notice>
      </Frame>
    );
  }
  if (read.kind === "invalid") {
    return (
      <Frame t={t}>
        <Notice tone="error">{t("accountPages.trackingInvalid")}</Notice>
        <div>
          <Link
            href={GUEST_ORDER_PAGE}
            prefetch="hover"
            className={buttonVariants({ size: "lg", variant: "secondary" })}
          >
            {t("account.findGuestOrder")}
          </Link>
        </div>
      </Frame>
    );
  }
  const { shipments } = read;
  const numbers = shipments.flat().filter((track) => track.number).length;
  return (
    <Frame t={t}>
      {numbers > 0 && (
        <p className="m-0 text-muted-foreground">
          {t(numbers > 1 ? "accountPages.trackingHelpMany" : "accountPages.trackingHelp")}
        </p>
      )}
      {shipments.map((tracking, index) => (
        <div key={index} data-slot="tracking-shipment" className={BOX}>
          {shipments.length > 1 && (
            <h2 className="m-0 text-base leading-6 font-semibold">
              {t("accountPages.shipmentOf", { index: index + 1, count: shipments.length })}
            </h2>
          )}
          <ShipmentTracks tracking={tracking} t={t} />
        </div>
      ))}
    </Frame>
  );
}

/** While the link is read: one number's page, its words unknown. The sentence keeps its wrapping. */
export function TrackingFallback({ t }: { t: Translate }) {
  return (
    <Frame t={t} busy>
      <p className="relative m-0 text-muted-foreground">
        <span className="invisible">{t("accountPages.trackingHelp")}</span>
        <span className="absolute inset-x-0 top-0">
          <Placeholder chars={40} />
        </span>
      </p>
      <div data-slot="tracking-shipment" className={BOX}>
        <p className="m-0">
          <Placeholder chars={28} />
        </p>
      </div>
    </Frame>
  );
}
