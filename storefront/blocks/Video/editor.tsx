"use client";

import type { ComponentConfig } from "@puckeditor/core";

import { imageField } from "@/blocks/fields/editor";
import { blockImage } from "@/blocks/shared/media";
import { editorMetadata, editorTranslate } from "@/blocks/shared/preview.editor";
import { embedUrl } from "@/blocks/Video/schema";
import type { VideoProps } from "@/blocks/Video/schema";
import { VideoPlayer } from "@/blocks/Video/player";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";

const m = en.blocks.video;

export const videoEditor: ComponentConfig<Placed<Omit<VideoProps, "id">>> = {
  label: m.label,
  fields: {
    title: { type: "text", label: m.title },
    provider: {
      type: "radio",
      label: m.provider,
      options: [
        { label: m.youtube, value: "youtube" },
        { label: m.vimeo, value: "vimeo" },
      ],
    },
    videoId: { type: "text", label: m.videoId },
    poster: imageField({ label: m.poster }),
  },
  defaultProps: { title: m.label, provider: "youtube", videoId: "", poster: null },
  render: ({ puck, title, provider, videoId, poster, placement }) => {
    const metadata = editorMetadata(puck);
    const t = editorTranslate();
    const name = title.trim() || t("blocks.video.label");
    return (
      <VideoPlayer
        title={name}
        src={embedUrl(provider, videoId)}
        poster={blockImage(poster ?? null, metadata.mediaOrigin)}
        playLabel={t("blocks.video.play", { title: name })}
        placement={placement}
      />
    );
  },
};
