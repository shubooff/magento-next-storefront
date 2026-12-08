import { Suspense } from "react";
import type { ReactNode } from "react";

import { HoleBoundary } from "@/components/shell/hole-boundary";

/**
 * A Suspense hole (spec 02, section 8): request-time or Magento-backed content streams in behind
 * `fallback`, the skeleton its component exports beside it (same size, `aria-busy="true"`), and an
 * error inside it, Magento being unreachable included, replaces only this region with a retry.
 */
export function Hole({
  fallback,
  children,
  errorClassName,
  compactError,
}: {
  fallback: ReactNode;
  children: ReactNode;
  /** Classes of the error box, for a hole shown only at some breakpoints. */
  errorClassName?: string;
  /** The error box as an icon and a retry only, for a hole in a narrow row (RegionErrorView). */
  compactError?: boolean;
}) {
  return (
    <HoleBoundary className={errorClassName} compact={compactError}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </HoleBoundary>
  );
}
