import { blockImage } from "@/blocks/shared/media";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { embedUrl } from "@/blocks/Video/schema";
import type { VideoProps } from "@/blocks/Video/schema";
import { VideoView } from "@/blocks/Video/view";
import { env } from "@/lib/config/env";
import { translator } from "@/lib/i18n/messages";
import { getStoreConfig } from "@/lib/store/server";

export async function VideoServer({
  puck,
  placement,
  title,
  provider,
  videoId,
  poster,
}: ServerBlockProps<VideoProps>) {
  const config = await getStoreConfig(storeOf(puck));
  const t = translator(config.locale);
  const name = title.trim() || t("blocks.video.label");
  const video = {
    title: name,
    src: embedUrl(provider, videoId),
    poster: blockImage(poster, env.magentoMediaOrigin),
    playLabel: t("blocks.video.play", { title: name }),
  };
  return <VideoView placement={placement} {...video} />;
}
