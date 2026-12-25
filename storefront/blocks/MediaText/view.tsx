import { cn } from "cn";

import { anchorId } from "@/lib/html/anchor";
import type { ReactNode } from "react";

import { ActionLink } from "@/blocks/shared/action-link";
import type { ResolvedAction } from "@/blocks/shared/action-link";
import { BlockImageView } from "@/blocks/shared/block-image";
import { MEDIA_TEXT_ASPECTS } from "@/blocks/MediaText/schema";
import { ASPECTS, chosenFrame } from "@/blocks/shared/media";
import type { BlockImage } from "@/blocks/shared/media";
import { DEFAULT_HEADING, surface } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BLOCK_COLUMN, BLOCK_HEADING } from "@/blocks/shared/styles";

/**
 * Image and text side by side from md, the image first or last, stacked below it (the Home boards,
 * DS-11); paragraphs are the text's blank-line breaks. `details` sits between the text and the
 * button (the Studio board's products and prices). `headingStyle`, `background`, the image's frame and
 * focal point and the button's style are the editor's choices (#331, D-137); their defaults are the
 * look before them: an `h2` at the start, the page's background, 3:2, the outline button.
 */
export function MediaTextView({
  image,
  imagePosition,
  heading,
  text,
  action,
  details = null,
  headingStyle: options = DEFAULT_HEADING,
  background = "default",
  placement,
}: {
  image: BlockImage | null;
  imagePosition: "start" | "end";
  heading: string;
  text: string;
  action: ResolvedAction | null;
  details?: ReactNode;
  headingStyle?: HeadingOptions;
  background?: Background;
  placement?: BlockPlacement;
}) {
  // Its heading carries its anchor (D-108), so "#…" links land on it; the band is named by the
  // heading\'s text, never by an id that another heading of the same text could share.
  const headingId = anchorId(heading);
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const Heading = options.level;
  const centred = options.align === "center";
  const fill = surface(background, { band: true });
  const frame = chosenFrame(image, MEDIA_TEXT_ASPECTS);
  return (
    <section
      data-block="media-text"
      data-band=""
      id={placement?.id}
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      aria-label={heading || undefined}
      className={cn(placement?.className, fill.className) || placement?.className}
    >
      <div
        className={cn(BLOCK_COLUMN, "flex flex-wrap items-center gap-x-12 gap-y-6 md:flex-nowrap")}
      >
        {image ? (
          <div
            className={cn("min-w-0 flex-[1_1_480px]", imagePosition === "end" && "md:order-last")}
          >
            <div
              data-slot="media-text-image"
              className={cn(
                "relative",
                ASPECTS[frame ?? "3:2"].className,
                "overflow-hidden bg-muted",
              )}
            >
              <BlockImageView image={image} sizes="mediaText" frame={frame} />
            </div>
          </div>
        ) : null}
        <div
          className={cn(
            "flex min-w-0 flex-[1_1_400px] flex-col gap-4",
            // Centred words; the products' table keeps the column's width.
            centred && "items-center text-center *:data-[slot=media-text-prices]:self-stretch",
          )}
        >
          {heading ? (
            <Heading id={headingId} className={BLOCK_HEADING}>
              {heading}
            </Heading>
          ) : null}
          {paragraphs.map((paragraph, index) => (
            <p key={index} className="max-w-[52ch] whitespace-pre-line">
              {paragraph}
            </p>
          ))}
          {details}
          {action ? (
            <div>
              <ActionLink action={action} look="secondary" size="default" />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
