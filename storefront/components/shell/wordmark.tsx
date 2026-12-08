import type { ReactNode } from "react";

import { cn } from "cn";

/**
 * The shop's name in the heading face (the design system's `Wordmark`, size sm: 20 px on 24 px,
 * -0.01 em), as the header, the menu drawer and the footer draw it (spec 07, section 3.1). On one
 * line by default: where it is, its container decides what a long name does (the header and drawer
 * truncate it; the footer lets it wrap with `wrap`).
 */
export function Wordmark({ children, wrap = false }: { children: ReactNode; wrap?: boolean }) {
  return (
    <span
      className={cn(
        "heading text-lg leading-6 tracking-[-0.01em]",
        wrap ? "wrap-label" : "whitespace-nowrap",
      )}
    >
      {children}
    </span>
  );
}
