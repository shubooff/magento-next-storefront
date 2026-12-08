"use client";

import { Button } from "@/components/ui/button";
import { en } from "@/messages/en";

// An error while an editor route renders (spec 02, section 8): the editor's own boundary, inside the
// editor layout, so none of the shop's chrome loads. The saved draft is in Magento; a retry renders
// the route again.
export default function EditorError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main data-template="editor-error" className="flex flex-col items-start gap-3 px-4 py-6">
      <h1 className="text-xl font-semibold">{en.editor.errorTitle}</h1>
      <p className="text-sm text-muted-foreground">{en.editor.errorText}</p>
      <Button onClick={() => retry()}>{en.editor.retry}</Button>
    </main>
  );
}
