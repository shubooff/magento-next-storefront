import * as React from "react";
import { cn } from "cn";

// The browser's own radio buttons, drawn as the design system's `nl-radio-dot` (D-121): native
// inputs, grouped by their shared `name`, keep the browser's arrow keys and work before the page
// hydrates, with no Base UI code on the route. `RadioGroup` is the group's box; inside a
// `<fieldset>` its `<legend>` names it, otherwise give it `aria-labelledby`.

function RadioGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="radiogroup"
      data-slot="radio-group"
      className={cn("grid w-full gap-2 *:min-w-0", className)}
      {...props}
    />
  );
}

/**
 * `nl-radio-dot`, built as the design system's: the native radio, visually hidden in the browser's
 * own text style, then its drawn dot, 16 px on `background`, an ink ring round a 6 px dot when
 * chosen, the focus ring when the input has keyboard focus. Put it in a `Label variant="choice"`,
 * which names it and makes the drawn dot choose it (the dot is `aria-hidden` and outside the input,
 * so a `Label htmlFor` beside it would leave the dot dead). `className` goes on the wrapper round
 * the input and its dot.
 */
function RadioGroupItem({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <span data-slot="radio-group-item" className={cn("inline-flex shrink-0", className)}>
      <input
        type="radio"
        data-slot="radio-group-input"
        className="peer sr-only [color:revert] [font:revert]"
        {...props}
      />
      <span
        aria-hidden="true"
        data-slot="radio-group-dot"
        className="mt-0.5 size-4 rounded-full border border-input bg-background transition-colors peer-checked:border-[5px] peer-checked:border-foreground peer-focus-visible:focus-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-aria-invalid:border-destructive"
      />
    </span>
  );
}

export { RadioGroup, RadioGroupItem };
