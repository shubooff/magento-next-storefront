import type { ReactNode } from "react";

import { cn } from "cn";

import { surface } from "@/blocks/shared/options";
import type { Background } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { FULL_MEASURE, RICH_TEXT } from "@/blocks/shared/styles";

/** Rich text: on the live site the sanitised HTML, in the editor Puck's inline rich-text editor. */
export function RichTextView({
  children,
  background = "default",
  placement,
}: {
  children: ReactNode;
  background?: Background;
  placement?: BlockPlacement;
}) {
  const fill = surface(background);
  return (
    <section
      data-block="rich-text"
      id={placement?.id}
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      className={cn(placement?.className, fill.className, RICH_TEXT, FULL_MEASURE)}
    >
      {children}
    </section>
  );
}
