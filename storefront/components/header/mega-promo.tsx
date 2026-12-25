import { Link } from "@/components/ui/link";
import { NavigationMenuLink } from "@/components/ui/navigation-menu";
import { textLinkVariants } from "@/components/ui/text-link-variants";
import type { ResolvedPromo } from "@/blocks/Promo/view";
import { IMAGE_WIDTHS, imageUrl } from "@/lib/image/url";

/** The promotion's widths: a quarter of the 1440 px frame, at up to twice its density. */
const WIDTHS = IMAGE_WIDTHS.filter((width) => width <= 960);
const SIZES = "(min-width: 1440px) 326px, 25vw";

/**
 * A mega menu panel's promotion (`storefront-nav-extra`'s Promo; spec 04 section 4.6), rendered on
 * the server and handed to the menu's client island as an element, so it adds no client JS: a plain
 * image with the resizer's srcset (next/image is a client component), loaded when the panel opens
 * (it mounts then), and the menu's own link, which closes the panel when followed.
 */
export function MegaPromo({ promo }: { promo: ResolvedPromo }) {
  const { image, action } = promo;
  return (
    // Always the fourth column of the first row, whatever the number of children (the others flow
    // around it).
    <div data-slot="mega-promo" className="col-start-4 row-start-1 flex min-w-0 flex-col gap-2">
      {image ? (
        <div className="relative aspect-4/3 overflow-hidden">
          {/* oxlint-disable-next-line nextjs/no-img-element -- server-rendered with the resizer's srcset: no client JS in the menu */}
          <img
            src={imageUrl(image.src, 640)}
            srcSet={WIDTHS.map((width) => `${imageUrl(image.src, width)} ${width}w`).join(", ")}
            sizes={SIZES}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full bg-muted object-cover"
            // The promotion's focal point (#331, D-137).
            style={image.position ? { objectPosition: image.position } : undefined}
          />
        </div>
      ) : null}
      <NavigationMenuLink
        closeOnClick
        render={<Link href={action.href} prefetch="hover" />}
        className={textLinkVariants()}
      >
        {action.label}
      </NavigationMenuLink>
    </div>
  );
}
