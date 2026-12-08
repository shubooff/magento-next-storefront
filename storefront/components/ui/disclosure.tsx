import { cva, type VariantProps } from "class-variance-authority";
import { ChevronDownIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { buttonVariants } from "@/components/ui/button-variants";

// The one disclosure (#349): a native `<details>` and `<summary>`, markup only (no hook, no Base UI
// part), so the server renders it and it opens and closes without the app's JavaScript: the sort
// control, the filter panel's facets and the FAQ's frame work on a page whose bundle has not
// loaded (spec 03 section 3.2, D-092's performance first). Its open state is the element's own
// `open` attribute; a component that needs to follow it adds `open` and `onToggle` (the filter
// panel). A disclosure that is client code anyway and must expose `aria-expanded` (the menu
// drawer's category rows) puts `disclosureTriggerVariants()` on its own `<button aria-expanded>` and
// `DisclosureIcon` in it, so it is drawn the same. The interactive FAQ is the Accordion primitive.
//
// Open-state styles select this disclosure's own summary (`[open]>summary`), never an ancestor's,
// so a disclosure inside another (a facet's "More") follows its own state. Like
// `button-variants.ts`, the classes join without tailwind-merge: no two parts set one property.

const disclosureVariants = cva("", {
  variants: {
    closed: {
      /** The browser's own closed state: the content stays findable (find-in-page opens it). */
      native: "",
      /** The content is not rendered at all while closed (the sort control's menu, the facets). */
      hidden: "[&:not([open])>:not(summary)]:hidden",
    },
  },
  defaultVariants: { closed: "native" },
});

// The button look brings its own focus ring and `outline-none`; the others take them here.
const RING = "outline-none focus-visible:focus-ring";

const disclosureTriggerVariants = cva("cursor-pointer", {
  variants: {
    look: {
      /** No marker and no box of its own: the caller's content draws the row. */
      plain: `${RING} list-none [&::-webkit-details-marker]:hidden`,
      /** The browser's own marker before the text (the cart drawer's discount code, until P5-1). */
      native: RING,
      /** The small ghost button, `accent` while open (the sort control). */
      button: `${buttonVariants({ variant: "ghost", size: "sm" })} list-none [&::-webkit-details-marker]:hidden [[open]>&]:bg-accent`,
      /** A 48 px row at weight 600 with the chevron at the end (the menu drawer's categories). */
      row: `${RING} flex w-full list-none items-center justify-between px-4 py-3.5 text-left font-semibold wrap-label transition-colors hover:bg-accent [&::-webkit-details-marker]:hidden [&_svg]:size-4 [&_svg]:shrink-0`,
    },
  },
  defaultVariants: { look: "plain" },
});

/**
 * The chevron, turned while its own disclosure is open: by the summary of an open `<details>`, or
 * by a trigger with `aria-expanded="true"`.
 */
const disclosureIconVariants = cva("shrink-0 transition-[rotate]", {
  variants: {
    turn: {
      /** Down when closed, up when open (the sort control, the FAQ). */
      over: "[[open]>summary_&]:rotate-180 [[aria-expanded=true]_&]:rotate-180",
      /** To the end when closed, down when open (the filter panel's facets, the menu drawer's rows). */
      down: "-rotate-90 [[open]>summary_&]:rotate-0 [[aria-expanded=true]_&]:rotate-0",
    },
  },
  defaultVariants: { turn: "over" },
});

function Disclosure({
  closed,
  className,
  ...props
}: ComponentProps<"details"> & {
  closed?: NonNullable<VariantProps<typeof disclosureVariants>["closed"]>;
}) {
  return (
    <details
      data-slot="disclosure"
      className={disclosureVariants({ closed, className })}
      {...props}
    />
  );
}

function DisclosureTrigger({
  look,
  className,
  ...props
}: ComponentProps<"summary"> & {
  look?: NonNullable<VariantProps<typeof disclosureTriggerVariants>["look"]>;
}) {
  return (
    <summary
      data-slot="disclosure-trigger"
      className={disclosureTriggerVariants({ look, className })}
      {...props}
    />
  );
}

/** The 16 px chevron, hidden from assistive technology. */
function DisclosureIcon({
  turn,
  className,
  ...props
}: ComponentProps<typeof ChevronDownIcon> & {
  turn?: NonNullable<VariantProps<typeof disclosureIconVariants>["turn"]>;
}) {
  return (
    <ChevronDownIcon
      aria-hidden="true"
      data-slot="disclosure-icon"
      className={disclosureIconVariants({ turn, className: `size-4 ${className ?? ""}`.trim() })}
      {...props}
    />
  );
}

/** Shown only while its own disclosure is closed, or only while it is open (a facet's More/Less). */
function DisclosureState({
  when,
  className,
  ...props
}: ComponentProps<"span"> & { when: "open" | "closed" }) {
  const shown = when === "open" ? "hidden [[open]>summary>&]:inline" : "[[open]>summary>&]:hidden";
  return <span className={className ? `${shown} ${className}` : shown} {...props} />;
}

export {
  Disclosure,
  DisclosureIcon,
  DisclosureState,
  DisclosureTrigger,
  disclosureIconVariants,
  disclosureTriggerVariants,
  disclosureVariants,
};
