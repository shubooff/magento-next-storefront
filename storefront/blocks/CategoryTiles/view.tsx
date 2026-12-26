import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";
import { Image } from "@/components/ui/image";

import { anchorId } from "@/lib/html/anchor";
import { DEFAULT_HEADING, surface } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BLOCK_COLUMN, BLOCK_HEADING } from "@/blocks/shared/styles";
import { Link } from "@/components/ui/link";
import type { CategoryTile } from "@/lib/catalog/types";
import { IMAGE_SIZES } from "@/lib/image/sizes";

/**
 * Category tiles (the Home boards, DS-11): a hairline grid of 4:5 images over each name, two to a
 * row on phones and six from md. Nothing at all when none of its categories is left (spec 04,
 * section 4.3).
 */
export function CategoryTilesView({
  heading,
  categories,
  headingStyle = DEFAULT_HEADING,
  background = "default",
  placement,
}: {
  heading: string;
  categories: readonly CategoryTile[];
  headingStyle?: HeadingOptions;
  background?: Background;
  placement?: BlockPlacement;
}) {
  // Its heading carries its anchor (D-108), so "#…" links land on it; the band is named by the
  // heading\'s text, never by an id that another heading of the same text could share.
  const headingId = anchorId(heading);
  if (categories.length === 0) return null;
  const Heading = headingStyle.level;
  const fill = surface(background, { band: true });
  return (
    <section
      data-block="category-tiles"
      data-band=""
      id={placement?.id}
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      aria-label={heading || undefined}
      className={cn(placement?.className, fill.className) || placement?.className}
    >
      <div className={cn(BLOCK_COLUMN, "flex flex-col gap-5")}>
        {heading ? (
          <Heading
            id={headingId}
            className={cn(
              BLOCK_HEADING,
              headingStyle.align === "center" ? "self-center text-center" : "self-start",
            )}
          >
            {heading}
          </Heading>
        ) : null}
        <ul className="grid grid-cols-2 border-t border-l md:grid-cols-6 *:min-w-0">
          {categories.map((category) => (
            <li key={category.uid} className="border-r border-b bg-card">
              <Link
                href={category.path}
                // Over its neighbours while it has the focus: they are drawn after it, and would
                // cover its frame (#784).
                className="group flex flex-col outline-none focus-visible:relative focus-visible:z-1 focus-visible:focus-ring"
              >
                <span
                  data-slot="category-tile-image"
                  className="relative block aspect-[4/5] bg-muted"
                >
                  {category.image ? (
                    <Image
                      src={category.image.url}
                      alt=""
                      fill
                      sizes={IMAGE_SIZES.categoryTile}
                      className="object-cover"
                    />
                  ) : null}
                </span>
                <span className="flex items-center justify-between gap-2 px-3 py-2.5 font-medium wrap-label group-hover:underline">
                  {category.name}
                  <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
