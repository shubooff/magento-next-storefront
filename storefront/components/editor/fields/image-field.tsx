"use client";

import { FieldLabel } from "@puckeditor/core";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

import { z } from "zod";

import {
  cmsImageSrc,
  IMAGE_ASPECTS,
  imageSchema,
  MAX_UPLOAD_BYTES,
  UPLOAD_TYPES,
} from "@/blocks/fields/schema";
import type { CmsImage, ImageAspect, ImageFocus } from "@/blocks/fields/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldDescription, FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatMegabytes } from "@/lib/format/file-size";
import { createTranslator } from "@/lib/i18n/translate";
import { imageUrl } from "@/lib/image/url";
import { en } from "@/messages/en";

import { uploadImage } from "./editor-api";
import { useMediaOrigin } from "./media-origin";

// The image field (spec 04, sections 4.3 and 6): uploads to Magento's media folder through
// `/editor/api/upload` and stores `{ path, width, height, alt }`. A file of 3.5 MB or more, or of
// another type, is refused here before anything is sent. A block that crops its image also stores
// the point the crop keeps (`focus`) and, where it offers frames besides its own, the frame (`aspect`;
// #331, D-137): picked on the image or with two sliders, and chosen from the block's short list.

const t = createTranslator(en);
const o = en.blocks.options;
const ACCEPT = UPLOAD_TYPES.join(",");

const framed = imageSchema.extend({ aspect: z.enum(IMAGE_ASPECTS).optional() });

/**
 * The stored image, if well formed for the field: with a focal point only where the block crops its
 * image (`focus`), and a frame only from the block's list (`aspects`).
 */
export function imageOf(
  value: unknown,
  { focus = true, aspects = [] }: { focus?: boolean; aspects?: readonly ImageAspect[] } = {},
): CmsImage | null {
  const parsed = framed.safeParse(value);
  if (!parsed.success) return null;
  const image = parsed.data;
  if (!focus && image.focus) return null;
  if (image.aspect && !aspects.includes(image.aspect)) return null;
  return image;
}

/** The image with its focal point, none stored for the centre (the look before #331). */
export function withFocus(image: CmsImage, focus: ImageFocus): CmsImage {
  const { focus: _old, ...rest } = image;
  return focus.x === 50 && focus.y === 50 ? rest : { ...rest, focus };
}

/** The image in a frame, none stored for the block's own frame. */
export function withAspect(image: CmsImage, aspect: ImageAspect | null): CmsImage {
  const { aspect: _old, ...rest } = image;
  return aspect ? { ...rest, aspect } : rest;
}

const NO_ASPECTS: readonly ImageAspect[] = [];

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

/** The message for a file over the limit, the same whether this field or the server refuses it. */
const tooLarge = (bytes: number) =>
  t("editor.fields.imageTooLarge", { size: formatMegabytes(bytes, "en") });

/** Why a file is refused before it is sent, or null when it may be uploaded. */
export function uploadProblem(file: {
  readonly size: number;
  readonly type: string;
}): string | null {
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type))
    return en.editor.fields.imageWrongType;
  if (file.size >= MAX_UPLOAD_BYTES) return tooLarge(file.size);
  return null;
}

export function ImageField({
  label,
  value,
  onChange,
  readOnly,
  focus = false,
  frame,
  aspects = NO_ASPECTS,
}: {
  label: string;
  value: unknown;
  onChange: (value: CmsImage | null) => void;
  readOnly?: boolean | undefined;
  /** The block crops its image: the editor picks the point the crop keeps. */
  focus?: boolean;
  /**
   * The block's own frame, and the frames it stores. One equal to its own is kept as stored and
   * shown as the own frame (the Hero's 21:9 in its overlay layout, #332).
   */
  frame?: ImageAspect | undefined;
  aspects?: readonly ImageAspect[];
}) {
  const offered = aspects.filter((aspect) => aspect !== frame);
  const image = useMemo(() => imageOf(value, { focus, aspects }), [value, focus, aspects]);
  const point = image?.focus ?? { x: 50, y: 50 };
  const mediaOrigin = useMediaOrigin();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();
  // The value as it is now, for an upload that finishes after the editor typed alt text meanwhile.
  // The upload's handler reads it after its `await`, outside any effect, so a ref rather than
  // `useEffectEvent`, which React allows only in effects (spec 00 section 3.1).
  const latest = useRef(image);
  useEffect(() => {
    latest.current = image;
  }, [image]);

  function upload(file: File) {
    const refused = uploadProblem(file);
    setProblem(refused);
    if (refused) return;
    startUpload(async () => {
      const result = await uploadImage(file);
      if (result.ok) {
        const uploaded = imageOf(
          {
            path: result.path,
            width: result.width,
            height: result.height,
            alt: latest.current?.alt ?? "",
            // A new picture keeps the frame; its focal point starts at the centre again.
            ...(latest.current?.aspect ? { aspect: latest.current.aspect } : {}),
          },
          { focus, aspects },
        );
        if (uploaded) onChange(uploaded);
        else setProblem(en.editor.fields.imageWrongType);
        return;
      }
      setProblem(
        result.error === "tooLarge"
          ? tooLarge(file.size)
          : result.error === "invalid" && result.message
            ? t("editor.fields.imageRefused", { reason: result.message })
            : result.error === "invalid"
              ? en.editor.fields.imageWrongType
              : result.error === "expired"
                ? en.editor.fields.ended
                : result.error === "forbidden"
                  ? en.editor.fields.imageForbidden
                  : en.editor.fields.imageFailed,
      );
    });
  }

  return (
    <FieldLabel label={label} el="div" readOnly={readOnly}>
      <div data-field="image" className="flex flex-col gap-2">
        {image ? (
          <figure data-slot="image-value" data-path={image.path} className="flex flex-col gap-1">
            {focus && !readOnly ? (
              <div className="relative mx-auto w-fit max-w-full">
                {/* oxlint-disable-next-line nextjs/no-img-element, jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- an editor-only preview through the resizer; the click is a pointer shortcut for the two sliders below, which set the same point by keyboard */}
                <img
                  // primitive-exception: the image itself is the control, a click on it picks the point; no primitive is an image
                  data-slot="image-focus-area"
                  src={imageUrl(cmsImageSrc(mediaOrigin, image.path), 320)}
                  alt={image.alt}
                  width={image.width}
                  height={image.height}
                  className="block h-auto max-h-40 w-auto max-w-full cursor-crosshair rounded-md"
                  onClick={(event) => {
                    const box = event.currentTarget.getBoundingClientRect();
                    onChange(
                      withFocus(image, {
                        x: clamp(((event.clientX - box.left) / box.width) * 100),
                        y: clamp(((event.clientY - box.top) / box.height) * 100),
                      }),
                    );
                  }}
                />
                <span
                  aria-hidden="true"
                  data-slot="image-focus-point"
                  className="pointer-events-none absolute size-4 -translate-1/2 rounded-full border-2 border-background bg-foreground shadow"
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                />
              </div>
            ) : (
              // oxlint-disable-next-line nextjs/no-img-element -- an editor-only preview through the resizer
              <img
                src={imageUrl(cmsImageSrc(mediaOrigin, image.path), 320)}
                alt={image.alt}
                width={image.width}
                height={image.height}
                className="h-auto max-h-40 w-full rounded-md object-contain"
              />
            )}
            <figcaption className="text-xs text-muted-foreground">
              {t("editor.fields.imageSize", { width: image.width, height: image.height })}
            </figcaption>
          </figure>
        ) : null}
        {readOnly ? null : (
          <>
            <input
              ref={input}
              id={`${id}-file`}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) upload(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => input.current?.click()}
            >
              {uploading
                ? en.editor.fields.imageUploading
                : image
                  ? en.editor.fields.imageReplace
                  : en.editor.fields.imageUpload}
            </Button>
          </>
        )}
        {problem ? <FieldError data-slot="image-problem">{problem}</FieldError> : null}
        {image ? (
          <>
            <Label htmlFor={`${id}-alt`} size="sm">
              {en.editor.fields.imageAlt}
            </Label>
            <Input
              id={`${id}-alt`}
              size="sm"
              value={image.alt}
              maxLength={300}
              readOnly={readOnly}
              aria-describedby={`${id}-alt-hint`}
              onChange={(event) => onChange({ ...image, alt: event.target.value })}
            />
            <FieldDescription id={`${id}-alt-hint`}>
              {en.editor.fields.imageAltHint}
            </FieldDescription>
            {frame && aspects.length > 0 ? (
              <>
                <Label htmlFor={`${id}-aspect`} size="sm">
                  {o.frame}
                </Label>
                {/* The native select: a short list of words, which the browser draws best. */}
                <NativeSelect
                  id={`${id}-aspect`}
                  size="sm"
                  value={image.aspect && image.aspect !== frame ? image.aspect : ""}
                  disabled={readOnly}
                  onChange={(event) =>
                    onChange(withAspect(image, (event.target.value as ImageAspect) || null))
                  }
                >
                  <NativeSelectOption value="">
                    {t("blocks.options.frameOwn", { aspect: frame })}
                  </NativeSelectOption>
                  {offered.map((aspect) => (
                    <NativeSelectOption key={aspect} value={aspect}>
                      {aspect}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </>
            ) : null}
            {focus ? (
              <fieldset className="flex flex-col gap-1" aria-describedby={`${id}-focus-hint`}>
                <legend className="text-xs font-medium">{o.focus}</legend>
                <FieldDescription id={`${id}-focus-hint`}>{o.focusHint}</FieldDescription>
                {(["x", "y"] as const).map((axis) => (
                  <div key={axis} className="flex items-center gap-2">
                    <Label htmlFor={`${id}-focus-${axis}`} size="sm" className="w-20 shrink-0">
                      {axis === "x" ? o.focusAcross : o.focusDown}
                    </Label>
                    <input
                      // primitive-exception: components/ui has no slider; the browser's range input is the editor-only control here
                      id={`${id}-focus-${axis}`}
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={point[axis]}
                      disabled={readOnly}
                      className="min-w-0 flex-1 accent-foreground"
                      onChange={(event) =>
                        onChange(
                          withFocus(image, { ...point, [axis]: clamp(Number(event.target.value)) }),
                        )
                      }
                    />
                    <output htmlFor={`${id}-focus-${axis}`} className="w-8 text-end text-xs">
                      {point[axis]}
                    </output>
                  </div>
                ))}
                {readOnly ? null : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={point.x === 50 && point.y === 50}
                    onClick={() => onChange(withFocus(image, { x: 50, y: 50 }))}
                  >
                    {o.focusCentre}
                  </Button>
                )}
              </fieldset>
            ) : null}
            {readOnly ? null : (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
                {en.editor.fields.imageRemove}
              </Button>
            )}
          </>
        ) : null}
      </div>
    </FieldLabel>
  );
}
