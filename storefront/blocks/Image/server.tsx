import type { ImageBlockProps } from "@/blocks/Image/schema";
import { ImageView } from "@/blocks/Image/view";
import { resolveHref } from "@/blocks/shared/link.server";
import { blockImage } from "@/blocks/shared/media";
import { leadsPage, storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { env } from "@/lib/config/env";

/**
 * The image on the media host, preloaded when it leads the page, its link resolved; a link that no
 * longer resolves, or whose lookup fails, is left off.
 */
export async function ImageServer({
  id,
  puck,
  placement,
  image,
  caption,
  link,
}: ServerBlockProps<ImageBlockProps>) {
  return (
    <ImageView
      placement={placement}
      image={blockImage(image, env.magentoMediaOrigin)}
      caption={caption}
      // A failed lookup is no link, as one that no longer resolves: the image, and its preload when it
      // leads the page, stay (#273).
      href={await resolveHref(storeOf(puck), link).catch(() => null)}
      preload={leadsPage(puck, id)}
    />
  );
}
