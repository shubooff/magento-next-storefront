import { cva } from "class-variance-authority";

// The number field's and stepper's classes in a module of their own (as `button-variants.ts`), so a
// shop component draws a native quantity input with them without loading Base UI's NumberField
// (D-121: the product and cart routes sit near the 280 KB budget).

/** `nl-stepper`: "−", the value and "+" in one 1 px `input` edge. */
export const numberFieldGroupVariants = cva(
  "inline-flex shrink-0 items-center rounded-md border border-input bg-background [&>button]:rounded-none",
);

/**
 * `stepper` is `nl-stepper-value`, 44 by 36 px between the buttons; `field` stands alone, 80 by
 * 32 px with its own edge. Both have 16 px text below `md`, where iOS Safari zooms in on a smaller
 * field (spec 07 section 6).
 */
export const numberFieldInputVariants = cva(
  "figure bg-transparent text-base text-foreground outline-none focus-visible:focus-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
  {
    variants: {
      variant: {
        stepper:
          "h-9 w-11 border-x border-y-0 border-border px-0.5 py-px text-center leading-[normal]",
        field:
          "h-8 w-20 rounded-lg border border-input bg-background px-2.5 aria-invalid:border-2 aria-invalid:border-destructive aria-invalid:px-[9px]",
      },
    },
    defaultVariants: {
      variant: "stepper",
    },
  },
);
