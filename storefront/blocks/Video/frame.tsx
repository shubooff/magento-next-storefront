import { PlayIcon } from "lucide-react";

import { cn } from "cn";

import { boxPlacement } from "@/blocks/shared/box-placement";
import type { BlockImage } from "@/blocks/shared/media";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { Image } from "@/components/ui/image";
import { IMAGE_SIZES } from "@/lib/image/sizes";

export type VideoProps = {
  title: string;
  src: string;
  poster: BlockImage | null;
  playLabel: string;
  /** Its width and space on the page (D-133). */
  placement?: BlockPlacement;
};

/**
 * The Video block's 16:9 frame: the poster (or a plain panel) behind a play button, or, once
 * playing, the host's player. No hooks: `VideoPlayer` gives it the state, and the server renders it
 * as the frame shown until that code has loaded (`lazy.tsx`, #277), the button disabled meanwhile.
 */
export function VideoFrame({
  title,
  src,
  poster,
  playLabel,
  placement,
  playing = false,
  onPlay,
}: VideoProps & { playing?: boolean; onPlay?: () => void }) {
  return boxPlacement("video", placement, ({ className, ...root }) => (
    <section
      {...root}
      className={cn(
        className,
        "relative aspect-video overflow-hidden rounded-lg bg-muted edge:rounded-none",
      )}
    >
      {playing ? (
        // oxlint-disable-next-line react/iframe-missing-sandbox -- src is only embedUrl()'s YouTube or Vimeo player (schema.ts); a sandbox their players work in is not tested
        <iframe
          src={src}
          title={title}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 size-full border-0"
        />
      ) : (
        <button
          // primitive-exception: the whole poster is the play control, an image with a round play mark, not a button's look
          type="button"
          onClick={onPlay}
          // Inert until its code has loaded (the server's frame on a client-side navigation).
          disabled={onPlay === undefined}
          className="group absolute inset-0 flex size-full items-center justify-center outline-none focus-visible:focus-ring"
        >
          {poster ? (
            // BlockImageView's image (D-110).
            <Image
              src={poster.src}
              alt={poster.alt}
              fill
              sizes={placement?.width === "bleed" ? IMAGE_SIZES.hero : IMAGE_SIZES.content}
              className="object-cover"
              // Its focal point (#331, D-137), the one inline style a block draws.
              style={poster.position ? { objectPosition: poster.position } : undefined}
            />
          ) : null}
          <span className="relative flex size-16 items-center justify-center rounded-full bg-background/90 text-foreground shadow transition-transform group-hover:scale-105">
            <PlayIcon aria-hidden="true" className="size-7 translate-x-0.5" />
          </span>
          <span className="sr-only">{playLabel}</span>
        </button>
      )}
    </section>
  ));
}
