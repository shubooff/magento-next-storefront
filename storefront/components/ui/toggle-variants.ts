import { cva, type VariantProps } from "class-variance-authority";

// The Toggle's classes in a module of their own, so a shop component can put them on a native
// `<button aria-pressed>` without loading Base UI's toggle (as `button-variants.ts` does for
// Button).

/**
 * A pressed button (`aria-pressed`). `default` and `outline` are the Chip (a pressed filter option,
 * `nl-chip`), with the sizes. `option` and `swatch` are the buy box's option values, the boards'
 * "toggle button" (a text value in its grid cell, a colour or image beside its label); they take
 * their size from the cell, so their caller passes `size: null`, and they read the value's state
 * from the button's `data-state` (`sold-out` is struck through or dashed, `unavailable` dashed).
 * The buy box puts `toggleVariants()` on a native `<button>` with `aria-pressed`, so the product
 * route does not load Base UI's toggle only for its styles (spec 07 section 4).
 */
export const toggleVariants = cva(
  "max-w-full outline-none focus-visible:focus-ring [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-input bg-transparent",
        option:
          "flex min-h-11 min-w-0 flex-col items-center justify-center rounded-md border border-input bg-background p-1 text-foreground wrap-label transition-[color,background-color,border-color] hover:border-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background data-[state=sold-out]:line-through data-[state=sold-out]:not-aria-pressed:border-dashed data-[state=sold-out]:not-aria-pressed:text-muted-foreground data-[state=unavailable]:border-dashed",
        swatch:
          "inline-flex min-h-10 items-center gap-2 rounded-md border border-input bg-background py-1 pr-3 pl-1.5 text-foreground wrap-label transition-[color,background-color,border-color] hover:border-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-2 aria-pressed:border-foreground data-[state=sold-out]:not-aria-pressed:border-dashed data-[state=unavailable]:border-dashed",
      },
      size: {
        default:
          "min-h-8 min-w-8 rounded-lg px-2.5 py-1 text-sm has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        sm: "min-h-7 min-w-7 rounded-[min(var(--radius-md),12px)] px-2.5 py-0.5 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "min-h-9 min-w-9 rounded-lg px-2.5 py-1.5 text-sm has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    compoundVariants: [
      {
        // The Chip's look, which the buy box's values do not share.
        variant: ["default", "outline"],
        className:
          "group/toggle inline-flex items-center justify-center gap-1 text-center font-medium wrap-label transition-all hover:not-aria-pressed:bg-muted hover:not-aria-pressed:text-foreground disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background dark:aria-invalid:ring-destructive/40",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ToggleVariantProps = VariantProps<typeof toggleVariants>;
