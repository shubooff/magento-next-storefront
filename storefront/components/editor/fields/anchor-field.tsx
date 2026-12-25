"use client";

import { FieldLabel } from "@puckeditor/core";
import { useId, useState } from "react";

import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { headingAnchor, isBlockAnchor } from "@/lib/html/anchor";
import { createTranslator } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

// A block's anchor (#332, D-242; spec 04, section 4.4): what is typed becomes the shape a heading's
// anchor has, so this field only ever stores a usable anchor, and it shows the link to it. One stored
// some other way, or before a rule got stricter, is shown and refused here, so it can be changed.

const t = createTranslator(en);
const m = en.blocks.anchor;

export function AnchorField({
  value,
  onChange,
  readOnly,
}: {
  value: unknown;
  onChange: (value: string) => void;
  readOnly?: boolean | undefined;
}) {
  const id = useId();
  const stored = typeof value === "string" ? value : "";
  const [text, setText] = useState(stored);
  // A value this field did not write (Puck's undo or redo) replaces the text.
  const [written, setWritten] = useState(stored);
  if (stored !== written) {
    setWritten(stored);
    setText(stored);
  }
  const word = stored || headingAnchor(text);
  const refused = word !== "" && !isBlockAnchor(word);

  return (
    <FieldLabel label={m.label} el="div" readOnly={readOnly}>
      <Field data-field="anchor" data-invalid={refused || undefined} className="gap-1">
        <Input
          size="sm"
          aria-label={m.label}
          aria-invalid={refused || undefined}
          aria-describedby={`${id}-hint`}
          readOnly={readOnly}
          value={text}
          onChange={(event) => {
            const next = headingAnchor(event.target.value);
            const anchor = isBlockAnchor(next) ? next : "";
            setText(event.target.value);
            setWritten(anchor);
            if (anchor !== value) onChange(anchor);
          }}
        />
        {refused ? (
          <FieldError id={`${id}-hint`}>{t("blocks.anchor.refused", { anchor: word })}</FieldError>
        ) : (
          <FieldDescription id={`${id}-hint`}>
            {stored ? t("blocks.anchor.link", { anchor: stored }) : m.hint}
          </FieldDescription>
        )}
      </Field>
    </FieldLabel>
  );
}
