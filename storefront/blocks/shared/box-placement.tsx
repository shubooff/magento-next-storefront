import type { ReactNode } from "react";

import type { BlockPlacement } from "@/blocks/shared/placement";

/** The attributes of a block's root: its name, its width as drawn and its placement's classes. */
export type BlockRoot = {
  readonly id?: string | undefined;
  readonly "data-block"?: string;
  readonly "data-width"?: string;
  readonly className?: string;
};

/**
 * A block whose root is a box of its own (a bordered notice, the "On this page" box, a video's
 * frame). Full width, or with space above or below (D-133), an outer element takes the block's name,
 * width and classes, so the space is outside the box's border and a full-width box is padded into the
 * page column; otherwise (the page's default, contained with no space) the box is the block's root,
 * as before #330. `render` draws the box with the root attributes it is given.
 */
export function boxPlacement(
  block: string,
  placement: BlockPlacement | undefined,
  render: (root: BlockRoot) => ReactNode,
): ReactNode {
  const outer =
    placement !== undefined &&
    (placement.width === "full" || placement.above !== "none" || placement.below !== "none");
  if (!outer) {
    return render({
      id: placement?.id,
      "data-block": block,
      "data-width": placement?.width,
      className: placement?.className,
    });
  }
  return (
    <div
      id={placement.id}
      data-block={block}
      data-width={placement.width}
      className={placement.className}
    >
      {render({})}
    </div>
  );
}
