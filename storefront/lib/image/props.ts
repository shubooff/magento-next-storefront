// The <img> props next/image's getImageProps returns, for the props the shop uses, without
// next/image's code (D-110). The shop's Image (components/ui/image.tsx) renders them in the browser
// from its inputs, as next/image's Image does, so neither its client code (about 2.2 KB gzipped of
// prop builder, config and blur placeholder, #276) nor a computed srcset in the RSC payload is
// needed. tests/unit/image-paths.test.tsx runs this and getImageProps' own code on the shop's images
// and asserts the same props, so a next/image upgrade that changes its output fails there.
//
// Mirrors next/dist/shared/lib/get-img-props.js (Next.js 16.4) for a custom loader: no static
// imports, layouts, placeholders or SVG rules (those apply to the default loader only).

import type { CSSProperties, ImgHTMLAttributes } from "react";

import { IMAGE_CONFIG_SIZES, imageUrl } from "@/lib/image/url";

/** The resizer's URL builder as a next/image loader: the function `lib/image/loader.ts` wraps. */
export function imageLoader({ src, width }: { src: string; width: number }): string {
  return imageUrl(src, width);
}

type Common = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  "src" | "srcSet" | "sizes" | "width" | "height" | "loading" | "placeholder" | "children"
> & {
  src: string;
  alt: string;
  sizes?: string;
  loading?: "eager" | "lazy";
  /** The page's one LCP image: never lazy (the caller adds the preload). */
  preload?: boolean;
  quality?: number;
};

/** What the shop passes: a frame the image fills, or a fixed size. */
export type ImageInput = Common &
  (
    | { fill: true; width?: never; height?: never }
    | { fill?: false; width: number | `${number}`; height: number | `${number}` }
  );

export type ImgProps = ImgHTMLAttributes<HTMLImageElement> & { src: string; alt: string };

const ALL_SIZES = [...IMAGE_CONFIG_SIZES.deviceSizes, ...IMAGE_CONFIG_SIZES.imageSizes].sort(
  (a, b) => a - b,
);
const SMALLEST_DEVICE = Math.min(...IMAGE_CONFIG_SIZES.deviceSizes);

function toInt(value: number | string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? value : Number.NaN;
  return /^[0-9]+$/.test(value) ? Number.parseInt(value, 10) : Number.NaN;
}

/** next/image's widths: from `sizes`' smallest viewport share, else once and twice the width. */
function widthsFor(width: number | undefined, sizes: string | undefined) {
  if (sizes) {
    const shares = [...sizes.matchAll(/(^|\s)(1?\d?\d)vw/g)].map((match) => Number(match[2]));
    if (shares.length > 0) {
      const smallest = Math.min(...shares) * 0.01;
      return { widths: ALL_SIZES.filter((s) => s >= SMALLEST_DEVICE * smallest), kind: "w" };
    }
    return { widths: ALL_SIZES, kind: "w" };
  }
  if (width === undefined) return { widths: [...IMAGE_CONFIG_SIZES.deviceSizes], kind: "w" };
  const largest = ALL_SIZES[ALL_SIZES.length - 1]!;
  const widths = [
    ...new Set([width, width * 2].map((w) => ALL_SIZES.find((p) => p >= w) ?? largest)),
  ];
  return { widths, kind: "x" };
}

const FILL: CSSProperties = {
  position: "absolute",
  height: "100%",
  width: "100%",
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
};

/** The props getImageProps returns for `input` with the resizer's loader, undefined ones left out. */
export function imageProps(input: ImageInput): ImgProps {
  const {
    src,
    sizes,
    preload = false,
    loading,
    className,
    quality: _quality,
    width,
    height,
    fill = false,
    style,
    fetchPriority,
    decoding = "async",
    ...rest
  } = input;
  const widthInt = toInt(width);
  const unoptimized = !src || src.startsWith("data:") || src.startsWith("blob:");
  const isLazy = !unoptimized && !preload && (loading === "lazy" || loading === undefined);

  let sources: { src: string; srcSet?: string; sizes?: string };
  if (unoptimized) {
    sources = { src };
  } else {
    const { widths, kind } = widthsFor(widthInt, sizes);
    sources = {
      sizes: !sizes && kind === "w" ? "100vw" : sizes,
      srcSet: widths
        .map((w, i) => `${imageLoader({ src, width: w })} ${kind === "w" ? w : i + 1}${kind}`)
        .join(", "),
      src: imageLoader({ src, width: widths[widths.length - 1]! }),
    };
  }

  const props: Record<string, unknown> = {
    ...rest,
    loading: isLazy ? "lazy" : loading,
    fetchPriority,
    width: fill ? undefined : widthInt,
    height: fill ? undefined : toInt(height),
    decoding,
    className,
    style: { ...(fill ? FILL : {}), color: "transparent", ...style },
    sizes: sources.sizes,
    srcSet: sources.srcSet,
    src: sources.src,
  };
  for (const [key, value] of Object.entries(props)) if (value === undefined) delete props[key];
  return props as unknown as ImgProps;
}
