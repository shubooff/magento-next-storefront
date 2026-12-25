import type { FaqProps } from "@/blocks/Faq/schema";
import { LazyFaq } from "@/blocks/Faq/lazy";
import { FaqFrame } from "@/blocks/Faq/frame";
import { cn } from "cn";

import { DEFAULT_HEADING, surface } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BLOCK_HEADING, FULL_MEASURE } from "@/blocks/shared/styles";
import { anchorId } from "@/lib/html/anchor";

/**
 * The questions as the design system's accordion (the CmsPage boards, DS-11), the first one open, one
 * open at a time; an answer's blank lines start new paragraphs. The accordion's code loads only where
 * a Faq is (#277); until then, on a client-side navigation, the same questions without client code.
 */
export function FaqView({
  heading,
  items: stored,
  headingStyle = DEFAULT_HEADING,
  background = "default",
  placement,
}: Pick<FaqProps, "heading" | "items"> & {
  headingStyle?: HeadingOptions;
  background?: Background;
  placement?: BlockPlacement;
}) {
  const items = stored.filter((item) => item.question.trim() !== "");
  if (items.length === 0) return null;
  const Heading = headingStyle.level;
  const fill = surface(background);
  return (
    <section
      data-block="faq"
      id={placement?.id}
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      className={cn(
        placement?.className,
        fill.className,
        "flex max-w-190 flex-col gap-2.5",
        FULL_MEASURE,
      )}
    >
      {heading ? (
        <Heading
          id={anchorId(heading)}
          className={cn(BLOCK_HEADING, headingStyle.align === "center" && "text-center")}
        >
          {heading}
        </Heading>
      ) : null}
      <LazyFaq items={items} frame={<FaqFrame items={items} />} />
    </section>
  );
}
