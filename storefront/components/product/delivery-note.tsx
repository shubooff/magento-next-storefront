import { InfoIcon } from "lucide-react";

import { NoticeText } from "@/blocks/Notice/view";
import { getCmsBlock } from "@/lib/cms/server";
import { SLOTS, slotNotice } from "@/lib/cms/slots";
import type { StoreContext } from "@/lib/store/request";

/**
 * The delivery note near the buy box (spec 03, section 4): the global CMS block
 * `storefront-delivery-note`, beside an information icon, in the static shell. Exact delivery prices
 * need an address and are shown only in checkout. No block, or an empty one, shows nothing.
 */
export async function DeliveryNote({ store }: { store: StoreContext }) {
  const notice = await slotNotice(store, await getCmsBlock(store, SLOTS.deliveryNote));
  if (!notice) return null;
  return (
    <div data-slot="delivery-note" className="flex items-start gap-2.5 rounded-md border p-3">
      <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>
        <NoticeText text={notice.text} action={notice.action} />
      </p>
    </div>
  );
}
