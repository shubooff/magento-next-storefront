import * as React from "react";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";

// The browser's own checkbox, built as the design system's `nl-check` (D-121): the native input,
// visually hidden in the browser's own text style as the boards' is, then its drawn box. A native
// input works before the page hydrates, needs no script and keeps the browser's keyboard and form
// behaviour, and it costs a route no Base UI code. The box is 16 px, a `radius-sm` `input` edge on
// `background`, filled with ink when checked (spec 07 section 4, DS-1), with the focus ring when
// the input has keyboard focus. Put it in a `Label variant="choice"`, which names it and makes the
// drawn box toggle it: the box is `aria-hidden` and outside the input, so a `Label htmlFor` beside
// it would leave the box dead. The tick is `invisible` until the input is checked, so it stays
// hidden in forced colours too, where `text-background` on `bg-background` no longer hides it.
// `className` goes on the wrapper round the input and its box; the input takes every other prop.

function Checkbox({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <span data-slot="checkbox" className={cn("inline-flex shrink-0", className)}>
      <input
        type="checkbox"
        data-slot="checkbox-input"
        className="peer sr-only [color:revert] [font:revert]"
        {...props}
      />
      <span
        aria-hidden="true"
        data-slot="checkbox-box"
        className="mt-0.5 grid size-4 place-items-center rounded-sm border border-input bg-background text-background transition-colors peer-checked:border-foreground peer-checked:bg-foreground peer-focus-visible:focus-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-aria-invalid:border-destructive *:invisible peer-checked:*:visible"
      >
        <CheckIcon strokeWidth={3} className="size-3" />
      </span>
    </span>
  );
}

export { Checkbox };
