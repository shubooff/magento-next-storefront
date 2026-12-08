import { useState } from "react";

import { VideoFrame } from "@/blocks/Video/frame";
import type { VideoProps } from "@/blocks/Video/frame";

/**
 * The Video block's player: a 16:9 video behind a play button: the poster (or a plain panel) until pressed, then the host's
 * player. The host gets no request, and sets no cookie, before the shopper chooses to play.
 */
export function VideoPlayer(props: VideoProps) {
  const [playing, setPlaying] = useState(false);
  return <VideoFrame {...props} playing={playing} onPlay={() => setPlaying(true)} />;
}
