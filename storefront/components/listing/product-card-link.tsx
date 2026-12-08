"use client";

import { useRef } from "react";
import type { ReactNode } from "react";

import { IMAGE_MORPH_EVENT, visibleBox } from "@/components/listing/image-morph";
import { Link } from "@/components/ui/link";
import type { LinkPrefetch } from "@/components/ui/link";
import { mediaMatches } from "@/lib/hooks/media";

/**
 * The product card's link (spec 07 section 8, D-134). When its product page's prefetch has
 * answered, reduced motion is off and the browser has view transitions, the click arms this card's
 * image (`ImageMorphSource`, through `IMAGE_MORPH_EVENT` on the card), which tells the gallery.
 * Otherwise the navigation is a plain one, and no view transition starts.
 */
export function ProductCardLink({
  href,
  prefetch,
  morph,
  className,
  children,
}: {
  href: string;
  prefetch: LinkPrefetch;
  /** The pair's name; undefined for a card without an image. */
  morph: string | undefined;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLAnchorElement | null>(null);
  return (
    <Link
      href={href}
      prefetch={prefetch}
      ref={ref}
      className={className}
      onPrefetchedNavigate={
        morph === undefined
          ? undefined
          : () => {
              if (mediaMatches("reducedMotion")) return;
              if (typeof document.startViewTransition !== "function") return;
              const card = ref.current?.closest("article");
              const source = card?.querySelector('[data-slot="product-card-image"]');
              if (!card || !source || !visibleBox(source)) return;
              card.dispatchEvent(new Event(IMAGE_MORPH_EVENT));
            }
      }
    >
      {children}
    </Link>
  );
}
