import { cn } from "cn";
import type { ReactNode } from "react";

import { en } from "@/messages/en";

/**
 * A part of the page around the content that the editor does not set: inert, outlined and labelled,
 * without taking space, on the canvas and in the full-page preview. A screen reader gets the label
 * alone; a placeholder in it stands still, since nothing is loading.
 */
export function SetInMagento({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-set-in-magento=""
      className={cn("relative outline-1 outline-offset-4 outline-border outline-dashed", className)}
    >
      <div inert aria-hidden="true" className="**:animate-none">
        {children}
      </div>
      <span className="absolute -top-5 right-0 text-xs text-muted-foreground">
        {en.editor.setInMagento}
      </span>
    </div>
  );
}
