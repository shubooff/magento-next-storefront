import { cva, type VariantProps } from "class-variance-authority";

// The design system's Badge (`nl-badge`, its bundle.css): 12 px medium text on a 16 px line in a
// box at least 20 px tall, a 1 px edge, `radius-sm`. The status tones are a 10 % tint of their
// colour over `background` (written out in full, so Tailwind finds each class) with the colour as text (spec 07 section 4, rule 6), and status is a word
// with an icon, never colour alone. Like `button-variants.ts`, this module imports only `cva` and no
// two parts set the same property (the base sets the layout, the variant the colours and the edge
// colour), so a shop component puts `badgeVariants()` on its own `<span>` without tailwind-merge or
// Base UI's render hook; `Badge` (`badge.tsx`) is the component with `cn()` for a caller's classes.

export const badgeVariants = cva(
  "inline-flex min-h-5 max-w-full items-center gap-1 rounded-sm border px-1.5 py-px align-middle text-xs font-medium wrap-label focus-visible:focus-ring [&>svg]:pointer-events-none [&>svg:not([class*='size-'])]:size-3",
  {
    variants: {
      variant: {
        /** The New and discount badges: vermilion (spec 07 section 4, rule 6). */
        default:
          "border-transparent bg-primary text-primary-foreground [a]:hover:bg-[color-mix(in_oklab,var(--primary)_90%,var(--foreground))]",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        /** Sold out, and the Tag: an `input` edge on no fill. */
        outline: "border-input text-foreground [a]:hover:bg-accent",
        destructive:
          "border-transparent bg-[color-mix(in_oklab,var(--destructive)_10%,var(--background))] text-destructive [a]:hover:bg-[color-mix(in_oklab,var(--destructive)_15%,var(--background))]",
        /** In stock (`circle-check`). A linked one underlines: a darker tint misses 4.5:1. */
        success:
          "border-transparent bg-[color-mix(in_oklab,var(--success)_10%,var(--background))] text-success [a]:hover:underline",
        /** Only a few left (`triangle-alert`). */
        warning:
          "border-transparent bg-[color-mix(in_oklab,var(--warning)_10%,var(--background))] text-warning [a]:hover:underline",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export type BadgeVariantProps = {
  variant?: NonNullable<VariantProps<typeof badgeVariants>["variant"]>;
};
