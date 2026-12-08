import { VideoFrame } from "@/blocks/Video/frame";
import type { VideoProps } from "@/blocks/Video/frame";
import { LazyVideo } from "@/blocks/Video/lazy";

/**
 * The Video block on the live site: the player, its code loaded where a video is (`lazy.tsx`,
 * #277), and the same frame rendered by the server until that code has loaded.
 */
export function VideoView(props: VideoProps) {
  return <LazyVideo {...props} frame={<VideoFrame {...props} />} />;
}
