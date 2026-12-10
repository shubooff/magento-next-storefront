import { cn } from "cn";

import { anchorId } from "@/lib/html/anchor";
import { ActionLink } from "@/blocks/shared/action-link";
import type { ResolvedAction } from "@/blocks/shared/action-link";
import { BlockImageView } from "@/blocks/shared/block-image";
import { LazyHeroVideo } from "@/blocks/Hero/lazy";
import { HERO_ASPECTS } from "@/blocks/Hero/schema";
import { ASPECTS, chosenFrame } from "@/blocks/shared/media";
import type { BlockImage } from "@/blocks/shared/media";
import { DEFAULT_HEADING } from "@/blocks/shared/options";
import type { HeadingOptions } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BLOCK_COLUMN } from "@/blocks/shared/styles";

/**
 * The Hero, for the live site and the editor canvas alike (the Home boards, DS-11): the words beside
 * the image from md, under it on phones, in a band with a hairline below. Its heading is the
 * content's; `level` 1 when it is the page's heading too (a home page that names none, D-108). The
 * main button is the signal one and the second outlined, whichever of them resolves. `preload`: the
 * Hero leads the page, so its image is the page's likely LCP element (spec 03, section 1). `video`:
 * a background loop over the image, which stays its poster; without an image, none. `headingStyle`: its
 * level when it is not the page's heading, and the alignment of its words (#331, D-137); its image's
 * frame is the editor's choice or 4:3, cropped around the image's focal point. From md the image's
 * box stretches to its words' height and keeps to its column's width (#414, D-155): the frame's ratio
 * is its least height, never its width.
 */
export function HeroView({
  eyebrow = "",
  title,
  subtitle,
  image = null,
  primary = null,
  secondary = null,
  preload = false,
  video = null,
  level = 2,
  headingStyle: heading = DEFAULT_HEADING,
  placement,
}: {
  eyebrow?: string;
  title: string;
  subtitle: string;
  image?: BlockImage | null;
  primary?: ResolvedAction | null;
  secondary?: ResolvedAction | null;
  preload?: boolean;
  video?: { readonly src: string; readonly pause: string; readonly play: string } | null;
  level?: 1 | 2;
  headingStyle?: HeadingOptions;
  placement?: BlockPlacement;
}) {
  // Its heading carries its anchor (D-108), so "#…" links land on it; the band is named by the
  // heading\'s text, never by an id that another heading of the same text could share.
  const headingId = anchorId(title);
  const Heading = level === 1 ? "h1" : heading.level;
  const centred = heading.align === "center";
  const frame = chosenFrame(image, HERO_ASPECTS);
  return (
    <section
      data-block="hero"
      data-band=""
      data-width={placement?.width}
      aria-label={title || undefined}
      className={cn(placement?.className, "border-b")}
    >
      <div className={cn(BLOCK_COLUMN, "flex flex-wrap-reverse items-stretch md:flex-nowrap")}>
        <div
          className={cn(
            "flex min-w-0 flex-[1_1_420px] flex-col justify-center gap-5 py-10 edge:ps-4 md:pr-12 md:edge:ps-8",
            centred && "items-center text-center",
          )}
        >
          {eyebrow ? <p className="text-xs text-muted-foreground">{eyebrow}</p> : null}
          <Heading id={headingId} className="heading text-2xl md:text-3xl">
            {title}
          </Heading>
          {subtitle ? <p className="max-w-[46ch] text-base">{subtitle}</p> : null}
          {primary || secondary ? (
            <div className={cn("flex flex-wrap gap-2", centred && "justify-center")}>
              {primary ? <ActionLink action={primary} look="primary" /> : null}
              {secondary ? <ActionLink action={secondary} look="secondary" /> : null}
            </div>
          ) : null}
        </div>
        {image ? (
          <div className="min-w-0 flex-[1_1_640px] md:border-l">
            <div
              data-slot="hero-image"
              className={cn(
                "relative",
                ASPECTS[frame ?? "4:3"].className,
                "h-full w-full bg-muted",
              )}
            >
              <BlockImageView
                image={image}
                sizes={placement?.width === "bleed" ? "heroSplitEdge" : "heroSplit"}
                preload={preload}
                frame={frame}
              />
              {video ? (
                <LazyHeroVideo
                  src={video.src}
                  labels={{ pause: video.pause, play: video.play }}
                  position={image.position}
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
