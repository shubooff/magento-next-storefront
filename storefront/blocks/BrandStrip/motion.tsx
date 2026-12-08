"use client";

import { useRef, useState } from "react";
import type { ReactNode } from "react";

import { BLOCK_COLUMN } from "@/blocks/shared/styles";
import { buttonVariants } from "@/components/ui/button-variants";
import { useInView } from "@/lib/hooks/in-view";

/**
 * The strip's motion (spec 07, section 6; spec 11, section 1.1): the track loops by a transform
 * only, and stands still while hovered, while it holds keyboard focus, after the Pause button, while
 * it is off screen or the tab is hidden (keyboard focus puts it back at its start), and always under
 * reduced motion (CSS, so the server's HTML already obeys), where the still row scrolls sideways by
 * hand instead, its edges faded as the board draws them (D-108).
 */
export function BrandStripMotion({
  heading,
  labels,
  children,
}: {
  heading: ReactNode;
  labels: { pause: string; play: string; pauseName: string; playName: string };
  children: ReactNode;
}) {
  const [paused, setPaused] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const away = !useInView(frame, { initial: true });

  return (
    <>
      <div className={`${BLOCK_COLUMN} flex flex-wrap items-center gap-x-4 gap-y-2 pt-3`}>
        {heading}
        <button
          type="button"
          data-slot="brand-strip-pause"
          aria-label={paused ? labels.playName : labels.pauseName}
          className={buttonVariants({ variant: "ghost", size: "sm", className: "ms-auto" })}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? labels.play : labels.pause}
        </button>
      </div>
      <div
        ref={frame}
        data-slot="brand-strip-frame"
        // Focusing a brand past the frame's right edge scrolls the frame; the loop resumes from 0.
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            event.currentTarget.scrollLeft = 0;
        }}
        data-paused={paused || away ? "" : undefined}
        className="group/strip overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_64px,black_calc(100%-64px),transparent)] [scrollbar-width:none] motion-reduce:overflow-x-auto"
      >
        {children}
      </div>
    </>
  );
}
