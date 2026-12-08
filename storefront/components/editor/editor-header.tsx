import { createUsePuck } from "@puckeditor/core";
import { ChevronDownIcon, PanelLeftIcon, PanelRightIcon, Redo2Icon, Undo2Icon } from "lucide-react";
import { createContext, use, useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { en } from "@/messages/en";
import { mediaMatches } from "@/lib/hooks/media";

// The editor's one header row (spec 04, section 6; #328), Puck's `header` override: the block list's
// and the field panel's toggles and undo/redo (Puck's own, through its API), the document's title and
// identifier, where the draft stands, Save draft, Publish, and "More" with the workspace's other
// commands (Discard draft, Revisions, Full-page preview, Close editor). Puck's own header centres the
// title and leaves the actions less than half the row, so they were cut off; this row lets the title
// give way instead. The override is a component Puck renders inside its tree, so it reads the
// workspace's state and handlers from this context and stays the same component across renders (a
// new one would remount the header).

/** Where the draft stands: saved, saving, edited since the last save, or the last save failed. */
export type SaveState = "saved" | "saving" | "unsaved" | "failed";

/** A command in the "More" menu: its handler, and whether it may run now. */
type Command = { readonly run: () => void; readonly enabled: boolean };

export type HeaderActionsValue = {
  readonly saveState: SaveState;
  readonly canSave: boolean;
  readonly canPublish: boolean;
  readonly save: () => void;
  readonly publish: () => void;
  /** The document's details. */
  readonly title: string;
  readonly kind: "page" | "block";
  readonly identifier: string;
  readonly isActive: boolean;
  readonly publishedRevision: number | null;
  /** Magento holds a draft to publish, or the canvas has edits not saved yet. */
  readonly unpublished: boolean;
  readonly discard: Command;
  readonly revisions: Command;
  readonly fullPreview: Command;
  readonly close: Command;
};

export const HeaderActionsContext = createContext<HeaderActionsValue | null>(null);

const usePuck = createUsePuck();

const STATE_TEXT: Record<SaveState, string> = {
  saved: en.editor.allSaved,
  saving: en.editor.saving,
  unsaved: en.editor.unsaved,
  failed: en.editor.notSaved,
};

function publishedText(revision: number | null): string {
  return revision === null ? en.editor.neverPublished : `${en.editor.published} ${revision}`;
}

/** The "More" menu: a popover of buttons, reached with Tab, closed with Escape. */
function MoreMenu({ value }: { value: HeaderActionsValue }) {
  const [open, setOpen] = useState(false);
  /** Closes the menu, then runs the command (in the click, so the preview's new tab may open). */
  const item = (command: Command) => () => {
    setOpen(false);
    command.run();
  };
  const commands: readonly (readonly [Command, string, string | undefined])[] = [
    [value.discard, en.editor.discard, undefined],
    [value.revisions, en.editor.revisions, undefined],
    [value.fullPreview, en.editor.fullPreview, "editor-full-preview"],
    [value.close, en.editor.close, undefined],
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger data-slot="editor-more" render={<Button variant="outline" size="sm" />}>
        {en.editor.more}
        <ChevronDownIcon aria-hidden="true" data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-1 p-1.5" data-slot="editor-more-menu">
        <p className="flex flex-col gap-0.5 px-2 py-1.5 text-xs text-muted-foreground">
          <span>
            {value.kind === "page" ? en.editor.page : en.editor.block}{" "}
            <code data-slot="editor-identifier">{value.identifier}</code>
          </span>
          <span data-slot="editor-active">
            {value.isActive ? en.editor.active : en.editor.inactive}
          </span>
          {/* The row shows these from 1280 px; below that, here. */}
          <span className="xl:hidden">{publishedText(value.publishedRevision)}</span>
          <span className="xl:hidden">
            {value.unpublished ? en.editor.unpublishedChanges : en.editor.noUnpublishedChanges}
          </span>
        </p>
        {commands.map(([command, label, slot]) => (
          <Button
            key={label}
            variant="ghost"
            size="sm"
            className="justify-start"
            onClick={item(command)}
            disabled={!command.enabled}
            data-slot={slot}
          >
            {label}
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** One of Puck's sidebars, shown or hidden, and its toggle. */
function useSidebar(side: "left" | "right"): [boolean, () => void] {
  const key = side === "left" ? "leftSideBarVisible" : "rightSideBarVisible";
  const other = side === "left" ? "rightSideBarVisible" : "leftSideBarVisible";
  const visible = usePuck((s) => s.appState.ui[key]);
  const dispatch = usePuck((s) => s.dispatch);
  const toggle = () => {
    // Below Puck's own breakpoint its panels stack over the canvas's foot, so opening one closes
    // the other, as Puck's own header did. Read in the click, not rendered from.
    const stacked = !visible && mediaMatches("puckStacked");
    dispatch({ type: "setUi", ui: { [key]: !visible, ...(stacked ? { [other]: false } : {}) } });
  };
  return [visible, toggle];
}

/** Puck's header row: renders nothing of Puck's own (`children`, `actions`). */
export function EditorHeader() {
  const value = use(HeaderActionsContext);
  const [left, toggleLeft] = useSidebar("left");
  const [right, toggleRight] = useSidebar("right");
  const history = usePuck((s) => s.history);
  if (!value) return <></>;
  return (
    <header
      data-slot="editor-header"
      className="flex h-14 min-w-0 items-center gap-2 border-b bg-background px-2 sm:px-3"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={en.editor.toggleBlocks}
        aria-pressed={left}
        onClick={toggleLeft}
      >
        <PanelLeftIcon aria-hidden="true" />
      </Button>
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <h2 className="truncate text-sm font-semibold">{value.title}</h2>
        <code className="hidden truncate text-xs text-muted-foreground md:inline">
          {value.identifier}
        </code>
      </div>
      <p className="hidden shrink-0 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground xl:flex">
        {value.isActive ? null : (
          <span data-slot="editor-inactive" className="text-destructive">
            {en.editor.inactive}
          </span>
        )}
        <span data-slot="editor-published">{publishedText(value.publishedRevision)}</span>
        <span aria-hidden="true" className="h-3 w-px bg-border" />
        <span data-slot="editor-changes">
          {value.unpublished ? en.editor.unpublishedChanges : en.editor.noUnpublishedChanges}
        </span>
      </p>
      <div className="flex shrink-0 items-center">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={en.editor.undo}
          onClick={() => history.back()}
          disabled={!history.hasPast}
        >
          <Undo2Icon aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={en.editor.redo}
          onClick={() => history.forward()}
          disabled={!history.hasFuture}
        >
          <Redo2Icon aria-hidden="true" />
        </Button>
      </div>
      <div data-slot="editor-header-actions" className="flex shrink-0 items-center gap-2">
        <span
          data-slot="editor-save-state"
          data-state={value.saveState}
          className={
            value.saveState === "failed"
              ? "hidden text-xs whitespace-nowrap text-destructive sm:inline"
              : "hidden text-xs whitespace-nowrap text-muted-foreground sm:inline"
          }
        >
          {STATE_TEXT[value.saveState]}
        </span>
        <Button variant="outline" size="sm" onClick={value.save} disabled={!value.canSave}>
          {en.editor.save}
        </Button>
        <Button size="sm" onClick={value.publish} disabled={!value.canPublish}>
          {en.editor.publish}
        </Button>
        <MoreMenu value={value} />
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={en.editor.toggleFields}
        aria-pressed={right}
        onClick={toggleRight}
      >
        <PanelRightIcon aria-hidden="true" />
      </Button>
    </header>
  );
}
