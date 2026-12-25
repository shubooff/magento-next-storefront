"use client";

import { Puck } from "@puckeditor/core";
import type { AppState, Data, Permissions, UiState } from "@puckeditor/core";
import { memo, useCallback, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import "@puckeditor/core/no-external.css";

import { editorConfig } from "@/blocks/config.editor";
import type { EditorMetadata } from "@/blocks/shared/preview.editor";
import { EditorHeader } from "@/components/editor/editor-header";
import { FieldPanel } from "@/components/editor/field-panel";
import { MediaOriginProvider } from "@/components/editor/fields/media-origin";

// The editor canvas (spec 04, section 6): Puck with the editor config. The static import of Puck's
// stylesheet matters: without it Puck injects its styles at runtime, and they load a font from a
// third-party host; with it the styles stay in the editor route's CSS (P0-6, D-040). Save draft and
// Publish are ours (P3-8), in our own header row in Puck's header's place (`EditorHeader`), with the
// workspace's other commands under "More" (#328): it is the editor's only row, and the canvas takes
// the rest of the window. The block list starts closed (Puck's "Blocks" and "Outline" buttons on its
// left rail and the header's toggle open it; on an empty page it starts open) and the field panel is
// narrower than Puck's default, so the canvas draws the page larger. A discard or a restore mounts
// Puck again; the panels then stay as the editor left them (`panels`, kept by the workspace).

// Module constants, so a render of the workspace hands Puck the same objects and Puck does not
// re-render its tree for them.
const OVERRIDES = { header: EditorHeader, fields: FieldPanel };
const SIDEBAR_WIDTH = 256;
/**
 * The same width for the first paint (#573): Puck applies `rightSideBarWidth` in an effect, after it
 * has laid the panel out at its own default (290 px at 1440), so its layout inherits the width here.
 * Once Puck has a width, a resized one included, it sets this variable on its layout itself.
 */
const FIRST_LAYOUT = {
  "--puck-user-sidebar-right-width": `${SIDEBAR_WIDTH}px`,
} as CSSProperties;

/** Which of Puck's side panels are open, kept across a remount of the canvas. */
export type CanvasPanels = { left: boolean; right: boolean };

/** Puck's first UI: the panels as the editor left them, else the block list open only on an empty page. */
function initialUi(data: Data, panels: CanvasPanels | null): Partial<UiState> {
  return {
    leftSideBarVisible: panels?.left ?? data.content.length === 0,
    rightSideBarVisible: panels?.right ?? true,
    rightSideBarWidth: SIDEBAR_WIDTH,
  };
}
const READ_ONLY: Partial<Permissions> = {
  drag: false,
  duplicate: false,
  delete: false,
  edit: false,
  insert: false,
};

/** Memoised: the workspace re-renders for its own state, which the canvas does not need. */
export const EditorCanvas = memo(function EditorCanvas({
  data,
  editable,
  metadata,
  onChange,
  panels,
}: {
  data: Data;
  editable: boolean;
  /** For the blocks' previews: the media host and the store's money format. */
  metadata: EditorMetadata;
  /** Called on every change of the tree; keep it the same function across renders. */
  onChange: (data: Data) => void;
  /** Where the panels' state is kept across a remount; the workspace's own ref. */
  panels: RefObject<CanvasPanels | null>;
}) {
  // Read once, when Puck mounts: `ui` is Puck's initial state.
  const [ui] = useState(() => initialUi(data, panels.current));
  const onAction = useCallback(
    (_action: unknown, state: AppState) => {
      panels.current = { left: state.ui.leftSideBarVisible, right: state.ui.rightSideBarVisible };
    },
    [panels],
  );
  return (
    <div data-slot="editor-canvas" className="h-full overflow-hidden" style={FIRST_LAYOUT}>
      <MediaOriginProvider origin={metadata.mediaOrigin}>
        <Puck
          config={editorConfig}
          data={data}
          onChange={onChange}
          metadata={metadata}
          ui={ui}
          onAction={onAction}
          height="100%"
          overrides={OVERRIDES}
          permissions={editable ? undefined : READ_ONLY}
        />
      </MediaOriginProvider>
    </div>
  );
});
