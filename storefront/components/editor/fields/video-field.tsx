"use client";

import { FieldLabel } from "@puckeditor/core";
import { useId, useMemo, useRef, useState, useTransition } from "react";

import { MAX_UPLOAD_BYTES, VIDEO_UPLOAD_TYPES, videoSchema } from "@/blocks/fields/schema";
import type { CmsVideo } from "@/blocks/fields/schema";
import { Button } from "@/components/ui/button";
import { formatMegabytes } from "@/lib/format/file-size";
import { createTranslator } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

import { uploadVideo } from "./editor-api";

// The Hero's background video (spec 04, sections 4.4 and 4.5; #227, D-097): an MP4 or WebM through
// `/editor/api/upload`, stored as `{ path }`. A file of 3.5 MB or more, or of another type, is refused
// here before anything is sent. The field shows the file's name, not the video: the canvas plays it.

const t = createTranslator(en);
const ACCEPT = VIDEO_UPLOAD_TYPES.join(",");

export function videoOf(value: unknown): CmsVideo | null {
  const parsed = videoSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The message for a file over the limit, the same whether this field or the server refuses it. */
const tooLarge = (bytes: number) =>
  t("editor.fields.videoTooLarge", { size: formatMegabytes(bytes, "en") });

/** Why a video is refused before it is sent, or null when it may be uploaded. */
export function videoUploadProblem(file: {
  readonly size: number;
  readonly type: string;
}): string | null {
  if (!(VIDEO_UPLOAD_TYPES as readonly string[]).includes(file.type))
    return en.editor.fields.videoWrongType;
  if (file.size >= MAX_UPLOAD_BYTES) return tooLarge(file.size);
  return null;
}

export function VideoField({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string;
  value: unknown;
  onChange: (value: CmsVideo | null) => void;
  readOnly?: boolean | undefined;
}) {
  const video = useMemo(() => videoOf(value), [value]);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();

  function upload(file: File) {
    const refused = videoUploadProblem(file);
    setProblem(refused);
    if (refused) return;
    startUpload(async () => {
      const result = await uploadVideo(file);
      if (result.ok) {
        const uploaded = videoOf({ path: result.path });
        if (uploaded) onChange(uploaded);
        else setProblem(en.editor.fields.videoWrongType);
        return;
      }
      setProblem(
        result.error === "tooLarge"
          ? tooLarge(file.size)
          : result.error === "invalid" && result.message
            ? t("editor.fields.videoRefused", { reason: result.message })
            : result.error === "invalid"
              ? en.editor.fields.videoWrongType
              : result.error === "expired"
                ? en.editor.fields.ended
                : result.error === "forbidden"
                  ? en.editor.fields.videoForbidden
                  : en.editor.fields.imageFailed,
      );
    });
  }

  return (
    <FieldLabel label={label} el="div" readOnly={readOnly}>
      <div data-field="video" className="flex flex-col gap-2">
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {en.editor.fields.videoHint}
        </p>
        {video ? (
          <p data-slot="video-value" data-path={video.path} className="text-xs break-all">
            {video.path.split("/").pop()}
          </p>
        ) : null}
        {readOnly ? null : (
          <>
            <input
              ref={input}
              id={`${id}-file`}
              type="file"
              accept={ACCEPT}
              aria-describedby={`${id}-hint`}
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
                : video
                  ? en.editor.fields.videoReplace
                  : en.editor.fields.videoUpload}
            </Button>
            {video ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
                {en.editor.fields.videoRemove}
              </Button>
            ) : null}
          </>
        )}
        {problem ? (
          <p role="alert" data-slot="video-problem" className="text-xs text-destructive">
            {problem}
          </p>
        ) : null}
      </div>
    </FieldLabel>
  );
}
