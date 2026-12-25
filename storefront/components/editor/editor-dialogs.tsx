"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PublishProblem } from "@/lib/cms/types";
import { createTranslator } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

const t = createTranslator(en);

// The editor's dialogs (spec 04, section 6): the conflict after a save Magento refused for a stale
// lock version, what the check before a publish found, and the question before discard or restore
// replaces unsaved edits.

export function ConflictDialog({
  open,
  onLoadTheirs,
  onOverwrite,
}: {
  open: boolean;
  onLoadTheirs: () => void;
  onOverwrite: () => void;
}) {
  // No close button and no dismissal: the editor chooses one of the two.
  return (
    <Dialog open={open} disablePointerDismissal>
      <DialogContent data-slot="conflict-dialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("editor.conflictTitle")}</DialogTitle>
          <DialogDescription>{t("editor.conflictText")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onLoadTheirs}>
            {t("editor.loadTheirs")}
          </Button>
          <Button onClick={onOverwrite}>{t("editor.overwrite")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Before discard or restore replaces the canvas while it has unsaved edits (#349; it was
 * `window.confirm`). Cancel, Esc or a click outside keeps the edits; the confirm button goes on.
 */
export function DropEditsDialog({
  open,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent data-slot="drop-edits-dialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("editor.dropUnsavedTitle")}</DialogTitle>
          <DialogDescription>{t("editor.dropUnsaved")}</DialogDescription>
        </DialogHeader>
        {/* Cancel first: the dialog focuses it on opening, so Enter keeps the edits. */}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>{t("editor.cancel")}</DialogClose>
          <Button variant="destructive" onClick={onConfirm}>
            {t("editor.dropUnsavedConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One problem as the editor reads it. */
export function problemText(problem: PublishProblem): string {
  switch (problem.kind) {
    case "unreadable":
      return t("editor.problemUnreadable");
    case "unchecked":
      return t("editor.problemUnchecked");
    case "unknown":
    case "invalid": {
      const type = problem.type || t("editor.unnamedBlock");
      if (problem.block === null) {
        return t(
          problem.kind === "unknown" ? "editor.problemUnknownNoId" : "editor.problemInvalidNoId",
          { type },
        );
      }
      return t(problem.kind === "unknown" ? "editor.problemUnknown" : "editor.problemInvalid", {
        type,
        block: problem.block,
      });
    }
    case "anchorTaken":
    case "anchorInvalid":
      return t(
        problem.kind === "anchorTaken"
          ? "editor.problemAnchorTaken"
          : "editor.problemAnchorInvalid",
        { type: problem.type, block: problem.block, anchor: problem.anchor },
      );
    case "missingProduct":
      return t("editor.problemMissingProduct", {
        type: problem.type,
        name: problem.name,
        sku: problem.sku,
      });
    case "missingCategory":
      return t("editor.problemMissingCategory", { type: problem.type, name: problem.name });
  }
}

export type PublishCheck =
  | { readonly kind: "errors"; readonly problems: readonly PublishProblem[] }
  | { readonly kind: "warnings"; readonly problems: readonly PublishProblem[] };

export function PublishCheckDialog({
  check,
  onPublishAnyway,
  onClose,
}: {
  check: PublishCheck | null;
  onPublishAnyway: () => void;
  onClose: () => void;
}) {
  const warnings = check?.kind === "warnings";
  return (
    <Dialog open={check !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-slot="publish-check-dialog"
        data-kind={check?.kind}
        className="sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>
            {t(warnings ? "editor.publishWarningsTitle" : "editor.publishErrorsTitle")}
          </DialogTitle>
          <DialogDescription>
            {t(warnings ? "editor.publishWarningsText" : "editor.publishErrorsText")}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex max-h-64 list-disc flex-col gap-1 overflow-auto ps-5 text-sm">
          {check?.problems.map((problem, index) => (
            <li key={index} data-problem={problem.kind}>
              {problemText(problem)}
            </li>
          ))}
        </ul>
        <DialogFooter closeLabel={t(warnings ? "editor.cancel" : "editor.fields.close")}>
          {warnings ? <Button onClick={onPublishAnyway}>{t("editor.publishAnyway")}</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
