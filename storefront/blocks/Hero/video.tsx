import { cn } from "cn";
import { PlayIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { useInView } from "@/lib/hooks/in-view";
import { useMediaQuery, usePageLoaded, useSaveData } from "@/lib/hooks/media";

/**
 * The Hero's background loop over its poster image (spec 04, section 4.4; spec 11, section 1.1;
 * D-097), mounted by `LazyHeroVideo` after the page's `load` event, so the poster stays the LCP
 * image. From the desktop breakpoint, while on screen, not under reduced motion or Save-Data, the
 * muted video loads and plays, and shows only once it has frames. It pauses off screen, in a hidden
 * tab and by its button (WCAG 2.2.2); phones keep the poster.
 */
export function HeroVideo({
  src,
  labels,
  position,
}: {
  src: string;
  labels: { readonly pause: string; readonly play: string };
  /** The poster's focal point (D-137): the loop is cropped around the same point. */
  position?: string | undefined;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const wide = useMediaQuery("desktop");
  const still = useMediaQuery("reducedMotion");
  const saveData = useSaveData();
  const loaded = usePageLoaded();
  const onScreen = useInView(video);
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(false);
  const allowed = wide && !still && !saveData;
  const playable = allowed && loaded && onScreen;

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    // A replaced video (the editor's Replace) loads its new file.
    if (playable && element.getAttribute("src") !== src) element.src = src;
    // A video paused by its button keeps its frame and its Play button when allowed again.
    setShown(allowed && element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);
    if (!playable || paused) element.pause();
    else void element.play().catch(() => {});
  }, [allowed, playable, paused, src]);

  useEffect(() => {
    const element = video.current;
    return () => element?.pause();
  }, []);

  return (
    <>
      <video
        ref={video}
        muted
        loop
        playsInline
        preload="none"
        disablePictureInPicture
        aria-hidden="true"
        tabIndex={-1}
        onPlaying={() => {
          if (allowed) setShown(true);
        }}
        data-slot="hero-video"
        data-shown={shown ? "" : undefined}
        className={cn(
          "absolute inset-0 hidden size-full object-cover lg:block motion-reduce:lg:hidden",
          !shown && "invisible",
        )}
        style={position ? { objectPosition: position } : undefined}
      />
      {shown ? (
        <button
          type="button"
          data-slot="hero-video-pause"
          aria-label={paused ? labels.play : labels.pause}
          className={cn(
            buttonVariants({ variant: "outline", size: "icon-sm" }),
            "absolute bottom-3 left-3 hidden lg:inline-flex motion-reduce:lg:hidden",
          )}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? (
            <PlayIcon aria-hidden="true" className="size-3.5" />
          ) : (
            // The Home board's pause mark: two strokes.
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="size-3.5"
            >
              <path d="M8 5v14" />
              <path d="M16 5v14" />
            </svg>
          )}
        </button>
      ) : null}
    </>
  );
}
