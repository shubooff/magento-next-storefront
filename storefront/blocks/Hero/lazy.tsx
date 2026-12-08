"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { useMediaQuery, usePageLoaded, useSaveData } from "@/lib/hooks/media";

// Its own chunk, requested only when this loader mounts it: every block's client code is otherwise
// one chunk on each route that renders CMS content, so the player would load on routes without a
// video. `ssr: false`: the server renders nothing here.
const HeroVideo = dynamic(() => import("@/blocks/Hero/video").then((module) => module.HeroVideo), {
  ssr: false,
});

/**
 * Where the Hero's background video goes (spec 11, section 1.1; D-106): nothing, and no player code,
 * until the page has loaded on a wide screen without reduced motion or Save-Data; then the player,
 * kept mounted from then on. When those conditions stop holding (a rotation, a resize, reduced
 * motion turned on), the player pauses and hides itself, and a shopper's pause survives (WCAG 2.2.2).
 */
export function LazyHeroVideo(props: {
  src: string;
  labels: { readonly pause: string; readonly play: string };
  /** The poster's focal point (`object-position`, D-137), so the crop holds when the loop plays. */
  position?: string | undefined;
}) {
  const loaded = usePageLoaded();
  const wide = useMediaQuery("desktop");
  const still = useMediaQuery("reducedMotion");
  const saveData = useSaveData();
  const [mounted, setMounted] = useState(false);
  // Set during render (React's pattern for state derived from a change), so it never unmounts.
  if (!mounted && loaded && wide && !still && !saveData) setMounted(true);
  return mounted ? <HeroVideo {...props} /> : null;
}
