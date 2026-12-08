import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";

import { badgeVariants, type BadgeVariantProps } from "@/components/ui/badge-variants";

// The design system's Badge (`badge-variants.ts`) as a component, with a `render` prop for a linked
// badge and `cn()` for a caller's classes. A shop component that only draws a badge puts
// `badgeVariants()` on its own `<span>` instead (the buy box's stock label), so its chunk does not
// gain Base UI's render hook for the styles (spec 07 section 4).
function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & BadgeVariantProps) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
