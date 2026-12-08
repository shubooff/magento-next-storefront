"use client";

import type { ObjectField, SelectField } from "@puckeditor/core";

import { linkField } from "@/blocks/fields/editor";
import { BUTTON_STYLES } from "@/blocks/shared/action";
import type { Action, ButtonAction, ButtonStyle } from "@/blocks/shared/action";
import { en } from "@/messages/en";

const LABELS: Readonly<Record<ButtonStyle, string>> = {
  primary: en.blocks.options.primary,
  secondary: en.blocks.options.secondary,
  link: en.blocks.options.link,
};

/** A link's fields: its text and its link (P3-7's link field). */
export function actionField(label: string): ObjectField<Action> {
  return {
    type: "object",
    label,
    objectFields: {
      label: { type: "text", label: en.blocks.fields.actionLabel },
      link: linkField({ label: en.blocks.fields.link }),
    },
  };
}

/**
 * The style select of a button (#331, D-137): the slot's default first, since Puck's select shows its
 * first option for a button saved before #331, which has no style, and that is how the shop draws it.
 * `styles` leaves out a style the block cannot draw (a primary button on the Banner's signal band).
 */
export function buttonStyleField(
  fallback: ButtonStyle,
  styles: readonly ButtonStyle[] = BUTTON_STYLES,
): SelectField {
  const offered = styles.includes(fallback) ? styles : [fallback, ...styles];
  return {
    type: "select",
    label: en.blocks.options.buttonStyle,
    options: [fallback, ...offered.filter((style) => style !== fallback)].map((value) => ({
      label: LABELS[value],
      value,
    })),
  };
}

/** A button's fields: its text, its link and its style (`fallback`, the slot's look before #331). */
export function buttonField(label: string, fallback: ButtonStyle): ObjectField<ButtonAction> {
  return {
    type: "object",
    label,
    objectFields: {
      label: { type: "text", label: en.blocks.fields.actionLabel },
      link: linkField({ label: en.blocks.fields.link }),
      style: buttonStyleField(fallback),
    },
  };
}
