import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

/**
 * The design system's `nl-input` (`default`): 36 px, 14 px text on 20; 16 px text below `md`,
 * where iOS Safari zooms in on a smaller field (spec 07 section 6). A refused field draws a 2 px
 * `destructive` edge, its padding 1 px less so it keeps its size. `sm` is 32 px, for the editor's
 * dense rows. `bare` is the field with no box of its own, inside a box its caller draws (the search
 * palette's line).
 */
const inputVariants = cva(
  "w-full min-w-0 transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "rounded-md border border-input bg-background text-foreground aria-invalid:border-2 aria-invalid:border-destructive disabled:bg-input/50 dark:disabled:bg-input/80",
        bare: "rounded-none border-0 bg-transparent px-0.5 py-px text-base leading-6 text-inherit",
      },
      size: {
        default: "",
        sm: "",
      },
    },
    compoundVariants: [
      {
        variant: "default",
        size: "default",
        className:
          "min-h-9 px-2.5 py-[5px] text-base aria-invalid:px-[9px] aria-invalid:py-1 md:py-[7px] md:text-sm md:aria-invalid:py-1.5",
      },
      {
        variant: "default",
        size: "sm",
        className:
          "h-8 px-2.5 py-1 text-base aria-invalid:px-[9px] aria-invalid:py-[3px] md:text-sm",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Input({
  className,
  type,
  variant,
  size,
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & VariantProps<typeof inputVariants>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(inputVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Input, inputVariants };
