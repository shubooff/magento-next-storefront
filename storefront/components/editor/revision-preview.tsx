"use client";

import { Render } from "@puckeditor/core";

import { editorConfig } from "@/blocks/config.editor";
import type { EditorMetadata } from "@/blocks/shared/preview.editor";
import { editorTree } from "@/components/editor/editor-tree";
import { MediaOriginProvider } from "@/components/editor/fields/media-origin";
import { Button } from "@/components/ui/button";
import type { EditorRevisionTree } from "@/lib/cms/types";
import { createTranslator } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

const t = createTranslator(en);

// The revision preview (spec 04, section 6): a published revision drawn with the canvas's own block
// renders (Puck's `<Render>` with the editor config), read-only, in place of the canvas. The canvas
// stays mounted behind it, hidden, so the draft and its undo history are kept. Its header row stands
// in for the editor's while it is shown: Save draft and Publish wait for "Back to the draft".

export function RevisionPreview({
  revision,
  metadata,
  canRestore,
  onRestore,
  onClose,
  onRevisions,
}: {
  revision: EditorRevisionTree;
  metadata: EditorMetadata;
  canRestore: boolean;
  onRestore: () => void;
  onClose: () => void;
  /** Opens the revision list again, to preview another one. */
  onRevisions: () => void;
}) {
  const tree = editorTree(revision.json, revision.schemaVersion);
  const date = new Date(revision.createdAt).toLocaleString("en");
  return (
    <section
      data-slot="revision-preview"
      data-revision={revision.revision}
      aria-labelledby="revision-preview-title"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <header className="flex flex-wrap items-center gap-3 border-b bg-muted/50 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 id="revision-preview-title" className="text-sm font-semibold">
            {t("editor.previewTitle", { revision: revision.revision })}
          </h3>
          <p className="text-xs text-muted-foreground">
            {revision.authorName
              ? t("editor.previewMetaBy", { date, author: revision.authorName })
              : t("editor.previewMeta", { date })}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onRevisions}>
          {t("editor.revisions")}
        </Button>
        <Button variant="outline" size="sm" onClick={onClose}>
          {t("editor.backToDraft")}
        </Button>
        <Button size="sm" onClick={onRestore} disabled={!canRestore}>
          {t("editor.restoreThis")}
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto" inert>
        {tree.problem === "unreadable" ? (
          <p role="alert" className="p-4 text-sm text-destructive">
            {t("editor.previewUnreadable")}
          </p>
        ) : (
          <MediaOriginProvider origin={metadata.mediaOrigin}>
            <Render config={editorConfig} data={tree.data} metadata={metadata} />
          </MediaOriginProvider>
        )}
      </div>
    </section>
  );
}
