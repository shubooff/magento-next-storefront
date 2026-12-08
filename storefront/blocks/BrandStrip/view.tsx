import { cn } from "cn";

import { anchorId } from "@/lib/html/anchor";
import type { HeadingLevel } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BrandStripMotion } from "@/blocks/BrandStrip/motion";
import { BRAND_STRIP_MAX, BRAND_STRIP_MIN_ENTRIES } from "@/blocks/BrandStrip/schema";
import { Link } from "@/components/ui/link";

/** A brand as the strip shows it: its name and the page it links to, if any. */
export type StripBrand = { readonly label: string; readonly href: string | null };

export type BrandStripLabels = {
  readonly list: string;
  readonly pause: string;
  readonly play: string;
  readonly pauseName: string;
  readonly playName: string;
};

const ENTRY =
  "heading block px-10 py-5 text-xl tracking-[-0.01em] whitespace-nowrap text-foreground no-underline outline-none focus-visible:focus-ring";

/**
 * The brands of one copy of the loop: every brand, then the list again until the copy holds
 * `BRAND_STRIP_MIN_ENTRIES`. Only the first entry of each brand is a real link for assistive
 * technology and the keyboard; the repeats are decoration.
 */
export function stripEntries(brands: readonly StripBrand[]): StripBrand[] {
  const shown = brands.slice(0, BRAND_STRIP_MAX);
  if (shown.length === 0) return [];
  const copies = Math.ceil(BRAND_STRIP_MIN_ENTRIES / shown.length);
  return Array.from({ length: copies }, () => shown).flat();
}

/**
 * The BrandStrip, for the live site and the editor canvas (spec 04, section 4.4; D-087): the shop's
 * brands loop slowly as type, a 40-second loop by transform, the track twice so the loop is seamless.
 * Keyboard focus inside it stops the loop at its start, so the focused brand is the one on screen.
 * Under reduced motion the track stands still at its start, as the Home boards draw it, and scrolls
 * sideways by hand, so every brand can be reached (D-108). Renders nothing without brands.
 */
export function BrandStripView({
  heading,
  brands,
  labels,
  headingLevel: Heading = "h2",
  placement,
}: {
  heading: string;
  brands: readonly StripBrand[];
  labels: BrandStripLabels;
  /** An `h2` unless the editor chose `h3` (#331, D-137); it stays a label beside the Pause button. */
  headingLevel?: HeadingLevel;
  placement?: BlockPlacement;
}) {
  // Its heading carries its anchor (D-108), so "#…" links land on it; the band is named by the
  // heading\'s text, never by an id that another heading of the same text could share.
  const headingId = anchorId(heading);
  const entries = stripEntries(brands);
  if (entries.length === 0) return null;
  const unique = Math.min(brands.length, BRAND_STRIP_MAX);
  const track = [...entries, ...entries];
  return (
    <section
      data-block="brand-strip"
      data-band=""
      data-width={placement?.width}
      aria-label={heading || labels.list}
      className={cn(placement?.className, "border-y bg-card")}
    >
      <BrandStripMotion
        labels={labels}
        heading={
          heading ? (
            <Heading id={headingId} className="text-xs font-medium text-muted-foreground">
              {heading}
            </Heading>
          ) : null
        }
      >
        <ul
          aria-label={labels.list}
          data-slot="brand-strip-track"
          className={cn(
            "flex w-max animate-brand-strip",
            "group-hover/strip:[animation-play-state:paused] group-data-paused/strip:[animation-play-state:paused]",
            // Keyboard focus puts the track at its start, where the focusable first entries are.
            "group-focus-within/strip:animate-none",
            "motion-reduce:animate-none",
          )}
        >
          {track.map((brand, index) => {
            const repeat = index >= unique;
            return (
              <li
                key={index}
                aria-hidden={repeat || undefined}
                data-repeat={repeat ? "" : undefined}
                className="flex items-center"
              >
                {brand.href ? (
                  <Link
                    href={brand.href}
                    prefetch="hover"
                    tabIndex={repeat ? -1 : undefined}
                    className={ENTRY}
                  >
                    {brand.label}
                  </Link>
                ) : (
                  <span className={ENTRY}>{brand.label}</span>
                )}
                <span aria-hidden="true" className="size-1.5 rounded-full bg-input" />
              </li>
            );
          })}
        </ul>
      </BrandStripMotion>
    </section>
  );
}
