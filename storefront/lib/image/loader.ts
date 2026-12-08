"use client";

import type { ImageLoaderProps } from "next/image";

import { imageUrl } from "@/lib/image/url";

// images.loaderFile in next.config.ts: every next/image goes through this, so no request reaches
// Vercel's image optimiser (spec 03, section 7). The quality is fixed by the resizer. The shop's
// Image (components/ui/image.tsx, D-110) uses the same function (`imageLoader`, lib/image/props.ts)
// without next/image.
export default function imageLoader({ src, width }: ImageLoaderProps): string {
  return imageUrl(src, width);
}
