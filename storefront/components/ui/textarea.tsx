import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

/**
 * shadcn's `textarea`, restyled to the design system's `nl-input` as a text area (the Contact
 * board's message, P5-9): the input's edge, radius and colours, 14 px text on 20 (16 px below `md`,
 * where iOS Safari zooms in on a smaller field; spec 07 section 6), as many lines as `rows`, and
 * resized only in height. A refused field draws the 2 px `destructive` edge, its padding 1 px less.
 */
const textareaVariants = cva(
  "w-full min-w-0 resize-y transition-colors outline-none placeholder:text-muted-foreground focus-visible:focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "rounded-md border border-input bg-background px-2.5 py-[5px] text-base leading-6 text-foreground aria-invalid:border-2 aria-invalid:border-destructive aria-invalid:px-[9px] aria-invalid:py-1 disabled:bg-input/50 md:py-[7px] md:text-sm md:leading-5 md:aria-invalid:py-1.5 dark:disabled:bg-input/80",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Textarea({
  className,
  variant,
  ...props
}: React.ComponentProps<"textarea"> & VariantProps<typeof textareaVariants>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(textareaVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Textarea, textareaVariants };
