"use client";

import type { ComponentConfig } from "@puckeditor/core";

import { HERO_ASPECTS, HERO_LAYOUTS, HERO_SIDES } from "@/blocks/Hero/schema";
import type { HeroProps } from "@/blocks/Hero/schema";
import { HeroView } from "@/blocks/Hero/view";
import { cmsImageSrc } from "@/blocks/fields/schema";
import { imageField, videoField } from "@/blocks/fields/editor";
import { buttonField } from "@/blocks/shared/action.editor";
import { blockImage } from "@/blocks/shared/media";
import { editorMetadata, previewAction } from "@/blocks/shared/preview.editor";
import { noButton } from "@/blocks/shared/action";
import { headingOptions } from "@/blocks/shared/options";
import { HEADING_DEFAULTS, HEADING_FIELDS } from "@/blocks/shared/options.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";

const m = en.blocks.hero;

/** The image's field in each layout: its own frame is 4:3 beside the words, 21:9 across. */
const IMAGE_FIELDS = {
  split: imageField<HeroProps["image"]>({ label: m.image, frame: "4:3", aspects: HERO_ASPECTS }),
  overlay: imageField<HeroProps["image"]>({ label: m.image, frame: "21:9", aspects: HERO_ASPECTS }),
};

export const heroEditor: ComponentConfig<Placed<Omit<HeroProps, "id">>> = {
  label: m.label,
  fields: {
    eyebrow: { type: "text", label: m.eyebrow },
    title: { type: "text", label: m.title },
    ...HEADING_FIELDS,
    subtitle: { type: "textarea", label: m.subtitle },
    layout: {
      type: "radio",
      label: m.layout,
      options: HERO_LAYOUTS.map((value) => ({ value, label: m.layouts[value] })),
    },
    wordsSide: {
      type: "radio",
      label: m.wordsSide,
      options: HERO_SIDES.map((value) => ({ value, label: m.sides[value] })),
    },
    image: IMAGE_FIELDS.split,
    phoneImage: imageField({ label: m.phoneImage, focus: false }),
    video: videoField({ label: m.video }),
    primary: buttonField(m.primary, "primary"),
    secondary: buttonField(m.secondary, "secondary"),
  },
  defaultProps: {
    eyebrow: "",
    title: m.defaultTitle,
    subtitle: "",
    image: null,
    primary: noButton("primary"),
    secondary: noButton("secondary"),
    video: null,
    layout: "split",
    phoneImage: null,
    wordsSide: "start",
    ...HEADING_DEFAULTS,
  },
  // Only what the layout draws is asked for (#332); what is stored for the other one stays.
  resolveFields: (data, { fields }) => {
    const overlay = data.props.layout === "overlay";
    return {
      ...fields,
      image: overlay ? IMAGE_FIELDS.overlay : IMAGE_FIELDS.split,
      phoneImage: { ...fields.phoneImage, visible: overlay },
      video: { ...fields.video, visible: !overlay },
    };
  },
  render: ({ puck, image, primary, secondary, video, placement, layout, phoneImage, ...props }) => {
    const metadata = editorMetadata(puck);
    return (
      <HeroView
        placement={placement}
        eyebrow={props.eyebrow}
        title={props.title}
        subtitle={props.subtitle}
        image={blockImage(image ?? null, metadata.mediaOrigin)}
        layout={layout}
        wordsSide={props.wordsSide}
        phoneImage={blockImage(phoneImage ?? null, metadata.mediaOrigin)}
        headingStyle={headingOptions(props)}
        primary={previewAction(primary)}
        secondary={previewAction(secondary)}
        video={
          video && image && layout !== "overlay"
            ? {
                src: cmsImageSrc(metadata.mediaOrigin, video.path),
                pause: m.pauseVideo,
                play: m.playVideo,
              }
            : null
        }
      />
    );
  },
};
