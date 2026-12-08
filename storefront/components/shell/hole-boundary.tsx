"use client";

import { CircleAlertIcon } from "lucide-react";
import { cn } from "cn";
import { catchError } from "next/error";
import type { ErrorInfo } from "next/error";

import { useTranslator } from "@/components/shell/locale-provider";
import { isUnavailableError } from "@/components/shell/unavailable-digest";
import { buttonVariants } from "@/components/ui/button-variants";

/**
 * A failed region (canvas "Error · desktop, with a failed region", #232; drawn to it by DS-10): a
 * dashed box with its message and a retry, in place of the region; the rest of the page stays.
 * `compact` is for a hole in a row too narrow for the message (the phone header's menu button): the
 * icon and the retry on one line, the message for screen readers only, so the row keeps its height.
 */
export function RegionErrorView({
  unavailable,
  retry,
  className,
  compact = false,
}: {
  unavailable: boolean;
  retry: () => void;
  /** Where the box shows: a hole rendered at one breakpoint scopes its error to it. */
  className?: string;
  compact?: boolean;
}) {
  const t = useTranslator();
  const message = t(unavailable ? "unavailable.region" : "error.region");
  return (
    <div
      data-region-error={unavailable ? "unavailable" : "error"}
      className={cn(
        compact
          ? "flex shrink-0 items-center gap-2 rounded-lg border border-dashed border-input px-2 py-1"
          : "flex w-full min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-input p-4",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
        <span className={compact ? "sr-only" : "wrap-label"}>{message}</span>
      </div>
      <button
        type="button"
        className={buttonVariants({ variant: "outline", size: "sm" })}
        onClick={() => retry()}
      >
        {t("error.retry")}
      </button>
    </div>
  );
}

function RegionError(
  { className, compact }: { className?: string; compact?: boolean },
  { error, retry }: ErrorInfo,
) {
  return (
    <RegionErrorView
      unavailable={isUnavailableError(error)}
      retry={retry}
      className={className}
      compact={compact}
    />
  );
}

/** The error boundary of one Suspense hole: a failure degrades the hole, not the page (rule 21). */
export const HoleBoundary = catchError(RegionError);
