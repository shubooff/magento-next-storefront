import type { ComponentConfig, Field, Fields } from "@puckeditor/core";

import {
  BLOCK_SPACES,
  canBleed,
  PAGE_DEFAULT,
  PLACEMENT_KEYS,
  resolvePlacement,
} from "@/blocks/shared/placement";
import type { BlockPlacement, PageKind } from "@/blocks/shared/placement";
import { anchorField } from "@/blocks/fields/editor";
import { editorTranslate } from "@/blocks/shared/preview.editor";
import { en } from "@/messages/en";

// The Width, Space above and Space below fields of every block on the editor canvas (#330, D-133):
// choices from the design system, offered only on a top-level block of a page (a CMS page or the
// home page), never inside a Columns block or on a CMS block, which keep their blocks to their box.
// And the anchor of every block of a page (#332, D-242), inside a Columns block too.

const m = en.blocks.placement;

/** A block's editor props with the placement the canvas resolved for it. */
export type Placed<P> = P & { placement?: BlockPlacement };

const WIDTH_LABELS = { contained: m.contained, full: m.full, bleed: m.bleed } as const;
const SPACE_LABELS = { none: m.none, s: m.s, m: m.m, l: m.l } as const;

/** The page the canvas draws (the editor page's metadata, `frame`), or none for a CMS block. */
function canvasPage(metadata: unknown): PageKind | undefined {
  const kind = (metadata as { frame?: { kind?: unknown } } | undefined)?.frame?.kind;
  return kind === "home" || kind === "page" ? kind : undefined;
}

function widthField(type: string): Field {
  const widths = canBleed(type)
    ? (["contained", "full", "bleed"] as const)
    : (["contained", "full"] as const);
  return {
    type: "select",
    label: m.width,
    options: [
      { label: m.pageDefault, value: PAGE_DEFAULT },
      ...widths.map((value) => ({ label: WIDTH_LABELS[value], value })),
    ],
  };
}

function spaceField(label: string): Field {
  return {
    type: "select",
    label,
    options: [
      { label: m.pageDefault, value: PAGE_DEFAULT },
      ...BLOCK_SPACES.map((value) => ({ label: SPACE_LABELS[value], value })),
    ],
  };
}

/** The field with its "Page default" option naming what the page draws (`value`). */
function withDefault(field: Field | undefined, value: string): Field | undefined {
  if (field?.type !== "select") return field;
  const t = editorTranslate();
  return {
    ...field,
    options: field.options.map((option) =>
      option.value === PAGE_DEFAULT
        ? { ...option, label: t("blocks.placement.pageDefaultIs", { value }) }
        : option,
    ),
  };
}

function hidden(field: Field | undefined): Field | undefined {
  return field ? { ...field, visible: false } : field;
}

/**
 * A block's editor config with its placement and its anchor: the three placement fields (each "Page default" when a block is
 * added, so a tree renders as the page draws it), shown only where they apply, and the render given
 * the block's `placement` on the page the canvas draws.
 */
export function placed<C>(type: string, config: C): C {
  // Puck's config types are per block; the wrapper only adds three select fields and a prop.
  const base = config as unknown as ComponentConfig;
  const resolveBase = base.resolveFields;
  const render = base.render as (props: object) => ReturnType<NonNullable<typeof base.render>>;
  const wrapped: ComponentConfig = {
    ...base,
    fields: {
      ...base.fields,
      width: widthField(type),
      spaceAbove: spaceField(m.spaceAbove),
      spaceBelow: spaceField(m.spaceBelow),
      anchor: anchorField() as Field,
    },
    defaultProps: {
      ...base.defaultProps,
      width: PAGE_DEFAULT,
      spaceAbove: PAGE_DEFAULT,
      spaceBelow: PAGE_DEFAULT,
      anchor: "",
    },
    resolveFields: async (data, params) => {
      const resolved: Fields = resolveBase ? await resolveBase(data, params) : params.fields;
      const page = canvasPage(params.metadata);
      // A block in a column keeps to its column; a CMS block's blocks keep to wherever it is shown.
      if (page === undefined || params.parent?.type === "Columns") {
        return {
          ...resolved,
          width: hidden(resolved.width),
          spaceAbove: hidden(resolved.spaceAbove),
          spaceBelow: hidden(resolved.spaceBelow),
          anchor: page === undefined ? hidden(resolved.anchor) : resolved.anchor,
        } as Fields;
      }
      const fallback = resolvePlacement(type, {}, page);
      return {
        ...resolved,
        width: withDefault(resolved.width, WIDTH_LABELS[fallback.width]),
        spaceAbove: withDefault(resolved.spaceAbove, SPACE_LABELS[fallback.above]),
        spaceBelow: withDefault(resolved.spaceBelow, SPACE_LABELS[fallback.below]),
      } as Fields;
    },
    // Moved into a column, a block takes the page's default again: there its choices would not
    // apply, and its fields are hidden, so a stored edge to edge could not be undone. Not Magento
    // data, so it may be stored (the rule against `resolveData` is about names and prices).
    resolveData: (data, params) => {
      const props = data.props as Record<string, unknown>;
      const chosen = PLACEMENT_KEYS.some(
        (key) => props[key] !== undefined && props[key] !== PAGE_DEFAULT,
      );
      if (params.parent?.type !== "Columns" || !chosen) return data;
      return {
        ...data,
        props: { width: PAGE_DEFAULT, spaceAbove: PAGE_DEFAULT, spaceBelow: PAGE_DEFAULT },
      };
    },
    render: (props) =>
      render({
        ...props,
        placement: resolvePlacement(type, props, canvasPage(props.puck.metadata)),
      }),
  };
  return wrapped as unknown as C;
}
