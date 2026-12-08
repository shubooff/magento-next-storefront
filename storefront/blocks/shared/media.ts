import { cmsImageSrc, IMAGE_ASPECTS, imageFocusSchema } from "@/blocks/fields/schema";
import type { CmsImage, ImageAspect } from "@/blocks/fields/schema";

/**
 * An image ready for a view: its URL on the media host, its size and alt text; `position`, the
 * focal point as `object-position` when the editor moved it off the centre; `aspect`, the frame the
 * editor chose, if any (#331, D-137).
 */
export type BlockImage = {
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly position?: string;
  readonly aspect?: ImageAspect;
};

/**
 * A stored image's URL under Magento's `/media/` on `mediaOrigin`. The shop's `Image` turns it into
 * the resizer's URLs (spec 03, section 7; D-110), so no request reaches Vercel's optimiser.
 */
export function blockImage(image: CmsImage | null, mediaOrigin: string): BlockImage | null {
  if (!image) return null;
  // On the canvas the props are Puck's, unparsed: only a well-formed point or frame is kept.
  const focus = imageFocusSchema.safeParse(image.focus).data;
  const centred = !focus || (focus.x === 50 && focus.y === 50);
  const aspect = (IMAGE_ASPECTS as readonly unknown[]).includes(image.aspect)
    ? image.aspect
    : undefined;
  return {
    src: cmsImageSrc(mediaOrigin, image.path),
    width: image.width,
    height: image.height,
    alt: image.alt,
    ...(centred ? {} : { position: `${focus.x}% ${focus.y}%` }),
    ...(aspect ? { aspect } : {}),
  };
}

/** Each frame's ratio (width / height) and its class (literal, so Tailwind sees it). */
export const ASPECTS: Readonly<Record<ImageAspect, { ratio: number; className: string }>> = {
  "4:3": { ratio: 4 / 3, className: "aspect-[4/3]" },
  "3:2": { ratio: 3 / 2, className: "aspect-[3/2]" },
  "16:9": { ratio: 16 / 9, className: "aspect-video" },
  "21:9": { ratio: 21 / 9, className: "aspect-[21/9]" },
  "4:5": { ratio: 4 / 5, className: "aspect-[4/5]" },
  "1:1": { ratio: 1, className: "aspect-square" },
};

/**
 * A block's frame for its image: the one the editor chose when the block offers it (`offered`), else
 * none, the block's own frame.
 */
export function chosenFrame(
  image: BlockImage | null,
  offered: readonly ImageAspect[],
): ImageAspect | undefined {
  return image?.aspect && offered.includes(image.aspect) ? image.aspect : undefined;
}

/**
 * One length of a `sizes` entry times `factor`: px and vw as whole numbers rounded up (the srcset's
 * ladder reads whole vw shares, `lib/image/props.ts`), anything else in `calc()`.
 */
function scaleLength(length: string, factor: number): string {
  const unit = /^(\d+(?:\.\d+)?)(px|vw)$/.exec(length);
  if (unit) {
    // Rounded to a millionth first, so a float's last digit (100 × 1.1 = 110.00000000000001) does
    // not round a whole length up (#415's review).
    const scaled = Math.round(Number(unit[1]) * factor * 1e6) / 1e6;
    return `${Math.ceil(scaled)}${unit[2]}`;
  }
  return `calc(${length} * ${factor})`;
}

/**
 * The `sizes` of an image that covers a frame the editor chose (`frame`): a frame taller for its
 * width than the image draws the image wider than the frame, by the ratio of the two, so each length
 * is scaled by it and the browser picks a file that is not blurred; a wider frame needs no more than
 * its own width. The block's own frame (no `frame`) keeps the `sizes` it had before #331, so a
 * stored tree, and the page's preload of its image (D-131), are unchanged.
 */
export function coverSizes(
  sizes: string,
  image: Pick<BlockImage, "width" | "height">,
  frame: ImageAspect | undefined,
): string {
  if (!frame) return sizes;
  const factor = image.width / image.height / ASPECTS[frame].ratio;
  if (factor <= 1) return sizes;
  // Up to whole hundredths, after rounding off a float's last digit (1.1 × 100 is 110.00000000000001).
  const rounded = Math.ceil(Math.round(factor * 1e6) / 1e4) / 100;
  return sizes
    .split(",")
    .map((entry) => {
      const trimmed = entry.trim();
      // A media condition is in parentheses; the length is what follows it.
      const close = trimmed.startsWith("(") ? trimmed.lastIndexOf(")") : -1;
      const condition = close >= 0 ? trimmed.slice(0, close + 1) : "";
      const length = close >= 0 ? trimmed.slice(close + 1).trim() : trimmed;
      return `${condition}${condition ? " " : ""}${scaleLength(length, rounded)}`;
    })
    .join(", ");
}
