import type { ReactNode } from "react";

/**
 * What Puck draws the selected block's fields in (its `fields` override). Puck's interface has one
 * scheme, light, while our tokens follow the system's, so in a dark setting our fields came out black
 * on Puck's white panel (#707): inside it the tokens are the light ones. Only the scheme is set: the
 * element has no box of its own and keeps Puck's text colour. The canvas is a document of its own and
 * the header and the dialogs stand outside, so they still follow the system.
 */
export function FieldPanel({ children }: { children: ReactNode }) {
  return (
    <div data-theme="light" className="contents text-inherit">
      {children}
    </div>
  );
}
