"use client";

import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { en } from "@/messages/en";

// The picked references of a picker field (spec 04, section 4.5): in their stored order, reordered by
// dragging a row or with its arrow buttons, each removable. A reference Magento no longer shows is
// marked, not dropped: the live site leaves it out at render.

export type ReferenceRow = {
  readonly key: string;
  readonly title: string;
  readonly detail: string;
  readonly missing?: boolean;
};

export function move<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

export function ReferenceList<T>({
  items,
  rows,
  readOnly,
  onChange,
}: {
  items: readonly T[];
  rows: readonly ReferenceRow[];
  readOnly?: boolean | undefined;
  onChange: (items: T[]) => void;
}) {
  const [dragged, setDragged] = useState<number | null>(null);
  if (rows.length === 0) {
    return <p className="text-xs text-muted-foreground">{en.editor.fields.empty}</p>;
  }
  return (
    <ol data-slot="reference-list" className="flex flex-col gap-1">
      {rows.map((row, index) => (
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is the mouse's shortcut; the row's move buttons do the same by keyboard
        <li
          key={row.key}
          data-reference={row.key}
          data-missing={row.missing ? "" : undefined}
          draggable={!readOnly}
          onDragStart={(event) => {
            setDragged(index);
            event.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(event) => {
            if (dragged !== null) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (dragged !== null && dragged !== index) onChange(move(items, dragged, index));
            setDragged(null);
          }}
          onDragEnd={() => setDragged(null)}
          className="flex items-center gap-1 rounded-md border bg-background px-1.5 py-1 data-missing:border-destructive"
        >
          {readOnly ? null : (
            <GripVerticalIcon
              aria-hidden
              className="size-3.5 shrink-0 cursor-grab text-muted-foreground"
            />
          )}
          <span className="flex min-w-0 grow flex-col">
            <span className="truncate text-xs font-medium">{row.title}</span>
            <span className="truncate text-xs text-muted-foreground">
              {row.missing ? `${row.detail} · ${en.editor.fields.missing}` : row.detail}
            </span>
          </span>
          {readOnly ? null : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`${en.editor.fields.moveUp}: ${row.title}`}
                disabled={index === 0}
                onClick={() => onChange(move(items, index, index - 1))}
              >
                <ArrowUpIcon />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`${en.editor.fields.moveDown}: ${row.title}`}
                disabled={index === rows.length - 1}
                onClick={() => onChange(move(items, index, index + 1))}
              >
                <ArrowDownIcon />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`${en.editor.fields.remove}: ${row.title}`}
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              >
                <XIcon />
              </Button>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}
