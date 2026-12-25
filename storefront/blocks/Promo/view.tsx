import { cn } from "cn";
import { Image } from "@/components/ui/image";

import type { BlockPlacement } from "@/blocks/shared/placement";
import type { ResolvedAction } from "@/blocks/shared/action-link";
import type { BlockImage } from "@/blocks/shared/media";
import { Link } from "@/components/ui/link";
import { textLinkVariants } from "@/components/ui/text-link-variants";

/** A promotion ready to show: its image on the media host and its resolved link. */
export type ResolvedPromo = { readonly image: BlockImage | null; readonly action: ResolvedAction };

/** The promotion's image size in the menu: a quarter of the 1440 px frame, less the gaps. */
export const PROMO_SIZES = "(min-width: 1440px) 326px, 25vw";

/** The image's size on a page: a third of the window, too small at the column's width (#721). */
export const PAGE_PROMO_SIZES = "(min-width: 768px) 33vw, 100vw";

/** The promotion's image in a 4:3 frame. */
function PromoImage({ image, sizes = PROMO_SIZES }: { image: BlockImage; sizes?: string }) {
  return (
    <div className="relative aspect-4/3 overflow-hidden">
      <Image
        src={image.src}
        alt={image.alt}
        fill
        sizes={sizes}
        className="bg-muted object-cover"
        // Its focal point (#331, D-137), the one inline style a block draws.
        style={image.position ? { objectPosition: image.position } : undefined}
      />
    </div>
  );
}

/** A promotion as the menu draws it: a 4:3 image and an underlined link under it. */
export function PromoView({
  image,
  action,
  sizes = PROMO_SIZES,
  className,
  placement,
}: ResolvedPromo & { sizes?: string; className?: string; placement?: BlockPlacement }) {
  return (
    <div
      data-block="promo"
      id={placement?.id}
      data-width={placement?.width}
      className={cn(placement?.className, "flex min-w-0 flex-col gap-2", className)}
    >
      {image ? <PromoImage image={image} sizes={sizes} /> : null}
      <Link href={action.href} className={textLinkVariants({ className: "self-start" })}>
        {action.label}
      </Link>
    </div>
  );
}
