import { Image } from "@/components/ui/image";

import { cn } from "cn";

import type { BlockPlacement } from "@/blocks/shared/placement";
import type { BlockImage } from "@/blocks/shared/media";
import { BLOCK_EDGE_GUTTER } from "@/blocks/shared/styles";
import { IMAGE_SIZES } from "@/lib/image/sizes";
import { Link } from "@/components/ui/link";

/**
 * The image at the content column's width, at its own proportions, through the resizer; the caption
 * under it; the whole image a link when it has one that resolves. `preload`: the block leads the page,
 * and its image is the page's one preloaded image (spec 03, section 1).
 */
export function ImageView({
  image,
  caption,
  href,
  preload = false,
  placement,
}: {
  image: BlockImage | null;
  caption: string;
  href: string | null;
  preload?: boolean;
  placement?: BlockPlacement;
}) {
  if (!image) return null;
  const text = caption.trim();
  const picture = (
    <Image
      src={image.src}
      alt={image.alt}
      width={image.width}
      height={image.height}
      // Edge to edge (D-133), the window's width; otherwise the column's.
      sizes={placement?.width === "bleed" ? IMAGE_SIZES.hero : IMAGE_SIZES.block}
      preload={preload}
      className="h-auto w-full bg-muted"
    />
  );
  return (
    <figure
      data-block="image"
      id={placement?.id}
      data-width={placement?.width}
      className={cn(placement?.className, "flex flex-col gap-2")}
    >
      {href ? (
        <Link href={href} className="block outline-none focus-visible:focus-ring">
          {picture}
        </Link>
      ) : (
        picture
      )}
      {text ? (
        <figcaption className={cn("text-sm text-muted-foreground", BLOCK_EDGE_GUTTER)}>
          {text}
        </figcaption>
      ) : null}
    </figure>
  );
}
