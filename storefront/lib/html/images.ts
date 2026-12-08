import type { ImageLoader } from "next/image";

import { IMAGE_SIZES } from "@/lib/image/sizes";
import { IMAGE_QUALITY, IMAGE_WIDTHS, imageUrl } from "@/lib/image/url";

/**
 * What the HTML sanitiser needs from the image pipeline (spec 03 section 7): the loader rule
 * `next/image` uses, the width ladder and the one quality. `MAGENTO_HTML_IMAGES` is the real one.
 */
export type HtmlImages = {
  readonly loader: ImageLoader;
  readonly widths: readonly number[];
  readonly quality: number;
  /** The `sizes` value of the component family that renders the HTML. */
  readonly sizes: string;
};

/**
 * The image pipeline for HTML the `fetch*` operations sanitise: the resizer's URL builder (the
 * function behind `images.loaderFile`; `lib/image/loader.ts` itself is `'use client'` and cannot be
 * called on the server), the ladder, the quality and the `content` family's `sizes`.
 */
export const MAGENTO_HTML_IMAGES: HtmlImages = {
  loader: ({ src, width }) => imageUrl(src, width),
  widths: IMAGE_WIDTHS,
  quality: IMAGE_QUALITY,
  sizes: IMAGE_SIZES.content,
};

export type ResponsiveImage = {
  readonly src: string;
  readonly srcset?: string;
  readonly sizes?: string;
};

/**
 * `src`, `srcset` and `sizes` for a Magento media URL, every URL made by the loader.
 * `intrinsicWidth` is the `width` attribute of the `<img>`, when the HTML has a numeric one:
 * the image then never asks for more than twice that width.
 */
export function responsiveImage(
  src: string,
  intrinsicWidth: number | undefined,
  images: HtmlImages,
): ResponsiveImage {
  const ladder = [...images.widths]
    .filter((w) => Number.isInteger(w) && w > 0)
    .sort((a, b) => a - b);
  if (ladder.length === 0) return { src };

  const atLeast = (width: number) => ladder.find((w) => w >= width) ?? ladder.at(-1)!;
  const widths =
    intrinsicWidth === undefined ? ladder : ladder.filter((w) => w <= atLeast(intrinsicWidth * 2));
  const url = (width: number) => images.loader({ src, width, quality: images.quality });

  const fallback = url(intrinsicWidth === undefined ? ladder.at(-1)! : atLeast(intrinsicWidth));
  const candidates = new Map<string, number>();
  for (const width of widths) {
    const candidate = url(width);
    if (!candidates.has(candidate)) candidates.set(candidate, width);
  }
  if (candidates.size < 2) return { src: fallback };

  return {
    src: fallback,
    srcset: [...candidates].map(([candidate, width]) => `${candidate} ${width}w`).join(", "),
    sizes:
      intrinsicWidth === undefined
        ? images.sizes
        : `(max-width: ${intrinsicWidth}px) 100vw, ${intrinsicWidth}px`,
  };
}
