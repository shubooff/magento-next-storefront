import type { PromoProps } from "@/blocks/Promo/schema";
import { PromoView } from "@/blocks/Promo/view";
import type { ResolvedPromo } from "@/blocks/Promo/view";
import { resolveAction } from "@/blocks/shared/link.server";
import { blockImage } from "@/blocks/shared/media";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { env } from "@/lib/config/env";
import { IMAGE_SIZES } from "@/lib/image/sizes";
import type { StoreContext } from "@/lib/store/request";

/** The promotion's image on the media host and its link resolved; null without a label or link. */
export async function resolvePromo(
  store: StoreContext,
  { image, label, link }: Pick<PromoProps, "image" | "label" | "link">,
): Promise<ResolvedPromo | null> {
  const action = await resolveAction(store, { label, link });
  return action ? { image: blockImage(image, env.magentoMediaOrigin), action } : null;
}

export async function PromoServer({
  puck,
  placement,
  image,
  label,
  link,
}: ServerBlockProps<PromoProps>) {
  const promo = await resolvePromo(storeOf(puck), { image, label, link });
  return promo ? (
    <PromoView
      placement={placement}
      image={promo.image}
      action={promo.action}
      sizes={IMAGE_SIZES.block}
    />
  ) : null;
}
