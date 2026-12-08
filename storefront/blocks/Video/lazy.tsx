"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import type { ReactNode } from "react";

import type { VideoProps } from "@/blocks/Video/frame";

// Its own chunk (#277): the server Puck config reaches every block, so every route that renders CMS
// content would otherwise load the Video block's code whether or not a video is on it. next/dynamic
// (not React.lazy): on the server it adds the chunk to the page's preloads, so the block hydrates
// with the page, not after a request it would start only then (a click before that was lost).
// Without `loading` it adds no Suspense boundary of its own; the one below shows the frame.
const Player = dynamic(() => import("@/blocks/Video/player").then((module) => module.VideoPlayer));

/**
 * The Video block's player, its code loaded where a video is. On a client-side
 * navigation `frame`, the same frame rendered by the server, shows until the code has loaded.
 */
export function LazyVideo({ frame, ...props }: VideoProps & { frame: ReactNode }) {
  return (
    <Suspense fallback={frame}>
      <Player {...props} />
    </Suspense>
  );
}
